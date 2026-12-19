# Этап 10, часть 110 — ОАЭ: вылет из Алматы правилом, правила агентства и статья о визе; ночные обновления у поставщиков снова включены (миграция 0134)

> Порядок — `docs/superpowers/PROCESS.md`. Вид части (решает координатор; автор предлагает): **миграция с данными и изменение поиска бота** (город вылета по стране) — шаг 1 → короткий шаг 4 (итоговая проверка) → одно исправление → слияние.

**Источник.** Владелец 2026-12-19 (через координатора): запущена таргетная реклама по Дубаю — «показывать в первую очередь туры из Алматы в Дубай. Там и открылись чартерные рейсы Fly Dubai … В первую очередь Дубай-Марина. А Шарджа … дешевые варианты давать только по запросу клиента … виза взрослая в Дубае стоит $110, а детская $40 … из Бишкека вроде нету чартерных, есть ГДС, регулярные рейсы. Но они дороже. Именно на Новый год из Бишкека дороже … В приоритете из Алматы»; дополнение о документах визы («Фото хорошего качества ЗАГРАНИЧНОГО паспорта (действителен не менее 6 месяцев)», «Цифровое цветное фото на белом фоне … можно и селфи», «от 3 до 7 раб дней», «Документы просто нам отправляют и все»); затем: «Сделай все эти изменения сам в админке … И включи обратно синхронизацию с поставщиками ночную … почему нет у нас района Дубай-Марина? Какие есть похожие районы у нас? У поставщиков есть такой район?»; и «проверь вообще, какие у нас есть районы в Дубае и вообще из других стран … В идеале все должно совпадать с нашими партнерами, особенно с Компасом». Тексты правил и статьи — из задания координатора (дословно, кроме двух длинных тире — см. решение 6).

**Откуда код.** Текст написан сразу с полным кодом по `main` `d8b26077` (последняя часть в `main` — 109); код отдельно не собирался. Применён один раз к рабочей ветке `claude/determined-mendel-z48lat` (равна `main` `d8b26077`), задача за задачей скриптом частей 73–109 (`apply-plan.mjs <план> <задача> .`, `STEP=<шаг>`: блок «Файл» записывается целиком, правка «Было/Стало» заменяет ровно одно место «Было», иначе ошибка), коммит на задачу. У координатора нет доступа к живой админке, поэтому «сделай сам в админке» — данными миграции 0134 (как части 98/99) и кодом.

## Что выяснено (код `main` `d8b26077`)

1. **Ночные обновления** (`suppliers.nightlySync`, часть 108) — логическая настройка, по умолчанию `false` (`switchSetting('suppliers', false)`). Значения настроек хранятся в `settings` только изменённые (`key`, `value jsonb`, `updated_by`, `updated_at`, триггер `settings_set_updated_at`), каждое изменение — строка `settings_history` (`old_value` NULL — было значение по умолчанию). Миграции правили настройки так же (0080: история без менеджера, затем `UPDATE`). Часть 108 выложена со значением по умолчанию — строки на сервере, скорее всего, нет; если владелец нажимал переключатель — есть `false` или `true`.
2. **Тревога `catalog_stale`** (`SystemReadings.#suppliers`): при включённой настройке поставщик устарел, если `coalesce(last_sync_at, created_at)` старше 48 ч. Каталоги на сервере последний раз обновлялись не позже 15.12 (выкладка 108) — сразу после включения тревога поднялась бы до первой ночи (04:00 по Бишкеку) и закрылась бы после неё.
3. **Промпты** (`prompts`): версии по ключу, одна активная (частичный уникальный индекс), `created_by` NULL — миграция. «Правила агентства» — `system.agency`; первая версия — черновик миграции 0029 («Сведения о турфирме ещё не заполнены…», версия 1, `created_by` NULL); на сервере действующая версия — текст владельца (версия ≥ 3, этапы 5–6). Миграции дополняли действующую версию одинаково (0123, 0126): временная таблица с новым текстом, пропуск, если блок уже есть или текст длиннее 20 000, снять активность, вставить `max(version)+1` активной. Кэш промптов — 30 с в процессе (`PromptsStore`), после выкладки процессы перезапускаются. «Хэш правил бота» части 107 — это хэш `AI_RULES` кода (`settings-in-texts.spec.ts`), к промптам базы отношения не имеет; `AI_RULES` эта часть не меняет.
4. **Правила агентства идут перед `AI_RULES`**, заголовок — «правила ниже сильнее этого текста». А `AI_RULES` и описание `search_tours` прямо говорят обратное правилу «ищи ОАЭ из Алматы»: «город вылета не спрашивай — Бишкек, если не назван другой», «Другой город вылета (other_departures) сам первым не предлагай», `departure_changed` — «следующий поиск — снова из города клиента», поле `departure` — «Город вылета; null — Бишкек», поле `airline` — «Авиакомпания, которую назвал клиент … не называл — null». Модель, скорее всего, послушается правил кода: правило агентства одно не надёжно.
5. **Поиск из другого города уже работает, если модель передаёт `departure`:** `query.data.departure` и есть «город клиента» для всего `search_tours` (`#awayFrom`, `#fallbackDeparture`, `other_departures` из `search.fallbackDepartures` = «Алматы» — при поиске из Алматы пусто), `departure_changed` при этом не выдаётся. Значит, надёжно — подставить город вылета в коде, когда клиент его не назвал.
6. **Авиакомпания.** `airlineAsked` (`search/flight-filter.ts`) склеивает слова без регистра: «Fly Dubai», «FlyDubai», «flydubai», «флай дубай» — все `Flydubai` (ключ `flydubai`); `tourFlies` ищет склейку слов в названии тура: «AE: Дубай из Алматы (BLOCK: Flydubai)» (снимок владельца части 83), «(GDS: Flydubai)» — находятся. Нормализация не нужна. Чартеры и так идут первыми в любом списке (`pickChartersFirst`, часть 34b), поэтому чартер Flydubai из Алматы окажется в начале списка и без `airline`. Пустой поиск с `airline` код сам без авиакомпании не повторяет (послабление `relaxed` — только для условий, перенесённых с прошлого направления): по правилу агентства модель ищет второй раз.
7. **База знаний** (`knowledge_articles`, `knowledge_article_versions`): векторов нет — полнотекстовый поиск PostgreSQL. Столбцы `search` (tsvector: заголовок и метки — вес A, текст — B по словарю `russian`, то же `simple` — A и C) и `keywords` (заголовок и метки) хранилище пишет само в той же вставке (`searchColumns`), из текста, «сложенного» `fold` (нижний регистр по-русски, «ё» как «е»). Миграция пишет те же выражения; сложенный текст — готовой строкой (у `lower()` базы своя локаль), тест сверяет его с `fold`. Статья видна боту сразу (`search_knowledge_base` читает активные статьи).
8. **Общая база интеграционных тестов** (`global-setup.ts`) — со всеми миграциями; после 0128 из неё убираются экскурсионные туры. После 0134 в ней были бы статья о визе (поиск по базе знаний и список статей в тестах) и две строки настроек; правило агентства на черновик 0029 не ложится.
9. **Последняя миграция** — `0133_follow_ups` (`idx 123`, `when` `1797346800000`, снимок `3cae7b26-ab75-4c9e-9dcf-1e12b2541ecd`). Счётчики числа миграций — `migrate`, `deals-transfer`, `hotel-tables`, `booking-photos-migration`, `two-whatsapp-numbers`, `excursion-tours-migration`, `excursion-posters-migration`, `not-customer-migration`, `phone-marks-migration`, `follow-ups-migration` (коммит части 107 `85c35b6f` и `grep`). Перезапуск миграций с 0029 (`prompts-api.int-spec.ts`) пишет администраторскую версию 2 «Правил агентства» — 0134 добавит к ней блок ОАЭ.

## Районы: откуда они у нас и почему нет «Дубай Марины» (задача D, только код и данные репозитория)

**Цепочка каталога.** Ночная синхронизация (и кнопка «Обновить каталог») читает у каждого поставщика SAMO (Kompas, Crystal Bay — один и тот же API) справочники `SearchTour_TOWNFROMS` (города вылета → `supplier_departures`), `SearchTour_STATES` по каждому городу вылета (страны → `supplier_countries`, связи «откуда — куда» → `supplier_routes`), по каждой паре «город вылета — страна» `SearchTour_TOWNS` (города и курорты проживания → `supplier_resorts`: `external_id` = id города SAMO, `name`/`latin_name`, и **регион** этого города `region_external_id`/`region_name`/`region_latin_name`, миграция 0054), `SearchTour_MEALS` (питание) и `SearchTour_HOTELS` (отели → `supplier_hotels`, у каждого `resort_external_id` = `townKey`, город SAMO). То есть у нас три уровня, как у SAMO: **страна → регион → город SAMO**, и отель привязан к городу SAMO. Четвёртый уровень SAMO — `districts` внутри города (`districtKey`, `districtName`; в справочнике — «часто пусто») — адаптер **не читает и не хранит**; у отеля в подробностях SAMO тоже есть `districtKey`/`district` — не храним. Своих справочников районов и ручного переименования курортов у нас нет: имена городов и регионов — как прислал поставщик.

**Что из этого видят:** админка — «Поиск туров», поле «Курорты» после выбора страны: города SAMO всех поставщиков по стране, каждое имя один раз (`distinctNames`); поиск передаёт выбранные курорты поставщику фильтром `TOWNS` — то есть по городу SAMO поиск работает. Бот — `search_tours.resorts` (те же города SAMO, сравнение по имени, с части 42 и по латинскому ключу: «Дубай Марина» = «Dubai Marina»), `find_hotel_tours.resort`; и **направление** (вопрос «куда смотрим?») — это **регион** SAMO: `aiScope` складывает все города одного региона в одно направление (решение владельца 2026-11-18 «каждый должен идти отдельно — по городам и курортам», «районы города — это город»: Султанахмет, Таксим → Стамбул; Deira, Bur Dubai → Дубай). Своё меняют только: настройка «Свои названия направлений» (`search.directionNames`, переименование регионов для клиента; пусто по умолчанию), склейка одного региона у двух поставщиков (по совпадающему русскому или латинскому имени), «Отели турфирмы» (`priority_hotels.resort` — свободный текст из списков владельца, например «Дубай, Dubai Marina»; с каталогом поставщика не сравнивается, только для показа), справочник экскурсионных туров (`REST_KIND_PLACES` — Турция, не районы), календарь вылетов (`destination_calendar` — по направлениям, не районам).

**Есть ли «Дубай Марина» у Kompas.** В репозитории нет снимка справочника `SearchTour_TOWNS` по ОАЭ (фикстура — только четыре города Турции). Что известно: у Kompas регионы и города ОАЭ — латиницей (справочник SAMO, раздел TOWNS); в снимке владельца (часть 83) строки Kompas по ОАЭ из Алматы подписаны городами `Sharjah`, `Deira`, `Bur Dubai` — значит, Kompas делит Дубай на **города-районы** SAMO внутри региона Dubai. В живом диалоге 01.12 (часть 42) клиент просил «в районе марины», модель трижды передала курорт «Дубай Марина» и получила `unknown_name` (на русском такого города нет); после части 42 «Дубай Марина» находит город «Dubai Marina», **если он есть в каталоге**, — проверить это по репозиторию нельзя. Поэтому ответ: если у Kompas есть город «Dubai Marina» (или «Marina», «JBR»), он **уже есть у нас** в `supplier_resorts` и в списке «Курорты» «Поиска туров», и бот может искать по нему (`resorts`); как направление он виден как «Дубай» (регион), это наше правило «районы города — это город». Если у Kompas отели Марины лежат в городе «Dubai» без деления — района у нас нет, потому что его нет у поставщика на уровне городов, а уровень `districts` мы не читаем.

**Что сделано в этой части для Марины:** поле `resorts` у `search_tours` названо «Курорты или районы страны (Dubai Marina, Кемер)», чтобы модель по правилу «в первую очередь Дубай-Марина» передавала район фильтром поставщику; у `find_hotel_tours` так уже было. Если такого города в каталоге нет, поиск ответит `unknown_name` со списком настоящих городов ОАЭ, и модель возьмёт ближайший. Отели Марины из «Отелей турфирмы» (Marina View, Stella Di Mare, Rove Dubai Marina, The First Collection Marina…) и так идут первыми в списках Дубая (`agency_pick`).

**Что нужно, чтобы районы совпадали с Kompas «на всех уровнях»** (не делается в этой части — меняет синхронизацию, поиск и список отелей; отдельная часть с итоговой проверкой): (1) сначала посмотреть данные (SQL ниже): если у Kompas районы — это города SAMO, у нас они уже есть один к одному, менять нечего, кроме показа; (2) если Kompas даёт районы в `districts` — читать `districts` в `SearchTour_TOWNS` (новые столбцы или таблица `supplier_districts`), `districtKey` отеля из подробностей, и фильтр по району — у SAMO отдельного фильтра района в `SearchTour_PRICES` в справочнике нет, значит фильтр — по списку отелей района (`HOTELS`); (3) экран «Каталог» в «Поставщиках»: страна → регион → город (→ район) с числом отелей у каждого поставщика рядом — для сравнения без SQL; (4) правило `aiScope` «район — это город» оставить для вопроса «куда смотрим?», но район, названный клиентом или правилом, передавать фильтром, а не превращать в город (это уже так для `resorts`).

**Как владельцу проверить сейчас.** В админке: «Поиск туров» → город вылета «Алматы» → страна «ОАЭ» → поле «Курорты»: открыть список и набрать «Marina» (или «Марина»). Есть строка — район у Kompas есть и у нас есть, бот может искать по нему. Для полного сравнения — запрос только для чтения (выполняет тот, у кого есть доступ к базе сервера, например `docker compose exec db psql -U <пользователь> <база>`; ничего не меняет):

```sql
-- Регионы и города (районы) каждой страны у каждого поставщика, с числом отелей.
-- Для одной страны раскомментируйте условие WHERE.
SELECT s.code AS supplier,
       c.name AS country,
       coalesce(r.region_name, '-') AS region,
       coalesce(r.region_latin_name, '-') AS region_latin,
       r.name AS town,
       coalesce(r.latin_name, '-') AS town_latin,
       r.external_id AS town_id,
       r.active,
       count(h.id) FILTER (WHERE h.active) AS hotels
FROM supplier_resorts r
JOIN suppliers s ON s.id = r.supplier_id
JOIN supplier_countries c
  ON c.supplier_id = r.supplier_id AND c.external_id = r.country_external_id
LEFT JOIN supplier_hotels h
  ON h.supplier_id = r.supplier_id AND h.resort_external_id = r.external_id
-- WHERE c.name IN ('ОАЭ', 'Объединенные Арабские Эмираты') OR c.latin_name ILIKE '%emirat%'
GROUP BY s.code, c.name, r.region_name, r.region_latin_name, r.name, r.latin_name, r.external_id, r.active
ORDER BY c.name COLLATE "C", region COLLATE "C", s.code COLLATE "C", r.name COLLATE "C";

-- Города ОАЭ, где в названии есть «marina»/«марин», и отели с «Marina» в названии — в каком городе они лежат.
SELECT s.code, r.name AS town, r.latin_name, r.region_latin_name, h.name AS hotel
FROM supplier_hotels h
JOIN suppliers s ON s.id = h.supplier_id
JOIN supplier_resorts r ON r.supplier_id = h.supplier_id AND r.external_id = h.resort_external_id
WHERE h.active AND (h.name ILIKE '%marina%' OR r.name ILIKE '%marina%' OR r.name ILIKE '%марин%')
ORDER BY s.code COLLATE "C", r.name COLLATE "C", h.name COLLATE "C";
```

## Решения автора (владелец их прочитает)

1. **Ночные обновления снова включены:** значение по умолчанию `suppliers.nightlySync` — `true`; миграция 0134 записывает `true` в `settings` (была `false` — заменяется, не было строки — вставляется; `updated_by` NULL; строка истории без менеджера). Строка истории (без менеджера) нужна, чтобы моментом включения была её последняя запись. Подсказка переключателя дополнена «По умолчанию включено» и словами о тревоге. Комментарии части 108 «off by default» исправлены. `hotels.bookingRequests` (Booking.com) не трогается — остаётся выключенным.
2. **Без ложной тревоги после включения:** `catalog_stale` считает поставщика устаревшим, только если и последняя синхронизация, и момент включения настройки (последняя строка `settings_history` по `suppliers.nightlySync` — включение или «Сбросить» администратором, миграция 0134; нет строки — не учитывается; строка `settings` не годится: «Сбросить» её удаляет) старше 48 ч (`greatest(…)`). После выкладки тревога не поднимется до первой ночи; не обновится каталог и двое суток после включения — поднимется, как раньше. Включение владельцем в админке даёт то же самое.
3. **Город вылета по стране — настройка «Город вылета по странам»** (`search.countryDepartures`, «Настройки» → «Поиск»): строка «Страна: город» (несколько стран одного города — через запятую), страна сравнивается без регистра, пробелов и «ё». По умолчанию пусто (тесты и мир `ai-eval` не меняются); миграция 0134 записывает «ОАЭ, Объединённые Арабские Эмираты, Эмираты, UAE: Алматы» (страна — только по точному названию, названия поставщиков перечислены), если администратор не задал своего. `search_tours` и `find_hotel_tours`: клиент не назвал город (`departure` пусто) и не сказал «только из своего города» (`departure_only`) — поиск страны из настройки идёт из её города; этот город для поиска — «город клиента» (`departure_changed` не выдаётся; пусто из Алматы — запасные города, как обычно; список из запасного города (`departure_changed`) — без `departure_by_rule`). В ответе первым полем `departure_by_rule: "Алматы"`; описание: «первой строкой скажи, что показываешь вылет оттуда (почему — в правилах агентства); следующие поиски этой страны — тоже без departure, пока клиент сам не назовёт город». Клиент назвал город (в том числе «из Бишкека») — ищется из него. Страна, переданная местом («Дубай» → `country_used` «ОАЭ»), получает правило при повторе в ОАЭ.
4. **Авиакомпания и район — правилом агентства, описания не мешают:** поле `airline` — «которую назвал клиент … или правила агентства для направления» (пример «Flydubai» в перечне), то же в описании `search_tours`; поле `resorts` — «Курорты или районы страны (Dubai Marina, Кемер)». Пустой поиск с `airline` по-прежнему отвечает `nothing_found` с `flight_dates` — второй поиск без авиакомпании делает модель по правилу агентства (код послабления не добавляю: список с другим перелётом под условием клиента — отдельный разговор).
5. **«Правила агентства»:** миграция 0134 — новая действующая версия = действующая + `\n\n` + блок «ОАЭ (Дубай):» (`AGENCY_UAE` в `prompt-additions.ts`; тест сверяет с миграцией). Не пишется, если блок «ОАЭ (Дубай):» уже есть, если действующая — черновик 0029 (версия 1 без автора: его владелец заменяет целиком; так же общая база тестов остаётся без блока), если текст вышел бы длиннее 20 000. Автор — NULL (как у всех версий миграций). Прежняя версия — в истории.
6. **Тексты.** Дословно из задания, кроме двух длинных тире «—» в первом пункте блока — заменены коротким дефисом « - » (правило части 25: в промптах нет длинных тире, тесты всех блоков `prompt-additions` это проверяют; модель повторяет знаки промптов).
7. **Статья «Виза в ОАЭ»** (русская, включена, метки «виза, оаэ, дубай, эмираты, документы», версия 1 без автора): текст — пункт о визе из блока без «- » и отступов. Не пишется, если есть русская статья, в заголовке или метках которой есть «виз» и «оаэ»/«эмират»/«дуба» (по `keywords` — они уже сложены), то есть и при повторе.
8. **Общая база интеграционных тестов** — без данных 0134: `global-setup.ts` после миграций удаляет статьи базы знаний, строки `suppliers.nightlySync`, `search.countryDepartures` и историю настроек (в чистой базе до 0134 их не было). Миграцию проверяет свой тест на своих базах.
9. **Не делается:** чтение районов SAMO (`districts`), экран каталога, фильтр по району через список отелей, послабление пустого поиска по авиакомпании, сценарий `ai-eval` (координатор проверяет живой моделью после выкладки).

## Global Constraints

1. После задачи — типы (`pnpm --filter @amin/contracts exec tsc --noEmit -p tsconfig.json`, `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`, `pnpm --filter @amin/admin exec tsc --noEmit -p tsconfig.json`), eslint и prettier по изменённым файлам, тесты затронутых файлов. Интеграционные — на временном PostgreSQL 16 со стабом `uuidv7()`, упорядоченным по времени (каталог `/tmp/pg110`, порт 55510, от пользователя `postgres`; `TEST_DATABASE_ADMIN_URL=postgres://postgres@127.0.0.1:55510/postgres`; после проверок остановить и удалить; проекту нужен 18 — полный прогон делает CI). В конце части — `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test:unit`, `pnpm build`.
2. Не трогаются: `hotels.bookingRequests` и всё о Booking.com, `AI_RULES`, отбор и порядок списка, расписания. Живых запросов нет (поставщик в тестах — подделки, модель — не вызывается).

Инструменты применения: `T=/tmp/claude-0/s/524875595464/scratchpad/tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/110-uae-rules-nightly-sync-on.md`, рабочая папка — корень ветки; `STEP=<шаг> node $T/apply-plan.mjs $P <задача> .`.

---

### Task 1: Ночные обновления у поставщиков — снова включены по умолчанию; без ложной тревоги после включения

**Files:**
- Modify: `packages/contracts/src/settings.ts`, `apps/admin/src/i18n/ru.ts`, `apps/api/src/queue/queues.ts`, `apps/api/src/system/system-readings.ts`
- Tests: `packages/contracts/src/settings.spec.ts`, `apps/admin/src/pages/settings-page.spec.tsx`, `apps/api/src/worker/nightly-supplier-syncs.spec.ts`, `apps/api/src/hotels/hotel-jobs.spec.ts`, `apps/api/test/system-readings.int-spec.ts`, `apps/api/test/catalog-jobs.int-spec.ts`

- [ ] **Step 1: Тесты**

#### Правка `packages/contracts/src/settings.spec.ts`

Было:

```ts
      // Stage 10, part 108: the nightly syncs at the suppliers off (the owner, 2026-12-15).
      'suppliers.nightlySync': false,
```

Стало:

```ts
      // Stage 10, part 108: the nightly syncs at the suppliers off (the owner, 2026-12-15); part 110:
      // on again (the owner, 2026-12-19: «включи обратно синхронизацию с поставщиками ночную»).
      'suppliers.nightlySync': true,
```

#### Правка `apps/api/src/worker/nightly-supplier-syncs.spec.ts`

Было:

```ts
  it('ask nothing while the nightly syncs are off, their default: a line, and the job is done', async () => {
    expect(SETTINGS['suppliers.nightlySync'].default).toBe(false);
    const { syncs, keys, lines } = syncsWith();
```

Стало:

```ts
  it('ask nothing while the nightly syncs are off: a line, and the job is done', async () => {
    const { syncs, keys, lines } = syncsWith(false);
```

#### Правка `apps/api/src/worker/nightly-supplier-syncs.spec.ts`

Было:

```ts
  it('let a failure of the work through: the job fails as before', async () => {
```

Стало:

```ts
  it('are on by default again (stage 10, part 110): the work runs', async () => {
    expect(SETTINGS['suppliers.nightlySync'].default).toBe(true);
    const { syncs, lines } = syncsWith();
    let ran = 0;

    const output = await syncs.run('destination.sync', () => {
      ran += 1;
      return Promise.resolve({ directions: 3 });
    });

    expect(ran).toBe(1);
    expect(output).toEqual({ directions: 3 });
    expect(lines).toEqual([]);
  });

  it('let a failure of the work through: the job fails as before', async () => {
```

#### Правка `apps/api/src/hotels/hotel-jobs.spec.ts`

Было:

```ts
  it('asks nothing of Kompas while the nightly syncs at the suppliers are off, their default (stage 10, part 108)', async () => {
    expect(SETTINGS['suppliers.nightlySync'].default).toBe(false);
    const { jobs, asked, order, sitemaps, lines } = nightOf({
```

Стало:

```ts
  it('asks nothing of Kompas while the nightly syncs at the suppliers are off (stage 10, part 108)', async () => {
    const { jobs, asked, order, sitemaps, lines } = nightOf({
      'suppliers.nightlySync': false,
```

#### Правка `apps/admin/src/pages/settings-page.spec.tsx`

Было:

```tsx
  it('switches the nightly updates at the suppliers on in «Поставщики»: off until an administrator does (stage 10, part 108)', async () => {
    const api = signedInAdmin();
    api.on('PUT', '/settings/suppliers.nightlySync', {
      status: 200,
      body: {
        setting: view('suppliers.nightlySync', { value: true, overridden: true }),
        changed: true,
      },
    });
```

Стало:

```tsx
  it('switches the nightly updates at the suppliers off in «Поставщики»: on by default again (stage 10, part 110)', async () => {
    const api = signedInAdmin();
    api.on('PUT', '/settings/suppliers.nightlySync', {
      status: 200,
      body: {
        setting: view('suppliers.nightlySync', { value: false, overridden: true }),
        changed: true,
      },
    });
```

#### Правка `apps/admin/src/pages/settings-page.spec.tsx`

Было:

```tsx
    expect(within(row).getByText(/«Поставщики» → «Обновить каталог»/)).toBeInTheDocument();
    const toggle = within(row).getByRole('switch', { name: label });
    expect(toggle).not.toBeChecked();

    await user.click(toggle);

    await waitFor(() => {
      expect(requests(api, 'PUT /api/settings/suppliers.nightlySync')).toHaveLength(1);
    });
    expect(requests(api, 'PUT /api/settings/suppliers.nightlySync')[0]?.body).toEqual({
      value: true,
    });
```

Стало:

```tsx
    expect(within(row).getByText(/«Поставщики» → «Обновить каталог»/)).toBeInTheDocument();
    expect(within(row).getByText(/По умолчанию включено/)).toBeInTheDocument();
    const toggle = within(row).getByRole('switch', { name: label });
    expect(toggle).toBeChecked();

    await user.click(toggle);

    await waitFor(() => {
      expect(requests(api, 'PUT /api/settings/suppliers.nightlySync')).toHaveLength(1);
    });
    expect(requests(api, 'PUT /api/settings/suppliers.nightlySync')[0]?.body).toEqual({
      value: false,
    });
```

#### Правка `apps/api/test/system-readings.int-spec.ts`

Было:

```ts
import { sql } from 'drizzle-orm';
```

Стало:

```ts
import { eq, sql } from 'drizzle-orm';
```

#### Правка `apps/api/test/system-readings.int-spec.ts`

Было:

```ts
  messages,
  supplierErrors,
```

Стало:

```ts
  messages,
  settingsHistory,
  supplierErrors,
```

#### Правка `apps/api/test/system-readings.int-spec.ts`

Было:

```ts
  it('calls no catalog stale while the nightly syncs at the suppliers are off (stage 10, part 108)', async () => {
```

Стало:

```ts
  it('calls no catalog stale within 48 hours after the nightly syncs were switched on (stage 10, part 110)', async () => {
    const before = (await readings().read(NOW)).suppliers?.staleCatalogs;
    // The last change of the setting in its history is when it was switched (or reset).
    const switched = (at: Date) =>
      db.insert(settingsHistory).values({
        key: 'suppliers.nightlySync',
        oldValue: false,
        newValue: true,
        createdAt: at,
      });
    const unswitched = () =>
      db.delete(settingsHistory).where(eq(settingsHistory.key, 'suppliers.nightlySync'));
    try {
      expect(before).toBeGreaterThan(0);
      await switched(ago(60 * MINUTE));
      expect((await readings().read(NOW)).suppliers).toMatchObject({
        staleCatalogs: 0,
        staleSupplier: null,
      });
      await unswitched();
      await switched(ago(3 * 24 * 60 * MINUTE));
      expect((await readings().read(NOW)).suppliers?.staleCatalogs).toBe(before);
    } finally {
      await unswitched();
    }
  });

  it('calls no catalog stale while the nightly syncs at the suppliers are off (stage 10, part 108)', async () => {
```

#### Правка `apps/api/test/catalog-jobs.int-spec.ts`

Было:

```ts
    // The nightly syncs back to their default (off, stage 10, part 108).
```

Стало:

```ts
    // The nightly syncs back to their default (on again since stage 10, part 110).
```

#### Правка `apps/api/test/catalog-jobs.int-spec.ts`

Было:

```ts
  it('asks nothing of the suppliers at night while the nightly syncs are off, their default (stage 10, part 108)', async () => {
    serveSyntheticCatalog(fake, SHAPE);
```

Стало:

```ts
  it('asks nothing of the suppliers at night while the nightly syncs are off (stage 10, part 108)', async () => {
    await db.insert(settings).values({ key: 'suppliers.nightlySync', value: false });
    app.get(SettingsService).invalidate();
    serveSyntheticCatalog(fake, SHAPE);
```

- [ ] **Step 2: Тесты падают**

Run: `pnpm --filter @amin/contracts exec vitest run src/settings.spec.ts`; `pnpm --filter @amin/api exec vitest run --project unit src/worker/nightly-supplier-syncs.spec.ts src/hotels/hotel-jobs.spec.ts`; `pnpm --filter @amin/admin exec vitest run src/pages/settings-page.spec.tsx`; интеграционный `test/system-readings.int-spec.ts`.
Expected: FAIL — значение по умолчанию `false`; переключатель не включён, нет «По умолчанию включено»; `staleCatalogs` не 0 сразу после включения.

- [ ] **Step 3: Код**

#### Правка `packages/contracts/src/settings.ts`

Было:

```ts
  /**
   * The nightly jobs that ask the suppliers (stage 10, part 108 — the owner, 2026-12-15: «Выключи
   * ночные синхронизации с поставщиками»): the catalogs (`catalog.sync-all`), the site map and the
   * pages of the hotels at Kompas (`hotel.sync`), the calendar of the departures
   * (`destination.sync`). Off by default: the catalogs, the new hotels and the calendar stay as
   * they are, and no catalog is called stale (`catalog_stale`); a sync of a catalog asked in
   * «Поставщики» goes on, and so do the searches at Booking.com and the som rates of Kompas.
   */
  'suppliers.nightlySync': switchSetting('suppliers', false),
```

Стало:

```ts
  /**
   * The nightly jobs that ask the suppliers (stage 10, part 108 — the owner, 2026-12-15: «Выключи
   * ночные синхронизации с поставщиками»): the catalogs (`catalog.sync-all`), the site map and the
   * pages of the hotels at Kompas (`hotel.sync`), the calendar of the departures
   * (`destination.sync`). On by default again since part 110 (the owner, 2026-12-19: «включи
   * обратно синхронизацию с поставщиками ночную»; migration 0134 stores it on). Off: the catalogs,
   * the new hotels and the calendar stay as they are, and no catalog is called stale
   * (`catalog_stale`); a sync of a catalog asked in «Поставщики» goes on, and so do the searches at
   * Booking.com and the som rates of Kompas.
   */
  'suppliers.nightlySync': switchSetting('suppliers', true),
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
Каталог поставщика обновляется вручную: «Поставщики» → «Обновить каталог». Пока выключено, оповещение «Каталог поставщика устарел» не появляется. Поиск ссылок и фото на Booking.com и курс сома у Компаса этой настройкой не выключаются.',
```

Стало:

```ts
Каталог поставщика обновляется вручную: «Поставщики» → «Обновить каталог». Пока выключено, оповещение «Каталог поставщика устарел» не появляется; после включения — не раньше чем через 48 часов, если каталог за это время ни разу не обновился. По умолчанию включено. Поиск ссылок и фото на Booking.com и курс сома у Компаса этой настройкой не выключаются.',
```

#### Правка `apps/api/src/queue/queues.ts`

Было:

```ts
 * nightly syncs at the suppliers are on (`suppliers.nightlySync`, stage 10, part 108: off by
 * default; the job then asks nothing, NightlySupplierSyncs). Its schedule stays either way.
```

Стало:

```ts
 * nightly syncs at the suppliers are on (`suppliers.nightlySync`, stage 10, part 108; on by default
 * again since part 110; off, the job asks nothing, NightlySupplierSyncs). Its schedule stays.
```

#### Правка `apps/api/src/system/system-readings.ts`

Было:

```ts
  mediaRuns,
  messages,
  supplierErrors,
  suppliers,
```

Стало:

```ts
  mediaRuns,
  messages,
  settingsHistory,
  supplierErrors,
  suppliers,
```

#### Правка `apps/api/src/system/system-readings.ts`

Было:

```ts
    const nightly = await this.settings.get('suppliers.nightlySync');
    const watched =
      configured.length === 0 || !nightly
        ? sql`false`
        : sql`${suppliers.enabled} and ${suppliers.envIndex} in ${configured}
            and coalesce(${suppliers.lastSyncAt}, ${suppliers.createdAt}) < ${stale}::timestamptz`;
```

Стало:

```ts
    const nightly = await this.settings.get('suppliers.nightlySync');
    // Stage 10, part 110: switched (back) on, a catalog is stale 48 hours after the switch at the
    // earliest — the night comes first. The last change of the setting in its history (an
    // administrator's switch or reset, migration 0134); none — never changed, no switch to wait
    // for (greatest skips a null).
    const switchedOn = sql`(select max(${settingsHistory.createdAt}) from ${settingsHistory}
      where ${settingsHistory.key} = 'suppliers.nightlySync')`;
    const watched =
      configured.length === 0 || !nightly
        ? sql`false`
        : sql`${suppliers.enabled} and ${suppliers.envIndex} in ${configured}
            and greatest(coalesce(${suppliers.lastSyncAt}, ${suppliers.createdAt}), ${switchedOn})
              < ${stale}::timestamptz`;
```

- [ ] **Step 4: Тесты проходят** — те же команды, интеграционные `test/system-readings.int-spec.ts`, `test/catalog-jobs.int-spec.ts`, `test/hotel-sync.int-spec.ts`; типы трёх пакетов.
Expected: PASS.

- [ ] **Step 5: Коммит** `feat: the nightly syncs at the suppliers on by default again; no stale catalog alert for 48 hours after they are switched on (stage 10, part 110)`

### Task 2: «Город вылета по странам» — ОАЭ из Алматы кодом; описания поиска не мешают правилам агентства

**Files:**
- Modify: `packages/contracts/src/setting-lines.ts`, `packages/contracts/src/settings.ts`, `apps/admin/src/i18n/ru.ts`, `apps/admin/src/settings/edit-setting-dialog.tsx`, `apps/api/src/ai/ai-tools.ts`
- Create: `packages/contracts/src/country-departures.spec.ts`, `apps/api/src/ai/ai-country-departures.spec.ts`
- Tests: `packages/contracts/src/settings.spec.ts`, `apps/api/src/ai/ai-hotel-search-tool.spec.ts`

- [ ] **Step 1: Тесты**

#### Файл `packages/contracts/src/country-departures.spec.ts`

```ts
import { describe, expect, it } from 'vitest';
import { countryDepartureOf, parseCountryDepartures } from './setting-lines.js';
import { SETTINGS } from './settings.js';

/*
 * The city of the departure by the country (stage 10, part 110 — the owner, 2026-12-19: «Надо им
 * показывать в первую очередь туры из Алматы в Дубай … В приоритете из Алматы»): the setting
 * `search.countryDepartures`, a line «Страна: город».
 */
describe('the city of the departure by the country', () => {
  it('reads «Страна: город», the countries of one city by commas, the notes skipped', () => {
    expect(parseCountryDepartures('ОАЭ: Алматы\n# заметка\n Оман , Катар :Ташкент ')).toEqual({
      rules: [
        { country: 'ОАЭ', city: 'Алматы' },
        { country: 'Оман', city: 'Ташкент' },
        { country: 'Катар', city: 'Ташкент' },
      ],
      errors: [],
    });
    expect(parseCountryDepartures('')).toEqual({ rules: [], errors: [] });
  });

  it('tells what is wrong in a line, and a country twice', () => {
    expect(
      parseCountryDepartures(
        `ОАЭ: Алматы\nОАЭ Алматы\n: Алматы\nТурция:\n оаэ : Бишкек\n${'я'.repeat(61)}: Алматы`,
      ).errors,
    ).toEqual([
      'Строка 2: нет двоеточия — пишите «Страна: город вылета», например «ОАЭ: Алматы»',
      'Строка 3: нужны страна и город через двоеточие: «Страна: город вылета»',
      'Строка 4: нужны страна и город через двоеточие: «Страна: город вылета»',
      'Строка 5: «оаэ» уже есть в строке 1',
      'Строка 6: название длиннее 60 символов',
    ]);
    const many = `${Array.from({ length: 51 }, (_, at) => `Страна ${at}`).join(', ')}: Алматы`;
    expect(parseCountryDepartures(many).errors).toEqual(['Не больше 50 стран']);
  });

  it('finds the city of a country by its name in any case and spacing, «ё» as «е»', () => {
    const { rules } = parseCountryDepartures('ОАЭ: Алматы\nОбъединённые Арабские Эмираты: Алматы');
    expect(countryDepartureOf(rules, ' оаэ ')).toBe('Алматы');
    expect(countryDepartureOf(rules, 'Объединенные  арабские эмираты')).toBe('Алматы');
    expect(countryDepartureOf(rules, 'Турция')).toBeUndefined();
    expect(countryDepartureOf([], 'ОАЭ')).toBeUndefined();
  });

  it('is empty by default, takes a rule and refuses a line without a city', () => {
    const setting = SETTINGS['search.countryDepartures'];
    expect(setting.default).toEqual({ departures: '' });
    expect(setting.group).toBe('search');
    expect(setting.schema.safeParse({ departures: 'ОАЭ: Алматы' }).success).toBe(true);
    expect(setting.schema.safeParse({ departures: 'ОАЭ' }).success).toBe(false);
  });
});
```

#### Правка `packages/contracts/src/settings.spec.ts`

Было:

```ts
      'search.directionNames': { names: '' },
      // Stage 10, part 108: the nightly syncs at the suppliers off (the owner, 2026-12-15); part 110:
```

Стало:

```ts
      'search.directionNames': { names: '' },
      // Stage 10, part 110: none by default; migration 0134 stores «ОАЭ, Объединённые Арабские Эмираты, Эмираты, UAE: Алматы».
      'search.countryDepartures': { departures: '' },
      // Stage 10, part 108: the nightly syncs at the suppliers off (the owner, 2026-12-15); part 110:
```

#### Правка `packages/contracts/src/settings.spec.ts`

Было:

```ts
      'search.directionNames': { kind: 'texts', fields: ['names'], maxLength: 3000 },
      'suppliers.nightlySync': { kind: 'switch' },
```

Стало:

```ts
      'search.directionNames': { kind: 'texts', fields: ['names'], maxLength: 3000 },
      'search.countryDepartures': { kind: 'texts', fields: ['departures'], maxLength: 1000 },
      'suppliers.nightlySync': { kind: 'switch' },
```

#### Файл `apps/api/src/ai/ai-country-departures.spec.ts`

```ts
import {
  type OfferSummary,
  type SearchQuery,
  type SearchResults,
  type SettingKey,
  settingDefinition,
} from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { AiTools } from './ai-tools.js';
import type { ShownOffer } from './conversation-offers.js';

/*
 * The city of the departure of a country by the rule of the agency (stage 10, part 110 — the owner,
 * 2026-12-19: «Надо им показывать в первую очередь туры из Алматы в Дубай … В приоритете из
 * Алматы»): search_tours of a country of `search.countryDepartures`, the customer having named no
 * city, searches from the city of the rule and tells the model so first (`departure_by_rule`); a
 * city named, «только из своего города», another country or no rule — as before.
 */

const unused = () => Promise.reject(new Error('not used by this test'));
const CONTEXT = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d21' };
const SEARCH_ID = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f21';

const OFFER: OfferSummary = {
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f22',
  supplier: 'kompas',
  hotel: 'Rove Dubai Marina',
  resort: 'Dubai Marina',
  stars: 3,
  category: '3*',
  room: 'ROVER ROOM',
  meal: 'BB',
  checkIn: '2026-11-03',
  nights: 7,
  adults: 2,
  childrenAges: [],
  price: 1_180,
  currency: 'USD',
  priceKgs: null,
  kgsRate: null,
  hotelAvailability: 'yes',
  flightThere: 'yes',
  flightBack: 'yes',
  instantConfirmation: null,
  hotelLink: null,
  tourLink: null,
};

/** The offer as the conversation's current list holds it, first. */
const SHOWN: ShownOffer = {
  id: OFFER.id,
  searchId: SEARCH_ID,
  rank: 1,
  supplierId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01',
  supplierCode: OFFER.supplier,
  externalOfferId: '0x1',
  request: {},
  hotelExternalId: '1',
  hotelName: OFFER.hotel,
  resortExternalId: '121',
  resortName: OFFER.resort,
  stars: OFFER.stars,
  category: OFFER.category,
  room: OFFER.room,
  meal: OFFER.meal,
  checkIn: OFFER.checkIn,
  nights: OFFER.nights,
  adults: OFFER.adults,
  childrenAges: OFFER.childrenAges,
  price: OFFER.price,
  currency: OFFER.currency,
  priceKgs: OFFER.priceKgs,
  fxRate: OFFER.kgsRate,
  hotelAvailability: OFFER.hotelAvailability,
  flightThere: OFFER.flightThere,
  flightBack: OFFER.flightBack,
  instantConfirmation: OFFER.instantConfirmation,
  raw: { tour: 'AE: Дубай из Алматы (BLOCK: Flydubai)', placement: '2ADL' },
  hotelKey: null,
  createdAt: new Date('2026-10-14T05:00:00.000Z'),
  number: 1,
  list: 1,
  index: 1,
  current: true,
};

/** The tools with the rules `departures` (none — the default) and every search they asked. */
function toolsWith(
  departures?: string,
  more: { fallback?: string; from?: Readonly<Record<string, SearchResults>> } = {},
) {
  const asked: SearchQuery[] = [];
  let numbered = false;
  const results: SearchResults = {
    kind: 'results',
    searchId: SEARCH_ID,
    partial: false,
    cached: false,
    searchedAt: '2026-10-14T05:00:00.000Z',
    suppliers: [],
    total: 1,
    offers: [OFFER],
  };
  const tools = new AiTools(
    {
      search: (query) => {
        asked.push(query);
        return Promise.resolve(more.from?.[query.departure] ?? results);
      },
      ...(more.fallback === undefined
        ? {}
        : { departuresTo: () => Promise.resolve(['Алматы', 'Ташкент']) }),
    },
    { options: unused },
    {
      number: (_id, ids) => {
        numbered = true;
        return Promise.resolve(new Map(ids.map((id, index) => [id, index + 1])));
      },
      find: unused,
      current: () => Promise.resolve(numbered ? [SHOWN] : []),
    },
    {
      get: (key: SettingKey) =>
        Promise.resolve(
          key === 'search.countryDepartures' && departures !== undefined
            ? { departures }
            : key === 'search.fallbackDepartures' && more.fallback !== undefined
              ? { cities: more.fallback }
              : settingDefinition(key).default,
        ),
    } as never,
    { create: unused },
    { active: unused },
  );
  /** The cities the searches departed from, each once. */
  const cities = () => [...new Set(asked.map((query) => query.departure))];
  return { tools, cities };
}

const SEARCH = {
  departure: null,
  country: 'ОАЭ',
  resorts: [],
  check_in_from: '2026-11-01',
  check_in_to: '2026-11-07',
  nights_from: 7,
  nights_to: 7,
  adults: 2,
  children_ages: [],
  meals: [],
  stars: [],
  budget_max: null,
  budget_currency: null,
  destination: null,
  new_year: false,
  direction: null,
  cheaper: false,
  rooms: null,
  return_date: null,
  must_include: null,
  occasion: null,
};

const search = (tools: AiTools, extra: Record<string, unknown> = {}) =>
  tools.call('search_tours', JSON.stringify({ ...SEARCH, ...extra }), CONTEXT);

const RULES = 'ОАЭ: Алматы\nОман, Катар: Ташкент';

describe('search_tours of a country of the rule of the departure (stage 10, part 110)', () => {
  it('searches from the city of the rule when the customer named none, and tells the model so first', async () => {
    const { tools, cities } = toolsWith(RULES);

    const result = await search(tools);

    expect(result.error).toBeUndefined();
    expect(cities()).toEqual(['Алматы']);
    expect(Object.keys(result.output)[0]).toBe('departure_by_rule');
    expect(result.output).toMatchObject({ departure_by_rule: 'Алматы', status: 'found' });
    expect(result.output).not.toHaveProperty('departure_changed');
    expect(result.output).not.toHaveProperty('departure_note');
  });

  it('does not tell of the rule when the list is of another city: departure_changed tells it (review of part 110)', async () => {
    const none: SearchResults = {
      kind: 'unknown',
      field: 'country',
      values: ['ОАЭ'],
      options: [],
    } as unknown as SearchResults;
    const { tools, cities } = toolsWith(RULES, {
      fallback: 'Алматы, Ташкент',
      from: { Алматы: none },
    });

    const result = await search(tools);

    expect(cities()).toEqual(['Алматы', 'Ташкент']);
    expect(result.output).toMatchObject({
      status: 'found',
      departure_used: 'Ташкент',
      departure_changed: true,
    });
    expect(result.output).not.toHaveProperty('departure_by_rule');
  });

  it('reads the country in any case and spacing', async () => {
    const { tools, cities } = toolsWith(RULES);

    const result = await search(tools, { country: ' оаэ ' });

    expect(cities()).toEqual(['Алматы']);
    expect(result.output['departure_by_rule']).toBe('Алматы');
  });

  it('searches from the city the customer named, without a word of the rule', async () => {
    const { tools, cities } = toolsWith(RULES);

    const result = await search(tools, { departure: 'Бишкек' });

    expect(cities()).toEqual(['Бишкек']);
    expect(result.output['status']).toBe('found');
    expect(result.output).not.toHaveProperty('departure_by_rule');
  });

  it('searches from the default city when he flies only from his city, of a country without a rule, and without the setting', async () => {
    const only = toolsWith(RULES);
    const home = await search(only.tools, { departure_only: true });
    expect(only.cities()).toEqual(['Бишкек']);
    expect(home.output).not.toHaveProperty('departure_by_rule');

    const turkey = toolsWith(RULES);
    const other = await search(turkey.tools, { country: 'Турция' });
    expect(turkey.cities()).toEqual(['Бишкек']);
    expect(other.output).not.toHaveProperty('departure_by_rule');

    const none = toolsWith();
    const plain = await search(none.tools);
    expect(none.cities()).toEqual(['Бишкек']);
    expect(plain.output).not.toHaveProperty('departure_by_rule');
  });

  it('tells the model of the rule in the descriptions; the airline and the district of the agency’s rules are let in', () => {
    const { tools } = toolsWith();
    const definition = (name: string) =>
      tools.definitions.find((one) => one.name === name) as unknown as {
        description: string;
        parameters: { properties: Record<string, { description?: string }> };
      };
    const searchTours = definition('search_tours');
    expect(searchTours.description).toContain('departure_by_rule — клиент город вылета не называл');
    expect(searchTours.description).toContain(
      'airline — авиакомпания, которую назвал клиент или правила агентства',
    );
    expect(searchTours.parameters.properties['departure']?.description).toContain(
      'departure_by_rule',
    );
    expect(searchTours.parameters.properties['airline']?.description).toContain(
      'или правила агентства для направления',
    );
    expect(searchTours.parameters.properties['resorts']?.description).toContain(
      'Курорты или районы страны (Dubai Marina, Кемер)',
    );
    const hotelTours = definition('find_hotel_tours');
    expect(hotelTours.description).toContain('departure_by_rule — как в search_tours');
    expect(hotelTours.parameters.properties['departure']?.description).toContain(
      'departure_by_rule',
    );
  });
});
```

#### Правка `apps/api/src/ai/ai-hotel-search-tool.spec.ts`

Было:

```ts
function world(hotels: HotelCandidate[], supply: Supply, stopped = '') {
```

Стало:

```ts
function world(
  hotels: HotelCandidate[],
  supply: Supply,
  stopped = '',
  own: Partial<Record<SettingKey, unknown>> = {},
) {
```

#### Правка `apps/api/src/ai/ai-hotel-search-tool.spec.ts`

Было:

```ts
        key === 'ai.stoppedDestinations'
          ? { countries: stopped, reason: 'визовый режим' }
          : settingDefinition(key).default,
```

Стало:

```ts
        key === 'ai.stoppedDestinations'
          ? { countries: stopped, reason: 'визовый режим' }
          : Object.hasOwn(own, key)
            ? own[key]
            : settingDefinition(key).default,
```

#### Правка `apps/api/src/ai/ai-hotel-search-tool.spec.ts`

Было:

```ts
      { from: addDays(TODAY, 5), to: addDays(TODAY, 35) },
      { from: addDays(TODAY, 1), to: addDays(TODAY, 3) },
    ]);
  });
});
```

Стало:

```ts
      { from: addDays(TODAY, 5), to: addDays(TODAY, 35) },
      { from: addDays(TODAY, 1), to: addDays(TODAY, 3) },
    ]);
  });
});

describe('find_hotel_tours of a country of the rule of the departure (stage 10, part 110)', () => {
  const RULE = { 'search.countryDepartures': { departures: 'ОАЭ: Алматы' } };
  const citiesOf = (searches: { query: SearchQuery }[]) => [
    ...new Set(searches.map((one) => one.query.departure)),
  ];

  it('searches the hotel from the city of the rule of its country when the customer named none, and says so', async () => {
    const { tools, searches } = world([WYNDHAM], 'found', '', RULE);

    const result = await ask(tools);

    expect(result.output).toMatchObject({ status: 'found', departure_by_rule: 'Алматы' });
    expect(citiesOf(searches)).toEqual(['Алматы']);
  });

  it('searches from the city the customer named, without a word of the rule', async () => {
    const { tools, searches } = world([WYNDHAM], 'found', '', RULE);

    const result = await ask(tools, { departure: 'Бишкек' });

    expect(result.output['status']).toBe('found');
    expect(result.output).not.toHaveProperty('departure_by_rule');
    expect(citiesOf(searches)).toEqual(['Бишкек']);
  });
});
```

- [ ] **Step 2: Тесты падают**

Run: `pnpm --filter @amin/contracts exec vitest run src/country-departures.spec.ts src/settings.spec.ts`; `pnpm --filter @amin/api exec vitest run --project unit src/ai/ai-country-departures.spec.ts src/ai/ai-hotel-search-tool.spec.ts`.
Expected: FAIL — нет `parseCountryDepartures`/`countryDepartureOf` и настройки; поиск ОАЭ идёт из Бишкека, `departure_by_rule` нет.

- [ ] **Step 3: Код**

#### Правка `packages/contracts/src/setting-lines.ts`

Было:

```ts
import * as z from 'zod';

/** An address of https (the pages of the suppliers' own search, stage 10, part 58). */
```

Стало:

```ts
import * as z from 'zod';
import { normalizeName } from './hotel-names.js';

/** An address of https (the pages of the suppliers' own search, stage 10, part 58). */
```

#### Правка `packages/contracts/src/setting-lines.ts`

Было:

```ts
/** A page of a supplier's own search: the code of the supplier and the address of the page. */
export interface SupplierSearchPage {
```

Стало:

```ts
/** A country and the city its searches depart from when the customer named none (stage 10, part 110). */
export interface CountryDeparture {
  readonly country: string;
  readonly city: string;
}
/** The countries of `search.countryDepartures` at most, and the longest name of a country or a city. */
export const COUNTRY_DEPARTURES_MAX = 50;
export const COUNTRY_DEPARTURE_NAME_MAX = 60;

/**
 * The cities of the departure by the country of `search.countryDepartures` (stage 10, part 110 —
 * the owner, 2026-12-19: the tours to the UAE first from Almaty) — a line «Страна: город», the
 * countries of one city by commas («ОАЭ, Оман: Алматы») — and what is wrong in them; a country once
 * (normalizeName: without regard to case, spaces and «ё»).
 */
export function parseCountryDepartures(text: string): {
  rules: CountryDeparture[];
  errors: string[];
} {
  const rules: CountryDeparture[] = [];
  const errors: string[] = [];
  const seen = new Map<string, number>();
  for (const { line, at } of textLines(text)) {
    const fail = (why: string) => errors.push(`Строка ${at}: ${why}`);
    const colon = line.indexOf(':');
    if (colon < 0) {
      fail('нет двоеточия — пишите «Страна: город вылета», например «ОАЭ: Алматы»');
      continue;
    }
    const city = line.slice(colon + 1).trim();
    const countries = line
      .slice(0, colon)
      .split(',')
      .map((one) => one.trim());
    if (city === '' || countries.some((one) => one === '')) {
      fail('нужны страна и город через двоеточие: «Страна: город вылета»');
      continue;
    }
    if ([city, ...countries].some((one) => one.length > COUNTRY_DEPARTURE_NAME_MAX)) {
      fail(`название длиннее ${COUNTRY_DEPARTURE_NAME_MAX} символов`);
      continue;
    }
    for (const country of countries) {
      const key = normalizeName(country);
      const before = seen.get(key);
      if (before !== undefined) {
        fail(`«${country}» уже есть в строке ${before}`);
        continue;
      }
      seen.set(key, at);
      rules.push({ country, city });
    }
  }
  if (rules.length > COUNTRY_DEPARTURES_MAX) {
    errors.push(`Не больше ${COUNTRY_DEPARTURES_MAX} стран`);
  }
  return { rules, errors };
}

/** The city of the rule of `country` (normalizeName: case, spaces, «ё»); undefined — none. */
export function countryDepartureOf(
  rules: readonly CountryDeparture[],
  country: string,
): string | undefined {
  const key = normalizeName(country);
  return rules.find((rule) => normalizeName(rule.country) === key)?.city;
}

/** A page of a supplier's own search: the code of the supplier and the address of the page. */
export interface SupplierSearchPage {
```

#### Правка `packages/contracts/src/settings.ts`

Было:

```ts
  parseCountrySuppliers,
  parseDirectionNames,
```

Стало:

```ts
  parseCountryDepartures,
  parseCountrySuppliers,
  parseDirectionNames,
```

#### Правка `packages/contracts/src/settings.ts`

Было:

```ts
    check: (text) => parseDirectionNames(text).errors,
  }),
```

Стало:

```ts
    check: (text) => parseDirectionNames(text).errors,
  }),
  /**
   * The city of the departure by the country when the customer named none (stage 10, part 110 — the
   * owner, 2026-12-19: «Надо им показывать в первую очередь туры из Алматы в Дубай … В приоритете
   * из Алматы»): a line «Страна: город» (parseCountryDepartures). Empty by default — every country
   * from `search.defaultDeparture`; migration 0134 stores «ОАЭ, Объединённые Арабские Эмираты, Эмираты, UAE: Алматы».
   */
  'search.countryDepartures': oneTextSetting('search', 'departures', '', {
    min: 0,
    max: 1_000,
    check: (text) => parseCountryDepartures(text).errors,
  }),
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
        defaultDeparture: {
          label: 'Город вылета по умолчанию',
          hint: 'Откуда AI ищет туры, если клиент не назвал город вылета. Это же название AI видит в правилах и в описании поиска.',
        },
```

Стало:

```ts
        defaultDeparture: {
          label: 'Город вылета по умолчанию',
          hint: 'Откуда AI ищет туры, если клиент не назвал город вылета. Это же название AI видит в правилах и в описании поиска.',
        },
        // Stage 10, part 110.
        countryDepartures: {
          label: 'Город вылета по странам',
          hint: 'Откуда AI ищет туры в страну, если клиент сам не назвал город вылета: строка на правило «Страна: город», например «ОАЭ: Алматы»; несколько стран одного города — через запятую. Страну пишите, как в каталогах поставщиков; у разных поставщиков названия могут отличаться — перечислите их через запятую. AI первой строкой говорит клиенту, откуда показан вылет (почему — пишите в «Правилах агентства»). Клиент назвал город — ищется из него; сказал, что летит только из своего города, — из города по умолчанию. Пусто — все страны из города вылета по умолчанию.',
        },
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
      directionNames: {
        names: 'Названия, по паре в строке: «как у поставщика = как клиенту»',
      },
```

Стало:

```ts
      directionNames: {
        names: 'Названия, по паре в строке: «как у поставщика = как клиенту»',
      },
      countryDepartures: {
        departures: 'Правила, по одному в строке: «Страна: город вылета»',
      },
```

#### Правка `apps/admin/src/settings/edit-setting-dialog.tsx`

Было:

```tsx
  'search.directionNames': 6,
```

Стало:

```tsx
  'search.directionNames': 6,
  // Stage 10, part 110.
  'search.countryDepartures': 3,
```

#### Правка `apps/admin/src/settings/edit-setting-dialog.tsx`

Было:

```tsx
    case 'search.directionNames:names':
      return t('settings.edit.directionNames.names');
```

Стало:

```tsx
    case 'search.directionNames:names':
      return t('settings.edit.directionNames.names');
    case 'search.countryDepartures:departures':
      return t('settings.edit.countryDepartures.departures');
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  BUDGET_CURRENCIES,
  type ChildPlaces,
  daysBetween,
```

Стало:

```ts
  BUDGET_CURRENCIES,
  type ChildPlaces,
  countryDepartureOf,
  daysBetween,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  type OfferPickReason,
  parseDirectionNames,
```

Стало:

```ts
  type OfferPickReason,
  parseCountryDepartures,
  parseDirectionNames,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
const SearchToursInput = z.object({
  departure: Name.nullable().describe('Город вылета; null — Бишкек'),
  country: Name.describe('Страна, как её называет клиент или get_search_options'),
  resorts: z
    .array(Name)
    .max(SEARCH_MAX_RESORTS)
    .describe('Курорты страны; пустой список — все курорты'),
```

Стало:

```ts
/**
 * The city of the departure of `search_tours` and `find_hotel_tours` (stage 10, part 110: a country
 * of `search.countryDepartures` departs from its city when none is named).
 */
const DEPARTURE_ASKED = Name.nullable().describe(
  'Город вылета — передавай только город, названный клиентом; null — город по умолчанию или правила страны (departure_by_rule в ответе)',
);

const SearchToursInput = z.object({
  departure: DEPARTURE_ASKED,
  country: Name.describe('Страна, как её называет клиент или get_search_options'),
  resorts: z
    .array(Name)
    .max(SEARCH_MAX_RESORTS)
    // Stage 10, part 110: a district too (the owner: «В первую очередь Дубай-Марина»).
    .describe('Курорты или районы страны (Dubai Marina, Кемер); пустой список — все курорты'),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      'Авиакомпания, которую назвал клиент («эйр астана», «скат»), латиницей, как в названиях туров (Air Astana, SCAT, FlyArystan): в поиске и в списке только её варианты, регулярные рейсы тоже; не называл — null',
```

Стало:

```ts
      'Авиакомпания, которую назвал клиент («эйр астана», «скат») или правила агентства для направления, латиницей, как в названиях туров (Air Astana, SCAT, FlyArystan, Flydubai): в поиске и в списке только её варианты, регулярные рейсы тоже; иначе null',
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  resort: Name.nullable().describe(
    'Курорт или район, если назван (Dubai Marina, Кемер); null — любой',
  ),
  departure: Name.nullable().describe('Город вылета; null — Бишкек'),
```

Стало:

```ts
  resort: Name.nullable().describe(
    'Курорт или район, если назван (Dubai Marina, Кемер); null — любой',
  ),
  departure: DEPARTURE_ASKED,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
 rooms_unknown — компания большая, номера не названы: поиска не было, спроси (message); one_room: true — клиент сам сказал «в одном номере».';
```

Стало:

```ts
 rooms_unknown — компания большая, номера не названы: поиска не было, спроси (message); one_room: true — клиент сам сказал «в одном номере». departure_by_rule — как в search_tours.';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  /** The city a search departs from when the customer named none (`search.defaultDeparture`). */
  async #departure(): Promise<string> {
    return (await settingOf(this.settings, 'search.defaultDeparture')).city;
  }
```

Стало:

```ts
  /** The city a search departs from when the customer named none (`search.defaultDeparture`). */
  async #departure(): Promise<string> {
    return (await settingOf(this.settings, 'search.defaultDeparture')).city;
  }

  /**
   * The city a search of `country` departs from (stage 10, part 110 — the owner, 2026-12-19: the
   * UAE first from Almaty): the one the customer named; none — the city of the rule of the country
   * in `search.countryDepartures` (`rule` true), unless he flies only from his city (`onlyHome`);
   * else `search.defaultDeparture`.
   */
  async #departureOf(
    named: string | null | undefined,
    country: string,
    onlyHome: boolean,
  ): Promise<{ city: string; rule: boolean }> {
    const own = named?.trim();
    if (own) return { city: own, rule: false };
    if (!onlyHome) {
      const setting = await settingOf(this.settings, 'search.countryDepartures');
      const city = countryDepartureOf(parseCountryDepartures(setting.departures).rules, country);
      if (city !== undefined) return { city, rule: true };
    }
    return { city: await this.#departure(), rule: false };
  }
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        const request: SearchQueryInput = {
          departure: input.departure?.trim() || (await this.#departure()),
          country: input.country,
          resorts: await this.#resortsOf(input),
```

Стало:

```ts
        const request: SearchQueryInput = {
          // Stage 10, part 110: none named — the city of the rule of the country, if any.
          departure: (
            await this.#departureOf(input.departure, input.country, input.departure_only === true)
          ).city,
          country: input.country,
          resorts: await this.#resortsOf(input),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        if (now !== null && (SEARCHED_STATUSES as readonly unknown[]).includes(status)) {
          await this.lastSearches
```

Стало:

```ts
        // Stage 10, part 110: no city named, and the country (the one of the place passed, when it
        // was one) has a city of `search.countryDepartures` — the search went from it: the model
        // says so first.
        const usedCountry = outcome.output['country_used'];
        const home = await this.#departureOf(
          input.departure,
          typeof usedCountry === 'string' ? usedCountry : input.country,
          input.departure_only === true,
        );
        if (
          home.rule &&
          outcome.output['departure_changed'] !== true &&
          (SEARCHED_STATUSES as readonly unknown[]).includes(status)
        ) {
          outcome = {
            ...outcome,
            output: {
              departure_by_rule: plain(home.city, SEARCH_NAME_MAX_LENGTH),
              ...outcome.output,
            },
          };
        }
        if (now !== null && (SEARCHED_STATUSES as readonly unknown[]).includes(status)) {
          await this.lastSearches
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
 departure_changed: true — найдено с вылетом из departure_used, а не из города клиента:
```

Стало:

```ts
 departure_by_rule — клиент город вылета не называл, а эту страну турфирма ищет из этого города (настройка): первой строкой скажи, что показываешь вылет оттуда (почему — в правилах агентства); следующие поиски этой страны — тоже без departure, пока клиент сам не назовёт город. departure_changed: true — найдено с вылетом из departure_used, а не из города клиента:
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
 airline — клиент назвал авиакомпанию (латиницей, как в названиях туров):
```

Стало:

```ts
 airline — авиакомпания, которую назвал клиент или правила агентства (латиницей, как в названиях туров):
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        const request: SearchQueryInput = {
          departure: input.departure?.trim() || (await this.#departure()),
          country: first.country,
```

Стало:

```ts
        // Stage 10, part 110: none named — the city of the rule of the hotel's country, if any.
        const home = await this.#departureOf(input.departure, first.country, false);
        const request: SearchQueryInput = {
          departure: home.city,
          country: first.country,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
              return noRoute(
                base.country,
                input.departure?.trim() || (await this.#departure()),
                route.cities,
              );
```

Стало:

```ts
              return noRoute(base.country, home.city, route.cities);
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
            ...(flight === undefined ? {} : { flight_asked: flightName(flight) }),
            ...(flightDates === undefined ? {} : { flight_dates: flightDates }),
            ...(moved === undefined
              ? {}
              : {
                  departure_used: plain(moved, SEARCH_NAME_MAX_LENGTH),
                  departure_changed: true,
                  departure_note: departureNote(
                    input.departure?.trim() || (await this.#departure()),
                    moved,
                    'not_sold',
                  ),
                }),
```

Стало:

```ts
            ...(flight === undefined ? {} : { flight_asked: flightName(flight) }),
            ...(flightDates === undefined ? {} : { flight_dates: flightDates }),
            // Stage 10, part 110: searched from the city of the rule of the country (not when the
            // list is of another city: departure_changed tells it).
            ...(home.rule && moved === undefined
              ? { departure_by_rule: plain(home.city, SEARCH_NAME_MAX_LENGTH) }
              : {}),
            ...(moved === undefined
              ? {}
              : {
                  departure_used: plain(moved, SEARCH_NAME_MAX_LENGTH),
                  departure_changed: true,
                  departure_note: departureNote(home.city, moved, 'not_sold'),
                }),
```

- [ ] **Step 4: Тесты проходят** — те же команды; затем все модульные тесты `apps/api/src/ai` (описания инструментов читают многие тесты), `packages/contracts`, `apps/admin/src/pages/settings-page.spec.tsx`, `apps/admin/src/settings`; типы трёх пакетов; eslint и prettier по изменённым файлам.
Expected: PASS.

- [ ] **Step 5: Коммит** `feat: «Город вылета по странам» — a country of the rule searched from its city when the customer named none, said first (departure_by_rule); the airline and the district of the agency's rules let in by the descriptions (stage 10, part 110)`

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
город вылета не спрашивай — ${values.departure}, если не назван другой.
```

Стало:

```ts
город вылета не спрашивай и в departure не передавай, пока клиент сам его не назвал: поиск сам возьмёт ${values.departure} (или город правила страны).
```

#### Правка `apps/api/src/ai/settings-in-texts.spec.ts`

Было:

```ts
    expect(rules).toContain('город вылета не спрашивай — Алматы, если не назван другой.');
```

Стало:

```ts
    expect(rules).toContain(
      'город вылета не спрашивай и в departure не передавай, пока клиент сам его не назвал: поиск сам возьмёт Алматы (или город правила страны).',
    );
```

#### Правка `apps/api/src/dev-seed.ts`

Было:

```ts
      'Виза в ОАЭ',
```

Стало:

```ts
      'Виза в Египет',
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
        235 +
        354,
```

Стало:

```ts
        235 +
        354 +
        79,
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
    // Stage 10, part 107: set_follow_up of «подумаю» and «напишу позже», +354.
```

Стало:

```ts
    // Stage 10, part 107: set_follow_up of «подумаю» and «напишу позже», +354.
    // Stage 10, part 110 (final review): the departure is not passed until the customer named it,
    // the search takes the city of the setting or of the rule of the country, +79.
```

#### Правка `apps/api/src/ai/settings-in-texts.spec.ts`

Было:

```ts
    ).toBe('c1b8d563b933052cac37534b6687c0cd008399424f997551dffa593251612f86');
```

Стало:

```ts
      // part 110 (final review): the departure is not passed until the customer named it.
    ).toBe('805fdd6edee76f6e3eb1e27943d2f450dd02001a190a58f32ed9a33a8932430d');
```

### Task 3: Миграция 0134 — ночные обновления, правило вылета ОАЭ, «Правила агентства», статья «Виза в ОАЭ»

**Files:**
- Create: `apps/api/drizzle/0134_uae_rules_nightly_syncs.sql`, `apps/api/drizzle/meta/0134_snapshot.json` (копия `sed`), `apps/api/src/ai/prompt-additions-uae.spec.ts`
- Modify: `apps/api/drizzle/meta/_journal.json` (запись `idx 124`), `apps/api/src/ai/prompt-additions.ts`

- [ ] **Step 1: Тест текстов миграции**

#### Файл `apps/api/src/ai/prompt-additions-uae.spec.ts`

```ts
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { countryDepartureOf, parseCountryDepartures, SETTINGS } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { cleanContent, cleanLine, cleanTags, fold } from '../knowledge/knowledge-text.js';
import { AGENCY_UAE, UAE_VISA_ARTICLE } from './prompt-additions.js';

/*
 * The texts of migration 0134 (stage 10, part 110 — the owner, 2026-12-19, the advertising of
 * Dubai: «Сделай все эти изменения сам в админке»): the block «ОАЭ (Дубай):» of the agency's rules,
 * the article «Виза в ОАЭ» with the columns of its search, the settings. The rows —
 * uae-rules-migration.int-spec.ts.
 */

const MIGRATION = readFileSync(
  join(import.meta.dirname, '../../drizzle/0134_uae_rules_nightly_syncs.sql'),
  'utf8',
);
/** The texts of the migration between `$<tag>$`, in their order. */
const quoted = (tag: string) =>
  [...MIGRATION.matchAll(new RegExp(`\\$${tag}\\$([\\s\\S]*?)\\$${tag}\\$`, 'g'))].map(
    (one) => one[1],
  );

describe('migration 0134: the UAE and the nightly syncs (stage 10, part 110)', () => {
  it('adds the block of the UAE to the active agency’s rules word for word, once, not over the draft of 0029', () => {
    expect(quoted('agency0134')).toEqual([AGENCY_UAE]);
    expect(AGENCY_UAE.split('\n')[0]).toBe('ОАЭ (Дубай):');
    expect(MIGRATION).toContain(`WHERE "key" = 'system.agency' AND "active"`);
    expect(MIGRATION).toContain(`AND NOT ("version" = 1 AND "created_by" IS NULL)`);
    expect(MIGRATION).toContain(`AND position('ОАЭ (Дубай):' IN "content") = 0`);
    expect(MIGRATION).toContain('char_length("content") > 20000');
  });

  it('says what the owner said: Almaty and Flydubai first, Bishkek only asked, Dubai Marina, the visa', () => {
    for (const words of [
      'с вылетом из Алматы, даже если клиент из Бишкека',
      'чартер Fly Dubai из Алматы (авиакомпания flydubai)',
      'ищи из Алматы без авиакомпании',
      'Первой строкой скажи клиенту, что показываешь вылет из Алматы',
      'Из Бишкека ищи, только если клиент сам просит',
      'только регулярные рейсы, и они дороже, особенно на Новый год',
      'отели в Дубай-Марине',
      'Шарджу и другие дешёвые районы предлагай только если клиент сам просит',
      'взрослая 110 $, детская 40 $',
      'от 3 до 7 рабочих дней',
      'заграничного паспорта',
      'не меньше 6 месяцев',
      'подойдёт и селфи на белом фоне',
      'Больше ничего не нужно',
      'Оформить визу лучше заранее, особенно на Новый год',
    ]) {
      expect([words, AGENCY_UAE.includes(words)]).toEqual([words, true]);
    }
    expect(AGENCY_UAE).not.toMatch(/[—–]/u);
    expect(AGENCY_UAE.length).toBeLessThan(1_300);
  });

  it('writes the article of the visa as the knowledge store would, from the visa of the block', () => {
    const { title, tags, content } = UAE_VISA_ARTICLE;
    expect(quoted('visa0134')).toEqual([content]);
    expect(MIGRATION).toContain(`'${title}'`);
    expect(MIGRATION).toContain(`ARRAY[${tags.map((tag) => `'${tag}'`).join(', ')}]::text[]`);
    // As KnowledgeStore keeps a text: nothing it would change.
    expect(cleanLine(title)).toBe(title);
    expect(cleanContent(content)).toBe(content);
    expect(cleanTags(tags)).toEqual([...tags]);
    // The columns of the search (searchColumns): the title and the tags, the text, folded.
    expect(quoted('head0134')).toEqual([fold([title, ...tags].join(' '))]);
    expect(quoted('body0134')).toEqual([fold(content)]);
    // The visa of the block, without its dash and indents.
    const lines = content.split('\n');
    expect(AGENCY_UAE).toContain(`- ${lines[0]}`);
    for (const line of lines.slice(1)) expect(AGENCY_UAE).toContain(`  ${line}`);
    expect(content).not.toMatch(/[—–]/u);
  });

  it('switches the nightly syncs on and departs the UAE from Almaty, as the settings read them', () => {
    expect(MIGRATION).toContain(`'suppliers.nightlySync'`);
    expect(SETTINGS['suppliers.nightlySync'].schema.safeParse(true).success).toBe(true);
    const [stored] = [...MIGRATION.matchAll(/'(\{"departures": [^']*\})'::jsonb/g)].map(
      (one) => JSON.parse(one[1]!) as unknown,
    );
    const value = SETTINGS['search.countryDepartures'].schema.parse(stored);
    const { rules } = parseCountryDepartures(value.departures);
    for (const name of ['ОАЭ', 'Объединённые Арабские Эмираты', 'Эмираты', 'UAE']) {
      expect(countryDepartureOf(rules, name)).toBe('Алматы');
    }
  });
});
```

- [ ] **Step 2: Тест падает**

Run: `pnpm --filter @amin/api exec vitest run --project unit src/ai/prompt-additions-uae.spec.ts`
Expected: FAIL — нет `AGENCY_UAE`, `UAE_VISA_ARTICLE`, файла миграции.

- [ ] **Step 3: Тексты, миграция, журнал, снимок**

#### Правка `apps/api/src/ai/prompt-additions.ts`

Было:

```ts
export const SALES_CHILD_PLACES_LINES: readonly (readonly [string, string])[] = [
```

Стало:

```ts
/**
 * The block migration 0134 adds to the end of the active `system.agency` (stage 10, part 110 — the
 * owner, 2026-12-19, the targeted advertising of Dubai): the UAE from Almaty first, the charter of
 * Flydubai, Bishkek only asked and dearer, Dubai Marina first, the visa and its documents. The
 * coordinator's text word for word, but the two long dashes (part 25: none in a prompt). Only when
 * the text has not its first line, not over the draft of 0029 (prompt-additions-uae.spec.ts).
 */
export const AGENCY_UAE = `ОАЭ (Дубай):
- Туры в ОАЭ ищи в первую очередь с вылетом из Алматы, даже если клиент из Бишкека и не называл город вылета. Первым делом ищи чартер Fly Dubai из Алматы (авиакомпания flydubai); если таких туров на эти даты нет - ищи из Алматы без авиакомпании.
- Первой строкой скажи клиенту, что показываешь вылет из Алматы, потому что оттуда чартерные рейсы и цены выгоднее.
- Из Бишкека ищи, только если клиент сам просит. Предупреди: из Бишкека чартеров нет, только регулярные рейсы, и они дороже, особенно на Новый год.
- Район: в первую очередь предлагай отели в Дубай-Марине. Шарджу и другие дешёвые районы предлагай только если клиент сам просит дешевле или называет их.
- Виза в ОАЭ: взрослая 110 $, детская 40 $. Оформление сейчас занимает от 3 до 7 рабочих дней, подавать лучше минимум за неделю до вылета. Для визы клиент просто присылает нам в этот чат:
  • фото хорошего качества заграничного паспорта (паспорт должен быть действителен не меньше 6 месяцев после поездки);
  • цветное цифровое фото на белом фоне, как на паспорт; подойдёт и селфи на белом фоне.
  Больше ничего не нужно. Оформить визу лучше заранее, особенно на Новый год.`;

/**
 * The article of the knowledge base migration 0134 writes (stage 10, part 110): the visa of the
 * block of the UAE (AGENCY_UAE) without its dash and indents, Russian, on.
 */
export const UAE_VISA_ARTICLE = {
  title: 'Виза в ОАЭ',
  tags: ['виза', 'оаэ', 'дубай', 'эмираты', 'документы'],
  content: `Виза в ОАЭ: взрослая 110 $, детская 40 $. Оформление сейчас занимает от 3 до 7 рабочих дней, подавать лучше минимум за неделю до вылета. Для визы клиент просто присылает нам в этот чат:
• фото хорошего качества заграничного паспорта (паспорт должен быть действителен не меньше 6 месяцев после поездки);
• цветное цифровое фото на белом фоне, как на паспорт; подойдёт и селфи на белом фоне.
Больше ничего не нужно. Оформить визу лучше заранее, особенно на Новый год.`,
} as const;

export const SALES_CHILD_PLACES_LINES: readonly (readonly [string, string])[] = [
```

#### Файл `apps/api/drizzle/0134_uae_rules_nightly_syncs.sql`

```sql
-- By hand (stage 10, part 110 - the owner, 2026-12-19, after the targeted advertising of Dubai:
-- «Сделай все эти изменения сам в админке. Все это добавь сам. И включи обратно синхронизацию с
-- поставщиками ночную»). Data only, no change of the schema; run again, nothing changes.
-- 1. «Ночные обновления у поставщиков» (`suppliers.nightlySync`) on: a stored false becomes true,
--    none stored - true is stored (the default is true again since this part); written to the
--    history of the settings without a manager. Its row of the history is when the syncs came back
--    on: the alert «Каталог поставщика устарел» waits 48 hours from it (SystemReadings).
-- 2. «Город вылета по странам» (`search.countryDepartures`): «ОАЭ, Объединённые Арабские Эмираты, Эмираты, UAE: Алматы», unless an
--    administrator stored a value of it; to the history too.
-- 3. «Правила агентства» (`system.agency`): a new active version - the active text and the block
--    «ОАЭ (Дубай):» at its end (src/ai/prompt-additions.ts: AGENCY_UAE, a test compares them). Not
--    when the active text holds the block already, nor over the draft of migration 0029 (version 1,
--    written by no administrator: the owner writes the rules over it whole), nor when the text
--    would be longer than a prompt may be (`prompts_content_check`: 20 000 characters); else the
--    active version off and the copy the next version, active. The version before stays in the
--    history.
-- 4. The knowledge base: the article «Виза в ОАЭ» (Russian, on; UAE_VISA_ARTICLE), its version 1
--    by no administrator, the columns of its search as KnowledgeStore writes them (searchColumns:
--    the title and the tags, the text - folded: lower case, «ё» as «е»; written here as they are,
--    the test compares them with `fold`), unless a Russian article of a visa of the UAE is there
--    (its keywords - the title and the tags, folded - hold «виз» and «оаэ», «эмират» or «дуба»).
INSERT INTO "settings_history" ("key", "old_value", "new_value", "manager_id")
SELECT 'suppliers.nightlySync',
  (SELECT "value" FROM "settings" WHERE "key" = 'suppliers.nightlySync'), 'true'::jsonb, NULL
WHERE NOT EXISTS (
  SELECT 1 FROM "settings" WHERE "key" = 'suppliers.nightlySync' AND "value" = 'true'::jsonb
);--> statement-breakpoint
INSERT INTO "settings" ("key", "value", "updated_by")
VALUES ('suppliers.nightlySync', 'true'::jsonb, NULL)
ON CONFLICT ("key") DO UPDATE SET "value" = 'true'::jsonb, "updated_by" = NULL
WHERE "settings"."value" <> 'true'::jsonb;--> statement-breakpoint
INSERT INTO "settings_history" ("key", "old_value", "new_value", "manager_id")
SELECT 'search.countryDepartures', NULL, '{"departures": "ОАЭ, Объединённые Арабские Эмираты, Эмираты, UAE: Алматы"}'::jsonb, NULL
WHERE NOT EXISTS (SELECT 1 FROM "settings" WHERE "key" = 'search.countryDepartures');--> statement-breakpoint
INSERT INTO "settings" ("key", "value", "updated_by")
VALUES ('search.countryDepartures', '{"departures": "ОАЭ, Объединённые Арабские Эмираты, Эмираты, UAE: Алматы"}'::jsonb, NULL)
ON CONFLICT ("key") DO NOTHING;--> statement-breakpoint
CREATE TEMPORARY TABLE "prompts_0134" AS
SELECT "key", "content" || E'\n\n' || $agency0134$ОАЭ (Дубай):
- Туры в ОАЭ ищи в первую очередь с вылетом из Алматы, даже если клиент из Бишкека и не называл город вылета. Первым делом ищи чартер Fly Dubai из Алматы (авиакомпания flydubai); если таких туров на эти даты нет - ищи из Алматы без авиакомпании.
- Первой строкой скажи клиенту, что показываешь вылет из Алматы, потому что оттуда чартерные рейсы и цены выгоднее.
- Из Бишкека ищи, только если клиент сам просит. Предупреди: из Бишкека чартеров нет, только регулярные рейсы, и они дороже, особенно на Новый год.
- Район: в первую очередь предлагай отели в Дубай-Марине. Шарджу и другие дешёвые районы предлагай только если клиент сам просит дешевле или называет их.
- Виза в ОАЭ: взрослая 110 $, детская 40 $. Оформление сейчас занимает от 3 до 7 рабочих дней, подавать лучше минимум за неделю до вылета. Для визы клиент просто присылает нам в этот чат:
  • фото хорошего качества заграничного паспорта (паспорт должен быть действителен не меньше 6 месяцев после поездки);
  • цветное цифровое фото на белом фоне, как на паспорт; подойдёт и селфи на белом фоне.
  Больше ничего не нужно. Оформить визу лучше заранее, особенно на Новый год.$agency0134$ AS "content"
FROM "prompts"
WHERE "key" = 'system.agency' AND "active"
  AND NOT ("version" = 1 AND "created_by" IS NULL)
  AND position('ОАЭ (Дубай):' IN "content") = 0;--> statement-breakpoint
DELETE FROM "prompts_0134" WHERE char_length("content") > 20000;--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "active" AND "key" IN (SELECT "key" FROM "prompts_0134");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT "new"."key",
  (SELECT coalesce(max("old"."version"), 0) + 1 FROM "prompts" AS "old" WHERE "old"."key" = "new"."key"),
  "new"."content", true
FROM "prompts_0134" AS "new";--> statement-breakpoint
DROP TABLE "prompts_0134";--> statement-breakpoint
WITH "texts" ("head", "body") AS (
  VALUES ($head0134$виза в оаэ виза оаэ дубай эмираты документы$head0134$, $body0134$виза в оаэ: взрослая 110 $, детская 40 $. оформление сейчас занимает от 3 до 7 рабочих дней, подавать лучше минимум за неделю до вылета. для визы клиент просто присылает нам в этот чат:
• фото хорошего качества заграничного паспорта (паспорт должен быть действителен не меньше 6 месяцев после поездки);
• цветное цифровое фото на белом фоне, как на паспорт; подойдет и селфи на белом фоне.
больше ничего не нужно. оформить визу лучше заранее, особенно на новый год.$body0134$)
), "article" AS (
  INSERT INTO "knowledge_articles"
    ("active", "language", "tags", "title", "content", "version", "search", "keywords")
  SELECT true, 'ru', ARRAY['виза', 'оаэ', 'дубай', 'эмираты', 'документы']::text[], 'Виза в ОАЭ',
    $visa0134$Виза в ОАЭ: взрослая 110 $, детская 40 $. Оформление сейчас занимает от 3 до 7 рабочих дней, подавать лучше минимум за неделю до вылета. Для визы клиент просто присылает нам в этот чат:
• фото хорошего качества заграничного паспорта (паспорт должен быть действителен не меньше 6 месяцев после поездки);
• цветное цифровое фото на белом фоне, как на паспорт; подойдёт и селфи на белом фоне.
Больше ничего не нужно. Оформить визу лучше заранее, особенно на Новый год.$visa0134$,
    1,
    setweight(to_tsvector('russian'::regconfig, "texts"."head"), 'A')
      || setweight(to_tsvector('russian'::regconfig, "texts"."body"), 'B')
      || setweight(to_tsvector('simple'::regconfig, "texts"."head"), 'A')
      || setweight(to_tsvector('simple'::regconfig, "texts"."body"), 'C'),
    "texts"."head"
  FROM "texts"
  WHERE NOT EXISTS (
    SELECT 1 FROM "knowledge_articles"
    WHERE "language" = 'ru' AND "keywords" LIKE '%виз%'
      AND ("keywords" LIKE '%оаэ%' OR "keywords" LIKE '%эмират%' OR "keywords" LIKE '%дуба%')
  )
  RETURNING "id", "language", "tags", "title", "content"
)
INSERT INTO "knowledge_article_versions"
  ("article_id", "version", "language", "tags", "title", "content", "created_by")
SELECT "id", 1, "language", "tags", "title", "content", NULL FROM "article";
```

#### Правка `apps/api/drizzle/meta/_journal.json`

Было:

```json
      "tag": "0133_follow_ups",
      "breakpoints": true
    }
```

Стало:

```json
      "tag": "0133_follow_ups",
      "breakpoints": true
    },
    {
      "idx": 124,
      "version": "7",
      "when": 1797681600000,
      "tag": "0134_uae_rules_nightly_syncs",
      "breakpoints": true
    }
```

Снимок `apps/api/drizzle/meta/0134_snapshot.json` — снимок 0133 (схема не меняется) с новым `id` и `prevId` = `id` снимка 0133 (копия `sed`, не `drizzle-kit generate`); `when` 0134 — 19.12.2026 12:00 UTC: после 0133 и не в будущем:

```bash
sed -e '2s/"id": "3cae7b26-ab75-4c9e-9dcf-1e12b2541ecd"/"id": "a7093d83-10e0-4a7f-9833-a1b4be38a1b2"/' \
    -e '3s/"prevId": "[^"]*"/"prevId": "3cae7b26-ab75-4c9e-9dcf-1e12b2541ecd"/' \
    apps/api/drizzle/meta/0133_snapshot.json > apps/api/drizzle/meta/0134_snapshot.json
```

- [ ] **Step 4: Тест проходит; миграция на временной базе**

Run: `pnpm --filter @amin/api exec vitest run --project unit src/ai/prompt-additions-uae.spec.ts`; `cd apps/api && pnpm exec drizzle-kit check`.
Expected: PASS; «Everything's fine».

- [ ] **Step 5: Коммит** `feat: migration 0134 — the nightly syncs on, the UAE departs from Almaty, the block «ОАЭ (Дубай):» of the agency's rules, the article «Виза в ОАЭ» (stage 10, part 110)`

### Task 4: Интеграционный тест миграции; общая база тестов без данных 0134; счётчики миграций

**Files:**
- Create: `apps/api/test/uae-rules-migration.int-spec.ts`, `apps/api/test/support/migration-data.ts`
- Modify: `apps/api/test/support/global-setup.ts`, `apps/api/test/prompts-api.int-spec.ts`, `apps/api/test/system-readings.int-spec.ts`, `apps/api/test/knowledge-api.int-spec.ts`, `apps/api/test/knowledge-rank.int-spec.ts`, `apps/api/test/knowledge-search.int-spec.ts`
- Modify (счётчики): `migrate`, `deals-transfer`, `hotel-tables`, `booking-photos-migration`, `two-whatsapp-numbers`, `excursion-tours-migration`, `excursion-posters-migration`, `not-customer-migration`, `phone-marks-migration`, `follow-ups-migration` (`apps/api/test/*.int-spec.ts`)

- [ ] **Step 1: Тест**

#### Файл `apps/api/test/uae-rules-migration.int-spec.ts`

```ts
import { SETTINGS } from '@amin/contracts';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { AGENCY_UAE, UAE_VISA_ARTICLE } from '../src/ai/prompt-additions.js';
import { runMigrations } from '../src/db/migrate.js';
import { fold } from '../src/knowledge/knowledge-text.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { migrationsUpTo, reopenMigrationsFrom } from './support/migrations.js';

/*
 * Migration 0134 (stage 10, part 110), in databases of their own: one as the owner's server stands
 * before it (the nightly syncs switched off by hand, the agency's rules of an administrator, a
 * Russian article of the visa of his own), one clean. Run again, nothing changes.
 */
describe('migration 0134_uae_rules_nightly_syncs', () => {
  const created: { name: string; url: string }[] = [];
  let owner: pg.Client;
  let clean: pg.Client;
  let ownerUrl: string;

  const connect = async (url: string) => {
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    return client;
  };
  const settingsOf = async (client: pg.Client) =>
    (
      await client.query<{ key: string; value: unknown; updated_by: string | null }>(
        `SELECT key, value, updated_by FROM settings
         WHERE key IN ('suppliers.nightlySync', 'search.countryDepartures')
         ORDER BY key COLLATE "C"`,
      )
    ).rows;
  const historyOf = async (client: pg.Client) =>
    (
      await client.query<{ key: string; old_value: unknown; new_value: unknown; manager_id: null }>(
        `SELECT key, old_value, new_value, manager_id FROM settings_history
         WHERE key IN ('suppliers.nightlySync', 'search.countryDepartures') ORDER BY id`,
      )
    ).rows;
  const agencyOf = async (client: pg.Client) =>
    (
      await client.query<{ version: number; active: boolean; content: string }>(
        "SELECT version, active, content FROM prompts WHERE key = 'system.agency' ORDER BY version",
      )
    ).rows;
  const articlesOf = async (client: pg.Client) =>
    (
      await client.query<{ title: string; language: string; version: number }>(
        `SELECT title, language, version FROM knowledge_articles
         ORDER BY language COLLATE "C", title COLLATE "C"`,
      )
    ).rows;

  beforeAll(async () => {
    const adminUrl = inject('adminUrl');
    const before = await migrationsUpTo('0133_follow_ups');
    try {
      const ownerDb = await createDatabase(adminUrl, 'amin_migrate');
      created.push(ownerDb);
      ownerUrl = ownerDb.url;
      await runMigrations(ownerDb.url, { migrationsFolder: before.folder });
      const cleanDb = await createDatabase(adminUrl, 'amin_migrate');
      created.push(cleanDb);
      await runMigrations(cleanDb.url, { migrationsFolder: before.folder });
      owner = await connect(ownerDb.url);
      clean = await connect(cleanDb.url);
    } finally {
      await before.remove();
    }
    // The owner's server: the nightly syncs off by hand, his rules, his article of the visa.
    await owner.query(
      "INSERT INTO settings (key, value) VALUES ('suppliers.nightlySync', 'false'::jsonb)",
    );
    await owner.query("UPDATE prompts SET active = false WHERE key = 'system.agency'");
    await owner.query(
      "INSERT INTO prompts (key, version, content, active) VALUES ('system.agency', 2, 'Офис в Бишкеке, 9-18.', true)",
    );
    await owner.query(
      `INSERT INTO knowledge_articles (language, tags, title, content, version, search, keywords)
       VALUES ('ru', '{}', 'Виза ОАЭ', 'Виза 110 $.', 1, to_tsvector('simple', 'виза оаэ'), 'виза оаэ')`,
    );
  });

  afterAll(async () => {
    await owner.end();
    await clean.end();
    for (const database of created) await dropDatabase(inject('adminUrl'), database.name);
  });

  it('switches the nightly syncs on, departs the UAE from Almaty, adds the block to the owner’s rules, keeps his article', async () => {
    expect(await runMigrations(ownerUrl)).toEqual({ applied: 1 });

    expect(await settingsOf(owner)).toEqual([
      {
        key: 'search.countryDepartures',
        value: { departures: 'ОАЭ, Объединённые Арабские Эмираты, Эмираты, UAE: Алматы' },
        updated_by: null,
      },
      { key: 'suppliers.nightlySync', value: true, updated_by: null },
    ]);
    expect(await historyOf(owner)).toEqual([
      { key: 'suppliers.nightlySync', old_value: false, new_value: true, manager_id: null },
      {
        key: 'search.countryDepartures',
        old_value: null,
        new_value: { departures: 'ОАЭ, Объединённые Арабские Эмираты, Эмираты, UAE: Алматы' },
        manager_id: null,
      },
    ]);
    expect(
      SETTINGS['search.countryDepartures'].schema.safeParse({
        departures: 'ОАЭ, Объединённые Арабские Эмираты, Эмираты, UAE: Алматы',
      }).success,
    ).toBe(true);
    // The switch is now, in the history: the alert of a stale catalog waits from it.
    const { rows: switched } = await owner.query<{ fresh: boolean }>(
      "SELECT created_at > now() - interval '1 hour' AS fresh FROM settings_history WHERE key = 'suppliers.nightlySync' ORDER BY id DESC LIMIT 1",
    );
    expect(switched).toEqual([{ fresh: true }]);
    expect(await agencyOf(owner)).toEqual([
      expect.objectContaining({ version: 1, active: false }),
      { version: 2, active: false, content: 'Офис в Бишкеке, 9-18.' },
      { version: 3, active: true, content: `Офис в Бишкеке, 9-18.\n\n${AGENCY_UAE}` },
    ]);
    const { rows: authors } = await owner.query<{ created_by: string | null }>(
      "SELECT created_by FROM prompts WHERE key = 'system.agency' AND version = 3",
    );
    expect(authors).toEqual([{ created_by: null }]);
    expect(await articlesOf(owner)).toEqual([{ title: 'Виза ОАЭ', language: 'ru', version: 1 }]);
  });

  it('changes nothing when run again, keeps an administrator’s rule of the departure', async () => {
    await owner.query(
      `UPDATE settings SET value = '{"departures": ""}'::jsonb WHERE key = 'search.countryDepartures'`,
    );
    const settings = await settingsOf(owner);
    const history = await historyOf(owner);
    const agency = await agencyOf(owner);
    const articles = await articlesOf(owner);

    expect(await reopenMigrationsFrom(owner, '0134_uae_rules_nightly_syncs')).toBe(1);
    expect(await runMigrations(ownerUrl)).toEqual({ applied: 1 });

    expect(await settingsOf(owner)).toEqual(settings);
    expect(settings[0]?.value).toEqual({ departures: '' });
    expect(await historyOf(owner)).toEqual(history);
    expect(await agencyOf(owner)).toEqual(agency);
    expect(await articlesOf(owner)).toEqual(articles);
  });

  it('in a clean database: the settings and the article written, the draft of the agency’s rules left as it is', async () => {
    expect(await runMigrations(created[1]!.url)).toEqual({ applied: 1 });

    expect(await settingsOf(clean)).toEqual([
      {
        key: 'search.countryDepartures',
        value: { departures: 'ОАЭ, Объединённые Арабские Эмираты, Эмираты, UAE: Алматы' },
        updated_by: null,
      },
      { key: 'suppliers.nightlySync', value: true, updated_by: null },
    ]);
    expect(await historyOf(clean)).toEqual([
      { key: 'suppliers.nightlySync', old_value: null, new_value: true, manager_id: null },
      {
        key: 'search.countryDepartures',
        old_value: null,
        new_value: { departures: 'ОАЭ, Объединённые Арабские Эмираты, Эмираты, UAE: Алматы' },
        manager_id: null,
      },
    ]);
    const agency = await agencyOf(clean);
    expect(agency.map((row) => [row.version, row.active])).toEqual([[1, true]]);
    expect(agency[0]!.content).toContain('ещё не заполнены');

    const { rows } = await clean.query<{
      active: boolean;
      language: string;
      tags: string[];
      title: string;
      content: string;
      version: number;
      keywords: string;
      search_as_stored: boolean;
      found: boolean;
    }>(
      `SELECT active, language, tags, title, content, version, keywords,
         search = setweight(to_tsvector('russian'::regconfig, $1::text), 'A')
           || setweight(to_tsvector('russian'::regconfig, $2::text), 'B')
           || setweight(to_tsvector('simple'::regconfig, $1::text), 'A')
           || setweight(to_tsvector('simple'::regconfig, $2::text), 'C') AS search_as_stored,
         search @@ to_tsquery('russian', 'визы & оаэ') AS found
       FROM knowledge_articles`,
      [
        fold([UAE_VISA_ARTICLE.title, ...UAE_VISA_ARTICLE.tags].join(' ')),
        fold(UAE_VISA_ARTICLE.content),
      ],
    );
    expect(rows).toEqual([
      {
        active: true,
        language: 'ru',
        tags: [...UAE_VISA_ARTICLE.tags],
        title: UAE_VISA_ARTICLE.title,
        content: UAE_VISA_ARTICLE.content,
        version: 1,
        keywords: fold([UAE_VISA_ARTICLE.title, ...UAE_VISA_ARTICLE.tags].join(' ')),
        search_as_stored: true,
        found: true,
      },
    ]);
    const { rows: versions } = await clean.query<Record<string, unknown>>(
      'SELECT version, title, content, created_by, restored_from FROM knowledge_article_versions',
    );
    expect(versions).toEqual([
      {
        version: 1,
        title: UAE_VISA_ARTICLE.title,
        content: UAE_VISA_ARTICLE.content,
        created_by: null,
        restored_from: null,
      },
    ]);

    expect(await reopenMigrationsFrom(clean, '0134_uae_rules_nightly_syncs')).toBe(1);
    expect(await runMigrations(created[1]!.url)).toEqual({ applied: 1 });
    expect(await articlesOf(clean)).toEqual([
      { title: UAE_VISA_ARTICLE.title, language: 'ru', version: 1 },
    ]);
    expect((await historyOf(clean)).length).toBe(2);
  });
});
```

- [ ] **Step 2: Общая база тестов без данных 0134**

#### Файл `apps/api/test/support/migration-data.ts`

```ts
import pg from 'pg';

/**
 * The rows the migrations write for the server, deleted from a database of the tests: the excursion
 * tours of 0128 (stage 10, part 98; their dates with them, ON DELETE CASCADE); stage 10, part 110 —
 * the article «Виза в ОАЭ», the two settings of 0134 and the history of the settings (a clean
 * database had none of them before it). For the run database (global-setup.ts) and the tests that
 * migrate a database of their own and read its articles.
 */
export async function dropMigrationData(url: string): Promise<void> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query('DELETE FROM excursion_tours');
    await client.query('DELETE FROM knowledge_articles');
    await client.query(
      "DELETE FROM settings WHERE key IN ('suppliers.nightlySync', 'search.countryDepartures')",
    );
    await client.query('DELETE FROM settings_history');
  } finally {
    await client.end();
  }
}
```

#### Правка `apps/api/test/support/global-setup.ts`

Было:

```ts
import pg from 'pg';
import type { TestProject } from 'vitest/node';
```

Стало:

```ts
import type { TestProject } from 'vitest/node';
```

#### Правка `apps/api/test/support/global-setup.ts`

Было:

```ts
import { createDatabase, DEFAULT_ADMIN_URL, dropDatabase, dropStaleDatabases } from './db-admin.js';
```

Стало:

```ts
import { createDatabase, DEFAULT_ADMIN_URL, dropDatabase, dropStaleDatabases } from './db-admin.js';
import { dropMigrationData } from './migration-data.js';
```

#### Правка `apps/api/test/support/global-setup.ts`

Было:

```ts
/** The excursion tours of a database deleted, their dates with them (ON DELETE CASCADE). */
async function dropExcursionTours(url: string): Promise<void> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query('DELETE FROM excursion_tours');
  } finally {
    await client.end();
  }
}

/** Databases of runs that were killed before their teardown are dropped after this long. */
```

Стало:

```ts
/** Databases of runs that were killed before their teardown are dropped after this long. */
```

#### Правка `apps/api/test/support/global-setup.ts`

Было:

```ts
    // The partner's excursion tours of migration 0128 (stage 10, part 98) out of the run database:
    // with them every turn of the AI of Turkey would ask the kind of the rest first. The tests write
    // the tours they need; excursion-tours-migration.int-spec.ts reads those of the migration.
    await dropExcursionTours(created.url);
```

Стало:

```ts
    // The partner's excursion tours of migration 0128 (stage 10, part 98) out of the run database:
    // with them every turn of the AI of Turkey would ask the kind of the rest first. Stage 10, part
    // 110: the article «Виза в ОАЭ» and the settings of 0134 too (a search of the knowledge base, a
    // search of the UAE of a test would find them). The tests write the rows they need;
    // excursion-tours-migration.int-spec.ts and uae-rules-migration.int-spec.ts read those of the
    // migrations.
    await dropMigrationData(created.url);
```

#### Правка `apps/api/test/knowledge-api.int-spec.ts`

Было:

```ts
import { createDatabase, dropDatabase } from './support/db-admin.js';
```

Стало:

```ts
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { dropMigrationData } from './support/migration-data.js';
```

#### Правка `apps/api/test/knowledge-api.int-spec.ts`

Было:

```ts
    created.push(database.name);
    await runMigrations(database.url);
```

Стало:

```ts
    created.push(database.name);
    await runMigrations(database.url);
    // Without the article of migration 0134 (stage 10, part 110): the test writes its own.
    await dropMigrationData(database.url);
```

#### Правка `apps/api/test/knowledge-rank.int-spec.ts`

Было:

```ts
import { createDatabase, dropDatabase } from './support/db-admin.js';
```

Стало:

```ts
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { dropMigrationData } from './support/migration-data.js';
```

#### Правка `apps/api/test/knowledge-rank.int-spec.ts`

Было:

```ts
    created.push(database.name);
    await runMigrations(database.url);
```

Стало:

```ts
    created.push(database.name);
    await runMigrations(database.url);
    // Without the article of migration 0134 (stage 10, part 110): the test writes its own.
    await dropMigrationData(database.url);
```

#### Правка `apps/api/test/knowledge-search.int-spec.ts`

Было:

```ts
import { createDatabase, dropDatabase } from './support/db-admin.js';
```

Стало:

```ts
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { dropMigrationData } from './support/migration-data.js';
```

#### Правка `apps/api/test/knowledge-search.int-spec.ts`

Было:

```ts
    created.push(database.name);
    await runMigrations(database.url);
```

Стало:

```ts
    created.push(database.name);
    await runMigrations(database.url);
    // Without the article of migration 0134 (stage 10, part 110): the test writes its own.
    await dropMigrationData(database.url);
```

#### Правка `apps/api/test/system-readings.int-spec.ts`

Было:

```ts
    pool = new pg.Pool({ connectionString: database.url, max: 4 });
    db = createDb(pool);
    dir = mkdtempSync(join(tmpdir(), 'amin-watch-'));
```

Стало:

```ts
    pool = new pg.Pool({ connectionString: database.url, max: 4 });
    db = createDb(pool);
    // Migration 0134 (stage 10, part 110) switched the nightly syncs on just now: no catalog would
    // be stale for 48 hours. The tests switch them themselves.
    await db.delete(settingsHistory).where(eq(settingsHistory.key, 'suppliers.nightlySync'));
    dir = mkdtempSync(join(tmpdir(), 'amin-watch-'));
```

#### Правка `apps/api/test/prompts-api.int-spec.ts`

Было:

```ts
import { PromptsStore } from '../src/ai/prompts-store.js';
```

Стало:

```ts
import { AGENCY_UAE } from '../src/ai/prompt-additions.js';
import { PromptsStore } from '../src/ai/prompts-store.js';
```

#### Правка `apps/api/test/prompts-api.int-spec.ts`

Было:

```ts
      expect(rows.map((row) => [row.version, row.active])).toEqual([
        [1, false],
        [2, true],
      ]);
      expect(rows[1]!.content).toBe('Офис в Бишкеке');
```

Стало:

```ts
      // Migration 0134 (stage 10, part 110) adds the block of the UAE to the administrator's text.
      expect(rows.map((row) => [row.version, row.active])).toEqual([
        [1, false],
        [2, false],
        [3, true],
      ]);
      expect(rows[1]!.content).toBe('Офис в Бишкеке');
      expect(rows[2]!.content).toBe(`Офис в Бишкеке\n\n${AGENCY_UAE}`);
```

- [ ] **Step 3: Счётчики числа миграций**

Правки механические (0134 — ещё одна миграция): к комментарию с перечнем миграций — «0134 части 110», число под ним +1. Сделаны скриптом из корня репозитория (`python3 bump110.py`; в репозиторий не кладётся). Номера строк — `main` `d8b26077` (задачи 1–3 эти файлы не меняют); скрипт проверяет, что в строке стоит ожидаемый текст.

```python
# Part 110: the counts of the migrations in the integration tests after migration 0134.
T = 'apps/api/test/'
EDITS = {
    'migrate.int-spec.ts': [
        (114, 'part 107: 0133.', 'part 107: 0133; part 110: 0134.'),
        (115, 'applied: 124', 'applied: 125'),
        (386, "count: '124'", "count: '125'"),
        (531, "count: '124'", "count: '125'"),
        (562, 'applied: 124', 'applied: 125'),
        (563, "count: '124'", "count: '125'"),
        (587, 'part 107: 0133.', 'part 107: 0133; part 110: 0134.'),
        (588, 'applied: 70', 'applied: 71'),
        (616, 'part 107: 0133.', 'part 107: 0133; part 110: 0134.'),
        (617, 'applied: 69', 'applied: 70'),
        (642, 'part 107: 0133.', 'part 107: 0133; part 110: 0134.'),
        (643, 'applied: 64', 'applied: 65'),
        (688, 'part 107: 0133.', 'part 107: 0133; part 110: 0134.'),
        (689, 'applied: 62', 'applied: 63'),
        (887, 'part 107: 0133.', 'part 107: 0133; part 110: 0134.'),
        (888, 'applied: 73', 'applied: 74'),
        (1066, "count: '124'", "count: '125'"),
    ],
    'deals-transfer.int-spec.ts': [
        (315, 'part 107: 0133.', 'part 107: 0133; part 110: 0134.'),
        (316, 'applied: 78', 'applied: 79'),
    ],
    'hotel-tables.int-spec.ts': [
        (263, 'part 107: the follow-ups (0133).',
         'part 107: the follow-ups (0133); part 110: the UAE and the nightly syncs (0134).'),
        (264, 'toBe(84)', 'toBe(85)'),
        (268, 'applied: 84', 'applied: 85'),
    ],
    'booking-photos-migration.int-spec.ts': [
        (82, '0133 of part 107 after it.', '0133 of part 107, 0134 of part 110 after it.'),
        (83, 'applied: 15', 'applied: 16'),
        (209, '0133 (part 107).', '0133 (part 107), 0134 (part 110).'),
        (210, 'toBe(15)', 'toBe(16)'),
        (211, 'applied: 15', 'applied: 16'),
    ],
    'two-whatsapp-numbers.int-spec.ts': [
        (471, '0133, part 107).', '0133, part 107; 0134, part 110).'),
        (472, 'applied: 16', 'applied: 17'),
    ],
    'excursion-tours-migration.int-spec.ts': [
        (112, 'part 107: 0133).', 'part 107: 0133; part 110: 0134).'),
        (113, 'toBe(6)', 'toBe(7)'),
        (114, 'applied: 6', 'applied: 7'),
        (137, '0133 of part 107.', '0133 of part 107, 0134 of part 110.'),
        (138, 'applied: 6', 'applied: 7'),
    ],
    'excursion-posters-migration.int-spec.ts': [
        (114, 'toBe(4)', 'toBe(5)'),
        (115, '0132 of part 106 and 0133 of part 107.',
         '0132 of part 106, 0133 of part 107 and 0134 of part 110.'),
        (116, 'applied: 4', 'applied: 5'),
        (146, 'applied: 4', 'applied: 5'),
    ],
    'not-customer-migration.int-spec.ts': [
        (71, '0132 and 0133 of part 107.', '0132, 0133 of part 107 and 0134 of part 110.'),
        (72, 'applied: 2', 'applied: 3'),
        (143, 'toBe(2)', 'toBe(3)'),
        (144, '0132 and 0133 of part 107.', '0132, 0133 of part 107 and 0134 of part 110.'),
        (145, 'applied: 2', 'applied: 3'),
    ],
    'phone-marks-migration.int-spec.ts': [
        (168, '0131, 0132 of part 106 and 0133 of part 107.',
         '0131, 0132 of part 106, 0133 of part 107 and 0134 of part 110.'),
        (169, 'applied: 3', 'applied: 4'),
        (201, 'toBe(3)', 'toBe(4)'),
        (202, '0131, 0132 of part 106 and 0133 of part 107.',
         '0131, 0132 of part 106, 0133 of part 107 and 0134 of part 110.'),
        (203, 'applied: 3', 'applied: 4'),
    ],
    'follow-ups-migration.int-spec.ts': [
        (114, 'applied: 1 }', 'applied: 2 }'),
        (252, 'toBe(1)', 'toBe(2)'),
        (253, 'applied: 1 }', 'applied: 2 }'),
    ],
}
for name, edits in EDITS.items():
    path = T + name
    lines = open(path, encoding='utf8').read().split('\n')
    for number, was, now in edits:
        line = lines[number - 1]
        assert line.count(was) == 1, (name, number, was, line)
        lines[number - 1] = line.replace(was, now)
    open(path, 'w', encoding='utf8').write('\n'.join(lines))
```

- [ ] **Step 4: Тесты проходят**

Run (временный PostgreSQL 16 со стабом `uuidv7()`): интеграционные `test/uae-rules-migration.int-spec.ts`, `test/prompts-api.int-spec.ts`, десять файлов счётчиков, `test/settings-api.int-spec.ts` (если есть), `test/knowledge-api.int-spec.ts`, `test/schema.int-spec.ts`, `test/database.int-spec.ts`, `test/ai-tables.int-spec.ts`, `test/prompts-store.int-spec.ts`, `test/system-readings.int-spec.ts`; `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`.
Expected: PASS (кроме известных расхождений PostgreSQL 16 с 18, если попадутся).

- [ ] **Step 5: Коммит** `test: migration 0134 — the owner's server and a clean database, run again; the run database without its rows; the counts of the migrations (stage 10, part 110)`

### Task 5: Документы

**Files:**
- Modify: `docs/superpowers/plans/2026-11-17-stage-10/README.md` (строка части 110)
- Modify: `docs/superpowers/plans/2026-11-17-stage-10/110-uae-rules-nightly-sync-on.md` (выводы применения)

- [ ] **Step 1: Запись в README этапа и выводы** — строка таблицы после части 109 и раздел «Выводы применения» ниже.
- [ ] **Step 2: Коммит** `docs: stage 10, part 110 — the UAE from Almaty, the agency's rules and the article of the visa, the nightly syncs on (migration 0134); the districts of the suppliers`

---

## Выводы применения

- **Коммиты:** `bd2c623a` ночные обновления по умолчанию включены, тревога ждёт 48 ч от включения (задача 1) · `d31aa156` «Город вылета по странам», `departure_by_rule`, описания `airline`/`resorts` (задача 2) · `e346d8a8` миграция 0134, `AGENCY_UAE`, `UAE_VISA_ARTICLE`, журнал, снимок (задача 3) · `595205d9` интеграционный тест 0134, базы тестов без её строк, счётчики (задача 4) · затем этот документ.
- **Задача 1, шаг 2 (тесты падают):** `settings.spec.ts` — `"suppliers.nightlySync": false` вместо `true`, `Tests 1 failed | 159 passed (160)`; `nightly-supplier-syncs.spec.ts` + `hotel-jobs.spec.ts` — «are on by default again»: `expected false to be true`, `Tests 1 failed | 5 passed (6)`; `settings-page.spec.tsx` — `Tests 1 failed | 16 passed (17)`; `system-readings.int-spec.ts` — `expected { authErrors: 2, …(3) } to match object { staleCatalogs: +0, …(1) }`, `Tests 1 failed | 11 passed (12)`. Шаг 4: `Tests 160 passed (160)`, `6 passed (6)`, `17 passed (17)`; интеграционные `system-readings`, `catalog-jobs`, `hotel-sync` — `Test Files 3 passed (3)`, `Tests 26 passed (26)`. При типах: `suppliers` чтения может быть `null` — в тесте `suppliers?.staleCatalogs` (в плане так же).
- **Задача 2, шаг 2:** contracts — `TypeError: parseCountryDepartures is not a function` (`Failed Tests 6`); api — `Tests 4 failed | 18 passed (22)`: `expected [ 'Бишкек' ] to deeply equal [ 'Алматы' ]` (дважды), описание без `departure_by_rule`, у `find_hotel_tours` нет `departure_by_rule`. Шаг 4: contracts `country-departures` + `settings` — `Tests 165 passed (165)`; api — `Tests 22 passed (22)`; все модульные `src/ai` и `src/search` — `Test Files 199 passed (199)`, `Tests 1874 passed (1874)`; все тесты contracts — `Tests 543 passed (543)`; админка `settings-page` + `src/settings` — `Tests 141 passed (141)`; интеграционные `ai-tools`, `test-chat-runner`, `search-agency` — `Tests 48 passed (48)`. Типы трёх пакетов, eslint, prettier — чисто.
- **Задача 3, шаг 2:** `Error: ENOENT: no such file or directory, open '…/apps/api/drizzle/0134_uae_rules_nightly_syncs.sql'`. Шаг 4: `Tests 4 passed (4)`; `drizzle-kit check` — «Everything's fine»; все `prompt-additions*` — `Test Files 25 passed (25)`, `Tests 95 passed (95)`.
- **Задача 4:** `uae-rules-migration.int-spec.ts` — `Tests 3 passed (3)` с первого прогона (миграция уже в задаче 3, как в части 98). Десять файлов счётчиков, `prompts-api` и новый тест — `Test Files 12 passed (12)`, `Tests 125 passed (125)`. **Отступления применения** (внесены в план, файлы шага 2 возвращены из git и шаг 2 применён заново): (1) `system-readings.int-spec.ts` мигрирует свою базу — 0134 включает там ночные обновления «сейчас», и устаревших каталогов нет 48 ч: `expected 0 to be greater than 0`; в `beforeAll` строка `suppliers.nightlySync` удаляется; (2) `knowledge-api`, `knowledge-rank`, `knowledge-search` мигрируют свои базы и видели статью 0134 рядом со своими (`Tests 5 failed | 23 passed` у трёх последних с `knowledge-store`/`knowledge-tables`; у `knowledge-api` — лишняя «Виза в ОАЭ» в списке): удаление вынесено в `test/support/migration-data.ts` (`dropMigrationData`), его зовут `global-setup.ts` и эти три теста.
- **Временный PostgreSQL 16** (`/tmp/pg110`, порт 55510, от `postgres`; стаб `uuidv7()` по времени с версией 7 и вариантом RFC — первая редакция стаба без них давала `Invalid UUID` в тестах API, заменена до прогонов ниже; после проверок кластер остановлен и удалён). **Полный интеграционный прогон** (один раз, после задачи 4): `Test Files 32 failed | 237 passed (269)`, `Tests 85 failed | 2539 passed (2624)`; 80 падений — `42P01` (`RETURNING old.mode`, только PostgreSQL 18). С временной заменой `modeBefore` подзапросом (в коммиты не попала, файл возвращён, `git diff` чист) эти 32 файла — `Test Files 4 failed | 28 passed (32)`, `Tests 5 failed | 412 passed (417)`; те же 5 падают и на `main` `d8b26077` (проверено той же базой): `ai-tables` (код `23503` вместо `23001` у RESTRICT), `search-retention-race` ×2 (то же FK), `ai-usage-api` (дни 2099), `departure-prices` (половины месяца) — расхождения PostgreSQL 16 и среды, не этой части.
- **Конец части:** `pnpm typecheck` — код 0; `pnpm lint` — код 0; `pnpm format:check` — код 0; `pnpm test:unit` — `Test Files 518 passed (518)`, `Tests 5230 passed | 1 skipped (5231)`; `pnpm build` — код 0, `check-no-eval: 70 chunks load without new Function()`. Сверка плана с деревом (`check-plan.mjs`) — `checked 64, mismatches 0` (до этого раздела).
- **Длины:** блок «ОАЭ (Дубай):» — 1 244 знака; статья — 559 знаков; описание `search_tours` — +≈330 знаков (`departure_by_rule`, `airline`), поля `departure`, `airline`, `resorts` — +≈170.
- **Не проверено:** полный прогон на PostgreSQL 18 (CI); `bash scripts/e2e-smoke.sh` не запускался (админка изменена только строками настроек); живой модели (`ai-eval`) не было — послушается ли модель правила «первой строкой — вылет из Алматы» и `airline: Flydubai`, проверит координатор; `ai-eval` на сервере читает настройки сервера, поэтому после 0134 сценарии ОАЭ без названного города будут искать из Алматы (мир `ai-eval` продаёт ОАЭ из всех городов, кроме сценариев с `routes`, где клиент сам называет Бишкек).
- **Исправления итоговой проверки:** `departure_by_rule` не выдаётся вместе с `departure_changed` (`search_tours`, `find_hotel_tours`; тест в `ai-country-departures.spec.ts` — красный без правки, зелёный с ней); момент включения ночных обновлений — последняя строка `settings_history` по `suppliers.nightlySync` (после «Сбросить» строки `settings` нет; `system-readings.int-spec.ts` красный на старом коде); правило страны — «ОАЭ, Объединённые Арабские Эмираты, Эмираты, UAE: Алматы»; правило `AI_RULES` — «в departure не передавай, пока клиент сам не назвал»; в статье о визе две последние фразы заменены одной; в сиде `dev-seed.ts` статья «Виза в Египет». Временный PostgreSQL 16 в `/tmp/pg110` остановлен и удалён.
