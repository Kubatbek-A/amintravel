# Этап 2, часть 4. Поиск — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Менеджер (а с этапа 4 — AI) ищет туры у обоих поставщиков одним запросом в общей модели: город вылета и страна по названию, необязательные курорты, питание, звёзды и бюджет, даты и ночи диапазоном, взрослые и возрасты детей. Запрос сверяется с каталогами; неизвестное название — ответ с подходящими вариантами без обращения к поставщикам. Поставщики спрашиваются параллельно, даты делятся на окна в пределах настройки «запросов на поиск», слишком широкий диапазон сужается один раз, неответивший поставщик пропускается, и результат помечается неполным. Предложения получают справочную цену в сомах по курсу из настроек, отбрасываются без мест и со stop-sale, сортируются по цене и сохраняются вместе с поиском; полный результат того же запроса 5 минут берётся из кеша. Цену найденного предложения можно перепроверить у поставщика. Поиски и предложения старше 30 дней удаляет задача очистки. Живые API поставщиков не вызываются.

**Architecture:** В `@amin/contracts` — `search.ts`: запрос (`SearchQuerySchema`, пределы, массивы ограничиваются по длине до проверки элементов), краткое предложение (`OfferSummarySchema`), ответы `POST /api/search` (`kind: 'results' | 'unknown'`), страницы предложений, перепроверки, коды ошибок. В базе — `searches` и `offers` (миграция `0010_search`, только от drizzle-kit). Адаптер SAMO (`apps/api/src/suppliers/samo/`): `searchOffers` и `recheckOffer` через `SearchTour_PRICES` (`samo-prices.ts`: схема цены, параметры, коды мест, поиск предложения при перепроверке), валюта направления — `SearchTour_CURRENCIES`; контракт адаптера (`travel-supplier.ts`) получает общую модель предложения и `isSellable`. В `apps/api/src/search/`: `search-plan.ts` (нормализация названий, ключ кеша, окна дат, распределение запросов, сужение), `search-results.ts` (запись предложения, сомы, фильтры, порядок), `search-store.ts` (запись поиска с предложениями одной транзакцией пачками, кеш, страницы), `search-catalog.ts` (названия → id каждого поставщика по каталогу), `search.service.ts` (весь поиск), `offer-recheck.service.ts`, `search.controller.ts` (`POST /api/search`, `GET /api/searches/:id/offers`, `POST /api/offers/:id/recheck`), `search-retention.ts` (очистка, вызывается из `CleanupService`).

**Tech Stack:** то же, что в этапе 1 и частях 1–3 (Node.js 24, TypeScript 6, NestJS 12 на Fastify 5, zod 4, Drizzle 0.45 и PostgreSQL 18, Vitest 5). Новых зависимостей нет.

**Spec:** `docs/superpowers/specs/2026-10-05-travel-platform-design.md` — раздел 4 «Продажа» (`searches`, `offers`; предложение — неизменяемый снимок, цена как справочник не хранится), раздел 5 (контракт адаптера: `searchOffers(query, page)`, `recheckOffer(offerSnapshot)` → `same` / `changed` / `unavailable`; общие коды ошибок; SAMO 101, 102, 105 → `narrow_range`, 2 и 2101 → `no_results`), раздел 6 «Поиск» (все 8 шагов и кеш), раздел 9 (`POST /search`), разделы 11 и 12. Общий план этапа: `docs/superpowers/plans/2026-10-07-stage-2/README.md` — разделы 2 (у `SearchTour_PRICES` нет JSON-примера, `PARTITION_PRICE=32`, нет признака следующей страницы, пределы диапазонов — только ошибками 101/102/105), 3 (синхронный поиск ≤ 30 с, кеш 5 минут только полного результата, хранение 30 дней, курс сома из настроек), 7, 9 (переносы частей 1–3). Справочник `docs/discovery/06-samo-api-reference.md`, раздел 3; образцы `docs/discovery/samples/samo-docs/`.

**Откуда взят код плана.** План написан без черновой сборки (общий план этапа, «Изменение порядка»). Основа — `main` c9ca37e (влитая часть 3 «Настройки» со всеми её исправлениями). Каждый файл, который этот план заменяет целиком, — файл этого `main` с изменениями части 4; шаг 1 задачи 1 сверяет их хеши. Последняя миграция основы — `0009_settings_trigger`. До части тестов `1033` в `74` файлах. После проверки плана (построчная проверка и буквальный прогон) и волны исправлений план применён буквально к чистой копии `main` c9ca37e задача за задачей (`apply-step.mjs`, команды — как написаны): строки `Tests`, `Test Files` и сообщения шагов «падают» ниже — из этого прогона; после каждой задачи `pnpm check` завершался с кодом 0, рабочая копия после коммита — чистая. Если результат команды отличается от указанного — это расхождение плана с реальностью: остановитесь и сообщите. Для шагов «тесты падают» главное — какие тесты падают и почему.

**Решения части 4** (спецификация и общий план их не задают; выбраны здесь, легко поменять):

| Что | Значение | Где |
| --- | --- | --- |
| Разбиение | восемь задач: контракты; таблицы и хранилище; поиск и перепроверка в адаптере; план поиска и обработка предложений (чистые функции); сервис поиска; HTTP и перепроверка; очистка; README. `search.module.ts` создаётся в задаче 5 и заменяется в задаче 6 (контроллер и перепроверка) | — |
| Запрос | названия, а не id: id у каждого поставщика свои, а и форма поиска (часть 5), и AI (этап 4) знают города, страны, курорты и питание по названию. Название сравнивается нормализованным (`NFKC`, пробелы, регистр, `ё` → `е`), по `name` и `latin_name`. Пределы: курортов до 20, групп питания до 10, взрослых 1–9, детей до 3 (SAMO `AGES` — до трёх возрастов), возраст 0–17, ночей 1–30, дат вылета до 31 (месяц), звёзды 1–5, бюджет до 100 млн в сомах или в USD, EUR, RUB, KZT. Массивы — `z.array(z.unknown()).max(N).pipe(…)` (правило этапа 1). Первая дата не раньше сегодняшнего дня в Бишкеке и не дальше 18 месяцев (`SEARCH_MAX_DAYS_AHEAD`, 548 дней) — проверяет сервер (знает дату): 400 `VALIDATION_FAILED` с путём `["checkIn","from"]` (`too_small` / `too_big`) | `search.ts`, `search.service.ts` |
| Неизвестное название | ответ 200 `kind: 'unknown'` с полем (`departure`, затем `country` среди стран, которые продаются из этого города, затем `resorts` этой страны, затем `meals`), неизвестными значениями и вариантами (каждое название один раз, по алфавиту, до 500). Поставщики не спрашиваются, поиск не сохраняется. Учитываются только включённые и настроенные поставщики и только активные строки каталога (условие `active` буквально, как в частичных индексах — перенос из части 2). Искать не у кого (ни одного включённого и настроенного поставщика) или в их каталогах нет ни одного активного города вылета — ответ 200 `kind: 'unavailable'` (`no_suppliers`, `no_catalog`), а не «неизвестный город» с пустыми вариантами: форма и AI не должны говорить «туров нет» при технической проблеме (спецификация, раздел 11); не сохраняется и не кешируется | `search-catalog.ts` |
| Выбор поставщиков | включён, настроен, адаптер объявляет `search`, есть активный маршрут «город → страна» (`supplier_routes`). Поставщик без запрошенных курортов или групп питания не спрашивается (`not_searched`, `skipReason`), результат от этого не неполный. Звёзды → `STARS` по группам категорий активных отелей страны с такими звёздами (группа может включать и другие категории, поэтому предложения проверяются по звёздам после ответа; нет групп — без `STARS`) | `search-catalog.ts` |
| Окна и предел запросов | окно — неделя (`SEARCH_WINDOW_DAYS`), пока равная доля предела `search.maxRequestsPerSearch` позволяет и пока окон у поставщика не больше `search.supplierConcurrency` (ожидание места входит в таймаут запроса — лишнее окно истекало бы в очереди за первыми); иначе окна длиннее, а запросов не больше. Предел меньше числа поставщиков — спрашиваются первые (по номеру), остальные `not_searched`/`request_cap`, результат неполный. Остаток предела — на повторы после сужения. Предел считает запросы цен; запрос валюты направления (раз в сутки на направление; одновременные окна делят один) в нём не считается | `search-plan.ts` |
| Сужение | на `narrow_range` — один повтор окна с первой половиной дат и первой половиной ночей (ошибка не говорит, что именно слишком широко), если в пределе осталось место; поставщик — `partial` с `narrowed: true` и `error: null` (часть дат или ночей у него не искалась), результат неполный и поэтому не берётся из кеша. Повтор снова отказан — ошибка окна | `search.service.ts` |
| Время | все окна всех поставщиков спрашиваются сразу; транспорт держит таймаут и предел одновременных запросов поставщика (настройки части 3); общий срок ожидания поставщиков — 25 с (`SEARCH_DEADLINE_MS`), остальное из 30 с — каталог и запись. Не успевший запрос — `timeout` | `search.service.ts` |
| Ошибки | `no_results` — пустой ответ, не ошибка; остальное — ошибка окна. Поставщик: `ok` (все окна ответили), `partial` (часть), `failed` (все); результат `partial`, если у кого-то `partial`, `failed` или `request_cap`. Ошибка нашего кода (не `SupplierError`) не роняет поиск: окно — `unknown`, строка `search request failed on our side` уровня error | `search.service.ts` |
| Страницы поставщика | читается только первая страница каждого запроса (`PRICEPAGE=1`): признака следующей страницы нет (общий план, раздел 2); `SORT=ASC`, поэтому первая страница — самые дешёвые. Контракт `searchOffers(query, page)` страницу принимает — часть 7 решит, как идти дальше | `samo-prices.ts` |
| Флаги SAMO | передаются явно (умолчания берутся из формы оператора и не документированы): `FREIGHT=1` и `FILTER=1` — без рейсов без мест и отелей в stop-sale (их всё равно отбрасывает шаг 7, а одна страница вмещает больше пригодного), `MOMENT_CONFIRM=0`, `WITHOUT_PROMO=0`, `CHILD_IN_BED=0`, `COMFORTABLE_SEATS=0` (ничего не сужать), `DYN_SEPARATE=0` (двухступенчатый поиск в v1 не нужен); `PARTITION_PRICE=32` — самая низкая цена отеля, одна строка на отель. Флаги кодируются кодеком `samoBoolean`, даты — `samoDate` | `samo-prices.ts` |
| Валюта запроса | `CURRENCY` обязателен с SAMO 2026.02, а id валют у поставщика свои: адаптер берёт валюту формы направления (`selected` из `SearchTour_CURRENCIES`, иначе первую) и помнит её сутки (только найденную; сбой — сбой поиска); окна, спросившие одновременно, ждут один и тот же запрос. Цена предложения — `price` в его `currency` (валюта тура), `convertedPrice` не используется. Направление без валют — пустой ответ | `samo-adapter.ts` |
| Ответ SAMO | производный JSON из XML-примера: `{"SearchTour_PRICES":{"prices":[…]}}` (как во фрагменте 2025.11), значения строками; принимается и голый массив, пустой элемент `""` и отсутствие `prices`. Строки читаются по одной (`readRows`, как справочники): обязательны `id`, `checkIn`, `nights`, `hotelKey`, `hotel`, `townKey`, `price` (≥ 0), `currency`; остальное — необязательно и любого вида. Места: `hotelAvailability` (`N` в любой четверти — `no`; иначе по худшей: `R`, `F`, `Y`; иное — `unknown`), рейсы — класс `econom` (`in` — туда, `out` — обратно). Цена выше 9 999 999 999 и ночей больше 366 — тоже нечитаемая строка (столбцы `numeric(12,2)` и `smallint`: иначе падала бы запись всего поиска). Stop-sale — `stopSale` или `stopSpog`. `bron` («можно бронировать») сохраняется в `raw.bookable`, но не отбрасывает предложение: что значит «нет» оператора для показанной цены, покажет часть 7. Время разбора 2 000 цен (около 5 МБ): `JSON.parse` 12–20 мс, схема и предложения 22–35 мс | `samo-prices.ts` |
| Перепроверка | тот же запрос на дату, ночи, отель (`HOTELS`) и состав предложения, группировка `PARTITION_PRICE=63` (отель, питание, тур, размещение, номер, тип программы — предложение остаётся минимумом своей группы); предложение ищется по id, иначе — самое дешёвое с теми же отелем, датой, ночами и известными ключами (номер, питание, размещение, тур, программа): стабильность id не документирована (вопрос 13 справочника). Найдено и продаётся — `same` (та же валюта и цена до цента) или `changed`; иначе `unavailable`. Поставщик выключен, не настроен или ответил ошибкой — `unconfirmed` (из спецификации, `leads.recheck_status`) с кодом ошибки. Кеш не используется, ничего не записывается | `samo-adapter.ts`, `offer-recheck.service.ts` |
| Сомы | `price × курс` до цента; курс — `business.kgsRates` на момент поиска, сохраняется в `fx_rate`; KGS — курс 1; валюта без курса — предложение остаётся без цены в сомах, одна строка `no som rate …` на поиск. Бюджет сравнивается в его валюте (через сомы); если курса нет — предложение остаётся (никто не скажет, что оно дороже) | `search-results.ts` |
| Порядок | по цене в сомах; без неё — после, по валюте и цене; при равенстве — отель, дата, поставщик, id (порядок не зависит от того, кто ответил первым) | `search-results.ts` |
| Таблицы | `searches`: `manager_id` (кто искал; у AI пусто, `conversation_id` добавит этап 3–4), `query` jsonb (как прочитан), `query_hash` (SHA-256 нормализованного запроса), `partial`, `result_count`, `supplier_results` jsonb (состояние поставщиков, как в ответе), `duration_ms`, `created_at`; индексы `(query_hash, created_at)` для кеша и `(created_at)` для очистки. `offers`: снимок предложения (поля спецификации; `children_ages`, `stars` 1–5 и `category` как у поставщика, `flight_there`/`flight_back`, `instant_confirmation`), `request` jsonb — параметры перепроверки в форме адаптера, `raw` jsonb — тур, программа, размещение, дата возврата, коды мест, спецпредложение, `rank` — место в выдаче (уникально с `search_id`: страницы). Цены — `numeric` в режиме `number`. Ограничения: места из списка, `stars` 1–5, `price ≥ 0`, `price_kgs` и `fx_rate` вместе. `offers.search_id` → `searches` `ON DELETE CASCADE`, `offers.supplier_id` → `suppliers` без каскада. `updated_at` нет — строки не меняются; триггер не нужен | `schema.ts`, `0010_search.sql` |
| Запись | одна транзакция после ответов всех поставщиков: строка поиска и предложения пачками по 1000 (`SEARCH_WRITE_BATCH`). Сохраняются все предложения, прошедшие шаг 7; ответ — первая страница (50) из базы, так же, как при попадании в кеш | `search-store.ts` |
| Кеш | в базе, а не в памяти процесса: последний полный поиск того же `query_hash` моложе `search.cacheMinutes` по часам базы; один на web и worker (AI этапа 4), переживает перезапуск, не растёт в памяти. Попадание отдаёт тот же `searchId` (`cached: true`), новых строк нет. Два одинаковых поиска одновременно оба идут к поставщикам — допустимо | `search-store.ts`, `search.service.ts` |
| API | `@Roles('manager', 'admin')`, проверки `Origin` и сессии общие. `POST /api/search` → 200 (`HttpCode`), первая страница 50 предложений; `GET /api/searches/:id/offers?page=N` (1–1000) — следующие страницы, 404 `SEARCH_NOT_FOUND`; `POST /api/offers/:id/recheck` → 200, 404 `OFFER_NOT_FOUND`. Не UUID — 400. Раздела админки нет (часть 5) | `search.controller.ts` |
| Очистка | в существующей задаче `cleanup.run` (раз в 15 минут): поиски старше 30 дней, самые старые первыми, пачками по 20 поисков (сначала их предложения, потом они), не больше 50 пачек за запуск. Крючок этапа 4 — комментарий в `search-retention.ts`: пачка выбирается среди поисков без предложений, на которые ссылается заявка, а `leads.offer_id` — `ON DELETE RESTRICT` | `search-retention.ts`, `cleanup.service.ts` |
| Журнал | `search done` (info: `searchId`, `durationMs`, `partial`, число предложений, по поставщику — исход, запросы, ошибка; без значений запроса), `no som rate for a currency of the offers: …` (warn: валюты), `search request failed on our side` (error: `err`, поставщик), `offer rechecked` (info: id, поставщик, статус, ошибка) | — |
| Переносы в следующие части | Часть 5: раздел «Поиск туров» (форма по каталогу, `kind: 'unknown'` — подсказки), `raw.specialOffer` может содержать HTML — показывать как текст; кнопка перепроверки. Часть 7: форма JSON `SearchTour_PRICES` и её типы, страницы (`part`, `pager`), стабильность `id`, смысл `PARTITION_PRICE=63` (если SAMO трактует маску иначе, перепроверка может дать ложный `unavailable` — проверить вместе с вопросом 10), валюта `COSTMIN/COSTMAX` (бюджет сейчас только у нас), `bron`, реальные пределы дат и ночей (окно недели), `CURRENCY` и `SearchTour_CURRENCIES`. Этап 3–4: `searches.conversation_id`, AI берёт `search.offersForAi` лучших (`SearchOptions.pageSize`), `leads` и крючок очистки | — |

**Сколько тестов проходит после каждой задачи.** До части — `Tests  1033 passed (1033)` и `Test Files  74 passed (74)`. Каждая задача добавляет (числа шагов ниже — из повторного прогона плана):

| После задачи | Тестов больше на | Файлов тестов больше на | `Tests` и `Test Files` |
| --- | --- | --- | --- |
| 1 | 23 | 1 | 1056 и 75 |
| 2 | 11 | 1 | 1067 и 76 |
| 3 | 79 | 3 | 1146 и 79 |
| 4 | 56 | 2 | 1202 и 81 |
| 5 | 29 | 1 | 1231 и 82 |
| 6 | 21 | 1 | 1252 и 83 |
| 7 | 4 | 1 | 1256 и 84 |
| 8 | 0 | 0 | 1256 и 84 |

**Часть готова, когда** все восемь задач закоммичены и `pnpm check` из корня завершается с кодом 0.

## Global Constraints

Правила этапа 1 (разделы Global Constraints планов частей 1–7 и разделы 10–11 общего плана этапа 1) и частей 1–3 этапа 2 действуют полностью. К ним добавляются:

1. **Цена — только снимок.** Предложение пишется один раз, вместе с поиском, и не меняется; перепроверка ничего не записывает. Цены нигде не хранятся как справочник.
2. **Внутри транзакции нет запросов к поставщику:** поиск сначала дожидается ответов, потом пишет строку поиска и предложения пачками.
3. **Каждый запрос к поставщику — через транспорт** (таймаут, предел одновременных, размер ответа из настроек) и с сигналом общего срока поиска; повтор — только один, после `narrow_range`, и только в пределе запросов.
4. **Каталог читается по индексам и только активные строки, условием `active` буквально.**
5. **Тесты не оставляют данных в общей базе прогона:** каталоги `kompas` и `crystalbay`, поиски и предложения удаляются в конце файла; тестовые хеши запросов — с префиксом файла. Токены — только `fake-…`, живые API и `.env` не трогаются.
6. **Миграции только добавляют. Новых зависимостей нет.**

## Review Focus

1. **Шаги спецификации 1–8 и кеш.** Тесты: Task 5 (`answers with the departure cities, asking nobody`, `asks only the suppliers that sell the country from the city`, `splits the dates into windows, as many as the limit of requests allows`, `marks the results partial when a supplier does not answer in time, and keeps the others`, `is asked once more, narrower` (суженный результат неполный), `gives a supplier no more windows than it takes requests at a time`, `says so when no supplier is switched on, instead of calling the city unknown`, `leaves out a supplier that refuses our token`, `drops the offers that cannot be sold and those over the budget`, `gives the results of the same request again from the cache, without asking anybody`, `never reuses partial results`).
2. **Разбор ответа SAMO.** Строгость к нужным полям, терпимость к лишним, коды мест, время большого ответа. Тесты: Task 3 (`reads the example of the documentation`, `leaves out what it keeps but does not need when it is missing or malformed`, `fails with unknown when every price is %s`, `is read within a few tens of milliseconds`, параметры запросов).
3. **Перепроверка.** Тесты: Task 3 (`recheck`), Task 6 (`POST /api/offers/:id/recheck`).
4. **Доступ и проверка запроса.** Тесты: Task 1 (`refuses a list that is too long by its length alone, without checking every element`), Task 6 (`access`, `refuses %s with the issues of the request`).
5. **Очистка ограничена.** Тесты: Task 7.

---

### Task 1: Модель поиска в контрактах

Запрос в общей модели с пределами, краткое предложение, ответы поиска, страницы и перепроверки, коды ошибок.

**Files:**
- Create: `packages/contracts/src/search.ts`
- Test: `packages/contracts/src/search.spec.ts`
- Modify: `packages/contracts/src/index.ts` (весь файл: экспорт `search.js`)

**Interfaces:**
- Consumes (часть 3): `KGS_RATE_CURRENCIES`.
- Produces: пределы `SEARCH_NAME_MAX_LENGTH`, `SEARCH_MAX_RESORTS` (20), `SEARCH_MAX_MEALS` (10), `SEARCH_MAX_ADULTS` (9), `SEARCH_MAX_CHILDREN` (3), `SEARCH_MAX_CHILD_AGE` (17), `SEARCH_MAX_NIGHTS` (30), `SEARCH_MAX_CHECK_IN_DAYS` (31), `SEARCH_MAX_BUDGET`, `BUDGET_CURRENCIES`, `SEARCH_PAGE_SIZE` (50), `SEARCH_MAX_PAGE`, `SEARCH_MAX_OPTIONS` (500); `daysBetween(from, to)`; `SearchQuerySchema`, `SearchQuery`, `SearchQueryInput`, `Budget`, `BudgetSchema`; `SUPPLIER_ERROR_KINDS`, `SupplierErrorKind`; `OFFER_AVAILABILITY`, `OfferAvailability`; `OfferSummarySchema`, `OfferSummary`; `SEARCH_SUPPLIER_OUTCOMES`, `SEARCH_SKIP_REASONS`, `SearchSupplierStatusSchema`, `SearchSupplierStatus`; `SearchResultsSchema`, `SearchUnknownSchema`, `SEARCH_UNAVAILABLE_REASONS` (`no_suppliers`, `no_catalog`), `SearchUnavailableSchema`, `SearchResponseSchema` (`kind`: `results`, `unknown`, `unavailable`) и типы; `SEARCH_MAX_DAYS_AHEAD` (548); `SEARCH_UNKNOWN_FIELDS`; `SearchOffersQuerySchema`, `SearchOffersResponseSchema`; `RECHECK_STATUSES`, `RecheckResponseSchema` (`newPrice`, `newCurrency`, `newPriceKgs`, `kgsRate`, `error`, `checkedAt`); `SearchErrorCode` (`SEARCH_NOT_FOUND`, `OFFER_NOT_FOUND`).

- [ ] **Step 1: Убедиться, что основа — та, на которой написан план**

Файлы, которые план заменяет целиком, должны быть такими, как в итоговом дереве части 3: иначе замена потеряет чужие правки.

Run:

```bash
while read -r hash file; do [ "$(git hash-object "$file")" = "$hash" ] || echo "ОТЛИЧАЕТСЯ: $file"; done <<'EOF'
b5bedafa7daa08d2ac2b6e7b0fe38e3097cf1fc2 packages/contracts/src/index.ts
b2ecbedbc792170fb58eb8cd99c27d1d279d2130 apps/api/src/db/schema.ts
35e32d0112ef6a72b21bf1b2a817d7f275d44f52 apps/api/test/migrate.int-spec.ts
6fbd70a854a20a08f8dec4aedd3d83def9009df5 apps/api/test/schema.int-spec.ts
29ae707e6026852ae755d57b2631aff8e2672f52 apps/api/test/database.int-spec.ts
336ad60edb9e94daa6cd23b6788fae9e6ad6dfa6 apps/api/src/suppliers/travel-supplier.ts
7ddecfd0e98b6a10ea50934b83bbebf6b70c48fb apps/api/src/suppliers/samo/samo-adapter.ts
1ed9b950b151761cf8287351b3407dc763471e9a apps/api/test/samo-adapter.int-spec.ts
2ad112b27d9f2f96bb944e41f07d01ae110cd76e apps/api/test/catalog-sync.int-spec.ts
62f893cdef42c059cd1b9c98ece11c6be63de773 apps/api/test/fixtures/samo/README.md
ff595942f2873bc54829d5127ce7ab3798a404f7 apps/api/src/web.module.ts
1829176563b5680883ab52846bc2b8110c81dc12 apps/api/src/catalog/catalog.module.ts
ab2191a6ef0c6f1dbb61ca2c408e82ffb7f32202 apps/api/src/worker/cleanup.service.ts
b9ef4a2efa4a62c06d8cd86c3e7422ed9b5e5dd9 README.md
EOF
```

Expected: пустой вывод. Иначе остановитесь и сообщите: изменения части 4 в названных файлах нужно перенести на их действующий текст вручную.

- [ ] **Step 2: Написать падающий тест**

Создайте `packages/contracts/src/search.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  daysBetween,
  RecheckResponseSchema,
  SEARCH_MAX_CHECK_IN_DAYS,
  SEARCH_MAX_RESORTS,
  SearchOffersQuerySchema,
  type SearchQueryInput,
  SearchQuerySchema,
  SearchResponseSchema,
} from './search.js';

const QUERY: SearchQueryInput = {
  departure: 'Бишкек',
  country: 'Турция',
  checkIn: { from: '2026-11-01', to: '2026-11-07' },
  nights: { from: 7, to: 10 },
  adults: 2,
};

const issuesOf = (input: unknown) => {
  const result = SearchQuerySchema.safeParse(input);
  expect(result.success).toBe(false);
  return result.error!.issues.map((issue) => ({ path: issue.path, code: issue.code }));
};

describe('SearchQuerySchema', () => {
  it('reads the least a request needs, with the optional lists empty', () => {
    expect(SearchQuerySchema.parse(QUERY)).toEqual({
      ...QUERY,
      resorts: [],
      childrenAges: [],
      meals: [],
      stars: [],
    });
  });

  it('reads a full request, trimming the names', () => {
    const full = {
      ...QUERY,
      departure: '  Бишкек ',
      resorts: ['Анталья', 'Кемер'],
      childrenAges: [3, 12],
      meals: ['AI', 'UAI'],
      stars: [4, 5],
      budget: { max: 2500, currency: 'USD' },
    };

    expect(SearchQuerySchema.parse(full)).toEqual({ ...full, departure: 'Бишкек' });
  });

  it('takes a month of departure dates and a single date', () => {
    const last = new Date(Date.parse('2026-11-01') + (SEARCH_MAX_CHECK_IN_DAYS - 1) * 86_400_000)
      .toISOString()
      .slice(0, 10);

    expect(
      SearchQuerySchema.safeParse({ ...QUERY, checkIn: { from: '2026-11-01', to: last } }),
    ).toMatchObject({ success: true });
    expect(
      SearchQuerySchema.safeParse({ ...QUERY, checkIn: { from: '2026-11-01', to: '2026-11-01' } }),
    ).toMatchObject({ success: true });
  });

  it.each([
    ['an empty departure', { departure: '  ' }, ['departure']],
    [
      'a date that is not in the calendar',
      { checkIn: { from: '2026-02-30', to: '2026-03-02' } },
      ['checkIn', 'from'],
    ],
    [
      'dates in the wrong order',
      { checkIn: { from: '2026-11-07', to: '2026-11-01' } },
      ['checkIn', 'to'],
    ],
    [
      'more than a month of dates',
      { checkIn: { from: '2026-11-01', to: '2026-12-02' } },
      ['checkIn', 'to'],
    ],
    ['nights in the wrong order', { nights: { from: 10, to: 7 } }, ['nights', 'to']],
    ['no nights', { nights: { from: 0, to: 7 } }, ['nights', 'from']],
    ['too many nights', { nights: { from: 7, to: 31 } }, ['nights', 'to']],
    ['no adults', { adults: 0 }, ['adults']],
    ['ten adults', { adults: 10 }, ['adults']],
    ['a fractional number of adults', { adults: 1.5 }, ['adults']],
    ['four children', { childrenAges: [1, 2, 3, 4] }, ['childrenAges']],
    ['a child of 18', { childrenAges: [18] }, ['childrenAges', 0]],
    ['six stars', { stars: [6] }, ['stars', 0]],
    ['a budget of nothing', { budget: { max: 0, currency: 'USD' } }, ['budget', 'max']],
    [
      'a budget in a currency without a rate',
      { budget: { max: 100, currency: 'TRY' } },
      ['budget', 'currency'],
    ],
  ])('refuses %s', (_name, change, path) => {
    expect(issuesOf({ ...QUERY, ...change }).map((issue) => issue.path)).toContainEqual(path);
  });

  it('refuses a list that is too long by its length alone, without checking every element', () => {
    const issues = issuesOf({ ...QUERY, resorts: Array.from({ length: 10_000 }, () => 42) });

    expect(issues).toEqual([{ path: ['resorts'], code: 'too_big' }]);
    expect(SEARCH_MAX_RESORTS).toBe(20);
  });
});

describe('daysBetween', () => {
  it('counts whole days between two dates, across a change of the month and of the year', () => {
    expect(daysBetween('2026-11-01', '2026-11-01')).toBe(0);
    expect(daysBetween('2026-10-31', '2026-11-01')).toBe(1);
    expect(daysBetween('2026-12-25', '2027-01-04')).toBe(10);
  });
});

describe('the search responses', () => {
  const offer = {
    id: '0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b',
    supplier: 'kompas',
    hotel: 'Adora Golf Resort',
    resort: 'Antalya',
    stars: 5,
    category: '*****',
    room: 'STD ROOM',
    meal: 'UAI',
    checkIn: '2026-11-03',
    nights: 7,
    adults: 2,
    childrenAges: [],
    price: 1250.5,
    currency: 'USD',
    priceKgs: 109418.75,
    kgsRate: 87.5,
    hotelAvailability: 'few',
    flightThere: 'yes',
    flightBack: 'request',
    instantConfirmation: null,
  };

  it('tells results, an unknown name and a search that cannot be made by their kind', () => {
    const results = {
      kind: 'results',
      searchId: '0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5c',
      partial: true,
      cached: false,
      searchedAt: '2026-10-08T09:30:00.000Z',
      suppliers: [
        {
          supplier: 'kompas',
          name: 'Kompas',
          outcome: 'partial',
          requests: 3,
          offers: 1,
          narrowed: true,
          error: 'timeout',
          skipReason: null,
        },
      ],
      total: 1,
      offers: [offer],
    };
    const unknown = { kind: 'unknown', field: 'country', values: ['Турци'], options: ['Египет'] };
    const unavailable = { kind: 'unavailable', reason: 'no_catalog' };

    expect(SearchResponseSchema.parse(results)).toEqual(results);
    expect(SearchResponseSchema.parse(unknown)).toEqual(unknown);
    expect(SearchResponseSchema.parse(unavailable)).toEqual(unavailable);
    expect(SearchResponseSchema.safeParse({ kind: 'unavailable', reason: 'down' }).success).toBe(
      false,
    );
    expect(
      SearchResponseSchema.safeParse({ ...results, offers: [{ ...offer, flightBack: 'maybe' }] })
        .success,
    ).toBe(false);
  });

  it('pages the offers of a search from the first page, reading the query string', () => {
    expect(SearchOffersQuerySchema.parse({})).toEqual({ page: 1 });
    expect(SearchOffersQuerySchema.parse({ page: '3' })).toEqual({ page: 3 });
    expect(SearchOffersQuerySchema.safeParse({ page: '0' }).success).toBe(false);
    expect(SearchOffersQuerySchema.safeParse({ page: '1001' }).success).toBe(false);
  });

  it('answers a recheck with the old price and the new one', () => {
    const recheck = {
      offerId: offer.id,
      status: 'changed',
      price: 1250.5,
      currency: 'USD',
      newPrice: 1301,
      newCurrency: 'USD',
      newPriceKgs: null,
      kgsRate: null,
      error: null,
      checkedAt: '2026-10-08T09:35:00.000Z',
    };

    expect(RecheckResponseSchema.parse(recheck)).toEqual(recheck);
    expect(RecheckResponseSchema.safeParse({ ...recheck, status: 'gone' }).success).toBe(false);
  });
});
```

В файле 23 теста: 8 вызовов `it` и `it.each` по 15 неверным запросам.

- [ ] **Step 3: Убедиться, что тест падает**

Run: `pnpm test`

Expected: FAIL. Не загружается только `search.spec.ts`: `Error: Cannot find module './search.js' imported from …/packages/contracts/src/search.spec.ts`. Строки `Test Files  1 failed | 74 passed (75)` и `Tests  1033 passed (1033)`.

- [ ] **Step 4: Написать контракты**

Создайте `packages/contracts/src/search.ts`:

```ts
import * as z from 'zod';
import { KGS_RATE_CURRENCIES } from './settings.js';

/*
 * The search of tours in the common model (spec, sections 5 and 6): a request names places as
 * people do — a departure city, a country, resorts, meal groups — and each supplier's catalog
 * turns the names into its own ids. The same request comes from the «Поиск туров» section (part
 * 5) and, in stage 4, from the AI.
 */

/** Longest name of a place or a meal group in a request. */
export const SEARCH_NAME_MAX_LENGTH = 100;
/** Resorts one request may name. */
export const SEARCH_MAX_RESORTS = 20;
/** Meal groups one request may name (`AI`, `UAI`, `BB`, …). */
export const SEARCH_MAX_MEALS = 10;
/** Adults of a party: one to nine. */
export const SEARCH_MAX_ADULTS = 9;
/** Children of a party: SAMO takes the ages of three at most (`AGES`). */
export const SEARCH_MAX_CHILDREN = 3;
/** A child is 0 to 17 years old; an older traveller is an adult. */
export const SEARCH_MAX_CHILD_AGE = 17;
/** Nights of a tour: one to thirty. */
export const SEARCH_MAX_NIGHTS = 30;
/**
 * Departure dates one request may span, both ends included: a month. A wider range would be
 * split into more date windows than a search may ask a supplier for.
 */
export const SEARCH_MAX_CHECK_IN_DAYS = 31;
/**
 * How far ahead the first departure date may be: eighteen months. Checked by the server with the
 * date that has passed; operators do not sell further ahead.
 */
export const SEARCH_MAX_DAYS_AHEAD = 548;
/** The largest budget accepted, in any currency. */
export const SEARCH_MAX_BUDGET = 100_000_000;
/** Currencies a budget may be given in: som and the currencies that have a som rate. */
export const BUDGET_CURRENCIES = ['KGS', ...KGS_RATE_CURRENCIES] as const;
export type BudgetCurrency = (typeof BUDGET_CURRENCIES)[number];

/** Offers in a page of a search's results (`POST /api/search`, `GET /api/searches/:id/offers`). */
export const SEARCH_PAGE_SIZE = 50;
/** Pages of a search's results one can ask for: a thousand pages are 50 000 offers. */
export const SEARCH_MAX_PAGE = 1_000;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Days from the ISO date `from` to the ISO date `to`: 0 for the same day. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
}

/**
 * A list a client sends: its length is checked before its elements, so a request with a huge
 * list of bad values costs nothing to refuse (stage 1 plan, section 10, «Входные данные»).
 */
function boundedList<T extends z.ZodType>(item: T, max: number) {
  return z.array(z.unknown()).max(max).pipe(z.array(item));
}

/** A name as a person writes it; matched against the catalogs without regard to case. */
export const SearchNameSchema = z.string().trim().min(1).max(SEARCH_NAME_MAX_LENGTH);

/** Departure dates, both ends included. */
export const CheckInRangeSchema = z
  .object({ from: z.iso.date(), to: z.iso.date() })
  .refine((range) => range.to >= range.from, {
    path: ['to'],
    message: 'The last date comes before the first',
  })
  .refine((range) => daysBetween(range.from, range.to) < SEARCH_MAX_CHECK_IN_DAYS, {
    path: ['to'],
    message: `At most ${SEARCH_MAX_CHECK_IN_DAYS} days of departure dates`,
  });

const NightsSchema = z.int().min(1).max(SEARCH_MAX_NIGHTS);

/** Nights of the tour, both ends included. */
export const NightsRangeSchema = z
  .object({ from: NightsSchema, to: NightsSchema })
  .refine((range) => range.to >= range.from, {
    path: ['to'],
    message: 'The longest stay is shorter than the shortest',
  });

/** The most to pay for the tour, in som or in a currency that has a som rate. */
export const BudgetSchema = z.object({
  max: z.number().positive().max(SEARCH_MAX_BUDGET),
  currency: z.enum(BUDGET_CURRENCIES),
});
export type Budget = z.infer<typeof BudgetSchema>;

/**
 * Body of `POST /api/search`: a request in the common model (spec, section 6). Places and meal
 * groups by name; stars as numbers (a hotel of `****` has 4); the optional lists may be left out.
 * Whether the first departure date is still ahead is checked by the server, which knows the date.
 */
export const SearchQuerySchema = z.object({
  departure: SearchNameSchema,
  country: SearchNameSchema,
  resorts: boundedList(SearchNameSchema, SEARCH_MAX_RESORTS).default([]),
  checkIn: CheckInRangeSchema,
  nights: NightsRangeSchema,
  adults: z.int().min(1).max(SEARCH_MAX_ADULTS),
  childrenAges: boundedList(z.int().min(0).max(SEARCH_MAX_CHILD_AGE), SEARCH_MAX_CHILDREN).default(
    [],
  ),
  meals: boundedList(SearchNameSchema, SEARCH_MAX_MEALS).default([]),
  stars: boundedList(z.int().min(1).max(5), 5).default([]),
  budget: BudgetSchema.optional(),
});
/** A request as the server reads it: the lists are always there. */
export type SearchQuery = z.infer<typeof SearchQuerySchema>;
/** A request as a client writes it: the lists may be left out. */
export type SearchQueryInput = z.input<typeof SearchQuerySchema>;

/**
 * The error kinds of a supplier (spec, section 5; the API's `suppliers/supplier-error.ts` has the
 * same list, a test checks that the two agree).
 */
export const SUPPLIER_ERROR_KINDS = [
  'auth',
  'timeout',
  'bad_request',
  'narrow_range',
  'no_results',
  'unavailable',
  'unknown',
] as const;
export type SupplierErrorKind = (typeof SUPPLIER_ERROR_KINDS)[number];

/**
 * Places left: `yes` — there are, `few` — few, `request` — on request, `no` — none, `unknown` —
 * the supplier did not say (SAMO: `Y`, `F`, `R`, `N`).
 */
export const OFFER_AVAILABILITY = ['yes', 'few', 'request', 'no', 'unknown'] as const;
export type OfferAvailability = (typeof OFFER_AVAILABILITY)[number];

/** An offer as a list of results shows it: the short fields (spec, section 6, step 8). */
export const OfferSummarySchema = z.object({
  id: z.uuid(),
  /** The supplier's code (`kompas`). */
  supplier: z.string(),
  hotel: z.string(),
  resort: z.string(),
  /** 1 to 5, read from the supplier's category; null when it has no number (`HV-1`, a villa). */
  stars: z.int().nullable(),
  /** The category as the supplier writes it (`*****`, `4+`); null when it gave none. */
  category: z.string().nullable(),
  room: z.string(),
  meal: z.string(),
  checkIn: z.iso.date(),
  nights: z.int(),
  adults: z.int(),
  childrenAges: z.array(z.int()),
  /** The supplier's price for the whole party, in the supplier's currency. */
  price: z.number(),
  currency: z.string(),
  /**
   * The same price in som, for reference: by the rate of the settings at the time of the search;
   * null when that currency had no rate.
   */
  priceKgs: z.number().nullable(),
  /** Som per unit of `currency` used for `priceKgs`; null with it. */
  kgsRate: z.number().nullable(),
  hotelAvailability: z.enum(OFFER_AVAILABILITY),
  /** Seats on the flight there and back. */
  flightThere: z.enum(OFFER_AVAILABILITY),
  flightBack: z.enum(OFFER_AVAILABILITY),
  /** Confirmed at once on booking; null when the supplier did not say. */
  instantConfirmation: z.boolean().nullable(),
});
export type OfferSummary = z.infer<typeof OfferSummarySchema>;

/**
 * How a supplier took part in a search: `ok` — every request answered (`no_results` is an answer:
 * nothing matches); `partial` — some of its requests failed, or a range it refused as too wide
 * was searched narrower (`narrowed`); `failed` — all of its requests failed; `not_searched` —
 * nothing was asked (see `skipReason`).
 */
export const SEARCH_SUPPLIER_OUTCOMES = ['ok', 'partial', 'failed', 'not_searched'] as const;
export type SearchSupplierOutcome = (typeof SEARCH_SUPPLIER_OUTCOMES)[number];

/**
 * Why a supplier was not asked: `resorts` — none of the resorts, `meals` — none of the meal groups
 * of the request are in its catalog; `request_cap` — the limit of requests per search was smaller
 * than the number of suppliers.
 */
export const SEARCH_SKIP_REASONS = ['resorts', 'meals', 'request_cap'] as const;
export type SearchSkipReason = (typeof SEARCH_SKIP_REASONS)[number];

export const SearchSupplierStatusSchema = z.object({
  supplier: z.string(),
  name: z.string(),
  outcome: z.enum(SEARCH_SUPPLIER_OUTCOMES),
  /** Requests sent to it, a narrowed repeat included. */
  requests: z.int(),
  /** Its offers in the results. */
  offers: z.int(),
  /**
   * The supplier refused a range as too wide, and the repeat asked for a narrower one: part of
   * the dates or nights was not searched at this supplier.
   */
  narrowed: z.boolean(),
  /** The kind of its first failure; null when nothing failed. */
  error: z.enum(SUPPLIER_ERROR_KINDS).nullable(),
  skipReason: z.enum(SEARCH_SKIP_REASONS).nullable(),
});
export type SearchSupplierStatus = z.infer<typeof SearchSupplierStatusSchema>;

/**
 * A search that ran (or one that ran a few minutes ago with the same request: `cached`). Offers
 * come sorted by price, cheapest first: by the price in som; those without one after them.
 */
export const SearchResultsSchema = z.object({
  kind: z.literal('results'),
  searchId: z.uuid(),
  /**
   * A supplier did not answer in full, or answered for a narrower range than asked: the results
   * may lack offers (spec, section 11). Partial results are never reused by the cache.
   */
  partial: z.boolean(),
  /** These are the results of an earlier search with the same request. */
  cached: z.boolean(),
  /** When the search ran. ISO 8601 with time zone. */
  searchedAt: z.iso.datetime({ offset: true }),
  suppliers: z.array(SearchSupplierStatusSchema),
  /** Offers found in all; `offers` is the first page of them. */
  total: z.int(),
  offers: z.array(OfferSummarySchema),
});
export type SearchResults = z.infer<typeof SearchResultsSchema>;

/** The field of a request whose names no supplier knows. */
export const SEARCH_UNKNOWN_FIELDS = ['departure', 'country', 'resorts', 'meals'] as const;
export type SearchUnknownField = (typeof SEARCH_UNKNOWN_FIELDS)[number];

/** Longest list of options an unknown name is answered with. */
export const SEARCH_MAX_OPTIONS = 500;

/**
 * A request with a name no supplier that can be searched knows (spec, section 6, step 1): no
 * supplier was asked; `options` are the names that would work in that field, sorted.
 */
export const SearchUnknownSchema = z.object({
  kind: z.literal('unknown'),
  field: z.enum(SEARCH_UNKNOWN_FIELDS),
  /** The names of the request that matched nothing. */
  values: z.array(z.string()),
  options: z.array(z.string()),
});
export type SearchUnknown = z.infer<typeof SearchUnknownSchema>;

/**
 * Why nobody can be searched at all: `no_suppliers` — no supplier is switched on and configured
 * (its address and token are not set, say); `no_catalog` — those that are have no departure city
 * in their catalogs yet (the first sync has not run or found nothing).
 */
export const SEARCH_UNAVAILABLE_REASONS = ['no_suppliers', 'no_catalog'] as const;
export type SearchUnavailableReason = (typeof SEARCH_UNAVAILABLE_REASONS)[number];

/**
 * The search cannot be made now, whatever the request (spec, section 11: a technical problem, not
 * "no tours"): nobody was asked and nothing is stored.
 */
export const SearchUnavailableSchema = z.object({
  kind: z.literal('unavailable'),
  reason: z.enum(SEARCH_UNAVAILABLE_REASONS),
});
export type SearchUnavailable = z.infer<typeof SearchUnavailableSchema>;

/** Response of `POST /api/search`. */
export const SearchResponseSchema = z.discriminatedUnion('kind', [
  SearchResultsSchema,
  SearchUnknownSchema,
  SearchUnavailableSchema,
]);
export type SearchResponse = z.infer<typeof SearchResponseSchema>;

/** Query of `GET /api/searches/:id/offers`: the page, from 1. */
export const SearchOffersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(SEARCH_MAX_PAGE).default(1),
});
export type SearchOffersQuery = z.infer<typeof SearchOffersQuerySchema>;

/** Response of `GET /api/searches/:id/offers`: a page of the sorted results. */
export const SearchOffersResponseSchema = z.object({
  searchId: z.uuid(),
  page: z.int(),
  pageSize: z.int(),
  total: z.int(),
  offers: z.array(OfferSummarySchema),
});
export type SearchOffersResponse = z.infer<typeof SearchOffersResponseSchema>;

/**
 * What a recheck of the price found (spec, section 5): `same` — the offer is there at the same
 * price; `changed` — at another price (`newPrice`); `unavailable` — it is gone, out of places or
 * stopped; `unconfirmed` — the supplier could not be asked or did not answer (`error`), nothing is
 * known.
 */
export const RECHECK_STATUSES = ['same', 'changed', 'unavailable', 'unconfirmed'] as const;
export type RecheckStatus = (typeof RECHECK_STATUSES)[number];

/** Response of `POST /api/offers/:id/recheck`. Nothing is stored: the offer stays as it was. */
export const RecheckResponseSchema = z.object({
  offerId: z.uuid(),
  status: z.enum(RECHECK_STATUSES),
  /** The price of the offer when it was found. */
  price: z.number(),
  currency: z.string(),
  /** The price now: with `same` and `changed`; null otherwise. */
  newPrice: z.number().nullable(),
  /** The currency of `newPrice` (it may differ from `currency`); null without a new price. */
  newCurrency: z.string().nullable(),
  /** `newPrice` in som by today's rate of the settings; null without a rate or a new price. */
  newPriceKgs: z.number().nullable(),
  kgsRate: z.number().nullable(),
  /** With `unconfirmed`: the kind of the supplier's failure, null when it was not asked. */
  error: z.enum(SUPPLIER_ERROR_KINDS).nullable(),
  /** ISO 8601 with time zone. */
  checkedAt: z.iso.datetime({ offset: true }),
});
export type RecheckResponse = z.infer<typeof RecheckResponseSchema>;

/** `code` values of ApiError the search routes answer with. The admin panel translates by code. */
export const SearchErrorCode = {
  /** 404: no search with this id (a wrong id, or one removed after 30 days). */
  searchNotFound: 'SEARCH_NOT_FOUND',
  /** 404: no offer with this id. */
  offerNotFound: 'OFFER_NOT_FOUND',
} as const;
```

Замените содержимое `packages/contracts/src/index.ts` целиком на:

```ts
export * from './auth.js';
export * from './errors.js';
export * from './health.js';
export * from './managers.js';
export * from './search.js';
export * from './settings-api.js';
export * from './settings.js';
```

- [ ] **Step 5: Убедиться, что тест проходит**

Run: `pnpm test`

Expected: PASS. `Test Files  75 passed (75)` и `Tests  1056 passed (1056)`.

- [ ] **Step 6: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  75 passed (75)` и `Tests  1056 passed (1056)`.

- [ ] **Step 7: Коммит**

```bash
git add packages/contracts/src
git commit -m "feat(search): the search model in the contracts" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 2: Таблицы поисков и предложений

Таблицы `searches` и `offers`, миграция и `SearchStore`: запись поиска с предложениями одной транзакцией пачками, повторно используемый поиск, страницы, предложение по id.

**Files:**
- Modify: `apps/api/src/db/schema.ts` (весь файл: таблицы `searches`, `offers`, `OFFER_AVAILABILITY_VALUES`)
- Create: `apps/api/drizzle/0010_search.sql`, `apps/api/drizzle/meta/0010_snapshot.json` (создаёт drizzle-kit)
- Modify: `apps/api/drizzle/meta/_journal.json` (дописывает drizzle-kit)
- Create: `apps/api/src/search/search-store.ts`
- Test: `apps/api/test/search-store.int-spec.ts`
- Test: `apps/api/test/migrate.int-spec.ts`, `apps/api/test/schema.int-spec.ts`, `apps/api/test/database.int-spec.ts` (весь файл каждый)

**Interfaces:**
- Consumes (этап 1): `createdAt()`, `managers`, `withTransaction`, `Db`, `InjectDb`, `DATABASE_POOL`; (часть 1): `suppliers`; (Task 1): `SearchQuery`, `SearchSupplierStatus`, `OfferSummary`.
- Produces: таблицы `searches` (`id`, `managerId`, `query`, `queryHash`, `partial`, `resultCount`, `supplierResults`, `durationMs`, `createdAt`; индексы `searches_query_hash_created_at_idx`, `searches_created_at_idx`) и `offers` (поля снимка, `rank`; индекс `offers_search_id_rank_key`; ограничения `offers_*_check`); типы `Search`, `NewSearch`, `Offer`, `NewOffer`; `OFFER_AVAILABILITY_VALUES`; `SEARCH_WRITE_BATCH` (1000); `OfferRecord`, `SearchRecord`, `StoredOffer`; `toOfferSummary(offer)`; `SearchStore` (`save(record): Promise<Search>`, `findReusable(queryHash, maxAgeMs)`, `findSearch(id)`, `page(searchId, page, size)`, `findOffer(id)`).

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/search-store.int-spec.ts`:

```ts
import { randomBytes } from 'node:crypto';
import type { SearchQuery } from '@amin/contracts';
import { eq, inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { findPgError, PgErrorCode } from '../src/db/errors.js';
import { offers, searches, suppliers } from '../src/db/schema.js';
import {
  type OfferRecord,
  SEARCH_WRITE_BATCH,
  SearchStore,
  toOfferSummary,
} from '../src/search/search-store.js';

const runId = randomBytes(3).toString('hex');
let counter = 0;
/** Hashes of this file only, so the reuse of a search never finds one of another file. */
const freshHash = (): string => `test-search-store-${runId}-${(counter += 1)}`;

const QUERY: SearchQuery = {
  departure: 'Бишкек',
  country: 'Турция',
  resorts: [],
  checkIn: { from: '2026-11-01', to: '2026-11-07' },
  nights: { from: 7, to: 10 },
  adults: 2,
  childrenAges: [5],
  meals: [],
  stars: [],
};

/** Rejections are the subject here: returns what a call threw. */
async function rejection(work: Promise<unknown>): Promise<unknown> {
  try {
    await work;
  } catch (error) {
    return error;
  }
  throw new Error('the database accepted the statement');
}

describe('SearchStore', () => {
  let pool: pg.Pool;
  let db: Db;
  let store: SearchStore;
  let kompasId: string;

  const offer = (supplierId: string, index: number, fields: Partial<OfferRecord> = {}) =>
    ({
      supplierId,
      externalOfferId: `0x${index.toString(16).padStart(8, '0')}`,
      request: { hotelId: String(16_000 + index) },
      hotelExternalId: String(16_000 + index),
      hotelName: `Hotel ${index}`,
      resortExternalId: '5',
      resortName: 'Antalya',
      stars: 5,
      category: '*****',
      room: 'STD ROOM',
      meal: 'UAI',
      checkIn: '2026-11-03',
      nights: 7,
      adults: 2,
      childrenAges: [5],
      price: 1000 + index,
      currency: 'USD',
      priceKgs: (1000 + index) * 87.5,
      fxRate: 87.5,
      hotelAvailability: 'yes',
      flightThere: 'few',
      flightBack: 'request',
      instantConfirmation: null,
      raw: { tour: 'Antalya for online' },
      ...fields,
    }) satisfies OfferRecord;

  const save = (fields: { queryHash?: string; partial?: boolean; offers?: OfferRecord[] } = {}) =>
    store.save({
      query: QUERY,
      queryHash: fields.queryHash ?? freshHash(),
      partial: fields.partial ?? false,
      supplierResults: [],
      durationMs: 1234,
      offers: fields.offers ?? [offer(kompasId, 1), offer(kompasId, 2)],
    });

  beforeAll(async () => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    store = new SearchStore(db, pool);
    const [kompas] = await db.select().from(suppliers).where(eq(suppliers.code, 'kompas'));
    kompasId = kompas!.id;
  });

  afterAll(async () => {
    await db
      .delete(searches)
      .where(sql`${searches.queryHash} LIKE ${`test-search-store-${runId}-%`}`);
    await pool.end();
  });

  it('stores a search with its offers in the order given, and reads a page back', async () => {
    const search = await save({ offers: [offer(kompasId, 2), offer(kompasId, 1)] });

    expect(search).toMatchObject({
      query: QUERY,
      partial: false,
      resultCount: 2,
      supplierResults: [],
      durationMs: 1234,
      managerId: null,
    });
    const page = await store.page(search.id, 1, 10);
    expect(page.map((row) => [row.rank, row.hotelName])).toEqual([
      [1, 'Hotel 2'],
      [2, 'Hotel 1'],
    ]);
    expect(toOfferSummary(page[0]!)).toEqual({
      id: page[0]!.id,
      supplier: 'kompas',
      hotel: 'Hotel 2',
      resort: 'Antalya',
      stars: 5,
      category: '*****',
      room: 'STD ROOM',
      meal: 'UAI',
      checkIn: '2026-11-03',
      nights: 7,
      adults: 2,
      childrenAges: [5],
      price: 1002,
      currency: 'USD',
      priceKgs: 87675,
      kgsRate: 87.5,
      hotelAvailability: 'yes',
      flightThere: 'few',
      flightBack: 'request',
      instantConfirmation: null,
    });
    expect(await store.findSearch(search.id)).toEqual(search);
  });

  it('writes a search of more offers than one statement takes, and pages through them', async () => {
    const many = Array.from({ length: SEARCH_WRITE_BATCH + 5 }, (_, index) =>
      offer(kompasId, index),
    );

    const search = await save({ offers: many });

    expect(search.resultCount).toBe(SEARCH_WRITE_BATCH + 5);
    const last = await store.page(search.id, 21, 50);
    expect(last.map((row) => row.rank)).toEqual([1001, 1002, 1003, 1004, 1005]);
    expect(last[4]!.hotelName).toBe(`Hotel ${SEARCH_WRITE_BATCH + 4}`);
    expect(await store.page(search.id, 22, 50)).toEqual([]);
  });

  it('keeps prices to the cent and the som price with its rate', async () => {
    const search = await save({
      offers: [offer(kompasId, 1, { price: 2753.72, priceKgs: 240950.5, fxRate: 87.5001 })],
    });

    const [row] = await store.page(search.id, 1, 1);

    expect(row).toMatchObject({ price: 2753.72, priceKgs: 240950.5, fxRate: 87.5001 });
  });

  it('finds the latest complete search of a request made within the time given', async () => {
    const queryHash = freshHash();
    const older = await save({ queryHash });
    const latest = await save({ queryHash });
    await save({ queryHash, partial: true });

    expect((await store.findReusable(queryHash, 60_000))?.id).toBe(latest.id);
    expect(older.id).not.toBe(latest.id);
    expect(await store.findReusable(freshHash(), 60_000)).toBeUndefined();
  });

  it('does not reuse a search older than the time given, nor a partial one', async () => {
    const queryHash = freshHash();
    const old = await save({ queryHash });
    await db
      .update(searches)
      .set({ createdAt: sql`now() - interval '6 minutes'` })
      .where(eq(searches.id, old.id));
    const partialHash = freshHash();
    await save({ queryHash: partialHash, partial: true });

    expect(await store.findReusable(queryHash, 5 * 60_000)).toBeUndefined();
    expect((await store.findReusable(queryHash, 10 * 60_000))?.id).toBe(old.id);
    expect(await store.findReusable(partialHash, 60_000)).toBeUndefined();
  });

  it('finds an offer by its id with its supplier, and nothing for an unknown id', async () => {
    const search = await save();
    const [first] = await store.page(search.id, 1, 1);

    expect(await store.findOffer(first!.id)).toEqual(first);
    expect(first).toMatchObject({ supplierCode: 'kompas', searchId: search.id, rank: 1 });
    expect(await store.findOffer('0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b')).toBeUndefined();
    expect(await store.findSearch('0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b')).toBeUndefined();
  });

  it('stores nothing of a search when one of its offers is refused', async () => {
    const queryHash = freshHash();

    const error = await rejection(
      save({ queryHash, offers: [offer(kompasId, 1), offer(kompasId, 2, { price: -1 })] }),
    );

    expect(findPgError(error)?.constraint).toBe('offers_price_check');
    expect(await db.select().from(searches).where(eq(searches.queryHash, queryHash))).toEqual([]);
  });

  it.each([
    ['a som price without its rate', { fxRate: null }, 'offers_kgs_check'],
    ['an availability it does not know', { flightBack: 'maybe' }, 'offers_flight_back_check'],
    ['six stars', { stars: 6 }, 'offers_stars_check'],
  ])('refuses an offer with %s', async (_case, fields, constraint) => {
    const error = await rejection(
      save({ offers: [offer(kompasId, 1, fields as Partial<OfferRecord>)] }),
    );

    expect(findPgError(error)).toMatchObject({ code: PgErrorCode.checkViolation, constraint });
  });

  it('removes the offers of a search with it', async () => {
    const search = await save();

    await db.delete(searches).where(eq(searches.id, search.id));

    expect(
      await db
        .select()
        .from(offers)
        .where(inArray(offers.searchId, [search.id])),
    ).toEqual([]);
  });
});
```

В файле 11 тестов (`it.each` по трём неверным предложениям — 3).

Тесты миграций, схемы и базы узнают о двух новых таблицах и одиннадцатой миграции: в `migrate.int-spec.ts` тест таймаута блокировки удаляет и новые таблицы (до `suppliers`, на который ссылается `offers`), в `schema.int-spec.ts` очистка `managers` захватывает `searches` (ссылается на `managers`) и `offers` (ссылается на `searches`), а список индексов — пять новых.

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

    expect(result).toEqual({ applied: 11 });
    const tables = await query<{ tablename: string }>(
      url,
      "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename",
    );
    expect(tables.map((row) => row.tablename)).toEqual([
      'login_attempts',
      'manager_sessions',
      'managers',
      'offers',
      'searches',
      'settings',
      'settings_history',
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
      'settings_set_updated_at',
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
    expect(await appliedRows(url)).toEqual([{ count: '11' }]);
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
    await query(url, 'DROP TABLE settings, settings_history');
    await query(url, 'DROP TABLE offers, searches');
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
    expect(await appliedRows(url)).toEqual([{ count: '11' }]);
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
    expect(results).toEqual([{ applied: 11 }, { applied: 0 }]);
    expect(await appliedRows(url)).toEqual([{ count: '11' }]);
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
    // Every table that refers to managers goes too: TRUNCATE refuses to leave a reference dangling.
    await pool.query(
      'TRUNCATE TABLE manager_sessions, settings, settings_history, offers, searches, managers',
    );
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
      'offers_pkey',
      'offers_search_id_rank_key',
      'searches_created_at_idx',
      'searches_pkey',
      'searches_query_hash_created_at_idx',
      'settings_history_pkey',
      'settings_pkey',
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
      'offers',
      'searches',
      'settings',
      'settings_history',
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

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL, в четырёх файлах:
- `search-store.int-spec.ts` не загружается: `Error: Cannot find module '../src/search/search-store.js' imported from …/apps/api/test/search-store.int-spec.ts`;
- `schema.int-spec.ts` — все 10 тестов: `beforeEach` падает на `TRUNCATE` (`relation "offers" does not exist`);
- `migrate.int-spec.ts` — 4 теста: `applies every migration to an empty database and records each one` (`{ applied: 10 }` вместо `{ applied: 11 }`), `applies nothing the second time` (`count: '10'`), `serialises two runners started at the same time: one applies, the other finds nothing` (`applied: 10`), `applies the lock timeout to the migration statements themselves` (`table "offers" does not exist`);
- `database.int-spec.ts` — `connects to the database of this run, with the schema migrated` (в списке таблиц нет `offers` и `searches`).

Строки `Test Files  4 failed | 72 passed (76)` и `Tests  15 failed | 1041 passed (1056)`.

- [ ] **Step 3: Схема и миграция**

Замените содержимое `apps/api/src/db/schema.ts` целиком на:

```ts
import type { SearchQuery, SearchSupplierStatus } from '@amin/contracts';
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  doublePrecision,
  index,
  integer,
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

/**
 * The settings an administrator changed (spec, section 4 «Настройки»), and only those: a key
 * without a row has the default of its description in code (`SETTINGS`, @amin/contracts). A value
 * is checked against that description whenever it is read, so a row an older release wrote never
 * breaks a newer one: a value that no longer passes falls back to the default.
 */
export const settings = pgTable('settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  /** The administrator who stored the value; empty for a row written outside the admin panel. */
  updatedBy: uuid('updated_by').references(() => managers.id, { onDelete: 'set null' }),
  updatedAt: updatedAt(),
});

/**
 * Every change of a setting: who changed what, from what, to what. Rows are only added. The id is
 * time-ordered (uuidv7) and changes of settings are written one at a time (SettingsStore), so the
 * id gives the order of the changes; the history is read newest first by it.
 */
export const settingsHistory = pgTable('settings_history', {
  id: uuid('id')
    .primaryKey()
    .default(sql`uuidv7()`),
  key: text('key').notNull(),
  /** The stored value before the change; NULL: there was none, the default was in force. */
  oldValue: jsonb('old_value'),
  /** The stored value after the change; NULL: it was removed, the default is in force. */
  newValue: jsonb('new_value'),
  managerId: uuid('manager_id').references(() => managers.id, { onDelete: 'set null' }),
  createdAt: createdAt(),
});

/*
 * Sales (spec, section 4 «Продажа»): every search and every offer it found. An offer is a snapshot
 * of what a supplier answered at that moment — what the manager or the AI showed the customer — and
 * is never updated; a price is never kept as reference data anywhere else. Both are removed 30 days
 * after the search (the cleanup job), except, from stage 4 on, the offers a lead refers to.
 */

/**
 * One search: the request as the server read it, what each supplier did, and whether the
 * results are partial. A search whose request was a name no
 * supplier knows is not stored: nobody was asked.
 */
export const searches = pgTable(
  'searches',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    /** Who searched in the admin panel; empty for a search of the AI (stage 4 adds its conversation). */
    managerId: uuid('manager_id').references(() => managers.id, { onDelete: 'set null' }),
    query: jsonb('query').$type<SearchQuery>().notNull(),
    /**
     * SHA-256 of the normalized request (hex): the cache finds an earlier search of the same request
     * by it (search/search-plan.ts, `queryHash`).
     */
    queryHash: text('query_hash').notNull(),
    /** A supplier did not answer in full (spec, section 11); such results are never reused. */
    partial: boolean('partial').notNull(),
    /** Offers stored with the search. */
    resultCount: integer('result_count').notNull(),
    /** What each supplier did: the `suppliers` of the API's answer. */
    supplierResults: jsonb('supplier_results').$type<SearchSupplierStatus[]>().notNull(),
    /** From the request to the stored results. */
    durationMs: integer('duration_ms').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    // The cache: the latest search of a request.
    index('searches_query_hash_created_at_idx').on(t.queryHash, t.createdAt),
    // The cleanup: the oldest searches first.
    index('searches_created_at_idx').on(t.createdAt),
    check('searches_result_count_check', sql`${t.resultCount} >= 0`),
  ],
);

/**
 * Places left, as the search reads them: `OFFER_AVAILABILITY` of @amin/contracts (a test checks
 * that the two lists agree).
 */
export const OFFER_AVAILABILITY_VALUES = ['yes', 'few', 'request', 'no', 'unknown'] as const;
/** The same list as SQL, for the CHECK constraints of the columns: `('yes', 'few', …)`. */
const OFFER_AVAILABILITY_SQL = sql.raw(
  `(${OFFER_AVAILABILITY_VALUES.map((value) => `'${value}'`).join(', ')})`,
);

/**
 * An offer a search found, in the common model, in the order of the results (`rank`, from 1:
 * cheapest first). Everything a recheck needs to ask the supplier again is in `request`, in the
 * adapter's own form; `raw` keeps what else the supplier said of the offer that we may show later
 * (tour, placement, return date, special offer).
 */
export const offers = pgTable(
  'offers',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    searchId: uuid('search_id')
      .notNull()
      .references(() => searches.id, { onDelete: 'cascade' }),
    rank: integer('rank').notNull(),
    // No cascade: suppliers are never deleted, and an offer a lead refers to must not vanish.
    supplierId: uuid('supplier_id')
      .notNull()
      .references(() => suppliers.id),
    /** The supplier's id of the offer (SAMO: the `id` of a price, `0x…`). */
    externalOfferId: text('external_offer_id').notNull(),
    request: jsonb('request').$type<Record<string, unknown>>().notNull(),
    hotelExternalId: text('hotel_external_id').notNull(),
    hotelName: text('hotel_name').notNull(),
    resortExternalId: text('resort_external_id').notNull(),
    resortName: text('resort_name').notNull(),
    /** 1 to 5, read from `category`; empty when it has no number. */
    stars: smallint('stars'),
    /** The category as the supplier writes it (`*****`, `HV-1`). */
    category: text('category'),
    room: text('room').notNull(),
    meal: text('meal').notNull(),
    checkIn: date('check_in', { mode: 'string' }).notNull(),
    nights: smallint('nights').notNull(),
    adults: smallint('adults').notNull(),
    childrenAges: smallint('children_ages')
      .array()
      .notNull()
      .default(sql`'{}'::smallint[]`),
    /** The supplier's price for the whole party, in `currency`. */
    price: numeric('price', { precision: 12, scale: 2, mode: 'number' }).notNull(),
    currency: text('currency').notNull(),
    /** `price` in som by `fx_rate`, for reference; both empty when the currency had no rate. */
    priceKgs: numeric('price_kgs', { precision: 14, scale: 2, mode: 'number' }),
    /** Som per unit of `currency` from the settings at the time of the search. */
    fxRate: numeric('fx_rate', { precision: 12, scale: 4, mode: 'number' }),
    hotelAvailability: text('hotel_availability', {
      enum: ['yes', 'few', 'request', 'no', 'unknown'],
    }).notNull(),
    flightThere: text('flight_there', {
      enum: ['yes', 'few', 'request', 'no', 'unknown'],
    }).notNull(),
    flightBack: text('flight_back', { enum: ['yes', 'few', 'request', 'no', 'unknown'] }).notNull(),
    /** Confirmed at once on booking; empty when the supplier did not say. */
    instantConfirmation: boolean('instant_confirmation'),
    raw: jsonb('raw').$type<Record<string, unknown>>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    // A page of the results; also "the offers of a search" for the cleanup (leading column).
    uniqueIndex('offers_search_id_rank_key').on(t.searchId, t.rank),
    check('offers_rank_check', sql`${t.rank} >= 1`),
    check('offers_stars_check', sql`${t.stars} between 1 and 5`),
    check('offers_price_check', sql`${t.price} >= 0`),
    check('offers_kgs_check', sql`(${t.priceKgs} is null) = (${t.fxRate} is null)`),
    check(
      'offers_hotel_availability_check',
      sql`${t.hotelAvailability} in ${OFFER_AVAILABILITY_SQL}`,
    ),
    check('offers_flight_there_check', sql`${t.flightThere} in ${OFFER_AVAILABILITY_SQL}`),
    check('offers_flight_back_check', sql`${t.flightBack} in ${OFFER_AVAILABILITY_SQL}`),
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
export type Search = typeof searches.$inferSelect;
export type NewSearch = typeof searches.$inferInsert;
export type Offer = typeof offers.$inferSelect;
export type NewOffer = typeof offers.$inferInsert;
```

Run: `pnpm --filter @amin/api db:generate --name search`

Expected: код выхода 0; в выводе `14 tables`, строки `offers 28 columns 1 indexes 2 fks`, `searches 9 columns 2 indexes 1 fks` и `[✓] Your SQL migration file ➜ drizzle/0010_search.sql 🚀`. Появились `apps/api/drizzle/0010_search.sql` и `apps/api/drizzle/meta/0010_snapshot.json`, в `_journal.json` — запись `0010_search`. Снимок и журнал остаются такими, какими их создал drizzle-kit.

Сравните `apps/api/drizzle/0010_search.sql` с текстом ниже (его выдал drizzle-kit 0.31.11 по этой схеме) — он должен совпасть до символа, кроме перевода строки в конце: drizzle-kit пишет файл без него (например, `diff <(cat apps/api/drizzle/0010_search.sql; echo) файл-с-текстом-ниже`). Отличие означает расхождение схемы: остановитесь и сообщите.

```sql
CREATE TABLE "offers" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"search_id" uuid NOT NULL,
	"rank" integer NOT NULL,
	"supplier_id" uuid NOT NULL,
	"external_offer_id" text NOT NULL,
	"request" jsonb NOT NULL,
	"hotel_external_id" text NOT NULL,
	"hotel_name" text NOT NULL,
	"resort_external_id" text NOT NULL,
	"resort_name" text NOT NULL,
	"stars" smallint,
	"category" text,
	"room" text NOT NULL,
	"meal" text NOT NULL,
	"check_in" date NOT NULL,
	"nights" smallint NOT NULL,
	"adults" smallint NOT NULL,
	"children_ages" smallint[] DEFAULT '{}'::smallint[] NOT NULL,
	"price" numeric(12, 2) NOT NULL,
	"currency" text NOT NULL,
	"price_kgs" numeric(14, 2),
	"fx_rate" numeric(12, 4),
	"hotel_availability" text NOT NULL,
	"flight_there" text NOT NULL,
	"flight_back" text NOT NULL,
	"instant_confirmation" boolean,
	"raw" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "offers_rank_check" CHECK ("offers"."rank" >= 1),
	CONSTRAINT "offers_stars_check" CHECK ("offers"."stars" between 1 and 5),
	CONSTRAINT "offers_price_check" CHECK ("offers"."price" >= 0),
	CONSTRAINT "offers_kgs_check" CHECK (("offers"."price_kgs" is null) = ("offers"."fx_rate" is null)),
	CONSTRAINT "offers_hotel_availability_check" CHECK ("offers"."hotel_availability" in ('yes', 'few', 'request', 'no', 'unknown')),
	CONSTRAINT "offers_flight_there_check" CHECK ("offers"."flight_there" in ('yes', 'few', 'request', 'no', 'unknown')),
	CONSTRAINT "offers_flight_back_check" CHECK ("offers"."flight_back" in ('yes', 'few', 'request', 'no', 'unknown'))
);
--> statement-breakpoint
CREATE TABLE "searches" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"manager_id" uuid,
	"query" jsonb NOT NULL,
	"query_hash" text NOT NULL,
	"partial" boolean NOT NULL,
	"result_count" integer NOT NULL,
	"supplier_results" jsonb NOT NULL,
	"duration_ms" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "searches_result_count_check" CHECK ("searches"."result_count" >= 0)
);
--> statement-breakpoint
ALTER TABLE "offers" ADD CONSTRAINT "offers_search_id_searches_id_fk" FOREIGN KEY ("search_id") REFERENCES "public"."searches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offers" ADD CONSTRAINT "offers_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "searches" ADD CONSTRAINT "searches_manager_id_managers_id_fk" FOREIGN KEY ("manager_id") REFERENCES "public"."managers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "offers_search_id_rank_key" ON "offers" USING btree ("search_id","rank");--> statement-breakpoint
CREATE INDEX "searches_query_hash_created_at_idx" ON "searches" USING btree ("query_hash","created_at");--> statement-breakpoint
CREATE INDEX "searches_created_at_idx" ON "searches" USING btree ("created_at");
```

Рукописной миграции нет: у новых таблиц нет `updated_at` (строки не меняются), триггер не нужен.

Run: `pnpm --filter @amin/api db:check && pnpm --filter @amin/api db:generate`

Expected: код выхода 0; `Everything's fine 🐶🔥`, затем `No schema changes, nothing to migrate 😴`.

- [ ] **Step 4: Хранилище поисков**

Создайте `apps/api/src/search/search-store.ts`:

```ts
import type { OfferSummary, SearchQuery, SearchSupplierStatus } from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, between, desc, eq, getTableColumns, gt, sql } from 'drizzle-orm';
import type pg from 'pg';
import { type Db, withTransaction } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import {
  type NewOffer,
  type Offer,
  offers,
  type Search,
  searches,
  suppliers,
} from '../db/schema.js';

/**
 * Offers per INSERT. An offer is 26 parameters, so a batch stays far below PostgreSQL's 65 535
 * parameters per statement; a search of a few thousand offers is a handful of statements.
 */
export const SEARCH_WRITE_BATCH = 1_000;

/** An offer to store: everything but the ids and the order, which the store gives it. */
export type OfferRecord = Omit<NewOffer, 'id' | 'searchId' | 'rank' | 'createdAt'>;

/** A search to store with its offers, in the order of the results. */
export interface SearchRecord {
  managerId?: string;
  query: SearchQuery;
  queryHash: string;
  partial: boolean;
  supplierResults: SearchSupplierStatus[];
  durationMs: number;
  offers: readonly OfferRecord[];
}

/** An offer as read back, with its supplier's code. */
export type StoredOffer = Offer & { supplierCode: string };

/** The short fields of an offer for a list of results. */
export function toOfferSummary(offer: StoredOffer): OfferSummary {
  return {
    id: offer.id,
    supplier: offer.supplierCode,
    hotel: offer.hotelName,
    resort: offer.resortName,
    stars: offer.stars,
    category: offer.category,
    room: offer.room,
    meal: offer.meal,
    checkIn: offer.checkIn,
    nights: offer.nights,
    adults: offer.adults,
    childrenAges: offer.childrenAges,
    price: offer.price,
    currency: offer.currency,
    priceKgs: offer.priceKgs,
    kgsRate: offer.fxRate,
    hotelAvailability: offer.hotelAvailability,
    flightThere: offer.flightThere,
    flightBack: offer.flightBack,
    instantConfirmation: offer.instantConfirmation,
  };
}

/**
 * Searches and their offers in the database. A search is written once, with all its offers, in one
 * short transaction after every supplier has answered (no supplier is waited for inside it), and
 * never changed; reads are by the indexes of the tables.
 */
@Injectable()
export class SearchStore {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
  ) {}

  /** Stores the search and its offers (`rank` 1, 2, … in the given order). */
  async save(record: SearchRecord): Promise<Search> {
    return withTransaction(this.pool, async (tx) => {
      const [search] = await tx
        .insert(searches)
        .values({
          managerId: record.managerId ?? null,
          query: record.query,
          queryHash: record.queryHash,
          partial: record.partial,
          resultCount: record.offers.length,
          supplierResults: record.supplierResults,
          durationMs: record.durationMs,
        })
        .returning();
      for (let start = 0; start < record.offers.length; start += SEARCH_WRITE_BATCH) {
        const batch = record.offers.slice(start, start + SEARCH_WRITE_BATCH);
        await tx.insert(offers).values(
          batch.map((offer, index) => ({
            ...offer,
            searchId: search!.id,
            rank: start + index + 1,
          })),
        );
      }
      return search!;
    });
  }

  /**
   * The latest complete search of the request (by `queryHash`) made within `maxAgeMs`, counted by
   * the database's clock; undefined when there is none. A partial one is never reused.
   */
  async findReusable(queryHash: string, maxAgeMs: number): Promise<Search | undefined> {
    const [search] = await this.db
      .select()
      .from(searches)
      .where(
        and(
          eq(searches.queryHash, queryHash),
          eq(searches.partial, false),
          gt(searches.createdAt, sql`now() - make_interval(secs => ${maxAgeMs / 1_000})`),
        ),
      )
      .orderBy(desc(searches.createdAt))
      .limit(1);
    return search;
  }

  async findSearch(id: string): Promise<Search | undefined> {
    const [search] = await this.db.select().from(searches).where(eq(searches.id, id)).limit(1);
    return search;
  }

  /** Page `page` (from 1) of a search's offers, `size` to a page, cheapest first. */
  async page(searchId: string, page: number, size: number): Promise<StoredOffer[]> {
    const first = (page - 1) * size + 1;
    return this.db
      .select({ ...getTableColumns(offers), supplierCode: suppliers.code })
      .from(offers)
      .innerJoin(suppliers, eq(suppliers.id, offers.supplierId))
      .where(and(eq(offers.searchId, searchId), between(offers.rank, first, first + size - 1)))
      .orderBy(asc(offers.rank));
  }

  async findOffer(id: string): Promise<StoredOffer | undefined> {
    const [offer] = await this.db
      .select({ ...getTableColumns(offers), supplierCode: suppliers.code })
      .from(offers)
      .innerJoin(suppliers, eq(suppliers.id, offers.supplierId))
      .where(eq(offers.id, id))
      .limit(1);
    return offer;
  }
}
```

- [ ] **Step 5: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  76 passed (76)` и `Tests  1067 passed (1067)`.

- [ ] **Step 6: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  76 passed (76)` и `Tests  1067 passed (1067)`.

- [ ] **Step 7: Коммит**

```bash
git add apps/api/src apps/api/drizzle apps/api/test
git commit -m "feat(search): searches and their offers in the database" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 3: Поиск и перепроверка в адаптере SAMO

Контракт адаптера получает поиск и перепроверку в общей модели; адаптер SAMO делает их через `SearchTour_PRICES`, валюту направления берёт из `SearchTour_CURRENCIES`. Производные образцы ответов.

**Files:**
- Modify: `apps/api/src/suppliers/travel-supplier.ts` (весь файл: `SupplierSearchQuery`, `SupplierOffer`, `SupplierOfferSnapshot`, `SupplierRecheck`, `isSellable`, методы `searchOffers`, `recheckOffer`)
- Create: `apps/api/src/suppliers/samo/samo-prices.ts`
- Modify: `apps/api/src/suppliers/samo/samo-adapter.ts` (весь файл: `readRows`, `readPrices`, `CurrencySchema`, `searchOffers`, `recheckOffer`, возможности `search` и `recheck`)
- Create: `apps/api/test/fixtures/samo/SearchTour_PRICES.json`, `apps/api/test/fixtures/samo/SearchTour_CURRENCIES.json`
- Modify: `apps/api/test/fixtures/samo/README.md` (весь файл: два новых образца)
- Test: `apps/api/src/suppliers/samo/samo-prices.spec.ts`, `apps/api/src/suppliers/travel-supplier.spec.ts`, `apps/api/test/samo-adapter-search.int-spec.ts`
- Test: `apps/api/test/samo-adapter.int-spec.ts`, `apps/api/test/catalog-sync.int-spec.ts` (весь файл каждый: возможности адаптера; тестовый адаптер с новыми методами)

**Interfaces:**
- Consumes (часть 1): `SamoTransport`, `samoBoolean`, `samoDate`, `samoDecimal`, `samoInteger`, `samoList`, `samoOptional`, `samoOptionalBoolean`, `SupplierError`, `FakeSamoServer`; (часть 2): `unreadableRowsAllowed`; (Task 1): `OfferAvailability`, `OFFER_AVAILABILITY`, `SUPPLIER_ERROR_KINDS`; (Task 2): `OFFER_AVAILABILITY_VALUES`.
- Produces: `SupplierSearchQuery`, `SupplierOfferRequest`, `SupplierOffer`, `SupplierOfferSnapshot`, `SupplierRecheck`, `isSellable(offer)`; `TravelSupplier.searchOffers(query, page, options?): Promise<SupplierListing<SupplierOffer>>`, `TravelSupplier.recheckOffer(snapshot, options?): Promise<SupplierRecheck>`; `SAMO_SEARCH_GROUPING` (32), `SAMO_RECHECK_GROUPING` (63), `SAMO_MAX_PRICE`, `SAMO_MAX_NIGHTS` (366), `SAMO_PRICE_FLAGS`, `PriceSchema`, `PricesAnswerSchema`, `availabilityOf`, `hotelAvailabilityOf`, `flightAvailabilityOf`, `SamoOfferRequestSchema`, `SamoOfferRequest`, `SamoPriceContext`, `toSupplierOffer`, `searchParams`, `recheckParams`, `findRechecked`; `readRows(action, values, row, map)`, `readPrices(values, context)`, `CurrencySchema`, `SAMO_CURRENCY_TTL_MS`; `SamoAdapter.capabilities` — `reference`, `hotels`, `search`, `recheck`.

- [ ] **Step 1: Написать падающие тесты и образцы**

Образцы — производные (README папки): `SearchTour_PRICES.json` из `docs/discovery/samples/samo-docs/SearchTour_PRICES.doc.xml`, `SearchTour_CURRENCIES.json` из `SearchTour_CURRENCIES.doc.xml`.

Создайте `apps/api/test/fixtures/samo/SearchTour_PRICES.json`:

```json
{
  "SearchTour_PRICES": {
    "prices": [
      {
        "id": "0x0100167AA20000000200000006A2D3000000000003000000000000000D00004093000000040000000500000073000000000000000000000001",
        "checkIn": "20140215",
        "checkOut": "20140228",
        "hotelCheckIn": "20140216",
        "hotelCheckOut": "20140228",
        "nights": "13",
        "adult": "1",
        "child": "0",
        "infant": "0",
        "childNoBed": "0",
        "tour": "Antalya for online",
        "tourKey": "3",
        "tourRequest": "0",
        "tourUrl": "",
        "programType": "Стандарт",
        "programTypeKey": "1",
        "programTypeUrl": "",
        "partnerIncoming": "Travel Profi",
        "partnerIncomingKey": "31667",
        "town": "Antalya",
        "townKey": "5",
        "hotel": "Adora Golf Resort",
        "hotelKey": "16531",
        "star": "*****",
        "starKey": "5",
        "meal": "UAI",
        "mealKey": "115",
        "mealNote": "",
        "mealUrl": "",
        "room": "STD ROOM",
        "roomKey": "4",
        "roomNote": "Прекрасный двухместный номер",
        "htPlace": "SNGL",
        "htPlaceKey": "5",
        "price": "601",
        "currency": "USD",
        "currencyKey": "2",
        "convertedPrice": "18030 RUB",
        "convertedCurrencyKey": "1",
        "hotelAvailability": "YYFR",
        "spo": "",
        "spoKey": "0",
        "spoNote": "",
        "spoMaxCommission": "",
        "spoFixCommission": "",
        "spoAddCommission": "",
        "spoEarlyBooking": "",
        "externalCancelDate": "",
        "externalCancelPenalty": "",
        "externalCancelPenaltyCurr": "",
        "stopSale": "",
        "stopSpog": "",
        "packetType": "0",
        "hotelUrl": "http://192.168.0.38/tour/hotels?samo_action=hotel&HOTELINC=16531",
        "attributes": [
          {
            "id": "57",
            "name": "Рекомендуем",
            "note": "Мы очень рекомендуем вам этот отель, ибо он нам дает большую комиссию",
            "icon": "http://192.168.0.38/tour/data/hotelparam/hp_57_56702547.png"
          },
          {
            "id": "59",
            "name": "Семейный",
            "note": "",
            "icon": "http://192.168.0.38/tour/data/hotelparam/hp_59_56702549.png"
          },
          {
            "id": "60",
            "name": "Молодежный",
            "note": "",
            "icon": "http://192.168.0.38/tour/data/hotelparam/hp_60_56702550.png"
          },
          {
            "id": "61",
            "name": "Активный",
            "note": "",
            "icon": "http://192.168.0.38/tour/data/hotelparam/hp_61_56702551.png"
          }
        ],
        "listTime": "18:00, 22:30",
        "bron": "1",
        "momentConfirm": "",
        "crossTour": "0",
        "best": "0",
        "paymentschedule": "0",
        "stats": "1",
        "color": "white",
        "freights": {
          "econom": {
            "in": "Y",
            "out": "Y"
          },
          "busines": {
            "in": "Y",
            "out": "Y",
            "surcharge": {
              "in": {
                "price": "100",
                "currencyAlias": "USD",
                "currencyKey": "2",
                "converted": "3000 RUB"
              },
              "out": {
                "price": "100",
                "currencyAlias": "USD",
                "currencyKey": "2",
                "converted": "3000 RUB"
              },
              "total": {
                "price": "200",
                "currencyAlias": "USD",
                "currencyKey": "2",
                "converted": "6000 RUB"
              }
            }
          },
          "comfort": {
            "in": "Y",
            "out": "Y"
          },
          "premium": {
            "in": "N",
            "out": "N"
          }
        },
        "stateFromKey": "22",
        "townFromKey": "2",
        "stateKey": "6",
        "grouped": "0",
        "note": "",
        "freightExternal": "N",
        "external": "0",
        "transportCodeKey": "1",
        "HotelLatitude": "",
        "HotelLongitude": "",
        "hotelRegistryCode": "SAMO_30650",
        "hotelRegistryUrl": "https://hotel.registry.org/hotels/30650",
        "hotelRegistryDate": "20260403",
        "hotelCount": "1",
        "programTypeIcon": "322679419",
        "programTypeNote": "Примечание/описание типа программы."
      }
    ]
  }
}
```

Создайте `apps/api/test/fixtures/samo/SearchTour_CURRENCIES.json`:

```json
{
  "SearchTour_CURRENCIES": [
    {
      "id": "3",
      "name": "euro",
      "nameAlt": "евро",
      "rates": [
        {
          "id": "3",
          "nominal": "1",
          "value": "1",
          "currencyISO": "EUR",
          "alias": "EUR"
        },
        {
          "id": "1",
          "nominal": "1",
          "value": "83.18",
          "currencyISO": "RUB",
          "alias": "RUB"
        }
      ],
      "selected": "0",
      "currencyISO": "EUR",
      "alias": "EUR"
    },
    {
      "id": "1",
      "name": "ruble",
      "nameAlt": "рубль",
      "rates": [
        {
          "id": "3",
          "nominal": "1",
          "value": "0.01202212",
          "currencyISO": "EUR",
          "alias": "EUR"
        },
        {
          "id": "1",
          "nominal": "1",
          "value": "1",
          "currencyISO": "RUB",
          "alias": "RUB"
        }
      ],
      "selected": "1",
      "currencyISO": "RUB",
      "alias": "RUB"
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

| Файл                         | Источник                                                                                                                       | Что изменено                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SearchTour_TOWNFROMS.json`  | `docs/discovery/samples/samo-docs/SearchTour_TOWNFROMS.api-page.json` — пример «Формат ответа» JSON со страницы `onlinest:api` | только отступы (Prettier); данные те же. Поля `stateFromKey` и `stateFromName` из XML-примера страницы метода (`SearchTour_TOWNFROMS.doc.xml`) не добавлены: какой набор полей отдают поставщики, покажет часть 7                                                                                                                                                                                                                                   |
| `SearchTour_STATES.json`     | `SearchTour_STATES.doc.xml` (страница `onlinest:api:searchtour:states`)                                                        | XML → JSON по правилу выше. `nameAlt` в примере нет: `name` здесь по-русски                                                                                                                                                                                                                                                                                                                                                                         |
| `SearchTour_TOWNS.json`      | `SearchTour_TOWNS.doc.xml` (`onlinest:api:searchtour:towns`)                                                                   | XML → JSON по правилу выше                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `SearchTour_MEALS.json`      | `SearchTour_MEALS.doc.xml` (`onlinest:api:searchtour:meals`)                                                                   | XML → JSON по правилу выше                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `SearchTour_HOTELS.json`     | `SearchTour_HOTELS.doc.xml` (`onlinest:api:searchtour:hotels`)                                                                 | XML → JSON по правилу выше. В XML-примере ошибка — `<registry_date>20260403</registry_url>`: перенесено как поле `registry_date` со значением `"20260403"`. Поля `registry_*` есть не у всех отелей — у остальных ключа нет, как в XML (справочник, вопрос 21)                                                                                                                                                                                      |
| `SearchTour_CURRENCIES.json` | `SearchTour_CURRENCIES.doc.xml` (`onlinest:api:searchtour:currencies`)                                                         | XML → JSON по правилу выше; вложенный список `<rates><rate>` — массив `rates`                                                                                                                                                                                                                                                                                                                                                                       |
| `SearchTour_PRICES.json`     | `SearchTour_PRICES.doc.xml` (`onlinest:api:searchtour:prices`)                                                                 | XML → JSON по правилу выше, но значение под именем метода — объект: список `<prices><price>` — массив `prices` (как во фрагменте JSON release notes 2025.11: `prices` рядом с `part`, `surcharge`, `freights`); `<attributes><attribute>` — массив `attributes`, `<freights>` — вложенные объекты (`econom.in`, `busines.surcharge.total.price`); `&amp;` в `hotelUrl` — `&`. Даты примера — 2014 год: тесты, которым важна дата, задают ответ сами |

Большие справочники (тысячи отелей на направление) в файлы не кладутся: тесты синхронизации и объёма строят их сами.
```

Создайте `apps/api/src/suppliers/samo/samo-prices.spec.ts`:

```ts
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { SupplierError } from '../supplier-error.js';
import type { SupplierOffer, SupplierSearchQuery } from '../travel-supplier.js';
import { readPrices } from './samo-adapter.js';
import {
  availabilityOf,
  findRechecked,
  flightAvailabilityOf,
  hotelAvailabilityOf,
  PricesAnswerSchema,
  recheckParams,
  type SamoOfferRequest,
  type SamoPriceContext,
  searchParams,
} from './samo-prices.js';

/** The derived answers of the fake SAMO server (`apps/api/test/fixtures/samo`, see its README). */
const FIXTURES_DIR = path.resolve(import.meta.dirname, '../../../test/fixtures/samo');
const fixtureText = readFileSync(path.join(FIXTURES_DIR, 'SearchTour_PRICES.json'), 'utf8');
const fixture = JSON.parse(fixtureText) as { SearchTour_PRICES: { prices: object[] } };
/** The one price of the documentation's example, as the fixture carries it. */
const PRICE = fixture.SearchTour_PRICES.prices[0] as Record<string, unknown>;

const CONTEXT: SamoPriceContext = {
  departureId: '2',
  countryId: '6',
  adults: 1,
  childrenAges: [],
  currencyId: '1',
};

const QUERY: SupplierSearchQuery = {
  departureId: '2',
  countryId: '6',
  resortIds: [],
  mealIds: [],
  starGroupIds: [],
  checkIn: { from: '2026-11-01', to: '2026-11-07' },
  nights: { from: 7, to: 10 },
  adults: 2,
  childrenAges: [],
};

const offersOf = (prices: unknown[], context = CONTEXT) => readPrices(prices, context).items;
const one = (fields: Record<string, unknown> = {}): SupplierOffer =>
  offersOf([{ ...PRICE, ...fields }])[0]!;

describe('a SAMO price as an offer', () => {
  it('reads the example of the documentation', () => {
    const answer = PricesAnswerSchema.parse(fixture.SearchTour_PRICES);

    expect(readPrices(answer, CONTEXT)).toEqual({
      items: [
        {
          externalId:
            '0x0100167AA20000000200000006A2D3000000000003000000000000000D00004093000000040000000500000073000000000000000000000001',
          hotelExternalId: '16531',
          hotelName: 'Adora Golf Resort',
          resortExternalId: '5',
          resortName: 'Antalya',
          category: '*****',
          room: 'STD ROOM',
          meal: 'UAI',
          checkIn: '2014-02-15',
          nights: 13,
          price: 601,
          currency: 'USD',
          // `YYFR`: a quarter of the stay on request.
          hotelAvailability: 'request',
          flightThere: 'yes',
          flightBack: 'yes',
          // `<momentConfirm></momentConfirm>`: an empty flag is "no".
          instantConfirmation: false,
          stopSale: false,
          request: {
            departureId: '2',
            countryId: '6',
            hotelId: '16531',
            checkIn: '2014-02-15',
            nights: 13,
            adults: 1,
            childrenAges: [],
            currencyId: '1',
            roomKey: '4',
            mealKey: '115',
            placementKey: '5',
            tourKey: '3',
            programTypeKey: '1',
          },
          details: {
            tour: 'Antalya for online',
            programType: 'Стандарт',
            placement: 'SNGL',
            checkOut: '2014-02-28',
            hotelAvailability: 'YYFR',
            // `<bron>1</bron>`: kept, not acted on.
            bookable: true,
          },
        },
      ],
      skipped: 0,
      problems: [],
    });
  });

  it('reads numbers and flags in every form SAMO sends them', () => {
    expect(
      one({ nights: 7, price: 2753.72, hotelKey: 16531, momentConfirm: true, stopSale: false }),
    ).toMatchObject({
      nights: 7,
      price: 2753.72,
      hotelExternalId: '16531',
      instantConfirmation: true,
    });
    expect(one({ momentConfirm: '1', stopSale: '1' })).toMatchObject({
      instantConfirmation: true,
      stopSale: true,
    });
    expect(one({ stopSpog: 1 }).stopSale).toBe(true);
  });

  it('leaves out what it keeps but does not need when it is missing or malformed', () => {
    const offer = one({
      star: '',
      room: null,
      roomKey: 'four',
      momentConfirm: 'maybe',
      checkOut: '2014-02',
      freights: 'none',
      hotelAvailability: undefined,
    });

    expect(offer.category).toBeUndefined();
    expect(offer.room).toBe('');
    expect(offer.request).not.toHaveProperty('roomKey');
    expect(offer).not.toHaveProperty('instantConfirmation');
    expect(offer.details).not.toHaveProperty('checkOut');
    expect(offer).toMatchObject({
      flightThere: 'unknown',
      flightBack: 'unknown',
      hotelAvailability: 'unknown',
    });
  });

  it.each([
    ['an object with its prices', { prices: [PRICE] }, 1],
    ['a plain list of prices', [PRICE], 1],
    ['an object with an empty list', { prices: [] }, 0],
    ['an object whose list is an empty element', { prices: '' }, 0],
    ['an object without prices', { part: true }, 0],
  ])('takes the answer as %s', (_form, value, count) => {
    expect(PricesAnswerSchema.parse(value)).toHaveLength(count);
  });

  it('refuses an answer that is neither a list nor an object with a list', () => {
    expect(PricesAnswerSchema.safeParse({ prices: { price: PRICE } }).success).toBe(false);
    expect(PricesAnswerSchema.safeParse('no prices').success).toBe(false);
  });

  it('leaves out a price without a field an offer needs, saying where, and keeps the rest', () => {
    const prices: Record<string, unknown>[] = Array.from({ length: 150 }, (_, index) => ({
      ...PRICE,
      id: `0x${index}`,
    }));
    prices[3] = { ...PRICE, hotelKey: '' };

    const listing = readPrices(prices, CONTEXT);

    expect(listing.items).toHaveLength(149);
    expect(listing).toMatchObject({ skipped: 1, problems: ['[3].hotelKey'] });
  });

  it.each([
    ['without an id', { id: '' }, '[0].id'],
    ['without a price', { price: '' }, '[0].price'],
    ['with a negative price', { price: '-1' }, '[0].price'],
    ['without a currency', { currency: '' }, '[0].currency'],
    ['with a date out of the calendar', { checkIn: '20140231' }, '[0].checkIn'],
    ['without nights', { nights: '0' }, '[0].nights'],
    ['with a price over what an offer can hold', { price: '10000000000' }, '[0].price'],
    ['with more nights than a year', { nights: '367' }, '[0].nights'],
  ])('fails with unknown when every price is %s', (_case, fields, where) => {
    let error: unknown;
    try {
      readPrices(
        [
          { ...PRICE, ...fields },
          { ...PRICE, ...fields },
        ],
        CONTEXT,
      );
    } catch (caught) {
      error = caught;
    }

    expect(error).toBeInstanceOf(SupplierError);
    expect(error).toMatchObject({ code: 'unknown', action: 'SearchTour_PRICES' });
    expect((error as SupplierError).detail).toContain(`SearchTour_PRICES${where}`);
  });
});

describe('places', () => {
  it.each([
    ['Y', 'yes'],
    ['F', 'few'],
    ['R', 'request'],
    ['N', 'no'],
    ['y', 'yes'],
    ['', 'unknown'],
    ['4', 'unknown'],
    [undefined, 'unknown'],
  ])('reads the code %j as %s', (code, availability) => {
    expect(availabilityOf(code)).toBe(availability);
  });

  it.each([
    ['YYYY', 'yes'],
    ['YYFY', 'few'],
    ['YFRY', 'request'],
    ['YYYN', 'no'],
    ['YX?N', 'no'],
    ['YYXY', 'unknown'],
    ['', 'unknown'],
    [undefined, 'unknown'],
  ])('reads the hotel quarters %j as %s', (codes, availability) => {
    expect(hotelAvailabilityOf(codes)).toBe(availability);
  });

  it('reads the flights of the economy class, there and back', () => {
    const freights = { econom: { in: 'F', out: 'N' }, busines: { in: 'Y', out: 'Y' } };

    expect(flightAvailabilityOf(freights, 'in')).toBe('few');
    expect(flightAvailabilityOf(freights, 'out')).toBe('no');
    expect(flightAvailabilityOf({ busines: { in: 'Y' } }, 'in')).toBe('unknown');
    expect(flightAvailabilityOf(undefined, 'in')).toBe('unknown');
  });
});

describe('the parameters of a price request', () => {
  it('asks for the cheapest price of each hotel, cheapest first, with every flag set', () => {
    expect(searchParams(QUERY, 1, '2')).toEqual({
      TOWNFROMINC: '2',
      STATEINC: '6',
      CHECKIN_BEG: '20261101',
      CHECKIN_END: '20261107',
      NIGHTS_FROM: 7,
      NIGHTS_TILL: 10,
      ADULT: 2,
      CHILD: 0,
      CURRENCY: '2',
      FREIGHT: 1,
      FILTER: 1,
      MOMENT_CONFIRM: 0,
      WITHOUT_PROMO: 0,
      CHILD_IN_BED: 0,
      COMFORTABLE_SEATS: 0,
      DYN_SEPARATE: 0,
      PARTITION_PRICE: 32,
      SORT: 'ASC',
      PRICEPAGE: 1,
    });
  });

  it('adds the ages of children and the filters a query has', () => {
    const params = searchParams(
      {
        ...QUERY,
        childrenAges: [3, 12],
        resortIds: ['5', '4302'],
        mealIds: ['126'],
        starGroupIds: ['4', '484'],
      },
      2,
      '2',
    );

    expect(params).toMatchObject({
      CHILD: 2,
      AGES: '3,12',
      TOWNS: '5,4302',
      MEALS: '126',
      STARS: '4,484',
      PRICEPAGE: 2,
    });
  });

  it('rechecks an offer on its own date, nights, hotel and party, grouped by its variants', () => {
    const request: SamoOfferRequest = {
      departureId: '2',
      countryId: '6',
      hotelId: '16531',
      checkIn: '2026-11-03',
      nights: 7,
      adults: 2,
      childrenAges: [5],
      currencyId: '1',
    };

    expect(recheckParams(request)).toEqual({
      TOWNFROMINC: '2',
      STATEINC: '6',
      CHECKIN_BEG: '20261103',
      CHECKIN_END: '20261103',
      NIGHTS_FROM: 7,
      NIGHTS_TILL: 7,
      ADULT: 2,
      CHILD: 1,
      AGES: '5',
      CURRENCY: '1',
      HOTELS: '16531',
      FREIGHT: 1,
      FILTER: 1,
      MOMENT_CONFIRM: 0,
      WITHOUT_PROMO: 0,
      CHILD_IN_BED: 0,
      COMFORTABLE_SEATS: 0,
      DYN_SEPARATE: 0,
      PARTITION_PRICE: 63,
      SORT: 'ASC',
      PRICEPAGE: 1,
    });
  });
});

describe('the offer of a recheck', () => {
  const original = one();
  const request = original.request as SamoOfferRequest;

  it('is the price with the same id', () => {
    const offers = [one({ id: '0xother', price: '500' }), one({ price: '650' })];

    expect(findRechecked(offers, original.externalId, request)?.price).toBe(650);
  });

  it('is the cheapest price with the same keys when the id is not there', () => {
    const offers = [
      one({ id: '0xa', price: '700' }),
      one({ id: '0xb', price: '640' }),
      one({ id: '0xc', price: '500', mealKey: '116' }),
      one({ id: '0xd', price: '400', checkIn: '20140216' }),
    ];

    expect(findRechecked(offers, original.externalId, request)?.externalId).toBe('0xb');
  });

  it('is nothing when no price has the same keys', () => {
    const offers = [one({ id: '0xa', roomKey: '9' }), one({ id: '0xb', nights: '12' })];

    expect(findRechecked(offers, original.externalId, request)).toBeUndefined();
  });
});

/**
 * Stage 2 plan, section 7: reading a large answer must not block the process for long — at most a
 * few tens of milliseconds per page. 2 000 prices of the documentation's example (about 5 MB) are
 * parsed from text, checked and turned into offers; the best of three runs counts (the first one
 * warms the code up).
 */
describe('a large answer', () => {
  it('is read within a few tens of milliseconds', () => {
    const PRICES = 2_000;
    const text = JSON.stringify({
      SearchTour_PRICES: {
        prices: Array.from({ length: PRICES }, (_, index) => ({
          ...PRICE,
          id: `0x${index.toString(16)}`,
          hotelKey: String(16_000 + index),
          price: String(500 + index),
        })),
      },
    });
    const runs: { parseMs: number; readMs: number }[] = [];
    let offers = 0;
    for (let run = 0; run < 3; run += 1) {
      const started = performance.now();
      const body = JSON.parse(text) as { SearchTour_PRICES: unknown };
      const parsed = performance.now();
      offers = readPrices(PricesAnswerSchema.parse(body.SearchTour_PRICES), CONTEXT).items.length;
      runs.push({ parseMs: parsed - started, readMs: performance.now() - parsed });
    }
    const best = runs.reduce((fastest, run) =>
      fastest.parseMs + fastest.readMs <= run.parseMs + run.readMs ? fastest : run,
    );

    expect(offers).toBe(PRICES);
    // The bound leaves room for a slow CI machine; the numbers are printed for the record.
    expect(best.parseMs + best.readMs).toBeLessThan(250);
    console.info(
      `SearchTour_PRICES, ${PRICES} prices, ${Math.round(text.length / 1024)} KiB: JSON.parse ${best.parseMs.toFixed(1)} ms, schema and offers ${best.readMs.toFixed(1)} ms`,
    );
  });
});
```

Создайте `apps/api/src/suppliers/travel-supplier.spec.ts`:

```ts
import { OFFER_AVAILABILITY, SUPPLIER_ERROR_KINDS } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { OFFER_AVAILABILITY_VALUES } from '../db/schema.js';
import { SUPPLIER_ERROR_CODES } from './supplier-error.js';
import { isSellable, type SupplierOffer } from './travel-supplier.js';

const OFFER: SupplierOffer = {
  externalId: '0x01',
  hotelExternalId: '16531',
  hotelName: 'Adora Golf Resort',
  resortExternalId: '5',
  resortName: 'Antalya',
  room: 'STD ROOM',
  meal: 'UAI',
  checkIn: '2026-11-03',
  nights: 7,
  price: 601,
  currency: 'USD',
  hotelAvailability: 'yes',
  flightThere: 'yes',
  flightBack: 'yes',
  stopSale: false,
  request: {},
  details: {},
};

describe('isSellable', () => {
  it.each([
    ['places everywhere', {}, true],
    [
      'few places, places on request and places not known',
      { hotelAvailability: 'few', flightThere: 'request', flightBack: 'unknown' },
      true,
    ],
    ['no rooms in the hotel', { hotelAvailability: 'no' }, false],
    ['no seats on the flight there', { flightThere: 'no' }, false],
    ['no seats on the flight back', { flightBack: 'no' }, false],
    ['a stop-sale', { stopSale: true }, false],
  ] as const)('says %s is %s', (_case, change, sellable) => {
    expect(isSellable({ ...OFFER, ...change })).toBe(sellable);
  });
});

describe('the lists shared with the contracts', () => {
  it('has the error kinds the API answers with', () => {
    expect([...SUPPLIER_ERROR_CODES]).toEqual([...SUPPLIER_ERROR_KINDS]);
  });

  it('has the availability values the offers table takes', () => {
    expect([...OFFER_AVAILABILITY_VALUES]).toEqual([...OFFER_AVAILABILITY]);
  });
});
```

Создайте `apps/api/test/samo-adapter-search.int-spec.ts`:

```ts
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Secret } from '../src/config/secret.js';
import { SamoAdapter } from '../src/suppliers/samo/samo-adapter.js';
import { SamoTransport, type SupplierLogger } from '../src/suppliers/samo/samo-transport.js';
import { SupplierError } from '../src/suppliers/supplier-error.js';
import type {
  SupplierOffer,
  SupplierOfferSnapshot,
  SupplierSearchQuery,
} from '../src/suppliers/travel-supplier.js';
import {
  type FakeSamoReply,
  FakeSamoServer,
  SAMO_FIXTURES_DIR,
} from './support/fake-samo-server.js';

const TOKEN = 'fake-samo-token-search';
const silent: SupplierLogger = { debug: () => undefined, warn: () => undefined };

/** The one price of the fixture (the documentation's example). */
const PRICE = (
  JSON.parse(readFileSync(path.join(SAMO_FIXTURES_DIR, 'SearchTour_PRICES.json'), 'utf8')) as {
    SearchTour_PRICES: { prices: Record<string, unknown>[] };
  }
).SearchTour_PRICES.prices[0]!;

const prices = (...list: Record<string, unknown>[]): FakeSamoReply => ({
  json: { SearchTour_PRICES: { prices: list } },
});

const QUERY: SupplierSearchQuery = {
  departureId: '2',
  countryId: '6',
  resortIds: [],
  mealIds: [],
  starGroupIds: [],
  checkIn: { from: '2026-11-01', to: '2026-11-07' },
  nights: { from: 7, to: 10 },
  adults: 1,
  childrenAges: [],
};

/** The SupplierError a call rejected with (any other outcome fails the test). */
async function supplierError(call: Promise<unknown>): Promise<SupplierError> {
  const error: unknown = await call.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(SupplierError);
  return error as SupplierError;
}

const snapshotOf = (offer: SupplierOffer): SupplierOfferSnapshot => ({
  externalId: offer.externalId,
  price: offer.price,
  currency: offer.currency,
  request: offer.request,
});

describe('SamoAdapter: search and recheck', () => {
  let fake: FakeSamoServer;
  let adapter: SamoAdapter;

  const adapterWith = (token: string) =>
    new SamoAdapter(
      new SamoTransport({
        supplierCode: 'kompas',
        credentials: { baseUrl: fake.baseUrl, token: new Secret(token) },
        logger: silent,
      }),
    );

  beforeAll(async () => {
    fake = await FakeSamoServer.start(TOKEN);
  });

  beforeEach(() => {
    // A new adapter per test: it keeps the currency of each direction it has asked for.
    adapter = adapterWith(TOKEN);
  });

  afterEach(() => {
    fake.reset();
  });

  afterAll(async () => {
    await fake.close();
  });

  it('declares search and recheck', () => {
    expect([...adapter.capabilities]).toEqual(['reference', 'hotels', 'search', 'recheck']);
  });

  it('asks for the currency of the direction once, then for prices in it, and reads the offers', async () => {
    const listing = await adapter.searchOffers(QUERY, 1);
    await adapter.searchOffers(QUERY, 1);

    expect(listing).toMatchObject({ skipped: 0, problems: [] });
    expect(listing.items).toHaveLength(1);
    expect(listing.items[0]).toMatchObject({
      hotelName: 'Adora Golf Resort',
      price: 601,
      currency: 'USD',
      request: { departureId: '2', countryId: '6', currencyId: '1', hotelId: '16531' },
    });
    expect(fake.requests.map((request) => request.action)).toEqual([
      'SearchTour_CURRENCIES',
      'SearchTour_PRICES',
      'SearchTour_PRICES',
    ]);
    expect(fake.requests[0]!.params).toMatchObject({ TOWNFROMINC: '2', STATEINC: '6' });
    expect(fake.requests[1]!.params).toEqual({
      samo_action: 'api',
      version: '1.0',
      type: 'json',
      action: 'SearchTour_PRICES',
      TOWNFROMINC: '2',
      STATEINC: '6',
      CHECKIN_BEG: '20261101',
      CHECKIN_END: '20261107',
      NIGHTS_FROM: '7',
      NIGHTS_TILL: '10',
      ADULT: '1',
      CHILD: '0',
      // The currency the fixture marks `selected`: the operator's search form shows prices in it.
      CURRENCY: '1',
      FREIGHT: '1',
      FILTER: '1',
      MOMENT_CONFIRM: '0',
      WITHOUT_PROMO: '0',
      CHILD_IN_BED: '0',
      COMFORTABLE_SEATS: '0',
      DYN_SEPARATE: '0',
      PARTITION_PRICE: '32',
      SORT: 'ASC',
      PRICEPAGE: '1',
    });
  });

  it('asks once for the currency of a direction that windows of one search need at the same time', async () => {
    fake.reply('SearchTour_CURRENCIES', { delayMs: 100 });

    const listings = await Promise.all([
      adapter.searchOffers(QUERY, 1),
      adapter.searchOffers({ ...QUERY, checkIn: { from: '2026-11-08', to: '2026-11-14' } }, 1),
    ]);

    expect(listings.map((listing) => listing.items.length)).toEqual([1, 1]);
    expect(fake.requests.map((request) => request.action)).toEqual([
      'SearchTour_CURRENCIES',
      'SearchTour_PRICES',
      'SearchTour_PRICES',
    ]);
  });

  it('asks for the currency again for another direction', async () => {
    await adapter.searchOffers(QUERY, 1);
    await adapter.searchOffers({ ...QUERY, countryId: '1867' }, 1);

    expect(fake.requests.map((request) => request.action)).toEqual([
      'SearchTour_CURRENCIES',
      'SearchTour_PRICES',
      'SearchTour_CURRENCIES',
      'SearchTour_PRICES',
    ]);
  });

  it('takes the first currency when none is selected', async () => {
    fake.reply('SearchTour_CURRENCIES', {
      json: {
        SearchTour_CURRENCIES: [
          { id: '3', name: 'euro', selected: '0' },
          { id: '2', name: 'dollar', selected: '' },
        ],
      },
    });

    await adapter.searchOffers(QUERY, 1);

    expect(fake.requests[1]!.params['CURRENCY']).toBe('3');
  });

  it.each([
    ['an empty list', { json: { SearchTour_CURRENCIES: [] } }],
    ['no results', { samoError: 2 }],
  ])(
    'finds no offers, without asking for prices, where the direction has %s of currencies',
    async (_case, reply: FakeSamoReply) => {
      fake.reply('SearchTour_CURRENCIES', reply);

      expect(await adapter.searchOffers(QUERY, 1)).toEqual({ items: [], skipped: 0, problems: [] });
      expect(fake.requests.map((request) => request.action)).toEqual(['SearchTour_CURRENCIES']);
    },
  );

  it('asks for the currency again when asking for it failed', async () => {
    fake.reply('SearchTour_CURRENCIES', { status: 503, raw: 'Service Unavailable' });
    const error = await supplierError(adapter.searchOffers(QUERY, 1));
    fake.reset();

    await adapter.searchOffers(QUERY, 1);

    expect(error).toMatchObject({ code: 'unavailable', action: 'SearchTour_CURRENCIES' });
    expect(fake.requests.map((request) => request.action)).toEqual([
      'SearchTour_CURRENCIES',
      'SearchTour_PRICES',
    ]);
  });

  it.each([101, 102, 105])(
    'fails with narrow_range when the supplier says the range is too wide (%i)',
    async (samoCode) => {
      fake.reply('SearchTour_PRICES', { samoError: samoCode, message: 'уменьшите интервал' });

      const error = await supplierError(adapter.searchOffers(QUERY, 1));

      expect(error).toMatchObject({ code: 'narrow_range', samoCode, action: 'SearchTour_PRICES' });
    },
  );

  it.each([2, 2101])('finds no offers when the supplier has none (%i)', async (samoCode) => {
    fake.reply('SearchTour_PRICES', { samoError: samoCode, message: 'цен не найдено' });

    expect(await adapter.searchOffers(QUERY, 1)).toEqual({ items: [], skipped: 0, problems: [] });
  });

  it('passes a refused token on as auth', async () => {
    const error = await supplierError(adapterWith('fake-other-token').searchOffers(QUERY, 1));

    expect(error).toMatchObject({ code: 'auth', httpStatus: 403 });
  });

  it.each([
    ['a resort', { resortIds: ['5', 'Kemer'] }],
    ['a meal group', { mealIds: ['1;2'] }],
    ['a category group', { starGroupIds: [''] }],
    ['a departure city', { departureId: 'Bishkek' }],
  ])(
    'refuses %s that is not a SAMO id before any request',
    async (_case, change: Partial<SupplierSearchQuery>) => {
      const error = await supplierError(adapter.searchOffers({ ...QUERY, ...change }, 1));

      expect(error.code).toBe('bad_request');
      expect(fake.requests).toEqual([]);
    },
  );

  it('refuses a page before the first', async () => {
    const error = await supplierError(adapter.searchOffers(QUERY, 0));

    expect(error.code).toBe('bad_request');
    expect(fake.requests).toEqual([]);
  });

  describe('recheck', () => {
    let found: SupplierOffer;

    beforeEach(async () => {
      found = (await adapter.searchOffers({ ...QUERY, childrenAges: [5] }, 1)).items[0]!;
      fake.reset();
    });

    it('finds the offer at the same price, asking for its own date, nights, hotel and party', async () => {
      const result = await adapter.recheckOffer(snapshotOf(found));

      expect(result).toEqual({ status: 'same', offer: found });
      expect(fake.requests).toHaveLength(1);
      expect(fake.requests[0]!.params).toMatchObject({
        action: 'SearchTour_PRICES',
        CHECKIN_BEG: '20140215',
        CHECKIN_END: '20140215',
        NIGHTS_FROM: '13',
        NIGHTS_TILL: '13',
        ADULT: '1',
        CHILD: '1',
        AGES: '5',
        CURRENCY: '1',
        HOTELS: '16531',
        PARTITION_PRICE: '63',
      });
    });

    it('reports a new price', async () => {
      fake.reply('SearchTour_PRICES', prices({ ...PRICE, price: '650.5' }));

      const result = await adapter.recheckOffer(snapshotOf(found));

      expect(result).toMatchObject({ status: 'changed', offer: { price: 650.5 } });
    });

    it('finds the offer by its keys when the supplier gave it another id', async () => {
      fake.reply(
        'SearchTour_PRICES',
        prices(
          { ...PRICE, id: '0xnew', mealKey: '116', price: '500' },
          { ...PRICE, id: '0xsame', price: '601' },
        ),
      );

      const result = await adapter.recheckOffer(snapshotOf(found));

      expect(result).toMatchObject({ status: 'same', offer: { externalId: '0xsame' } });
    });

    it.each([
      ['the supplier has no prices', { samoError: 2 }],
      ['the offer is not among the prices', prices({ ...PRICE, id: '0xother', roomKey: '9' })],
      ['the hotel stopped selling it', prices({ ...PRICE, stopSale: '1' })],
      [
        'the flight back has no seats',
        prices({ ...PRICE, freights: { econom: { in: 'Y', out: 'N' } } }),
      ],
      ['the hotel has no rooms', prices({ ...PRICE, hotelAvailability: 'YNYY' })],
    ])('is unavailable when %s', async (_case, reply: FakeSamoReply) => {
      fake.reply('SearchTour_PRICES', reply);

      expect(await adapter.recheckOffer(snapshotOf(found))).toEqual({ status: 'unavailable' });
    });

    it('passes a failure of the supplier on', async () => {
      fake.reply('SearchTour_PRICES', { status: 503, raw: 'Service Unavailable' });

      const error = await supplierError(adapter.recheckOffer(snapshotOf(found)));

      expect(error.code).toBe('unavailable');
    });

    it('refuses, without a request, an offer that a SAMO search did not find', async () => {
      const error = await supplierError(
        adapter.recheckOffer({ ...snapshotOf(found), request: { hotel: 'Adora' } }),
      );

      expect(error.code).toBe('bad_request');
      expect(fake.requests).toEqual([]);
    });
  });
});
```

В `samo-adapter.int-spec.ts` меняется тест возможностей: адаптер объявляет и `search`, и `recheck`. В `catalog-sync.int-spec.ts` тестовый адаптер `failing` получает два новых метода — иначе он не соответствует `TravelSupplier`.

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

  it('knows the capabilities of the spec and declares every one but booking', () => {
    expect(SUPPLIER_CAPABILITIES).toEqual(['reference', 'hotels', 'search', 'recheck', 'booking']);
    expect([...adapter.capabilities]).toEqual(['reference', 'hotels', 'search', 'recheck']);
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

Замените содержимое `apps/api/test/catalog-sync.int-spec.ts` целиком на:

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
import { type FakeSamoResponder, FakeSamoServer } from './support/fake-samo-server.js';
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

  /** Active routes of the supplier whose country is not active: there must never be one. */
  async function routesToInactiveCountries(): Promise<number> {
    const [row] = (
      await db.execute<{ count: string }>(
        sql`SELECT count(*) AS count FROM supplier_routes r JOIN supplier_countries c ON c.supplier_id = r.supplier_id AND c.external_id = r.country_external_id WHERE r.supplier_id = ${supplier.id} AND r.active AND NOT c.active`,
      )
    ).rows;
    return Number(row!.count);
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

  it('keeps the countries only a held departure city sells, with their resorts and hotels', async () => {
    const shape = { ...SHAPE, countries: 4, hotelsPerCountry: 30 };
    const replies = serveSyntheticCatalog(fake, shape);
    // City 1 sells countries 100..102, city 2 sells 100..103: country 103 only from city 2.
    const states = (cityTwo: FakeSamoResponder) =>
      fake.reply('SearchTour_STATES', (params) => {
        const all = replies['SearchTour_STATES']!(params) as {
          json: { SearchTour_STATES: unknown[] };
        };
        return params['TOWNFROMINC'] === '1'
          ? { json: { SearchTour_STATES: all.json.SearchTour_STATES.slice(0, 3) } }
          : cityTwo(params);
      });
    states((params) => replies['SearchTour_STATES']!(params));
    await sync.sync(supplier, adapter);
    expect(await rowCounts()).toMatchObject({
      supplier_countries: [4, 4],
      supplier_routes: [7, 7],
      supplier_resorts: [16, 16],
      supplier_hotels: [120, 120],
    });
    // City 2 is still listed, but its countries answer "nothing found".
    states(() => ({ samoError: 2, message: 'no data' }));

    const held = await sync.sync(supplier, adapter);

    expect(held.held).toEqual({ ...NOTHING_HELD, departures: ['2'], routes: 4 });
    expect(held.deactivated).toMatchObject({ countries: 0, routes: 0, resorts: 0, hotels: 0 });
    expect(await rowCounts()).toMatchObject({
      supplier_countries: [4, 4],
      supplier_routes: [7, 7],
      supplier_resorts: [16, 16],
      supplier_hotels: [120, 120],
    });
    expect(await routesToInactiveCountries()).toBe(0);

    const taken = await sync.sync(supplier, adapter);

    expect(taken.held).toEqual(NOTHING_HELD);
    expect(await rowCounts()).toMatchObject({
      supplier_countries: [4, 3],
      supplier_routes: [7, 3],
      supplier_resorts: [16, 12],
      supplier_hotels: [120, 90],
    });
    expect(await routesToInactiveCountries()).toBe(0);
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

    // Taken whole, at once: no departure city or country is held a second time.
    expect(taken.held).toEqual(NOTHING_HELD);
    expect(await rowCounts()).toMatchObject({
      supplier_countries: [3, 1],
      supplier_routes: [6, 2],
      supplier_hotels: [60, 20],
    });
    expect((await supplierRow()).lastSyncError).toBeNull();
  });

  it('holds back the whole catalog once when the departure cities fall by more than half', async () => {
    serveSyntheticCatalog(fake, { ...SHAPE, departures: 3 });
    await sync.sync(supplier, adapter);
    serveSyntheticCatalog(fake, { ...SHAPE, departures: 1 });

    const held = await sync.sync(supplier, adapter);

    expect(held.held.all).toBe(true);
    expect(await rowCounts()).toMatchObject({
      supplier_departures: [3, 3],
      supplier_routes: [9, 9],
    });
    expect((await supplierRow()).lastSyncError).toBe(
      'kept the whole catalog active: the supplier listed 1 departure cities and 3 countries, last time 3 and 3; the next sync takes it as real if it repeats',
    );

    const taken = await sync.sync(supplier, adapter);

    expect(taken.held).toEqual(NOTHING_HELD);
    expect(await rowCounts()).toMatchObject({
      supplier_departures: [3, 1],
      supplier_routes: [9, 3],
      supplier_hotels: [60, 60],
    });
  });

  it('holds back again a further collapse right after a held sync', async () => {
    const shape = { ...SHAPE, countries: 8, hotelsPerCountry: 5 };
    serveSyntheticCatalog(fake, shape);
    await sync.sync(supplier, adapter);
    serveSyntheticCatalog(fake, { ...shape, countries: 3 });
    expect((await sync.sync(supplier, adapter)).held.all).toBe(true);
    serveSyntheticCatalog(fake, { ...shape, countries: 1 });

    const again = await sync.sync(supplier, adapter);

    expect(again.held.all).toBe(true);
    expect(await rowCounts()).toMatchObject({ supplier_countries: [8, 8] });

    const taken = await sync.sync(supplier, adapter);

    expect(taken.held).toEqual(NOTHING_HELD);
    expect(await rowCounts()).toMatchObject({
      supplier_countries: [8, 1],
      supplier_hotels: [40, 5],
    });
  });

  it('holds back the whole catalog once when the meal groups vanish', async () => {
    await sync.sync(supplier, adapter);
    serveSyntheticCatalog(fake, SHAPE);
    fake.reply('SearchTour_MEALS', { json: { SearchTour_MEALS: [] } });

    const held = await sync.sync(supplier, adapter);

    expect(held.held.all).toBe(true);
    expect(await rowCounts()).toMatchObject({ supplier_meals: [3, 3] });
    expect((await supplierRow()).lastSyncError).toBe(
      'kept the whole catalog active: the supplier listed no meal groups, last time 3; the next sync takes it as real if it repeats',
    );

    const taken = await sync.sync(supplier, adapter);

    expect(taken.held).toEqual(NOTHING_HELD);
    expect(await rowCounts()).toMatchObject({ supplier_meals: [3, 0], supplier_hotels: [60, 60] });
  });

  it('holds back once a country losing its hotels the sync after a whole-catalog hold', async () => {
    const shape = { ...SHAPE, hotelsPerCountry: 30 };
    serveSyntheticCatalog(fake, shape);
    await sync.sync(supplier, adapter);
    serveSyntheticCatalog(fake, shape);
    fake.reply('SearchTour_MEALS', () => ({ samoError: 2, message: 'no data' }));
    // Nothing but the meals changed: no departure city or country lost anything of its own.
    expect((await sync.sync(supplier, adapter)).held).toEqual({ ...NOTHING_HELD, all: true });
    // The next night country 100's hotel directory comes back "nothing found".
    const replies = serveSyntheticCatalog(fake, shape);
    fake.reply('SearchTour_HOTELS', (params) =>
      params['STATEINC'] === '100'
        ? { samoError: 2, message: 'no data' }
        : replies['SearchTour_HOTELS']!(params),
    );

    const held = await sync.sync(supplier, adapter);

    expect(held.held).toEqual({ ...NOTHING_HELD, countries: ['100'], hotels: 30 });
    expect(await rowCounts()).toMatchObject({ supplier_hotels: [90, 90] });

    const taken = await sync.sync(supplier, adapter);

    expect(taken.held).toEqual(NOTHING_HELD);
    expect(await rowCounts()).toMatchObject({ supplier_hotels: [90, 60] });
  });

  it('records the groups a whole-catalog hold held for their own loss, and takes them next', async () => {
    await sync.sync(supplier, adapter);
    serveSyntheticCatalog(fake, { ...SHAPE, countries: 1 });

    const held = await sync.sync(supplier, adapter);

    // Each city lost two of its three routes: held with the whole catalog, recorded per city.
    expect(held.held).toEqual({ ...NOTHING_HELD, all: true, departures: ['1', '2'], routes: 4 });
    expect(await rowCounts()).toMatchObject({ supplier_routes: [6, 6] });

    const taken = await sync.sync(supplier, adapter);

    expect(taken.held).toEqual(NOTHING_HELD);
    expect(await rowCounts()).toMatchObject({ supplier_routes: [6, 2] });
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
      searchOffers: (query, page, options) => adapter.searchOffers(query, page, options),
      recheckOffer: (snapshot, options) => adapter.recheckOffer(snapshot, options),
    };

    const error = await rejection(sync.sync(supplier, failing));

    expect(error).toBe(bug);
    expect(await supplierRow()).toMatchObject({
      lastSyncOutcome: 'internal',
      lastSyncError: 'internal error; the worker log has the details',
    });
    const failed = lines.find((line) => line.message === 'catalog sync failed');
    // A TypeError is our bug: it fails the same way on every attempt, so it is not retried.
    expect(failed?.fields).toMatchObject({ outcome: 'internal', retry: false, err: error });
  });

  it('rejects with the sync failure when recording it fails too, and logs both', async () => {
    const store = new CatalogStore(db, pool);
    const recordError = new Error('database gone');
    store.recordFailure = () => Promise.reject(recordError);
    fake.reply('SearchTour_STATES', { status: 503, raw: 'Service Unavailable' });

    const error = await rejection(new CatalogSync(store, logger).sync(supplier, adapter));

    expect(error).toMatchObject({ code: 'unavailable' });
    expect(
      lines.find((line) => line.message === 'catalog sync failure not recorded'),
    ).toMatchObject({ level: 'warn', fields: { supplier: 'test-sync', err: recordError } });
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

Новых тестов 79: в `samo-prices.spec.ts` — 42 (13 `it` и `it.each` по 5 видам ответа, 8 неверным ценам, 8 кодам мест и 8 строкам четвертей), в `travel-supplier.spec.ts` — 8 (2 и `it.each` по 6 случаям), в `samo-adapter-search.int-spec.ts` — 29 (13 `it` и `it.each` по 2, 3, 2, 4 и 5 случаям).

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL, в четырёх файлах:
- `samo-prices.spec.ts` не загружается: `Error: Cannot find module './samo-prices.js' imported from …/apps/api/src/suppliers/samo/samo-prices.spec.ts`;
- `travel-supplier.spec.ts` — 6 тестов `says %s is %s`: `TypeError: … isSellable is not a function` (два теста общих списков проходят);
- `samo-adapter-search.int-spec.ts` — все 29: `declares search and recheck` (в возможностях только `reference`, `hotels`), остальные — `TypeError: adapter.searchOffers is not a function` (в тестах `recheck` — в `beforeEach`);
- `samo-adapter.int-spec.ts` — `knows the capabilities of the spec and declares every one but booking`.

Строки `Test Files  4 failed | 75 passed (79)` и `Tests  36 failed | 1068 passed (1104)`.

- [ ] **Step 3: Написать реализацию**

Замените содержимое `apps/api/src/suppliers/travel-supplier.ts` целиком на:

```ts
import type { OfferAvailability } from '@amin/contracts';

/**
 * What a supplier adapter can do (spec, section 5). An adapter declares its capabilities; the core
 * checks the declaration before it calls. `reference`, `hotels`, `search` and `recheck` are
 * required of every adapter, so their methods are required members of TravelSupplier: parts 1 and
 * 2 have `reference` and `hotels` (hotel details, `getHotel`, come with the first hotel card),
 * part 4 `search` and `recheck`. `booking` is optional and no adapter of v1 has it: its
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
 * A search as one supplier is asked: the names of the request already turned into this supplier's
 * ids by its catalog, and one window of departure dates. Empty lists filter nothing.
 */
export interface SupplierSearchQuery {
  departureId: string;
  countryId: string;
  /** Resorts (SAMO: `TOWNS`). */
  resortIds: readonly string[];
  /** Meal groups (SAMO: `MEALS`). */
  mealIds: readonly string[];
  /** Hotel category groups (SAMO: `STARS`). */
  starGroupIds: readonly string[];
  /** Departure dates, ISO `YYYY-MM-DD`, both ends included. */
  checkIn: { from: string; to: string };
  nights: { from: number; to: number };
  adults: number;
  childrenAges: readonly number[];
}

/**
 * What an adapter needs to ask for an offer again (`recheckOffer`): its own parameters, plain JSON,
 * kept with the offer as they came. The core stores it and gives it back, never reads it.
 */
export type SupplierOfferRequest = Readonly<Record<string, unknown>>;

/**
 * An offer in the common model (spec, section 4 «Продажа», `offers`): one tour of one hotel, as
 * the supplier priced it for the party of the request.
 */
export interface SupplierOffer {
  /** The supplier's id of the offer (SAMO: the `id` of a price). */
  externalId: string;
  hotelExternalId: string;
  hotelName: string;
  resortExternalId: string;
  resortName: string;
  /** The hotel's category as the supplier writes it (`*****`, `HV-1`); absent when it has none. */
  category?: string;
  room: string;
  meal: string;
  /** The departure date, ISO `YYYY-MM-DD`. */
  checkIn: string;
  nights: number;
  /** The price for the whole party, in `currency` as the supplier names it (`USD`). */
  price: number;
  currency: string;
  hotelAvailability: OfferAvailability;
  flightThere: OfferAvailability;
  flightBack: OfferAvailability;
  /** Confirmed at once on booking; absent when the supplier does not say. */
  instantConfirmation?: boolean;
  /** The supplier stopped selling it (stop-sale). */
  stopSale: boolean;
  request: SupplierOfferRequest;
  /** What else the supplier said of the offer that is worth keeping with it (`offers.raw`). */
  details: Readonly<Record<string, string | number | boolean>>;
}

/** An offer as it was found, for a recheck: the supplier's id, the price and the request. */
export interface SupplierOfferSnapshot {
  externalId: string;
  price: number;
  currency: string;
  request: SupplierOfferRequest;
}

/**
 * What a recheck found (spec, section 5): `same` and `changed` carry the offer as it is now (the
 * new price with `changed`); `unavailable` — it is gone, out of places or stopped.
 */
export type SupplierRecheck =
  | { status: 'same'; offer: SupplierOffer }
  | { status: 'changed'; offer: SupplierOffer }
  | { status: 'unavailable' };

/**
 * An offer that can be sold: places in the hotel and on both flights are not known to be gone, and
 * it is not stopped (spec, section 6, step 7). Places on request and unknown places count as
 * places: the manager asks.
 */
export function isSellable(offer: SupplierOffer): boolean {
  return (
    !offer.stopSale &&
    offer.hotelAvailability !== 'no' &&
    offer.flightThere !== 'no' &&
    offer.flightBack !== 'no'
  );
}

/**
 * The contract every supplier adapter implements. A method fails with a SupplierError, whose
 * `code` is one of SUPPLIER_ERROR_CODES (supplier-error.ts), except a call the caller cancelled:
 * that one rejects with the reason of the caller's signal, which need not be a SupplierError.
 * A list method answers an empty list when the supplier reports that nothing matches
 * (`no_results`). The departure cities and the countries are read strictly (a bad row fails the
 * call: they decide what the rest of the catalog is); the large directories of a country are read
 * row by row (`SupplierListing`), and so are the offers of a search. Later parts add methods here,
 * one group per capability; the shape stays.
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

  /**
   * `search`: page `page` (from 1) of the offers matching the query, cheapest first, as the
   * supplier sorts them; nothing matches — an empty listing. Every offer comes as the supplier
   * gave it: one without places or stopped is the caller's to drop (`isSellable`).
   */
  searchOffers(
    query: SupplierSearchQuery,
    page: number,
    options?: SupplierCallOptions,
  ): Promise<SupplierListing<SupplierOffer>>;

  /**
   * `recheck`: asks for the offer again — the same request narrowed to its hotel, date, nights and
   * party — and finds it in the answer.
   */
  recheckOffer(
    snapshot: SupplierOfferSnapshot,
    options?: SupplierCallOptions,
  ): Promise<SupplierRecheck>;
}
```

Создайте `apps/api/src/suppliers/samo/samo-prices.ts`:

```ts
import type { OfferAvailability } from '@amin/contracts';
import * as z from 'zod';
import type { SupplierOffer, SupplierSearchQuery } from '../travel-supplier.js';
import {
  samoBoolean,
  samoDate,
  samoDecimal,
  samoInteger,
  samoList,
  samoOptional,
  samoOptionalBoolean,
} from './samo-codecs.js';

/*
 * `SearchTour_PRICES`: its parameters, its answer and how a price becomes an offer of the common
 * model (`docs/discovery/06-samo-api-reference.md`, section 3). The documentation has no JSON
 * example of this method: the answer is read in the form its XML example takes by the rule of the
 * other methods (`{"SearchTour_PRICES":{"prices":[{…}]}}`, values as strings), which the fragment of
 * release 2025.11 confirms (`prices` next to `part`, `surcharge`, `freights`); a plain list of
 * prices is read too. Part 7 checks the form on the live APIs (reference, section 7, question 7).
 */

/**
 * `PARTITION_PRICE` of a search: the cheapest price of each hotel (32), so a page has one row per
 * hotel, cheapest first (`SORT=ASC`). The variants of a hotel are another request.
 */
export const SAMO_SEARCH_GROUPING = 32;

/**
 * `PARTITION_PRICE` of a recheck: the cheapest price of each combination of hotel (32), meal
 * (16), tour (8), placement (4), room (2) and program type (1), so the offer of the search is the
 * cheapest of its own group and comes back among the others. The documentation says a sum of
 * codes groups by each of them; part 7 checks it (reference, section 7, question 10).
 */
export const SAMO_RECHECK_GROUPING = 63;

/**
 * The flags of a price request, sent explicitly: their defaults are not documented and come from
 * the operator's search form (reference, section 3). `FREIGHT` and `FILTER` leave out tours whose
 * flights have no seats and hotels in stop-sale — the search drops those anyway (spec, section 6,
 * step 7), so the one page read holds more that can be sold; the rest restrict nothing: offers
 * confirmed later, promo programs, extra beds and the economy class are all for sale. `DYN_SEPARATE`
 * off: the two-step search of external tours is not used in v1.
 */
export const SAMO_PRICE_FLAGS = {
  FREIGHT: true,
  FILTER: true,
  MOMENT_CONFIRM: false,
  WITHOUT_PROMO: false,
  CHILD_IN_BED: false,
  COMFORTABLE_SEATS: false,
  DYN_SEPARATE: false,
} as const;

/**
 * The largest price and the most nights an offer can have: what the columns of `offers` hold
 * (`numeric(12,2)`, `smallint`), well above anything real. A price beyond is an unreadable row,
 * not a failed write of the whole search.
 */
export const SAMO_MAX_PRICE = 9_999_999_999;
export const SAMO_MAX_NIGHTS = 366;

/** A SAMO id: a non-negative integer, as a number or a string of digits; kept as text. */
const samoId = z.union([z.int().nonnegative(), z.string().regex(/^\d+$/)]).transform(String);

/**
 * A field we keep but do not need: absent, empty, `null` or of an unexpected form, it is simply
 * absent (a malformed room note must not cost the offer).
 */
const extra = <T extends z.ZodType>(schema: T) => samoOptional(schema).catch(undefined);

/** A flag we keep but do not need: a value of an unexpected form reads as not said. */
const extraFlag = samoOptionalBoolean.catch(undefined);

/**
 * One price, read leniently: required are the fields an offer cannot do without — its id, the
 * departure date and nights, the hotel and its resort, the price and its currency; every other
 * field, of any form, is optional; fields not listed here are let through unread.
 */
export const PriceSchema = z.object({
  id: z.string().trim().min(1).max(200),
  checkIn: samoDate,
  nights: samoInteger.pipe(z.int().min(1).max(SAMO_MAX_NIGHTS)),
  townKey: samoId,
  town: extra(z.string().trim()),
  hotelKey: samoId,
  hotel: z.string().trim().min(1),
  star: extra(z.string().trim()),
  room: extra(z.string().trim()),
  roomKey: extra(samoId),
  meal: extra(z.string().trim()),
  mealKey: extra(samoId),
  htPlace: extra(z.string().trim()),
  htPlaceKey: extra(samoId),
  tour: extra(z.string().trim()),
  tourKey: extra(samoId),
  programType: extra(z.string().trim()),
  programTypeKey: extra(samoId),
  checkOut: extra(samoDate),
  price: samoDecimal.pipe(z.number().nonnegative().max(SAMO_MAX_PRICE)),
  currency: z.string().trim().min(1).max(10),
  hotelAvailability: extra(z.string().trim()),
  freights: z.unknown().optional(),
  stopSale: extraFlag,
  stopSpog: extraFlag,
  momentConfirm: extraFlag,
  bron: extraFlag,
  spo: extra(z.string().trim()),
});
export type SamoPrice = z.output<typeof PriceSchema>;

/**
 * The answer: `{prices: [...]}` (the derived form; `prices` empty, `""` or absent is no prices)
 * or a plain list. Each price is checked on its own (`PriceSchema`): an unreadable one is left
 * out and counted.
 */
export const PricesAnswerSchema = z
  .union([samoList(z.unknown()), z.looseObject({ prices: samoOptional(samoList(z.unknown())) })])
  .transform((answer) => (Array.isArray(answer) ? answer : (answer.prices ?? [])));

/** SAMO's code of places (`Y`, `F`, `R`, `N`) in the common model; anything else is unknown. */
export function availabilityOf(code: unknown): OfferAvailability {
  switch (typeof code === 'string' ? code.trim().toUpperCase() : undefined) {
    case 'Y':
      return 'yes';
    case 'F':
      return 'few';
    case 'R':
      return 'request';
    case 'N':
      return 'no';
    default:
      return 'unknown';
  }
}

/**
 * `hotelAvailability`: a code per quarter of the stay (`YYFR`). Rooms run out in any quarter —
 * `no`; otherwise the least certain quarter tells: on request, then few, then yes. A character
 * that is not a code, or nothing at all, makes it `unknown` (unless a quarter says `N`).
 */
export function hotelAvailabilityOf(codes: string | undefined): OfferAvailability {
  const quarters = [...(codes ?? '')].map(availabilityOf);
  if (quarters.includes('no')) return 'no';
  if (quarters.length === 0 || quarters.includes('unknown')) return 'unknown';
  if (quarters.includes('request')) return 'request';
  if (quarters.includes('few')) return 'few';
  return 'yes';
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Seats on the flight there (`in`) or back (`out`) in the economy class, which the price is for;
 * the other classes cost a surcharge. No `econom` in `freights` — not said.
 */
export function flightAvailabilityOf(
  freights: unknown,
  direction: 'in' | 'out',
): OfferAvailability {
  if (!isRecord(freights)) return 'unknown';
  const econom = freights['econom'];
  return isRecord(econom) ? availabilityOf(econom[direction]) : 'unknown';
}

/**
 * The request of an offer kept for its recheck (`SupplierOffer.request`): the search's party and
 * currency, the offer's hotel, date and nights, and the keys that tell it from the other variants
 * of the hotel. Read back with this schema, so a request stored by an older release that lacks a
 * field fails the recheck clearly instead of asking for something else.
 */
export const SamoOfferRequestSchema = z.object({
  departureId: z.string().regex(/^\d+$/),
  countryId: z.string().regex(/^\d+$/),
  hotelId: z.string().regex(/^\d+$/),
  checkIn: z.iso.date(),
  nights: z.int().min(1),
  adults: z.int().min(1),
  childrenAges: z.array(z.int().min(0)),
  /** `CURRENCY` of the search: the same currency, so the same `convertedPrice` (not used). */
  currencyId: z.string().regex(/^\d+$/),
  roomKey: z.string().optional(),
  mealKey: z.string().optional(),
  placementKey: z.string().optional(),
  tourKey: z.string().optional(),
  programTypeKey: z.string().optional(),
});
export type SamoOfferRequest = z.infer<typeof SamoOfferRequestSchema>;

/** The search a price was found by: what its request repeats. */
export interface SamoPriceContext {
  departureId: string;
  countryId: string;
  adults: number;
  childrenAges: readonly number[];
  currencyId: string;
}

/** A price as an offer of the common model. */
export function toSupplierOffer(price: SamoPrice, context: SamoPriceContext): SupplierOffer {
  const request: SamoOfferRequest = {
    departureId: context.departureId,
    countryId: context.countryId,
    hotelId: price.hotelKey,
    checkIn: price.checkIn,
    nights: price.nights,
    adults: context.adults,
    childrenAges: [...context.childrenAges],
    currencyId: context.currencyId,
  };
  if (price.roomKey !== undefined) request.roomKey = price.roomKey;
  if (price.mealKey !== undefined) request.mealKey = price.mealKey;
  if (price.htPlaceKey !== undefined) request.placementKey = price.htPlaceKey;
  if (price.tourKey !== undefined) request.tourKey = price.tourKey;
  if (price.programTypeKey !== undefined) request.programTypeKey = price.programTypeKey;
  const details: Record<string, string | number | boolean> = {};
  if (price.tour) details['tour'] = price.tour;
  if (price.programType) details['programType'] = price.programType;
  if (price.htPlace) details['placement'] = price.htPlace;
  if (price.checkOut !== undefined) details['checkOut'] = price.checkOut;
  if (price.hotelAvailability) details['hotelAvailability'] = price.hotelAvailability;
  if (price.spo) details['specialOffer'] = price.spo;
  // `bron` (can be booked) is kept, not acted on: what an operator's "no" means for a price the
  // search shows is for part 7 to see on the live answers.
  if (price.bron !== undefined) details['bookable'] = price.bron;
  const offer: SupplierOffer = {
    externalId: price.id,
    hotelExternalId: price.hotelKey,
    hotelName: price.hotel,
    resortExternalId: price.townKey,
    resortName: price.town ?? '',
    room: price.room ?? '',
    meal: price.meal ?? '',
    checkIn: price.checkIn,
    nights: price.nights,
    price: price.price,
    currency: price.currency,
    hotelAvailability: hotelAvailabilityOf(price.hotelAvailability),
    flightThere: flightAvailabilityOf(price.freights, 'in'),
    flightBack: flightAvailabilityOf(price.freights, 'out'),
    // `stopSpog`: the special offer the price comes from is stopped; the price cannot be booked.
    stopSale: price.stopSale === true || price.stopSpog === true,
    request,
    details,
  };
  if (price.star) offer.category = price.star;
  if (price.momentConfirm !== undefined) offer.instantConfirmation = price.momentConfirm;
  return offer;
}

/** The flags as request parameters: `1`/`0`, as the flag codec encodes them. */
function flagParams(): Record<string, number> {
  return Object.fromEntries(
    Object.entries(SAMO_PRICE_FLAGS).map(([name, on]) => [name, Number(z.encode(samoBoolean, on))]),
  );
}

/** The party: `ADULT`, `CHILD` and, with children, their ages (`AGES=3,12`). */
function partyParams(
  adults: number,
  childrenAges: readonly number[],
): Record<string, string | number> {
  return {
    ADULT: adults,
    CHILD: childrenAges.length,
    ...(childrenAges.length > 0 ? { AGES: childrenAges.join(',') } : {}),
  };
}

/** The parameters of a search for page `page` of a query, in currency `currencyId`. */
export function searchParams(
  query: SupplierSearchQuery,
  page: number,
  currencyId: string,
): Record<string, string | number> {
  return {
    TOWNFROMINC: query.departureId,
    STATEINC: query.countryId,
    CHECKIN_BEG: z.encode(samoDate, query.checkIn.from),
    CHECKIN_END: z.encode(samoDate, query.checkIn.to),
    NIGHTS_FROM: query.nights.from,
    NIGHTS_TILL: query.nights.to,
    ...partyParams(query.adults, query.childrenAges),
    CURRENCY: currencyId,
    ...(query.resortIds.length > 0 ? { TOWNS: query.resortIds.join(',') } : {}),
    ...(query.mealIds.length > 0 ? { MEALS: query.mealIds.join(',') } : {}),
    ...(query.starGroupIds.length > 0 ? { STARS: query.starGroupIds.join(',') } : {}),
    ...flagParams(),
    PARTITION_PRICE: SAMO_SEARCH_GROUPING,
    SORT: 'ASC',
    PRICEPAGE: page,
  };
}

/** The parameters of a recheck: the offer's hotel, date, nights and party, its variants apart. */
export function recheckParams(request: SamoOfferRequest): Record<string, string | number> {
  const date = z.encode(samoDate, request.checkIn);
  return {
    TOWNFROMINC: request.departureId,
    STATEINC: request.countryId,
    CHECKIN_BEG: date,
    CHECKIN_END: date,
    NIGHTS_FROM: request.nights,
    NIGHTS_TILL: request.nights,
    ...partyParams(request.adults, request.childrenAges),
    CURRENCY: request.currencyId,
    HOTELS: request.hotelId,
    ...flagParams(),
    PARTITION_PRICE: SAMO_RECHECK_GROUPING,
    SORT: 'ASC',
    PRICEPAGE: 1,
  };
}

/**
 * The offer of a recheck among the prices of its answer: by the supplier's id; when the id is not
 * there (whether SAMO keeps an id between two requests is not documented — reference, section 7,
 * question 13), the cheapest price whose hotel, date, nights and every key the request has (room,
 * meal, placement, tour, program type) are the same.
 */
export function findRechecked(
  offers: readonly SupplierOffer[],
  externalId: string,
  request: SamoOfferRequest,
): SupplierOffer | undefined {
  const byId = offers.find((offer) => offer.externalId === externalId);
  if (byId) return byId;
  const same = (offer: SupplierOffer) => {
    const other = SamoOfferRequestSchema.safeParse(offer.request);
    if (!other.success) return false;
    const keys = ['roomKey', 'mealKey', 'placementKey', 'tourKey', 'programTypeKey'] as const;
    return (
      offer.hotelExternalId === request.hotelId &&
      offer.checkIn === request.checkIn &&
      offer.nights === request.nights &&
      keys.every((key) => request[key] === undefined || other.data[key] === request[key])
    );
  };
  return offers.filter(same).sort((one, other) => one.price - other.price)[0];
}
```

Замените содержимое `apps/api/src/suppliers/samo/samo-adapter.ts` целиком на:

```ts
import * as z from 'zod';
import { SupplierError } from '../supplier-error.js';
import {
  isSellable,
  type SupplierCallOptions,
  type SupplierCapability,
  type SupplierCountry,
  type SupplierDeparture,
  type SupplierHotel,
  type SupplierListing,
  type SupplierMeal,
  type SupplierOffer,
  type SupplierOfferSnapshot,
  type SupplierRecheck,
  type SupplierResort,
  type SupplierSearchQuery,
  type TravelSupplier,
} from '../travel-supplier.js';
import { samoDecimal, samoList, samoOptional, samoOptionalBoolean } from './samo-codecs.js';
import {
  findRechecked,
  PriceSchema,
  PricesAnswerSchema,
  recheckParams,
  type SamoPriceContext,
  SamoOfferRequestSchema,
  searchParams,
  toSupplierOffer,
} from './samo-prices.js';
import type { SamoParams, SamoTransport } from './samo-transport.js';

/**
 * `SearchTour_HOTELS` has no pages: a large country's whole hotel directory comes in one answer
 * (reference, section 2), so it gets at least a minute, more than the default request timeout
 * (15 s). A request-timeout setting above a minute applies to it as well: the heaviest call never
 * gets less time than the others. The sync asks for one at a time per slot, so the wait for a
 * slot does not eat into it.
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
 * anything else reads as no groups. Deduplicated and sorted numerically, so a reordered answer
 * does not rewrite the hotel's `star_group_keys`.
 */
const starGroups = z
  .unknown()
  .optional()
  .transform((value): string[] => {
    if (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0)
      return [String(value)];
    if (typeof value !== 'string') return [];
    const pieces = value.split(/\D+/).filter((piece) => piece !== '');
    return [...new Set(pieces)].sort((a, b) => Number(a) - Number(b));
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

/**
 * `SearchTour_CURRENCIES` of a direction, one row: the id is what `CURRENCY` of a price request
 * takes; `selected` marks the currency of the operator's search form. Names and rates are not used.
 */
export const CurrencySchema = z.object({
  id: samoId,
  selected: samoOptionalBoolean.catch(undefined),
});

/** The answer of a directory read row by row: a list of anything; each row checked on its own. */
const RowsSchema = samoList(z.unknown());

/** A SAMO id passed as a request parameter: digits only (`TOWNFROMINC=2`). */
const SAMO_ID = /^\d+$/;

/**
 * How long the currency of a direction is reused before it is asked again: an operator's search
 * form rarely changes its currency, and a price request needs one every time.
 */
export const SAMO_CURRENCY_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * Rows of an answer read one by one: an unreadable row is left out and counted; more than
 * `unreadableRowsAllowed` of them fail the call with `unknown`, naming where the first one went
 * wrong (never its values).
 */
export function readRows<S extends z.ZodType, T>(
  action: string,
  values: readonly unknown[],
  row: S,
  map: (value: z.output<S>) => T,
): SupplierListing<T> {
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

/** The prices of a `SearchTour_PRICES` answer as offers, read row by row. */
export function readPrices(
  values: readonly unknown[],
  context: SamoPriceContext,
): SupplierListing<SupplierOffer> {
  return readRows('SearchTour_PRICES', values, PriceSchema, (price) =>
    toSupplierOffer(price, context),
  );
}

/**
 * The adapter for SAMO Online API, the same for every supplier on it (Kompas, Crystal Bay); a
 * supplier differs only in its transport (address, token, limits).
 */
export class SamoAdapter implements TravelSupplier {
  readonly capabilities: ReadonlySet<SupplierCapability> = new Set([
    'reference',
    'hotels',
    'search',
    'recheck',
  ]);
  /** The currency id of each direction (`<TOWNFROMINC>:<STATEINC>`) and until when it is reused. */
  readonly #currencies = new Map<string, { id: string; until: number }>();
  /** Lookups of a direction's currency under way: callers that come meanwhile share one. */
  readonly #currencyLookups = new Map<string, Promise<string | undefined>>();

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
      { ...options, minTimeoutMs: SAMO_HOTELS_TIMEOUT_MS },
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
   * `SearchTour_PRICES`, page `page`: the cheapest price of each hotel (`PARTITION_PRICE=32`),
   * cheapest first, in the currency of the direction's search form (`CURRENCY`, required since SAMO
   * 2026.02). Prices are read row by row; `no_results` (codes 2, 2101, …) is no offers.
   */
  async searchOffers(
    query: SupplierSearchQuery,
    page: number,
    options: SupplierCallOptions = {},
  ): Promise<SupplierListing<SupplierOffer>> {
    const action = 'SearchTour_PRICES';
    this.#params(action, { TOWNFROMINC: query.departureId, STATEINC: query.countryId });
    this.#idList(action, 'TOWNS', query.resortIds);
    this.#idList(action, 'MEALS', query.mealIds);
    this.#idList(action, 'STARS', query.starGroupIds);
    if (!Number.isSafeInteger(page) || page < 1) {
      throw new SupplierError({
        code: 'bad_request',
        action,
        detail: 'PRICEPAGE must be 1 or more',
      });
    }
    const currencyId = await this.#currencyOf(query.departureId, query.countryId, options);
    if (currencyId === undefined) return { items: [], skipped: 0, problems: [] };
    const values = await this.#call(
      action,
      PricesAnswerSchema,
      searchParams(query, page, currencyId),
      options,
    );
    return readPrices(values, {
      departureId: query.departureId,
      countryId: query.countryId,
      adults: query.adults,
      childrenAges: query.childrenAges,
      currencyId,
    });
  }

  /**
   * The same price request narrowed to the offer's hotel, date, nights and party, grouped finely
   * enough that the offer is a group of its own (`PARTITION_PRICE=63`); the offer is then found by
   * its id, or by its keys (`findRechecked`). Found and sellable: `same` or `changed` (another price
   * or currency); otherwise — `no_results` included — `unavailable`.
   */
  async recheckOffer(
    snapshot: SupplierOfferSnapshot,
    options: SupplierCallOptions = {},
  ): Promise<SupplierRecheck> {
    const action = 'SearchTour_PRICES';
    const parsed = SamoOfferRequestSchema.safeParse(snapshot.request);
    if (!parsed.success) {
      throw new SupplierError({
        code: 'bad_request',
        action,
        detail: 'the offer was not found by a SAMO search: nothing to ask again',
      });
    }
    const request = parsed.data;
    const values = await this.#call(action, PricesAnswerSchema, recheckParams(request), options);
    const { items } = readPrices(values, { ...request });
    const offer = findRechecked(items, snapshot.externalId, request);
    if (offer === undefined || !isSellable(offer)) return { status: 'unavailable' };
    const same =
      offer.currency === snapshot.currency && cents(offer.price) === cents(snapshot.price);
    return { status: same ? 'same' : 'changed', offer };
  }

  /**
   * The currency of the direction's search form (`selected`; the first one when none is), from
   * `SearchTour_CURRENCIES`, reused for SAMO_CURRENCY_TTL_MS; undefined when the direction lists
   * none (`no_results` included): nothing is sold there. The windows of a search ask at the same
   * moment: they share one request (made with the first caller's signal; all windows of a search
   * have the same one). Only a currency found is kept: a failure is the failure of the searches
   * that asked, and the next search asks again.
   */
  #currencyOf(
    departureId: string,
    countryId: string,
    options: SupplierCallOptions,
  ): Promise<string | undefined> {
    const key = `${departureId}:${countryId}`;
    const known = this.#currencies.get(key);
    if (known && known.until > performance.now()) return Promise.resolve(known.id);
    let lookup = this.#currencyLookups.get(key);
    if (lookup === undefined) {
      lookup = this.#lookUpCurrency(key, departureId, countryId, options).finally(() => {
        this.#currencyLookups.delete(key);
      });
      this.#currencyLookups.set(key, lookup);
    }
    return lookup;
  }

  async #lookUpCurrency(
    key: string,
    departureId: string,
    countryId: string,
    options: SupplierCallOptions,
  ): Promise<string | undefined> {
    const { items } = await this.#rows(
      'SearchTour_CURRENCIES',
      CurrencySchema,
      departureId,
      countryId,
      options,
      (row) => row,
    );
    const chosen = items.find((currency) => currency.selected === true) ?? items[0];
    if (chosen === undefined) return undefined;
    this.#currencies.set(key, { id: chosen.id, until: performance.now() + SAMO_CURRENCY_TTL_MS });
    return chosen.id;
  }

  /** A directory of a departure city and a country, read row by row (`readRows`). */
  async #rows<S extends z.ZodType, T>(
    action: string,
    row: S,
    departureId: string,
    countryId: string,
    options: SupplierCallOptions & { minTimeoutMs?: number },
    map: (value: z.output<S>) => T,
  ): Promise<SupplierListing<T>> {
    const params = this.#params(action, { TOWNFROMINC: departureId, STATEINC: countryId });
    const values = await this.#call(action, RowsSchema, params, options);
    return readRows(action, values, row, map);
  }

  /**
   * A call whose "nothing matches" (`no_results`: a departure city with no countries left, a
   * country with no hotels on sale) is an empty directory, not a failure.
   */
  async #call<S extends z.ZodType<unknown[]>>(
    action: string,
    schema: S,
    params: SamoParams,
    options: SupplierCallOptions & { minTimeoutMs?: number },
  ): Promise<z.output<S>> {
    try {
      return await this.transport.call(action, schema, params, options);
    } catch (error) {
      if (error instanceof SupplierError && error.code === 'no_results') return [] as z.output<S>;
      throw error;
    }
  }

  /** A list of ids for a filter (`TOWNS=5,4302`): each one a SAMO id, refused before a request. */
  #idList(action: string, name: string, ids: readonly string[]): void {
    for (const id of ids) this.#params(action, { [name]: id });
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

/** A price to the cent, for comparing two prices of one offer. */
const cents = (price: number) => Math.round(price * 100);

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

Expected: PASS. `Test Files  79 passed (79)` и `Tests  1146 passed (1146)`. Vitest не печатает вывод прошедших тестов; время разбора большого ответа — отдельной командой.

Run: `pnpm exec vitest run apps/api/src/suppliers/samo/samo-prices.spec.ts --silent=false`

Expected: PASS, 42 теста; в выводе строка `SearchTour_PRICES, 2000 prices, … KiB: JSON.parse … ms, schema and offers … ms` — запишите числа в отчёт о выполнении (при повторном прогоне плана: `JSON.parse` 14,2 мс, схема и предложения 23,2 мс (5036 KiB)).

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  79 passed (79)` и `Tests  1146 passed (1146)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src apps/api/test
git commit -m "feat(suppliers): search and recheck of prices in the SAMO adapter" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 4: План поиска и обработка предложений

Чистые функции сервиса поиска: нормализация названий и ключ кеша, даты и окна, распределение предела запросов, сужение; запись предложения с сомами, фильтры шага 7 и бюджета, порядок выдачи.

**Files:**
- Create: `apps/api/src/search/search-plan.ts`, `apps/api/src/search/search-results.ts`
- Test: `apps/api/src/search/search-plan.spec.ts`, `apps/api/src/search/search-results.spec.ts`

**Interfaces:**
- Consumes (Task 1): `daysBetween`, `SearchQuery`, `Budget`, `KgsRates`, `KGS_RATE_CURRENCIES`; (Task 2): `OfferRecord`; (Task 3): `SupplierOffer`, `isSellable`.
- Produces: `SEARCH_WINDOW_DAYS` (7), `SEARCH_TIME_ZONE` (`Asia/Bishkek`), `normalizeName`, `normalizeQuery`, `queryHash`, `dateIn(timeZone, now)`, `addDays(date, days)`, `DateWindow`, `splitDates(range, count)`, `RequestPlan`, `planRequests(range, suppliers, limit, concurrency)`, `RequestRange`, `narrowRange(range)`; `toCents`, `starsOf(category)`, `kgsRateOf(currency, rates)`, `toOfferRecord(offer, supplierId, query, rates)`, `priceInBudgetCurrency(offer, budget, rates)`, `keepsOffer(offer, record, query, rates)`, `compareOffers(one, other)`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/src/search/search-plan.spec.ts`:

```ts
import type { SearchQuery } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import {
  addDays,
  dateIn,
  narrowRange,
  normalizeName,
  normalizeQuery,
  planRequests,
  queryHash,
  SEARCH_TIME_ZONE,
  splitDates,
} from './search-plan.js';

const QUERY: SearchQuery = {
  departure: 'Бишкек',
  country: 'Турция',
  resorts: ['Кемер', 'Анталья'],
  checkIn: { from: '2026-11-01', to: '2026-11-07' },
  nights: { from: 7, to: 10 },
  adults: 2,
  childrenAges: [12, 3],
  meals: ['UAI', 'AI'],
  stars: [5, 4],
};

describe('normalizeName', () => {
  it.each([
    ['  Анталья ', 'анталья'],
    ['Шарм-Эль-Шейх', 'шарм-эль-шейх'],
    ['Алёнушка', 'аленушка'],
    ['Абу   Даби', 'абу даби'],
    ['Ｂｉｓｈｋｅｋ', 'bishkek'],
  ])('reads %j as %j', (name, normalized) => {
    expect(normalizeName(name)).toBe(normalized);
  });
});

describe('the key of the cache', () => {
  it('normalizes the names and puts the lists in order, without repeats', () => {
    expect(normalizeQuery({ ...QUERY, resorts: ['Кемер', 'кемер ', 'Анталья'] })).toEqual({
      departure: 'бишкек',
      country: 'турция',
      resorts: ['анталья', 'кемер'],
      checkIn: { from: '2026-11-01', to: '2026-11-07' },
      nights: { from: 7, to: 10 },
      adults: 2,
      childrenAges: [3, 12],
      meals: ['ai', 'uai'],
      stars: [4, 5],
    });
  });

  it('keeps the ages of two children of the same age', () => {
    expect(normalizeQuery({ ...QUERY, childrenAges: [5, 5] }).childrenAges).toEqual([5, 5]);
  });

  it('is the same for the same search written differently', () => {
    const same: SearchQuery = {
      ...QUERY,
      departure: ' бишкек',
      resorts: ['анталья', 'КЕМЕР'],
      childrenAges: [3, 12],
      meals: ['ai', 'UAI', 'AI'],
      stars: [4, 5, 5],
    };

    expect(queryHash(same)).toBe(queryHash(QUERY));
    expect(queryHash(QUERY)).toMatch(/^[0-9a-f]{64}$/);
  });

  it.each([
    ['another country', { country: 'Египет' }],
    ['other dates', { checkIn: { from: '2026-11-02', to: '2026-11-07' } }],
    ['other nights', { nights: { from: 7, to: 11 } }],
    ['another party', { adults: 3 }],
    ['other children', { childrenAges: [12, 4] }],
    ['no resorts', { resorts: [] }],
    ['other stars', { stars: [5] }],
    ['a budget', { budget: { max: 2000, currency: 'USD' as const } }],
  ])('differs for %s', (_case, change: Partial<SearchQuery>) => {
    expect(queryHash({ ...QUERY, ...change })).not.toBe(queryHash(QUERY));
  });

  it('differs for the same budget in another currency', () => {
    expect(queryHash({ ...QUERY, budget: { max: 2000, currency: 'USD' } })).not.toBe(
      queryHash({ ...QUERY, budget: { max: 2000, currency: 'EUR' } }),
    );
  });
});

describe('dates', () => {
  it('takes today in Bishkek, six hours ahead of UTC', () => {
    expect(SEARCH_TIME_ZONE).toBe('Asia/Bishkek');
    expect(dateIn(SEARCH_TIME_ZONE, new Date('2026-10-07T18:30:00Z'))).toBe('2026-10-08');
    expect(dateIn(SEARCH_TIME_ZONE, new Date('2026-10-07T17:59:00Z'))).toBe('2026-10-07');
  });

  it('adds days across months and years', () => {
    expect(addDays('2026-11-28', 3)).toBe('2026-12-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2026-11-01', 0)).toBe('2026-11-01');
  });

  it('splits a range into windows that follow each other, the first ones a day longer', () => {
    expect(splitDates({ from: '2026-11-01', to: '2026-11-17' }, 3)).toEqual([
      { from: '2026-11-01', to: '2026-11-06' },
      { from: '2026-11-07', to: '2026-11-12' },
      { from: '2026-11-13', to: '2026-11-17' },
    ]);
  });

  it('never makes more windows than days, nor fewer than one', () => {
    expect(splitDates({ from: '2026-11-01', to: '2026-11-02' }, 3)).toEqual([
      { from: '2026-11-01', to: '2026-11-01' },
      { from: '2026-11-02', to: '2026-11-02' },
    ]);
    expect(splitDates({ from: '2026-11-01', to: '2026-11-07' }, 0)).toEqual([
      { from: '2026-11-01', to: '2026-11-07' },
    ]);
  });
});

describe('planRequests', () => {
  const week = { from: '2026-11-01', to: '2026-11-07' };
  const month = { from: '2026-11-01', to: '2026-12-01' };

  it('asks each supplier one week-long window and keeps the rest for repeats', () => {
    expect(planRequests(week, 2, 6, 10)).toEqual({ windows: 1, suppliers: 2, spare: 4 });
  });

  it('asks for as many weeks as the dates need while the limit allows', () => {
    expect(planRequests({ from: '2026-11-01', to: '2026-11-15' }, 2, 6, 10)).toEqual({
      windows: 3,
      suppliers: 2,
      spare: 0,
    });
    expect(planRequests(month, 1, 30, 10)).toEqual({ windows: 5, suppliers: 1, spare: 25 });
  });

  it('makes the windows longer, not the requests more, when the limit is reached', () => {
    expect(planRequests(month, 2, 6, 10)).toEqual({ windows: 3, suppliers: 2, spare: 0 });
    expect(planRequests(month, 2, 7, 10)).toEqual({ windows: 3, suppliers: 2, spare: 1 });
  });

  it('gives a supplier no more windows than it takes requests at a time', () => {
    // Two at a time (the default): a third window would wait for a slot within its time limit.
    expect(planRequests(month, 2, 6, 2)).toEqual({ windows: 2, suppliers: 2, spare: 2 });
    expect(planRequests(month, 1, 30, 1)).toEqual({ windows: 1, suppliers: 1, spare: 29 });
  });

  it('asks only as many suppliers as the limit allows, one request each', () => {
    expect(planRequests(week, 3, 2, 10)).toEqual({ windows: 1, suppliers: 2, spare: 0 });
  });

  it('asks nobody without suppliers', () => {
    expect(planRequests(week, 0, 6, 10)).toEqual({ windows: 0, suppliers: 0, spare: 6 });
  });
});

describe('narrowRange', () => {
  it('halves the dates and the nights, keeping their start', () => {
    expect(
      narrowRange({
        checkIn: { from: '2026-11-01', to: '2026-11-07' },
        nights: { from: 7, to: 10 },
      }),
    ).toEqual({ checkIn: { from: '2026-11-01', to: '2026-11-04' }, nights: { from: 7, to: 8 } });
  });

  it('narrows what can still be narrowed', () => {
    expect(
      narrowRange({
        checkIn: { from: '2026-11-01', to: '2026-11-01' },
        nights: { from: 7, to: 9 },
      }),
    ).toEqual({ checkIn: { from: '2026-11-01', to: '2026-11-01' }, nights: { from: 7, to: 8 } });
    expect(
      narrowRange({
        checkIn: { from: '2026-11-01', to: '2026-11-02' },
        nights: { from: 7, to: 7 },
      }),
    ).toEqual({ checkIn: { from: '2026-11-01', to: '2026-11-01' }, nights: { from: 7, to: 7 } });
  });

  it('has nothing to narrow in one date and one night', () => {
    expect(
      narrowRange({
        checkIn: { from: '2026-11-01', to: '2026-11-01' },
        nights: { from: 7, to: 7 },
      }),
    ).toBeUndefined();
  });
});
```

Создайте `apps/api/src/search/search-results.spec.ts`:

```ts
import type { KgsRates } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { SupplierOffer } from '../suppliers/travel-supplier.js';
import {
  compareOffers,
  keepsOffer,
  kgsRateOf,
  priceInBudgetCurrency,
  starsOf,
  toOfferRecord,
} from './search-results.js';
import type { OfferRecord } from './search-store.js';

const SUPPLIER_ID = '0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';
const RATES: KgsRates = { USD: 87.45, EUR: 101.2 };

const OFFER: SupplierOffer = {
  externalId: '0x01',
  hotelExternalId: '16531',
  hotelName: 'Adora Golf Resort',
  resortExternalId: '5',
  resortName: 'Antalya',
  category: '*****',
  room: 'STD ROOM',
  meal: 'UAI',
  checkIn: '2026-11-03',
  nights: 7,
  price: 601,
  currency: 'USD',
  hotelAvailability: 'few',
  flightThere: 'yes',
  flightBack: 'request',
  instantConfirmation: true,
  stopSale: false,
  request: { hotelId: '16531' },
  details: { tour: 'Antalya for online' },
};

const record = (offer: Partial<SupplierOffer> = {}, rates: KgsRates = RATES): OfferRecord =>
  toOfferRecord({ ...OFFER, ...offer }, SUPPLIER_ID, { adults: 2, childrenAges: [5] }, rates);

describe('starsOf', () => {
  it.each([
    ['*****', 5],
    ['*', 1],
    ['4*', 4],
    ['4 *', 4],
    ['3+', 3],
    [' 2 ', 2],
    ['HV-1', null],
    ['Apart', null],
    ['******', null],
    ['10', null],
    ['', null],
    [undefined, null],
  ])('reads %j as %j', (category, stars) => {
    expect(starsOf(category)).toBe(stars);
  });
});

describe('the som price', () => {
  it('takes the rate of the currency from the settings, and 1 for som', () => {
    expect(kgsRateOf('USD', RATES)).toBe(87.45);
    expect(kgsRateOf(' eur ', RATES)).toBe(101.2);
    expect(kgsRateOf('KGS', RATES)).toBe(1);
    expect(kgsRateOf('RUB', RATES)).toBeUndefined();
    expect(kgsRateOf('у.е.', RATES)).toBeUndefined();
  });

  it('stores the offer with the party of the request, its stars and its som price to the cent', () => {
    expect(record()).toEqual({
      supplierId: SUPPLIER_ID,
      externalOfferId: '0x01',
      request: { hotelId: '16531' },
      hotelExternalId: '16531',
      hotelName: 'Adora Golf Resort',
      resortExternalId: '5',
      resortName: 'Antalya',
      stars: 5,
      category: '*****',
      room: 'STD ROOM',
      meal: 'UAI',
      checkIn: '2026-11-03',
      nights: 7,
      adults: 2,
      childrenAges: [5],
      price: 601,
      currency: 'USD',
      // 601 × 87.45 = 52 557.45 (the float product is 52557.450000000004).
      priceKgs: 52557.45,
      fxRate: 87.45,
      hotelAvailability: 'few',
      flightThere: 'yes',
      flightBack: 'request',
      instantConfirmation: true,
      raw: { tour: 'Antalya for online' },
    });
  });

  it('keeps an offer in a currency without a rate, without a som price', () => {
    expect(record({ currency: 'RUB', price: 18030.456 })).toMatchObject({
      price: 18030.46,
      currency: 'RUB',
      priceKgs: null,
      fxRate: null,
    });
  });

  it('leaves out what the supplier did not say', () => {
    const bare: SupplierOffer = { ...OFFER };
    delete bare.category;
    delete bare.instantConfirmation;

    expect(toOfferRecord(bare, SUPPLIER_ID, { adults: 1, childrenAges: [] }, {})).toMatchObject({
      stars: null,
      category: null,
      instantConfirmation: null,
      priceKgs: null,
    });
  });
});

describe('what stays in the results', () => {
  const query = { stars: [] as number[] };

  it.each([
    ['an offer that can be sold', {}, true],
    ['no rooms', { hotelAvailability: 'no' as const }, false],
    ['no seats back', { flightBack: 'no' as const }, false],
    ['a stop-sale', { stopSale: true }, false],
  ])('keeps %s: %s', (_case, change: Partial<SupplierOffer>, kept) => {
    const offer = { ...OFFER, ...change };

    expect(keepsOffer(offer, record(change), query, RATES)).toBe(kept);
  });

  it('keeps the stars asked for, and not an offer whose stars are not known', () => {
    const fours = { stars: [4, 3] };

    expect(keepsOffer(OFFER, record(), fours, RATES)).toBe(false);
    expect(keepsOffer(OFFER, record({ category: '4*' }), fours, RATES)).toBe(true);
    expect(keepsOffer(OFFER, record({ category: 'HV-1' }), fours, RATES)).toBe(false);
  });

  it('drops an offer over the budget, in any currency with a rate', () => {
    // 601 USD = 52 557.45 som = 519.34 EUR.
    const within = (budget: { max: number; currency: 'KGS' | 'USD' | 'EUR' | 'RUB' }) =>
      keepsOffer(OFFER, record(), { stars: [], budget }, RATES);

    expect(within({ max: 601, currency: 'USD' })).toBe(true);
    expect(within({ max: 600, currency: 'USD' })).toBe(false);
    expect(within({ max: 52_557.45, currency: 'KGS' })).toBe(true);
    expect(within({ max: 52_000, currency: 'KGS' })).toBe(false);
    expect(within({ max: 520, currency: 'EUR' })).toBe(true);
    expect(within({ max: 519, currency: 'EUR' })).toBe(false);
    // No rate for roubles: nobody can tell, the offer stays.
    expect(within({ max: 1, currency: 'RUB' })).toBe(true);
  });

  it('converts a price into the currency of a budget through som', () => {
    expect(
      priceInBudgetCurrency({ price: 100, currency: 'EUR' }, { max: 1, currency: 'USD' }, RATES),
    ).toBeCloseTo(115.72, 2);
    expect(
      priceInBudgetCurrency({ price: 100, currency: 'usd' }, { max: 1, currency: 'USD' }, {}),
    ).toBe(100);
    expect(
      priceInBudgetCurrency({ price: 100, currency: 'TRY' }, { max: 1, currency: 'USD' }, RATES),
    ).toBeUndefined();
  });
});

describe('the order of the results', () => {
  const sorted = (records: OfferRecord[]) =>
    [...records].sort(compareOffers).map((one) => one.externalOfferId);

  it('puts the cheapest in som first, whatever the currency', () => {
    // In som: 600 USD — 52 470, 600 EUR — 60 720, 700 USD — 61 215.
    expect(
      sorted([
        record({ externalId: 'usd-700', price: 700 }),
        record({ externalId: 'eur-600', price: 600, currency: 'EUR' }),
        record({ externalId: 'usd-600', price: 600 }),
      ]),
    ).toEqual(['usd-600', 'eur-600', 'usd-700']);
  });

  it('puts offers without a som price last, by currency and price', () => {
    expect(
      sorted([
        record({ externalId: 'rub-50000', price: 50_000, currency: 'RUB' }),
        record({ externalId: 'kzt-1', price: 1, currency: 'KZT' }),
        record({ externalId: 'usd-900', price: 900 }),
        record({ externalId: 'rub-40000', price: 40_000, currency: 'RUB' }),
      ]),
    ).toEqual(['usd-900', 'kzt-1', 'rub-40000', 'rub-50000']);
  });

  it('orders equal prices by hotel, date and id, so the order does not depend on who answered first', () => {
    const offers = [
      record({ externalId: 'b', hotelName: 'Beta' }),
      record({ externalId: 'a2', hotelName: 'Alpha', checkIn: '2026-11-04' }),
      record({ externalId: 'a1', hotelName: 'Alpha', checkIn: '2026-11-03' }),
    ];

    expect(sorted(offers)).toEqual(['a1', 'a2', 'b']);
    expect(sorted([...offers].reverse())).toEqual(['a1', 'a2', 'b']);
  });
});
```

Тестов 30 (17 `it`, `it.each` по 5 названиям и 8 отличиям) и 26 (10 `it`, `it.each` по 12 категориям и 4 предложениям).

- [ ] **Step 2: Убедиться, что тесты падают**

Run: `pnpm test`

Expected: FAIL. Не загружаются оба новых файла: `Error: Cannot find module './search-plan.js' imported from …/apps/api/src/search/search-plan.spec.ts` и `Error: Cannot find module './search-results.js' imported from …/apps/api/src/search/search-results.spec.ts`. Строки `Test Files  2 failed | 79 passed (81)` и `Tests  1146 passed (1146)`.

- [ ] **Step 3: Написать реализацию**

Создайте `apps/api/src/search/search-plan.ts`:

```ts
import { createHash } from 'node:crypto';
import { daysBetween, type SearchQuery } from '@amin/contracts';

/*
 * The plan of a search, before any supplier is asked: names compared as people write them, the key
 * of the cache, the date windows and the narrowing of a range a supplier refused. Pure functions.
 */

/**
 * Departure dates asked of a supplier in one request, when the limit of requests allows: a week.
 * The suppliers' own limits are not published (stage 2 plan, section 2); a narrower window also
 * gives the one page read (the cheapest price of each hotel) more dates. Part 7 checks it.
 */
export const SEARCH_WINDOW_DAYS = 7;

/** The managers' and the customers' time zone: "today" is today in Bishkek. */
export const SEARCH_TIME_ZONE = 'Asia/Bishkek';

/**
 * A name as it is compared: Unicode compatibility form, spaces trimmed and collapsed, lower case,
 * `ё` as `е` («Алания» and « алания », «Шарм-эль-Шейх» and «шарм-эль-шейх» are one name).
 */
export function normalizeName(name: string): string {
  return name.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase().replaceAll('ё', 'е');
}

/** Without repeats, in code-unit order: the same on every machine, whatever its locale. */
const uniqueNames = (names: readonly string[]): string[] => [...new Set(names)].sort();
const uniqueNumbers = (numbers: readonly number[]): number[] =>
  [...new Set(numbers)].sort((one, other) => one - other);

/**
 * The request in a form that is the same for the same search: names normalized, lists without
 * repeats and in order (the order of resorts, meals, stars and children's ages changes nothing).
 */
export function normalizeQuery(query: SearchQuery): SearchQuery {
  const normalized: SearchQuery = {
    departure: normalizeName(query.departure),
    country: normalizeName(query.country),
    resorts: uniqueNames(query.resorts.map(normalizeName)),
    checkIn: { from: query.checkIn.from, to: query.checkIn.to },
    nights: { from: query.nights.from, to: query.nights.to },
    adults: query.adults,
    childrenAges: [...query.childrenAges].sort((one, other) => one - other),
    meals: uniqueNames(query.meals.map(normalizeName)),
    stars: uniqueNumbers(query.stars),
  };
  if (query.budget) normalized.budget = { max: query.budget.max, currency: query.budget.currency };
  return normalized;
}

/**
 * The key of the cache: SHA-256 (hex) of the normalized request, its keys in a fixed order. Two
 * requests have one key exactly when they ask for the same search.
 */
export function queryHash(query: SearchQuery): string {
  const normalized = normalizeQuery(query);
  const canonical = JSON.stringify([
    normalized.departure,
    normalized.country,
    normalized.resorts,
    normalized.checkIn.from,
    normalized.checkIn.to,
    normalized.nights.from,
    normalized.nights.to,
    normalized.adults,
    normalized.childrenAges,
    normalized.meals,
    normalized.stars,
    normalized.budget?.max ?? null,
    normalized.budget?.currency ?? null,
  ]);
  return createHash('sha256').update(canonical).digest('hex');
}

/** The date of `now` in `timeZone`, ISO `YYYY-MM-DD`. */
export function dateIn(timeZone: string, now: Date): string {
  // `en-CA` writes a date as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/** The ISO date `days` after `date`. */
export function addDays(date: string, days: number): string {
  const at = new Date(`${date}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + days);
  return at.toISOString().slice(0, 10);
}

/** Departure dates, both ends included. */
export interface DateWindow {
  from: string;
  to: string;
}

/**
 * The range in `count` windows that follow each other and differ by a day at most (the first ones
 * are the longer); never more windows than days.
 */
export function splitDates(range: DateWindow, count: number): DateWindow[] {
  const days = daysBetween(range.from, range.to) + 1;
  const windows = Math.max(1, Math.min(count, days));
  const base = Math.floor(days / windows);
  const longer = days % windows;
  const result: DateWindow[] = [];
  let from = range.from;
  for (let index = 0; index < windows; index += 1) {
    const length = base + (index < longer ? 1 : 0);
    result.push({ from, to: addDays(from, length - 1) });
    from = addDays(from, length);
  }
  return result;
}

/** How the requests of a search are shared out. */
export interface RequestPlan {
  /** Date windows each supplier asked gets: one request each. */
  windows: number;
  /** Suppliers asked: the first ones, when the limit is smaller than their number. */
  suppliers: number;
  /** Requests left within the limit, for repeats over a narrower range. */
  spare: number;
}

/**
 * Shares the limit of requests per search (`search.maxRequestsPerSearch`) among the suppliers: as
 * many week-long windows as the dates need, but no more than an equal share allows and no more
 * than a supplier takes at a time (`concurrency`, `search.supplierConcurrency`: a window waiting
 * for a slot spends its own time limit waiting, so it would run out of time behind the others);
 * windows then get longer. Whatever is left over pays for repeats over a narrower range. A limit
 * smaller than the number of suppliers asks the first ones, one request each.
 */
export function planRequests(
  range: DateWindow,
  suppliers: number,
  limit: number,
  concurrency: number,
): RequestPlan {
  if (suppliers === 0) return { windows: 0, suppliers: 0, spare: limit };
  if (limit < suppliers) return { windows: 1, suppliers: limit, spare: 0 };
  const wanted = Math.ceil((daysBetween(range.from, range.to) + 1) / SEARCH_WINDOW_DAYS);
  const windows = Math.max(1, Math.min(wanted, Math.floor(limit / suppliers), concurrency));
  return { windows, suppliers, spare: limit - windows * suppliers };
}

/** What one request asks for besides the place and the party: its dates and nights. */
export interface RequestRange {
  checkIn: DateWindow;
  nights: { from: number; to: number };
}

/**
 * The range of a request a supplier refused as too wide (`narrow_range`), narrowed once: the first
 * half of the dates and the first half of the nights, each rounded up (the error does not say which
 * of them is too wide). Undefined when there is nothing left to narrow: one date and one night.
 */
export function narrowRange(range: RequestRange): RequestRange | undefined {
  const days = daysBetween(range.checkIn.from, range.checkIn.to) + 1;
  const nights = range.nights.to - range.nights.from + 1;
  if (days === 1 && nights === 1) return undefined;
  return {
    checkIn: { from: range.checkIn.from, to: addDays(range.checkIn.from, Math.ceil(days / 2) - 1) },
    nights: { from: range.nights.from, to: range.nights.from + Math.ceil(nights / 2) - 1 },
  };
}
```

Создайте `apps/api/src/search/search-results.ts`:

```ts
import {
  type Budget,
  KGS_RATE_CURRENCIES,
  type KgsRateCurrency,
  type KgsRates,
  type SearchQuery,
} from '@amin/contracts';
import { isSellable, type SupplierOffer } from '../suppliers/travel-supplier.js';
import type { OfferRecord } from './search-store.js';

/*
 * The offers of a search after the suppliers answered (spec, section 6, steps 6–7): in the common
 * model with the som price, without what cannot be sold or does not fit the request, cheapest
 * first. Pure functions.
 */

/** A price to the cent, the precision the offers table keeps. */
export const toCents = (value: number): number => Math.round(value * 100) / 100;

/**
 * Stars of a category as a supplier writes it: `*****` — 5, `4*`, `4 *`, `4+`, `4` — 4; anything
 * else (`HV-1`, `Apart`, more than five) — none.
 */
export function starsOf(category: string | undefined): number | null {
  const text = category?.trim() ?? '';
  if (/^\*{1,5}$/.test(text)) return text.length;
  const digit = /^([1-5])(?:\s*[*+]|\s*$)/.exec(text)?.[1];
  return digit === undefined ? null : Number(digit);
}

const isKgsRateCurrency = (code: string): code is KgsRateCurrency =>
  (KGS_RATE_CURRENCIES as readonly string[]).includes(code);

/**
 * Som per unit of a currency: 1 for som itself, the rate of the settings for a currency that has
 * one; undefined otherwise. The supplier's name of the currency is compared without case.
 */
export function kgsRateOf(currency: string, rates: KgsRates): number | undefined {
  const code = currency.trim().toUpperCase();
  if (code === 'KGS') return 1;
  return isKgsRateCurrency(code) ? rates[code] : undefined;
}

/**
 * An offer in the form it is stored (spec, section 4, `offers`): the supplier's offer, the party of
 * the request, the stars read from the category, the price to the cent and the som price by the
 * rates of the settings (both empty without a rate for its currency).
 */
export function toOfferRecord(
  offer: SupplierOffer,
  supplierId: string,
  query: Pick<SearchQuery, 'adults' | 'childrenAges'>,
  rates: KgsRates,
): OfferRecord {
  const price = toCents(offer.price);
  const rate = kgsRateOf(offer.currency, rates);
  return {
    supplierId,
    externalOfferId: offer.externalId,
    request: offer.request,
    hotelExternalId: offer.hotelExternalId,
    hotelName: offer.hotelName,
    resortExternalId: offer.resortExternalId,
    resortName: offer.resortName,
    stars: starsOf(offer.category),
    category: offer.category ?? null,
    room: offer.room,
    meal: offer.meal,
    checkIn: offer.checkIn,
    nights: offer.nights,
    adults: query.adults,
    childrenAges: [...query.childrenAges],
    price,
    currency: offer.currency,
    priceKgs: rate === undefined ? null : toCents(price * rate),
    fxRate: rate ?? null,
    hotelAvailability: offer.hotelAvailability,
    flightThere: offer.flightThere,
    flightBack: offer.flightBack,
    instantConfirmation: offer.instantConfirmation ?? null,
    raw: { ...offer.details },
  };
}

/**
 * The price of an offer in the currency of a budget: as it is when the currencies are the same,
 * through som otherwise, to the cent; undefined when a rate is missing — such an offer is kept, as nobody can
 * tell that it is over the budget.
 */
export function priceInBudgetCurrency(
  offer: Pick<OfferRecord, 'price' | 'currency'>,
  budget: Budget,
  rates: KgsRates,
): number | undefined {
  if (offer.currency.trim().toUpperCase() === budget.currency) return offer.price;
  const offerRate = kgsRateOf(offer.currency, rates);
  const budgetRate = kgsRateOf(budget.currency, rates);
  if (offerRate === undefined || budgetRate === undefined) return undefined;
  return toCents((offer.price * offerRate) / budgetRate);
}

/**
 * Whether an offer stays in the results: it can be sold (places, no stop-sale: `isSellable`), it
 * has the stars asked for (an offer whose stars are not known has not), and it is not over the
 * budget.
 */
export function keepsOffer(
  offer: SupplierOffer,
  record: OfferRecord,
  query: Pick<SearchQuery, 'stars' | 'budget'>,
  rates: KgsRates,
): boolean {
  if (!isSellable(offer)) return false;
  const stars = record.stars ?? null;
  if (query.stars.length > 0 && (stars === null || !query.stars.includes(stars))) return false;
  if (query.budget) {
    const price = priceInBudgetCurrency(record, query.budget, rates);
    if (price !== undefined && price > query.budget.max) return false;
  }
  return true;
}

/**
 * The order of the results: by the som price, cheapest first; offers without one after all that
 * have one, by currency and price; then by hotel, date, supplier and the supplier's id, so the
 * order of equal prices does not depend on which supplier answered first.
 */
export function compareOffers(one: OfferRecord, other: OfferRecord): number {
  const oneKgs = one.priceKgs ?? null;
  const otherKgs = other.priceKgs ?? null;
  if (oneKgs !== null && otherKgs !== null && oneKgs !== otherKgs) return oneKgs - otherKgs;
  if ((oneKgs === null) !== (otherKgs === null)) return oneKgs === null ? 1 : -1;
  if (oneKgs === null && one.currency !== other.currency) {
    return one.currency < other.currency ? -1 : 1;
  }
  if (oneKgs === null && one.price !== other.price) return one.price - other.price;
  return (
    compareText(one.hotelName, other.hotelName) ||
    compareText(one.checkIn, other.checkIn) ||
    compareText(one.supplierId, other.supplierId) ||
    compareText(one.externalOfferId, other.externalOfferId)
  );
}

const compareText = (one: string, other: string): number =>
  one < other ? -1 : one > other ? 1 : 0;
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  81 passed (81)` и `Tests  1202 passed (1202)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  81 passed (81)` и `Tests  1202 passed (1202)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src
git commit -m "feat(search): date windows, the cache key, som prices and the order of offers" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 5: Сервис поиска

Проверка запроса по каталогам и выбор поставщиков (`SearchCatalog`), сам поиск (`SearchService`: кеш, окна, параллельные запросы с общим сроком, сужение, неполный результат, сомы, фильтры, порядок, запись), модуль в web.

**Files:**
- Create: `apps/api/src/search/search-catalog.ts`, `apps/api/src/search/search.service.ts`, `apps/api/src/search/search.module.ts`
- Modify: `apps/api/src/web.module.ts` (весь файл: `SearchModule`), `apps/api/src/catalog/catalog.module.ts` (весь файл: комментарий о чтении каталога поиском)
- Test: `apps/api/test/support/search-catalog.ts`, `apps/api/test/search.int-spec.ts`

**Interfaces:**
- Consumes (часть 1): `SuppliersService` (`list`, `adapterFor`), `SupplierState`, `SupplierError`; (часть 2): таблицы каталога; (часть 3): `SettingsService` (`search.cacheMinutes`, `search.maxRequestsPerSearch`, `business.kgsRates`); (Tasks 1–4): всё названное там.
- Produces: `SearchableSupplier`, `SupplierPlan`, `CatalogMatched`, `CatalogMatch` (ещё и `SearchUnavailable`), `SearchCatalog.match(query, suppliers)`; `SEARCH_DEADLINE_MS` (25 000), `SEARCH_DEADLINE`, `SearchQueryError` (`issues`), `SearchLogger`, `SearchOptions` (`managerId`, `pageSize`), `SearchService.search(query, options?): Promise<SearchResponse>`, `SearchService.offersPage(searchId, page)`; `SearchModule` (экспортирует `SearchService`, `SearchStore`); для тестов — `seedSearchCatalog`, `clearSearchCatalog`, `SearchSuppliers`, `ScriptedPrice`, `pricesAnswer`, `daysFromToday`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/support/search-catalog.ts`:

```ts
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { inArray, sql } from 'drizzle-orm';
import type { Db } from '../../src/db/client.js';
import {
  searches,
  supplierCountries,
  supplierDepartures,
  supplierHotels,
  supplierMeals,
  supplierResorts,
  supplierRoutes,
} from '../../src/db/schema.js';
import { addDays, dateIn, SEARCH_TIME_ZONE } from '../../src/search/search-plan.js';
import { type FakeSamoReply, SAMO_FIXTURES_DIR } from './fake-samo-server.js';

/** The ids of the two suppliers of the migrations. */
export interface SearchSuppliers {
  kompas: string;
  crystalbay: string;
}

/**
 * A small catalog of both suppliers, as a sync would leave it. Kompas sells Turkey from Bishkek
 * and Osh and Egypt from Bishkek, has two resorts in Turkey (Antalya `50`, Kemer `51`), the meal
 * groups AI and UAI and two hotels (`*****` in group 5, `****` in groups 4 and 45). Crystal Bay sells
 * Turkey and the Emirates from Bishkek (its own ids), has Antalya `500`, AI and one hotel `4*`
 * (group 14). Inactive rows of both (a city, a route, a resort) must never count.
 */
export async function seedSearchCatalog(db: Db, ids: SearchSuppliers): Promise<void> {
  const { kompas, crystalbay } = ids;
  await clearSearchCatalog(db, ids);
  await db.insert(supplierDepartures).values([
    { supplierId: kompas, externalId: '1', name: 'Бишкек', latinName: 'Bishkek' },
    { supplierId: kompas, externalId: '2', name: 'Ош', latinName: 'Osh' },
    { supplierId: kompas, externalId: '3', name: 'Алматы', active: false },
    { supplierId: crystalbay, externalId: '7', name: 'Бишкек' },
  ]);
  await db.insert(supplierCountries).values([
    { supplierId: kompas, externalId: '6', name: 'Турция', latinName: 'Turkey' },
    { supplierId: kompas, externalId: '5', name: 'Египет', latinName: 'Egypt' },
    { supplierId: crystalbay, externalId: '60', name: 'Турция' },
    { supplierId: crystalbay, externalId: '61', name: 'ОАЭ' },
  ]);
  await db.insert(supplierRoutes).values([
    { supplierId: kompas, departureExternalId: '1', countryExternalId: '6' },
    { supplierId: kompas, departureExternalId: '1', countryExternalId: '5' },
    { supplierId: kompas, departureExternalId: '2', countryExternalId: '6' },
    { supplierId: kompas, departureExternalId: '2', countryExternalId: '5', active: false },
    { supplierId: crystalbay, departureExternalId: '7', countryExternalId: '60' },
    { supplierId: crystalbay, departureExternalId: '7', countryExternalId: '61' },
  ]);
  await db.insert(supplierResorts).values([
    {
      supplierId: kompas,
      externalId: '50',
      countryExternalId: '6',
      name: 'Анталья',
      latinName: 'Antalya',
    },
    {
      supplierId: kompas,
      externalId: '51',
      countryExternalId: '6',
      name: 'Кемер',
      latinName: 'Kemer',
    },
    { supplierId: kompas, externalId: '52', countryExternalId: '6', name: 'Сиде', active: false },
    { supplierId: crystalbay, externalId: '500', countryExternalId: '60', name: 'Анталья' },
  ]);
  await db.insert(supplierMeals).values([
    { supplierId: kompas, externalId: '126', name: 'AI' },
    { supplierId: kompas, externalId: '127', name: 'UAI' },
    { supplierId: crystalbay, externalId: '1', name: 'AI' },
  ]);
  await db.insert(supplierHotels).values([
    {
      supplierId: kompas,
      externalId: '1001',
      countryExternalId: '6',
      resortExternalId: '50',
      name: 'Kompas Five',
      stars: '*****',
      starGroupKeys: ['5'],
    },
    {
      supplierId: kompas,
      externalId: '1002',
      countryExternalId: '6',
      resortExternalId: '51',
      name: 'Kompas Four',
      stars: '****',
      starGroupKeys: ['4', '45'],
    },
    {
      supplierId: crystalbay,
      externalId: '2001',
      countryExternalId: '60',
      resortExternalId: '500',
      name: 'Crystal Four',
      stars: '4*',
      starGroupKeys: ['14'],
    },
  ]);
}

/** Removes the catalogs of both suppliers and every search that has their offers. */
export async function clearSearchCatalog(db: Db, ids: SearchSuppliers): Promise<void> {
  const both = [ids.kompas, ids.crystalbay];
  await db.delete(searches).where(
    sql`${searches.id} IN (SELECT search_id FROM offers WHERE supplier_id IN (${sql.join(
      both.map((id) => sql`${id}`),
      sql`, `,
    )}))`,
  );
  for (const table of [
    supplierDepartures,
    supplierCountries,
    supplierRoutes,
    supplierResorts,
    supplierMeals,
    supplierHotels,
  ]) {
    await db.delete(table).where(inArray(table.supplierId, both));
  }
}

/** The one price of the fixture: the documentation's example. */
const PRICE = (
  JSON.parse(readFileSync(path.join(SAMO_FIXTURES_DIR, 'SearchTour_PRICES.json'), 'utf8')) as {
    SearchTour_PRICES: { prices: Record<string, unknown>[] };
  }
).SearchTour_PRICES.prices[0]!;

/** A hotel's price in a scripted answer: what differs from the fixture's price. */
export interface ScriptedPrice {
  hotelKey: string;
  hotel: string;
  price: number;
  currency?: string;
  star?: string;
  /** Any other field of the price (`stopSale`, `hotelAvailability`, `freights`). */
  fields?: Record<string, unknown>;
}

/**
 * An answer of `SearchTour_PRICES` to a request: each scripted hotel once, departing on the first
 * date and staying the shortest stay the request asks for, with places everywhere unless the
 * script says otherwise; ids differ per date and nights, as a supplier's would.
 */
export function pricesAnswer(
  params: Record<string, string>,
  hotels: readonly ScriptedPrice[],
): FakeSamoReply {
  const checkIn = params['CHECKIN_BEG'] ?? '';
  const nights = params['NIGHTS_FROM'] ?? '';
  return {
    json: {
      SearchTour_PRICES: {
        prices: hotels.map((hotel) => ({
          ...PRICE,
          id: `0x${hotel.hotelKey}-${checkIn}-${nights}`,
          checkIn,
          nights,
          hotelKey: hotel.hotelKey,
          hotel: hotel.hotel,
          townKey: '50',
          town: 'Antalya',
          price: String(hotel.price),
          currency: hotel.currency ?? 'USD',
          star: hotel.star ?? '****',
          hotelAvailability: 'YYYY',
          freights: { econom: { in: 'Y', out: 'Y' } },
          stopSale: '',
          stopSpog: '',
          ...hotel.fields,
        })),
      },
    },
  };
}

/** The ISO date `days` from today in Bishkek: searches never ask for dates that have passed. */
export const daysFromToday = (days: number): string =>
  addDays(dateIn(SEARCH_TIME_ZONE, new Date()), days);
```

Создайте `apps/api/test/search.int-spec.ts`:

```ts
import type { KgsRates, SearchQuery, SearchResponse, SearchResults } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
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
import { SuppliersService } from '../src/suppliers/suppliers.service.js';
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
  const serviceWith = (settings: Partial<SearchSettings> = {}, deadlineMs = 5_000) => {
    const values: SearchSettings = { ...DEFAULTS, ...settings };
    const stub = {
      get: (key: keyof SearchSettings) => Promise.resolve(values[key]),
    } as unknown as Pick<SettingsService, 'get'>;
    return new SearchService(
      app.get(SuppliersService),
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

Тестов 29. Сервис в тесте собирается с настройками по выбору теста (без кеша, кроме тестов кеша) и коротким сроком ожидания; последний тест проверяет сервис, который собрало приложение.

- [ ] **Step 2: Убедиться, что тест падает**

Run: `pnpm test`

Expected: FAIL. Не загружается только `search.int-spec.ts`: `Error: Cannot find module '../src/search/search-catalog.js' imported from …/apps/api/test/search.int-spec.ts` (или такое же сообщение о `../src/search/search.service.js`). Строки `Test Files  1 failed | 81 passed (82)` и `Tests  1202 passed (1202)`.

- [ ] **Step 3: Написать реализацию**

Создайте `apps/api/src/search/search-catalog.ts`:

```ts
import {
  SEARCH_MAX_OPTIONS,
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
import type { SupplierState } from '../suppliers/suppliers.service.js';
import type { TravelSupplier } from '../suppliers/travel-supplier.js';
import { normalizeName } from './search-plan.js';
import { starsOf } from './search-results.js';

/** A supplier that can be searched now: switched on, configured, with an adapter that searches. */
export interface SearchableSupplier {
  supplier: SupplierState;
  adapter: TravelSupplier;
}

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
 * The names to offer in place of an unknown one: each name once (by its normalized form), in
 * Russian alphabetical order, at most SEARCH_MAX_OPTIONS.
 */
function optionsOf(rows: readonly NamedRow[]): string[] {
  const byName = new Map<string, string>();
  for (const row of rows) {
    const key = normalizeName(row.name);
    if (!byName.has(key)) byName.set(key, row.name.trim());
  }
  return [...byName.values()]
    .sort((one, other) => one.localeCompare(other, 'ru'))
    .slice(0, SEARCH_MAX_OPTIONS);
}

const unknown = (
  field: SearchUnknown['field'],
  values: string[],
  rows: readonly NamedRow[],
): SearchUnknown => ({ kind: 'unknown', field, values, options: optionsOf(rows) });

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
    if (fromHere.length === 0) return unknown('departure', [query.departure], departures);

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
    if (plans.length === 0) return unknown('country', [query.country], sold);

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
    if (missing.length > 0) return unknown(field, missing, rows);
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

Создайте `apps/api/src/search/search.service.ts`:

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
import { type SearchableSupplier, SearchCatalog, type SupplierPlan } from './search-catalog.js';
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

    const match = await this.catalog.match(query, await this.#searchable());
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

  /** Suppliers switched on and configured whose adapter searches, in their order. */
  async #searchable(): Promise<SearchableSupplier[]> {
    const searchable: SearchableSupplier[] = [];
    for (const supplier of await this.suppliers.list()) {
      if (!supplier.enabled) continue;
      const adapter = this.suppliers.adapterFor(supplier);
      if (adapter?.capabilities.has('search')) searchable.push({ supplier, adapter });
    }
    return searchable;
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
  ): Promise<{ offers: SupplierOffer[]; error?: SupplierErrorKind }> {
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
        return error.code === 'no_results' ? { offers: [] } : { offers: [], error: error.code };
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
      skipReason: plan.skipReason ?? 'request_cap',
    };
  }
  const failed = outcome.requests.filter((request) => request.error !== undefined);
  const narrowed = outcome.requests.some((request) => request.narrowed);
  // A narrowed repeat answered for part of the range only: as partial as a failed window.
  const complete = failed.length === 0 && !narrowed;
  return {
    ...base,
    outcome: complete ? 'ok' : failed.length === outcome.requests.length ? 'failed' : 'partial',
    requests: outcome.requests.reduce((sum, request) => sum + request.requests, 0),
    narrowed,
    error: failed[0]?.error ?? null,
    skipReason: null,
  };
}
```

Создайте `apps/api/src/search/search.module.ts`:

```ts
import { Module } from '@nestjs/common';
import { SuppliersModule } from '../suppliers/suppliers.module.js';
import { SearchCatalog } from './search-catalog.js';
import { SearchStore } from './search-store.js';
import { SEARCH_DEADLINE, SEARCH_DEADLINE_MS, SearchService } from './search.service.js';

/**
 * The search of tours: the web role's (the «Поиск туров» section, part 5); the AI of stage 4 uses
 * the same service from the worker.
 */
@Module({
  imports: [SuppliersModule],
  providers: [
    SearchCatalog,
    SearchStore,
    SearchService,
    { provide: SEARCH_DEADLINE, useValue: SEARCH_DEADLINE_MS },
  ],
  exports: [SearchService, SearchStore],
})
export class SearchModule {}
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
        SearchModule,
      ],
      controllers: [HealthController],
      providers: [ReadinessService, { provide: APP_FILTER, useClass: AllExceptionsFilter }],
    };
  }
}
```

Замените содержимое `apps/api/src/catalog/catalog.module.ts` целиком на:

```ts
import { Module } from '@nestjs/common';
import { SuppliersModule } from '../suppliers/suppliers.module.js';
import { CatalogJobs } from './catalog-jobs.js';
import { CatalogStore } from './catalog-store.js';
import { CatalogSync } from './catalog-sync.js';

/**
 * The suppliers' catalogs: the sync (worker) and the request for one (web: the admin panel's
 * button in part 5; worker: the daily job). The search reads the catalog itself
 * (search/search-catalog.ts).
 */
@Module({
  imports: [SuppliersModule],
  providers: [CatalogStore, CatalogSync, CatalogJobs],
  exports: [CatalogJobs],
})
export class CatalogModule {}
```

Worker поиска не получает: в этапе 4 AI подключит `SearchModule` к нему.

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  82 passed (82)` и `Tests  1231 passed (1231)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  82 passed (82)` и `Tests  1231 passed (1231)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src apps/api/test
git commit -m "feat(search): search both suppliers by the catalogs, with windows, narrowing and a cache" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 6: HTTP API поиска и перепроверка цены

`OfferRecheck` (перепроверка предложения у поставщика) и `SearchController`: `POST /api/search`, `GET /api/searches/:id/offers`, `POST /api/offers/:id/recheck`.

**Files:**
- Create: `apps/api/src/search/offer-recheck.service.ts`, `apps/api/src/search/search.controller.ts`
- Modify: `apps/api/src/search/search.module.ts` (весь файл: контроллер, `OfferRecheck`)
- Test: `apps/api/test/search-api.int-spec.ts`

**Interfaces:**
- Consumes (этап 1): `Roles`, `CurrentAuth`, `AuthContext`, `ZodValidationPipe`, `RequestValidationException`; (Tasks 1–5): `SearchQuerySchema`, `SearchOffersQuerySchema`, `SearchErrorCode`, `RecheckResponse`, `SearchService`, `SearchQueryError`, `SearchStore`, `kgsRateOf`, `toCents`.
- Produces: `OfferRecheck.recheck(offerId): Promise<RecheckResponse | undefined>`, `RecheckLogger`; `SearchController`; `SearchModule` экспортирует ещё `OfferRecheck`.

- [ ] **Step 1: Написать падающий тест**

Создайте `apps/api/test/search-api.int-spec.ts`:

```ts
import {
  ApiErrorSchema,
  RecheckResponseSchema,
  SearchErrorCode,
  SearchOffersResponseSchema,
  type SearchQueryInput,
  SearchResponseSchema,
  type SearchResults,
} from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { searches, suppliers } from '../src/db/schema.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { FakeSamoServer } from './support/fake-samo-server.js';
import {
  clearSearchCatalog,
  daysFromToday,
  pricesAnswer,
  type ScriptedPrice,
  seedSearchCatalog,
  type SearchSuppliers,
} from './support/search-catalog.js';

const KOMPAS_TOKEN = 'fake-samo-token-search-api-kompas';
const CRYSTAL_TOKEN = 'fake-samo-token-search-api-crystal';
const KOMPAS_HOTELS: ScriptedPrice[] = [
  { hotelKey: '1001', hotel: 'Kompas Five', price: 900, star: '*****' },
  { hotelKey: '1002', hotel: 'Kompas Four', price: 700, star: '****' },
];
const CRYSTAL_HOTELS: ScriptedPrice[] = [{ hotelKey: '2001', hotel: 'Crystal Four', price: 800 }];

type Method = 'GET' | 'POST';

describe('the search routes', () => {
  let kompasFake: FakeSamoServer;
  let crystalFake: FakeSamoServer;
  let app: NestFastifyApplication;
  let db: Db;
  let ids: SearchSuppliers;
  let manager: SignedInManager;
  /** The search every recheck test starts from: made once, in beforeAll. */
  let found: SearchResults;

  const QUERY: SearchQueryInput = {
    departure: 'Бишкек',
    country: 'Турция',
    checkIn: { from: daysFromToday(30), to: daysFromToday(36) },
    nights: { from: 7, to: 10 },
    adults: 2,
  };

  const call = (method: Method, url: string, cookie: string | undefined, payload?: object) =>
    app.inject({
      method,
      url: `/api${url}`,
      headers: cookie === undefined ? {} : { cookie },
      ...(payload === undefined ? {} : { payload }),
    });
  const errorOf = (res: { json: () => unknown }) => ApiErrorSchema.parse(res.json());
  const answer = (fake: FakeSamoServer, hotels: ScriptedPrice[]) =>
    fake.reply('SearchTour_PRICES', (params) => pricesAnswer(params, hotels));
  const recheck = async (offerId: string) => {
    const res = await call('POST', `/offers/${offerId}/recheck`, manager.cookie);
    expect(res.statusCode).toBe(200);
    return RecheckResponseSchema.parse(res.json());
  };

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
    manager = await signIn(app, { role: 'manager' });
    answer(kompasFake, KOMPAS_HOTELS);
    answer(crystalFake, CRYSTAL_HOTELS);
    const res = await call('POST', '/search', manager.cookie, QUERY);
    const body = SearchResponseSchema.parse(res.json());
    if (body.kind !== 'results') throw new Error('the first search found no results');
    found = body;
  });

  afterEach(async () => {
    kompasFake.reset();
    crystalFake.reset();
    answer(kompasFake, KOMPAS_HOTELS);
    answer(crystalFake, CRYSTAL_HOTELS);
    await db
      .update(suppliers)
      .set({ enabled: true })
      .where(inArray(suppliers.id, [ids.kompas, ids.crystalbay]));
  });

  afterAll(async () => {
    await clearSearchCatalog(db, ids);
    await app.close();
    await kompasFake.close();
    await crystalFake.close();
  });

  describe('access', () => {
    const routes = (): [Method, string, object?][] => [
      ['POST', '/search', QUERY],
      ['GET', `/searches/${found.searchId}/offers`],
      ['POST', `/offers/${found.offers[0]!.id}/recheck`],
    ];

    it('needs a session for each route', async () => {
      for (const [method, url, payload] of routes()) {
        const res = await call(method, url, undefined, payload);

        expect(res.statusCode, `${method} ${url}`).toBe(401);
      }
    });

    it('is open to a manager and to an administrator', async () => {
      const admin = await signIn(app, { role: 'admin' });
      for (const who of [manager, admin]) {
        for (const [method, url, payload] of routes()) {
          const res = await call(method, url, who.cookie, payload);

          expect(res.statusCode, `${who.manager.role} ${method} ${url}`).toBe(200);
        }
      }
    });

    it('is refused to a manager who has not replaced an issued password yet', async () => {
      const fresh = await signIn(app, { role: 'manager', mustChangePassword: true });

      const res = await call('POST', '/search', fresh.cookie, QUERY);

      expect(res.statusCode).toBe(403);
      expect(errorOf(res).code).toBe('PASSWORD_CHANGE_REQUIRED');
    });

    it('refuses a search sent from another site, asking nobody', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/search',
        headers: { cookie: manager.cookie, origin: 'https://evil.example' },
        payload: QUERY,
      });

      expect(res.statusCode).toBe(403);
      expect(errorOf(res).code).toBe('CROSS_SITE_REQUEST');
      expect(kompasFake.requests).toEqual([]);
    });
  });

  describe('POST /api/search', () => {
    it('answers with the first page of the offers and the state of each supplier, and records who searched', async () => {
      expect(found).toMatchObject({ kind: 'results', partial: false, cached: false, total: 3 });
      // No som rates in the settings of this run: by price, all in dollars.
      expect(found.offers.map((offer) => [offer.hotel, offer.price])).toEqual([
        ['Kompas Four', 700],
        ['Crystal Four', 800],
        ['Kompas Five', 900],
      ]);
      expect(found.suppliers.map((status) => [status.supplier, status.outcome])).toEqual([
        ['kompas', 'ok'],
        ['crystalbay', 'ok'],
      ]);
      const [stored] = await db.select().from(searches).where(eq(searches.id, found.searchId));
      expect(stored?.managerId).toBe(manager.manager.id);
    });

    it('answers a repeated request from the cache', async () => {
      const res = await call('POST', '/search', manager.cookie, { ...QUERY, country: 'турция' });

      expect(SearchResponseSchema.parse(res.json())).toMatchObject({
        searchId: found.searchId,
        cached: true,
      });
      expect(kompasFake.requests).toEqual([]);
    });

    it('answers a name no supplier knows with the names that would work', async () => {
      const res = await call('POST', '/search', manager.cookie, { ...QUERY, country: 'Турци' });

      expect(res.statusCode).toBe(200);
      expect(SearchResponseSchema.parse(res.json())).toEqual({
        kind: 'unknown',
        field: 'country',
        values: ['Турци'],
        options: ['Египет', 'ОАЭ', 'Турция'],
      });
    });

    it.each([
      ['no adults', { adults: 0 }, ['adults']],
      [
        'dates in the wrong order',
        { checkIn: { from: daysFromToday(9), to: daysFromToday(3) } },
        ['checkIn', 'to'],
      ],
      [
        'a date that has passed',
        { checkIn: { from: daysFromToday(-2), to: daysFromToday(3) } },
        ['checkIn', 'from'],
      ],
      [
        'too many resorts',
        { resorts: Array.from({ length: 1_000 }, () => 'Анталья') },
        ['resorts'],
      ],
    ])('refuses %s with the issues of the request', async (_case, change, path) => {
      const res = await call('POST', '/search', manager.cookie, { ...QUERY, ...change });

      expect(res.statusCode).toBe(400);
      const error = errorOf(res);
      expect(error.code).toBe('VALIDATION_FAILED');
      expect(error.issues?.map((issue) => issue.path)).toContainEqual(path);
      expect(kompasFake.requests).toEqual([]);
    });
  });

  describe('GET /api/searches/:id/offers', () => {
    it('gives a page of the offers of a search', async () => {
      const res = await call('GET', `/searches/${found.searchId}/offers?page=1`, manager.cookie);

      expect(res.statusCode).toBe(200);
      expect(SearchOffersResponseSchema.parse(res.json())).toEqual({
        searchId: found.searchId,
        page: 1,
        pageSize: 50,
        total: 3,
        offers: found.offers,
      });
    });

    it('answers 404 for a search that does not exist', async () => {
      const res = await call(
        'GET',
        '/searches/0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b/offers',
        manager.cookie,
      );

      expect(res.statusCode).toBe(404);
      expect(errorOf(res).code).toBe(SearchErrorCode.searchNotFound);
    });

    it.each([
      ['an id that is not a UUID', '/searches/42/offers'],
      ['page 0', `/searches/{id}/offers?page=0`],
    ])('answers 400 for %s', async (_case, url) => {
      const res = await call('GET', url.replace('{id}', found.searchId), manager.cookie);

      expect(res.statusCode).toBe(400);
      expect(errorOf(res).code).toBe('VALIDATION_FAILED');
    });
  });

  describe('POST /api/offers/:id/recheck', () => {
    const offerOf = (supplier: string) =>
      found.offers.find((offer) => offer.supplier === supplier)!;

    it('finds the offer at the same price, asking the supplier again', async () => {
      const offer = offerOf('kompas');

      const result = await recheck(offer.id);

      expect(result).toMatchObject({
        offerId: offer.id,
        status: 'same',
        price: offer.price,
        currency: 'USD',
        newPrice: offer.price,
        newCurrency: 'USD',
        error: null,
      });
      expect(kompasFake.requests.map((request) => request.params)).toEqual([
        expect.objectContaining({
          action: 'SearchTour_PRICES',
          HOTELS: '1002',
          CHECKIN_BEG: offer.checkIn.replaceAll('-', ''),
          CHECKIN_END: offer.checkIn.replaceAll('-', ''),
          NIGHTS_FROM: '7',
          NIGHTS_TILL: '7',
        }),
      ]);
    });

    it('reports a new price, and stores nothing', async () => {
      const offer = offerOf('kompas');
      answer(kompasFake, [{ hotelKey: '1002', hotel: 'Kompas Four', price: 745.5, star: '****' }]);

      const result = await recheck(offer.id);

      expect(result).toMatchObject({ status: 'changed', price: 700, newPrice: 745.5 });
      // No som rates in the settings of this run.
      expect(result).toMatchObject({ newPriceKgs: null, kgsRate: null });
      const page = await call('GET', `/searches/${found.searchId}/offers`, manager.cookie);
      expect(SearchOffersResponseSchema.parse(page.json()).offers).toEqual(found.offers);
    });

    it('reports an offer that is gone', async () => {
      kompasFake.reply('SearchTour_PRICES', { samoError: 2, message: 'цен не найдено' });

      expect(await recheck(offerOf('kompas').id)).toMatchObject({
        status: 'unavailable',
        newPrice: null,
        error: null,
      });
    });

    it('cannot confirm the price when the supplier fails', async () => {
      crystalFake.reply('SearchTour_PRICES', { status: 503, raw: 'Service Unavailable' });

      expect(await recheck(offerOf('crystalbay').id)).toMatchObject({
        status: 'unconfirmed',
        error: 'unavailable',
        newPrice: null,
      });
    });

    it('cannot confirm the price of a supplier switched off, and does not ask it', async () => {
      await db.update(suppliers).set({ enabled: false }).where(eq(suppliers.id, ids.kompas));

      expect(await recheck(offerOf('kompas').id)).toMatchObject({
        status: 'unconfirmed',
        error: null,
      });
      expect(kompasFake.requests).toEqual([]);
    });

    it('answers 404 for an offer that does not exist', async () => {
      const res = await call(
        'POST',
        '/offers/0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b/recheck',
        manager.cookie,
      );

      expect(res.statusCode).toBe(404);
      expect(errorOf(res).code).toBe(SearchErrorCode.offerNotFound);
    });
  });
});
```

Тестов 21 (15 `it`, `it.each` по 4 неверным запросам и 2 неверным адресам).

- [ ] **Step 2: Убедиться, что тест падает**

Run: `pnpm test`

Expected: FAIL. В `search-api.int-spec.ts` падает `beforeAll`: маршрута `POST /api/search` ещё нет, ответ 404 не проходит `SearchResponseSchema` (`ZodError`); все 21 тест Vitest показывает пропущенными (`21 skipped`). Строки `Test Files  1 failed | 82 passed (83)` и `Tests  1231 passed | 21 skipped (1252)`.

- [ ] **Step 3: Написать реализацию**

Создайте `apps/api/src/search/offer-recheck.service.ts`:

```ts
import type { RecheckResponse, RecheckStatus, SupplierErrorKind } from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import { SettingsService } from '../settings/settings.service.js';
import { SupplierError } from '../suppliers/supplier-error.js';
import { SuppliersService } from '../suppliers/suppliers.service.js';
import type { SupplierOffer } from '../suppliers/travel-supplier.js';
import { kgsRateOf, toCents } from './search-results.js';
import { SearchStore, type StoredOffer } from './search-store.js';

/** Where OfferRecheck writes its lines. PinoLogger fits it. */
export interface RecheckLogger {
  info(fields: Record<string, unknown>, message: string): void;
}

/**
 * The recheck of an offer's price (spec, sections 5 and 11): its supplier is asked for it again,
 * never the cache. Nothing is written: the offer stays the snapshot of what was shown, and what the
 * recheck found goes back to the caller (a lead keeps it from stage 4). A supplier that is
 * switched off, not configured or failing gives `unconfirmed`: nothing is known.
 */
@Injectable()
export class OfferRecheck {
  constructor(
    private readonly store: SearchStore,
    private readonly suppliers: SuppliersService,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
    @InjectPinoLogger(OfferRecheck.name) private readonly logger: RecheckLogger,
  ) {}

  /** What the supplier says of the offer now; undefined when there is no such offer. */
  async recheck(offerId: string): Promise<RecheckResponse | undefined> {
    const offer = await this.store.findOffer(offerId);
    if (!offer) return undefined;
    const supplier = await this.suppliers.findById(offer.supplierId);
    const adapter = supplier?.enabled === true ? this.suppliers.adapterFor(supplier) : undefined;
    if (!adapter?.capabilities.has('recheck')) {
      return this.#answer(offer, 'unconfirmed', undefined, null);
    }
    try {
      const result = await adapter.recheckOffer({
        externalId: offer.externalOfferId,
        price: offer.price,
        currency: offer.currency,
        request: offer.request,
      });
      return await this.#answer(
        offer,
        result.status,
        result.status === 'unavailable' ? undefined : result.offer,
        null,
      );
    } catch (error) {
      // Only a supplier's failure is "not confirmed"; anything else is ours and fails the request.
      if (!(error instanceof SupplierError)) throw error;
      return this.#answer(offer, 'unconfirmed', undefined, error.code);
    }
  }

  async #answer(
    offer: StoredOffer,
    status: RecheckStatus,
    now: SupplierOffer | undefined,
    error: SupplierErrorKind | null,
  ): Promise<RecheckResponse> {
    const newPrice = now === undefined ? null : toCents(now.price);
    const rate =
      now === undefined
        ? undefined
        : kgsRateOf(now.currency, await this.settings.get('business.kgsRates'));
    this.logger.info(
      { offerId: offer.id, supplier: offer.supplierCode, status, error },
      'offer rechecked',
    );
    return {
      offerId: offer.id,
      status,
      price: offer.price,
      currency: offer.currency,
      newPrice,
      newCurrency: now?.currency ?? null,
      newPriceKgs: newPrice === null || rate === undefined ? null : toCents(newPrice * rate),
      kgsRate: newPrice === null ? null : (rate ?? null),
      error,
      checkedAt: new Date().toISOString(),
    };
  }
}
```

Создайте `apps/api/src/search/search.controller.ts`:

```ts
import {
  type RecheckResponse,
  SearchErrorCode,
  type SearchOffersQuery,
  SearchOffersQuerySchema,
  type SearchOffersResponse,
  type SearchQuery,
  SearchQuerySchema,
  type SearchResponse,
} from '@amin/contracts';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import * as z from 'zod';
import type { AuthContext } from '../auth/auth-context.js';
import { CurrentAuth, Roles } from '../auth/auth.decorators.js';
import { RequestValidationException } from '../http/request-validation.exception.js';
import { ZodValidationPipe } from '../http/zod-validation.pipe.js';
import { OfferRecheck } from './offer-recheck.service.js';
import { SearchQueryError, SearchService } from './search.service.js';

/** An id that is not a UUID is a malformed request (400), not a missing search or offer. */
const IdSchema = z.uuid().transform((id) => id.toLowerCase());

const notFound = (message: string, errorCode: string) =>
  new HttpException(message, HttpStatus.NOT_FOUND, { errorCode });

/**
 * The search of tours for the admin panel: every signed-in manager, administrators too (spec,
 * section 9, `POST /search`); the «Поиск туров» section comes in part 5.
 */
@Controller()
@Roles('manager', 'admin')
export class SearchController {
  constructor(
    private readonly searches: SearchService,
    private readonly rechecks: OfferRecheck,
  ) {}

  /**
   * Searches, or answers with the names that would work in place of an unknown one. Takes up to
   * about 30 seconds: the suppliers are asked while the request waits.
   */
  @Post('search')
  @HttpCode(HttpStatus.OK)
  async search(
    @Body(new ZodValidationPipe(SearchQuerySchema)) query: SearchQuery,
    @CurrentAuth() auth: AuthContext,
  ): Promise<SearchResponse> {
    try {
      return await this.searches.search(query, { managerId: auth.manager.id });
    } catch (error) {
      if (error instanceof SearchQueryError) throw new RequestValidationException(error.issues);
      throw error;
    }
  }

  /** A further page of a search's offers. */
  @Get('searches/:id/offers')
  async offers(
    @Param('id', new ZodValidationPipe(IdSchema)) id: string,
    @Query(new ZodValidationPipe(SearchOffersQuerySchema)) query: SearchOffersQuery,
  ): Promise<SearchOffersResponse> {
    const page = await this.searches.offersPage(id, query.page);
    if (!page) throw notFound('Search not found', SearchErrorCode.searchNotFound);
    return page;
  }

  /** Asks the supplier for the offer's price again. */
  @Post('offers/:id/recheck')
  @HttpCode(HttpStatus.OK)
  async recheck(
    @Param('id', new ZodValidationPipe(IdSchema)) id: string,
  ): Promise<RecheckResponse> {
    const result = await this.rechecks.recheck(id);
    if (!result) throw notFound('Offer not found', SearchErrorCode.offerNotFound);
    return result;
  }
}
```

Замените содержимое `apps/api/src/search/search.module.ts` целиком на:

```ts
import { Module } from '@nestjs/common';
import { SuppliersModule } from '../suppliers/suppliers.module.js';
import { OfferRecheck } from './offer-recheck.service.js';
import { SearchCatalog } from './search-catalog.js';
import { SearchStore } from './search-store.js';
import { SearchController } from './search.controller.js';
import { SEARCH_DEADLINE, SEARCH_DEADLINE_MS, SearchService } from './search.service.js';

/**
 * The search of tours and the recheck of a price, with their routes: the web role's (the «Поиск
 * туров» section, part 5); the AI of stage 4 uses the same services from the worker.
 */
@Module({
  imports: [SuppliersModule],
  controllers: [SearchController],
  providers: [
    SearchCatalog,
    SearchStore,
    SearchService,
    OfferRecheck,
    { provide: SEARCH_DEADLINE, useValue: SEARCH_DEADLINE_MS },
  ],
  exports: [SearchService, SearchStore, OfferRecheck],
})
export class SearchModule {}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  83 passed (83)` и `Tests  1252 passed (1252)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  83 passed (83)` и `Tests  1252 passed (1252)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src apps/api/test
git commit -m "feat(search): the search routes and the recheck of a price" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 7: Очистка старых поисков

Поиски старше 30 дней удаляются вместе с предложениями пачками в задаче `cleanup.run`.

**Files:**
- Create: `apps/api/src/search/search-retention.ts`
- Modify: `apps/api/src/worker/cleanup.service.ts` (весь файл: вызов очистки поисков, поля `searches`, `offers` результата)
- Test: `apps/api/test/search-retention.int-spec.ts`

**Interfaces:**
- Consumes (этап 1): `CleanupService`, `Db`; (Task 2): `searches`, `offers`.
- Produces: `SEARCH_RETENTION_DAYS` (30), `SEARCH_RETENTION_BATCH` (20), `SEARCH_RETENTION_MAX_BATCHES` (50), `SearchRetentionLimits`, `SearchRetentionResult`, `removeOldSearches(db, now, limits?)`; `CleanupResult` получает `searches` и `offers`.

- [ ] **Step 1: Написать падающий тест**

Создайте `apps/api/test/search-retention.int-spec.ts`:

```ts
import { randomBytes } from 'node:crypto';
import type { SearchQuery } from '@amin/contracts';
import { eq, inArray, like } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { offers, searches, suppliers } from '../src/db/schema.js';
import {
  removeOldSearches,
  SEARCH_RETENTION_BATCH,
  SEARCH_RETENTION_DAYS,
  SEARCH_RETENTION_MAX_BATCHES,
} from '../src/search/search-retention.js';
import { CleanupService } from '../src/worker/cleanup.service.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const runId = randomBytes(3).toString('hex');
/** The searches of this file: removed after each test, whatever the test left. */
const HASH_PREFIX = `test-search-retention-${runId}-`;

const QUERY: SearchQuery = {
  departure: 'Бишкек',
  country: 'Турция',
  resorts: [],
  checkIn: { from: '2026-11-01', to: '2026-11-07' },
  nights: { from: 7, to: 10 },
  adults: 2,
  childrenAges: [],
  meals: [],
  stars: [],
};

describe('the retention of searches', () => {
  let pool: pg.Pool;
  let db: Db;
  let kompasId: string;
  let counter = 0;

  /** A search made `daysAgo` days before `now`, with `offerCount` offers. */
  const seed = async (now: Date, daysAgo: number, offerCount = 2): Promise<string> => {
    const createdAt = new Date(now.getTime() - daysAgo * DAY_MS);
    const [search] = await db
      .insert(searches)
      .values({
        query: QUERY,
        queryHash: `${HASH_PREFIX}${(counter += 1)}`,
        partial: false,
        resultCount: offerCount,
        supplierResults: [],
        durationMs: 10,
        createdAt,
      })
      .returning({ id: searches.id });
    if (offerCount > 0) {
      await db.insert(offers).values(
        Array.from({ length: offerCount }, (_, index) => ({
          searchId: search!.id,
          rank: index + 1,
          supplierId: kompasId,
          externalOfferId: `0x${index}`,
          request: {},
          hotelExternalId: '1',
          hotelName: 'Hotel',
          resortExternalId: '2',
          resortName: 'Resort',
          room: 'STD',
          meal: 'AI',
          checkIn: '2026-11-03',
          nights: 7,
          adults: 2,
          price: 100,
          currency: 'USD',
          hotelAvailability: 'yes' as const,
          flightThere: 'yes' as const,
          flightBack: 'yes' as const,
          raw: {},
          createdAt,
        })),
      );
    }
    return search!.id;
  };
  const left = async (ids: string[]) =>
    (await db.select({ id: searches.id }).from(searches).where(inArray(searches.id, ids))).map(
      (row) => row.id,
    );
  const offersOf = async (ids: string[]) =>
    (await db.select({ id: offers.id }).from(offers).where(inArray(offers.searchId, ids))).length;

  beforeAll(async () => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    const [kompas] = await db.select().from(suppliers).where(eq(suppliers.code, 'kompas'));
    kompasId = kompas!.id;
  });

  afterEach(async () => {
    await db.delete(searches).where(like(searches.queryHash, `${HASH_PREFIX}%`));
  });

  afterAll(async () => {
    await pool.end();
  });

  it('removes the searches older than 30 days with their offers, and keeps the rest', async () => {
    const now = new Date();
    const old = await seed(now, SEARCH_RETENTION_DAYS + 1, 3);
    const empty = await seed(now, SEARCH_RETENTION_DAYS + 2, 0);
    const kept = await seed(now, SEARCH_RETENTION_DAYS - 1);
    const fresh = await seed(now, 0);

    const result = await removeOldSearches(db, now);

    expect(result).toEqual({ searches: 2, offers: 3 });
    expect((await left([old, empty, kept, fresh])).sort()).toEqual([kept, fresh].sort());
    expect(await offersOf([old])).toBe(0);
    expect(await offersOf([kept, fresh])).toBe(4);
  });

  it('removes them in batches, oldest first, and no more batches than a run allows', async () => {
    const now = new Date();
    const ids: string[] = [];
    for (let day = 0; day < 5; day += 1)
      ids.push(await seed(now, SEARCH_RETENTION_DAYS + 10 - day));

    const first = await removeOldSearches(db, now, { batch: 2, maxBatches: 2 });

    expect(first).toEqual({ searches: 4, offers: 8 });
    // The newest of the five is the one left for the next run.
    expect(await left(ids)).toEqual([ids[4]]);
    expect(await removeOldSearches(db, now, { batch: 2, maxBatches: 2 })).toEqual({
      searches: 1,
      offers: 2,
    });
    expect(await left(ids)).toEqual([]);
  });

  it('keeps each run small: twenty searches a batch, fifty batches a run', () => {
    expect(SEARCH_RETENTION_BATCH).toBe(20);
    expect(SEARCH_RETENTION_MAX_BATCHES).toBe(50);
  });

  it('is part of the cleanup job', async () => {
    const now = new Date();
    const old = await seed(now, SEARCH_RETENTION_DAYS + 1);
    const lines: { fields: unknown; message: string }[] = [];
    const logger = {
      info: (fields: unknown, message: string) => lines.push({ fields, message }),
    } as unknown as PinoLogger;

    const result = await new CleanupService(db, logger).run(now);

    expect(await left([old])).toEqual([]);
    expect(result.searches).toBeGreaterThanOrEqual(1);
    expect(result.offers).toBeGreaterThanOrEqual(2);
    expect(lines).toEqual([{ fields: result, message: 'cleanup done' }]);
  });
});
```

Тестов 4.

- [ ] **Step 2: Убедиться, что тест падает**

Run: `pnpm test`

Expected: FAIL. Не загружается только `search-retention.int-spec.ts`: `Error: Cannot find module '../src/search/search-retention.js' imported from …/apps/api/test/search-retention.int-spec.ts`. Строки `Test Files  1 failed | 83 passed (84)` и `Tests  1252 passed (1252)`.

- [ ] **Step 3: Написать реализацию**

Создайте `apps/api/src/search/search-retention.ts`:

```ts
import { asc, inArray, lt } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { offers, searches } from '../db/schema.js';

/** Searches and their offers are kept this long (stage 2 plan, section 3). */
export const SEARCH_RETENTION_DAYS = 30;

/**
 * How much one cleanup removes: SEARCH_RETENTION_BATCH searches with their offers per pair of
 * statements (a search has at most a few thousand offers, so a statement stays well within the
 * statement timeout), at most SEARCH_RETENTION_MAX_BATCHES pairs per run. The cleanup runs every
 * 15 minutes, so a backlog — the first run after a long stop — goes away over a few runs instead
 * of one long one.
 */
export const SEARCH_RETENTION_BATCH = 20;
export const SEARCH_RETENTION_MAX_BATCHES = 50;

export interface SearchRetentionLimits {
  batch: number;
  maxBatches: number;
}

export interface SearchRetentionResult {
  searches: number;
  offers: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Removes the searches older than SEARCH_RETENTION_DAYS with their offers, oldest first, in bounded
 * batches. The offers go first, by their search (the index `offers_search_id_rank_key`), then the
 * searches: a run cut short leaves no offer without its search.
 *
 * Stage 4 (leads): an offer a lead refers to must stay, and its search with it. Then the batch is
 * picked among the searches none of whose offers a lead refers to (`AND NOT EXISTS (SELECT 1 FROM
 * leads JOIN offers ON offers.id = leads.offer_id WHERE offers.search_id = searches.id)`), and the
 * foreign key `leads.offer_id` is `ON DELETE RESTRICT`, so a mistake here fails instead of removing
 * what a lead shows.
 */
export async function removeOldSearches(
  db: Db,
  now: Date,
  limits: SearchRetentionLimits = {
    batch: SEARCH_RETENTION_BATCH,
    maxBatches: SEARCH_RETENTION_MAX_BATCHES,
  },
): Promise<SearchRetentionResult> {
  const before = new Date(now.getTime() - SEARCH_RETENTION_DAYS * DAY_MS);
  const result: SearchRetentionResult = { searches: 0, offers: 0 };
  for (let batch = 0; batch < limits.maxBatches; batch += 1) {
    const old = await db
      .select({ id: searches.id })
      .from(searches)
      .where(lt(searches.createdAt, before))
      .orderBy(asc(searches.createdAt))
      .limit(limits.batch);
    if (old.length === 0) break;
    const ids = old.map((row) => row.id);
    // Counted from the command tags: RETURNING would ship every deleted id back just to count them.
    const removedOffers = await db.delete(offers).where(inArray(offers.searchId, ids));
    const removedSearches = await db.delete(searches).where(inArray(searches.id, ids));
    result.offers += removedOffers.rowCount ?? 0;
    result.searches += removedSearches.rowCount ?? 0;
    if (old.length < limits.batch) break;
  }
  return result;
}
```

Замените содержимое `apps/api/src/worker/cleanup.service.ts` целиком на:

```ts
import { Injectable } from '@nestjs/common';
import { eq, lt, or, sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { LOGIN_WINDOW_MS } from '../auth/login-attempts.service.js';
import { SESSION_ABSOLUTE_MS } from '../auth/sessions.service.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { loginAttempts, managers, managerSessions } from '../db/schema.js';
import { removeOldSearches } from '../search/search-retention.js';

export interface CleanupResult {
  loginAttempts: number;
  sessions: number;
  /** Searches older than 30 days removed, and their offers. */
  searches: number;
  offers: number;
}

/**
 * Removes what the sign-in part leaves behind: login attempts older than the window they are
 * counted over, and sessions that are expired, older than the absolute limit, or belong to a
 * deactivated manager. Two statements; at the sizes the sign-in limits allow, scanning both tables
 * every 15 minutes is cheap, so no index is added for these predicates. Then the searches older
 * than 30 days with their offers, in bounded batches (`removeOldSearches`).
 */
@Injectable()
export class CleanupService {
  constructor(
    @InjectDb() private readonly db: Db,
    @InjectPinoLogger(CleanupService.name) private readonly logger: PinoLogger,
  ) {}

  async run(now = new Date()): Promise<CleanupResult> {
    const attemptsBefore = new Date(now.getTime() - LOGIN_WINDOW_MS);
    const createdBefore = new Date(now.getTime() - SESSION_ABSOLUTE_MS);
    const deletedAttempts = await this.db
      .delete(loginAttempts)
      .where(lt(loginAttempts.createdAt, attemptsBefore));
    const inactiveManagers = this.db
      .select({ id: managers.id })
      .from(managers)
      .where(eq(managers.active, false));
    const deletedSessions = await this.db
      .delete(managerSessions)
      .where(
        or(
          lt(managerSessions.expiresAt, now),
          lt(managerSessions.createdAt, createdBefore),
          sql`${managerSessions.managerId} IN ${inactiveManagers}`,
        ),
      );
    const removedSearches = await removeOldSearches(this.db, now);
    // Counted from the command tag: RETURNING would ship every deleted id back just to count them.
    const result: CleanupResult = {
      loginAttempts: deletedAttempts.rowCount ?? 0,
      sessions: deletedSessions.rowCount ?? 0,
      ...removedSearches,
    };
    this.logger.info(result, 'cleanup done');
    return result;
  }
}
```

- [ ] **Step 4: Убедиться, что тесты проходят**

Run: `pnpm test`

Expected: PASS. `Test Files  84 passed (84)` и `Tests  1256 passed (1256)`.

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  84 passed (84)` и `Tests  1256 passed (1256)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src apps/api/test
git commit -m "feat(search): remove searches older than 30 days in the cleanup job" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.

### Task 8: Описание

Раздел README о поиске; очистка, адаптер и настройки поиска — в своих разделах.

**Files:**
- Modify: `README.md` (весь файл: раздел «Поиск», строки в «Очереди задач», «Поставщиках», «Настройках»)

**Interfaces:**
- Consumes: всё, что описывается (задачи 1–7).
- Produces: ничего нового в коде.

- [ ] **Step 1: Описание**

Текст ниже — README основы с изменениями этой задачи (основа проверена в шаге 1 задачи 1).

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
- Задача `cleanup.run` раз в 15 минут удаляет попытки входа старше 15 минут, сессии — истёкшие, старше 90 дней или деактивированных менеджеров — и поиски старше 30 дней вместе с их предложениями (раздел «Поиск»).
- Задача `catalog.sync` обновляет каталог одного поставщика (раздел «Каталог поставщиков»); `catalog.sync-all` раз в сутки (22:00 UTC — 04:00 в Бишкеке) ставит её каждому включённому и настроенному поставщику.
- Признак жизни worker: при заданном `WORKER_HEARTBEAT_FILE` старт и каждый такт перезаписывают файл текущим временем; проверка состояния контейнера (часть 7) смотрит на время изменения файла (не на содержимое). Файл подтверждает, что процесс жив, но не что база отвечает. Если worker не может стартовать (база недоступна, схема pg-boss другой версии), он пишет строку `worker failed to start` и завершается с кодом 1.

## Поставщики

- Записи поставщиков — в таблице `suppliers`; их создают миграции (`0005_suppliers_seed.sql`: `kompas` — Kompas, `crystalbay` — Crystal Bay), админка поставщиков не создаёт. Адреса и токена в базе нет: поставщик с номером `N` (колонка `env_index`) берёт их из переменных `SUPPLIER_<N>_BASE_URL` и `SUPPLIER_<N>_API_TOKEN`. Заданы обе — поставщик настроен; обе не заданы или пусты — не настроен, запросов к нему нет. Адрес — `https://` (`http://` только для `localhost`, `127.0.0.1`, `[::1]` — например `http://[::1]:8080`: токен идёт в строке запроса). Одна переменная без другой, адрес не https или с логином, строкой запроса, якорем, адрес, оканчивающийся на `/export/default.php` (его добавляет клиент: нужен адрес установки), токен с пробелом — процесс не стартует и называет переменную, не печатая значения; если в старом `.env` остался адрес с пустым токеном, закомментируйте адрес. Токен, в котором есть что-то кроме букв, цифр, `-`, `_` и `.`, пишите в одинарных кавычках (`SUPPLIER_1_API_TOKEN='a$b&c'`): `deploy.sh` исполняет `/opt/amin/.env` как bash, а Compose подставляет `$` в значениях. Токен с одинарной кавычкой `'` так не записать (Compose и bash читают её по-разному) — такой токен не поддерживается, попросите у поставщика другой. При `pnpm dev` с заданными переменными процессы держат настоящие токены в памяти. `SUPPLIER_<N>_XMLGATE_TOKEN` не читается: XML Gate не используется. На сервере переменные `SUPPLIER_1_*` и `SUPPLIER_2_*` из `/opt/amin/.env` получают web и worker (и их пробный запуск при выкладке), шаг миграций — нет.
- `SuppliersService` (в web и в worker): поставщики с состоянием (`configured` — переменные заданы, `enabled` — включён администратором), поиск по id и коду, адаптер настроенного поставщика (`adapterFor`; один на поставщика и процесс). Адаптер SAMO (`apps/api/src/suppliers/samo/`) умеет справочники: `listDepartures()` (`SearchTour_TOWNFROMS`), `listCountries(город)` (`SearchTour_STATES`), `listResorts`, `listMeals`, `listHotels` (город, страна; `SearchTour_TOWNS`, `SearchTour_MEALS`, `SearchTour_HOTELS` — SAMO отдаёт их только для пары город вылета и страна); название — русское `nameAlt`, если оно есть, иначе `name`; «ничего не найдено» (`no_results`) — пустой список; курорты, питание и отели приходят с числом пропущенных строк. Поиск цен (`searchOffers`) и перепроверку предложения (`recheckOffer`) адаптер делает методом `SearchTour_PRICES` (раздел «Поиск»), описание отеля добавит часть, где впервые показывается карточка отеля.
- Запрос к поставщику — GET `{адрес}/export/default.php?samo_action=api&version=1.0&oauth_token=…&type=json&action=…`: таймаут (ожидание своей очереди входит в него), предел размера ответа и предел одновременных запросов к поставщику в процессе (остальные ждут по порядку) берутся из раздела «Настройки», группа «Поиск» (по умолчанию 15 с, 32 МиБ и два запроса); перенаправления не выполняются. Пределы транспорт спрашивает в начале каждого запроса (`SamoTransportOptions.limits`; `SuppliersService` отдаёт их из настроек), поэтому изменённая настройка действует на запросы, начатые не раньше чем через минуту после неё (раздел «Настройки»); чтение пределов в таймаут запроса не входит — оно ограничено таймаутами базы (до 25 с, и только до первого удачного чтения настроек или после минуты простоя процесса), а отмена вызывающим прерывает и его; меньший предел одновременных запросов не прерывает идущие, а ждущие запросы сохраняют очередь (`ConcurrencyLimit.setMax`). Ответ проверяется схемой: обязательны только используемые поля. Любой сбой, кроме отмены вызывающим (тогда вызов отклоняется причиной его сигнала), — `SupplierError` с кодом из общего набора спецификации (`auth`, `timeout`, `bad_request`, `narrow_range`, `no_results`, `unavailable`, `unknown`), номером ошибки SAMO и HTTP-статусом, если они есть, и коротким пояснением без токена; адреса запроса, тела ответа и исходной ошибки в нём нет. В журнале — одна строка на запрос (`supplier request` уровнем debug, `supplier request failed` уровнем warn, `supplier request cancelled` уровнем debug, когда вызывающий отменил запрос): поставщик, метод, имена параметров (без значений), время и исход.
- Тесты запросов ходят к тестовому серверу SAMO (`apps/api/test/support/fake-samo-server.ts`): он отвечает образцами из `apps/api/test/fixtures/samo/` (производными от примеров документации; часть 7 заменит их обезличенными живыми ответами) или ответом, который задал тест. Живые API поставщиков тесты не вызывают.

## Каталог поставщиков

- У каждого поставщика свой каталог: `supplier_departures` (города вылета), `supplier_countries`, `supplier_routes` (какие страны продаются из какого города), `supplier_resorts`, `supplier_meals` (группы питания — их id принимает фильтр поиска), `supplier_hotels` (курорт, категория как у поставщика и её id, группы категорий для фильтра звёзд, координаты). Ключ строки — поставщик и id у поставщика (`external_id`). `name` — русское название, если поставщик его даёт, `latin_name` — латинское. Строки не удаляются: то, чего поставщик больше не отдаёт, получает `active = false` после первой полной синхронизации без него и включается обратно, если появится снова.
- Синхронизация (`CatalogSync`, worker): города вылета → страны каждого города → по каждой стране курорты, питание и отели всех городов, откуда она продаётся. Одновременно — не больше запросов к поставщику, чем разрешает настройка «Одновременных запросов к поставщику» (по умолчанию два; читается в начале синхронизации); в памяти — ответы одной страны (одинаковые курорты и отели разных городов пишутся один раз); запись — пачками по 1000 строк, меняются только строки, данные которых изменились (повтор неизменного каталога ничего не пишет). Неактивными строки становятся только в конце полностью успешной синхронизации; сбой посередине оставляет прежний каталог рабочим. Слишком резкое сокращение откладывается на одну синхронизацию: если страна, которую поставщик ещё продаёт, теряет больше чем max(20, 30 % активных) своих курортов или отелей, они остаются активными; если город вылета, который поставщик ещё отдаёт, теряет больше половины своих маршрутов (например, пустой ответ `SearchTour_STATES` для одного города), маршруты остаются активными, а с ними и страны, которые продаются только из этого города, с их курортами и отелями (активный маршрут никогда не ведёт в неактивную страну); если городов вылета или стран стало меньше половины прежнего или группы питания пропали совсем, активным остаётся весь каталог (частичная потеря питания принимается сразу: групп мало). Следующая синхронизация, увидевшая то же самое, принимает это как настоящее. Синхронизация, удержавшая весь каталог, всё равно записывает, какие города и страны сами потеряли слишком много: следующая принимает только их, а резкое сокращение другого города или страны, впервые замеченное ею, удерживает один раз. Ответ без единого города вылета считается сбоем (повторяется): каталог не стирается. Города вылета и страны читаются строго (плохая строка — сбой); курорты, питание и отели — построчно: строка без нужного поля пропускается и считается (в журнале — `catalog rows skipped` с путями полей, без значений), больше 1 % строк ответа (не меньше одной, не больше 50) — сбой `unknown`. Неверный формат необязательного поля (категория, координаты, группы категорий) читается как отсутствие поля. Отель или курорт, который поставщик показывает под двумя странами, остаётся под первой.
- Состояние — в `suppliers`: `last_sync_at` (время последней успешной), `last_sync_attempt_at`, `last_sync_outcome` (`ok`, код ошибки поставщика, `internal` — сбой у нас, `interrupted` — задачу остановили), `last_sync_error` (короткий текст без токена и адреса; при `ok` — что удержано от отключения), `last_sync_counts` (сколько чего увидела последняя успешная, сколько строк пропущено и что удержано). Колонки синхронизации не двигают `updated_at` поставщика: он меняется только от его собственных полей.
- Очередь: одна задача на поставщика в очереди или в работе (`exclusive` с id поставщика как `singletonKey`); повторная просьба, пока она есть, получает `null` от `CatalogJobs.requestSync(id)` — этот метод вызовет кнопка раздела «Поставщики» (часть 5). Задача живёт до трёх часов (`expireInSeconds`) и подтверждает работу каждые 30 с (`heartbeatSeconds: 60`): задачу убитого worker супервизор проваливает через минуту-две без пульса, и она уходит в обычный повтор (через 5–10 минут) вместо того, чтобы держать поставщика часами; до повтора место поставщика в очереди занято. `timeout`, `unavailable`, проходящие сбои у нас (`internal`: база перезапускается, соединение потеряно или не дождалось ответа) и пустой список городов повторяются (три раза, через 5–10, 10–20, 20–40 минут); `auth`, `bad_request`, `unknown`, `narrow_range`, `no_results` и устойчивые сбои у нас (`internal`: ошибка PostgreSQL классов SQLSTATE 21, 22, 23, 42 — нарушение ограничения, неверные данные, схема — где угодно в цепочке `cause`, или `TypeError` в нашем коде) — нет: задача сразу уходит в `dead-letter` (строка `job failed` уровнем error с `terminal: true`), ошибка записана у поставщика, вернуть задачу после исправления — `redrive`. Поставщик с токеном, но без разрешённого IP, даёт раз в сутки одну задачу в `dead-letter` (`auth`, строка `job failed` уровня error); до разрешения IP его можно выключить (`enabled = false`). Запросы ждут ответа столько, сколько разрешает настройка «Время на запрос к поставщику» (по умолчанию 15 с); справочник отелей страны — не меньше 60 с (больше, если настройка больше). Выключенный администратором поставщик по расписанию не обновляется, по просьбе — да; ненастроенный пропускается.

## Поиск

- Запрос в общей модели (`packages/contracts/src/search.ts`, `SearchQuerySchema`): город вылета и страна по названию, необязательные курорты и группы питания по названию, даты вылета диапазоном (не больше 31 дня, первая — не раньше сегодняшнего дня в Бишкеке и не дальше 18 месяцев), ночи диапазоном (1–30), взрослые (1–9), возрасты детей (до трёх, 0–17), звёзды (1–5) и бюджет (в сомах или в валюте, у которой может быть курс). Названия сравниваются без учёта регистра, лишних пробелов и `ё`, по-русски и латиницей.
- `SearchService` (`apps/api/src/search/`): названия переводятся в id каждого поставщика по его каталогу (только активные строки); поставщики — включённые и настроенные, у которых есть маршрут «город вылета → страна» (`supplier_routes`). Название, которого не знает ни один такой поставщик (город, страна среди стран этого города, курорт, питание), — ответ `kind: 'unknown'` с подходящими вариантами, поставщики не спрашиваются. Если искать не у кого (ни одного включённого и настроенного поставщика) или в их каталогах ещё нет ни одного города вылета, ответ — `kind: 'unavailable'` (`no_suppliers`, `no_catalog`): это техническое состояние, а не «такого города нет». Поставщик без запрошенных курортов или питания не спрашивается (`not_searched`). Звёзды переводятся в группы категорий `STARS` по отелям каталога; предложения потом всё равно проверяются по звёздам.
- Даты делятся на окна (по неделе, пока позволяет настройка «Запросов к поставщикам на один поиск» и пока окон у поставщика не больше, чем его одновременных запросов — ожидание места входит в таймаут запроса; иначе окна длиннее); поставщик, которому не хватило запросов, не спрашивается, и результат неполный. Все окна всех поставщиков спрашиваются сразу — каждый запрос со своим таймаутом и в пределах одновременных запросов поставщика; поставщиков ждут не дольше 25 с (`SEARCH_DEADLINE_MS`), запрос, не успевший к этому сроку, считается `timeout`. Ответ «диапазон слишком широк» (`narrow_range`, SAMO 101, 102, 105) — один повтор с первой половиной дат и ночей, если в пределе запросов осталось место (`narrowed: true`); часть диапазона при этом не искалась, поэтому поставщик `partial` и результат неполный. Остальные ошибки — поставщик (или его окно) пропускается, результат помечается `partial`; «ничего не найдено» (`no_results`) — не ошибка. Читается только первая страница каждого запроса (признака следующей страницы в SAMO нет; до части 7).
- Предложения: цена поставщика в его валюте и справочно в сомах по курсу из настроек (курс сохраняется в предложении; у валюты без курса цены в сомах нет, предложение остаётся, в журнале — `no som rate for a currency of the offers …`); без мест в отеле или на рейсе туда или обратно и со stop-sale отбрасываются, как и предложения не тех звёзд и дороже бюджета; сортировка — по цене в сомах, предложения без неё — после, по валюте и цене. Поиск и все его предложения пишутся одной транзакцией, пачками по 1000 строк (`searches`: запрос, хеш запроса, `partial`, состояние поставщиков, время; `offers`: снимок предложения, параметры для перепроверки, место в выдаче); предложения не меняются. Полный (не `partial`) результат того же запроса используется повторно в течение настройки «Срок кеша поиска» (по умолчанию 5 минут; 0 — без кеша); в журнале — `search done`.
- Адаптер SAMO: валюта направления — из `SearchTour_CURRENCIES` (выбранная в форме оператора; адаптер помнит её сутки, одновременные окна делят один запрос; этот запрос — раз в сутки на направление — в предел запросов на поиск не входит), цены — `SearchTour_PRICES` с самой низкой ценой отеля (`PARTITION_PRICE=32`), по возрастанию цены (`SORT=ASC`), с явными флагами (`FREIGHT=1`, `FILTER=1`, остальные 0). Ответ разбирается по строкам: строка без нужного поля пропускается, слишком много таких строк — `unknown`. 2 000 цен (около 5 МБ) разбираются за несколько десятков миллисекунд (время печатает тест `a large answer`: `pnpm exec vitest run apps/api/src/suppliers/samo/samo-prices.spec.ts --silent=false`). Признак `bron` («можно бронировать») сохраняется в `raw.bookable`, но предложение не отбрасывает (до части 7). Перепроверка — тот же запрос на дату, ночи, отель и состав предложения с группировкой по вариантам отеля (`PARTITION_PRICE=63`); предложение ищется по id, иначе по ключам номера, питания, размещения, тура и программы.
- API — для менеджеров и администраторов, с проверкой `Origin` и сессии: `POST /api/search` (запрос → `kind: 'results'` с `searchId`, `partial`, `cached`, состоянием каждого поставщика, `total` и первыми 50 предложениями, или `kind: 'unknown'`; ошибки запроса — 400 `VALIDATION_FAILED`), `GET /api/searches/:id/offers?page=N` (следующие страницы по 50; нет поиска — 404 `SEARCH_NOT_FOUND`), `POST /api/offers/:id/recheck` (`same`, `changed` с новой ценой, `unavailable`, `unconfirmed` — поставщик выключен или не ответил; кеш не используется, ничего не записывается; нет предложения — 404 `OFFER_NOT_FOUND`). Раздел «Поиск туров» в админке — часть 5.
- Поиски и предложения хранятся 30 дней: задача `cleanup.run` удаляет более старые пачками по 20 поисков, не больше 50 пачек за запуск. С этапа 4 предложения, на которые ссылается заявка, не удаляются.

## Настройки

- Каждая настройка описана в коде, в `packages/contracts/src/settings.ts` (`SETTINGS`): ключ `<группа>.<имя>`, группа, схема zod с допустимым диапазоном, значение по умолчанию и вид поля для админки (`input`: целое число с единицей или курсы валют). Описание общее для backend и админки: значение проверяется одной и той же схемой в форме и на сервере. Подписи и пояснения — в `apps/admin/src/i18n/ru.ts` (`settings.items`, названия групп — `settings.groups`). Новая настройка — запись в `SETTINGS` (новая группа — ещё и в `SETTING_GROUPS`) и её строки в `ru.ts`; тест админки проверяет, что они есть у каждой.
- Группа «Поиск»: время на запрос к поставщику (3–120 с, по умолчанию 15), одновременных запросов к поставщику (1–10, 2), предел размера ответа (1–256 МиБ, 32), запросов к поставщикам на один поиск (1–30, 6), срок кеша поиска (0–60 мин, 5; 0 — без кеша), предложений для AI (1–20, 8). Первые три действуют в каждом запросе к поставщику (раздел «Поставщики»), запросы на поиск и срок кеша — в поиске (раздел «Поиск»), предложения для AI прочитает этап 4. Группа «Бизнес»: курс сома — сомов за единицу USD, EUR, RUB, KZT (у каждой валюты свой курс или никакого; от 0,0001 до 10 000, не больше четырёх знаков после запятой); по умолчанию курсов нет: справочную цену в сомах поиск покажет только для валюты с курсом. Остальные группы спецификации (AI, WhatsApp и другие) добавят их этапы.
- В базе — только изменённые значения: `settings` (`key`, `value` jsonb, `updated_by`, `updated_at`) и журнал `settings_history` (`old_value` и `new_value`, NULL — сохранённого значения не было или оно удалено, то есть действует значение по умолчанию; `manager_id`, `created_at`). Изменение — одна короткая транзакция: запись значения и строки журнала вместе, под той же блокировкой, что и действия раздела «Менеджеры»; под ней администратор проверяется заново, а изменения настроек записываются по одному, поэтому старое значение каждой строки журнала — ровно то, что сохранило изменение перед ней. Изменение, после которого действующее значение то же (то же значение ещё раз, значение по умолчанию, когда ничего не сохранено, сброс несохранённого), ничего не пишет.
- Чтение — `SettingsService.get(ключ)` (`apps/api/src/settings/`, в web и в worker, один на процесс): сохранённое значение или значение по умолчанию. Процесс читает таблицу целиком не чаще раза в 30 с (`SETTINGS_CACHE_MS`). Когда 30 с прошли, вызов сразу получает прочитанное раньше, а новое чтение идёт в фоне — пока прочитанному меньше 60 с; до первого удачного чтения и после более долгого простоя вызовы ждут чтения (все — одного и того же). Поэтому изменение из админки действует во всех процессах на вызовы, сделанные не раньше чем через минуту после него. Сохранённое значение, которое больше не проходит схему (код изменился), заменяется значением по умолчанию, и в журнале один раз появляется `stored setting ignored: …` с ключом и кодом проблемы; ключ, которого код не знает, не читается. Если база не ответила, остаются прежние значения (до первого чтения — значения по умолчанию), в журнале — `settings could not be read; …`, следующая попытка — через 30 с.
- API — только для `admin` (остальным 403 `FORBIDDEN`), с проверкой `Origin` и сессии, как у остальных маршрутов: `GET /api/settings` (каждая настройка: `key`, `group`, `value` — действующее, `default`, `overridden`, `storedValueIgnored`, `input`, `updatedAt`, `updatedBy` — имя администратора), `PUT /api/settings/:key` (`{ value }` → настройка и `changed`; значение вне схемы — 400 `VALIDATION_FAILED` с путями внутри `value`), `DELETE /api/settings/:key` (сброс к значению по умолчанию), `GET /api/settings/history?before=…&limit=…` (новые сначала, по 50, не больше 200; `nextBefore` — для следующей страницы; имя администратора). Неизвестный ключ — 404 `SETTING_NOT_FOUND`. В журнал пишутся `setting changed` (действие, ключ, `actorId`) и `setting change refused`; значения — в `settings_history`.
- В админке — раздел «Настройки» (пункт меню только у `admin`): настройки по группам с действующим значением, значением по умолчанию, кем и когда изменены; «Изменить» открывает форму с проверкой по схеме, «Сбросить» возвращает значение по умолчанию; ниже — журнал изменений с подгрузкой старых записей. Сборка админки остаётся одним файлом: раздел небольшой, деление сборки — в части 5.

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

- [ ] **Step 2: Прогнать все проверки**

Run: `pnpm check`

Expected: код выхода 0; `Test Files  84 passed (84)` и `Tests  1256 passed (1256)`.

- [ ] **Step 3: Коммит**

```bash
git add README.md
git commit -m "docs: the search in the README" \
  -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Run: `git status --short`

Expected: пустой вывод.
