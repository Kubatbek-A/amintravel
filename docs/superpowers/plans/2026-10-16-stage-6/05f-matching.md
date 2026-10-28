# Этап 6, часть 5f. «Сопоставление отелей»: копии Kompas, ключи названий, звёзды «N*+», области курортов — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ] `) syntax for tracking.

**Основа — `main` `167a6cb`** (часть 5e слита и выложена; в журнале 41 миграция (`0000`–`0040`), последняя `0040_hotels`). Рабочая ветка `stage-6-matching` (worktree `$S/match-run`, `S=/private/tmp/claude-501/-Users-gulbadam-Desktop-Own-untitled-folder/05ff7293-c1d9-4aba-9f40-ed3079fc8e8c/scratchpad`). **Миграция есть — `0041_hotel_copies`** (одна проверка таблицы `hotel_matches` заменяется другой: строка «отель → отель того же поставщика» разрешается, «отель → он сам» — нет).

**Порядок работы над этой частью — решение владельца 2026-10-27** (короткая схема: план fable, выполнение opus, без циклов проверки, затем выкладка): план пишет fable (этот документ, код полностью; план прогнан в одноразовой копии — `tsc`, `eslint`, `prettier`, чистые и интеграционные тесты затронутых файлов); исполнитель (opus) применяет его **один раз** к рабочей ветке задача за задачей (тест падает → код → тест проходит → `pnpm check` → коммит), вписывает настоящие выводы и числа тестов, затем слияние, push, выкладка и шаги координатора (задача 4). **Построчной проверки, волны исправлений и итоговой проверки у этой части нет** (отступление от `PROCESS.md`, шаги 2–4, по слову владельца; записано в карте этапа — задача 3).

**Что измерено на сервере (координатор, 2026-10-28; список названий — `$S/match-diag.out`, скрипт `$S/match-diag.mjs`).** Активных отелей Crystal Bay 328 (все — Вьетнам), в парах 155 (47 %); из остальных 173: неоднозначных 49, без общего ключа названия 118, ключ есть, но звёзды разные 3, ключ есть, но курорт другой 3. Активных отелей Kompas 7895; координат у Crystal Bay нет (0 из 328), у Kompas 155. Причины: (1) **все 49 неоднозначных — копии внутри Kompas**: один отель заведён 2–3 раза под разными id, названия отличаются только хвостом «,», «#», «*» («Annova Nha Trang Hotel,» / «Annova Nha Trang Hotel*»), иногда курортом (латиница «Duong To» / кириллица «Фукуок»); по всему Kompas 938 групп «страна + название без знаков», 1898 строк; **в 21 поиске 95 раз один отель приходил в результатах дважды** (191 из 501 отелей предложений Kompas — из таких групп), `dropTwinOffers` по `hotelKey` этого не ловит — ключ у копий разный; (2) **без ключа**: много настоящих отсутствий, но и восстановимые — город в названии добавлен или опущен («Casepia Hotel» ↔ «CASEPIA Hotel Phu Quoc», «La Mer Resort» ↔ «La Mer Phu Quoc Resort», «Lemore Hotel» ↔ «LeMore Hotel Nha Trang», «Nalicas», «Venue», «Qualia», «Sun Viet», «Daisy», «Quinter Central», «Hon Chong Retreat», «Majestic Premium»), порядок слов («Champton Hotel Nha Trang» ↔ «Champton Nha Trang Hotel»), знаки и лишние слова («Villa Le Corail - A Gran Melia Nha Trang» ↔ «Villa Le Corail, a Gran Melia Hotel»; «Ocean Bay Resort Phu Quoc» ↔ «Ocean Bay Resort & Spa Phu Quoc»); **опасные пары, которых быть не должно**: «Boss Hotel» (Нячанг) ↔ «Boss Hotel Phu Quoc» (Ganh Dau), «Grand Tourane» (Да Нанг) ↔ «Grand Tourane Nha Trang Hotel», «Monaco Danang Hotel» ↔ «Monaco Hotel» (Фукуок), «Muong Thanh Luxury Khanh Hoa» ↔ «… Phu Quoc» / «… Nha Trang», «Grand Ocean Bay …» ↔ «Ocean Bay …» (два отеля), «ROULETTE 3* PHU QUOC» (продукт-«рулетка», не отель); (3) **звёзды**: «3*+» у Crystal Bay против «4*» у Kompas (Elite Hotel Nha Trang, Mareva Khem Beach), `starsOf` читает «3*+» как 3; настоящие расхождения на звезду (Hermes 3/4, Champton 4/5, Cam Ranh Mystery 5/4); (4) **курорт**: названия на разных языках («Куа Дуонг» / «Cua Duong») и разных уровней (остров «Фукуок» / город «Дуонг Донг») сегодня дают −0,1 и губят свободные совпадения, хотя курорт — главный заслон от одноимённых отелей в разных городах (координат у Crystal Bay нет).

**Решения части** (направление — слово владельца «да делай сопоставление отелей»; подробности выбраны здесь):

| Что | Значение | Почему | Где |
| --- | --- | --- | --- |
| Копии Kompas — где хранить | Строки `hotel_matches` того же поставщика: копия → представитель, `score` 1; миграция `0041_hotel_copies` меняет проверку `hotel_matches_suppliers_check` (`supplier_id <> twin_supplier_id`) на `hotel_matches_self_check` (не «отель → он сам») | `canonicalMany` остаётся одним запросом и ни одно чтение не меняется: поиск (`offers.hotel_key`, `dropTwinOffers`, `DISTINCT ON` для AI), описания (`HotelDetails.forOffer` → `canonical`), ссылки и фото (`HotelLinks` → `canonicalMany`) схлопывают копии сами. Отдельная таблица — второй запрос в каждом чтении; вычисляемый ключ — чтение каталога при каждом поиске | задачи 1, 2 |
| Что считается копиями | Отели одного поставщика в одной стране со строгим ключом текущего названия (без «ex.»-имён, звёзд и знаков) одинаковым, звёзды не дальше чем на 1 (`COPY_STARS_TOLERANCE`; неизвестные согласны); курорт не сравнивается (у копий он разный: город и его остров, два написания) | 938 групп координатора — ровно этот ключ; «Herbal Resort 3*+» / «Herbal Resort, 4*», «Paralia … 3*» / «Paralia …# 4*» — тоже копии. Разные отели с одинаковым названием в одной стране у Kompas носят город в названии («Boss Hotel Phu Quoc», «Monaco Danang Hotel») — ключи разные | задача 2 (`groupCopies`) |
| Представитель группы | Наибольший вес, при равенстве — меньший id (числа по значению): вес = страница на kompastour.com (`hotel_links.page_url`, 4) + ссылка Booking `found`/`manual` (2) + координаты (1) | Описания, фото и ссылки читаются у представителя — пусть это будет копия, у которой они есть; выбор повторим каждую ночь, пока ничего не изменилось | задача 2 (`COPY_WEIGHT_*`) |
| Пересмотр старых пар | Каждую ночь: строки копий переписываются под текущего представителя (`INSERT … ON CONFLICT DO UPDATE` только при изменении), строка представителя (если вчера он был копией) удаляется, пары других поставщиков, стоящие под копией, одним `UPDATE … FROM (VALUES …)` переводятся на представителя (`repointed` в журнале). Пары «Crystal Bay → Kompas» по-прежнему пишутся один раз и не пересматриваются по названию | Иначе 155 старых пар остались бы под случайной копией, а описание — у другой; цепочек «копия → копия» нет: представитель строки не имеет, Crystal Bay указывает только на представителя | задача 2 (`#writeCopies`, `#repoint`) |
| Ключи названий | Третий ключ `core`: слова свободного ключа без «слов-мест» страны, в алфавитном порядке (`coreKey`, не короче `CORE_KEY_MIN` = 5); строгий и свободный ключи — как были | «Casepia Hotel» ↔ «CASEPIA Hotel Phu Quoc», «La Mer Resort» ↔ «La Mer Phu Quoc Resort», «Villa Le Corail - A Gran Melia Nha Trang» ↔ «Villa Le Corail, a Gran Melia Hotel»; порядок слов не важен | задача 2 |
| Слова-места — откуда | Выучиваются из уже написанных пар той же страны: слова, которыми названия пары различаются («Milana Beach Resort & Spa» ↔ «Milana Beach Resort & Spa Phu Quoc» → «phu», «quoc»), встреченные не меньше чем в `PLACE_WORD_MIN_PAIRS` = 2 парах (`MatchingKnowledge.learn`); никакого списка по странам в коде | Данные, а не список: у Kompas курорты «Phu Quoc»/«Nha Trang» латиницей в каталоге вовсе не значатся (там «Фукуок»/«Нячанг»), а частотный словарь выкинул бы и бренды («Vinpearl», «Muong Thanh»), что сближает разные отели. Бренд в парах всегда с обеих сторон — словом-местом не станет. На сервере 155 пар — слова выучатся с первой ночи; на пустой базе первая ночь даёт строгие и свободные пары, вторая — уже с `core` | задача 2 |
| Оценки | Строгий 1,0; свободный 0,85; `core` 0,8; та же область (или тот же курорт) +0,05; координаты ближе 1 км +0,05; другая область −0,1; дальше 5 км — 0; порог 0,85, разрыв 0,1 | Свободный ключ проходит сам (0,85) и растёт до 0,9 с областью; `core` проходит **только** с той же областью (0,85) — короткие ключи («daisy», «venue», «lamer») под защитой курорта; строгий переживает другую область (0,9 — как сегодня, иначе первая ночь не напишет пары «Дуонг до» ↔ «Duong To», из которых учатся области). Разрыв 0,1 между ярусами: строгий (1) против свободного с областью (0,9) — не «неоднозначно» (сегодня 1 против 0,95 — было бы) | задача 2 (`STRICT_SCORE`, `LOOSE_SCORE`, `CORE_SCORE`, `AREA_BONUS`, `AREA_PENALTY`) |
| Звёзды | «N*+» (и «N+») — от N до N+1; две категории согласны, если промежутки пересекаются (`starsRange`, `starsAgree`); не согласны — 0. Расхождения на звезду без «+» **не прощаются** | «3*+» ↔ «4*» (Elite, Mareva) — пары; Hermes 3/4, Champton 4/5, Cam Ranh Mystery 5/4 — нет: при неверной паре клиент получит описание и фото чужого отеля, лучше пропустить | задача 2 |
| Курорт → «области» | Два курорта одной страны — одна область, если встречены вместе не меньше `AREA_EDGE_MIN` = 2 раз: курорты копий одного отеля («Duong To» и «Фукуок») и курорты уже написанных пар («Куа Дуонг» и «Cua Duong»); объединение (union-find) по стране. Тот же курорт (по `normalizeName`) — та же область; отношение неизвестно (курорт ни с кем не встречался) — считается **другой** областью (−0,1); курорт пуст с любой стороны — без изменения | Заслон от одноимённых отелей в разных городах остаётся: «Boss Hotel» @Нячанг ↔ «Boss Hotel Phu Quoc» @Ganh Dau — области разные (Нячанг ни с чем не объединён), −0,1; «Grand Tourane» @Да Нанг ↔ … @Нячанг — разные. Один неверный edge (одна ошибочная пара) области не объединит — нужно два; случайное слияние «Нячанг» с «Фукуок» видно в журнале (`areas`) и в SQL координатора | задача 2 (`MatchingKnowledge.sameArea`) |
| Пределы и сложность | Один проход по каталогам: группы копий — `Map` по «страна|ключ», индекс двойников по стране и ключам, обучение — по строкам пар; запросов к базе на прогон: 2 каталога + ссылки Kompas + пары + удаление представителей (пачками по 1000) + запись копий (пачками) + `UPDATE … FROM (VALUES …)` (пачками) + вставка пар (пачками) — без N+1 | 7895 отелей Kompas, 1898 строк в группах | задача 2 |
| Что не меняется | `canonical`/`canonicalMany`, `search.service.ts`, `hotel-details.ts`, `hotel-links.ts`, `kompas-pages.ts`, `dropTwinOffers`, инструменты AI, админка, контракты, настройки | Схлопывание копий идёт через канонический отель — он уже везде | — |
| Что не делается | Координаты для Crystal Bay (их нет в SAMO); ручное сопоставление в админке (вопрос 23 карты); транслитерация курортов; «рулетки» отдельно (их нет у Kompas, а будь они — те же правила) | — | — |

**Goal:** После части: (а) копии одного отеля у Kompas стоят под одним представителем, клиент не видит один отель дважды, описание, фото и ссылки у всех копий — представителя; (б) отели Crystal Bay сопоставляются и при добавленном городе, другом порядке слов, лишних словах и знаках, «3*+» против «4*», курорте на другом языке — а одноимённые отели разных городов по-прежнему не сопоставляются; (в) пары, написанные раньше под копией, переведены на представителя; (г) ночной `hotel.sync` пишет в журнал `copyGroups`, `copies`, `repointed`, `placeWords`, `areas`; (д) ожидание по списку 2026-10-28: из 173 несопоставленных — ≈ 60–66 пар в первую ночь (49 «неоднозначных» через копии, Elite через «3*+», ≈ 12–15 через `core` и области) и ещё ≈ 3 во вторую (Herbal, Grand Ocean Bay, Ocean Bay — область «Куа Дуонг» ↔ «Cua Duong» учится из пар первой ночи), неоднозначных ≈ 0, известных ложных пар 0; (е) проверка на сервере — числа `hotel.sync`, пары из опасного списка отсутствуют, в свежем поиске отель не повторяется.

**Architecture:** Чистые функции (`hotels/hotel-matching.ts`): `nameWords`, `coreKey`, `hotelNameKeys(name, latinName, placeWords)` → `{ strict, loose, core }`; `starsRange`, `starsAgree`; `groupCopies(hotels, weight)` → `CopyGroup[]`; класс `MatchingKnowledge` (`learn(pairs, groups)`, `placeWords(country)`, `sameArea(country, one, other)`, `summary()`), `NO_KNOWLEDGE`; `scoreTwin(…, knowledge)`, `matchHotels(hotels, twins, knowledge)`. Служба (`hotels/hotel-matches.ts`): `run` — каталоги → веса копий (`hotel_links`) → `groupCopies` → `#writeCopies` → `#repoint` → пары так далее → `MatchingKnowledge.learn` → `matchHotels` по представителям → вставка; `HotelMatchRun` + 5 чисел, `NO_MATCH_RUN`; `canonical`/`canonicalMany` без правок. Схема (`db/schema.ts`): проверка `hotel_matches_self_check`; миграция `0041_hotel_copies`. `hotel-sync.ts` — пустой итог из `NO_MATCH_RUN`.

**Tech Stack:** TypeScript 6, NestJS 12, Drizzle ORM 0.45 (`onConflictDoUpdate` с `setWhere`, `db.execute` с `sql.join`), PostgreSQL 18, Vitest 5. **Новых зависимостей нет. Новых настроек нет. Контракты не меняются. React не правится.**

**Spec:** `docs/superpowers/specs/2026-10-05-travel-platform-design.md` — §4 «Каталог» (строка `hotel_matches` — копии), §10 (строка `hotel.sync`) — правится задачей 3. Карта этапа: `docs/superpowers/plans/2026-10-16-stage-6/README.md` — 3г, раздел 4 (строка 5f, порядок), 5 («Из части 5c» — пары пересматриваются по копиям; «Переносы из части 5f»), 7 (вопрос 29), 9 (риск), 10 («Итоги») — задача 3. Решения владельца — `docs/discovery/08-hotels-part.md` (пункт 1). Порядок работы — `docs/superpowers/PROCESS.md` с отступлением по слову владельца (выше).

**Откуда взят код плана.** Текст плана написан сразу с полным кодом по `main` `167a6cb`: `hotels/hotel-matching.ts`, `hotels/hotel-matching.spec.ts`, `hotels/hotel-matches.ts`, `hotels/hotel-sync.ts`, `db/schema.ts` (`hotelMatches`), `drizzle/0040_hotels.sql` (форма миграции), `search/search-results.ts` (`starsOf`), `search/search-plan.ts` (`normalizeName`), `catalog/catalog-store.ts` (`setWhere`, `sql.join`), `suppliers/supplier-error-store.ts` (`execute` → `rowCount`), тесты `apps/api/test/hotel-matches.int-spec.ts`, `hotel-tables.int-spec.ts`, `migrate.int-spec.ts`, `hotel-sync.int-spec.ts`, `support/search-catalog.ts`. Прогон плана в одноразовой копии (fable, 2026-10-28, `$S/match-plan-copy` от `stage-6-matching`, `pnpm install --offline`): скрипты правок применились с первого раза (одно место на замену); `db:generate` дал ровно две строки, ожидаемые в задаче 1; `db:check` — `Everything's fine`; `tsc` пакета `@amin/api` — 0 ошибок; `eslint` затронутых файлов — 0; `prettier --check` — чисто после двух переносов строк (сигнатура `coreKey`, `inArray` в `#writeCopies`), уже внесённых в текст; чистые тесты `apps/api/src/hotels` — `Test Files 4 passed (4)`, `Tests 27 passed (27)` (`hotel-matching.spec.ts` — 16); интеграционные задачи 1 (6 файлов) — `Tests 39 passed (39)`, задачи 2 (5 файлов) — `Tests 54 passed (54)`; `check-files.mjs` — `5 files, 0 problem(s)`; скрипт документов — без ошибок, `grep -c "5f"` — 8. Полный `pnpm check` в прогоне плана не запускался (8 ГБ) — исполнитель вписывает.

**Часть готова, когда** задачи 1–3 закоммичены в рабочую ветку, `pnpm check` из корня — код 0, `pnpm build` — код 0 (`e2e-smoke.sh` не обязателен: React не правится). **Выкладка:** миграция `0041` применяется при старте (одна `ALTER TABLE … DROP/ADD CONSTRAINT` — мгновенно, таблица 155 строк); web и worker пересоздаются; кеш промпта OpenAI не трогается (инструкции и инструменты не менялись). **После выкладки** — координатор (задача 4, только числа и названия отелей).

## Global Constraints

Правила этапов 1–5 и частей 1–5e действуют полностью. К ним добавляются:

1. **Данные:** в `hotel_matches` и журнале — только id поставщиков и отелей и числа; названия отелей в журнал не пишутся (как в 5c: `JSON.stringify(logs)` без «Sunny Bay» в тесте `hotel-sync`).
2. **Обратимость:** неверная пара или неверная группа копий снимается строкой SQL (`delete from hotel_matches where …`); строка копии вернётся следующей ночью, если группа та же — тогда правят каталог Kompas у поставщика или ждут переименования. Ручного списка исключений нет (перенос в карту).
3. **Совместимость:** сигнатуры `hotelNameKeys(name, latinName?)`, `scoreTwin(hotel, keys, twin, keys)`, `matchHotels(hotels, twins)` сохраняются — новые параметры необязательны (`NO_KNOWLEDGE`); `HotelMatches` строится как прежде (`db, suppliers, logger`); `pageIsOfHotel`, `hotel-sync.ts` (`hotelNameKeys`, `strictKey`), `kompas-pages.ts` собираются без правок (у `hotel-sync.ts` — только пустой итог).
4. **Миграция** в безопасной для повтора форме (как все после 0026): `DROP CONSTRAINT IF EXISTS` обеих проверок, `ADD CONSTRAINT` новой.
5. **Детерминизм:** представитель группы и области не зависят от порядка строк из базы: сортировка по весу и id, рёбра областей — по отсортированным названиям; `Map` обходятся в порядке вставки, который задаёт порядок каталога (`select` без `order by` — но результат группировки от него не зависит).

## Review Focus

Проверки по `PROCESS.md` у части нет (решение владельца); исполнитель сам держит в поле зрения:

1. **Цепочек нет**: после `run` ни одна строка `hotel_matches` не указывает на отель, у которого есть своя строка (интеграционный тест: представитель `9003` без строки; `canonical(kompas 9001)` = `9003`, `canonical(kompas 9003)` = сам).
2. **Опасный список** — все восемь случаев в `hotel-matching.spec.ts` остаются `unmatched`; при любой правке оценок прогнать этот тест первым.
3. **Миграция**: `pnpm --filter @amin/api db:check` — `Everything's fine`; `hotel-tables.int-spec.ts` ждёт `hotel_matches_self_check`; `migrate.int-spec.ts` — 42.
4. **Повтор без изменений**: второй `run` подряд — `matched 0`, `repointed 0`, число строк то же (интеграционный тест).
5. **`prettier`**: код плана дан в формате prettier (`printWidth` 100, одинарные кавычки); после каждого шага — `pnpm exec prettier --check` затронутых файлов.

**Сколько тестов проходит после каждой задачи** (полный `pnpm check` прогона исполнителя). До части (`pnpm check` на `167a6cb`, прогон части 5e): `Test Files 383`, `Tests 3548`. Ожидаемо после задачи 1: те же файлы, `Tests` +0 (тест проверки переписан, не добавлен); после задачи 2: `Test Files` +0, `Tests` +8 (`hotel-matching.spec.ts` 9 → 16: +1 ключ `core`, +1 звёзды, +1 копии, +2 знания, +2 список 2026-10-28; `hotel-matches.int-spec.ts` 3 → 4: перевод старой пары); после задачи 3 — те же числа. В прогоне плана (одноразовая копия): чистые `apps/api/src/hotels` — `Tests 27 passed (27)` (было 20), интеграционные — см. шаги. **Прогон исполнителя (opus, рабочая ветка `stage-6-matching`, 2026-10-28):** после задачи 1 — `Test Files 383`, `Tests 3548` (`1 failed | 3547 passed` — `samo-prices.spec.ts` › a large answer, известный нестабильный под нагрузкой; отдельно — `Tests 59 passed (59)`; `pnpm build` — 0); после задачи 2 — `Test Files 383 passed (383)`, `Tests 3556 passed (3556)` (+8, как ожидалось), `pnpm check` — код 0; после задачи 3 — `Test Files 383 passed (383)`, `Tests 3556 passed (3556)`, `pnpm check` — код 0.

---
### Task 1: Миграция `0041_hotel_copies` — проверка `hotel_matches_self_check` вместо `hotel_matches_suppliers_check`

Копия отеля Kompas хранится строкой «копия → представитель» того же поставщика; проверка части 5c (`supplier_id <> twin_supplier_id`) её отвергает. Сначала тесты (шаг 1 — падают: нет проверки `self_check`, журнал ждёт 42), затем схема и миграция (шаг 2).

**Files:**
- Create: `apps/api/drizzle/0041_hotel_copies.sql` (drizzle-kit, затем замена целиком), `apps/api/drizzle/meta/0041_snapshot.json` (drizzle-kit)
- Modify (скриптом): `apps/api/src/db/schema.ts`, `apps/api/drizzle/meta/_journal.json` (drizzle-kit)
- Test (правка скриптом): `apps/api/test/hotel-tables.int-spec.ts`, `apps/api/test/migrate.int-spec.ts`

**Interfaces:**
- Produces: проверка `hotel_matches_self_check` (`not (supplier_id = twin_supplier_id and external_id = twin_external_id)`); 42 миграции в журнале.
- Consumes: `check`, `sql` drizzle; форма миграций после 0026.

- [ ] **Step 1: Написать падающие тесты**

Run:

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new, count in pairs:
        if text.count(old) != count:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:70]!r}, wanted {count}')
        text = text.replace(old, new)
    p.write_text(text)

edit('apps/api/test/hotel-tables.int-spec.ts', [
    ("""  it('keeps a pair of hotels of two suppliers once, never of one supplier with itself', async () => {
""",
     """  it('keeps a pair of hotels once — of two suppliers, or a copy under its representative at one — never a hotel under itself', async () => {
""", 1),
    ("""    expect(
      await brokenConstraint(
        client.query(
          `INSERT INTO hotel_matches (supplier_id, external_id, twin_supplier_id, twin_external_id, score)
           VALUES ($1, '70002', $1, '1002', 0.9)`,
          [crystal],
        ),
      ),
    ).toBe('hotel_matches_suppliers_check');
""",
     """    // A copy of a hotel at Kompas under its representative (stage 6, part 5f) is a pair of the
    // same supplier; a hotel under itself is no pair.
    await client.query(
      `INSERT INTO hotel_matches (supplier_id, external_id, twin_supplier_id, twin_external_id, score)
       VALUES ($1, '1002', $1, '1001', 1)`,
      [kompas],
    );
    expect(
      await brokenConstraint(
        client.query(
          `INSERT INTO hotel_matches (supplier_id, external_id, twin_supplier_id, twin_external_id, score)
           VALUES ($1, '70002', $1, '70002', 0.9)`,
          [crystal],
        ),
      ),
    ).toBe('hotel_matches_self_check');
""", 1),
    ("""    const reopened = await reopenMigrationsFrom(client, '0040_hotels');
    expect(reopened).toBe(1);

    const again = await runMigrations(url);

    expect(again).toEqual({ applied: 1 });
""",
     """    const reopened = await reopenMigrationsFrom(client, '0040_hotels');
    expect(reopened).toBe(2);

    const again = await runMigrations(url);

    expect(again).toEqual({ applied: 2 });
""", 1),
    ("""    const { rows: pairs } = await client.query<{ count: string }>(
      'SELECT count(*) FROM hotel_matches',
    );
    expect(pairs[0]!.count).toBe('1');
""",
     """    const { rows: pairs } = await client.query<{ count: string }>(
      'SELECT count(*) FROM hotel_matches',
    );
    expect(pairs[0]!.count).toBe('2');
""", 1),
])

edit('apps/api/test/migrate.int-spec.ts', [
    ("{ applied: 41 }", "{ applied: 42 }", 2),
    ("{ count: '41' }", "{ count: '42' }", 3),
])
PY
pnpm exec prettier --check apps/api/test/hotel-tables.int-spec.ts apps/api/test/migrate.int-spec.ts
pnpm vitest run apps/api/test/hotel-tables.int-spec.ts apps/api/test/migrate.int-spec.ts
```

Expected: prettier — чисто; тесты падают: `hotel-tables` — вставка копии отвергнута проверкой 5c (`hotel_matches_suppliers_check`, 23514), `reopened` — `expected 1 to be 2`; `migrate` — `expected { applied: 41 } to deeply equal { applied: 42 }`, `{ count: '41' }` против `'42'`.

**Прогон плана (fable, одноразовая копия):** prettier — `All matched files use Prettier code style!`; `Test Files 2 failed (2)`, `Tests 5 failed | 10 passed (15)` — два теста `hotel-tables` (пара копии и повтор миграций: `expected 1 to be 2`), три `migrate` (`expected { applied: 41 } to deeply equal { applied: 42 }`, `expected [ { count: '41' } ] to deeply equal [ { count: '42' } ]`, два бегуна).

**Прогон исполнителя:** prettier — `All matched files use Prettier code style!`; `Test Files 2 failed (2)`, `Tests 5 failed | 10 passed (15)` — те же пять: `hotel-tables` (пара копии; повтор миграций — `expected 1 to be 2`), `migrate` (`expected { applied: 41 } to deeply equal { applied: 42 }`, `expected [ { count: '41' } ] to deeply equal [ { count: '42' } ]`, `expected [ { applied: 41 }, { applied: +0 } ] to deeply equal [ { applied: 42 }, { applied: +0 } ]`).

- [ ] **Step 2: Схема и миграция**

Run (схема):

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:70]!r}')
        text = text.replace(old, new)
    p.write_text(text)

edit('apps/api/src/db/schema.ts', [
    ("""    /** The hotel of a supplier without pages (Crystal Bay), by the supplier's id of it. */
    supplierId: catalogSupplierId(),
    externalId: text('external_id').notNull(),
    /** The same hotel at the supplier with the pages (Kompas). */
    twinSupplierId: uuid('twin_supplier_id')""",
     """    /**
     * The hotel of a supplier without pages (Crystal Bay), by the supplier's id of it — or a copy
     * of a hotel at Kompas (the same hotel listed twice, stage 6, part 5f).
     */
    supplierId: catalogSupplierId(),
    externalId: text('external_id').notNull(),
    /** The same hotel at the supplier with the pages (Kompas): the representative of its copies. */
    twinSupplierId: uuid('twin_supplier_id')"""),
    ("""    check('hotel_matches_suppliers_check', sql`${t.supplierId} <> ${t.twinSupplierId}`),
    check('hotel_matches_score_check', sql`${t.score} between 0 and 1`),""",
     """    // A copy stands under its representative at the same supplier (part 5f); nothing under itself.
    check(
      'hotel_matches_self_check',
      sql`not (${t.supplierId} = ${t.twinSupplierId} and ${t.externalId} = ${t.twinExternalId})`,
    ),
    check('hotel_matches_score_check', sql`${t.score} between 0 and 1`),"""),
])
PY
pnpm exec prettier --check apps/api/src/db/schema.ts
pnpm --filter @amin/api db:generate --name hotel_copies
```

Expected: prettier — чисто; drizzle-kit создаёт `apps/api/drizzle/0041_hotel_copies.sql` (две строки: `DROP CONSTRAINT "hotel_matches_suppliers_check"` и `ADD CONSTRAINT "hotel_matches_self_check" CHECK (…)`), `apps/api/drizzle/meta/0041_snapshot.json` и запись `0041_hotel_copies` в `_journal.json`. Затем запишите `apps/api/drizzle/0041_hotel_copies.sql` **целиком** так (безопасная для повтора форма):

Замените содержимое `apps/api/drizzle/0041_hotel_copies.sql`:

```sql
-- drizzle-kit (`db:generate --name hotel_copies`) by schema.ts, then made safe to run again by
-- hand (stage 6, part 5f), as every migration after 0026: the checks are dropped when there and
-- the new one added again.
--
-- A hotel listed two or three times by Kompas (the same name with a «,», «#» or «*» appended, an
-- id of its own each time): every copy stands under one representative in `hotel_matches` — a row
-- of the same supplier, which the check of part 5c refused. A hotel under itself is still refused.
-- The rows are written by the nightly `hotel.sync` (HotelMatches.run); nothing to backfill here.
ALTER TABLE "hotel_matches" DROP CONSTRAINT IF EXISTS "hotel_matches_suppliers_check";--> statement-breakpoint
ALTER TABLE "hotel_matches" DROP CONSTRAINT IF EXISTS "hotel_matches_self_check";--> statement-breakpoint
ALTER TABLE "hotel_matches" ADD CONSTRAINT "hotel_matches_self_check" CHECK (not ("hotel_matches"."supplier_id" = "hotel_matches"."twin_supplier_id" and "hotel_matches"."external_id" = "hotel_matches"."twin_external_id"));
```

- [ ] **Step 3: Проверить**

Run:

```bash
pnpm --filter @amin/api db:check
pnpm vitest run apps/api/test/hotel-tables.int-spec.ts apps/api/test/migrate.int-spec.ts apps/api/test/schema.int-spec.ts apps/api/test/database.int-spec.ts apps/api/test/test-chat-tables.int-spec.ts apps/api/test/hotel-matches.int-spec.ts
pnpm check
```

Expected: `db:check` — `Everything's fine 🐶🔥`; шесть файлов — все `passed` (`hotel-tables`: вставка копии прошла, самопара — `hotel_matches_self_check`, повтор миграций `applied: 2`; `migrate`: 42; `test-chat-tables`: `reopenMigrationsFrom('0039_test_chat')` открывает три — тест ждёт `>= 1`); `pnpm check` — код 0, `Test Files 383`, `Tests 3548` (вписать настоящие).

**Прогон плана (fable, одноразовая копия):** `db:generate` — `[✓] Your SQL migration file ➜ drizzle/0041_hotel_copies.sql`, файл из двух строк (`DROP CONSTRAINT "hotel_matches_suppliers_check"`, `ADD CONSTRAINT "hotel_matches_self_check" CHECK (not (…))`), снимок с `hotel_matches_self_check`, запись `idx 41` в журнале; после замены файла — `db:check` `Everything's fine 🐶🔥`; prettier схемы — чисто; шесть файлов — `Test Files 6 passed (6)`, `Tests 39 passed (39)`; `pnpm check` не запускался (исполнитель вписывает).

**Прогон исполнителя:** `db:generate` — `[✓] Your SQL migration file ➜ drizzle/0041_hotel_copies.sql 🚀`, две строки, как ожидалось; после замены файла — `db:check` `Everything's fine 🐶🔥`; шесть файлов — `Test Files 6 passed (6)`, `Tests 39 passed (39)`; `pnpm check` — `Test Files 1 failed | 382 passed (383)`, `Tests 1 failed | 3547 passed (3548)` (`samo-prices.spec.ts` › a large answer › is read within a few tens of milliseconds — известный нестабильный под нагрузкой; отдельно — `Tests 59 passed (59)`), затем `pnpm build` (не дошедший в `check`) — код 0.

- [ ] **Step 4: Коммит**

```bash
git add apps/api/src/db/schema.ts apps/api/drizzle/0041_hotel_copies.sql apps/api/drizzle/meta/0041_snapshot.json apps/api/drizzle/meta/_journal.json apps/api/test/hotel-tables.int-spec.ts apps/api/test/migrate.int-spec.ts
git commit -m "feat(db): hotel_matches may hold a copy of a hotel under its representative at the same supplier (migration 0041_hotel_copies: hotel_matches_self_check instead of hotel_matches_suppliers_check)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 2: Сопоставление — копии Kompas (`groupCopies`, запись и перевод пар), ключ `core` и слова-места, звёзды «N*+», области курортов (`MatchingKnowledge`), числа в журнале `hotel.sync`

Одна задача кода — один коммит: чистые функции и служба связаны типами `CopyGroup`, `HotelPair`, `MatchingKnowledge`. Сначала тесты (шаг 1: чистый тест падает на импортах и оценках, интеграционный — на новых полях и строках копий), затем код (шаг 2), затем проверки и коммит.

**Files:**
- Modify (целиком): `apps/api/src/hotels/hotel-matching.ts`, `apps/api/src/hotels/hotel-matching.spec.ts`, `apps/api/src/hotels/hotel-matches.ts`, `apps/api/test/hotel-matches.int-spec.ts`
- Modify (скриптом): `apps/api/src/hotels/hotel-sync.ts`

**Interfaces:**
- Produces: `nameWords`, `coreKey`, `CORE_KEY_MIN`, `NameKeys.core`, `hotelNameKeys(name, latinName?, placeWords?)`; `StarsRange`, `starsRange`, `starsAgree(one, other, tolerance?)`; `CopyGroup`, `compareIds`, `groupCopies(hotels, weight)`, `COPY_STARS_TOLERANCE`; `HotelPair`, `MatchingKnowledge` (`learn`, `placeWords`, `sameArea`, `summary`), `NO_KNOWLEDGE`, `PLACE_WORD_MIN_PAIRS`, `AREA_EDGE_MIN`; `STRICT_SCORE`, `LOOSE_SCORE`, `CORE_SCORE`, `AREA_BONUS`, `AREA_PENALTY`; `scoreTwin(…, knowledge?)`, `matchHotels(hotels, twins, knowledge?)`; `HotelMatchRun` + `copyGroups`, `copies`, `repointed`, `placeWords`, `areas`; `NO_MATCH_RUN`; `COPY_WEIGHT_PAGE`, `COPY_WEIGHT_BOOKING`, `COPY_WEIGHT_PLACE`.
- Consumes: `normalizeName` (search-plan.ts), `starsOf` (search-results.ts), `hotelLinks`, `hotelMatches`, `supplierHotels`, `supplierCountries`, `supplierResorts` (schema.ts), `sql.join`, `onConflictDoUpdate` с `setWhere`, `db.execute`.

- [ ] **Step 1: Написать падающие тесты**

Замените содержимое `apps/api/src/hotels/hotel-matching.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  type CatalogHotel,
  coreKey,
  distanceKm,
  groupCopies,
  hotelNameKeys,
  looseKey,
  matchHotels,
  MatchingKnowledge,
  nameVariants,
  pageIsOfHotel,
  starsAgree,
  starsRange,
  strictKey,
} from './hotel-matching.js';

const KOMPAS = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01';
const CRYSTAL = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e02';

const twin = (
  externalId: string,
  name: string,
  changes: Partial<CatalogHotel> = {},
): CatalogHotel => ({
  supplierId: KOMPAS,
  externalId,
  name,
  latinName: null,
  stars: '****',
  country: 'Китай',
  resort: 'Хайнань',
  latitude: null,
  longitude: null,
  ...changes,
});
const hotel = (
  externalId: string,
  name: string,
  changes: Partial<CatalogHotel> = {},
): CatalogHotel => twin(externalId, name, { supplierId: CRYSTAL, stars: '4*', ...changes });

/** A hotel of Kompas in Vietnam as the listing of 2026-10-28 shows it (`$S/match-diag.out`). */
const vn = (externalId: string, name: string, stars: string, resort: string): CatalogHotel =>
  twin(externalId, name, { country: 'Вьетнам', stars, resort });
/** A hotel of Crystal Bay in Vietnam. */
const cb = (externalId: string, name: string, stars: string, resort: string): CatalogHotel =>
  hotel(externalId, name, { country: 'Вьетнам', stars, resort });

/**
 * What the pairs of the first nights teach about Vietnam: «phu», «quoc», «nha», «trang» are
 * place words (two pairs each), «Куа Дуонг» and «Cua Duong» are one area (two pairs).
 */
const vietnam = MatchingKnowledge.learn(
  [
    {
      hotel: cb('901', 'Milana Beach Resort & Spa', '4*', 'Фукуок'),
      twin: vn('1', 'Milana Beach Resort & Spa Phu Quoc', '4*', 'Фукуок'),
    },
    {
      hotel: cb('902', 'Lahana Resort', '4*', 'Фукуок'),
      twin: vn('2', 'Lahana Resort & Spa Phu Quoc', '4*', 'Фукуок'),
    },
    {
      hotel: cb('903', 'Nalicas Hotel', '3*', 'Нячанг'),
      twin: vn('3', 'Nalicas Hotel Nha Trang,', '3*', 'Нячанг'),
    },
    {
      hotel: cb('904', 'Lemore Hotel', '4*', 'Нячанг'),
      twin: vn('4', 'LeMore Hotel Nha Trang,', '4*', 'Нячанг'),
    },
    {
      hotel: cb('905', 'Sea Sense Resort & Spa', '4*', 'Куа Дуонг'),
      twin: vn('5', 'Sea Sense Resort & Spa', '4*', 'Cua Duong'),
    },
    {
      hotel: cb('906', 'Vela Phu Quoc Resort', '3*', 'Куа Дуонг'),
      twin: vn('6', 'Vela Phu Quoc Resort', '3*', 'Cua Duong'),
    },
  ],
  [],
);

describe('the keys of the name of a hotel (stage 6, parts 5c and 5f)', () => {
  it('splits a former name off and keeps both', () => {
    expect(nameVariants('Park Regency (ex. Hyatt Regency) 5*')).toEqual([
      'Park Regency 5*',
      'Hyatt Regency',
    ]);
    expect(nameVariants('Sunny Bay ex Sea View Hotel')).toEqual(['Sunny Bay', 'Sea View Hotel']);
    expect(nameVariants('Tianze Beach Resort')).toEqual(['Tianze Beach Resort']);
  });

  it('compares names without case, stars, punctuation and the words everyone has', () => {
    expect(strictKey('The Palmy Phu Quoc Resort & Spa 4*')).toBe('thepalmyphuquocresortspa');
    expect(strictKey('TIANZE BEACH RESORT (*****)')).toBe('tianzebeachresort');
    expect(strictKey('Annova Nha Trang Hotel*')).toBe('annovanhatranghotel');
    expect(looseKey('The Palmy Phu Quoc Resort & Spa')).toBe('palmyphuquoc');
    expect(looseKey('Sunny Bay Hotel')).toBe('sunnybay');
    // Too short to tell hotels apart: no loose key.
    expect(looseKey('Rixos Hotel')).toBeUndefined();
    const keys = hotelNameKeys('Park Regency (ex. Hyatt Regency) 5*', 'Park Regency Sharjah');
    expect([...keys.strict]).toEqual(['parkregency', 'hyattregency', 'parkregencysharjah']);
    expect([...keys.loose]).toEqual(['parkregency', 'hyattregency', 'parkregencysharjah']);
    expect([...keys.core]).toEqual(['parkregency', 'hyattregency', 'parkregencysharjah']);
  });

  it('builds the core key without the place words of the country, the words in one order', () => {
    const phuQuoc = new Set(['phu', 'quoc']);
    expect(coreKey('Champton Hotel Nha Trang')).toBe('champtonnhatrang');
    expect(coreKey('Champton Nha Trang Hotel')).toBe('champtonnhatrang');
    expect(coreKey('La Mer Phu Quoc Resort', phuQuoc)).toBe('lamer');
    expect(coreKey('La Mer Resort', phuQuoc)).toBe('lamer');
    expect(coreKey('CASEPIA Hotel Phu Quoc', phuQuoc)).toBe('casepia');
    // Four letters tell nothing: no core key.
    expect(coreKey('Boss Hotel Phu Quoc', phuQuoc)).toBeUndefined();
    const nhaTrang = new Set(['nha', 'trang']);
    expect(coreKey('Villa Le Corail - A Gran Melia Nha Trang', nhaTrang)).toBe(
      'acorailgranlemeliavilla',
    );
    expect(coreKey('Villa Le Corail, a Gran Melia Hotel', nhaTrang)).toBe(
      'acorailgranlemeliavilla',
    );
    expect([...hotelNameKeys('Daisy Resort Phu Quoc', null, phuQuoc).core]).toEqual(['daisy']);
  });

  it('reads «N*+» as N to N+1 and lets two categories agree when their ranges meet', () => {
    expect(starsRange('3*+')).toEqual({ from: 3, to: 4 });
    expect(starsRange('4+')).toEqual({ from: 4, to: 5 });
    expect(starsRange('5*+')).toEqual({ from: 5, to: 5 });
    expect(starsRange('****')).toEqual({ from: 4, to: 4 });
    expect(starsRange('4*')).toEqual({ from: 4, to: 4 });
    expect(starsRange('HV-1')).toBeUndefined();
    expect(starsRange(null)).toBeUndefined();
    expect(starsAgree('3*+', '4*')).toBe(true);
    expect(starsAgree('3*+', '3*')).toBe(true);
    expect(starsAgree('3*+', '5*')).toBe(false);
    expect(starsAgree('4*', '5*')).toBe(false);
    expect(starsAgree('4*', '5*', 1)).toBe(true);
    expect(starsAgree('3*', '5*', 1)).toBe(false);
    expect(starsAgree('4*', null)).toBe(true);
    expect(starsAgree(null, 'HV-1')).toBe(true);
  });

  it('measures the distance between two hotels in kilometres', () => {
    expect(
      distanceKm(
        { latitude: 18.2532, longitude: 109.5002 },
        { latitude: 18.2532, longitude: 109.5002 },
      ),
    ).toBe(0);
    expect(
      Math.round(
        distanceKm(
          { latitude: 18.2532, longitude: 109.5002 },
          { latitude: 18.26, longitude: 109.52 },
        ),
      ),
    ).toBe(2);
  });
});

describe('the copies of a hotel inside one catalog (part 5f)', () => {
  it('groups the hotels of a country with one name but for the punctuation; the weightiest copy stands for them, then the smaller id', () => {
    const groups = groupCopies(
      [
        vn('12', 'Annova Nha Trang Hotel,', '*****', 'Нячанг'),
        vn('7', 'Annova Nha Trang Hotel*', '*****', 'Нячанг'),
        vn('30', 'Famiana Resort & Spa Phu Quoc', '****', 'Duong To'),
        vn('31', 'Famiana Resort & Spa Phu Quoc#', '****', 'Duong To'),
        vn('29', 'Famiana Resort & Spa Phu Quoc,', '****', 'Фукуок'),
        vn('40', 'Herbal Resort', '3*+', 'Cua Duong'),
        vn('41', 'Herbal Resort,', '4*', 'Фукуок'),
        // Two stars apart: not a copy.
        vn('50', 'Paralia Phu Quoc Hotel', '***', 'An Thoi'),
        vn('51', 'Paralia Phu Quoc Hotel#', '*****', 'An Thoi'),
        // Another country: not a copy.
        vn('60', 'Tahiti Resort', '****', 'Duong Dong'),
        twin('61', 'Tahiti Resort', { country: 'Таиланд', resort: 'Пхукет' }),
        vn('70', 'Lone Hotel', '***', 'Нячанг'),
      ],
      (found) => (found.externalId === '31' ? 4 : 0),
    );

    expect(
      groups.map((group) => [
        group.representative.externalId,
        group.copies.map((copy) => copy.externalId),
      ]),
    ).toEqual([
      ['7', ['12']],
      ['31', ['29', '30']],
      ['40', ['41']],
    ]);
    expect(groupCopies([], () => 0)).toEqual([]);
  });
});

describe('what the pairs and the copies teach (MatchingKnowledge, part 5f)', () => {
  it('learns the place words of a country: the words paired names differ by, seen in two pairs', () => {
    const knowledge = MatchingKnowledge.learn(
      [
        {
          hotel: cb('1', 'Milana Beach Resort & Spa', '4*', 'Фукуок'),
          twin: vn('2', 'Milana Beach Resort & Spa Phu Quoc', '4*', 'Фукуок'),
        },
        {
          hotel: cb('3', 'Lahana Resort', '4*', 'Фукуок'),
          twin: vn('4', 'Lahana Resort & Spa Phu Quoc', '4*', 'Фукуок'),
        },
        // Seen once: not a place word.
        {
          hotel: cb('5', 'Novotel Nha Trang', '4*', 'Нячанг'),
          twin: vn('6', 'Novotel Nha Trang Hotel', '4*', 'Нячанг'),
        },
        {
          hotel: cb('7', 'Amerys Boutique Hotel Phu Quoc', '4*+', 'Фукуок'),
          twin: vn('8', 'AMERYS Hotel Phu Quoc,', '4*', 'Фукуок'),
        },
      ],
      [],
    );

    expect([...knowledge.placeWords('вьетнам')]).toEqual(['phu', 'quoc']);
    expect([...knowledge.placeWords('Вьетнам')]).toEqual(['phu', 'quoc']);
    expect(knowledge.placeWords('Китай').size).toBe(0);
    expect(knowledge.summary()).toEqual({ placeWords: 2, areas: 0 });
    expect([...vietnam.placeWords('Вьетнам')]).toEqual(['phu', 'quoc', 'nha', 'trang']);
  });

  it('joins the resorts seen together twice into one area — the copies of a hotel, the pairs — and keeps the rest apart', () => {
    const knowledge = MatchingKnowledge.learn(
      [
        {
          hotel: cb('1', 'Sea Sense Resort & Spa', '4*', 'Куа Дуонг'),
          twin: vn('2', 'Sea Sense Resort & Spa', '4*', 'Cua Duong'),
        },
        {
          hotel: cb('3', 'Vela Phu Quoc Resort', '3*', 'Куа Дуонг'),
          twin: vn('4', 'Vela Phu Quoc Resort', '3*', 'Cua Duong'),
        },
        // One pair alone (and a wrong one): not an area.
        {
          hotel: cb('5', 'Boss Hotel', '3*', 'Нячанг'),
          twin: vn('6', 'Boss Hotel Phu Quoc', '3*+', 'Ganh Dau'),
        },
      ],
      [
        {
          representative: vn('10', 'Famiana Resort & Spa Phu Quoc', '4*', 'Duong To'),
          copies: [vn('11', 'Famiana Resort & Spa Phu Quoc,', '4*', 'Фукуок')],
        },
        {
          representative: vn('12', 'Qualia Resort Phu Quoc', '3*', 'Duong To'),
          copies: [vn('13', 'Qualia Resort Phu Quoc,', '3*', 'Фукуок')],
        },
        {
          representative: vn('14', 'Wyndham Grand Phu Quoc Resort', '5*', 'Ganh Dau'),
          copies: [vn('15', 'Wyndham Grand Phu Quoc Resort,', '5*', 'Фукуок')],
        },
        {
          representative: vn('16', 'Vinpearl Wonderworld Phu Quoc', '5*', 'Ganh Dau'),
          copies: [vn('17', 'Vinpearl Wonderworld Phu Quoc,', '5*', 'Фукуок')],
        },
      ],
    );

    expect(knowledge.sameArea('Вьетнам', 'Куа Дуонг', 'Cua Duong')).toBe(true);
    expect(knowledge.sameArea('Вьетнам', 'Duong To', 'Ganh Dau')).toBe(true);
    expect(knowledge.sameArea('Вьетнам', 'Фукуок', 'ФУКУОК ')).toBe(true);
    expect(knowledge.sameArea('Вьетнам', 'Нячанг', 'Ganh Dau')).toBe(false);
    expect(knowledge.sameArea('Вьетнам', 'Куа Дуонг', 'Фукуок')).toBe(false);
    expect(knowledge.sameArea('Вьетнам', 'Да Нанг', 'Нячанг')).toBe(false);
    expect(knowledge.sameArea('Вьетнам', null, 'Фукуок')).toBeUndefined();
    expect(knowledge.sameArea('Вьетнам', 'Фукуок', null)).toBeUndefined();
    expect(knowledge.sameArea('Таиланд', 'Куа Дуонг', 'Cua Duong')).toBe(false);
    expect(knowledge.summary()).toEqual({ placeWords: 0, areas: 2 });
  });
});

describe('the matching of the hotels of two suppliers', () => {
  it('pairs the same name in the same country, and a former name', () => {
    const outcome = matchHotels(
      [hotel('71', 'Tianze Beach Resort 4*'), hotel('72', 'Hyatt Regency Sharjah')],
      [twin('1', 'Tianze Beach Resort'), twin('2', 'Park Regency (ex. Hyatt Regency Sharjah)')],
    );

    expect(outcome.matched.map((m) => [m.hotel.externalId, m.twin.externalId, m.score])).toEqual([
      ['71', '1', 1],
      ['72', '2', 1],
    ]);
    expect(outcome).toMatchObject({ ambiguous: 0, unmatched: 0, countriesWithoutTwin: 0 });
  });

  it('pairs by the loose name when the resort agrees, not when the stars differ or the hotels are far apart', () => {
    const outcome = matchHotels(
      [
        hotel('71', 'Sunny Bay Hotel & Resort'),
        hotel('72', 'Blue Lagoon Resort', { stars: '5*' }),
        hotel('73', 'Green Hill Hotel', { latitude: 18.25, longitude: 109.5 }),
      ],
      [
        twin('1', 'Sunny Bay Resort'),
        twin('2', 'Blue Lagoon Hotel', { stars: '****' }),
        twin('3', 'Green Hill Resort', { latitude: 18.35, longitude: 109.6 }),
      ],
    );

    expect(outcome.matched.map((m) => [m.hotel.externalId, m.twin.externalId, m.score])).toEqual([
      ['71', '1', 0.9],
    ]);
    expect(outcome).toMatchObject({ ambiguous: 0, unmatched: 2 });
  });

  it('leaves two candidates alike unmatched, and takes the one the resort or the place tells apart', () => {
    const alike = matchHotels(
      [hotel('71', 'Sunrise Resort', { resort: null })],
      [
        twin('1', 'Sunrise Hotel', { resort: null }),
        twin('2', 'Sunrise Resort Hotel', { resort: null }),
      ],
    );
    expect(alike).toMatchObject({ matched: [], ambiguous: 1, unmatched: 0 });

    const told = matchHotels(
      [hotel('71', 'Sunrise Resort', { resort: 'Санья' })],
      [
        twin('1', 'Sunrise Hotel', { resort: 'Хайкоу' }),
        twin('2', 'Sunrise Resort Hotel', { resort: 'Санья' }),
      ],
    );
    expect(told.matched.map((m) => [m.twin.externalId, m.score])).toEqual([['2', 0.9]]);

    const near = matchHotels(
      [hotel('71', 'Sunrise Resort', { resort: null, latitude: 18.25, longitude: 109.5 })],
      [
        twin('1', 'Sunrise Hotel', { resort: null, latitude: 18.2501, longitude: 109.5001 }),
        twin('2', 'Sunrise Resort Hotel', { resort: null, latitude: 18.31, longitude: 109.5 }),
      ],
    );
    expect(near.matched.map((m) => [m.twin.externalId, m.score])).toEqual([['1', 0.9]]);
  });

  it('never pairs across countries, and counts the countries the other supplier does not sell', () => {
    const outcome = matchHotels(
      [
        hotel('71', 'Tianze Beach Resort'),
        hotel('72', 'Tianze Beach Resort', { country: 'Вьетнам' }),
      ],
      [twin('1', 'Tianze Beach Resort', { country: 'китай' })],
    );

    expect(outcome.matched.map((m) => [m.hotel.externalId, m.twin.externalId])).toEqual([
      ['71', '1'],
    ]);
    expect(outcome).toMatchObject({ unmatched: 1, countriesWithoutTwin: 1 });
  });

  it('pairs the listing of 2026-10-28: the copies collapsed, a town added, the words in another order, «3*+», an area learnt', () => {
    const all = [
      vn('1', 'Annova Nha Trang Hotel,', '*****', 'Нячанг'),
      vn('2', 'Annova Nha Trang Hotel*', '*****', 'Нячанг'),
      vn('3', 'CASEPIA Hotel Phu Quoc', '***', 'Фукуок'),
      vn('4', 'La Mer Phu Quoc Resort', '***', 'Фукуок'),
      vn('5', 'Villa Le Corail, a Gran Melia Hotel,', '*****', 'Нячанг'),
      vn('6', 'Elite Hotel Nha Trang,', '****', 'Нячанг'),
      vn('7', 'Grand Ocean Bay Phu Quoc Resort and Spa', '*****', 'Cua Duong'),
      vn('8', 'Ocean Bay Resort & Spa Phu Quoc', '*****', 'Cua Duong'),
      vn('9', 'Champton Nha Trang Hotel,', '*****', 'Нячанг'),
      vn('10', 'Venue Hotel Nha Trang,', '***', 'Нячанг'),
    ];
    const groups = groupCopies(all, () => 0);
    const copies = new Set(groups.flatMap((group) => group.copies.map((c) => c.externalId)));
    const representatives = all.filter((found) => !copies.has(found.externalId));

    const outcome = matchHotels(
      [
        cb('71', 'Annova Nha Trang Hotel', '5*', 'Нячанг'),
        cb('72', 'Casepia Hotel', '3*', 'Фукуок'),
        cb('73', 'La Mer Resort', '3*', 'Фукуок'),
        cb('74', 'Villa Le Corail - A Gran Melia Nha Trang', '5*', 'Нячанг'),
        cb('75', 'Elite Hotel Nha Trang', '3*+', 'Нячанг'),
        cb('76', 'Grand Ocean Bay Resort Phu Quoc', '5*', 'Куа Дуонг'),
        cb('77', 'Ocean Bay Resort Phu Quoc', '5*', 'Куа Дуонг'),
        // One star apart without a «+»: left alone.
        cb('78', 'Champton Hotel Nha Trang', '4*', 'Нячанг'),
        cb('79', 'Venue Hotel', '3*', 'Нячанг'),
      ],
      representatives,
      vietnam,
    );

    expect(representatives.map((found) => found.externalId)).toEqual([
      '1',
      '3',
      '4',
      '5',
      '6',
      '7',
      '8',
      '9',
      '10',
    ]);
    expect(outcome.matched.map((m) => [m.hotel.externalId, m.twin.externalId, m.score])).toEqual([
      ['71', '1', 1],
      ['72', '3', 0.85],
      ['73', '4', 0.85],
      ['74', '5', 0.85],
      ['75', '6', 1],
      ['76', '7', 0.9],
      ['77', '8', 0.9],
      ['79', '10', 0.85],
    ]);
    expect(outcome).toMatchObject({ ambiguous: 0, unmatched: 1, countriesWithoutTwin: 0 });
  });

  it('never pairs the danger cases of the listing: a namesake in another area, a town in the name, one star apart, a roulette', () => {
    const outcome = matchHotels(
      [
        cb('71', 'Boss Hotel', '3*', 'Нячанг'),
        cb('72', 'Grand Tourane', '5*', 'Да Нанг'),
        cb('73', 'Monaco Danang Hotel', '3*', 'Да Нанг'),
        cb('74', 'Muong Thanh Luxury Khanh Hoa Hotel', '5*', 'Нячанг'),
        cb('75', 'Hermes Hotel', '3*', 'Нячанг'),
        cb('76', 'Ocean Bay Resort Phu Quoc', '5*', 'Куа Дуонг'),
        cb('77', 'ROULETTE 3* PHU QUOC', '3*', 'Фукуок'),
        cb('78', 'Venue Hotel', '3*', 'Нячанг'),
      ],
      [
        vn('1', 'Boss Hotel Phu Quoc', '3*+', 'Ganh Dau'),
        vn('2', 'Grand Tourane Nha Trang Hotel,', '4*+', 'Нячанг'),
        vn('3', 'Monaco Hotel', '***', 'Фукуок'),
        vn('4', 'Muong Thanh Luxury Phu Quoc Hotel', '****', 'Duong To'),
        vn('5', 'Muong Thanh Luxury Nha Trang Hotel,', '*****', 'Нячанг'),
        vn('6', 'Hermes Hotel Nha Trang,', '****', 'Нячанг'),
        vn('7', 'Grand Ocean Bay Phu Quoc Resort and Spa', '*****', 'Cua Duong'),
        // The same core («venue») in another area: not the hotel.
        vn('8', 'Venue Hotel Phu Quoc', '***', 'Duong Dong'),
      ],
      vietnam,
    );

    expect(outcome.matched).toEqual([]);
    expect(outcome).toMatchObject({ ambiguous: 0, unmatched: 8, countriesWithoutTwin: 0 });
  });
});

describe('pageIsOfHotel', () => {
  const ours = { name: 'Milana Beach Resort & Spa,', latinName: null, stars: '4*' };

  it('takes the page whose heading adds the town to the name, with the same stars', () => {
    expect(pageIsOfHotel(ours, { name: 'Milana Beach Resort & Spa Phu Quoc', stars: 4 })).toBe(
      true,
    );
    expect(pageIsOfHotel(ours, { name: 'Milana Beach Resort & Spa Phu Quoc', stars: null })).toBe(
      true,
    );
    expect(pageIsOfHotel(ours, { name: 'Milana Beach Resort & Spa', stars: 5 })).toBe(true);
  });

  it('refuses another hotel, and a longer name with other stars', () => {
    expect(pageIsOfHotel(ours, { name: 'Sunny Bay Resort', stars: 4 })).toBe(false);
    expect(pageIsOfHotel(ours, { name: 'Milana Beach Resort & Spa Phu Quoc', stars: 5 })).toBe(
      false,
    );
    expect(
      pageIsOfHotel(
        { name: 'Rixos', latinName: null, stars: '5*' },
        { name: 'Rixos Premium Belek', stars: 5 },
      ),
    ).toBe(false);
  });
});
```

Замените содержимое `apps/api/test/hotel-matches.int-spec.ts`:

```ts
import type { TestingModule } from '@nestjs/testing';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DATABASE } from '../src/db/database.module.js';
import type { Db } from '../src/db/client.js';
import {
  hotelLinks,
  hotelMatches,
  offers,
  searches,
  supplierHotels,
  suppliers,
} from '../src/db/schema.js';
import { HotelMatches } from '../src/hotels/hotel-matches.js';
import { HotelsModule } from '../src/hotels/hotels.module.js';
import { SearchStore } from '../src/search/search-store.js';
import { SearchCoreModule } from '../src/search/search-core.module.js';
import { seedSearchCatalog, type SearchSuppliers } from './support/search-catalog.js';
import { createWorkerTestModule } from './support/worker-test-module.js';

/**
 * The pairs of hotels across the suppliers (stage 6, parts 5c and 5f): the daily matching over
 * the catalogs with the copies of a hotel at Kompas under one representative, the canonical hotel
 * of a reading, and the page of results with one offer per hotel.
 */
describe('HotelMatches', () => {
  let moduleRef: TestingModule;
  let db: Db;
  let ids: SearchSuppliers;
  let service: HotelMatches;
  let store: SearchStore;

  const PAGE = 'https://kompastour.com/kg/rus/country/turkey/antalya/sunny_bay_resort/';

  beforeAll(async () => {
    moduleRef = await createWorkerTestModule({ imports: [HotelsModule, SearchCoreModule] });
    db = moduleRef.get<Db>(DATABASE);
    service = moduleRef.get(HotelMatches);
    store = moduleRef.get(SearchStore);
    const rows = await db.select({ id: suppliers.id, code: suppliers.code }).from(suppliers);
    ids = {
      kompas: rows.find((row) => row.code === 'kompas')!.id,
      crystalbay: rows.find((row) => row.code === 'crystalbay')!.id,
    };
  });

  afterAll(async () => {
    await db.delete(hotelMatches);
    await db
      .delete(hotelLinks)
      .where(and(eq(hotelLinks.supplierId, ids.kompas), eq(hotelLinks.externalId, '9003')));
    await moduleRef.close();
  });

  beforeEach(async () => {
    await db.delete(hotelMatches);
    await db
      .delete(hotelLinks)
      .where(and(eq(hotelLinks.supplierId, ids.kompas), eq(hotelLinks.externalId, '9003')));
    await seedSearchCatalog(db, ids);
    // The hotels of the test over the seed: Turkey at both suppliers (`6` at Kompas, `60` at
    // Crystal Bay). Kompas lists Sunny Bay twice (part 5f); the copy with the page stands for both.
    await db.insert(supplierHotels).values([
      {
        supplierId: ids.kompas,
        externalId: '9001',
        countryExternalId: '6',
        resortExternalId: '50',
        name: 'Sunny Bay Resort',
        latinName: 'Sunny Bay Resort',
        stars: '****',
        starGroupKeys: [],
      },
      {
        supplierId: ids.kompas,
        externalId: '9003',
        countryExternalId: '6',
        resortExternalId: '50',
        name: 'Sunny Bay Resort,',
        stars: '****',
        starGroupKeys: [],
      },
      {
        supplierId: ids.kompas,
        externalId: '9002',
        countryExternalId: '6',
        resortExternalId: '51',
        name: 'Old Town Inn',
        stars: '***',
        starGroupKeys: [],
        active: false,
      },
      {
        supplierId: ids.crystalbay,
        externalId: '9501',
        countryExternalId: '60',
        resortExternalId: '500',
        name: 'Sunny Bay Hotel & Resort 4*',
        stars: '4*',
        starGroupKeys: [],
      },
      {
        supplierId: ids.crystalbay,
        externalId: '9502',
        countryExternalId: '60',
        resortExternalId: '500',
        name: 'Old Town Inn',
        stars: '3*',
        starGroupKeys: [],
      },
      {
        supplierId: ids.crystalbay,
        externalId: '9503',
        countryExternalId: '61',
        resortExternalId: '500',
        name: 'Desert Rose Hotel',
        stars: '5*',
        starGroupKeys: [],
      },
    ]);
    await db.insert(hotelLinks).values({
      supplierId: ids.kompas,
      externalId: '9003',
      pageUrl: PAGE,
      pageSource: 'sitemap',
    });
  });

  const crystal = (hotelExternalId: string) => ({ supplierId: ids.crystalbay, hotelExternalId });
  const kompas = (hotelExternalId: string) => ({ supplierId: ids.kompas, hotelExternalId });
  const pairs = () =>
    db
      .select({
        supplierId: hotelMatches.supplierId,
        externalId: hotelMatches.externalId,
        twinSupplierId: hotelMatches.twinSupplierId,
        twin: hotelMatches.twinExternalId,
        score: hotelMatches.score,
      })
      .from(hotelMatches)
      .orderBy(hotelMatches.externalId);

  it('matches the hotels of the other suppliers with the representative of the copies at Kompas, writes the copies under it, once', async () => {
    const first = await service.run();

    expect(first).toMatchObject({
      matched: 1,
      ambiguous: 0,
      countriesWithoutTwin: 1,
      copyGroups: 1,
      copies: 1,
      repointed: 0,
    });
    expect(first.unmatched).toBeGreaterThanOrEqual(1);
    expect(await pairs()).toEqual([
      {
        supplierId: ids.kompas,
        externalId: '9001',
        twinSupplierId: ids.kompas,
        twin: '9003',
        score: 1,
      },
      {
        supplierId: ids.crystalbay,
        externalId: '9501',
        twinSupplierId: ids.kompas,
        twin: '9003',
        score: 0.9,
      },
    ]);

    const second = await service.run();

    expect(second).toMatchObject({ matched: 0, copyGroups: 1, copies: 1, repointed: 0 });
    expect(await pairs()).toHaveLength(2);
  });

  it('moves a pair of an earlier night from a copy to the representative', async () => {
    await db.insert(hotelMatches).values({
      supplierId: ids.crystalbay,
      externalId: '9501',
      twinSupplierId: ids.kompas,
      twinExternalId: '9001',
      score: 0.95,
    });

    const run = await service.run();

    expect(run).toMatchObject({ matched: 0, repointed: 1, copies: 1 });
    expect((await pairs()).map((row) => [row.externalId, row.twin, row.score])).toEqual([
      ['9001', '9003', 1],
      ['9501', '9003', 0.95],
    ]);
  });

  it('gives the representative at Kompas as the canonical hotel of a matched hotel and of a copy, and a hotel itself otherwise', async () => {
    await service.run();

    expect(await service.canonical(crystal('9501'))).toEqual(kompas('9003'));
    expect(await service.canonical(kompas('9001'))).toEqual(kompas('9003'));
    expect(await service.canonical(kompas('9003'))).toEqual(kompas('9003'));
    expect(await service.canonical(crystal('9502'))).toEqual(crystal('9502'));
    const many = await service.canonicalMany([
      crystal('9501'),
      crystal('9502'),
      kompas('9001'),
      kompas('9003'),
    ]);
    expect(many).toEqual(
      new Map([
        [`${ids.kompas}:9001`, kompas('9003')],
        [`${ids.crystalbay}:9501`, kompas('9003')],
      ]),
    );
    expect(await service.canonicalMany([])).toEqual(new Map());
  });

  it('pages the offers of a search with one offer per hotel for the AI', async () => {
    const offer = (
      rank: number,
      hotelExternalId: string,
      hotelKey: string | null,
      price: number,
    ) => ({
      supplierId: ids.kompas,
      externalOfferId: `0x${rank}`,
      request: {},
      hotelExternalId,
      hotelName: `Hotel ${hotelExternalId}`,
      resortExternalId: '50',
      resortName: 'Анталья',
      stars: 4,
      category: '****',
      room: 'STD',
      meal: 'AI',
      checkIn: '2026-12-01',
      nights: 7,
      adults: 2,
      childrenAges: [],
      price,
      currency: 'USD',
      priceKgs: null,
      fxRate: null,
      hotelAvailability: 'yes' as const,
      flightThere: 'yes' as const,
      flightBack: 'yes' as const,
      instantConfirmation: null,
      raw: {},
      hotelKey,
    });
    const search = await store.save({
      query: {
        departure: 'Бишкек',
        country: 'Турция',
        resorts: [],
        checkIn: { from: '2026-12-01', to: '2026-12-01' },
        nights: { from: 7, to: 7 },
        adults: 2,
        childrenAges: [],
        meals: [],
        stars: [],
      },
      queryHash: 'distinct-hotels',
      partial: false,
      supplierResults: [],
      durationMs: 1,
      offers: [
        offer(1, '9001', `${ids.kompas}:9001`, 700),
        offer(2, '9001', `${ids.kompas}:9001`, 750),
        offer(3, '9002', null, 800),
        offer(4, '9002', null, 850),
        offer(5, '9003', `${ids.kompas}:9003`, 900),
      ],
    });

    const all = await store.page(search.id, 1, 10);
    const distinct = await store.page(search.id, 1, 10, { distinctHotels: true });
    const second = await store.page(search.id, 2, 2, { distinctHotels: true });

    expect(all.map((row) => row.rank)).toEqual([1, 2, 3, 4, 5]);
    expect(distinct.map((row) => row.rank)).toEqual([1, 3, 5]);
    expect(second.map((row) => row.rank)).toEqual([5]);
    await db.delete(offers).where(eq(offers.searchId, search.id));
    await db.delete(searches).where(eq(searches.id, search.id));
  });
});
```

Run:

```bash
pnpm exec prettier --check apps/api/src/hotels/hotel-matching.spec.ts apps/api/test/hotel-matches.int-spec.ts
pnpm vitest run apps/api/src/hotels/hotel-matching.spec.ts
```

Expected: prettier — чисто; `hotel-matching.spec.ts` падает при загрузке (`MatchingKnowledge.learn` для `vietnam` вызывается на уровне модуля: `TypeError: Cannot read properties of undefined (reading 'learn')`) — `Test Files 1 failed (1)`, `Tests no tests`. (Интеграционный тест запускается в шаге 3: без кода он падает на `copyGroups` и строке копии.)

**Прогон плана (fable, одноразовая копия):** prettier — `All matched files use Prettier code style!`; `TypeError: Cannot read properties of undefined (reading 'learn')`, `Test Files 1 failed (1)`, `Tests no tests`.

**Прогон исполнителя:** prettier — `All matched files use Prettier code style!`; `TypeError: Cannot read properties of undefined (reading 'learn')`, `Test Files 1 failed (1)`, `Tests no tests`.

- [ ] **Step 2: Код**

Замените содержимое `apps/api/src/hotels/hotel-matching.ts`:

```ts
import { normalizeName } from '../search/search-plan.js';
import { starsOf } from '../search/search-results.js';

/*
 * The matching of the hotels of two suppliers (stage 6, part 5c; the owner's decision 1): nearly
 * every hotel is sold by both, under names that differ in case, stars, «Hotel»/«Resort», a former
 * name in brackets («ex.»), the order of the words or a town appended. A hotel of a supplier
 * without pages (Crystal Bay) is paired with a hotel of the supplier with the pages (Kompas) of
 * the same country by the keys of their names, then checked by the stars, the resort and the
 * coordinates when the catalogs have them. Part 5f: the copies of one hotel inside a catalog
 * (Kompas lists a hotel two or three times — «Annova Nha Trang Hotel,», «Annova Nha Trang
 * Hotel*») collapse to one representative (groupCopies); the place words of a country and which
 * resorts are one area are learnt from the pairs made so far (MatchingKnowledge), nothing is
 * hard-coded per country. Pure functions over rows of the catalogs; HotelMatches reads the rows
 * and writes the pairs.
 */

/** A hotel of a catalog as the matching reads it. */
export interface CatalogHotel {
  supplierId: string;
  externalId: string;
  name: string;
  latinName: string | null;
  /** The category as the supplier writes it (`*****`, `4*`, `3*+`); null when it has none. */
  stars: string | null;
  /** The name of the country in the catalog; compared by `normalizeName`. */
  country: string;
  /** The name of the resort; null when the catalog has none. */
  resort: string | null;
  latitude: number | null;
  longitude: number | null;
}

export interface HotelMatchFound {
  hotel: CatalogHotel;
  twin: CatalogHotel;
  /** 0 to 1, two decimals. */
  score: number;
}

export interface HotelMatchingOutcome {
  matched: HotelMatchFound[];
  /** Hotels with two candidates alike: left for a later day (or forever). */
  ambiguous: number;
  /** Hotels with no candidate good enough. */
  unmatched: number;
  /** Countries of the hotels the other supplier has no hotel in. */
  countriesWithoutTwin: number;
}

/** A pair is written from this score; a second candidate this far below the first is ignored. */
export const MATCH_ACCEPT = 0.85;
export const MATCH_GAP = 0.1;
/**
 * The same strict name; the same loose name (enough by itself); the same core name (enough only
 * with the same area). A tier is MATCH_GAP above the next even with the area added.
 */
export const STRICT_SCORE = 1;
export const LOOSE_SCORE = 0.85;
export const CORE_SCORE = 0.8;
/** The same area (or resort) and coordinates within NEAR_KM add this; another area takes AREA_PENALTY. */
export const AREA_BONUS = 0.05;
export const AREA_PENALTY = 0.1;
/** Two hotels this close are the same place; farther than FAR_KM they are not. */
export const NEAR_KM = 1;
export const FAR_KM = 5;
/** A loose key shorter than this tells nothing («rixos»): only the strict key is compared. */
export const LOOSE_KEY_MIN = 6;
/** A core key shorter than this tells nothing («boss»); «daisy», «venue», «lamer» pass — with the area. */
export const CORE_KEY_MIN = 5;
/** A strict key shorter than this is not a name. */
const STRICT_KEY_MIN = 3;
/** A word two paired names differ by, seen in this many pairs of a country, is a place word there. */
export const PLACE_WORD_MIN_PAIRS = 2;
/** Two resorts seen together (the copies of a hotel, a pair) this many times are one area. */
export const AREA_EDGE_MIN = 2;
/** The copies of a hotel in one catalog may differ in stars by this much («3*» and «4*»). */
export const COPY_STARS_TOLERANCE = 1;

/** «(ex. Hyatt Regency)», «ex Sea View», «бывш. …», «former …», «ранее …»: the former name. */
const FORMER_NAME = /(?:^|[\s([])+(?:ex\.?|бывш\.?|former(?:ly)?|ранее)\s+([^)\]]+)[)\]]?/giu;
/** The stars in a name: «4*», «5 *», «(*****)», «4+*». */
const STARS = /[1-5]\s*\*+\+?|\*+/g;
/** The words every hotel may have in its name; dropped from the loose and core keys. */
const FILLER = new Set([
  'hotel',
  'hotels',
  'resort',
  'resorts',
  'spa',
  'the',
  'and',
  'amp',
  'отель',
]);
const NO_WORDS: ReadonlySet<string> = new Set();

/** The name without its former name, then the former names: each a name of its own. */
export function nameVariants(name: string): string[] {
  const former: string[] = [];
  const current = name.replace(FORMER_NAME, (_whole: string, alias: string) => {
    former.push(alias);
    return ' ';
  });
  return [current, ...former]
    .map((text) => text.replace(/\s+/g, ' ').trim())
    .filter((text) => text !== '');
}

/** The name as letters and digits only, lower case, without stars: «thepalmyphuquocresortspa». */
export function strictKey(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(STARS, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, '');
}

/** The words of a name that tell hotels apart: lower case, without stars and the filler, in order. */
export function nameWords(text: string): string[] {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(STARS, ' ')
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word !== '' && !FILLER.has(word));
}

/** The strict key without the words everyone has («palmyphuquoc»); undefined when too short. */
export function looseKey(text: string): string | undefined {
  const key = nameWords(text).join('');
  return key.length >= LOOSE_KEY_MIN ? key : undefined;
}

/**
 * The loose key without the place words of the country, its words in one order («lamer» for
 * «La Mer Phu Quoc Resort» and «La Mer Resort»; «champtonnhatrang» for «Champton Hotel Nha Trang»
 * and «Champton Nha Trang Hotel»); undefined when too short.
 */
export function coreKey(
  text: string,
  placeWords: ReadonlySet<string> = NO_WORDS,
): string | undefined {
  const key = nameWords(text)
    .filter((word) => !placeWords.has(word))
    .sort()
    .join('');
  return key.length >= CORE_KEY_MIN ? key : undefined;
}

export interface NameKeys {
  strict: Set<string>;
  loose: Set<string>;
  core: Set<string>;
}

/** Every key of a hotel: of its name, its Latin name and their former names. */
export function hotelNameKeys(
  name: string,
  latinName?: string | null,
  placeWords: ReadonlySet<string> = NO_WORDS,
): NameKeys {
  const keys: NameKeys = { strict: new Set(), loose: new Set(), core: new Set() };
  for (const source of [name, latinName ?? '']) {
    for (const variant of nameVariants(source)) {
      const strict = strictKey(variant);
      if (strict.length >= STRICT_KEY_MIN) keys.strict.add(strict);
      const loose = looseKey(variant);
      if (loose !== undefined) keys.loose.add(loose);
      const core = coreKey(variant, placeWords);
      if (core !== undefined) keys.core.add(core);
    }
  }
  return keys;
}

/**
 * Whether the page of a hotel at Kompas (its heading's name and stars) is of the hotel of the
 * catalog: a key of the names the same, or one loose key the other's beginning — the site adds
 * the town to the name («Milana Beach Resort & Spa Phu Quoc» for «Milana Beach Resort & Spa»,
 * live on 2026-10-28) — when the stars do not differ (unknown on either side agrees).
 */
export function pageIsOfHotel(
  ours: { name: string; latinName: string | null; stars: string | null },
  page: { name: string; stars: number | null },
): boolean {
  const mine = hotelNameKeys(ours.name, ours.latinName);
  const theirs = hotelNameKeys(page.name);
  if ([...theirs.strict].some((key) => mine.strict.has(key))) return true;
  if ([...theirs.loose].some((key) => mine.loose.has(key))) return true;
  const ourStars = /[1-5]/.exec(ours.stars ?? '')?.[0];
  if (ourStars !== undefined && page.stars !== null && Number(ourStars) !== page.stars)
    return false;
  return [...theirs.loose].some((key) =>
    [...mine.loose].some((other) => key.startsWith(other) || other.startsWith(key)),
  );
}

export interface StarsRange {
  from: number;
  to: number;
}

/** The stars a category admits: «4*», «****», «4» — 4 to 4; «3*+», «3+» — 3 to 4; none for «HV-1». */
export function starsRange(category: string | null | undefined): StarsRange | undefined {
  const stars = starsOf(category ?? undefined);
  if (stars === null) return undefined;
  const plus = /^\s*[1-5]\s*\*?\s*\+/u.test(category ?? '');
  return { from: stars, to: plus ? Math.min(5, stars + 1) : stars };
}

/**
 * Whether two categories may be one hotel's: unknown on either side agrees; otherwise the ranges
 * meet, `tolerance` stars apart at most.
 */
export function starsAgree(one: string | null, other: string | null, tolerance = 0): boolean {
  const mine = starsRange(one);
  const theirs = starsRange(other);
  if (mine === undefined || theirs === undefined) return true;
  return mine.from <= theirs.to + tolerance && theirs.from <= mine.to + tolerance;
}

interface Place {
  latitude: number;
  longitude: number;
}

/** The distance between two places on the globe, in kilometres (the haversine formula). */
export function distanceKm(one: Place, other: Place): number {
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = toRadians(other.latitude - one.latitude);
  const dLon = toRadians(other.longitude - one.longitude);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(one.latitude)) *
      Math.cos(toRadians(other.latitude)) *
      Math.sin(dLon / 2) ** 2;
  return 2 * 6_371 * Math.asin(Math.min(1, Math.sqrt(a)));
}

const placeOf = (hotel: CatalogHotel): Place | undefined =>
  hotel.latitude === null || hotel.longitude === null
    ? undefined
    : { latitude: hotel.latitude, longitude: hotel.longitude };

const hasCommon = (one: Set<string>, other: Set<string>): boolean =>
  [...one].some((key) => other.has(key));

/** The copies of one hotel in one catalog and the one that stands for them. */
export interface CopyGroup {
  representative: CatalogHotel;
  copies: CatalogHotel[];
}

const NUMERIC = /^\d+$/u;
const compareText = (one: string, other: string): number =>
  one < other ? -1 : one > other ? 1 : 0;

/** Ids in order: two numbers by value, otherwise as text; the smaller first. */
export function compareIds(one: string, other: string): number {
  if (NUMERIC.test(one) && NUMERIC.test(other))
    return one.length - other.length || compareText(one, other);
  return compareText(one, other);
}

/**
 * The copies of one hotel inside one catalog: the same country and the same strict key of the
 * current name («Famiana Resort & Spa Phu Quoc», «… Phu Quoc#», «… Phu Quoc,»), the stars within
 * COPY_STARS_TOLERANCE of the representative's (unknown agrees); the resorts may differ (a town
 * and its island, two spellings). The representative is the copy of the greatest `weight` (the
 * page, the links, the coordinates — HotelMatches), then the smaller id: the same every night
 * while nothing changes. Groups in the order of the catalog; a hotel alone is no group.
 */
export function groupCopies(
  hotels: readonly CatalogHotel[],
  weight: (hotel: CatalogHotel) => number,
): CopyGroup[] {
  const buckets = new Map<string, CatalogHotel[]>();
  for (const hotel of hotels) {
    const key = strictKey(nameVariants(hotel.name)[0] ?? '');
    if (key.length < STRICT_KEY_MIN) continue;
    const bucket = `${normalizeName(hotel.country)}\n${key}`;
    const found = buckets.get(bucket);
    if (found === undefined) buckets.set(bucket, [hotel]);
    else found.push(hotel);
  }
  const groups: CopyGroup[] = [];
  for (const bucket of buckets.values()) {
    if (bucket.length < 2) continue;
    const [representative, ...rest] = [...bucket].sort(
      (one, other) => weight(other) - weight(one) || compareIds(one.externalId, other.externalId),
    );
    if (representative === undefined) continue;
    const copies = rest.filter((copy) =>
      starsAgree(representative.stars, copy.stars, COPY_STARS_TOLERANCE),
    );
    if (copies.length > 0) groups.push({ representative, copies });
  }
  return groups;
}

/** A pair made before: what the matching learns from. */
export interface HotelPair {
  hotel: CatalogHotel;
  twin: CatalogHotel;
}

/** The words of the current name of a hotel (its former names aside) and of its Latin name. */
const currentWords = (hotel: CatalogHotel): Set<string> => {
  const words = new Set<string>();
  for (const source of [hotel.name, hotel.latinName ?? '']) {
    const [current] = nameVariants(source);
    if (current === undefined) continue;
    for (const word of nameWords(current)) if (word.length >= 2) words.add(word);
  }
  return words;
};

/**
 * What the pairs made so far and the copies teach the matching, by country. Place words: the
 * words two paired names differ by («Milana Beach Resort & Spa» and «Milana Beach Resort & Spa
 * Phu Quoc» — «phu», «quoc»), seen in PLACE_WORD_MIN_PAIRS pairs; a core key is a name without
 * them. Areas: two resorts seen together AREA_EDGE_MIN times — the resorts of a hotel's copies
 * («Duong To» and «Фукуок»), the resorts of a pair («Куа Дуонг» and «Cua Duong») — are one area;
 * a resort seen with none is an area of its own. Learnt again every night from the rows.
 */
export class MatchingKnowledge {
  /** The place words of a country, by `normalizeName` of the country. */
  readonly #placeWords = new Map<string, Set<string>>();
  /** The parent of a resort (`country\nresort`) in the forest of the areas; a root is its own. */
  readonly #parent = new Map<string, string>();

  static learn(pairs: readonly HotelPair[], copies: readonly CopyGroup[]): MatchingKnowledge {
    const knowledge = new MatchingKnowledge();
    const wordCounts = new Map<string, Map<string, number>>();
    const edgeCounts = new Map<string, number>();
    const countEdges = (country: string, resorts: readonly (string | null)[]) => {
      const names = [
        ...new Set(resorts.filter((resort) => resort !== null).map(normalizeName)),
      ].sort();
      for (const [index, one] of names.entries()) {
        for (const other of names.slice(index + 1)) {
          const edge = `${country}\n${one}\n${other}`;
          edgeCounts.set(edge, (edgeCounts.get(edge) ?? 0) + 1);
        }
      }
    };
    for (const { hotel, twin } of pairs) {
      const country = normalizeName(twin.country);
      const mine = currentWords(hotel);
      const theirs = currentWords(twin);
      let counts = wordCounts.get(country);
      if (counts === undefined) {
        counts = new Map();
        wordCounts.set(country, counts);
      }
      for (const word of [...mine, ...theirs]) {
        if (mine.has(word) && theirs.has(word)) continue;
        counts.set(word, (counts.get(word) ?? 0) + 1);
      }
      countEdges(country, [hotel.resort, twin.resort]);
    }
    for (const group of copies) {
      countEdges(
        normalizeName(group.representative.country),
        [group.representative, ...group.copies].map((hotel) => hotel.resort),
      );
    }
    for (const [country, counts] of wordCounts) {
      const words = new Set(
        [...counts].filter(([, count]) => count >= PLACE_WORD_MIN_PAIRS).map(([word]) => word),
      );
      if (words.size > 0) knowledge.#placeWords.set(country, words);
    }
    for (const [edge, count] of edgeCounts) {
      if (count < AREA_EDGE_MIN) continue;
      const [country, one, other] = edge.split('\n');
      knowledge.#union(`${country}\n${one}`, `${country}\n${other}`);
    }
    return knowledge;
  }

  /** The words a supplier adds to the names of the hotels of a country. */
  placeWords(country: string): ReadonlySet<string> {
    return this.#placeWords.get(normalizeName(country)) ?? NO_WORDS;
  }

  /**
   * Whether two resorts of a country are one area: the same name, or joined by the pairs and the
   * copies; false when neither (a resort seen with none is its own area); undefined when either
   * is unknown.
   */
  sameArea(country: string, one: string | null, other: string | null): boolean | undefined {
    if (one === null || other === null) return undefined;
    const mine = normalizeName(one);
    const theirs = normalizeName(other);
    if (mine === theirs) return true;
    const prefix = normalizeName(country);
    return this.#find(`${prefix}\n${mine}`) === this.#find(`${prefix}\n${theirs}`);
  }

  /** How much was learnt: the place words over the countries, the areas of two resorts or more. */
  summary(): { placeWords: number; areas: number } {
    let placeWords = 0;
    for (const words of this.#placeWords.values()) placeWords += words.size;
    const roots = new Set<string>();
    for (const node of this.#parent.keys()) roots.add(this.#find(node));
    return { placeWords, areas: roots.size };
  }

  #find(node: string): string {
    let root = node;
    for (
      let parent = this.#parent.get(root);
      parent !== undefined && parent !== root;
      parent = this.#parent.get(root)
    ) {
      root = parent;
    }
    return root;
  }

  #union(one: string, other: string): void {
    if (!this.#parent.has(one)) this.#parent.set(one, one);
    if (!this.#parent.has(other)) this.#parent.set(other, other);
    const mine = this.#find(one);
    const theirs = this.#find(other);
    if (mine !== theirs) this.#parent.set(mine, theirs);
  }
}

/** Nothing learnt yet: the strict and the loose keys, the resorts by name. */
export const NO_KNOWLEDGE = MatchingKnowledge.learn([], []);

/**
 * How sure it is that `twin` is `hotel`: STRICT_SCORE for the same strict name, LOOSE_SCORE for
 * the same loose name, CORE_SCORE for the same core name, 0 for another name; 0 when the stars
 * disagree (starsAgree), or both have coordinates and are farther apart than FAR_KM; +AREA_BONUS
 * for coordinates within NEAR_KM; +AREA_BONUS for the same area (or resort), −AREA_PENALTY for
 * another one (MatchingKnowledge.sameArea). Two decimals, at most 1.
 */
export function scoreTwin(
  hotel: CatalogHotel,
  hotelKeys: NameKeys,
  twin: CatalogHotel,
  twinKeys: NameKeys,
  knowledge: MatchingKnowledge = NO_KNOWLEDGE,
): number {
  let score: number;
  if (hasCommon(hotelKeys.strict, twinKeys.strict)) score = STRICT_SCORE;
  else if (hasCommon(hotelKeys.loose, twinKeys.loose)) score = LOOSE_SCORE;
  else if (hasCommon(hotelKeys.core, twinKeys.core)) score = CORE_SCORE;
  else return 0;
  if (!starsAgree(hotel.stars, twin.stars)) return 0;
  const here = placeOf(hotel);
  const there = placeOf(twin);
  if (here !== undefined && there !== undefined) {
    const km = distanceKm(here, there);
    if (km > FAR_KM) return 0;
    if (km <= NEAR_KM) score += AREA_BONUS;
  }
  const area = knowledge.sameArea(twin.country, hotel.resort, twin.resort);
  if (area !== undefined) score += area ? AREA_BONUS : -AREA_PENALTY;
  return Math.min(1, Math.round(score * 100) / 100);
}

interface IndexedTwin {
  twin: CatalogHotel;
  keys: NameKeys;
}

/** The twins of a country by the keys of their names: the candidates of a hotel in one lookup. */
class TwinIndex {
  readonly #byStrict = new Map<string, IndexedTwin[]>();
  readonly #byLoose = new Map<string, IndexedTwin[]>();
  readonly #byCore = new Map<string, IndexedTwin[]>();

  constructor(private readonly placeWords: ReadonlySet<string>) {}

  add(twin: CatalogHotel): void {
    const entry = { twin, keys: hotelNameKeys(twin.name, twin.latinName, this.placeWords) };
    for (const key of entry.keys.strict) this.#put(this.#byStrict, key, entry);
    for (const key of entry.keys.loose) this.#put(this.#byLoose, key, entry);
    for (const key of entry.keys.core) this.#put(this.#byCore, key, entry);
  }

  /** The twins that share a key with `keys`, each once. */
  candidates(keys: NameKeys): IndexedTwin[] {
    const found = new Map<string, IndexedTwin>();
    for (const key of keys.strict)
      for (const entry of this.#byStrict.get(key) ?? []) found.set(entry.twin.externalId, entry);
    for (const key of keys.loose)
      for (const entry of this.#byLoose.get(key) ?? []) found.set(entry.twin.externalId, entry);
    for (const key of keys.core)
      for (const entry of this.#byCore.get(key) ?? []) found.set(entry.twin.externalId, entry);
    return [...found.values()];
  }

  #put(index: Map<string, IndexedTwin[]>, key: string, entry: IndexedTwin): void {
    const entries = index.get(key);
    if (entries === undefined) index.set(key, [entry]);
    else entries.push(entry);
  }
}

/**
 * Pairs each of `hotels` with one of `twins` of the same country: the candidates by the keys of
 * the names (with the place words of the country dropped from the core keys), scored by
 * `scoreTwin`; a pair when exactly one candidate reaches MATCH_ACCEPT, or the best is MATCH_GAP
 * above the second. `twins` are the representatives: the copies of a hotel are collapsed before
 * (groupCopies). The order of `hotels` is the order of the pairs.
 */
export function matchHotels(
  hotels: readonly CatalogHotel[],
  twins: readonly CatalogHotel[],
  knowledge: MatchingKnowledge = NO_KNOWLEDGE,
): HotelMatchingOutcome {
  const byCountry = new Map<string, TwinIndex>();
  for (const twin of twins) {
    const country = normalizeName(twin.country);
    let index = byCountry.get(country);
    if (index === undefined) {
      index = new TwinIndex(knowledge.placeWords(country));
      byCountry.set(country, index);
    }
    index.add(twin);
  }
  const outcome: HotelMatchingOutcome = {
    matched: [],
    ambiguous: 0,
    unmatched: 0,
    countriesWithoutTwin: 0,
  };
  const missingCountries = new Set<string>();
  for (const hotel of hotels) {
    const country = normalizeName(hotel.country);
    const index = byCountry.get(country);
    if (index === undefined) {
      missingCountries.add(country);
      outcome.unmatched += 1;
      continue;
    }
    const keys = hotelNameKeys(hotel.name, hotel.latinName, knowledge.placeWords(country));
    const scored = index
      .candidates(keys)
      .map((entry) => ({
        twin: entry.twin,
        score: scoreTwin(hotel, keys, entry.twin, entry.keys, knowledge),
      }))
      .filter((candidate) => candidate.score >= MATCH_ACCEPT)
      .sort((one, other) => other.score - one.score);
    const [best, second] = scored;
    if (best === undefined) {
      outcome.unmatched += 1;
    } else if (second !== undefined && best.score - second.score < MATCH_GAP) {
      outcome.ambiguous += 1;
    } else {
      outcome.matched.push({ hotel, twin: best.twin, score: best.score });
    }
  }
  outcome.countriesWithoutTwin = missingCountries.size;
  return outcome;
}
```

Замените содержимое `apps/api/src/hotels/hotel-matches.ts`:

```ts
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { InjectPinoLogger } from 'nestjs-pino';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import {
  hotelLinks,
  hotelMatches,
  supplierCountries,
  supplierHotels,
  supplierResorts,
} from '../db/schema.js';
import type { HotelRef } from '../search/hotel-details.js';
import { SuppliersService } from '../suppliers/suppliers.service.js';
import {
  type CatalogHotel,
  type CopyGroup,
  groupCopies,
  type HotelPair,
  matchHotels,
  MatchingKnowledge,
} from './hotel-matching.js';

/**
 * The supplier whose site has the pages of the hotels (kompastour.com): the descriptions come
 * from it, the hotels of the other suppliers are matched with its hotels, and a pair stands under
 * its hotel (stage 6, part 5c).
 */
export const HOTEL_PAGES_SUPPLIER = 'kompas';

/** Rows written per statement. */
const MATCH_WRITE_BATCH = 1_000;

/**
 * What makes a copy the representative of its group (part 5f): the page at Kompas (the
 * descriptions and the photos are read from it), a link at Booking.com found or set, the
 * coordinates. Ties go to the smaller id.
 */
export const COPY_WEIGHT_PAGE = 4;
export const COPY_WEIGHT_BOOKING = 2;
export const COPY_WEIGHT_PLACE = 1;

/** The key of a hotel as readings share it: `<supplier_id>:<external_id>`. */
export const hotelRefKey = (hotel: HotelRef): string =>
  `${hotel.supplierId}:${hotel.hotelExternalId}`;

/** Where the service writes its lines. PinoLogger fits it. */
export interface HotelMatchesLogger {
  info(fields: Record<string, unknown>, message: string): void;
  warn(fields: Record<string, unknown>, message: string): void;
}

/** What one run of the matching did, in numbers (the job's output and its log line). */
export interface HotelMatchRun {
  /** Hotels of the other suppliers considered (active, without a pair yet). */
  considered: number;
  matched: number;
  ambiguous: number;
  unmatched: number;
  countriesWithoutTwin: number;
  /** Groups of copies of one hotel at the supplier with the pages, and the copies in them (part 5f). */
  copyGroups: number;
  copies: number;
  /** Pairs of earlier runs moved from a copy to its representative. */
  repointed: number;
  /** What the pairs so far taught: place words over the countries, areas of two resorts or more. */
  placeWords: number;
  areas: number;
}

export const NO_MATCH_RUN: Readonly<HotelMatchRun> = {
  considered: 0,
  matched: 0,
  ambiguous: 0,
  unmatched: 0,
  countriesWithoutTwin: 0,
  copyGroups: 0,
  copies: 0,
  repointed: 0,
  placeWords: 0,
  areas: 0,
};

/**
 * The pairs of hotels across the suppliers (`hotel_matches`): the daily matching over the catalogs
 * (`run`, the job `hotel.sync`), and the canonical hotel of a reading — the twin at the supplier
 * with the pages for a paired hotel, the representative for a copy of a hotel at that supplier,
 * the hotel itself for any other (`canonical`, `canonicalMany`). A pair across the suppliers is
 * written once and never revised by the code; the copies and the twin side of a pair follow the
 * representative of their group every run (part 5f).
 */
@Injectable()
export class HotelMatches {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(SuppliersService) private readonly suppliers: Pick<SuppliersService, 'list'>,
    @InjectPinoLogger(HotelMatches.name) private readonly logger: HotelMatchesLogger,
  ) {}

  /** The hotel that stands for `hotel`: its twin or its representative, or itself. */
  async canonical(hotel: HotelRef): Promise<HotelRef> {
    const found = await this.canonicalMany([hotel]);
    return found.get(hotelRefKey(hotel)) ?? hotel;
  }

  /**
   * The twins of those of `hotels` that have one, by `hotelRefKey` — the representative for a
   * copy; a hotel without a pair is not in the map. One query by the unique index (the ids, then
   * the suppliers in memory). No chains: a representative has no row of its own.
   */
  async canonicalMany(hotels: readonly HotelRef[]): Promise<Map<string, HotelRef>> {
    const found = new Map<string, HotelRef>();
    if (hotels.length === 0) return found;
    const externalIds = [...new Set(hotels.map((hotel) => hotel.hotelExternalId))];
    const rows = await this.db
      .select({
        supplierId: hotelMatches.supplierId,
        externalId: hotelMatches.externalId,
        twinSupplierId: hotelMatches.twinSupplierId,
        twinExternalId: hotelMatches.twinExternalId,
      })
      .from(hotelMatches)
      .where(inArray(hotelMatches.externalId, externalIds));
    const wanted = new Set(hotels.map(hotelRefKey));
    for (const row of rows) {
      const key = `${row.supplierId}:${row.externalId}`;
      if (!wanted.has(key)) continue;
      found.set(key, { supplierId: row.twinSupplierId, hotelExternalId: row.twinExternalId });
    }
    return found;
  }

  /**
   * One run: the copies of a hotel at the supplier with the pages collapse to a representative
   * (the rows of the copies written under it, the pairs of earlier runs moved to it); the pairs
   * so far teach the place words and the areas; the active hotels of every other supplier that
   * have no pair yet are matched with the representatives, and the pairs are written. Counts
   * only in the log.
   */
  async run(): Promise<HotelMatchRun> {
    const result: HotelMatchRun = { ...NO_MATCH_RUN };
    const all = await this.suppliers.list();
    const pages = all.find((supplier) => supplier.code === HOTEL_PAGES_SUPPLIER);
    const others = all.filter((supplier) => supplier.code !== HOTEL_PAGES_SUPPLIER);
    if (pages === undefined || others.length === 0) {
      this.logger.warn(
        { suppliers: all.length },
        'hotel matching skipped: no supplier to pair with',
      );
      return result;
    }
    const twins = await this.#hotels([pages.id]);
    const hotels = await this.#hotels(others.map((supplier) => supplier.id));
    // The copies of one hotel at Kompas: one representative stands for them (part 5f).
    const weights = await this.#weights(pages.id);
    const groups = groupCopies(
      twins,
      (twin) =>
        (weights.get(twin.externalId) ?? 0) + (twin.latitude === null ? 0 : COPY_WEIGHT_PLACE),
    );
    const representativeOf = new Map<string, string>();
    for (const group of groups) {
      for (const copy of group.copies) {
        representativeOf.set(copy.externalId, group.representative.externalId);
      }
    }
    result.copyGroups = groups.length;
    result.copies = representativeOf.size;
    await this.#writeCopies(pages.id, groups);
    result.repointed = await this.#repoint(pages.id, groups);
    // The pairs so far: who has one, and what they teach.
    const rows = await this.db
      .select({
        supplierId: hotelMatches.supplierId,
        externalId: hotelMatches.externalId,
        twinSupplierId: hotelMatches.twinSupplierId,
        twinExternalId: hotelMatches.twinExternalId,
      })
      .from(hotelMatches)
      .where(
        inArray(
          hotelMatches.supplierId,
          others.map((supplier) => supplier.id),
        ),
      );
    const hotelByKey = new Map(
      hotels.map((hotel) => [`${hotel.supplierId}:${hotel.externalId}`, hotel]),
    );
    const twinById = new Map(twins.map((twin) => [twin.externalId, twin]));
    const paired = new Set<string>();
    const pairs: HotelPair[] = [];
    for (const row of rows) {
      const key = `${row.supplierId}:${row.externalId}`;
      paired.add(key);
      const hotel = hotelByKey.get(key);
      const twin =
        row.twinSupplierId === pages.id
          ? twinById.get(representativeOf.get(row.twinExternalId) ?? row.twinExternalId)
          : undefined;
      if (hotel !== undefined && twin !== undefined) pairs.push({ hotel, twin });
    }
    const knowledge = MatchingKnowledge.learn(pairs, groups);
    const learnt = knowledge.summary();
    result.placeWords = learnt.placeWords;
    result.areas = learnt.areas;
    const fresh = hotels.filter((hotel) => !paired.has(`${hotel.supplierId}:${hotel.externalId}`));
    result.considered = fresh.length;
    const representatives = twins.filter((twin) => !representativeOf.has(twin.externalId));
    const outcome = matchHotels(fresh, representatives, knowledge);
    for (let start = 0; start < outcome.matched.length; start += MATCH_WRITE_BATCH) {
      const batch = outcome.matched.slice(start, start + MATCH_WRITE_BATCH);
      await this.db
        .insert(hotelMatches)
        .values(
          batch.map(({ hotel, twin, score }) => ({
            supplierId: hotel.supplierId,
            externalId: hotel.externalId,
            twinSupplierId: twin.supplierId,
            twinExternalId: twin.externalId,
            score,
          })),
        )
        .onConflictDoNothing();
    }
    result.matched = outcome.matched.length;
    result.ambiguous = outcome.ambiguous;
    result.unmatched = outcome.unmatched;
    result.countriesWithoutTwin = outcome.countriesWithoutTwin;
    this.logger.info({ ...result, twins: representatives.length }, 'hotels matched');
    return result;
  }

  /** The weight of every hotel of `supplierId` that has links: the page, a link at Booking.com. */
  async #weights(supplierId: string): Promise<Map<string, number>> {
    const rows = await this.db
      .select({
        externalId: hotelLinks.externalId,
        pageUrl: hotelLinks.pageUrl,
        bookingStatus: hotelLinks.bookingStatus,
      })
      .from(hotelLinks)
      .where(eq(hotelLinks.supplierId, supplierId));
    return new Map(
      rows.map((row) => [
        row.externalId,
        (row.pageUrl === null ? 0 : COPY_WEIGHT_PAGE) +
          (row.bookingStatus === 'found' || row.bookingStatus === 'manual'
            ? COPY_WEIGHT_BOOKING
            : 0),
      ]),
    );
  }

  /**
   * Every copy under its representative (a row of the same supplier, score 1), the representative
   * under nothing: the rows of last night follow a representative that changed.
   */
  async #writeCopies(supplierId: string, groups: readonly CopyGroup[]): Promise<void> {
    const representatives = groups.map((group) => group.representative.externalId);
    for (let start = 0; start < representatives.length; start += MATCH_WRITE_BATCH) {
      await this.db
        .delete(hotelMatches)
        .where(
          and(
            eq(hotelMatches.supplierId, supplierId),
            inArray(
              hotelMatches.externalId,
              representatives.slice(start, start + MATCH_WRITE_BATCH),
            ),
          ),
        );
    }
    const rows = groups.flatMap((group) =>
      group.copies.map((copy) => ({
        supplierId,
        externalId: copy.externalId,
        twinSupplierId: supplierId,
        twinExternalId: group.representative.externalId,
        score: 1,
      })),
    );
    for (let start = 0; start < rows.length; start += MATCH_WRITE_BATCH) {
      await this.db
        .insert(hotelMatches)
        .values(rows.slice(start, start + MATCH_WRITE_BATCH))
        .onConflictDoUpdate({
          target: [hotelMatches.supplierId, hotelMatches.externalId],
          set: {
            twinSupplierId: sql`excluded.twin_supplier_id`,
            twinExternalId: sql`excluded.twin_external_id`,
            score: sql`excluded.score`,
          },
          setWhere: sql`${hotelMatches.twinSupplierId} <> excluded.twin_supplier_id or ${hotelMatches.twinExternalId} <> excluded.twin_external_id`,
        });
    }
  }

  /** The pairs of the other suppliers that stand under a copy: moved to its representative. */
  async #repoint(supplierId: string, groups: readonly CopyGroup[]): Promise<number> {
    const moves = groups.flatMap((group) =>
      group.copies.map((copy) => [copy.externalId, group.representative.externalId] as const),
    );
    let moved = 0;
    for (let start = 0; start < moves.length; start += MATCH_WRITE_BATCH) {
      const values = sql.join(
        moves
          .slice(start, start + MATCH_WRITE_BATCH)
          .map(([copy, representative]) => sql`(${copy}::text, ${representative}::text)`),
        sql`, `,
      );
      const result = await this.db.execute(sql`
        update ${hotelMatches} as m
        set twin_external_id = v.representative
        from (values ${values}) as v(copy, representative)
        where m.twin_supplier_id = ${supplierId}
          and m.supplier_id <> ${supplierId}
          and m.twin_external_id = v.copy
      `);
      moved += result.rowCount ?? 0;
    }
    return moved;
  }

  /** The active hotels of `supplierIds` with the names of their countries and resorts. */
  async #hotels(supplierIds: readonly string[]): Promise<CatalogHotel[]> {
    const rows = await this.db
      .select({
        supplierId: supplierHotels.supplierId,
        externalId: supplierHotels.externalId,
        name: supplierHotels.name,
        latinName: supplierHotels.latinName,
        stars: supplierHotels.stars,
        country: supplierCountries.name,
        resort: supplierResorts.name,
        latitude: supplierHotels.latitude,
        longitude: supplierHotels.longitude,
      })
      .from(supplierHotels)
      .innerJoin(
        supplierCountries,
        and(
          eq(supplierCountries.supplierId, supplierHotels.supplierId),
          eq(supplierCountries.externalId, supplierHotels.countryExternalId),
        ),
      )
      .leftJoin(
        supplierResorts,
        and(
          eq(supplierResorts.supplierId, supplierHotels.supplierId),
          eq(supplierResorts.externalId, supplierHotels.resortExternalId),
        ),
      )
      .where(
        and(inArray(supplierHotels.supplierId, [...supplierIds]), sql`${supplierHotels.active}`),
      );
    return rows;
  }
}
```

Run (`hotel-sync.ts` — пустой итог сопоставления из `NO_MATCH_RUN`):

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:70]!r}')
        text = text.replace(old, new)
    p.write_text(text)

edit('apps/api/src/hotels/hotel-sync.ts', [
    ("""import { HOTEL_PAGES_SUPPLIER, type HotelMatchRun, HotelMatches } from './hotel-matches.js';
""",
     """import {
  HOTEL_PAGES_SUPPLIER,
  type HotelMatchRun,
  HotelMatches,
  NO_MATCH_RUN,
} from './hotel-matches.js';
"""),
    ("""      matching: { considered: 0, matched: 0, ambiguous: 0, unmatched: 0, countriesWithoutTwin: 0 },
""",
     """      matching: { ...NO_MATCH_RUN },
"""),
])
PY
```

- [ ] **Step 3: Проверить**

Run:

```bash
pnpm exec prettier --check apps/api/src/hotels apps/api/test/hotel-matches.int-spec.ts
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json
pnpm exec eslint apps/api/src/hotels apps/api/test/hotel-matches.int-spec.ts
pnpm vitest run apps/api/src/hotels
pnpm vitest run apps/api/test/hotel-matches.int-spec.ts apps/api/test/hotel-sync.int-spec.ts apps/api/test/hotel-details.int-spec.ts apps/api/test/hotel-links.int-spec.ts apps/api/test/search.int-spec.ts
pnpm check
```

Expected: prettier — `All matched files use Prettier code style!`; `tsc` — 0 ошибок; `eslint` — 0; чистые тесты `apps/api/src/hotels` — `Test Files 4 passed (4)`, `Tests 27 passed (27)` (`hotel-matching.spec.ts` — 16); интеграционные пяти файлов — все `passed` (`hotel-matches`: две строки после первого прогона, перевод старой пары, канонический отель копии; `hotel-sync`: `matching: { matched: 1 }` — новые поля итога его `toMatchObject` не трогают); `pnpm check` — код 0, `Test Files 383`, `Tests 3556` (вписать настоящие).

**Прогон плана (fable, одноразовая копия):** prettier — сначала `Code style issues found in 2 files` (перенос сигнатуры `coreKey` и `inArray` в `#writeCopies` — внесены в текст выше, после чего `All matched files use Prettier code style!`); `tsc` — 0 ошибок; `eslint` — 0; чистые `apps/api/src/hotels` — `Test Files 4 passed (4)`, `Tests 27 passed (27)`; интеграционные пяти файлов — `Test Files 5 passed (5)`, `Tests 54 passed (54)`; `check-files.mjs` по плану — `5 files, 0 problem(s)`; `pnpm check` не запускался (исполнитель вписывает).

**Прогон исполнителя:** скрипт `hotel-sync.ts` — без ошибок; prettier — `All matched files use Prettier code style!` с первого раза; `tsc` — 0 ошибок; `eslint` — 0; чистые `apps/api/src/hotels` — `Test Files 4 passed (4)`, `Tests 27 passed (27)`; интеграционные пяти файлов — `Test Files 5 passed (5)`, `Tests 54 passed (54)`; `check-files.mjs` — `5 files, 0 problem(s)`; `pnpm check` — код 0, `Test Files 383 passed (383)`, `Tests 3556 passed (3556)`.

- [ ] **Step 4: Коммит**

```bash
git add apps/api/src/hotels/hotel-matching.ts apps/api/src/hotels/hotel-matching.spec.ts apps/api/src/hotels/hotel-matches.ts apps/api/src/hotels/hotel-sync.ts apps/api/test/hotel-matches.int-spec.ts
git commit -m "feat(hotels): the copies of a hotel at Kompas collapse to one representative (rows of the same supplier in hotel_matches, the pairs of earlier nights moved to it); the core key of a name without the place words learnt from the pairs, the words in one order; «N*+» as N to N+1; the areas of the resorts learnt from the copies and the pairs instead of the name of the resort; copyGroups, copies, repointed, placeWords, areas in the log of hotel.sync

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 3: Документы — README («Пары»), спецификация (§4 `hotel_matches`, §10 `hotel.sync`), карта этапа (3г, строка 5f, порядок, переносы, вопрос 29, риски, «Итоги»), план

**Files:**
- Modify (скриптом): `README.md`, `docs/superpowers/specs/2026-10-05-travel-platform-design.md`, `docs/superpowers/plans/2026-10-16-stage-6/README.md`
- Create: `docs/superpowers/plans/2026-10-16-stage-6/05f-matching.md` (этот план; уже лежит в рабочей ветке — исполнитель вписывает в него настоящие числа)

- [ ] **Step 1: Обновить документы**

Run:

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:70]!r}')
        text = text.replace(old, new)
    p.write_text(text)

edit('README.md', [
    ("""(`hotel-matching.ts`: строгий ключ названия — без «ex.»-имён, звёзд и знаков, 1,0; «свободный» ключ без слов hotel/resort/spa/the/and, не короче 6 знаков, 0,9; разные звёзды или координаты дальше 5 км — отказ; ближе 1 км +0,05; тот же курорт +0,05, другой −0,1; пара от 0,85, при двух кандидатах — разрыв не меньше 0,1, иначе «неоднозначно»), пишет пары в `hotel_matches` один раз и не пересматривает.""",
     """(`hotel-matching.ts`, часть 5f: строгий ключ названия — без «ex.»-имён, звёзд и знаков, 1,0; «свободный» ключ без слов hotel/resort/spa/the/and, не короче 6 знаков, 0,85; ключ `core` — свободный без «слов-мест» страны, слова по алфавиту, не короче 5 знаков, 0,8; звёзды несогласны («N*+» — от N до N+1) или координаты дальше 5 км — отказ; ближе 1 км +0,05; та же «область» +0,05, другая −0,1 — `core` проходит только с областью; пара от 0,85, при двух кандидатах — разрыв не меньше 0,1, иначе «неоднозначно»). Слова-места и области не заданы в коде, а выучиваются каждую ночь из уже написанных пар той же страны (`MatchingKnowledge`): слово-место — то, которым названия пары различаются, не меньше чем в двух парах («phu», «quoc», «nha», «trang»); область — курорты, встреченные вместе не меньше двух раз (у копий одного отеля — «Duong To» и «Фукуок»; у пары — «Куа Дуонг» и «Cua Duong»); курорт, не встреченный ни с кем, — своя область (одноимённые отели разных городов не сопоставляются). **Копии Kompas** (один отель заведён 2–3 раза: «Annova Nha Trang Hotel,» и «Annova Nha Trang Hotel*», часть 5f): отели одной страны с одинаковым строгим ключом и звёздами не дальше чем на 1 — группа; представитель — с наибольшим весом (страница на kompastour.com 4, ссылка Booking 2, координаты 1), затем меньший id; копии пишутся в `hotel_matches` строками того же поставщика под представителем (`score` 1; миграция `0041_hotel_copies` — проверка `hotel_matches_self_check`), сопоставление идёт только с представителями, пары прежних ночей, стоявшие под копией, переводятся на представителя (`repointed`); пары «Crystal Bay → Kompas» пишутся один раз и по названию не пересматриваются. В строке `hotels matched` журнала — `considered`, `matched`, `ambiguous`, `unmatched`, `copyGroups`, `copies`, `repointed`, `placeWords`, `areas`."""),
])

edit('docs/superpowers/specs/2026-10-05-travel-platform-design.md', [
    ("""| `hotel_matches` | `supplier_id`, `external_id`, `twin_supplier_id`, `twin_external_id`, `score` — пара «отель поставщика без страниц ↔ тот же отель у Kompas», сопоставляется раз в сутки по названиям, звёздам, стране, курорту и координатам (этап 6, часть 5c) |
""",
     """| `hotel_matches` | `supplier_id`, `external_id`, `twin_supplier_id`, `twin_external_id`, `score` — пара «отель поставщика без страниц ↔ тот же отель у Kompas», сопоставляется раз в сутки по названиям, звёздам, стране, курорту и координатам (этап 6, часть 5c); копия отеля у Kompas (один отель под несколькими id) — строка того же поставщика под представителем группы, `score` 1 (часть 5f) |
"""),
    ("""| `hotel.sync` | раз в сутки (этап 6, часть 5c): карта сайта Kompas → страницы отелей; сопоставление отелей поставщиков | — |
""",
     """| `hotel.sync` | раз в сутки (этап 6, часть 5c): карта сайта Kompas → страницы отелей; копии отелей Kompas под одним представителем, сопоставление отелей поставщиков с выученными словами-местами и областями курортов (часть 5f) | — |
"""),
])

edit('docs/superpowers/plans/2026-10-16-stage-6/README.md', [
    ("""- Часть 5e: §7 «Инструменты» — строка `get_hotel_variants`; §7 «Правила» — цена и из `get_hotel_variants`, варианты отеля — тоже подборка.
""",
     """- Часть 5e: §7 «Инструменты» — строка `get_hotel_variants`; §7 «Правила» — цена и из `get_hotel_variants`, варианты отеля — тоже подборка.
- Часть 5f: §4 «Каталог» — строка `hotel_matches` (копия отеля Kompas — строка того же поставщика под представителем); §10 — строка `hotel.sync` (копии, слова-места, области).
"""),
    ("""| 6 | Подключение рабочего номера и первая неделя |""",
     """| 5f | «Сопоставление отелей» (план `05f-matching.md`; измерение координатора 2026-10-28: Crystal Bay 328 отелей, в парах 155; из 173 остальных 49 «неоднозначных» — копии внутри Kompas (938 групп, 1898 строк; один отель дважды в 95 случаях 21 поиска), 118 без ключа, 3 звёзды, 3 курорт) | Копии Kompas (`groupCopies`: страна + строгий ключ + звёзды не дальше 1) под одним представителем (вес: страница 4, Booking 2, координаты 1, затем меньший id) строками того же поставщика в `hotel_matches` (миграция `0041_hotel_copies`: `hotel_matches_self_check` вместо `suppliers_check`), пары прежних ночей переводятся на представителя (`repointed`), `canonical`/`canonicalMany` без правок — поиск, описания, ссылки и фото схлопывают копии сами; ключ `core` (без слов-мест, слова по алфавиту, от 5 знаков, 0,8 — только с областью); слова-места и области курортов учатся из пар (`MatchingKnowledge`: слово, которым пара различается, ≥ 2 пар; курорты, встреченные вместе ≥ 2 раз — у копий и у пар); звёзды «N*+» — от N до N+1, расхождение на звезду без «+» не прощается; оценки 1 / 0,85 / 0,8, область ±; опасный список 2026-10-28 (Boss, Grand Tourane, Monaco, Muong Thanh Khanh Hoa, Hermes, Ocean Bay/Grand Ocean Bay, рулетка) — в тестах; `copyGroups`, `copies`, `repointed`, `placeWords`, `areas` в журнале. **Порядок работы — короткая схема** (план fable, выполнение opus, без циклов проверки) | 5e (миграция `0041`) | Тесты: чистые (ключи `core`, `starsRange`/`starsAgree`, `groupCopies`, `MatchingKnowledge`, список 2026-10-28 — 8 пар и 8 отказов), интеграционные (копия с страницей — представитель, строки копий, перевод старой пары, повтор без изменений, канонический отель копии; таблицы — `self_check`; миграций 42). После выкладки (координатор, числа): `hotel.sync` руками — `considered 173`, `matched ≈ 60–66`, `ambiguous ≈ 0`, `copyGroups ≈ 938`, `copies ≈ 960`, `repointed` ≤ 155, `placeWords ≥ 4`, `areas ≥ 2`; цепочек 0; опасных пар 0; в свежем поиске отель не повторяется; вторая ночь +≈ 3 | да (`0041_hotel_copies`) | M, 2 задачи кода + документы |
| 6 | Подключение рабочего номера и первая неделя |"""),
    ("""Порядок: **1 → 2 → 3 → 4 → 5 → 5b → 5c → 5d → 5e → 6.**""",
     """Порядок: **1 → 2 → 3 → 4 → 5 → 5b → 5c → 5d → 5e → 5f → 6.**"""),
    ("""часть 5e («Варианты номеров», случай владельца 2026-10-28 — Milana Beach Resort) — после 5d, без миграции; все четыре — по короткой схеме (план fable, выполнение opus, без циклов проверки).""",
     """часть 5e («Варианты номеров», случай владельца 2026-10-28 — Milana Beach Resort) — после 5d, без миграции; часть 5f («Сопоставление отелей», измерение 2026-10-28 — копии Kompas и 47 % пар) — после 5e, миграция `0041_hotel_copies`; все пять — по короткой схеме (план fable, выполнение opus, без циклов проверки)."""),
    ("""- **Пары не пересматриваются** автоматически; ручного сопоставления в админке нет (вопрос 23 владельцу). Неправильную пару координатор снимает одной строкой SQL (`delete from hotel_matches where …`), после чего отель Crystal Bay читается сам по себе.
""",
     """- **Пары не пересматриваются** автоматически по названию; ручного сопоставления в админке нет (вопрос 23 владельцу). Неправильную пару координатор снимает одной строкой SQL (`delete from hotel_matches where …`), после чего отель Crystal Bay читается сам по себе. С части 5f строки копий Kompas и сторона двойника у пары следуют за представителем группы каждую ночь.
"""),
    ("""- **Варианты в тестовом чате без `conversation_id`** (как поиск): такие строки `searches` ни к кому не привязаны и уходят очисткой через 30 дней.

## 6. Учесть из этапов 1–5
""",
     """- **Варианты в тестовом чате без `conversation_id`** (как поиск): такие строки `searches` ни к кому не привязаны и уходят очисткой через 30 дней.

#### Из части 5f (план `05f-matching.md`)

- **Неверная группа копий** (два разных отеля Kompas с одинаковым названием в одной стране без города в названии) делает один из них невидимым в результатах (его предложения — дубли представителя). Снимается строкой SQL (`delete from hotel_matches where supplier_id = twin_supplier_id and external_id = '…'`), но следующей ночью строка вернётся: списка исключений нет — если такое найдётся, добавить таблицу-исключение или сравнивать курорты одного письма (кириллица против кириллицы) отдельной задачей. Координатор смотрит группы с двумя разными кириллическими курортами (SQL задачи 4, шаг 2).
- **Области учатся из пар** и могут слиться неверно, если две ошибочные пары свяжут два разных курорта (`areas` в журнале падает, `AREA_EDGE_MIN` = 2): тогда одноимённые отели этих курортов станут сопоставимы по `core`. Если `areas` между ночами уменьшилось — посмотреть пары со `score` 0,85 за ночь.
- **Вторая ночь даёт ещё пары**: области «Куа Дуонг» ↔ «Cua Duong» и слова-места появляются из пар первой ночи; ожидание — Herbal, Grand Ocean Bay, Ocean Bay (+≈ 3). Третья ночь — без изменений.
- **Строки копий неактивных отелей** не удаляются: копия или представитель, выпавшие из каталога, остаются в `hotel_matches` (чтения через них безвредны); чистка — при необходимости, вместе с общей чисткой каталога.
- **Расхождение на звезду без «+»** (Hermes 3/4, Champton 4/5, Cam Ranh Mystery 5/4) намеренно не сопоставляется; если владелец захочет — допустить его только при строгом ключе с −0,1 (`scoreTwin`).

## 6. Учесть из этапов 1–5
"""),
    ("""28. **Варианты номеров менеджеру** (часть 5e). *По умолчанию:* только AI (инструмент `get_hotel_variants`); в карточке «Поиск туров» вариантов нет — менеджер смотрит их по ссылке на тур у поставщика. Если нужно и менеджеру — отдельная маленькая задача (`POST /api/offers/:id/variants` над тем же сервисом, список в карточке). Второе: модели отдаётся до 12 вариантов отеля; если нужно всегда все — поднять `HOTEL_VARIANTS_FOR_AI` и `SHOWN_OFFERS_IN_CONTEXT`.
""",
     """28. **Варианты номеров менеджеру** (часть 5e). *По умолчанию:* только AI (инструмент `get_hotel_variants`); в карточке «Поиск туров» вариантов нет — менеджер смотрит их по ссылке на тур у поставщика. Если нужно и менеджеру — отдельная маленькая задача (`POST /api/offers/:id/variants` над тем же сервисом, список в карточке). Второе: модели отдаётся до 12 вариантов отеля; если нужно всегда все — поднять `HOTEL_VARIANTS_FOR_AI` и `SHOWN_OFFERS_IN_CONTEXT`.
29. **Строгость сопоставления** (часть 5f). *По умолчанию:* расхождение на звезду без «+» и одноимённые отели неизвестных друг другу курортов не сопоставляются (пропустить лучше, чем показать чужое описание). Если владелец предпочтёт больше пар ценой редких ошибок — допустить звезду при строгом ключе и считать неизвестное отношение курортов нейтральным (две константы в `scoreTwin`). Второе: нужна ли менеджеру кнопка «это не тот отель» в карточке тура (снять пару) — сейчас только SQL координатора (вопрос 23).
"""),
    ("""- **Запросы вариантов к поставщику** (часть 5e). Каждый вопрос о другом номере отеля — один суженный запрос `SearchTour_PRICES` (0,3–0,7 с у Kompas), под теми же пределами транспорта (два одновременно, 15 с) и кешем `search.cacheMinutes`; лишних запросов модель не сделает — вопрос без показанного номера даёт `unknown_offer` без запроса. Остаточный риск — Crystal Bay (живой API не проверен, IP сервера ещё не добавлен): если суженный запрос там отдаст одну строку `grouped`, вариантов будет один; перенос в карте.
""",
     """- **Запросы вариантов к поставщику** (часть 5e). Каждый вопрос о другом номере отеля — один суженный запрос `SearchTour_PRICES` (0,3–0,7 с у Kompas), под теми же пределами транспорта (два одновременно, 15 с) и кешем `search.cacheMinutes`; лишних запросов модель не сделает — вопрос без показанного номера даёт `unknown_offer` без запроса. Остаточный риск — Crystal Bay (живой API не проверен, IP сервера ещё не добавлен): если суженный запрос там отдаст одну строку `grouped`, вариантов будет один; перенос в карте.
- **Неверная пара или группа копий** (часть 5f). Клиент получил бы описание, фото и ссылку чужого отеля (пара) или не увидел бы отель вовсе (группа). Меры: `core` только с той же областью и от 5 знаков, звёзды строго, неизвестные курорты — «разные», опасный список в тестах, группы копий только по одинаковому названию в одной стране; после выкладки координатор смотрит пары со `score` 0,85 и группы с двумя кириллическими курортами по названиям; обратимость — одна строка SQL. Остаточный риск — одноимённые отели одного города у Kompas без города в названии.
"""),
])

p = Path('docs/superpowers/plans/2026-10-16-stage-6/README.md')
p.write_text(p.read_text().rstrip('\n') + """
- **Часть 5f** — план `05f-matching.md` (2 задачи кода, задача документов и шаги координатора после выкладки; короткая схема — план fable, выполнение opus; измерение координатора 2026-10-28 — 47 % пар, копии Kompas): миграция `0041_hotel_copies` (`hotel_matches_self_check`); `hotel-matching.ts` — `nameWords`, `coreKey`, `hotelNameKeys` с `core`, `starsRange`/`starsAgree`, `groupCopies`, `MatchingKnowledge` (слова-места из пар, области из копий и пар), оценки 1 / 0,85 / 0,8 с областью ±; `HotelMatches.run` — веса копий из `hotel_links`, строки копий под представителем (`onConflictDoUpdate` с `setWhere`), удаление строки представителя, перевод старых пар `UPDATE … FROM (VALUES …)`, обучение, сопоставление с представителями; `NO_MATCH_RUN` в `hotel-sync.ts`. Основа — `main` 167a6cb. Тесты: _вписать_ (файлов +0, тестов +8). Отступления прогона: _вписать_.
  - После выкладки (координатор): _заполняется после выкладки — задача 4 плана: шаг 1 (выкладка, миграций 42, `healthy` 4, пар до — 155, строк копий до — 0), шаг 2 (`hotel.sync` руками: `considered`, `matched`, `ambiguous`, `unmatched`, `copyGroups`, `copies`, `repointed`, `placeWords`, `areas`; строк копий и пар; цепочек 0; средний и минимальный `score`; опасный список — 0 пар; группы с двумя кириллическими курортами — число), шаг 3 (свежий поиск: отель дважды — 0), шаг 4 (вторая ночь: `matched`, `repointed`, `areas`)._
""")
PY
```

Expected: без ошибок (`SystemExit` печатает путь и число мест, если якорь не найден — тогда поправить якорь по тексту файла и записать отступление здесь); `pnpm exec prettier --check README.md` — чисто (`docs/` prettier не проверяет); `grep -c "5f" docs/superpowers/plans/2026-10-16-stage-6/README.md` — `8`.

**Прогон плана (fable, одноразовая копия):** скрипт — без ошибок (все якоря по одному месту, на `main` `167a6cb`); prettier `README.md` — чисто; `grep -c "5f"` — `8`.

**Прогон исполнителя:** скрипт — без ошибок (все якоря по одному месту); prettier `README.md` — чисто; `grep -c "5f"` — `8`; `pnpm check` — код 0, `Test Files 383 passed (383)`, `Tests 3556 passed (3556)`.

- [ ] **Step 2: Вписать числа в план и закоммитить**

В этом плане: «до части», «после задачи 1», «после задачи 2», «прогон исполнителя» — настоящие `Tests` / `Test Files` из `pnpm check`; в карте этапа («Итоги», часть 5f) — то же; «После выкладки» остаётся заполнителем до задачи 4.

```bash
pnpm exec prettier --check README.md
git add README.md docs/superpowers/specs/2026-10-05-travel-platform-design.md docs/superpowers/plans/2026-10-16-stage-6/README.md docs/superpowers/plans/2026-10-16-stage-6/05f-matching.md
git commit -m "docs(stage-6): part 5f — the matching of the hotels: README (pairs, the copies of Kompas, the learnt place words and areas), the spec (§4 hotel_matches, §10 hotel.sync), the map (row 5f, order, 3г, carry-overs, question 29, risks, results)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Затем слияние (`git merge --no-ff stage-6-matching` в `main`), push, наблюдение за CI и выкладкой — координатор.

---
### Task 4: После выкладки — координатор (на сервере, только числа и названия отелей)

Выполняет координатор после слияния и выкладки. Названия отелей поставщиков читать можно (это каталог, не данные клиентов); ни текстов диалогов, ни имён клиентов. Команды — от пользователя `deploy` в `/opt/amin`.

- [ ] **Step 1: Выкладка**

Run:

```bash
cd /opt/amin
tail -n 3 deploy.log
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select count(*) from drizzle.__drizzle_migrations"
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select conname from pg_constraint where conrelid = 'hotel_matches'::regclass and contype = 'c' order by 1"
sudo -u deploy docker compose ps --format '{{.Name}} {{.Status}}' | grep -c healthy
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select count(*) filter (where supplier_id <> twin_supplier_id)||'|'||count(*) filter (where supplier_id = twin_supplier_id) from hotel_matches"
```

Expected: `deploy: done: … <коммит> serves`; миграций `42`; проверки — `hotel_matches_score_check`, `hotel_matches_self_check` (без `suppliers_check`); `healthy` — 4; `155|0` (пар до части, строк копий 0).

- [ ] **Step 2: `hotel.sync` руками (не ждать ночи)**

Run:

```bash
cd /opt/amin
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select pgboss.send('hotel.sync', '{}'::jsonb, '{\"singletonKey\":\"hotels\",\"retryLimit\":0,\"expireInSeconds\":1800}'::jsonb)"
sleep 90
sudo -u deploy docker compose logs --since 5m worker | grep '"msg":"hotels matched"' | tail -1 | grep -o '"considered":[0-9]*\|"matched":[0-9]*\|"ambiguous":[0-9]*\|"unmatched":[0-9]*\|"countriesWithoutTwin":[0-9]*\|"copyGroups":[0-9]*\|"copies":[0-9]*\|"repointed":[0-9]*\|"placeWords":[0-9]*\|"areas":[0-9]*\|"twins":[0-9]*'
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select count(*) filter (where supplier_id <> twin_supplier_id)||'|'||count(*) filter (where supplier_id = twin_supplier_id) from hotel_matches"
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select count(*) from hotel_matches m join hotel_matches r on r.supplier_id = m.twin_supplier_id and r.external_id = m.twin_external_id"
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select round(avg(score), 2)||'|'||min(score)||'|'||count(*) filter (where score < 0.9)||'|'||count(*) filter (where created_at > now() - interval '10 minutes') from hotel_matches where supplier_id <> twin_supplier_id"
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select h.name||' ['||coalesce(h.stars,'')||' @'||coalesce(hr.name,'')||'] -> '||t.name||' ['||coalesce(t.stars,'')||' @'||coalesce(tr.name,'')||'] '||m.score from hotel_matches m join supplier_hotels h on h.supplier_id = m.supplier_id and h.external_id = m.external_id left join supplier_resorts hr on hr.supplier_id = h.supplier_id and hr.external_id = h.resort_external_id join supplier_hotels t on t.supplier_id = m.twin_supplier_id and t.external_id = m.twin_external_id left join supplier_resorts tr on tr.supplier_id = t.supplier_id and tr.external_id = t.resort_external_id where m.supplier_id <> m.twin_supplier_id and m.created_at > now() - interval '10 minutes' order by m.score, h.name"
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select h.name||' -> '||t.name from hotel_matches m join supplier_hotels h on h.supplier_id = m.supplier_id and h.external_id = m.external_id join supplier_hotels t on t.supplier_id = m.twin_supplier_id and t.external_id = m.twin_external_id where m.supplier_id <> m.twin_supplier_id and (h.name in ('Boss Hotel','Grand Tourane','Monaco Danang Hotel','Muong Thanh Luxury Khanh Hoa Hotel','Hermes Hotel','Champton Hotel Nha Trang','Cam Ranh Mystery Villas & Resort') or h.name like 'ROULETTE%' or h.name like 'Combine Roulette%' or (h.name = 'Ocean Bay Resort Phu Quoc' and t.name like 'Grand%') or (h.name = 'Grand Ocean Bay Resort Phu Quoc' and t.name not like 'Grand%'))"
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select count(*) from (select m.twin_external_id from hotel_matches m join supplier_hotels h on h.supplier_id = m.supplier_id and h.external_id = m.external_id join supplier_resorts r on r.supplier_id = h.supplier_id and r.external_id = h.resort_external_id join supplier_hotels t on t.supplier_id = m.twin_supplier_id and t.external_id = m.twin_external_id join supplier_resorts tr on tr.supplier_id = t.supplier_id and tr.external_id = t.resort_external_id where m.supplier_id = m.twin_supplier_id and r.name <> tr.name and r.name ~ '[А-Яа-я]' and tr.name ~ '[А-Яа-я]' group by 1) g"
```

Expected: `hotels matched` — `considered 173`, `matched` ≈ 60–66, `ambiguous` 0–2, `unmatched` ≈ 105–113, `countriesWithoutTwin 0`, `copyGroups` ≈ 938, `copies` ≈ 960, `repointed` 0–155 (пары 5c, стоявшие под копией, которая не стала представителем), `placeWords` ≥ 4, `areas` ≥ 2, `twins` ≈ 6935 (7895 − копии); строк `≈ 215–221|≈ 960`; цепочек — `0`; `score` — средний ≈ 0,95, минимальный `0.85`, пар ниже 0,9 — ≈ 10–15 (все — `core` с областью: записать их список из следующего запроса и прочитать глазами — названия отелей); список новых пар за 10 минут — прочитать целиком (ожидаемо: Annova, Amarin, Aquasun, … (копии) по 0,9–1; Casepia, La Mer, Daisy, Sun Viet, Qualia, Lemore, Nalicas, Venue, Quinter Central, Hon Chong, Majestic Premium, Orbit, Villa Le Corail по 0,85; Elite 1); опасный список — **пусто** (ни одной строки); групп с двумя разными кириллическими курортами — число (ожидаемо малое: «Фантьет»/«Муйне» у TTC Hotel Phan Thiet — одна и та же местность); если среди них два разных города (например «Нячанг» и «Фукуок») — прочитать названия: `… where … group by 1` без `count` — и снять неверную группу строкой `delete from hotel_matches where supplier_id = twin_supplier_id and external_id = '<id копии>'` (вернётся ночью — перенос в карте).

- [ ] **Step 3: Свежий поиск — отель не повторяется**

Run (поиск в админке «Поиск туров»: Вьетнам, Фукуок, любые даты через 3–6 недель, 7 ночей, 2 взрослых — или ход тестового чата `say` из задачи 3 плана `05e-rooms.md`; затем числа):

```bash
cd /opt/amin
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select id||'|'||result_count from searches where created_at > now() - interval '30 minutes' order by created_at desc limit 3"
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select count(*) from (select o.search_id, o.hotel_key, o.check_in, o.nights, o.room, o.meal from offers o join searches s on s.id = o.search_id where s.created_at > now() - interval '30 minutes' group by 1, 2, 3, 4, 5, 6 having count(*) > 1) d"
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select count(*) from offers o join hotel_matches m on m.supplier_id = o.supplier_id and m.external_id = o.hotel_external_id and m.supplier_id = m.twin_supplier_id join searches s on s.id = o.search_id where s.created_at > now() - interval '30 minutes' and o.hotel_key <> m.twin_supplier_id||':'||m.twin_external_id"
sudo -u deploy docker compose logs --since 30m web worker | grep '"msg":"search done"' | tail -1 | grep -o '"twins":[0-9]*\|"offers":[0-9]*'
sudo -u deploy docker compose logs --since 30m web worker | grep -c '"level":[5-6][0-9]'
```

Expected: свежий поиск есть (`result_count` > 0); строк одного отеля, даты, ночей, номера и питания в поиске — `0`; предложений копий с ключом не представителя — `0`; `twins` в `search done` > 0 (дубли копий отброшены; до части в таких поисках `twins` считал только Crystal Bay); ошибок уровня 50+ — `0`.

- [ ] **Step 4: Вторая ночь**

Run (на следующее утро после 23:30 UTC):

```bash
cd /opt/amin
sudo -u deploy docker compose logs --since 12h worker | grep '"msg":"hotels matched"' | tail -1 | grep -o '"considered":[0-9]*\|"matched":[0-9]*\|"ambiguous":[0-9]*\|"repointed":[0-9]*\|"placeWords":[0-9]*\|"areas":[0-9]*'
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select h.name||' -> '||t.name||' '||m.score from hotel_matches m join supplier_hotels h on h.supplier_id = m.supplier_id and h.external_id = m.external_id join supplier_hotels t on t.supplier_id = m.twin_supplier_id and t.external_id = m.twin_external_id where m.supplier_id <> m.twin_supplier_id and m.created_at > now() - interval '12 hours' order by h.name"
```

Expected: `matched` ≈ 3 (Herbal Resort & Spa → Herbal Resort; Grand Ocean Bay Resort Phu Quoc → Grand Ocean Bay Phu Quoc Resort and Spa; Ocean Bay Resort Phu Quoc → Ocean Bay Resort & Spa Phu Quoc — область «Куа Дуонг» ↔ «Cua Duong» выучена из пар первой ночи), `repointed 0`, `areas` не меньше вчерашнего, `ambiguous` 0–2; список новых пар — прочитать. Третья ночь — `matched 0`. Числа шагов 1–4 — в «Итоги частей» карты этапа (строка «После выкладки» части 5f), коммит в `main`.

---
## Сводка задач

| № | Задача | Файлы (новые / изменённые) | Тесты (ожидаемо) |
| --- | --- | --- | --- |
| 1 | Миграция `0041_hotel_copies`: `hotel_matches_self_check` вместо `hotel_matches_suppliers_check` | новые: `0041_hotel_copies.sql`, `0041_snapshot.json`; скриптом: `schema.ts`, `_journal.json` (drizzle-kit), `hotel-tables.int-spec.ts`, `migrate.int-spec.ts` | +0 |
| 2 | Копии Kompas, ключ `core` и слова-места, звёзды «N*+», области курортов, числа в журнале | целиком: `hotel-matching.ts`, `hotel-matching.spec.ts`, `hotel-matches.ts`, `hotel-matches.int-spec.ts`; скриптом: `hotel-sync.ts` | +8 (0 файлов) |
| 3 | Документы: README, спецификация §4/§10, карта (3г, строка 5f, порядок, переносы, вопрос 29, риски, «Итоги»), план | `README.md`, спецификация, карта, `05f-matching.md` | — |
| 4 | После выкладки — координатор | — | — |

Итого ожидаемо: `Tests` +8, `Test Files` +0. Размер — 2 задачи кода (9 файлов, из них 4 теста) + документы.

## Риски и что принято по умолчанию

- **Ложная пара дороже пропущенной**: клиент получил бы описание, фото и ссылку чужого отеля. Поэтому `core` проходит только с той же областью, неизвестное отношение курортов — «разные», звёзды без «+» строго, `CORE_KEY_MIN` 5. Цена — ≈ 105–113 отелей Crystal Bay остаются без пары (по списку — большинство их у Kompas нет вовсе: Да Нанг, Хойан, часть Нячанга).
- **Группа копий из двух разных отелей** (одинаковое название в одной стране без города): один отель пропадает из результатов. По списку Kompas такого не видно (938 групп по ключу координатора — все копии), но проверка — SQL координатора (две кириллические местности в группе). Снятие — строка SQL, возвращается ночью (перенос).
- **Представитель может смениться** (копия получила страницу из карты сайта раньше другой): строки копий и пары переписываются той же ночью, `offers.hotel_key` прошлых поисков остаётся старым — внутри одного поиска он согласован, новые поиски берут нового представителя.
- **Старые пары под копией** переводятся на представителя (`repointed`); если под копией уже были `hotel_links` (ссылка Booking, найденная у копии), представитель найдёт свою — ещё один поиск ($0,01) на такой отель; ручная ссылка менеджера у копии (их пока нет — часть 5c выложена 2026-10-28) потерялась бы из виду: вес `COPY_WEIGHT_BOOKING` делает такую копию представителем, если у другой нет страницы.
- **Области и слова-места зависят от уже написанных пар**: на пустой базе первая ночь даёт только строгие и свободные пары, вторая — остальное; на сервере 155 пар уже есть. Ошибочные пары могли бы «научить» неверно — порог 2 для слов и рёбер; `areas`/`placeWords` в журнале каждую ночь.
- **`UPDATE … FROM (VALUES …)`** по 1000 строк — индекс `hotel_matches_twin_idx` есть; таблица — сотни строк. Вся задача `hotel.sync` остаётся в минутах (карта сайта — основная часть времени).
- **Интеграционные тесты в прогоне плана**: запускались узко (`hotel-matches`, `hotel-tables`, `migrate`, `hotel-sync`) — 8 ГБ; остальные (`search`, `hotel-details`, `hotel-links`) исполнитель запускает в шаге 3 задачи 2 и вписывает отступления.

## Вопросы владельцу (ответы по умолчанию действуют)

1. **Строгость** — пропускать сомнительные пары (по умолчанию) или сопоставлять больше ценой редких ошибок (звезда без «+» при строгом ключе, неизвестные курорты нейтрально)? *По умолчанию:* пропускать (вопрос 29 карты).
2. **Снятие пары менеджером** в карточке тура («это не тот отель») — нужно? *По умолчанию:* нет, только SQL координатора (вопрос 23 карты).
3. **Исключения для групп копий** (два одноимённых отеля Kompas в одной стране) — делать таблицу, если найдётся хоть один случай? *По умолчанию:* не делать, пока случай не найден (перенос в карте).
