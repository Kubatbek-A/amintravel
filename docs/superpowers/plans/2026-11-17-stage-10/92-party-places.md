# Этап 10, часть 92 — клиенту только номера, где состав разместится; кровать единственного ребёнка — вопросом до подбора

> Порядок — `docs/superpowers/PROCESS.md` (ускоренный: короткая запись, код срезами, тест → падает → код → проходит, коммит на срез). Ветка `stage-10-part-92` от `main` `08f2d6c3`. Миграция 0124 (добавляющая: таблица и новая версия правил бота). Живых запросов к поставщикам и к модели нет: подставные клиенты, сохранённые образцы, сценарный клиент модели.

**Источник.** Владелец 2026-12-10: «Что за хаос с кроватью для детей. зачем вообще показывать номера без доп кроватей или те которые не подходят кол-ву гостей??? потом на вопрос есть ли с местами они обратно отправили ответы без мест. надо корректно обрабатывать кейсы с детьми и вообще по кол-ву гостей. и говорить клиенту только подходящие варианты.» Правило владельца: 2 взрослых + 2 детей — семейный номер или обычный, где один ребёнок спит с родителями, а у другого доп. место; номер без единого доп. места для двоих детей — не подходит. Решения владельца того же дня: 2 взрослых + 1 ребёнок без доп. кровати — «Показывать»; «если всего 1 ребенок то лучше уточнять нужна отдельная кровать или нет. и показывать потом подходящие».

## Что сделано

1. **Одна чистая функция** `partyPlaces(variant, party)` (`apps/api/src/search/suitable-variant.ts`): `fit` (`fits` / `not` / `unknown`), вид (`adults`, `own`, `one_shared`, `maybe_shared`, `shared`, `family`, `unknown`, `not`), сколько детей без места, причина словами. Режим мест детей `CHILD_PLACES` (контракты): `default` — правило владельца (без своего места не больше одного ребёнка), `each_own` — у каждого своё, `without_ok` — можно без мест. Младенцу (младше `search.ownBedFromAge`, 2) место не нужно. Голое `EXB`/`1 EXB` без мест взрослых больше не читается как «1 место». Таблица — `party-places.spec.ts`, на образцах каталога: `fits 763, not 8, unknown 23`. Код `CHD` / `child` — место ребёнка без указанной кровати, отдельным местом с кроватью не считается (`DBL+2CHD` для 2+[5, 8] — `unknown`, `DBL+CHD` для 2+[5] — `fits`, `maybe_shared`).
2. **Список бота** (`fittingPool`, `fittingVariants`): у каждого отеля — самый дешёвый подходящий вариант; `not` не попадает никогда; `unknown` — только добором, когда подходящих отелей меньше мест: такой кандидат несёт `placesUnknown` и откладывается в конец списка (`putBackOf` → `places_unknown`), так что подходящие отели его вытесняют; строка «размещение детей уточнит менеджер» и `places_unknown: true` для модели. Отель, где все варианты `not`, остаётся в изучении с отметкой `fit: 'not'` и считается в `hotels_looked`. Ни одного подходящего — `status no_fitting_rooms` (поиск и варианты отеля), в `message` — предложить два номера, другие даты или менеджера; список не отправляется. Новых запросов к поставщикам нет — только отбор из уже полученного.
3. **Строка номера клиенту** — словами (`places`): «у ребёнка своё место», «ребёнок с родителями, без доп. кровати», «один ребёнок может спать с родителями», «семейный номер», «размещение детей уточнит менеджер»; код поставщика (`2+2(...) No EXB`) в строке семьи не пишется; строка 👪 убрана. Взрослым — код как был. Кыргызский — свои слова.
4. **Вопрос о кровати единственного ребёнка** — состояние в коде: таблица `conversation_child_beds` (диалог → состав `2:1:6`, состояние `asked` / `needed` / `not_needed` / `any`), хранилище `ChildBedAsks` (в тестах, ai-eval и тест-чате — в памяти). `childBedDecision`: ребёнок старше младенца один, номер один, клиент не сказал (`child_places` null) и для этого состава ничего не записано → `status child_bed_unknown`, поиска нет, запись `asked`; ответ «нужна» → `each_own` (`needed`), «не нужна» → `default` (`not_needed`); снова null при `asked` → поиск по умолчанию, запись `any`, второй раз не спрашивается. `asked` считается заданным, только если после записи ушёл ответ ИИ (сообщение `author = 'ai'` не `failed`/`cancelled`): при перезапуске хода вопрос не прозвучал и будет задан. В тест-чате состояние — в `TestChatWorld` (`of`/`keep`): пусто, а в истории есть ответ ИИ про кровать (`/кроват|керебет/`) — `asked` для любого состава (`ANY_PARTY`). Состав сменился — ключ другой, вопрос снова. Детей двое и больше, младенец, несколько номеров — вопроса нет.
5. **Повтор списка**: `#showList` сравнивает новый список со всеми прошлыми списками диалога (`ConversationOffers.all`), а не только с последним, по тому, что читает клиент (отель, курорт, дата, ночи, номер, питание, цена под теми же номерами) — другой поиск даёт тем же отелям другие id. Повтор не отправляется: `list_unchanged` и `LIST_REPEATED`.
6. **Совет**: модель видит `places` и `places_unknown`; правило — советовать только вариант с местами. Проверка ai-eval `unfitAdvised`: «Советую №N» на варианте с `places_unknown` → `said_forbidden`.
7. **Админка «Поиск туров»**: у варианта `partyFit` с сервера; под номером рядом с отметкой кроватей части 73 — «подходит» / «не подходит составу: …» / «размещение не указано» (у одних взрослых — только когда не подходит или не указано). Фильтр «Только подходящие составу» включён по умолчанию (`NO_FILTERS.partyOnly`), прячет `not`, `unknown` оставляет с отметкой; над карточками — «Скрыто вариантов, где состав не разместится: N» с кнопкой «Показать их» (`partyHiddenCount`, `onFilters({ partyOnly: false })`; та же кнопка в пустом состоянии «Под фильтры ничего не подходит»); «Скопировать подборку» при включённом фильтре берёт только подходящие. Правки точечные (`hotel-card.tsx`, `search-results.tsx`, `panel-model.ts`, `ru.ts`).
8. **Правила бота**: `AI_RULES` (код) — places вместо кода поставщика, не советовать `places_unknown`; правила `system.sales` — миграция 0124 заменяет строку части 0092 «О кровати ребёнку до поиска не спрашивай: …» строкой `SALES_CHILD_PLACES_LINES` (ребёнок один и о кровати не говорили — спросить до подбора одним сообщением с недостающими данными; двое и больше — не спрашивать).
9. **ai-eval**: сценарии `ru-215`…`ru-218` и сценарные проверки `ai-eval-child-places.spec.ts`; тексты клиентов `ru-73`, `ru-75`, `ru-80`, `ru-90`, `ru-171`, `ru-172`, `ru-209` теперь говорят о кровати (иначе бот обязан спросить).

## Миграция 0124

`apps/api/drizzle/0124_child_places.sql` — руками: `conversation_child_beds` (`IF NOT EXISTS`, проверки, внешний ключ на `conversations` с каскадом — `DROP CONSTRAINT IF EXISTS` перед `ADD`), `lock_timeout 10s`; новая версия `system.sales` заменой строки (пропуск, если строки нет или текст длиннее 20 000). Журнал: `idx 114`, `when 1796900400000`, тег `0124_child_places`; снимок `0124_snapshot.json` — снимок 0123 и таблица (`prevId` — id снимка 0123). Счётчики (после совмещения с `main`): `migrate.int-spec` (115 миграций, 61/60/55/53/64 частичных прогонов, таблицы, версии `system.sales` 27 — 0123 — неактивна, 28 — 0124 — активна; полная история: 31 — 0123, 32 — 0124), `deals-transfer` 69, `hotel-tables` 75, `booking-photos-migration` 6, `two-whatsapp-numbers` 7, `database.int-spec` (таблицы).

## Совмещение с main

Слияние `origin/main` `7ac27316` (части 85, 90, 91) в `stage-10-part-92`, без rebase.

- **Миграции.** В `main` есть 0123 (`0123_sales_facts_from_sources`, idx 113, `when 1796740000000`). Номер 0124 сохранён; в журнале её idx теперь 114; `0124_snapshot.json` пересобран от снимка 0123 (в нём уже `hotel_question` в проверке `ai_runs`) с таблицей `conversation_child_beds`, `prevId` — id 0123. `drizzle-kit check` — «Everything's fine».
- **Правила.** 0123 дописывает блок `SALES_FACTS` в конец `system.sales`; 0124 заменяет строку части 0092 в тексте после 0123 — блок части 90 остаётся (проверка `migrate.int-spec`: `…SALES_PHOTOS + SALES_FACTS` после замены строки). `AI_RULES`: обе правки (часть 90 и 92) слились без конфликта; бюджет `prompt-additions.spec` — +376 и +43; хеш текстов `settings-in-texts.spec` пересчитан.
- **Счётчики** — на единицу больше `main` (см. «Миграция 0124»).
- **ai-eval.** Номера ru-211…ru-214 в `main` заняты частью 90: сценарии части 92 — `ru-215-two-children-places`, `ru-216-one-child-bed`, `ru-217-three-adults-places`, `ru-218-same-list-again` (сценарии, `ai-eval-child-places.spec.ts`, README). Всего 223; предел в `ai-eval.spec.ts` поднят с 220 до 240.
- **`find_facts` (часть 90), `scope: last_search`.** Отели по признаку брались из всех вариантов последнего поиска. Теперь варианты, где состав не разместится (`partyPlaces` → `not`, правило по умолчанию, возраст `search.ownBedFromAge`), отбрасываются до поиска признака, и отель только с такими номерами клиенту не называется. Тест — `ai-find-facts-tool.spec.ts`. Режим `child_places` клиента (`each_own`) здесь не учитывается: правило по умолчанию.
- **README этапа** — строки 85, 90, 91, 92 и разделы обеих сторон. Админка: правки части 92 (`search-results.tsx`, `hotel-card.tsx`, `panel-model.ts`, `ru.ts`) слились с частью 91 без конфликтов.
- **Ещё после слияния:** `prompts-store`, `prompts-api` (версия `system.sales` 28, страница истории — на одну добавленную версию меньше), `test-chat-runner` (`childPlaces: 'default'` в параметрах поиска).
- **Проверки после слияния:** `pnpm typecheck`, `pnpm lint`, `pnpm format:check` — чисто; `pnpm test:unit` — 462 файла, 4 814 прошли (1 пропущен); `pnpm build` — собран; интеграционные (41 файл: migrate, prompts-*, ai-tools, ai-turn*, test-chat-*, deals-transfer, hotel-tables, booking-photos-migration, two-whatsapp-numbers, database, search*) — 471 тест: 461 прошли, 10 упали; 4 из них (prompts-store 2, prompts-api 1, test-chat-runner 1) исправлены, после исправления эти три файла — 32/32; оставшиеся 6 (`ai-turn-schedule` 4 — 42P01, `search-retention-race` 2 — 23503 по `leads`) так же падают на чистом `main` `7ac27316` на PG16.

## Таблица состав × размещение (`fits` — вид, иначе `not`/`unknown`)

| номер / размещение | 2 | 2+1 (6) | 2+мл. | 2+2 (2, 5) | 2+2 (мл., 5) | 2+3 | 3 | 3+1 |
|---|---|---|---|---|---|---|---|---|
| `DBL` | adults | one_shared | adults | **not** | one_shared | not | not | not |
| `TRPL` | adults | own | adults | one_shared | own | not | adults | one_shared |
| `2+1(2-11,99)E-BED` | adults | own | adults | maybe_shared | maybe_shared | unknown | not | not |
| `2+1(2-11,99)NO E-BED` | adults | one_shared | adults | unknown | maybe_shared | unknown | not | not |
| `2+2(…)E-BED(…)NO E-BED` | adults | own | adults | one_shared | own | unknown | not | not |
| `2+2(…) No EXB` | adults | one_shared | adults | **not** | one_shared | not | not | not |
| `2+2(…) 1 EXB` | adults | own | adults | maybe_shared | own | unknown | not | not |
| `…sharing` (Emirates) | adults | one_shared | adults | **not** | one_shared | not | not | not |
| Family Room, без кода | adults | maybe_shared | adults | family | maybe_shared | family | family | family |
| Standard, без кода | adults | maybe_shared | adults | unknown | maybe_shared | unknown | unknown | unknown |

## Проверки

`pnpm typecheck`, `pnpm lint`, `pnpm format:check` — чисто; `pnpm test:unit` — 455 файлов, 4 749 тестов прошли (1 пропущен); `pnpm build` — собран; интеграционные затронутых файлов (`ai-tools`, `migrate`, `deals-transfer`, `hotel-tables`, `booking-photos-migration`, `two-whatsapp-numbers`, `search`, `database`, `search-panel`) на PostgreSQL 16 — 9 файлов, 187 тестов прошли; админка `search-page.spec.tsx` + `panel-model.spec.ts` 5 раз подряд — 79/79 каждый раз.

## Исправления итоговой проверки

Отчёт итоговой проверки: два блокирующих замечания и семь исправлений; каждое — тест, падает, код, проходит.

1. **Б1. `unknown` вытесняет подходящие отели.** `fittingPool` добавлял отели с неизвестным размещением, но `pickOffers` брал самые дешёвые. `PUT_BACK_REASONS` + `places_unknown`; `PickCandidate.placesUnknown`; `putBackOf` первой строкой; `search.service.ts` помечает отели из `fitting.unknown`; для модели — `PUT_BACK_FOR_AI.places_unknown`. Тест `fitting-list.spec.ts` (выходило `U1, U2, U3`, теперь `U1, F1, F2`). Ожидание `search.int-spec.ts` «lists the variant that gives the child a bed when the customer asks it» — `['cheapest', 'more', 'more', 'more']` (остальные отели при `each_own` — `unknown`).
2. **Б2. Основной случай (все номера `No EXB`) не давал `no_fitting_rooms`.** `#studied` возвращал `[]`; теперь отель остаётся с `fit: 'not'`, `fittingPool` его не берёт, но считает (`noFitting`). Тест в `search.int-spec.ts` — изучение отдаёт сам вариант отеля.
3. **И1. Сравнение вылетов** (`compare_departures`, без `rooms`) отбрасывает варианты, где состав не размещается (`partyPlaces`). Тест `ai-compare-departures-tool.spec.ts`.
4. **И2. Поиск на несколько номеров** (`#roomsSearch`, `find_hotel_tours`) перед `combineRooms` / `combineHotelRooms` оставляет у каждого состава только подходящие варианты (`keepFittingRooms`). Тесты `ai-rooms-tool.spec.ts`, `ai-hotel-rooms-tool.spec.ts`: единственный `2+2 No EXB` даёт `nothing_found`, `rooms_not_matched`.
5. **И3. `CHD`** убран из `COUNTED_PLACES` (`suitable-variant.ts`). Тест в `party-places.spec.ts`.
6. **И4. `placesForAi`**: `places_unknown` только при `fit === 'unknown'`; для `not` — слова «дети без отдельной кровати». Тест в `offer-list.spec.ts`.
7. **И5. Вопрос о кровати** считается заданным, только когда после записи `asked` ушёл ответ ИИ (`ChildBedAsks.of`, по `changedAt`). Тест в `ai-tools.int-spec.ts`.
8. **И6. Тест-чат**: `TestChatWorld` — хранилище вопроса (`of`/`keep`, `ANY_PARTY`), передаётся в `testChatTools` последним аргументом. Тесты в `test-chat-tools.spec.ts`.
9. **И7. Админка**: `partyHiddenCount`, строка «Скрыто вариантов…» и кнопка «Показать их» (`ru.ts`: `partyHidden`, `showPartyHidden`), кнопка и в пустом состоянии. Тест `panel-model.spec.ts`.

**«На потом», пункт 6** (`ai-eval.spec.ts`: вернуть `toEqual(['fact_missing'])`) — не внесён: с точным списком тест падает — к `fact_missing` добавляется `offer_not_shown` (поиск не сделан, вопрос о кровати не задан, список не показан), это верное новое поведение; оставлено `toContain('fact_missing')`.

**Отложено (пункты 1–5 «На потом»):**
1. `toldOf`, `aiDirectionOf`: цены «до Нового года дешевле», «от» по направлениям и `occasion_elsewhere` считаются по всем вариантам, включая неподходящие.
2. `repeated` (`ai-tools.ts`): `earlier` включает и подборки, пронумерованные прерванным ходом и не отправленные; защита части 40 — только для текущей подборки.
3. `conversation_child_beds` — одна строка на диалог: вернувшись к прежнему составу, клиент услышит вопрос снова.
4. `NO_FITTING` говорит о детях даже для одних взрослых (3 взр. при одних `DBL`).
5. Размещение `2 взр.` для 3 взрослых даёт `fits`, пустое — `unknown`; «max 2 persons» для 2+1 даёт `not`, хотя поставщик цену дал (редкие случаи).
