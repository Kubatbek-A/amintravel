# Этап 10, часть 41 — обязательные доплаты и включённые услуги тура (41a), окончательная цена расчётом брони (41b)

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок». Часть меняет цены, список отелей и заявки, миграция 0081: одна итоговая проверка (opus). Полный `pnpm check` и `pnpm build` — один раз в конце части (последняя задача).

**Источник.** `.claude/tasks/task-2.md`, первый файл, раздел 1 «Гала-ужин и другие доплаты и включённые услуги тура» целиком: «Что в коде не так» пп. 1–6, «Что сделать» пп. 1–8, «Решения владельца» (2026-12-01), «Порядок работы» шаги 2 и 3. Шаг 1 (проба расчёта брони) сделан координатором: `docs/discovery/06-samo-api-reference.md`, раздел 15. Пункт 7 «Что в коде не так» (статья базы знаний) — владелец, в «Переносы». Шаг 4 (проверка на сервере) — координатор после выкладки.

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. План применён один раз к ветке `stage-10-part-41` от `main` (`6af568f6`; новые файлы — `apply-step.mjs`, правки — `apply-edits.mjs` по блокам «Было/Стало», однотипные замены чисел в тестах — командами шага), коммит на задачу; настоящие выводы — в конце плана.

## Что выяснено (код `main` `6af568f6`)

1. **Доплаты только в `get_offer_details`.** `SearchTour_ADDITIONAL_SERVICES` спрашивает только `OfferContents.forOffer` (`getOfferContents`: три запроса — состав, рейсы, доплаты). Список AI до показа читает рейсы групп и состав каждого варианта (`listFacts`, часть 32a: `getOfferPackage`, до 8 вариантов, 4 с), доплат не читает. Модель в `search_tours`/`find_hotel_tours` доплат не видит.
2. **Несколько номеров.** Вариант нескольких номеров — предложение первого номера с суммой цен и номерами в `raw.aminRooms` (`RoomPart.offerId` — предложение поиска каждого номера). `get_offer_details` спрашивает содержимое предложения варианта, то есть первого номера (`contents.forOffer(offer)` → `paidExtrasForAi(contents.extras)`): доплаты остальных номеров не спрашиваются. Отсюда 200 EUR вместо 350.
3. **Правило модели** `AI_RULES`: «Платные доп. услуги (paid_extras) не входят в цену тура. … не складывай её с ценой тура»; `PaidExtraForAi.price` — «за весь состав», а это состав одного номера.
4. **Три состояния.** `readExtras`: `[]` и `""` — `null`, сбой запроса — тоже `null` (`#optional`), `toOfferContents` — `extras: null` и при пустом ответе. Модель получает `paid_extras: null` — «о доп. услугах скажет менеджер» — и там, где поставщик прямо ответил «доплат нет».
5. **Состав тура.** `packageKindOf`: `service` — по словам «трансфер», «экскурси», «туркод»/«tour code», иначе `service`. `includesWords` (список клиенту) называет перелёт, трансфер, страховку, экскурсию и проживание; строки `service` («Gala Dinner: New Year Gala Dinner» у Crystal Bay, «Внутренний перелёт» у Kompas) в список не попадают.
6. **Валюта доплат.** Запрос доплат идёт с `CURRENCY` = `contentsCurrencyOf(offer)`: `offers.raw.currencyId` — это `currencyKey` строки цены (у турецкого тура — `3`, EUR; образец `kompas.gds-bishkek-antalya.price.json`), а не `CURRENCY` запроса поиска (`2`). Значит, доплаты уже спрашиваются в валюте цены тура (поэтому в диалоге 30.11 было «200 EUR»). Запасной путь — `request.currencyId` (`2`, доллары) — только для предложений без `currencyKey` (сохранённых до части 9/5). Отдельный справочник валют не нужен: строка цены называет id своей валюты. Доплата в долларах при цене в евро (`toOfferContents` оставляет доллары, решение владельца 2026-11-17) с ценой не складывается.
7. **`Packet`.** В `SearchTour_ADDITIONAL_SERVICES` у всех услуг `Packet: 0` (раздел 15: `packet: 1` в `Booking_GetServices` — услуга из состава тура, её цена уже в цене). Код поле не читает.
8. **Транспорт SAMO.** Только `GET`, повтор запроса без ответа (часть 40) для `Booking_*` уже не действует (`NEVER_REPEATED`). Ответ `{"api":{"error":0,"action":"Booking_Init","message":"Module does not exist or is not enabled: Booking;"}}` (Crystal Bay) — не ошибка по `readSamoError` (кода нет), затем «the answer has no Booking_Init» (`unknown`): слова поставщика теряются. `Booking_*` код не вызывает.
9. **Заявка.** `AiLeads.create`: перепроверка цены, `leads.price_at_search`/`price_at_recheck` — цена тура; примечание заявки (`leads.note`, до 2 000 знаков) — строки номеров (`roomsNote`) и возраст детей; карточка заявки в админке показывает примечание полем «Примечание». Комиссию турфирмы менеджер вписывает сам (`leads.commission`), из ответов поставщика её никто не читает.
10. **Сведения хода.** `offerLines` (`ai-context.ts`) пишет модели в каждом ходе цену варианта из `offers.price` — цену тура.
11. Последняя миграция `main` — 0080 (81 миграция; журнал `when` 0080 — `1796000000000`). Eval — 183 сценария, предел 200; последние ru-161 и ky-11.

## Решения автора

1. **Доплаты — отдельным запросом.** Новый метод адаптера `getOfferExtras` (один `SearchTour_ADDITIONAL_SERVICES` по `CATCLAIM` и валюте цены): `[]` — поставщик ответил, что доплат нет (`[]` и `""`; ответ на чужой `CATCLAIM` тоже `""`, но чужих id код не шлёт), `null` — сбой или ответ другой формы. `readExtras` так же; услуга с `Packet: 1` — в цене тура, не доплата. `OfferContentsResponse.extras` — `[]` при «доплат нет» (карточка тура: «Туроператор: доп. услуг нет»).
2. **Доплаты каждого номера.** `OfferContents.chargesFor(offers, waitMs)` — по каждому предложению: номера варианта (`raw.aminRooms` → предложение каждого номера из базы, `SearchStore.findOffer`) или само предложение; доплаты каждого номера — из прочитанного содержимого, из запомненного (10 минут, ключ — поставщик, `CATCLAIM`, валюта: список, сохранённый отдельным поиском, — те же ответы), иначе запрос; все параллельно в пределах ограничителя поставщика (часть 40), ждём `LIST_EXTRAS_WAIT_MS` = 6 с; не ответил — «поставщик не ответил», запрос продолжается и запоминает ответ. Доплаты спрашиваются всегда, не только при запасе запросов поиска: это цена.
3. **Итог** (`search/offer-charges.ts`, чистые функции): обязательные доплаты в валюте цены — по названию и дате, сумма за всех и по номерам; в другой валюте — отдельно (к цене не прибавляются, менеджеру пометка); необязательные — отдельно; итог = цена тура + обязательные в валюте цены (до цента). Состояние: `found` — есть обязательные; `none` — все номера ответили, обязательных нет; `unknown` — номер не ответил (итог — по ответившим, `complete: false`). Новогодний ужин (тур накрывает 31.12, `spansNewYear`): `required` (обязательная доплата со словами «gala», «new year», «новогодн…», «праздничный ужин», «christmas», «рождеств…»), `included` (такая строка состава), `optional` (необязательная доплата), `unknown` (ничего).
4. **Итог хранится с предложением** в `offers.raw.aminCharges` (как номера варианта в `raw.aminRooms`; схема базы не меняется): так «Сведения хода» (`offerLines`) и заявка видят тот же итог, что список, и в следующих ходах. Пишет `OfferContents` (`SearchStore.keepCharges`) после чтения.
5. **Список клиенту** (WhatsApp, Instagram, кыргызский; список отелей, номеров одного отеля, дат одного отеля): главная цена варианта — итог; под ней строка «в том числе обязательный новогодний ужин 31.12 - 350 EUR» (несколько — «в том числе обязательные доплаты: …; …»); обязательная доплата в другой валюте — «сверх этой цены: … - 219 USD; сумму в валюте тура уточнит менеджер». Номера варианта — строками со своими ценами тура, «Всего за 2 номера» — итог. Список отелей поиска и подборка на несколько номеров — по итогу (стабильно; у поиска — чартеры раньше регулярных, как было): до нумерации читаются доплаты вариантов (`chargesFor`), сортировка, затем список. Кандидаты `choose_offers` (до 24) — по цене тура: доплаты читаются только у выбранных восьми (перенос).
6. **Модели** у каждого варианта (`search_tours`, `find_hotel_tours`, `get_hotel_variants`, `get_offer_details`): `price` — итог, `tour_price` — цена тура, `required_extras` (название, дата, сумма за всех, по номерам), `required_extras_status` (`found`/`none`/`unknown`), `extras_other_currency`, `optional_extras` (название, цена за всех, `price_with` — итог с услугой, его считает код), `new_year_dinner`. `paid_extras` убран. Правило `AI_RULES` о доплатах заменено; вопрос «входит ли гала-ужин?» по списку — по `new_year_dinner` вариантов и строкам «Сведений хода», без вызовов.
7. **Включённые услуги**: `includesWords` — «новогодний ужин» (строка состава со словами ужина), «внутренний перелёт» (`внутренн… перел…`, `domestic flight`); экскурсии — как были; туркод не показывается. В блоке «В стоимость входит:» — «➕ новогодний ужин», «➕ внутренний перелёт»; по-кыргызски — «жаңы жылдык кечки тамак», «ички авиакаттам».
8. **Заявка**: примечание заявки — «Цена тура: …», «Обязательные доплаты: … (номер 1 - …, номер 2 - …)», «Итого с обязательными доплатами: …», доплата в другой валюте, «Расчёт поставщика: … (совпал / отличается)» или «расчёт поставщика не получен». Цена заявки (`price_at_search`/`price_at_recheck`) остаётся ценой тура — так её сверяет перепроверка; итог — строкой примечания (миграции схемы нет). `create_lead` отдаёт модели `total`. Комиссии нет нигде.
9. **Расчёт брони (41b)** — `calcOffer` адаптера: строго `Booking_Init` (POST, `cat_claim`, `booking_type=packet`) → `Booking_GetClaimInfo` → `Booking_CalcClaim` (`claim_guid`, `currency` — id валюты цены). Другие методы `Booking_*` вызвать нельзя: действия — только из `BOOKING_CALC_ACTIONS`, тест читает исходники `src` и не находит других имён `Booking_…`. Схемы разбора — `claim_guid`; `is_gds_freight`; `price`, `currency_id`, `currency_alias`: `commission` и суммы агентства не читаются, не хранятся, в журнал не попадают (транспорт пишет только имена параметров). «Module does not exist or is not enabled» — `off`, адаптер не спрашивает этого поставщика сутки (`BOOKING_OFF_TTL_MS`). Запрос — с `AbortSignal.timeout(BOOKING_CALC_WAIT_MS)` = 9 с.
10. **Окончательная цена** (`search/final-price.ts`, `OfferFinalPrice`): по каждому номеру; цена расчёта принимается, только если `is_gds_freight` = false и валюта расчёта = валюта цены; иначе (GDS, другая валюта, `off`, сбой, нет ответа за 9 с, настройка выключена) — цена поиска + обязательные доплаты. Вызывается в `get_offer_details` и `create_lead`. Итог расчёта отличается от итога списка — модель получает `price_changed_by_supplier` (было, стало, причина «туроператор пересчитал заявку с обязательными доплатами») и называет новую цену, как при перепроверке. `create_lead` расчётом не останавливается (заявка уходит менеджеру со строкой расчёта): перепроверка цены тура остаётся единственной причиной `price_changed`. Расчёт не ответил — в примечании «расчёт поставщика не получен». Настройка `search.bookingCalc` (переключатель, по умолчанию включено, раздел «Поиск»).
11. **Миграция 0081** — новая версия активного `system.sales`: строка 0058 «Платные доп. услуги не перечисляй списком и не предлагай в каждом ответе: предложи одну-две к месту или когда клиент спросит» заменена (необязательные — только по прямому вопросу; об обязательных — всегда), блок «Цена с доплатами и новогодний ужин» в конце, если его нет. Идемпотентно, как 0079. Текст продаж свежей базы после 0079 — 16 737 знаков, предел промпта — 20 000: блок короткий (три строки), а текст длиннее предела миграция оставляет как есть (выкладка не падает).
12. **Eval**: мир сценариев — содержимое `gala` (обязательный новогодний ужин по номерам, необязательный индивидуальный трансфер) и `nodinner` (тур через Новый год, о ужине ничего); ru-162 (список с доплатой и итогом), ru-163 («пересчитайте с гала-ужином» — одна сумма), ru-164 («входит ли гала-ужин?» по списку — без вызовов), ru-165 (индивидуальный трансфер — только по вопросу), ru-166 (новогодний тур без данных — «уточнит менеджер» и пометка). 188 сценариев.

## Global Constraints

1. После каждой задачи — `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json` (и `@amin/contracts`, `@amin/admin`, если затронуты), eslint и prettier по изменённым файлам, затронутые файлы тестов по одному (`pnpm exec vitest run <файл>`), тесты с базой — по одному файлу (Mac 8 ГБ). Полный `pnpm check` и `pnpm build` — один раз в последней задаче.
2. Живые поставщики, сервер и модель не используются. Комиссия и суммы агентства не читаются нигде.
3. Статья базы знаний «Праздничные даты: гала-ужин и штрафы» не трогается (владелец).

Инструменты применения: `T=/Users/gulbadam/Desktop/Own/untitled\ folder/.superpowers/stage3-wip/plan-tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/41-required-extras-final-price.md`, рабочая папка — корень ветки.

---
### Task 1: Доплаты отдельным запросом и три состояния; расчёт брони в адаптере SAMO (только три метода)

**Files:**
- Create: `apps/api/test/fixtures/samo/charges/*.json` (живые образцы пробы 2026-12-01 и задания), `apps/api/test/samo-adapter-extras-calc.int-spec.ts`, `apps/api/src/suppliers/samo/booking-actions.spec.ts`
- Modify: `apps/api/src/suppliers/travel-supplier.ts` (`bookingCalc`, `getOfferExtras`, `calcOffer`, `SupplierBookingCalc`), `apps/api/src/suppliers/samo/samo-offer-contents.ts` (`readExtras`: `[]` — «доплат нет»; `Packet: 1` — в цене), `apps/api/src/suppliers/samo/samo-errors.ts` (ответ `api`), `apps/api/src/suppliers/samo/samo-transport.ts` (`method`), `apps/api/src/suppliers/samo/samo-adapter.ts` (`getOfferExtras`, `calcOffer`, `BOOKING_CALC_ACTIONS`), `apps/api/src/search/offer-contents.ts` (`toOfferContents`: `[]` остаётся `[]`), `apps/admin/src/search/offer-details.tsx`, `apps/admin/src/i18n/ru.ts` («доп. услуг нет»), `apps/api/test/support/fake-samo-server.ts` (метод запроса), `.prettierignore`, `apps/api/test/fixtures/samo/README.md`
- Test: `apps/api/src/suppliers/samo/samo-offer-contents.spec.ts`, `apps/api/src/suppliers/samo/samo-errors-api.spec.ts`, `apps/api/test/samo-adapter-extras-calc.int-spec.ts`, `apps/api/src/suppliers/samo/booking-actions.spec.ts`

- [ ] **Step 1: Тесты**

Образцы — папка `apps/api/test/fixtures/samo/charges/`. Ответы пробы 2026-12-01 (`calc-probe.mjs` координатора, только чтение и черновики расчёта) записаны значениями, как пришли; группа, `id` и `title` доплат — по форме ответов 2026-11-17 (проба печатала только `name`, `Required`, `Packet`, `price`, `currency`, `dateBeg`); у `Booking_*` оставлены поля, которые читает код, и несколько соседних; `commission` в пробе был скрыт — в образце число-заглушка, чтобы тест видел, что оно не читается. Ответы Китая («Buffet dinner») и Таиланда (необязательный ужин) — по описанию задания, тем же видом.

Создайте `apps/api/test/fixtures/samo/charges/kompas.ny-belek-innvista.SearchTour_ADDITIONAL_SERVICES.json`:

```json
{"SearchTour_ADDITIONAL_SERVICES":[{"id":5,"name":"Другое","services":[{"id":90211,"name":"TR: NEW YEAR GALA DINNER","title":"TR: NEW YEAR GALA DINNER (INNVISTA HOTELS BELEK)","dateBeg":"20261231","dateEnd":"20261231","Required":1,"Packet":0,"price":"200","currency":"EUR","currencyKey":3}]}]}
```

Создайте `apps/api/test/fixtures/samo/charges/kompas.ny-belek-innvista-child.SearchTour_ADDITIONAL_SERVICES.json`:

```json
{"SearchTour_ADDITIONAL_SERVICES":[{"id":5,"name":"Другое","services":[{"id":90211,"name":"TR: NEW YEAR GALA DINNER","title":"TR: NEW YEAR GALA DINNER (INNVISTA HOTELS BELEK)","dateBeg":"20261231","dateEnd":"20261231","Required":1,"Packet":0,"price":"150","currency":"EUR","currencyKey":3}]}]}
```

Создайте `apps/api/test/fixtures/samo/charges/kompas.ny-belek-innvista.SearchTour_ADDITIONAL_SERVICES.usd.json`:

```json
{"SearchTour_ADDITIONAL_SERVICES":[{"id":5,"name":"Другое","services":[{"id":90211,"name":"TR: NEW YEAR GALA DINNER","title":"TR: NEW YEAR GALA DINNER (INNVISTA HOTELS BELEK)","dateBeg":"20261231","dateEnd":"20261231","Required":1,"Packet":0,"price":"219","currency":"USD","currencyKey":2}]}]}
```

Создайте `apps/api/test/fixtures/samo/charges/kompas.ny-belek-innvista.SearchTour_PACKET.json`:

```json
{"SearchTour_PACKET":[{"type":"freight","name":"Бишкек -> Анталия, ECONOM","dateBeg":"20261228","dateEnd":"20261228"},{"type":"hotel","name":"INNVISTA HOTELS BELEK 5*, STANDARD ROOM/DBL, AI","dateBeg":"20261228","dateEnd":"20270103"},{"type":"insure","name":"Турция, Turkey (15000 EUR) Сакбол","dateBeg":"20261228","dateEnd":"20270103"},{"type":"service","name":"Трансфер: TR: a/p AYT-hotel-a/p AYT (GDS)","dateBeg":"20261228","dateEnd":"20270103"},{"type":"freight","name":"Анталия -> Бишкек, ECONOM","dateBeg":"20270103","dateEnd":"20270103"}]}
```

Создайте `apps/api/test/fixtures/samo/charges/kompas.ny-phuket-aochalong.SearchTour_ADDITIONAL_SERVICES.json`:

```json
{"SearchTour_ADDITIONAL_SERVICES":[{"id":5,"name":"Другое","services":[{"id":90301,"name":"TH: NEW YEAR GALA DINNER","title":"TH: NEW YEAR GALA DINNER (AOCHALONG VILLA RESORT & SPA)","dateBeg":"20261231","dateEnd":"20261231","Required":1,"Packet":0,"price":"179","currency":"USD","currencyKey":2}]},{"id":1,"name":"VIP-услуга","services":[{"id":70101,"name":"KZ: VIP-услуги в аэропорту Алматы МЕЖДУНАРОДНЫЕ рейсы - ВЫЛЕТ","title":"KZ: VIP-услуги в аэропорту Алматы МЕЖДУНАРОДНЫЕ рейсы - ВЫЛЕТ (Алматы—>Пхукет)","dateBeg":"20261226","dateEnd":"20261226","Required":0,"Packet":0,"price":"409","currency":"USD","currencyKey":2}]},{"id":2,"name":"Трансфер","services":[{"id":70201,"name":"TH: Ind: A/P Phuket - Hotel Phuket.","title":"TH: Ind: A/P Phuket - Hotel Phuket.","dateBeg":"20261226","dateEnd":"20261226","Required":0,"Packet":0,"price":"52","currency":"USD","currencyKey":2},{"id":70202,"name":"TH: Ind: Hotel Phuket - A/P Phuket.","title":"TH: Ind: Hotel Phuket - A/P Phuket.","dateBeg":"20270101","dateEnd":"20270101","Required":0,"Packet":0,"price":"52","currency":"USD","currencyKey":2}]}]}
```

Создайте `apps/api/test/fixtures/samo/charges/kompas.china-buffet.SearchTour_ADDITIONAL_SERVICES.json`:

```json
{"SearchTour_ADDITIONAL_SERVICES":[{"id":5,"name":"Другое","services":[{"id":90401,"name":"CN: Питание: Buffet dinner (once per stay)","title":"CN: Питание: Buffet dinner (once per stay)","dateBeg":"20270210","dateEnd":"20270210","Required":1,"Packet":0,"price":"135","currency":"USD","currencyKey":2}]},{"id":2,"name":"Трансфер","services":[{"id":70301,"name":"CN: Ind: A/P Sanya - Hotel","title":"CN: Ind: A/P Sanya - Hotel","dateBeg":"20270207","dateEnd":"20270207","Required":0,"Packet":0,"price":"60","currency":"USD","currencyKey":2}]}]}
```

Создайте `apps/api/test/fixtures/samo/charges/kompas.thai-optional-gala.SearchTour_ADDITIONAL_SERVICES.json`:

```json
{"SearchTour_ADDITIONAL_SERVICES":[{"id":5,"name":"Другое","services":[{"id":90501,"name":"TH: NEW YEAR GALA DINNER","title":"TH: NEW YEAR GALA DINNER","dateBeg":"20261231","dateEnd":"20261231","Required":0,"Packet":0,"price":"150","currency":"USD","currencyKey":2},{"id":90502,"name":"TH: Transfer in the package","title":"TH: Transfer in the package","dateBeg":"20261226","dateEnd":"20261226","Required":1,"Packet":1,"price":"30","currency":"USD","currencyKey":2}]}]}
```

Создайте `apps/api/test/fixtures/samo/charges/kompas.ny-belek-bellis.SearchTour_ADDITIONAL_SERVICES.json`:

```json
{"SearchTour_ADDITIONAL_SERVICES":[]}
```

Создайте `apps/api/test/fixtures/samo/charges/kompas.ny-belek-spice.SearchTour_ADDITIONAL_SERVICES.json`:

```json
{"SearchTour_ADDITIONAL_SERVICES":""}
```

Создайте `apps/api/test/fixtures/samo/charges/crystalbay.ny-phuquoc.SearchTour_PACKET.json`:

```json
{"SearchTour_PACKET":[{"type":"freight","name":"Алматы -> Фукуок, Эконом","dateBeg":"20261231","dateEnd":"20261231"},{"type":"insure","name":"Вьетнам, Стандартная Медицинская","dateBeg":"20261231","dateEnd":"20270107"},{"type":"hotel","name":"Ngoc Chau Hotel Phu Quoc 3*, SUPERIOR (NO VIEW)/DBL, BB","dateBeg":"20270101","dateEnd":"20270107"},{"type":"service","name":"Gala Dinner: New Year Gala Dinner","dateBeg":"20261231","dateEnd":"20261231"},{"type":"service","name":"Tourcode: TOUR CODE KZ","dateBeg":"20270101","dateEnd":"20270107"},{"type":"service","name":"Трансфер: PHU QUOC R/T GROUP TRANSFER (A - H - A)","dateBeg":"20270101","dateEnd":"20270107"},{"type":"freight","name":"Фукуок -> Алматы, Эконом","dateBeg":"20270107","dateEnd":"20270107"}]}
```

Создайте `apps/api/test/fixtures/samo/charges/kompas.block-phuket.Booking_Init.json`:

```json
{"Booking_Init":{"claim_guid":"04105B89-45BF-4991-9C35-7E8FA8C6A849","is_cached":false}}
```

Создайте `apps/api/test/fixtures/samo/charges/kompas.block-phuket.Booking_GetClaimInfo.json`:

```json
{"Booking_GetClaimInfo":{"claim_guid":"04105B89-45BF-4991-9C35-7E8FA8C6A849","partner_id":4195,"partpass_id":3106,"tour_id":6092,"tour_name":"TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Air Astana block","checkin":"2026-12-26T00:00:00","is_gds_freight":false,"peoples":[{"key":1,"type":"ADL"},{"key":2,"type":"ADL"}],"hotels":[{"id":44810,"name":"AOCHALONG VILLA RESORT & SPA","room_name":"SUPERIOR ROOM","htplace_name":"DBL","meal_name":"BB","datebeg":"2026-12-26","dateend":"2027-01-01"}],"freights":[{"name":"KC603","datebeg":"2026-12-26T00:00:00","src_port_name":"ALA","src_time":"01:40:00","trg_port_name":"HKT","trg_time":"10:50:00","class_name":"ECONOM"},{"name":"KC564","datebeg":"2027-01-01T00:00:00","src_port_name":"HKT","src_time":"10:45:00","trg_port_name":"ALA","trg_time":"16:10:00","class_name":"ECONOM"}],"services":[{"offer_guid":"58067C51-70BB-D5E0-7632-00F5C5D59B8F","name":"TH: NEW YEAR GALA DINNER","datebeg":"2026-12-31T00:00:00","dateend":"2026-12-31T00:00:00","is_removable":true}],"insurances":[]}}
```

Создайте `apps/api/test/fixtures/samo/charges/kompas.block-phuket.Booking_CalcClaim.json`:

```json
{"Booking_CalcClaim":{"price":2401.87,"currency_id":2,"currency_alias":"USD","commission":180.14,"is_promo_applied":false,"promo_sum":null,"claim_guid":"04105B89-45BF-4991-9C35-7E8FA8C6A849","messages":null,"is_cached":false,"penalty_info":{"date":"2026-11-30T00:00:00","percent":100,"sum":null,"only_confirmed":true,"currency_alias":null,"currency_id":null}}}
```

Создайте `apps/api/test/fixtures/samo/charges/kompas.gds-belek.Booking_GetClaimInfo.json`:

```json
{"Booking_GetClaimInfo":{"claim_guid":"1DA2EBCA-2F58-4EDB-884C-089338CD9364","partner_id":4195,"partpass_id":3106,"tour_id":4560,"tour_name":"TR: Анталия из Бишкека (GDS: Pegasus Airlines прямой рейс)","checkin":"2026-12-28T00:00:00","is_gds_freight":true,"peoples":[{"key":1,"type":"ADL"},{"key":2,"type":"ADL"}],"hotels":[{"id":31392,"name":"INNVISTA HOTELS BELEK","room_name":"STANDARD ROOM","htplace_name":"DBL","meal_name":"AI","datebeg":"2026-12-28","dateend":"2027-01-03"}],"services":[{"offer_guid":"83666874-4999-BAC0-B845-D9337EE7F227","name":"TR: NEW YEAR GALA DINNER","datebeg":"2026-12-31T00:00:00","dateend":"2026-12-31T00:00:00","is_removable":true}],"insurances":[]}}
```

Создайте `apps/api/test/fixtures/samo/charges/kompas.gds-belek.Booking_CalcClaim.json`:

```json
{"Booking_CalcClaim":{"price":1151.66,"currency_id":3,"currency_alias":"EUR","commission":86.37,"is_promo_applied":false,"promo_sum":null,"claim_guid":"1DA2EBCA-2F58-4EDB-884C-089338CD9364","messages":null,"is_cached":false}}
```

Создайте `apps/api/test/fixtures/samo/charges/crystalbay.Booking_Init.json`:

```json
{"api":{"error":0,"action":"Booking_Init","message":"Module does not exist or is not enabled: Booking;"}}
```

#### Правка `.prettierignore`

Было:

```
# The variants of hotels as the servers sent them, a row per line (stage 9, part 6)
apps/api/test/fixtures/samo/variants/
```

Стало:

```
# The variants of hotels as the servers sent them, a row per line (stage 9, part 6)
apps/api/test/fixtures/samo/variants/
# The paid extras and the price of a draft of a claim as the probe of 2026-12-01 got them (stage 10, part 41)
apps/api/test/fixtures/samo/charges/
```

#### Правка `apps/api/test/fixtures/samo/README.md`

Было:

```
## Как XML-пример становится JSON
```

Стало:

```
## Обязательные доплаты и расчёт брони (`charges/`, этап 10, часть 41)

Значения — из пробы координатора 2026-12-01 (справочник, раздел 15; только чтение и черновики расчёта, токенов и адресов нет). Проба печатала у доплат только `name`, `Required`, `Packet`, `price`, `currency`, `dateBeg`: группа, `id` и `title` записаны по форме ответов 2026-11-17 (`details/`). У ответов `Booking_*` оставлены поля, которые читает код, и несколько соседних; `commission` в пробе был скрыт — в образцах число-заглушка (код его не читает, тест это проверяет). Китай («Buffet dinner») и необязательный ужин Таиланда — по описанию задания `.claude/tasks/task-2.md`, тем же видом.

| Файл                                                           | Что в нём                                                                                                   |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `kompas.ny-belek-innvista.SearchTour_ADDITIONAL_SERVICES.json` | Innvista Hotels Belek, 28.12, 6 ночей, 2 взрослых, `CURRENCY=3`: новогодний ужин 200 EUR, `Required: 1`     |
| `kompas.ny-belek-innvista-child.…`                             | то же, 1 взрослый и ребёнок 9 лет: 150 EUR                                                                  |
| `kompas.ny-belek-innvista.….usd.json`                          | 2 взрослых, `CURRENCY=2`: 219 USD — доплата не в валюте цены                                                |
| `kompas.ny-belek-innvista.SearchTour_PACKET.json`              | состав тура Innvista: ужина нет                                                                             |
| `kompas.ny-phuket-aochalong.…`                                 | Пхукет, 26.12: ужин 179 USD (`Required: 1`; расчёт — 178,57), VIP и индивидуальный трансфер (`Required: 0`) |
| `kompas.china-buffet.…`                                        | Китай: «Питание: Buffet dinner (once per stay)», 135 USD, `Required: 1`; индивидуальный трансфер            |
| `kompas.thai-optional-gala.…`                                  | Таиланд: необязательный новогодний ужин (`Required: 0`); строка с `Packet: 1` — в цене тура                 |
| `kompas.ny-belek-bellis.…`, `kompas.ny-belek-spice.…`          | ответ «доплат нет»: `[]` и `""`                                                                             |
| `crystalbay.ny-phuquoc.SearchTour_PACKET.json`                 | Фукуок, 31.12: строка состава «Gala Dinner: New Year Gala Dinner»                                           |
| `kompas.block-phuket.Booking_*.json`                           | блочный тур Пхукета: `is_gds_freight: false`, расчёт 2 401,87 USD                                           |
| `kompas.gds-belek.Booking_*.json`                              | GDS-тур Белека: `is_gds_freight: true`, расчёт 1 151,66 EUR — без перелёта                                  |
| `crystalbay.Booking_Init.json`                                 | `{"api":{… "message":"Module does not exist or is not enabled: Booking;"}}`                                 |

## Как XML-пример становится JSON
```

#### Правка `apps/api/src/suppliers/samo/samo-offer-contents.spec.ts`

Было:

```ts
      expect(readPackage(value('packet', 'SearchTour_PACKET'), NOT_SECRET), request).toBeNull();
      expect(
        readExtras(value('extras', 'SearchTour_ADDITIONAL_SERVICES'), NOT_SECRET),
        request,
      ).toBeNull();
```

Стало:

```ts
      expect(readPackage(value('packet', 'SearchTour_PACKET'), NOT_SECRET), request).toBeNull();
      // `""` is «no extras» (stage 10, part 41): an id of no tour answers so too, but the code
      // never sends one; an error answer is not read.
      const extras = value('extras', 'SearchTour_ADDITIONAL_SERVICES');
      expect(readExtras(extras, NOT_SECRET), request).toEqual(extras === '' ? [] : null);
```

#### Правка `apps/api/src/suppliers/samo/samo-offer-contents.spec.ts`

Было:

```ts
  it('says nothing for no extras, and leaves out an extra without a price', () => {
    for (const tour of [
      'crystalbay.almaty-phuquoc',
      'crystalbay.bishkek-phuquoc',
      'kompas.gds-bishkek-antalya',
      'kompas.regular-bishkek-sharjah',
    ]) {
      expect(
        readExtras(answer(tour, 'SearchTour_ADDITIONAL_SERVICES', '.usd'), NOT_SECRET),
        tour,
      ).toBeNull();
    }
```

Стало:

```ts
  it('says «none» for no extras ([] and ""), and leaves out an extra without a price (stage 10, part 41)', () => {
    for (const tour of [
      'crystalbay.almaty-phuquoc',
      'crystalbay.bishkek-phuquoc',
      'kompas.gds-bishkek-antalya',
      'kompas.regular-bishkek-sharjah',
    ]) {
      expect(
        readExtras(answer(tour, 'SearchTour_ADDITIONAL_SERVICES', '.usd'), NOT_SECRET),
        tour,
      ).toEqual([]);
    }
    // An answer of another form is not read: nothing is known.
    expect(readExtras({ error: 1 }, NOT_SECRET)).toBeNull();
    expect(readExtras(null, NOT_SECRET)).toBeNull();
```

#### Правка `apps/api/src/suppliers/samo/samo-offer-contents.spec.ts`

Было:

```ts
describe('the days in the hotel and the currency of a live price (stage 9, part 5)', () => {
```

Стало:

```ts
describe('the required extras of the New Year (stage 10, part 41: the probe of 2026-12-01)', () => {
  const CHARGES = path.resolve(import.meta.dirname, '../../../test/fixtures/samo/charges');
  const sample = (file: string): unknown =>
    (JSON.parse(readFileSync(path.join(CHARGES, file), 'utf8')) as Record<string, unknown>)[
      file.includes('PACKET') ? 'SearchTour_PACKET' : 'SearchTour_ADDITIONAL_SERVICES'
    ];
  const extras = (file: string) =>
    readExtras(sample(`${file}.SearchTour_ADDITIONAL_SERVICES.json`), NOT_SECRET);

  it('reads the gala dinner of Kompas for the party of each room: 200 EUR and 150 EUR', () => {
    expect(extras('kompas.ny-belek-innvista')).toEqual([
      {
        group: 'Другое',
        name: 'TR: NEW YEAR GALA DINNER',
        title: 'TR: NEW YEAR GALA DINNER (INNVISTA HOTELS BELEK)',
        price: 200,
        currency: 'EUR',
        required: true,
        dateFrom: '2026-12-31',
        dateTo: '2026-12-31',
      },
    ]);
    expect(extras('kompas.ny-belek-innvista-child')?.map((one) => one.price)).toEqual([150]);
  });

  it('reads a second required extra and the optional ones apart', () => {
    expect(
      extras('kompas.china-buffet')?.map((one) => [one.name, one.price, one.required]),
    ).toEqual([
      ['CN: Питание: Buffet dinner (once per stay)', 135, true],
      ['CN: Ind: A/P Sanya - Hotel', 60, false],
    ]);
    expect(extras('kompas.ny-phuket-aochalong')?.map((one) => [one.price, one.required])).toEqual([
      [179, true],
      [409, false],
      [52, false],
      [52, false],
    ]);
  });

  it('reads an optional gala dinner as optional, and leaves out a line of the package (Packet 1)', () => {
    expect(extras('kompas.thai-optional-gala')?.map((one) => [one.name, one.required])).toEqual([
      ['TH: NEW YEAR GALA DINNER', false],
    ]);
  });

  it('says «none» for an empty list and an empty string', () => {
    expect(extras('kompas.ny-belek-bellis')).toEqual([]);
    expect(extras('kompas.ny-belek-spice')).toEqual([]);
  });

  it('reads the gala dinner of Crystal Bay as a line of the package', () => {
    const items = readPackage(sample('crystalbay.ny-phuquoc.SearchTour_PACKET.json'), NOT_SECRET);
    expect(items?.find((item) => item.name.startsWith('Gala Dinner'))).toEqual({
      kind: 'service',
      name: 'Gala Dinner: New Year Gala Dinner',
      stopped: false,
      dateFrom: '2026-12-31',
      dateTo: '2026-12-31',
    });
  });
});

describe('the days in the hotel and the currency of a live price (stage 9, part 5)', () => {
```

#### Правка `apps/api/test/samo-adapter.spec.ts`

Было:

```ts
      'hotelSearch',
      'offerContents',
      'booking',
    ]);
    expect([...adapter.capabilities]).toEqual([
      'reference',
      'hotels',
      'search',
      'recheck',
      'hotelDetails',
      'hotelVariants',
      'calendar',
      'hotelSearch',
      'offerContents',
    ]);
```

Стало:

```ts
      'hotelSearch',
      'offerContents',
      'bookingCalc',
      'booking',
    ]);
    expect([...adapter.capabilities]).toEqual([
      'reference',
      'hotels',
      'search',
      'recheck',
      'hotelDetails',
      'hotelVariants',
      'calendar',
      'hotelSearch',
      'offerContents',
      // The price of a draft of a claim (stage 10, part 41).
      'bookingCalc',
    ]);
```

#### Правка `apps/api/test/samo-adapter-offer-contents.int-spec.ts`

Было:

```ts
    expect(open).toMatchObject({ items: null, extras: null, failed: 0 });
```

Стало:

```ts
    // `""` — no extras (stage 10, part 41).
    expect(open).toMatchObject({ items: null, extras: [], failed: 0 });
```

#### Правка `apps/api/test/samo-adapter-offer-contents.int-spec.ts`

Было:

```ts
      expect(contents, request).toMatchObject({
        items: null,
        there: null,
        back: null,
        extras: null,
      });
```

Стало:

```ts
      expect(contents, request).toMatchObject({
        items: null,
        there: null,
        back: null,
        // `""` is «no extras» (stage 10, part 41): the code never sends an id of no tour.
        extras: answers['extras']!.text.includes('""') ? [] : null,
      });
```

#### Правка `apps/api/test/samo-adapter-search.spec.ts`

Было:

```ts
      'hotelSearch',
      'offerContents',
    ]);
  });

  it('asks for the currency of the direction once, then for prices in it, and reads the offers', async () => {
```

Стало:

```ts
      'hotelSearch',
      'offerContents',
      // The price of a draft of a claim (stage 10, part 41).
      'bookingCalc',
    ]);
  });

  it('asks for the currency of the direction once, then for prices in it, and reads the offers', async () => {
```

#### Правка `apps/api/test/supplier-probe.spec.ts`

Было:

```ts
      contents: { items: null, there: null, back: null, extras: null, failed: 1 },
```

Стало:

```ts
      // `""` of the extras — none said, 0 (stage 10, part 41).
      contents: { items: null, there: null, back: null, extras: 0, failed: 1 },
```

Создайте `apps/api/src/suppliers/samo/samo-errors-api.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { readSamoError, samoReportKind } from './samo-errors.js';

describe('an answer with the supplier’s words under `api` (stage 10, part 41)', () => {
  const OFF = {
    api: {
      error: 0,
      action: 'Booking_Init',
      message: 'Module does not exist or is not enabled: Booking;',
    },
  };

  it('is a failure with those words, of no code', () => {
    const report = readSamoError('Booking_Init', OFF);
    expect(report).toEqual({ message: 'Module does not exist or is not enabled: Booking;' });
    expect(samoReportKind(report!, 200)).toBe('unknown');
  });

  it('is no failure when the answer is under the method', () => {
    expect(readSamoError('Booking_Init', { Booking_Init: { claim_guid: 'A1' }, ...OFF })).toBe(
      undefined,
    );
    expect(readSamoError('Booking_Init', { api: { error: 0, message: '' } })).toBeUndefined();
  });
});
```

Создайте `apps/api/src/suppliers/samo/booking-actions.spec.ts`:

```ts
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { BOOKING_CALC_ACTIONS } from './samo-adapter.js';

/** `apps/api/src`. */
const SRC = path.resolve(import.meta.dirname, '../..');

/** The code of the application: every `.ts` file of `src` but the tests. */
function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const at = path.join(dir, entry.name);
    if (entry.isDirectory()) return sources(at);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts') ? [at] : [];
  });
}

describe('the methods of the booking the code may call (stage 10, part 41)', () => {
  it('are the three of the price of a draft, in their order', () => {
    expect(BOOKING_CALC_ACTIONS).toEqual([
      'Booking_Init',
      'Booking_GetClaimInfo',
      'Booking_CalcClaim',
    ]);
  });

  it('are the only methods of the booking the code names: no claim saved, no tourist, no service, no flight, nothing deleted', () => {
    const named = new Set<string>();
    for (const file of sources(SRC)) {
      for (const match of readFileSync(file, 'utf8').matchAll(/Booking_[A-Za-z]+/g)) {
        named.add(match[0]);
      }
    }
    expect([...named].sort()).toEqual([...BOOKING_CALC_ACTIONS].sort());
  });
});
```

Создайте `apps/api/test/samo-adapter-extras-calc.int-spec.ts`:

```ts
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { Secret } from '../src/config/secret.js';
import { SamoAdapter } from '../src/suppliers/samo/samo-adapter.js';
import {
  SAMO_TRANSPORT_DEFAULTS,
  SamoTransport,
  type SupplierLogger,
} from '../src/suppliers/samo/samo-transport.js';
import { SupplierError } from '../src/suppliers/supplier-error.js';
import { FakeSamoServer, SAMO_FIXTURES_DIR } from './support/fake-samo-server.js';

// Letters and digits only, like a real token.
const TOKEN = 'fakeSamoTokenExtrasCalc0123456789';
const CHARGES = path.join(SAMO_FIXTURES_DIR, 'charges');
const sample = (file: string): unknown =>
  JSON.parse(readFileSync(path.join(CHARGES, file), 'utf8')) as unknown;
/** What the transport wrote of each call: the log keeps the names of the parameters only. */
const logged: Record<string, unknown>[] = [];
const logger: SupplierLogger = {
  debug: (fields) => logged.push(fields),
  warn: (fields) => logged.push(fields),
};
const ID = '0x430A00000008000000039000000011000011D0000000006ADD2D40B526';

describe('SamoAdapter: the paid extras alone and the price of a draft of a claim (stage 10, part 41)', () => {
  let fake: FakeSamoServer;
  let adapter: SamoAdapter;

  beforeAll(async () => {
    fake = await FakeSamoServer.start(TOKEN);
    adapter = new SamoAdapter(
      new SamoTransport({
        supplierCode: 'kompas',
        credentials: { baseUrl: fake.baseUrl, token: new Secret(TOKEN) },
        logger,
        limits: () => SAMO_TRANSPORT_DEFAULTS,
      }),
    );
  });

  afterEach(() => {
    fake.reset();
    logged.length = 0;
  });

  afterAll(async () => {
    await fake.close();
  });

  it('asks SearchTour_ADDITIONAL_SERVICES alone, by CATCLAIM in the currency of the price', async () => {
    fake.reply('SearchTour_ADDITIONAL_SERVICES', {
      json: sample('kompas.ny-belek-innvista.SearchTour_ADDITIONAL_SERVICES.json'),
    });

    const extras = await adapter.getOfferExtras({ externalId: ID, currencyId: '3' });

    expect(
      fake.requests.map((one) => [one.action, one.params['CATCLAIM'], one.params['CURRENCY']]),
    ).toEqual([['SearchTour_ADDITIONAL_SERVICES', ID, '3']]);
    expect(extras?.map((one) => [one.name, one.price, one.currency, one.required])).toEqual([
      ['TR: NEW YEAR GALA DINNER', 200, 'EUR', true],
    ]);
  });

  it('tells «none» ([] for "") from «not answered» (null)', async () => {
    fake.reply('SearchTour_ADDITIONAL_SERVICES', { json: { SearchTour_ADDITIONAL_SERVICES: '' } });
    expect(await adapter.getOfferExtras({ externalId: ID, currencyId: '2' })).toEqual([]);
    fake.reply('SearchTour_ADDITIONAL_SERVICES', {
      status: 503,
      json: { error: 'Service Unavailable' },
    });
    expect(await adapter.getOfferExtras({ externalId: ID, currencyId: '2' })).toBeNull();
  });

  it('prices a draft by the three methods only, Booking_Init by POST, and reads no commission', async () => {
    fake.reply('Booking_Init', { json: sample('kompas.block-phuket.Booking_Init.json') });
    fake.reply('Booking_GetClaimInfo', {
      json: sample('kompas.block-phuket.Booking_GetClaimInfo.json'),
    });
    fake.reply('Booking_CalcClaim', { json: sample('kompas.block-phuket.Booking_CalcClaim.json') });

    const priced = await adapter.calcOffer({ externalId: ID, currencyId: '2' });

    expect(priced).toEqual({
      status: 'priced',
      price: 2401.87,
      currency: 'USD',
      currencyId: '2',
      gdsFlight: false,
    });
    expect(JSON.stringify(priced)).not.toMatch(/commission|180\.14/u);
    expect(fake.requests.map((one) => [one.action, one.method, one.params])).toEqual([
      ['Booking_Init', 'POST', expect.objectContaining({ cat_claim: ID, booking_type: 'packet' })],
      [
        'Booking_GetClaimInfo',
        'GET',
        expect.objectContaining({ claim_guid: '04105B89-45BF-4991-9C35-7E8FA8C6A849' }),
      ],
      [
        'Booking_CalcClaim',
        'GET',
        expect.objectContaining({
          claim_guid: '04105B89-45BF-4991-9C35-7E8FA8C6A849',
          currency: '2',
        }),
      ],
    ]);
    // The log of the transport: names of the parameters, no value of the answer.
    expect(JSON.stringify(logged)).not.toMatch(/180\.14|2401\.87|04105B89/u);
  });

  it('says a scheduled flight sold apart (is_gds_freight): its price has no flight', async () => {
    fake.reply('Booking_Init', { json: sample('kompas.block-phuket.Booking_Init.json') });
    fake.reply('Booking_GetClaimInfo', {
      json: sample('kompas.gds-belek.Booking_GetClaimInfo.json'),
    });
    fake.reply('Booking_CalcClaim', { json: sample('kompas.gds-belek.Booking_CalcClaim.json') });

    expect(await adapter.calcOffer({ externalId: ID, currencyId: '3' })).toEqual({
      status: 'priced',
      price: 1151.66,
      currency: 'EUR',
      currencyId: '3',
      gdsFlight: true,
    });
  });

  it('fails with the supplier’s error when a step fails', async () => {
    fake.reply('Booking_Init', { json: sample('kompas.block-phuket.Booking_Init.json') });
    fake.reply('Booking_GetClaimInfo', {
      json: sample('kompas.block-phuket.Booking_GetClaimInfo.json'),
    });
    fake.reply('Booking_CalcClaim', { status: 503, json: { error: 'Service Unavailable' } });

    await expect(adapter.calcOffer({ externalId: ID, currencyId: '2' })).rejects.toBeInstanceOf(
      SupplierError,
    );
  });

  it('refuses an id that cannot be a price, or a currency that is not an id, before any request', async () => {
    await expect(adapter.calcOffer({ externalId: ' ', currencyId: '2' })).rejects.toBeInstanceOf(
      SupplierError,
    );
    await expect(adapter.calcOffer({ externalId: ID, currencyId: 'USD' })).rejects.toBeInstanceOf(
      SupplierError,
    );
    expect(fake.requests).toHaveLength(0);
  });
});

describe('SamoAdapter: a supplier whose API has no booking (Crystal Bay, 2026-12-01)', () => {
  it('is `off`, and is not asked again', async () => {
    const fake = await FakeSamoServer.start(TOKEN);
    try {
      const adapter = new SamoAdapter(
        new SamoTransport({
          supplierCode: 'crystalbay',
          credentials: { baseUrl: fake.baseUrl, token: new Secret(TOKEN) },
          logger,
          limits: () => SAMO_TRANSPORT_DEFAULTS,
        }),
      );
      fake.reply('Booking_Init', { json: sample('crystalbay.Booking_Init.json') });

      expect(await adapter.calcOffer({ externalId: ID, currencyId: '2' })).toEqual({
        status: 'off',
      });
      expect(await adapter.calcOffer({ externalId: ID, currencyId: '2' })).toEqual({
        status: 'off',
      });
      expect(fake.requests.map((one) => one.action)).toEqual(['Booking_Init']);
    } finally {
      await fake.close();
    }
  });
});
```

Применение: `node $T/apply-step.mjs $P 1 1 .`, затем `node $T/apply-edits.mjs $P 1 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/src/suppliers/samo/samo-offer-contents.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4
pnpm exec vitest run apps/api/src/suppliers/samo/samo-errors-api.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4
pnpm exec vitest run apps/api/src/suppliers/samo/booking-actions.spec.ts 2>&1 | grep -E "Tests |FAIL|Error" | head -4
pnpm exec vitest run apps/api/test/samo-adapter-extras-calc.int-spec.ts 2>&1 | grep -E "Tests |FAIL|TypeError" | head -4
```

Expected: `[]` и `""` читаются как `null`, `Packet: 1` не отбрасывается; ответ `api` — не ошибка; `BOOKING_CALC_ACTIONS` нет; методов `getOfferExtras` и `calcOffer` нет.

- [ ] **Step 3: Код**

#### Правка `apps/api/src/suppliers/travel-supplier.ts`

Было:

```ts
  'offerContents',
  'booking',
] as const;
```

Стало:

```ts
  'offerContents',
  /**
   * The price of a draft of a claim (stage 10, part 41: SAMO's `Booking_Init`, `Booking_GetClaimInfo`,
   * `Booking_CalcClaim` — nothing else of its booking): optional, `calcOffer`.
   */
  'bookingCalc',
  'booking',
] as const;
```

#### Правка `apps/api/src/suppliers/travel-supplier.ts`

Было:

```ts
/** A paid extra of an offer (not in its price), as the supplier prices it for the party of the offer. */
```

Стало:

```ts
/**
 * A paid extra of an offer (not in its price), as the supplier prices it for the party of the offer
 * — of one room: a variant of several rooms has the extras of each room's offer (stage 10, part 41).
 */
```

#### Правка `apps/api/src/suppliers/travel-supplier.ts`

Было:

```ts
  extras: SupplierExtra[] | null;
  /**
   * The requests that failed (no answer in time, an error answer): their parts are null too, but
```

Стало:

```ts
  /** `[]` — the supplier said it has none (stage 10, part 41); null — not said, or not read. */
  extras: SupplierExtra[] | null;
  /**
   * The requests that failed (no answer in time, an error answer): their parts are null too, but
```

#### Правка `apps/api/src/suppliers/travel-supplier.ts`

Было:

```ts
/** The offer whose contents are asked for: the supplier's id of it, and the currency of its price. */
```

Стало:

```ts
/**
 * What the price of a draft of a claim says (stage 10, part 41): `priced` — the price for the whole
 * party in `currency` (`currencyId` — the supplier's id of it), and whether the flight is a scheduled
 * one sold apart (SAMO `is_gds_freight`: then the price has no flight in it — reference, section
 * 15); `off` — the supplier's API has no booking. No commission, no sum of the agency.
 */
export type SupplierBookingCalc =
  | { status: 'priced'; price: number; currency: string; currencyId: string; gdsFlight: boolean }
  | { status: 'off' };

/** The offer whose contents are asked for: the supplier's id of it, and the currency of its price. */
```

#### Правка `apps/api/src/suppliers/travel-supplier.ts`

Было:

```ts
  getOfferPackage?(
    query: Pick<SupplierContentsQuery, 'externalId'>,
    options?: SupplierCallOptions,
  ): Promise<SupplierPackageItem[] | null>;
}
```

Стало:

```ts
  getOfferPackage?(
    query: Pick<SupplierContentsQuery, 'externalId'>,
    options?: SupplierCallOptions,
  ): Promise<SupplierPackageItem[] | null>;

  /**
   * `offerContents` too (stage 10, part 41): the paid extras of an offer alone, one request — the
   * required ones of each variant of an AI's list, read before it is shown; `[]` — the supplier said
   * it has none; null — the request failed or its answer is of a form not read (logged as any
   * failure). A call the caller cancelled rejects with its reason.
   */
  getOfferExtras?(
    query: Pick<SupplierContentsQuery, 'externalId' | 'currencyId'>,
    options?: SupplierCallOptions,
  ): Promise<SupplierExtra[] | null>;

  /**
   * `bookingCalc`, present only on an adapter that declares it (stage 10, part 41): what the
   * supplier prices a draft of a claim of the offer at — its required extras added by the supplier
   * itself — in the currency `currencyId`; `off` — the supplier's API has no booking. Nothing is
   * booked and no tourist is sent. Fails with a SupplierError (a call the caller cancelled rejects
   * with its reason).
   */
  calcOffer?(
    query: { externalId: string; currencyId: string },
    options?: SupplierCallOptions,
  ): Promise<SupplierBookingCalc>;
}
```

#### Правка `apps/api/src/suppliers/samo/samo-offer-contents.ts`

Было:

```ts
  if (!isRecord(value)) return undefined;
  const name = textOf(value['name']) ?? textOf(value['nameAlt']);
  const price = samoDecimal.safeParse(value['price']);
```

Стало:

```ts
  if (!isRecord(value)) return undefined;
  // A line of the package, in the price of the tour already (reference, section 15: `packet` 1).
  if (flagOf(value['Packet'])) return undefined;
  const name = textOf(value['name']) ?? textOf(value['nameAlt']);
  const price = samoDecimal.safeParse(value['price']);
```

#### Правка `apps/api/src/suppliers/samo/samo-offer-contents.ts`

Было:

```ts
/**
 * `SearchTour_ADDITIONAL_SERVICES`: the paid extras of every group (`[{id, name, services}]`), in
 * the supplier's order, CONTENTS_ROWS_MAX at most; null — none said (`[]` and `""` alike: the live
 * answers give `""` both for a tour without extras and for an id of no tour).
 */
export function readExtras(
  value: unknown,
  reveals: (text: string) => boolean,
): SupplierExtra[] | null {
  const groups = rowsOf(value);
  if (groups === undefined) return null;
```

Стало:

```ts
/**
 * `SearchTour_ADDITIONAL_SERVICES`: the paid extras of every group (`[{id, name, services}]`), in
 * the supplier's order, CONTENTS_ROWS_MAX at most. Stage 10, part 41 (the task of 30.11, point 6:
 * «нет данных» and «доплат нет» were one): `[]` — the supplier said it has none (`[]` and `""`: so
 * the live answers give a tour without extras — and an id of no tour, which the code never sends);
 * null — an answer of another form, not read.
 */
export function readExtras(
  value: unknown,
  reveals: (text: string) => boolean,
): SupplierExtra[] | null {
  if (value === '') return [];
  const groups = rowsOf(value);
  if (groups === undefined) return null;
```

#### Правка `apps/api/src/suppliers/samo/samo-offer-contents.ts`

Было:

```ts
      if (extra !== undefined && extras.length < CONTENTS_ROWS_MAX) extras.push(extra);
    }
  }
  return said(extras);
}
```

Стало:

```ts
      if (extra !== undefined && extras.length < CONTENTS_ROWS_MAX) extras.push(extra);
    }
  }
  return extras;
}
```

#### Правка `apps/api/src/suppliers/samo/samo-errors.ts`

Было:

```ts
  if (isRecord(underAction)) {
    const report = reportOf(underAction);
    if (report) return report;
  }
  return reportOf(body);
}
```

Стало:

```ts
  if (isRecord(underAction)) {
    const report = reportOf(underAction);
    if (report) return report;
  }
  // No answer under the method, the supplier's words of why under `api` (stage 10, part 41 —
  // Crystal Bay, 2026-12-01: `{"api":{"error":0,"action":"Booking_Init","message":"Module does not
  // exist or is not enabled: Booking;"}}`): a failure in those words, not «the answer has no …».
  const api = body['api'];
  if (
    underAction === undefined &&
    isRecord(api) &&
    typeof api['message'] === 'string' &&
    api['message'].trim() !== ''
  ) {
    return { message: api['message'] };
  }
  return reportOf(body);
}
```

#### Правка `apps/api/src/suppliers/samo/samo-transport.ts`

Было:

```ts
   * slot still counts.
   */
  minTimeoutMs?: number;
}
```

Стало:

```ts
   * slot still counts.
   */
  minTimeoutMs?: number;
  /**
   * The HTTP method (stage 10, part 41: SAMO takes `Booking_Init` by POST, its parameters in the
   * address as any other's); none — GET.
   */
  method?: 'GET' | 'POST';
}

/** A request of a call: its address (with the token: never logged) and its method. */
interface SamoRequest {
  url: string;
  method: 'GET' | 'POST';
}
```

#### Правка `apps/api/src/suppliers/samo/samo-transport.ts`

Было:

```ts
      const got = await this.#send(url, action, signal, limits.maxResponseBytes, hedgeMs, () => {
        sentAt ??= performance.now();
      });
```

Стало:

```ts
      const req: SamoRequest = { url, method: options.method ?? 'GET' };
      const got = await this.#send(req, action, signal, limits.maxResponseBytes, hedgeMs, () => {
        sentAt ??= performance.now();
      });
```

#### Правка `apps/api/src/suppliers/samo/samo-transport.ts`

Было:

```ts
  #send(
    url: string,
    action: string,
```

Стало:

```ts
  #send(
    req: SamoRequest,
    action: string,
```

#### Правка `apps/api/src/suppliers/samo/samo-transport.ts`

Было:

```ts
          return this.#request(url, action, signal, maxResponseBytes);
```

Стало:

```ts
          return this.#request(req, action, signal, maxResponseBytes);
```

#### Правка `apps/api/src/suppliers/samo/samo-transport.ts`

Было:

```ts
            return this.#request(url, action, attemptSignal, maxResponseBytes, () => {
```

Стало:

```ts
            return this.#request(req, action, attemptSignal, maxResponseBytes, () => {
```

#### Правка `apps/api/src/suppliers/samo/samo-transport.ts`

Было:

```ts
  async #request(
    url: string,
    action: string,
    signal: AbortSignal,
    maxResponseBytes: number,
    onHeaders?: () => void,
  ): Promise<unknown> {
    const response = await fetch(url, {
      headers: { accept: 'application/json' },
```

Стало:

```ts
  async #request(
    req: SamoRequest,
    action: string,
    signal: AbortSignal,
    maxResponseBytes: number,
    onHeaders?: () => void,
  ): Promise<unknown> {
    const response = await fetch(req.url, {
      method: req.method,
      headers: { accept: 'application/json' },
```

#### Правка `apps/api/test/support/fake-samo-server.ts`

Было:

```ts
  /** The query string as sent, with the token's value cut out. */
  rawQuery: string;
```

Стало:

```ts
  /** The query string as sent, with the token's value cut out. */
  rawQuery: string;
  /** The HTTP method (stage 10, part 41: `Booking_Init` goes by POST). */
  method: string;
```

#### Правка `apps/api/test/support/fake-samo-server.ts`

Было:

```ts
    const record: FakeSamoRequest = {
      action,
      params,
```

Стало:

```ts
    const record: FakeSamoRequest = {
      action,
      method: req.method ?? 'GET',
      params,
```

#### Правка `apps/api/src/suppliers/samo/samo-adapter.ts`

Было:

```ts
  isSellable,
  type SupplierCallOptions,
```

Стало:

```ts
  isSellable,
  type SupplierBookingCalc,
  type SupplierCallOptions,
```

#### Правка `apps/api/src/suppliers/samo/samo-adapter.ts`

Было:

```ts
  type SupplierDeparture,
  type SupplierHotel,
```

Стало:

```ts
  type SupplierDeparture,
  type SupplierExtra,
  type SupplierHotel,
```

#### Правка `apps/api/src/suppliers/samo/samo-adapter.ts`

Было:

```ts
/** The answer of a directory read row by row: a list of anything; each row checked on its own. */
const RowsSchema = samoList(z.unknown());
```

Стало:

```ts
/** The answer of a directory read row by row: a list of anything; each row checked on its own. */
const RowsSchema = samoList(z.unknown());

/**
 * The only methods of SAMO's booking the adapter calls (stage 10, part 41 — the owner, 2026-12-01:
 * «можно ли у нас по api узнавать окончательную прям цену?»; the probe, reference, section 15), in
 * their order: a draft of a claim of the offer, what it is made of, its price. Nothing else of the
 * booking is called — no claim saved, no tourist, no service or flight set, nothing deleted: the
 * test of the sources (booking-actions.spec.ts) finds no other name of it in the code.
 */
export const BOOKING_CALC_ACTIONS = [
  'Booking_Init',
  'Booking_GetClaimInfo',
  'Booking_CalcClaim',
] as const;
type BookingCalcAction = (typeof BOOKING_CALC_ACTIONS)[number];

/** How long a supplier whose API has no booking is not asked again (Crystal Bay, 2026-12-01). */
export const BOOKING_OFF_TTL_MS = 24 * 60 * 60 * 1000;

/** The words of a supplier whose API has no booking. */
const BOOKING_OFF = /Module does not exist or is not enabled/iu;

/** `Booking_Init`: the draft (other fields — `is_cached` — are not read). */
const BookingInitSchema = z.object({ claim_guid: z.string().regex(/^[0-9A-Za-z-]{8,64}$/) });

/** `Booking_GetClaimInfo`: whether the flight is a scheduled one sold apart — nothing else is read. */
const ClaimInfoSchema = z.object({ is_gds_freight: z.boolean() });

/**
 * `Booking_CalcClaim`: the price and its currency only — `commission`, the promo and the penalty are
 * not read (the owner, 2026-12-01: no commission anywhere); zod leaves every other field out.
 */
const CalcClaimSchema = z.object({
  price: samoDecimal,
  currency_id: samoId,
  currency_alias: z.string().trim().min(1).max(10),
});
```

#### Правка `apps/api/src/suppliers/samo/samo-adapter.ts`

Было:

```ts
    'hotelSearch',
    'offerContents',
  ]);
```

Стало:

```ts
    'hotelSearch',
    'offerContents',
    'bookingCalc',
  ]);
```

#### Правка `apps/api/src/suppliers/samo/samo-adapter.ts`

Было:

```ts
  readonly #currencyLookups = new Map<string, Promise<string | undefined>>();
```

Стало:

```ts
  readonly #currencyLookups = new Map<string, Promise<string | undefined>>();
  /** Until when the price of a draft is not asked: the supplier's API has no booking (part 41). */
  #bookingOffUntil = 0;
```

#### Правка `apps/api/src/suppliers/samo/samo-adapter.ts`

Было:

```ts
    const items = await this.#optional('SearchTour_PACKET', { CATCLAIM: id }, options, (value) =>
      readPackage(value, reveals),
    );
    return items ?? null;
  }
```

Стало:

```ts
    const items = await this.#optional('SearchTour_PACKET', { CATCLAIM: id }, options, (value) =>
      readPackage(value, reveals),
    );
    return items ?? null;
  }

  /**
   * The paid extras of an offer alone (stage 10, part 41): `SearchTour_ADDITIONAL_SERVICES` by the
   * id of the price in the currency `currencyId` (of the price: `currencyKey` of its row) — the
   * required extras of each variant of an AI's list, read before it is shown; `[]` — none said;
   * null — failed or not read. An id that cannot be a price is refused before any request.
   */
  async getOfferExtras(
    query: { externalId: string; currencyId?: string },
    options: SupplierCallOptions = {},
  ): Promise<SupplierExtra[] | null> {
    options.signal?.throwIfAborted();
    const action = 'SearchTour_ADDITIONAL_SERVICES';
    const id = this.#priceId(query.externalId, action);
    const currency =
      query.currencyId === undefined ? {} : this.#params(action, { CURRENCY: query.currencyId });
    const reveals = (text: string): boolean => this.transport.revealsCredentials(text);
    const extras = await this.#optional(action, { CATCLAIM: id, ...currency }, options, (value) =>
      readExtras(value, reveals),
    );
    return extras ?? null;
  }

  /**
   * The price of a draft of a claim of the offer (stage 10, part 41; reference, section 15):
   * `Booking_Init` (by POST: `cat_claim` — the id of the price, `booking_type=packet` — the whole
   * tour), `Booking_GetClaimInfo` (`is_gds_freight`), `Booking_CalcClaim` (`currency` — the id of
   * the currency of the price), one after another, nothing else (BOOKING_CALC_ACTIONS): no tourist
   * is sent, nothing is booked; the draft lives at the supplier for minutes. The supplier's words
   * that its API has no booking — `off`, and it is not asked again BOOKING_OFF_TTL_MS. Any other
   * failure is the SupplierError of the step. An id or a currency that cannot be one is refused
   * before any request.
   */
  async calcOffer(
    query: { externalId: string; currencyId: string },
    options: SupplierCallOptions = {},
  ): Promise<SupplierBookingCalc> {
    options.signal?.throwIfAborted();
    const id = this.#priceId(query.externalId, 'Booking_Init');
    this.#params('Booking_CalcClaim', { currency: query.currencyId });
    if (this.#bookingOffUntil > performance.now()) return { status: 'off' };
    try {
      const draft = await this.#booking(
        'Booking_Init',
        BookingInitSchema,
        { cat_claim: id, booking_type: 'packet' },
        options,
      );
      const claim = { claim_guid: draft.claim_guid };
      const info = await this.#booking('Booking_GetClaimInfo', ClaimInfoSchema, claim, options);
      const calc = await this.#booking(
        'Booking_CalcClaim',
        CalcClaimSchema,
        { ...claim, currency: query.currencyId },
        options,
      );
      return {
        status: 'priced',
        price: calc.price,
        currency: calc.currency_alias.toUpperCase(),
        currencyId: calc.currency_id,
        gdsFlight: info.is_gds_freight,
      };
    } catch (error) {
      if (error instanceof SupplierError && BOOKING_OFF.test(error.detail ?? '')) {
        this.#bookingOffUntil = performance.now() + BOOKING_OFF_TTL_MS;
        return { status: 'off' };
      }
      throw error;
    }
  }

  /** A step of the price of a draft: one of BOOKING_CALC_ACTIONS only, `Booking_Init` by POST. */
  #booking<S extends z.ZodType>(
    action: BookingCalcAction,
    schema: S,
    params: SamoParams,
    options: SupplierCallOptions,
  ): Promise<z.output<S>> {
    return this.transport.call(action, schema, params, {
      ...options,
      method: action === 'Booking_Init' ? 'POST' : 'GET',
    });
  }

  /** The id of a price as a parameter (`CATCLAIM`, `cat_claim`): refused before a request. */
  #priceId(externalId: string, action: string): string {
    const id = externalId.trim();
    if (id === '' || id.length > SAMO_MAX_OFFER_ID_LENGTH) {
      throw new SupplierError({
        code: 'bad_request',
        action,
        detail: 'CATCLAIM must be the id of a price',
      });
    }
    return id;
  }
```

#### Правка `apps/api/src/search/offer-contents.ts`

Было:

```ts
    extras: extras.length === 0 ? null : extras.map(extraOf),
```

Стало:

```ts
    // `[]` — the supplier said it has none (stage 10, part 41); null — not said.
    extras: contents.extras === null ? null : extras.map(extraOf),
```

#### Правка `apps/admin/src/search/offer-details.tsx`

Было:

```tsx
        {data.extras === null ? (
          t('search.card.contents.noExtras')
        ) : (
```

Стало:

```tsx
        {data.extras === null ? (
          t('search.card.contents.noExtras')
        ) : data.extras.length === 0 ? (
          t('search.card.contents.extrasNone')
        ) : (
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
        extras: 'Платные доп. услуги',
```

Стало:

```ts
        extras: 'Платные доп. услуги',
        extrasNone: 'Туроператор: доп. услуг нет',
```

Применение: `node $T/apply-edits.mjs $P 1 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && pnpm --filter @amin/admin exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in src/suppliers/samo/samo-offer-contents src/suppliers/samo/samo-errors-api src/suppliers/samo/samo-errors src/suppliers/samo/booking-actions src/search/offer-contents test/samo-transport test/samo-transport-failures test/samo-adapter test/samo-live-samples; do echo "== $f"; pnpm exec vitest run apps/api/$f.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4; done
for f in samo-adapter-extras-calc samo-adapter-offer-contents samo-adapter-offer-package samo-adapter-offer-flights; do echo "== $f"; pnpm exec vitest run apps/api/test/$f.int-spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4; done
pnpm exec vitest run apps/admin/src/pages/offer-card.spec.tsx 2>&1 | grep -E "Tests |FAIL" | head -4
```

Expected: `types-ok`; все проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
(git diff --name-only HEAD -- '*.ts' '*.tsx'; git ls-files --others --exclude-standard -- '*.ts' '*.tsx') | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only HEAD -- '*.ts' '*.tsx' '*.md' ':!docs'; git ls-files --others --exclude-standard -- '*.ts' '*.tsx' ':!docs') | xargs pnpm exec prettier --check
git add -A apps .prettierignore
git commit -m "feat(suppliers): the paid extras of an offer alone, «none» told from «not answered», a line of the package not an extra; the price of a draft of a claim by Booking_Init, Booking_GetClaimInfo and Booking_CalcClaim only, no commission read

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---

### Task 2: Итог с обязательными доплатами по номерам — чистые функции `search/offer-charges.ts`

**Files:**
- Create: `apps/api/src/search/offer-charges.ts`, `apps/api/src/search/offer-charges.spec.ts`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/search/offer-charges.spec.ts`:

```ts
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { readExtras, readPackage } from '../suppliers/samo/samo-offer-contents.js';
import type { SupplierExtra } from '../suppliers/travel-supplier.js';
import { CHARGES_RAW_KEY, isDinner, offerCharges, storedCharges } from './offer-charges.js';

/** The answers of the probe of 2026-12-01 (`apps/api/test/fixtures/samo/charges`, see its README). */
const DIR = path.resolve(import.meta.dirname, '../../test/fixtures/samo/charges');
const NOT_SECRET = (): boolean => false;
const answer = (file: string, action: string): unknown =>
  (JSON.parse(readFileSync(path.join(DIR, file), 'utf8')) as Record<string, unknown>)[action];
const extras = (tour: string, currency = ''): SupplierExtra[] =>
  readExtras(
    answer(
      `${tour}.SearchTour_ADDITIONAL_SERVICES${currency}.json`,
      'SearchTour_ADDITIONAL_SERVICES',
    ),
    NOT_SECRET,
  )!;
const packageOf = (tour: string) =>
  readPackage(answer(`${tour}.SearchTour_PACKET.json`, 'SearchTour_PACKET'), NOT_SECRET);
const GALA = 'TR: NEW YEAR GALA DINNER';

describe('the total of an offer with its required extras (stage 10, part 41)', () => {
  it('adds the gala dinner of each room: Innvista, two rooms, 200 + 150 EUR (the task of 30.11)', () => {
    const charges = offerCharges({
      price: 3437.68,
      currency: 'EUR',
      rooms: [extras('kompas.ny-belek-innvista'), extras('kompas.ny-belek-innvista-child')],
      items: packageOf('kompas.ny-belek-innvista'),
      overNewYear: true,
    });

    expect(charges).toEqual({
      status: 'found',
      complete: true,
      tour: 3437.68,
      currency: 'EUR',
      total: 3787.68,
      required: [
        {
          name: GALA,
          date: '2026-12-31',
          amount: 350,
          currency: 'EUR',
          rooms: [200, 150],
          dinner: true,
        },
      ],
      otherCurrency: [],
      optional: [],
      dinner: 'required',
    });
  });

  it('adds the gala dinner of one room: 1 865,66 + 200 = 2 065,66 EUR', () => {
    const charges = offerCharges({
      price: 1865.66,
      currency: 'EUR',
      rooms: [extras('kompas.ny-belek-innvista')],
      items: null,
      overNewYear: true,
    });
    expect(charges.total).toBe(2065.66);
    expect(charges.required.map((one) => one.rooms)).toEqual([[200]]);
  });

  it('keeps a required extra of another currency apart: not added to the price', () => {
    const charges = offerCharges({
      price: 1865.66,
      currency: 'EUR',
      rooms: [extras('kompas.ny-belek-innvista', '.usd')],
      items: null,
      overNewYear: true,
    });
    expect(charges).toMatchObject({
      status: 'found',
      total: 1865.66,
      required: [],
      dinner: 'required',
    });
    expect(charges.otherCurrency).toEqual([
      { name: GALA, date: '2026-12-31', amount: 219, currency: 'USD', rooms: [219], dinner: true },
    ]);
  });

  it('adds a second required extra (Buffet dinner) and keeps the optional ones apart', () => {
    const charges = offerCharges({
      price: 3100,
      currency: 'USD',
      rooms: [extras('kompas.china-buffet')],
      items: null,
      overNewYear: false,
    });
    expect(charges.total).toBe(3235);
    expect(charges.required.map((one) => [one.name, one.amount, one.dinner])).toEqual([
      ['CN: Питание: Buffet dinner (once per stay)', 135, false],
    ]);
    expect(charges.optional.map((one) => [one.name, one.amount])).toEqual([
      ['CN: Ind: A/P Sanya - Hotel', 60],
    ]);
    // Not over the New Year: nothing is said of a dinner.
    expect(charges.dinner).toBeNull();
  });

  it('adds the dinner rounded as SAMO gives it: 2 223,30 + 179 (the draft prices 178,57)', () => {
    const charges = offerCharges({
      price: 2223.3,
      currency: 'USD',
      rooms: [extras('kompas.ny-phuket-aochalong')],
      items: null,
      overNewYear: true,
    });
    expect(charges.total).toBe(2402.3);
    expect(charges.optional.map((one) => one.amount)).toEqual([409, 52, 52]);
  });

  it('tells the dinner of Crystal Bay included by its line of the package, no extra', () => {
    const charges = offerCharges({
      price: 8529,
      currency: 'USD',
      rooms: [[]],
      items: packageOf('crystalbay.ny-phuquoc'),
      overNewYear: true,
    });
    expect(charges).toMatchObject({ status: 'none', total: 8529, dinner: 'included' });
  });

  it('says «none» for an empty list and an empty string, and a dinner not known over the New Year', () => {
    for (const tour of ['kompas.ny-belek-bellis', 'kompas.ny-belek-spice']) {
      expect(
        offerCharges({
          price: 2000,
          currency: 'EUR',
          rooms: [extras(tour)],
          items: packageOf('kompas.ny-belek-innvista'),
          overNewYear: true,
        }),
        tour,
      ).toMatchObject({ status: 'none', complete: true, total: 2000, dinner: 'unknown' });
    }
  });

  it('tells an optional gala dinner as optional, never added', () => {
    const charges = offerCharges({
      price: 2000,
      currency: 'USD',
      rooms: [extras('kompas.thai-optional-gala')],
      items: null,
      overNewYear: true,
    });
    expect(charges).toMatchObject({ status: 'none', total: 2000, dinner: 'optional' });
    expect(charges.optional.map((one) => [one.amount, one.dinner])).toEqual([[150, true]]);
  });

  it('tells a room that did not answer: unknown alone, the known rooms added', () => {
    expect(
      offerCharges({ price: 2000, currency: 'EUR', rooms: [null], items: null, overNewYear: true }),
    ).toMatchObject({ status: 'unknown', complete: false, total: 2000, dinner: 'unknown' });
    const half = offerCharges({
      price: 3437.68,
      currency: 'EUR',
      rooms: [extras('kompas.ny-belek-innvista'), null],
      items: null,
      overNewYear: true,
    });
    expect(half).toMatchObject({ status: 'found', complete: false, total: 3637.68 });
    expect(half.required[0]?.rooms).toEqual([200, null]);
  });

  it('knows the words of a New Year dinner', () => {
    for (const name of [
      GALA,
      'Gala Dinner: New Year Gala Dinner',
      'Праздничный ужин: New Year Gala Dinner',
      'New Year Dinner',
      'Новогодний ужин',
    ]) {
      expect([name, isDinner(name)]).toEqual([name, true]);
    }
    for (const name of ['Питание: Buffet dinner (once per stay)', 'Трансфер: Group', 'Экскурсии']) {
      expect([name, isDinner(name)]).toEqual([name, false]);
    }
  });

  it('is kept with the offer and read back; anything else is none', () => {
    const charges = offerCharges({
      price: 1865.66,
      currency: 'EUR',
      rooms: [extras('kompas.ny-belek-innvista')],
      items: null,
      overNewYear: true,
    });
    expect(storedCharges({ tour: 'x', [CHARGES_RAW_KEY]: charges })).toEqual(charges);
    expect(storedCharges({ [CHARGES_RAW_KEY]: { status: 'found' } })).toBeUndefined();
    expect(storedCharges(null)).toBeUndefined();
  });
});
```

Применение: `node $T/apply-step.mjs $P 2 1 .`

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/src/search/offer-charges.spec.ts 2>&1 | grep -E "Tests |FAIL|Error" | head -4
```

Expected: нет модуля `./offer-charges.js`.

- [ ] **Step 3: Код**

Создайте `apps/api/src/search/offer-charges.ts`:

```ts
import type { PackageItem } from '@amin/contracts';
import * as z from 'zod';
import { toCents } from '../money/money.js';

/*
 * The required extras of an offer and its total (stage 10, part 41 — the owner, 2026-12-01: «давать
 * окончательные цены со всеми обяз. расходами»; the dialogue of 30.11: the gala dinner of Innvista
 * told 200 EUR — of the first of two rooms, 350 EUR of both —, and the price of the list without
 * it). What each room's offer of a variant says of its paid extras (SearchTour_ADDITIONAL_SERVICES:
 * the price of an extra is of the party of the room asked), put together: the required ones in the
 * currency of the price, by name and day, the sum of all rooms and each room's; the required ones
 * of another currency apart (never added: there is no rate between them); the optional ones apart;
 * the total — the price of the tour and the required ones. Pure functions.
 */

/** Where an offer keeps its charges, in its `raw` (as `aminRooms`; no supplier writes this key). */
export const CHARGES_RAW_KEY = 'aminCharges';

/**
 * What the suppliers said of the required extras: `found` — some; `none` — every room answered and
 * none is required; `unknown` — a room did not answer, and none is known.
 */
export const EXTRAS_STATUSES = ['found', 'none', 'unknown'] as const;
export type ExtrasStatus = (typeof EXTRAS_STATUSES)[number];

/**
 * The New Year dinner of a trip over the night of the New Year: `required` — a required extra;
 * `included` — a line of the package (Crystal Bay: «Gala Dinner: New Year Gala Dinner»);
 * `optional` — an extra the customer may take; `unknown` — nothing said of it (the manager tells).
 */
export const DINNER_STATES = ['required', 'included', 'optional', 'unknown'] as const;
export type DinnerState = (typeof DINNER_STATES)[number];

const ChargeSchema = z.object({
  /** As the supplier names it. */
  name: z.string(),
  /** Its day, ISO; null — not said. */
  date: z.iso.date().nullable(),
  /** For the whole party of the offer, every room, in `currency`. */
  amount: z.number(),
  currency: z.string(),
  /** Of each room, in their order: 0 — the room has none of it; null — the room did not answer. */
  rooms: z.array(z.number().nullable()),
  /** A New Year dinner (isDinner). */
  dinner: z.boolean(),
});
/** A paid extra of an offer, of all its rooms. */
export type Charge = z.infer<typeof ChargeSchema>;

export const OfferChargesSchema = z.object({
  status: z.enum(EXTRAS_STATUSES),
  /** Every room answered. */
  complete: z.boolean(),
  /** The price of the tour, of every room. */
  tour: z.number(),
  currency: z.string(),
  /** The price of the tour and the required extras in its currency, to the cent. */
  total: z.number(),
  required: z.array(ChargeSchema),
  /** Required, in another currency: told apart, not added. */
  otherCurrency: z.array(ChargeSchema),
  optional: z.array(ChargeSchema),
  /** The New Year dinner; null — the trip is not over the New Year. */
  dinner: z.enum(DINNER_STATES).nullable(),
});
export type OfferCharges = z.infer<typeof OfferChargesSchema>;

/** The words of a New Year dinner, in the names of the suppliers (Kompas, Crystal Bay, 2026-12-01). */
const DINNER_WORDS = /gala|гала|new\s*year|новогод|праздничн\S*\s+ужин|christmas|рождеств/iu;

/** Whether a name of an extra or of a line of the package is of a New Year dinner. */
export const isDinner = (name: string): boolean => DINNER_WORDS.test(name);

/** A paid extra of a room as its offer's contents give it. */
export interface RoomExtra {
  name: string;
  price: number;
  currency: string;
  required: boolean;
  dateFrom?: string | null | undefined;
}

export interface ChargesInput {
  /** The price of the tour, of every room, and its currency. */
  price: number;
  currency: string;
  /** The extras of each room's offer, in the order of the rooms: null — not answered. */
  rooms: readonly (readonly RoomExtra[] | null)[];
  /** The lines of the package of the offer (of its first room); null — not known. */
  items: readonly Pick<PackageItem, 'kind' | 'name'>[] | null;
  /** The trip is over the night of the New Year (spansNewYear). */
  overNewYear: boolean;
}

type ChargeKind = 'required' | 'otherCurrency' | 'optional';

/** The required extras of an offer and its total, the optional ones, the New Year dinner. */
export function offerCharges(input: ChargesInput): OfferCharges {
  const currency = input.currency.trim().toUpperCase();
  const charges = new Map<string, { kind: ChargeKind; charge: Charge }>();
  input.rooms.forEach((extras, at) => {
    for (const extra of extras ?? []) {
      const own = extra.currency.trim().toUpperCase();
      const kind: ChargeKind = !extra.required
        ? 'optional'
        : own === currency
          ? 'required'
          : 'otherCurrency';
      const date = extra.dateFrom ?? null;
      const key = JSON.stringify([kind, own, extra.name.trim().toLowerCase(), date]);
      let got = charges.get(key);
      if (got === undefined) {
        got = {
          kind,
          charge: {
            name: extra.name,
            date,
            amount: 0,
            currency: own,
            rooms: input.rooms.map((room) => (room === null ? null : 0)),
            dinner: isDinner(extra.name),
          },
        };
        charges.set(key, got);
      }
      got.charge.rooms[at] = toCents((got.charge.rooms[at] ?? 0) + extra.price);
      got.charge.amount = toCents(got.charge.amount + extra.price);
    }
  });
  const of = (kind: ChargeKind): Charge[] =>
    [...charges.values()].filter((one) => one.kind === kind).map((one) => one.charge);
  const required = of('required');
  const otherCurrency = of('otherCurrency');
  const optional = of('optional');
  const complete = input.rooms.every((room) => room !== null);
  const extra = required.reduce((sum, charge) => toCents(sum + charge.amount), 0);
  return {
    status: required.length + otherCurrency.length > 0 ? 'found' : complete ? 'none' : 'unknown',
    complete,
    tour: input.price,
    currency,
    total: toCents(input.price + extra),
    required,
    otherCurrency,
    optional,
    dinner: input.overNewYear
      ? dinnerOf([...required, ...otherCurrency], optional, input.items)
      : null,
  };
}

/** The New Year dinner by the extras and the package: required, included, optional, else unknown. */
function dinnerOf(
  required: readonly Charge[],
  optional: readonly Charge[],
  items: ChargesInput['items'],
): DinnerState {
  if (required.some((charge) => charge.dinner)) return 'required';
  const inPackage = (items ?? []).some(
    (item) => item.kind !== 'flight' && item.kind !== 'hotel' && isDinner(item.name),
  );
  if (inPackage) return 'included';
  return optional.some((charge) => charge.dinner) ? 'optional' : 'unknown';
}

/** The charges an offer keeps (`raw.aminCharges`); undefined — none, or of another form. */
export function storedCharges(raw: unknown): OfferCharges | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const parsed = OfferChargesSchema.safeParse((raw as Record<string, unknown>)[CHARGES_RAW_KEY]);
  return parsed.success ? parsed.data : undefined;
}
```

Применение: `node $T/apply-step.mjs $P 2 3 .`

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
pnpm exec vitest run apps/api/src/search/offer-charges.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4
```

Expected: `types-ok`; проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
pnpm exec eslint apps/api/src/search/offer-charges.ts apps/api/src/search/offer-charges.spec.ts && echo eslint-ok
pnpm exec prettier --check apps/api/src/search/offer-charges.ts apps/api/src/search/offer-charges.spec.ts
git add -A apps docs
git commit -m "feat(search): the total of an offer with the required extras of each room, those of another currency and the optional ones apart, the New Year dinner required, included, optional or not known

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---

### Task 3: Доплаты каждого номера до показа списка (`OfferContents.chargesFor`, `listFacts`), итог — с предложением

**Files:**
- Create: `apps/api/src/search/offer-charges-read.spec.ts`
- Modify: `apps/api/src/search/offer-charges.ts` (`roomOfferIds`), `apps/api/src/search/offer-contents.ts` (`paidExtrasOf`, `chargesFor`, `listFacts` — `charges`, доплаты номеров, `LIST_EXTRAS_WAIT_MS`), `apps/api/src/search/search-store.ts` (`keepCharges`)
- Test: `apps/api/src/search/offer-charges-read.spec.ts`, `apps/api/test/search-store.int-spec.ts`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/search/offer-charges-read.spec.ts`:

```ts
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ROOMS_RAW_KEY } from '../ai/room-search.js';
import type { SuppliersService } from '../suppliers/suppliers.service.js';
import { readExtras, readPackage } from '../suppliers/samo/samo-offer-contents.js';
import type {
  SupplierContentsQuery,
  SupplierExtra,
  SupplierPackageItem,
  TravelSupplier,
} from '../suppliers/travel-supplier.js';
import type { OfferCharges } from './offer-charges.js';
import {
  type ChargesOffer,
  LIST_EXTRAS_WAIT_MS,
  OFFER_CONTENTS_RETRY_MS,
  OfferContents,
} from './offer-contents.js';
import type { StoredOffer } from './search-store.js';

const SUPPLIER = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01';
const DIR = path.resolve(import.meta.dirname, '../../test/fixtures/samo/charges');
const NOT_SECRET = (): boolean => false;
const answer = (file: string, action: string): unknown =>
  (JSON.parse(readFileSync(path.join(DIR, file), 'utf8')) as Record<string, unknown>)[action];
const extras = (tour: string): SupplierExtra[] =>
  readExtras(
    answer(`${tour}.SearchTour_ADDITIONAL_SERVICES.json`, 'SearchTour_ADDITIONAL_SERVICES'),
    NOT_SECRET,
  )!;

/** An offer of Innvista over the New Year in euros: the id of the price is `0x<n>`. */
const offerOf = (n: number, fields: Partial<ChargesOffer> = {}): ChargesOffer => ({
  id: `019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f${String(n).padStart(2, '0')}`,
  supplierId: SUPPLIER,
  externalOfferId: `0x${n}`,
  currency: 'EUR',
  fxRate: null,
  request: { currencyId: '2', departureId: '912', tourKey: '4560' },
  raw: { currencyId: '3', checkOut: '2027-01-03' },
  checkIn: '2026-12-28',
  nights: 6,
  price: 1865.66,
  ...fields,
});
const ROOM_ONE = offerOf(1);
const ROOM_TWO = offerOf(2, { price: 1572.02 });
/** The variant of the two rooms: the first room's offer stored as a list of its own. */
const ROOMS = offerOf(9, {
  externalOfferId: '0x1',
  price: 3437.68,
  raw: {
    currencyId: '3',
    [ROOMS_RAW_KEY]: [
      {
        offerId: ROOM_ONE.id,
        adults: 2,
        childrenAges: [],
        room: 'STANDARD ROOM',
        meal: 'AI',
        price: 1865.66,
        currency: 'EUR',
        priceKgs: null,
      },
      {
        offerId: ROOM_TWO.id,
        adults: 1,
        childrenAges: [9],
        room: 'STANDARD ROOM',
        meal: 'AI',
        price: 1572.02,
        currency: 'EUR',
        priceKgs: null,
      },
    ],
  },
});

/** The service over one supplier; what its adapter and the store were asked and kept. */
function serviceWith(
  answers: {
    extras?: (query: SupplierContentsQuery) => Promise<SupplierExtra[] | null>;
    packages?: () => Promise<SupplierPackageItem[] | null>;
  } = {},
) {
  const asked: [string, string | undefined][] = [];
  const kept: Map<string, OfferCharges>[] = [];
  const adapter = {
    capabilities: new Set(['offerContents']),
    getOfferExtras: (query: SupplierContentsQuery) => {
      asked.push([query.externalId, query.currencyId]);
      return (
        answers.extras?.(query) ??
        Promise.resolve(
          extras(
            query.externalId === '0x2'
              ? 'kompas.ny-belek-innvista-child'
              : 'kompas.ny-belek-innvista',
          ),
        )
      );
    },
    getOfferPackage: () => answers.packages?.() ?? Promise.resolve(null),
    getOfferFlights: () => Promise.resolve(null),
  } as unknown as TravelSupplier;
  const suppliers = {
    findById: (id: string) => Promise.resolve(id === SUPPLIER ? { id, enabled: true } : undefined),
    adapterFor: () => adapter,
  } as unknown as Pick<SuppliersService, 'findById' | 'adapterFor'>;
  const store = {
    findOffer: (id: string) =>
      Promise.resolve([ROOM_ONE, ROOM_TWO].find((one) => one.id === id) as StoredOffer | undefined),
    keepCharges: (charges: ReadonlyMap<string, OfferCharges>) => {
      kept.push(new Map(charges));
      return Promise.resolve();
    },
  };
  const service = new OfferContents(suppliers, { warn: () => undefined }, store);
  return { service, asked, kept };
}

describe('the required extras of each variant before the list (stage 10, part 41)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('asks the extras of every room of a variant of several rooms in the currency of the price: 200 + 150 EUR', async () => {
    const { service, asked, kept } = serviceWith();

    const charges = await service.chargesFor([ROOMS], 1_000);

    expect(asked).toEqual([
      ['0x1', '3'],
      ['0x2', '3'],
    ]);
    expect(charges.get(ROOMS.id)).toMatchObject({
      status: 'found',
      complete: true,
      total: 3787.68,
      dinner: 'required',
    });
    expect(charges.get(ROOMS.id)?.required[0]).toMatchObject({ amount: 350, rooms: [200, 150] });
    // Kept with the offer, for the turns after.
    expect(kept.map((one) => [...one.keys()])).toEqual([[ROOMS.id]]);
  });

  it('asks a room once: the answer is kept by the supplier, the price and the currency', async () => {
    const { service, asked } = serviceWith();

    await service.chargesFor([ROOM_ONE], 1_000);
    // The same price in a list stored of its own: another id, the same answer.
    await service.chargesFor([offerOf(7, { externalOfferId: '0x1' })], 1_000);

    expect(asked).toEqual([['0x1', '3']]);
  });

  it('tells a room not answered in time: unknown; the answer kept for the next', async () => {
    vi.useFakeTimers();
    let answer: (value: SupplierExtra[]) => void = () => undefined;
    const { service, asked } = serviceWith({
      extras: () => new Promise((resolve) => (answer = resolve)),
    });

    const late = service.chargesFor([ROOM_ONE], LIST_EXTRAS_WAIT_MS);
    await vi.advanceTimersByTimeAsync(LIST_EXTRAS_WAIT_MS);
    expect((await late).get(ROOM_ONE.id)).toMatchObject({ status: 'unknown', complete: false });

    answer(extras('kompas.ny-belek-innvista'));
    await vi.advanceTimersByTimeAsync(0);
    expect((await service.chargesFor([ROOM_ONE], 1_000)).get(ROOM_ONE.id)?.total).toBe(2065.66);
    expect(asked).toHaveLength(1);
  });

  it('does not ask again for a minute after a failure', async () => {
    const { service, asked } = serviceWith({ extras: () => Promise.resolve(null) });

    expect((await service.chargesFor([ROOM_ONE], 1_000)).get(ROOM_ONE.id)?.status).toBe('unknown');
    await service.chargesFor([ROOM_ONE], 1_000);
    expect(asked).toHaveLength(1);
    expect(OFFER_CONTENTS_RETRY_MS).toBe(60_000);
  });

  it('gives the list the charges of each variant priced, the dinner by its package (Crystal Bay)', async () => {
    const items = readPackage(
      answer('crystalbay.ny-phuquoc.SearchTour_PACKET.json', 'SearchTour_PACKET'),
      NOT_SECRET,
    );
    const { service } = serviceWith({
      extras: () => Promise.resolve([]),
      packages: () => Promise.resolve(items),
    });

    const facts = await service.listFacts(
      [offerOf(3, { currency: 'USD', price: 8529, checkIn: '2026-12-31', nights: 7 })],
      1_000,
      { ask: true },
    );

    expect([...(facts.charges ?? new Map()).values()]).toEqual([
      expect.objectContaining({ status: 'none', total: 8529, dinner: 'included' }),
    ]);
  });

  it('reads the rooms of a variant as room-search keeps them', () => {
    expect(ROOMS_RAW_KEY).toBe('aminRooms');
  });
});
```

#### Правка `apps/api/test/search-store.int-spec.ts`

Было:

```ts
    expect(await store.findSearch('0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b')).toBeUndefined();
  });
```

Стало:

```ts
    expect(await store.findSearch('0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b')).toBeUndefined();
  });

  it('keeps the charges of an offer in its raw, the rest as it was; an offer gone — nothing (stage 10, part 41)', async () => {
    const search = await save();
    const [first] = await store.page(search.id, 1, 1);
    const charges: OfferCharges = {
      status: 'none',
      complete: true,
      tour: 1001,
      currency: 'USD',
      total: 1001,
      required: [],
      otherCurrency: [],
      optional: [],
      dinner: null,
    };

    await store.keepCharges(
      new Map([
        [first!.id, charges],
        ['0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b', charges],
      ]),
    );

    expect((await store.findOffer(first!.id))?.raw).toEqual({
      tour: 'Antalya for online',
      aminCharges: charges,
    });
  });
```

#### Правка `apps/api/test/search-store.int-spec.ts`

Было:

```ts
import { offers, searches, suppliers } from '../src/db/schema.js';
```

Стало:

```ts
import { offers, searches, suppliers } from '../src/db/schema.js';
import type { OfferCharges } from '../src/search/offer-charges.js';
```

Применение: `node $T/apply-step.mjs $P 3 1 .`, затем `node $T/apply-edits.mjs $P 3 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/src/search/offer-charges-read.spec.ts 2>&1 | grep -E "Tests |FAIL|Error" | head -4
pnpm exec vitest run apps/api/test/search-store.int-spec.ts -t "stage 10, part 41" 2>&1 | grep -E "Tests |FAIL|TypeError" | head -4
```

Expected: нет `LIST_EXTRAS_WAIT_MS`/`chargesFor`; нет `keepCharges`.

- [ ] **Step 3: Код**

#### Правка `apps/api/src/search/offer-charges.ts`

Было:

```ts
/** The charges an offer keeps (`raw.aminCharges`); undefined — none, or of another form. */
```

Стало:

```ts
/**
 * The offers of the rooms of a variant of several rooms, in their order (`raw.aminRooms`: the key
 * ROOMS_RAW_KEY of ai/room-search.ts, which the search does not import); undefined — of one room.
 */
export function roomOfferIds(raw: unknown): string[] | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const rooms = (raw as Record<string, unknown>)['aminRooms'];
  if (!Array.isArray(rooms) || rooms.length < 2) return undefined;
  const ids: unknown[] = rooms.map((room: unknown) =>
    typeof room === 'object' && room !== null ? (room as Record<string, unknown>)['offerId'] : null,
  );
  return ids.every((id): id is string => typeof id === 'string') ? ids : undefined;
}

/** The charges an offer keeps (`raw.aminCharges`); undefined — none, or of another form. */
```

#### Правка `apps/api/src/search/offer-contents.ts`

Было:

```ts
import { Inject, Injectable } from '@nestjs/common';
```

Стало:

```ts
import { Inject, Injectable, Optional } from '@nestjs/common';
```

#### Правка `apps/api/src/search/offer-contents.ts`

Было:

```ts
import { addDays } from './search-plan.js';
import type { StoredOffer } from './search-store.js';
```

Стало:

```ts
import { offerCharges, type OfferCharges, roomOfferIds } from './offer-charges.js';
import { addDays, spansNewYear } from './search-plan.js';
import { SearchStore, type StoredOffer } from './search-store.js';
```

#### Правка `apps/api/src/search/offer-contents.ts`

Было:

```ts
export const LIST_PACKAGES_MAX = 8;
```

Стало:

```ts
export const LIST_PACKAGES_MAX = 8;
/**
 * How long a list waits for the paid extras of its variants (stage 10, part 41): of every room, a
 * request each, at once within the limit of the supplier — 8 variants of two rooms are 16 requests
 * of about half a second (Kompas, 2026-12-01); the list goes without what is late, the request goes
 * on and keeps its answer.
 */
export const LIST_EXTRAS_WAIT_MS = 6_000;
/** The variants of a list whose extras are asked at most (a list of the variants of a hotel is longer). */
export const LIST_CHARGES_MAX = 12;
```

#### Правка `apps/api/src/search/offer-contents.ts`

Было:

```ts
export type FlightsOffer = ContentsOffer & Pick<StoredOffer, 'checkIn' | 'nights'>;
```

Стало:

```ts
export type FlightsOffer = ContentsOffer & Pick<StoredOffer, 'checkIn' | 'nights'>;

/** What of an offer its charges need (stage 10, part 41): its price too. */
export type ChargesOffer = FlightsOffer & Pick<StoredOffer, 'price'>;
```

#### Правка `apps/api/src/search/offer-contents.ts`

Было:

```ts
export interface ListFacts {
  groups: ListFlights[];
  items: ReadonlyMap<string, PackageItem[]>;
}
```

Стало:

```ts
export interface ListFacts {
  groups: ListFlights[];
  items: ReadonlyMap<string, PackageItem[]>;
  /**
   * The required extras and the total of each offer priced (stage 10, part 41), by its id; none —
   * no offer was priced (the lists of before).
   */
  charges?: ReadonlyMap<string, OfferCharges>;
}
```

#### Правка `apps/api/src/search/offer-contents.ts`

Было:

```ts
export function toOfferContents(
  contents: SupplierOfferContents,
  offer: Pick<StoredOffer, 'currency' | 'fxRate'>,
): OfferContentsResponse {
  const currency = offer.currency.trim().toUpperCase();
  const same = (extra: SupplierExtra): boolean => extra.currency.trim().toUpperCase() === currency;
  // The currency of the tour or dollars (owner, 2026-11-17: «в долларах тоже можно»); any other is left out.
  const extras = (contents.extras ?? []).filter(
    (extra) => same(extra) || extra.currency.trim().toUpperCase() === 'USD',
  );
  const extraOf = (extra: SupplierExtra): PaidExtra => ({
```

Стало:

```ts
export function toOfferContents(
  contents: SupplierOfferContents,
  offer: Pick<StoredOffer, 'currency' | 'fxRate'>,
): OfferContentsResponse {
  return {
    status: 'found',
    items: contents.items?.map(itemOf) ?? null,
    ...flightsOf(contents),
    // `[]` — the supplier said it has none (stage 10, part 41); null — not said.
    extras: contents.extras === null ? null : paidExtrasOf(contents.extras, offer),
  };
}

/**
 * The extras the supplier said, as the card and the AI read them (toOfferContents; stage 10, part
 * 41 — those of a list too): in the currency of the price or in dollars, any other left out.
 */
export function paidExtrasOf(
  said: readonly SupplierExtra[],
  offer: Pick<StoredOffer, 'currency' | 'fxRate'>,
): PaidExtra[] {
  const currency = offer.currency.trim().toUpperCase();
  const same = (extra: SupplierExtra): boolean => extra.currency.trim().toUpperCase() === currency;
  // The currency of the tour or dollars (owner, 2026-11-17: «в долларах тоже можно»); any other is left out.
  const extras = said.filter(
    (extra) => same(extra) || extra.currency.trim().toUpperCase() === 'USD',
  );
  const extraOf = (extra: SupplierExtra): PaidExtra => ({
```

#### Правка `apps/api/src/search/offer-contents.ts`

Было:

```ts
    url: extra.url ?? null,
  });
  return {
    status: 'found',
    items: contents.items?.map(itemOf) ?? null,
    ...flightsOf(contents),
    // `[]` — the supplier said it has none (stage 10, part 41); null — not said.
    extras: contents.extras === null ? null : extras.map(extraOf),
  };
}
```

Стало:

```ts
    url: extra.url ?? null,
  });
  return extras.map(extraOf);
}

/** The key of the answer of the extras of a price: its supplier, its id, the currency asked. */
const extrasKeyOf = (offer: ContentsOffer): string =>
  JSON.stringify([offer.supplierId, offer.externalOfferId, contentsCurrencyOf(offer) ?? '']);
```

#### Правка `apps/api/src/search/offer-contents.ts`

Было:

```ts
  /** Requests of packages under way, by the id of the offer. */
  readonly #packagesLoading = new Map<string, Promise<PackageItem[] | null>>();

  constructor(
    @Inject(SuppliersService)
    private readonly suppliers: Pick<SuppliersService, 'findById' | 'adapterFor'>,
    @InjectPinoLogger(OfferContents.name) private readonly logger: OfferContentsLogger,
  ) {}
```

Стало:

```ts
  /** Requests of packages under way, by the id of the offer. */
  readonly #packagesLoading = new Map<string, Promise<PackageItem[] | null>>();
  /** The paid extras of the prices of the lists, by extrasKeyOf (stage 10, part 41). */
  readonly #extras = new Map<string, { until: number; value: PaidExtra[] }>();
  /** Until when a failed request of extras is not repeated, by extrasKeyOf. */
  readonly #extrasFailed = new Map<string, number>();
  /** Requests of extras under way, by extrasKeyOf. */
  readonly #extrasLoading = new Map<string, Promise<PaidExtra[] | null>>();

  constructor(
    @Inject(SuppliersService)
    private readonly suppliers: Pick<SuppliersService, 'findById' | 'adapterFor'>,
    @InjectPinoLogger(OfferContents.name) private readonly logger: OfferContentsLogger,
    // The offers of the rooms of a variant and where its charges are kept (stage 10, part 41);
    // none — the tests of before: a variant of one room, nothing kept.
    @Optional()
    @Inject(SearchStore)
    private readonly store?: Pick<SearchStore, 'findOffer' | 'keepCharges'>,
  ) {}
```

#### Правка `apps/api/src/search/offer-contents.ts`

Было:

```ts
  async listFacts(
    offers: readonly FlightsOffer[],
    waitMs: number,
    options: { ask: boolean },
  ): Promise<ListFacts> {
```

Стало:

```ts
  async listFacts(
    offers: readonly (FlightsOffer & Partial<Pick<StoredOffer, 'price'>>)[],
    waitMs: number,
    options: { ask: boolean },
  ): Promise<ListFacts> {
```

#### Правка `apps/api/src/search/offer-contents.ts`

Было:

```ts
    const [flights, packages] = await Promise.all([
      Promise.all(
        groups.map(([key, group]) => this.#groupFlights(key, group, waitMs, options.ask)),
      ),
      Promise.all(
        offers
          .slice(0, LIST_PACKAGES_MAX)
          .map(
            async (offer) => [offer.id, await this.#packageOf(offer, waitMs, options.ask)] as const,
          ),
      ),
    ]);
    const items = new Map<string, PackageItem[]>();
    for (const [id, package_] of packages) if (package_ !== undefined) items.set(id, package_);
    return { groups: flights.filter((one) => one !== undefined), items };
  }
```

Стало:

```ts
    // The paid extras of each offer priced, of every room (stage 10, part 41), whatever `ask`: they
    // are its price; waited a little longer than the rest.
    const priced = offers
      .filter((offer): offer is ChargesOffer => offer.price !== undefined)
      .slice(0, LIST_CHARGES_MAX);
    const [flights, packages, rooms] = await Promise.all([
      Promise.all(
        groups.map(([key, group]) => this.#groupFlights(key, group, waitMs, options.ask)),
      ),
      Promise.all(
        offers
          .slice(0, LIST_PACKAGES_MAX)
          .map(
            async (offer) => [offer.id, await this.#packageOf(offer, waitMs, options.ask)] as const,
          ),
      ),
      Promise.all(
        priced.map((offer) => this.#roomsExtras(offer, Math.max(waitMs, LIST_EXTRAS_WAIT_MS))),
      ),
    ]);
    const items = new Map<string, PackageItem[]>();
    for (const [id, package_] of packages) if (package_ !== undefined) items.set(id, package_);
    const charges = new Map(
      priced.map((offer, at) => [offer.id, this.#charges(offer, rooms[at]!, items.get(offer.id))]),
    );
    await this.#keepCharges(charges);
    return {
      groups: flights.filter((one) => one !== undefined),
      items,
      ...(charges.size === 0 ? {} : { charges }),
    };
  }

  /**
   * The required extras and the total of each of `offers` (stage 10, part 41 — the owner,
   * 2026-12-01: «давать окончательные цены со всеми обяз. расходами»), by its id: of every room of a
   * variant of several rooms (`raw.aminRooms`, each room's offer read from the store), else of the
   * offer; each room's extras — of its contents read, kept, else asked (all at once, within the
   * limit of the supplier), waited `waitMs` at most; a room not answered — not known (the request
   * goes on and keeps its answer). Kept with the offers (`raw.aminCharges`) for the turns after.
   */
  async chargesFor(
    offers: readonly ChargesOffer[],
    waitMs: number,
  ): Promise<Map<string, OfferCharges>> {
    const rooms = await Promise.all(offers.map((offer) => this.#roomsExtras(offer, waitMs)));
    const charges = new Map(
      offers.map((offer, at) => [offer.id, this.#charges(offer, rooms[at]!, undefined)]),
    );
    await this.#keepCharges(charges);
    return charges;
  }

  /** The charges of an offer by the extras of its rooms and its package (read, else known). */
  #charges(
    offer: ChargesOffer,
    rooms: readonly (PaidExtra[] | null)[],
    items: readonly PackageItem[] | undefined,
  ): OfferCharges {
    const now = Date.now();
    const read = this.#kept.get(offer.id);
    const kept = this.#packages.get(offer.id);
    const fromRead = read !== undefined && read.until > now ? read.value.items : null;
    const fromKept = kept !== undefined && kept.until > now ? kept.value : null;
    return offerCharges({
      price: offer.price,
      currency: offer.currency,
      rooms,
      items: items ?? fromRead ?? fromKept,
      overNewYear: spansNewYear(offer.checkIn, offer.nights),
    });
  }

  /** The extras of each room of an offer, in their order (an offer of one room — its own). */
  async #roomsExtras(offer: ChargesOffer, waitMs: number): Promise<(PaidExtra[] | null)[]> {
    const ids = roomOfferIds(offer.raw);
    if (ids === undefined) return [await this.#extrasOf(offer, waitMs)];
    return Promise.all(
      ids.map(async (id) => {
        const room = await this.store?.findOffer(id).catch(() => undefined);
        return room === undefined ? null : this.#extrasOf(room, waitMs);
      }),
    );
  }

  /**
   * The paid extras of one price: of its contents read, kept, else — no failure this minute — one
   * request, shared, waited `waitMs` at most; null — not known.
   */
  async #extrasOf(offer: ContentsOffer, waitMs: number): Promise<PaidExtra[] | null> {
    const now = Date.now();
    const read = this.#kept.get(offer.id);
    if (read !== undefined && read.until > now && read.value.extras !== null) {
      return read.value.extras;
    }
    const key = extrasKeyOf(offer);
    const kept = this.#extras.get(key);
    if (kept !== undefined && kept.until > now) return kept.value;
    const failedUntil = this.#extrasFailed.get(key);
    if (failedUntil !== undefined && failedUntil > now) return null;
    let loading = this.#extrasLoading.get(key);
    if (loading === undefined) {
      loading = this.#askExtras(key, offer).finally(() => {
        this.#extrasLoading.delete(key);
      });
      this.#extrasLoading.set(key, loading);
    }
    return within(loading, waitMs, null);
  }

  /** Asks the supplier the extras alone and keeps them by `key`; never throws (a failure is null). */
  async #askExtras(key: string, offer: ContentsOffer): Promise<PaidExtra[] | null> {
    try {
      const supplier = await this.suppliers.findById(offer.supplierId);
      const adapter = supplier?.enabled === true ? this.suppliers.adapterFor(supplier) : undefined;
      if (adapter?.getOfferExtras === undefined || !adapter.capabilities.has('offerContents')) {
        return null;
      }
      const currencyId = contentsCurrencyOf(offer);
      const said = await adapter.getOfferExtras({
        externalId: offer.externalOfferId,
        ...(currencyId === undefined ? {} : { currencyId }),
      });
      if (said === null) {
        this.logger.warn({ offerId: offer.id, code: 'failed' }, 'offer extras not read');
        failedFor(this.#extrasFailed, key);
        return null;
      }
      const extras = paidExtrasOf(said, offer);
      keep(this.#extras, key, extras, OFFER_CONTENTS_TTL_MS);
      return extras;
    } catch (error) {
      this.logger.warn(
        { offerId: offer.id, code: error instanceof SupplierError ? error.code : 'internal' },
        'offer extras not read',
      );
      failedFor(this.#extrasFailed, key);
      return null;
    }
  }

  /** Keeps the charges with their offers; a failure only logged — the list goes on. */
  async #keepCharges(charges: ReadonlyMap<string, OfferCharges>): Promise<void> {
    if (charges.size === 0 || this.store === undefined) return;
    try {
      await this.store.keepCharges(charges);
    } catch {
      this.logger.warn({ offers: charges.size, code: 'internal' }, 'offer charges not kept');
    }
  }
```

#### Правка `apps/api/src/search/search-store.ts`

Было:

```ts
  async findOffer(id: string): Promise<StoredOffer | undefined> {
```

Стало:

```ts
  /**
   * The required extras and the total of offers (stage 10, part 41: OfferContents.chargesFor), kept
   * in each one's `raw` under CHARGES_RAW_KEY, the rest of it as it is: the turns after read the
   * total of a variant from its offer. An offer gone with its search — nothing.
   */
  async keepCharges(charges: ReadonlyMap<string, OfferCharges>): Promise<void> {
    for (const [id, one] of charges) {
      await this.db
        .update(offers)
        .set({ raw: sql`${offers.raw} || ${JSON.stringify({ [CHARGES_RAW_KEY]: one })}::jsonb` })
        .where(eq(offers.id, id));
    }
  }

  async findOffer(id: string): Promise<StoredOffer | undefined> {
```

#### Правка `apps/api/src/search/search-store.ts`

Было:

```ts
import type { TourGroup } from './flight-filter.js';
```

Стало:

```ts
import type { TourGroup } from './flight-filter.js';
import { CHARGES_RAW_KEY, type OfferCharges } from './offer-charges.js';
```

Применение: `node $T/apply-edits.mjs $P 3 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in offer-charges-read offer-charges offer-contents offer-list-facts; do echo "== $f"; pnpm exec vitest run apps/api/src/search/$f.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4; done
for f in search-store offer-contents-api; do echo "== $f"; pnpm exec vitest run apps/api/test/$f.int-spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4; done
```

Expected: `types-ok`; все проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec prettier --check
git add -A apps docs
git commit -m "feat(search): the required extras of every room of each variant read before the list, kept by the price a minute or ten, the total kept with the offer

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---

### Task 4: Список клиенту — итог с обязательными доплатами и строка «в том числе …»; ужин и внутренний перелёт в «В стоимость входит»

**Files:**
- Create: `apps/api/src/ai/list-charges.ts`, `apps/api/src/ai/offer-list-charges.spec.ts`
- Modify: `apps/api/src/ai/offer-list.ts` (`charges`, `listPrice`, строки под ценой во всех видах и в Instagram, слова), `apps/api/src/ai/list-words.ts` (`ChargeWords`, `chargesIncluded`, `chargesApart`, кыргызские слова), `apps/api/src/ai/list-includes.ts` (`includesWords`: новогодний ужин, внутренний перелёт)
- Test: `apps/api/src/ai/offer-list-charges.spec.ts`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/ai/offer-list-charges.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import type { OfferCharges } from '../search/offer-charges.js';
import { includesWords } from './list-includes.js';
import { type ListedOffer, offerList, offerListText } from './offer-list.js';
import { ROOMS_RAW_KEY } from './room-search.js';

/*
 * The price of the list with the required extras (stage 10, part 41 — the owner, 2026-12-01: the
 * main price the total, under it what it is made of): Innvista Hotels Belek, 28.12, 6 nights, two
 * rooms — 3 437,68 EUR of the tour and the gala dinner of 350 EUR.
 */
const offer = (extra: Partial<ListedOffer> = {}): ListedOffer => ({
  id: 'innvista',
  index: 1,
  hotelName: 'INNVISTA HOTELS BELEK',
  stars: 5,
  resortName: 'Белек',
  room: 'STANDARD ROOM',
  meal: 'AI',
  checkIn: '2026-12-28',
  nights: 6,
  adults: 2,
  childrenAges: [],
  price: 1_865.66,
  currency: 'EUR',
  raw: {
    tour: 'TR: Анталия из Бишкека (GDS: Pegasus Airlines прямой рейс)',
    checkOut: '2027-01-03',
  },
  ...extra,
});
const gala = (rooms: number[], currency = 'EUR') => ({
  name: 'TR: NEW YEAR GALA DINNER',
  date: '2026-12-31',
  amount: rooms.reduce((sum, one) => sum + one, 0),
  currency,
  rooms,
  dinner: true,
});
const charges = (tour: number, extra: Partial<OfferCharges> = {}): OfferCharges => ({
  status: 'found',
  complete: true,
  tour,
  currency: 'EUR',
  total: tour + 200,
  required: [gala([200])],
  otherCurrency: [],
  optional: [],
  dinner: 'required',
  ...extra,
});
const base = {
  kind: 'hotels' as const,
  links: new Map<string, string | null>(),
  place: 'Белек',
  departure: 'Бишкек',
};
const part = (adults: number, childrenAges: number[], price: number, offerId: string) => ({
  offerId,
  adults,
  childrenAges,
  room: 'STANDARD ROOM',
  meal: 'AI',
  price,
  currency: 'EUR',
  priceKgs: null,
});
const ROOMS = offer({
  price: 3_437.68,
  adults: 3,
  childrenAges: [9],
  raw: {
    ...offer().raw,
    [ROOMS_RAW_KEY]: [part(2, [], 1_865.66, 'a'), part(1, [9], 1_572.02, 'b')],
  },
});
const ROOMS_CHARGES = charges(3_437.68, { total: 3_787.68, required: [gala([200, 150])] });

describe('the price of the list with the required extras (stage 10, part 41)', () => {
  it('writes the total as the price, and under it the dinner it holds', () => {
    const lines = offerListText({
      ...base,
      offers: [offer()],
      charges: { innvista: charges(1_865.66) },
    }).split('\n');

    const at = lines.indexOf('2 066 EUR');
    expect(at).toBeGreaterThan(0);
    expect(lines[at + 1]).toBe('в том числе обязательный новогодний ужин 31.12 - 200 EUR');
    expect(lines).not.toContain('1 866 EUR');
  });

  it('writes the total of the rooms and the dinner of all of them: 3 788 EUR, 350 EUR (the task of 30.11)', () => {
    const lines = offerListText({
      ...base,
      offers: [ROOMS],
      charges: { innvista: ROOMS_CHARGES },
    }).split('\n');

    expect(lines).toContain('🛏 2 взрослых: Standard Room, AI - 1 866 EUR');
    const at = lines.indexOf('Всего за 2 номера: 3 788 EUR');
    expect(at).toBeGreaterThan(0);
    expect(lines[at + 1]).toBe('в том числе обязательный новогодний ужин 31.12 - 350 EUR');
  });

  it('names a second required extra by its name, the two in one line', () => {
    const buffet = {
      name: 'CN: Питание: Buffet dinner (once per stay)',
      date: null,
      amount: 135,
      currency: 'EUR',
      rooms: [135],
      dinner: false,
    };
    const text = offerListText({
      ...base,
      offers: [offer()],
      charges: {
        innvista: charges(1_865.66, { total: 2_200.66, required: [gala([200]), buffet] }),
      },
    });
    expect(text).toContain(
      '2 201 EUR\nв том числе обязательные доплаты: новогодний ужин 31.12 - 200 EUR; Buffet dinner (once per stay) - 135 EUR',
    );
    const alone = offerListText({
      ...base,
      offers: [offer()],
      charges: {
        innvista: charges(1_865.66, { total: 2_000.66, required: [buffet], dinner: null }),
      },
    });
    expect(alone).toContain(
      'в том числе обязательная доплата Buffet dinner (once per stay) - 135 EUR',
    );
  });

  it('tells a required extra of another currency apart, the price without it', () => {
    const text = offerListText({
      ...base,
      offers: [offer()],
      charges: {
        innvista: charges(1_865.66, {
          total: 1_865.66,
          required: [],
          otherCurrency: [gala([219], 'USD')],
        }),
      },
    });
    expect(text).toContain(
      '1 866 EUR\nсверх этой цены: новогодний ужин 31.12 - 219 USD; сумму в валюте тура уточнит менеджер',
    );
  });

  it('writes the price as before without charges, or with none required', () => {
    const before = offerListText({ ...base, offers: [offer()] });
    expect(
      offerListText({
        ...base,
        offers: [offer()],
        charges: { innvista: charges(1_865.66, { status: 'none', total: 1_865.66, required: [] }) },
      }),
    ).toBe(before);
    expect(before).toContain('1 866 EUR');
  });

  it('writes the total of a list of the dates of one hotel, and of Instagram', () => {
    const dates = offerListText({
      ...base,
      kind: 'hotel_dates',
      offers: [offer()],
      charges: { innvista: charges(1_865.66) },
    });
    expect(dates).toMatch(
      /№1 28\.12.* - 2 066 EUR\nв том числе обязательный новогодний ужин 31\.12 - 200 EUR/u,
    );

    const instagram = offerList({
      ...base,
      channel: 'instagram',
      offers: [offer()],
      charges: { innvista: charges(1_865.66) },
    });
    expect(instagram?.text).toContain(
      '💰 2 066 EUR\nв том числе обязательный новогодний ужин 31.12 - 200 EUR',
    );
  });

  it('writes the line in Kyrgyz in a Kyrgyz list', () => {
    const text = offerListText({
      ...base,
      offers: [ROOMS],
      charges: { innvista: ROOMS_CHARGES },
      language: 'ky',
    });
    expect(text).toContain(
      'Жалпы 2 номер үчүн: 3 788 EUR\nанын ичинде милдеттүү жаңы жылдык кечки тамак 31.12 - 350 EUR',
    );
  });
});

describe('what a tour includes: the dinner and the flight inside the country (stage 10, part 41)', () => {
  it('tells the gala dinner of Crystal Bay and the flight inside the country of Kompas, not the tour code', () => {
    expect(
      includesWords([
        { kind: 'flight', name: 'Алматы -> Фукуок, Эконом' },
        { kind: 'hotel', name: 'Ngoc Chau Hotel Phu Quoc 3*' },
        { kind: 'service', name: 'Gala Dinner: New Year Gala Dinner' },
        { kind: 'service', name: 'Внутренний перелёт: Бангкок - Пхукет' },
        { kind: 'fee', name: 'Tourcode: TOUR CODE KZ' },
      ]),
    ).toEqual(['перелёт', 'проживание', 'новогодний ужин', 'внутренний перелёт']);
  });

  it('puts them in the block after the points of the sample, «➕», in Kyrgyz too', () => {
    const words = ['перелёт', 'проживание', 'новогодний ужин'];
    const ru = offerListText({ ...base, offers: [offer()], includes: { innvista: words } });
    expect(ru).toContain('🏨 проживание\n➕ новогодний ужин');
    const ky = offerListText({
      ...base,
      offers: [offer()],
      includes: { innvista: words },
      language: 'ky',
    });
    expect(ky).toContain('➕ жаңы жылдык кечки тамак');
  });
});
```

Применение: `node $T/apply-step.mjs $P 4 1 .`

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/src/ai/offer-list-charges.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4
```

Expected: цена без доплат, строки «в том числе …» нет; ужина и внутреннего перелёта в составе нет.

- [ ] **Step 3: Код**

Создайте `apps/api/src/ai/list-charges.ts`:

```ts
import type { Charge, OfferCharges } from '../search/offer-charges.js';
import { formatMoney, plain, supplierCase } from './ai-format.js';
import type { ChargeWords, ListWords } from './list-words.js';
import { perRoom } from './room-search.js';

/*
 * The required extras under a price of the customer's list (stage 10, part 41 — the owner,
 * 2026-12-01: the main price the total with the required extras, «из чего он сложен … писать под
 * ним строкой»): «в том числе обязательный новогодний ужин 31.12 - 350 EUR»; a required extra of
 * another currency — «сверх этой цены: …». The words of the line are of its language (ListWords).
 */

/** The codes of a country before the words (`TR: `, `CN: `). */
const COUNTRY_CODES = /^(?:[A-Z]{2}\s*:\s*)+/u;
/** The kind before the words of a service («Питание: »). */
const KIND_PREFIX = /^[^:]{2,40}:\s*/u;

/** The name of an extra as the customer reads it: no code of the country, no kind before it. */
export function chargeName(name: string): string {
  const bare = name.replace(COUNTRY_CODES, '').trim();
  const words = bare.replace(KIND_PREFIX, '').trim();
  return supplierCase(plain(words === '' ? bare : words, 80));
}

/** `2026-12-31` → «31.12»; null — no day. */
export const chargeDay = (date: string | null): string | null =>
  date === null ? null : `${date.slice(8, 10)}.${date.slice(5, 7)}`;

/** An extra as the line writes it; `rooms` — of one of so many rooms alike (their price is of one). */
export function chargeWords(charge: Charge, rooms = 1): ChargeWords {
  return {
    dinner: charge.dinner,
    name: chargeName(charge.name),
    when: chargeDay(charge.date),
    price: formatMoney(rooms > 1 ? perRoom(charge.amount, rooms) : charge.amount, charge.currency),
  };
}

/** The price a list writes: the total with the required extras, else the price of the tour. */
export const chargedTotal = (offer: { price: number }, charges: OfferCharges | undefined): number =>
  charges?.total ?? offer.price;

/** The lines under a price: the required extras in it, those of another currency apart. */
export function chargeLines(
  charges: OfferCharges | undefined,
  words: Pick<ListWords, 'chargesIncluded' | 'chargesApart'>,
  rooms = 1,
): string[] {
  if (charges === undefined) return [];
  const of = (list: readonly Charge[]) => list.map((charge) => chargeWords(charge, rooms));
  return [
    ...(charges.required.length === 0 ? [] : [words.chargesIncluded(of(charges.required))]),
    ...(charges.otherCurrency.length === 0 ? [] : [words.chargesApart(of(charges.otherCurrency))]),
  ];
}
```

#### Правка `apps/api/src/ai/list-words.ts`

Было:

```ts
export interface ListWords {
```

Стало:

```ts
/** A required extra under a price (stage 10, part 41): «новогодний ужин», its day «31.12», its price. */
export interface ChargeWords {
  /** A New Year dinner: named by the words of the list, not the supplier's. */
  dinner: boolean;
  /** As the customer reads it (chargeName). */
  name: string;
  when: string | null;
  price: string;
}

/** «новогодний ужин 31.12 - 350 EUR»: an extra of the line, `dinner` — the word of the dinner. */
export const chargeText = (part: ChargeWords, dinner: string): string =>
  `${part.dinner ? dinner : part.name}${part.when === null ? '' : ` ${part.when}`} - ${part.price}`;

export interface ListWords {
```

#### Правка `apps/api/src/ai/list-words.ts`

Было:

```ts
  /** The words of the line of a family's choice. */
  choice: ChoiceWords;
}
```

Стало:

```ts
  /** The words of the line of a family's choice. */
  choice: ChoiceWords;
  /** «в том числе обязательный новогодний ужин 31.12 - 350 EUR» under a price (stage 10, part 41). */
  chargesIncluded(parts: readonly ChargeWords[]): string;
  /** «сверх этой цены: … - 219 USD; сумму в валюте тура уточнит менеджер» (another currency). */
  chargesApart(parts: readonly ChargeWords[]): string;
}
```

#### Правка `apps/api/src/ai/list-words.ts`

Было:

```ts
  ['проживание', 'отелде жашоо'],
]);
```

Стало:

```ts
  ['проживание', 'отелде жашоо'],
  // Stage 10, part 41: the services of the package the list names.
  ['новогодний ужин', 'жаңы жылдык кечки тамак'],
  ['внутренний перелёт', 'ички авиакаттам'],
]);

/** The New Year dinner in Kyrgyz (stage 10, part 41). */
const KY_DINNER = 'жаңы жылдык кечки тамак';
```

#### Правка `apps/api/src/ai/list-words.ts`

Было:

```ts
  question: KY_LIST_QUESTION,
  choice: KY_CHOICE_WORDS,
};
```

Стало:

```ts
  question: KY_LIST_QUESTION,
  choice: KY_CHOICE_WORDS,
  chargesIncluded: (parts) => {
    const [one] = parts;
    if (parts.length === 1 && one !== undefined) {
      return one.dinner
        ? `анын ичинде милдеттүү ${chargeText(one, KY_DINNER)}`
        : `анын ичинде милдеттүү кошумча төлөм ${chargeText(one, KY_DINNER)}`;
    }
    return `анын ичинде милдеттүү кошумча төлөмдөр: ${parts.map((part) => chargeText(part, KY_DINNER)).join('; ')}`;
  },
  chargesApart: (parts) =>
    `бул баадан тышкары: ${parts.map((part) => chargeText(part, KY_DINNER)).join('; ')}; тур валютасындагы сумманы менеджер тактайт`,
};
```

#### Правка `apps/api/src/ai/list-includes.ts`

Было:

```ts
import type { PackageItem } from '@amin/contracts';
```

Стало:

```ts
import type { PackageItem } from '@amin/contracts';
import { isDinner } from '../search/offer-charges.js';

/** A flight inside the country of the package (Kompas: «Внутренний перелёт»; stage 10, part 41). */
const INNER_FLIGHT = /внутренн\S*\s+перел|domestic\s+flight/iu;
```

#### Правка `apps/api/src/ai/list-includes.ts`

Было:

```ts
  if (of('hotel').length > 0) words.push('проживание');
  return words.length === 0 ? null : words;
}
```

Стало:

```ts
  if (of('hotel').length > 0) words.push('проживание');
  // The services of the package in its price (stage 10, part 41 — the task of 30.11, point 5: the
  // New Year dinner of Crystal Bay was not told): the dinner and a flight inside the country.
  const services = of('service');
  if (services.some(isDinner)) words.push('новогодний ужин');
  if (services.some((name) => INNER_FLIGHT.test(name))) words.push('внутренний перелёт');
  return words.length === 0 ? null : words;
}
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
import { commonIncludes, INCLUDED_HEAD, includedPoints, includesLine } from './list-includes.js';
import {
  type ChoiceWords,
  type FamilyRoom,
  KY_LIST_WORDS,
  type ListLanguage,
  type ListWords,
} from './list-words.js';
import { partyKey, type RoomPart, roomsOf, sameRoomsOf } from './room-search.js';
```

Стало:

```ts
import type { OfferCharges } from '../search/offer-charges.js';
import { chargedTotal, chargeLines } from './list-charges.js';
import { commonIncludes, INCLUDED_HEAD, includedPoints, includesLine } from './list-includes.js';
import {
  chargeText,
  type ChoiceWords,
  type FamilyRoom,
  KY_LIST_WORDS,
  type ListLanguage,
  type ListWords,
} from './list-words.js';
import { partyKey, perRoom, type RoomPart, roomsOf, sameRoomsOf } from './room-search.js';
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  includes?: Readonly<Record<string, readonly string[]>>;
  /** What of the list the settings say (stage 10, part 11); none — their defaults. */
```

Стало:

```ts
  includes?: Readonly<Record<string, readonly string[]>>;
  /**
   * The required extras and the total of each offer, by its id (stage 10, part 41: OfferCharges):
   * the price written is the total, the extras in it a line under it; none — the price of the tour.
   */
  charges?: Readonly<Record<string, OfferCharges>>;
  /** What of the list the settings say (stage 10, part 11); none — their defaults. */
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
/** The price under an offer: of one room in a list of rooms alike, else the offer's. */
function listPrice(offer: ListedOffer, alike: AlikeRooms | undefined): string {
  const same = alike === undefined ? undefined : sameRoomsOf(offer.raw);
  return same === undefined
    ? formatMoney(offer.price, offer.currency)
    : formatMoney(same.room.price, same.room.currency);
}
```

Стало:

```ts
/**
 * The price under an offer: of one room in a list of rooms alike, else the offer's — `total`, with
 * its required extras (stage 10, part 41: chargedTotal).
 */
function listPrice(offer: ListedOffer, alike: AlikeRooms | undefined, total: number): string {
  const same = alike === undefined ? undefined : sameRoomsOf(offer.raw);
  return same === undefined
    ? formatMoney(total, offer.currency)
    : formatMoney(perRoom(total, same.count), same.room.currency);
}
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
    const own = allInclude === undefined ? input.includes?.[offer.id] : undefined;
    if (own !== undefined) lines.push(words.includes(own));
    lines.push(
      parts === undefined ? listPrice(offer, alike) : roomsTotal(parts.length, offer, words),
    );
```

Стало:

```ts
    const own = allInclude === undefined ? input.includes?.[offer.id] : undefined;
    if (own !== undefined) lines.push(words.includes(own));
    // The price with the required extras, and what they are under it (stage 10, part 41).
    const charges = input.charges?.[offer.id];
    const total = chargedTotal(offer, charges);
    lines.push(
      parts === undefined
        ? listPrice(offer, alike, total)
        : roomsTotal(parts.length, { price: total, currency: offer.currency }, words),
      ...chargeLines(charges, words, alike?.count ?? 1),
    );
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
    const ofRooms = parts[at];
    const price =
      ofRooms === undefined
        ? formatMoney(offer.price, offer.currency)
        : roomsTotal(ofRooms.length, offer, words);
    lines.push(`${offerLabel(offer.index)} ${when.join(', ')} - ${stay} - ${price}`);
```

Стало:

```ts
    const ofRooms = parts[at];
    // With the required extras, and what they are under it (stage 10, part 41).
    const charges = input.charges?.[offer.id];
    const total = chargedTotal(offer, charges);
    const price =
      ofRooms === undefined
        ? formatMoney(total, offer.currency)
        : roomsTotal(ofRooms.length, { price: total, currency: offer.currency }, words);
    lines.push(`${offerLabel(offer.index)} ${when.join(', ')} - ${stay} - ${price}`);
    lines.push(...chargeLines(charges, words));
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
    // What its tour includes, when the hotels differ in it (stage 10, part 32a).
    const included = allInclude === undefined ? input.includes?.[offer.id] : undefined;
    return [
```

Стало:

```ts
    // What its tour includes, when the hotels differ in it (stage 10, part 32a).
    const included = allInclude === undefined ? input.includes?.[offer.id] : undefined;
    // The price with the required extras (stage 10, part 41).
    const charges = input.charges?.[offer.id];
    const total = chargedTotal(offer, charges);
    return [
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
      `${PRICE_MARK} ${parts === undefined ? listPrice(offer, alike) : roomsTotal(parts.length, offer, words)}`,
      ...(link === null ? [] : [`${LINK_MARK} ${link}`]),
```

Стало:

```ts
      `${PRICE_MARK} ${parts === undefined ? listPrice(offer, alike, total) : roomsTotal(parts.length, { price: total, currency: offer.currency }, words)}`,
      // What the required extras in the price are (stage 10, part 41).
      ...chargeLines(charges, words, alike?.count ?? 1),
      ...(link === null ? [] : [`${LINK_MARK} ${link}`]),
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  question: INSTAGRAM_LIST_QUESTION,
  choice: RU_CHOICE_WORDS,
};
```

Стало:

```ts
  question: INSTAGRAM_LIST_QUESTION,
  choice: RU_CHOICE_WORDS,
  chargesIncluded: (parts) => {
    const [one] = parts;
    if (parts.length === 1 && one !== undefined) {
      return one.dinner
        ? `в том числе обязательный ${chargeText(one, RU_DINNER)}`
        : `в том числе обязательная доплата ${chargeText(one, RU_DINNER)}`;
    }
    return `в том числе обязательные доплаты: ${parts.map((part) => chargeText(part, RU_DINNER)).join('; ')}`;
  },
  chargesApart: (parts) =>
    `сверх этой цены: ${parts.map((part) => chargeText(part, RU_DINNER)).join('; ')}; сумму в валюте тура уточнит менеджер`,
};
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
/**
 * The words of the list in Russian (stage 10, part 37b): the very lines of before, each written
```

Стало:

```ts
/** The New Year dinner of the line of the required extras (stage 10, part 41). */
const RU_DINNER = 'новогодний ужин';

/**
 * The words of the list in Russian (stage 10, part 37b): the very lines of before, each written
```

Применение: `node $T/apply-step.mjs $P 4 3 .`, затем `node $T/apply-edits.mjs $P 4 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in offer-list-charges offer-list offer-list-includes offer-list-instagram offer-list-kyrgyz list-language list-facts; do echo "== $f"; pnpm exec vitest run apps/api/src/ai/$f.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4; done
```

Expected: `types-ok`; все проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec prettier --check
git add -A apps docs
git commit -m "feat(ai): the list writes the total with the required extras and under it what they are, in Russian and Kyrgyz, Instagram too; the New Year dinner and the flight inside the country in what the tour includes

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---

### Task 5: Модель, порядок списка, подробности, заявка и «Сведения хода» — по итогу с обязательными доплатами; правило `AI_RULES`

**Files:**
- Create: `apps/api/src/ai/list-charges.spec.ts`, `apps/api/src/ai/ai-charges-tool.spec.ts`
- Modify: `apps/api/src/ai/list-charges.ts` (`chargesForAi`, `chargesForContext`, `chargesNote`, `requiredSum`; вид услуги — только русским словом), `apps/api/src/search/offer-contents.ts` (`chargesFor` — `keep`), `apps/api/src/ai/ai-tools.ts` (`offerFacts` — `charges`; `#byTotal` — порядок поиска и номеров; поля модели во всех списках и в `get_offer_details`; `create_lead` — доплаты в заявку, `total`; описания), `apps/api/src/ai/ai-leads.ts` (`charges`, примечание, `total`), `apps/api/src/ai/ai-context.ts` (правило, `offerLines`), `apps/api/src/ai/prompt-additions.spec.ts`
- Test: `apps/api/src/ai/list-charges.spec.ts`, `apps/api/src/ai/ai-charges-tool.spec.ts`, `apps/api/src/ai/ai-offer-details-tool.spec.ts`, `apps/api/src/ai/prompt-additions.spec.ts`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/ai/list-charges.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import type { OfferCharges } from '../search/offer-charges.js';
import {
  chargeName,
  chargesForAi,
  chargesForContext,
  chargesNote,
  requiredSum,
} from './list-charges.js';
import { ROOMS_RAW_KEY } from './room-search.js';

const gala = (rooms: number[]) => ({
  name: 'TR: NEW YEAR GALA DINNER',
  date: '2026-12-31',
  amount: rooms.reduce((sum, one) => sum + one, 0),
  currency: 'EUR',
  rooms,
  dinner: true,
});
/** Innvista, two rooms (the task of 30.11): 3 437,68 EUR and the dinner 200 + 150 EUR. */
const ROOMS: OfferCharges = {
  status: 'found',
  complete: true,
  tour: 3_437.68,
  currency: 'EUR',
  total: 3_787.68,
  required: [gala([200, 150])],
  otherCurrency: [],
  optional: [
    {
      name: 'TR: Ind: a/p AYT - hotel',
      date: '2026-12-28',
      amount: 120,
      currency: 'EUR',
      rooms: [60, 60],
      dinner: false,
    },
  ],
  dinner: 'required',
};
const OFFER = { price: 3_437.68, currency: 'EUR', fxRate: 100, raw: {} };

describe('the charges as the model reads them (stage 10, part 41)', () => {
  it('gives the total as the price, the tour apart, the dinner by room, the optional ones with the total with them', () => {
    expect(chargesForAi(OFFER, ROOMS)).toEqual({
      price: '3 788 EUR',
      price_kgs: '≈ 378 768 сом',
      tour_price: '3 438 EUR',
      required_extras_status: 'found',
      required_extras: [
        {
          name: 'New Year Gala Dinner',
          date: '2026-12-31',
          price: '350 EUR',
          by_room: ['200 EUR', '150 EUR'],
          new_year_dinner: true,
        },
      ],
      optional_extras: [
        {
          name: 'Ind: a/p AYT - hotel',
          date: '2026-12-28',
          price: '120 EUR',
          by_room: ['60 EUR', '60 EUR'],
          price_with: '3 908 EUR',
        },
      ],
      new_year_dinner: 'required',
    });
  });

  it('gives the status alone when nothing is required, and nothing without charges', () => {
    expect(
      chargesForAi(OFFER, {
        ...ROOMS,
        status: 'none',
        total: 3_437.68,
        required: [],
        optional: [],
      }),
    ).toEqual({ required_extras_status: 'none', new_year_dinner: 'required' });
    expect(chargesForAi(OFFER, undefined)).toEqual({});
  });

  it('gives the price of one room of rooms alike, the sum of all apart', () => {
    const alike = {
      ...OFFER,
      price: 3_731.32,
      raw: {
        [ROOMS_RAW_KEY]: [1, 2].map(() => ({
          offerId: 'a',
          adults: 2,
          childrenAges: [],
          room: 'STANDARD ROOM',
          meal: 'AI',
          price: 1_865.66,
          currency: 'EUR',
          priceKgs: null,
        })),
      },
    };
    expect(
      chargesForAi(alike, {
        ...ROOMS,
        tour: 3_731.32,
        total: 4_131.32,
        required: [gala([200, 200])],
        optional: [],
      }),
    ).toMatchObject({ price: '2 066 EUR', tour_price: '1 866 EUR', total_all_rooms: '4 131 EUR' });
  });

  it('names an extra without the code of its country and its kind in Russian, keeps «Ind»', () => {
    expect(chargeName('CN: Питание: Buffet dinner (once per stay)')).toBe(
      'Buffet dinner (once per stay)',
    );
    expect(chargeName('TH: Ind: A/P Phuket - Hotel Phuket.')).toBe(
      'Ind: A/P Phuket - Hotel Phuket.',
    );
  });

  it('tells «Сведения хода» the total, the extras and the dinner', () => {
    expect(chargesForContext(ROOMS)).toBe(
      '; с обязательными доплатами 3 788 EUR (новогодний ужин 31.12 - 350 EUR); новогодний ужин: обязательная доплата',
    );
    expect(chargesForContext({ ...ROOMS, status: 'none', required: [], dinner: 'included' })).toBe(
      '; обязательных доплат нет; новогодний ужин: входит в цену',
    );
    expect(
      chargesForContext({ ...ROOMS, status: 'unknown', required: [], dinner: 'unknown' }),
    ).toBe(
      '; об обязательных доплатах туроператор не ответил; новогодний ужин: в данных нет - уточнит менеджер',
    );
    expect(chargesForContext(undefined)).toBe('');
  });

  it('tells the manager the tour, the extras by room and the total, apart', () => {
    expect(chargesNote(ROOMS, 3_437.68, 'EUR')).toBe(
      [
        'Цена тура: 3 438 EUR',
        'Обязательные доплаты: New Year Gala Dinner 31.12 - 350 EUR (номер 1 - 200 EUR, номер 2 - 150 EUR)',
        'Итого с обязательными доплатами: 3 788 EUR',
      ].join('\n'),
    );
    expect(requiredSum(ROOMS)).toBe(350);
    expect(
      chargesNote(
        {
          ...ROOMS,
          status: 'found',
          required: [],
          otherCurrency: [{ ...gala([219]), currency: 'USD' }],
          dinner: 'required',
        },
        1_865.66,
        'EUR',
      ),
    ).toBe(
      [
        'Цена тура: 1 866 EUR',
        'Обязательная доплата в другой валюте, к цене не прибавлена: New Year Gala Dinner 31.12 - 219 USD',
      ].join('\n'),
    );
    expect(
      chargesNote(
        { ...ROOMS, status: 'unknown', complete: false, required: [], dinner: 'unknown' },
        2_000,
        'EUR',
      ),
    ).toBe(
      [
        'Цена тура: 2 000 EUR',
        'Обязательные доплаты: туроператор не ответил - уточнить',
        'Новогодний ужин: в данных туроператора нет - уточнить',
      ].join('\n'),
    );
    // No commission anywhere.
    expect(chargesNote(ROOMS, 3_437.68, 'EUR')).not.toMatch(/комисс/iu);
  });
});
```

Создайте `apps/api/src/ai/ai-charges-tool.spec.ts`:

```ts
import { type OfferContentsResponse, type SettingKey, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { OfferCharges } from '../search/offer-charges.js';
import type { ChargesOffer, OfferContents } from '../search/offer-contents.js';
import type { AiLeadOutcome, AiLeadRequest } from './ai-leads.js';
import { AiTools } from './ai-tools.js';
import type { ShownOffer } from './conversation-offers.js';
import { ROOMS_RAW_KEY } from './room-search.js';

const unused = () => Promise.reject(new Error('not used by this test'));
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
const CONTEXT = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12' };
const part = (adults: number, childrenAges: number[], price: number, offerId: string) => ({
  offerId,
  adults,
  childrenAges,
  room: 'STANDARD ROOM',
  meal: 'AI',
  price,
  currency: 'EUR',
  priceKgs: null,
});
/** Innvista Hotels Belek, 28.12, two rooms (the task of 30.11), shown as №1. */
const ROOMS = {
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f09',
  searchId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00',
  supplierId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01',
  supplierCode: 'kompas',
  externalOfferId: '0x1',
  request: {},
  hotelExternalId: '31392',
  hotelName: 'INNVISTA HOTELS BELEK',
  resortExternalId: '44',
  resortName: 'Белек',
  rank: 1,
  stars: 5,
  category: '5*',
  room: 'STANDARD ROOM',
  meal: 'AI',
  checkIn: '2026-12-28',
  nights: 6,
  adults: 3,
  childrenAges: [9],
  price: 3_437.68,
  currency: 'EUR',
  priceKgs: null,
  fxRate: null,
  hotelAvailability: 'yes',
  flightThere: 'yes',
  flightBack: 'yes',
  instantConfirmation: null,
  hotelKey: null,
  raw: {
    checkOut: '2027-01-03',
    [ROOMS_RAW_KEY]: [part(2, [], 1_865.66, 'room-1'), part(1, [9], 1_572.02, 'room-2')],
  },
  createdAt: new Date('2026-12-01T05:00:00.000Z'),
  number: 1,
  list: 1,
  index: 1,
  current: true,
} as ShownOffer;
const CHARGES: OfferCharges = {
  status: 'found',
  complete: true,
  tour: 3_437.68,
  currency: 'EUR',
  total: 3_787.68,
  required: [
    {
      name: 'TR: NEW YEAR GALA DINNER',
      date: '2026-12-31',
      amount: 350,
      currency: 'EUR',
      rooms: [200, 150],
      dinner: true,
    },
  ],
  otherCurrency: [],
  optional: [],
  dinner: 'required',
};
const NOT_ASKED: OfferContentsResponse = {
  status: 'off',
  items: null,
  there: null,
  back: null,
  extras: null,
};

function toolsWith() {
  const priced: string[] = [];
  const leads: AiLeadRequest[] = [];
  const contents: Pick<OfferContents, 'forOffer' | 'chargesFor'> = {
    forOffer: () => Promise.resolve(NOT_ASKED),
    chargesFor: (offers: readonly ChargesOffer[]) => {
      priced.push(...offers.map((offer) => offer.id));
      return Promise.resolve(new Map(offers.map((offer) => [offer.id, CHARGES])));
    },
  };
  const tools = new AiTools(
    { search: unused },
    { options: unused },
    { number: unused, find: () => Promise.resolve(ROOMS), current: unused },
    settings,
    {
      create: (request: AiLeadRequest): Promise<AiLeadOutcome> => {
        leads.push(request);
        return Promise.resolve({
          kind: 'created',
          leadId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7a01',
          status: 'new',
          recheck: 'same',
          price: 3_437.68,
          currency: 'EUR',
          priceKgs: null,
          total: 3_787.68,
        });
      },
    },
    { active: () => Promise.resolve(new Map()) },
    undefined,
    undefined,
    { linkFor: () => Promise.resolve({ hotel: null, tour: null }) },
    undefined,
    undefined,
    undefined,
    undefined,
    contents,
  );
  return { tools, priced, leads };
}

describe('the required extras of every room in the details and the lead (stage 10, part 41)', () => {
  it('gives the details the total of the two rooms, 3 788 EUR, the dinner 350 EUR by room — not 200 of the first', async () => {
    const { tools, priced } = toolsWith();

    const result = await tools.call('get_offer_details', '{"offer":"№1","list":null}', CONTEXT);

    expect(priced).toEqual([ROOMS.id]);
    expect(result.output).toMatchObject({
      price: '3 788 EUR',
      tour_price: '3 438 EUR',
      required_extras_status: 'found',
      required_extras: [
        { name: 'New Year Gala Dinner', price: '350 EUR', by_room: ['200 EUR', '150 EUR'] },
      ],
      new_year_dinner: 'required',
    });
    expect(result.output).not.toHaveProperty('paid_extras');
  });

  it('passes the extras to the lead and names the total of it', async () => {
    const { tools, leads } = toolsWith();

    const result = await tools.call(
      'create_lead',
      JSON.stringify({
        offer: '№1',
        list: null,
        customer_name: 'Айгуль Садыкова',
        accepted_price: null,
        children_ages_assumed: null,
        customer_phone: null,
      }),
      CONTEXT,
    );

    expect(leads[0]?.charges).toEqual(CHARGES);
    expect(result.output).toMatchObject({
      status: 'created',
      price: '3 438 EUR',
      total: '3 788 EUR',
    });
  });
});
```

#### Правка `apps/api/src/ai/ai-offer-details-tool.spec.ts`

Было:

```ts
      hotel_check_in: null,
      hotel_check_out: null,
      paid_extras: [
        {
          name: 'Tourist Dirham',
          group: 'Другое',
          price: '28 USD',
          price_kgs: null,
          required: true,
        },
        {
          name: 'Ind: a/p SHJ - Hotel',
          group: 'Трансфер',
          price: '52 USD',
          price_kgs: '≈ 4 550 сом',
          required: false,
        },
      ],
    });
```

Стало:

```ts
      hotel_check_in: null,
      hotel_check_out: null,
      // The total with the required extra, the optional one apart (stage 10, part 41).
      price: '1 552 USD',
      tour_price: '1 524 USD',
      required_extras_status: 'found',
      required_extras: [{ name: 'Tourist Dirham', price: '28 USD' }],
      optional_extras: [{ name: 'Ind: a/p SHJ - Hotel', price: '52 USD', price_with: '1 604 USD' }],
    });
    expect(result.output).not.toHaveProperty('paid_extras');
```

#### Правка `apps/api/src/ai/ai-offer-details-tool.spec.ts`

Было:

```ts
      'flight_back',
      'paid_extras',
      'hotel_check_in',
```

Стало:

```ts
      'flight_back',
      'required_extras',
      'optional_extras',
      'new_year_dinner',
      'hotel_check_in',
```

#### Правка `apps/api/src/ai/ai-offer-details-tool.spec.ts`

Было:

```ts
    expect(definition?.description).not.toContain('подробности об отеле уточнит менеджер');
    expect(definition?.description).toContain('предложи оформить заявку');
```

Стало:

```ts
    expect(definition?.description).not.toContain('подробности об отеле уточнит менеджер');
    // Stage 10, part 39 took «предложи оформить заявку» away (this test failed at `main` 6af568f6).
    expect(definition?.description).toContain('заявку сразу не предлагай');
```

#### Правка `apps/api/test/ai-leads.int-spec.ts`

Было:

```ts
    const [lead] = await leadsOf(conversation.id);
    expect(lead!.note).toBe('Возраст детей не уточнён, посчитано как 11 лет.');
  });
```

Стало:

```ts
    const [lead] = await leadsOf(conversation.id);
    expect(outcome).toEqual({
      kind: 'created',
      leadId: lead!.id,
      status: 'new',
      recheck: 'same',
      price: 1_001,
      currency: 'USD',
      priceKgs: 87_587.5,
    });
    expect(lead).toMatchObject({
      customerId: conversation.customerId,
      offerId: offerIds[1],
      source: 'ai',
      status: 'new',
      priceAtSearch: 1_001,
      priceAtRecheck: 1_001,
      recheckStatus: 'same',
      currency: 'USD',
      customerName: 'Айгуль',
      phone,
      assignedManagerId: null,
      note: null,
    });
    expect(recheck.asked).toEqual([offerIds[1]]);
    expect(
      await db
        .select({ from: leadEvents.fromStatus, to: leadEvents.toStatus, by: leadEvents.managerId })
        .from(leadEvents)
        .where(eq(leadEvents.leadId, lead!.id)),
    ).toEqual([{ from: null, to: 'new', by: null }]);
  });
```

#### Правка `apps/api/src/ai/settings-in-texts.spec.ts`

Было:

```ts
      // part 39: high_guest_score without a figure, no photos told unasked.
    ).toBe('4eea7a6f6998d003e0eee21cfda5bb1f89694dc38ce065f9f89cabecbd4db351');
```

Стало:

```ts
      // part 39: high_guest_score without a figure, no photos told unasked;
      // part 41: the price the total with the required extras, the optional ones asked, the dinner.
    ).toBe('50c16bd20b297f0c4ab582129e4c2950a3a4af527bced6f02728799751f70d93');
```

Однотипная замена в том же файле — «доплат нет в данных» теперь состояние `unknown`:

```bash
sed -i '' "s/paid_extras: null,/required_extras_status: 'unknown',/" apps/api/src/ai/ai-offer-details-tool.spec.ts
grep -c "required_extras_status: 'unknown'" apps/api/src/ai/ai-offer-details-tool.spec.ts
```

Expected: `3`.

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
    expect(AI_RULES).toContain('Платные доп. услуги (paid_extras) не входят в цену тура.');
    expect(AI_RULES).toContain('и не складывай её с ценой тура');
```

Стало:

```ts
    // Stage 10, part 41: the price is the total with the required extras, the optional ones asked.
    expect(AI_RULES).toContain('Цена варианта price — итог с обязательными доплатами туроператора');
    expect(AI_RULES).toContain('сам не предлагай и не перечисляй');
    expect(AI_RULES).toContain('«ужина нет» не говори');
    expect(AI_RULES).not.toContain('не складывай её с ценой тура');
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
    // Stage 10, part 39 (task 3): high_guest_score without a figure, no photos told unasked, +197.
```

Стало:

```ts
    // Stage 10, part 39 (task 3): high_guest_score without a figure, no photos told unasked, +197.
    // Stage 10, part 41: the rule of the extras — the total, the optional ones, the dinner, +1065.
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
        411 +
        197,
    );
```

Стало:

```ts
        411 +
        197 +
        1065,
    );
```

Применение: `node $T/apply-step.mjs $P 5 1 .`, `node $T/apply-edits.mjs $P 5 . 1`, затем команда `sed`.

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/src/ai/list-charges.spec.ts 2>&1 | grep -E "Tests |FAIL|SyntaxError" | head -4
pnpm exec vitest run apps/api/src/ai/ai-charges-tool.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4
pnpm exec vitest run apps/api/src/ai/ai-offer-details-tool.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4
pnpm exec vitest run apps/api/src/ai/prompt-additions.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4
```

Expected: нет `chargesForAi` и других; `get_offer_details` отдаёт `paid_extras` и цену тура; правило прежнее.

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/list-charges.ts`

Было:

```ts
import type { Charge, OfferCharges } from '../search/offer-charges.js';
import { formatMoney, plain, supplierCase } from './ai-format.js';
import type { ChargeWords, ListWords } from './list-words.js';
import { perRoom } from './room-search.js';
```

Стало:

```ts
import { toCents } from '../money/money.js';
import type { Charge, DinnerState, OfferCharges } from '../search/offer-charges.js';
import { kgsPriceOf } from '../search/search-results.js';
import { formatKgs, formatMoney, plain, supplierCase } from './ai-format.js';
import { chargeText, type ChargeWords, type ListWords } from './list-words.js';
import { perRoom, sameRoomsOf } from './room-search.js';
```

#### Правка `apps/api/src/ai/list-charges.ts`

Было:

```ts
/** The kind before the words of a service («Питание: »). */
const KIND_PREFIX = /^[^:]{2,40}:\s*/u;
```

Стало:

```ts
/** The kind before the words of a service, in Russian («Питание: »; «Ind: » is a word of the name). */
const KIND_PREFIX = /^[\p{Script=Cyrillic}\s]{2,40}:\s*/u;
```

#### Правка `apps/api/src/ai/list-charges.ts`

Было:

```ts
/** The lines under a price: the required extras in it, those of another currency apart. */
```

Стало:

```ts
/** Optional extras the model is given at most (the required ones are all given). */
export const OPTIONAL_EXTRAS_FOR_AI = 12;

/** An extra as the model reads it: its name, day, sum for everyone, of each room when several. */
function chargeForAi(charge: Charge): Record<string, unknown> {
  return {
    name: chargeName(charge.name),
    ...(charge.date === null ? {} : { date: charge.date }),
    price: formatMoney(charge.amount, charge.currency),
    ...(charge.rooms.length > 1
      ? {
          by_room: charge.rooms.map((one) =>
            one === null ? null : formatMoney(one, charge.currency),
          ),
        }
      : {}),
    ...(charge.dinner ? { new_year_dinner: true } : {}),
  };
}

/**
 * What the model reads of the charges of an offer (stage 10, part 41), over the fields of before:
 * `price` — the total with the required extras (rooms alike — of one room, as the list writes it,
 * the sum `total_all_rooms`), `tour_price` — the tour alone, `required_extras_status`,
 * `required_extras`, `extras_other_currency`, `optional_extras` with `price_with` — the total with
 * it, which the code adds —, `new_year_dinner`; none — nothing changes.
 */
export function chargesForAi(
  offer: { price: number; currency: string; fxRate: number | null; raw: unknown },
  charges: OfferCharges | undefined,
): Record<string, unknown> {
  if (charges === undefined) return {};
  const same = sameRoomsOf(offer.raw);
  const one = (amount: number): number =>
    same === undefined ? amount : perRoom(amount, same.count);
  const kgs = (amount: number): string | null =>
    offer.fxRate === null ? null : formatKgs(kgsPriceOf(amount, offer.fxRate));
  const added = charges.required.length > 0;
  return {
    ...(added
      ? {
          price: formatMoney(one(charges.total), offer.currency),
          price_kgs: kgs(one(charges.total)),
          tour_price: formatMoney(one(charges.tour), offer.currency),
          ...(same === undefined
            ? {}
            : {
                total_all_rooms: formatMoney(charges.total, offer.currency),
                total_all_rooms_kgs: kgs(charges.total),
              }),
        }
      : {}),
    required_extras_status: charges.status,
    ...(added ? { required_extras: charges.required.map(chargeForAi) } : {}),
    ...(charges.otherCurrency.length === 0
      ? {}
      : { extras_other_currency: charges.otherCurrency.map(chargeForAi) }),
    ...(charges.optional.length === 0
      ? {}
      : {
          optional_extras: charges.optional.slice(0, OPTIONAL_EXTRAS_FOR_AI).map((charge) => ({
            ...chargeForAi(charge),
            price_with:
              charge.currency === charges.currency
                ? formatMoney(one(toCents(charges.total + charge.amount)), offer.currency)
                : null,
          })),
        }),
    ...(charges.dinner === null ? {} : { new_year_dinner: charges.dinner }),
  };
}

/** The New Year dinner in the words of «Сведения хода». */
const DINNER_FOR_CONTEXT: Readonly<Record<DinnerState, string>> = {
  required: 'обязательная доплата',
  included: 'входит в цену',
  optional: 'по желанию за доплату',
  unknown: 'в данных нет - уточнит менеджер',
};

/**
 * What «Сведения хода» add to the line of an offer shown (stage 10, part 41: the question «входит
 * ли гала-ужин?» of the list is answered by them, no call): the total and the extras, or that none
 * are required or not known, the extras of another currency, the New Year dinner; '' — no charges.
 */
export function chargesForContext(charges: OfferCharges | undefined): string {
  if (charges === undefined) return '';
  const text = (list: readonly Charge[]) =>
    list.map((charge) => chargeText(chargeWords(charge), 'новогодний ужин')).join('; ');
  const parts: string[] = [];
  if (charges.required.length > 0) {
    parts.push(
      `с обязательными доплатами ${formatMoney(charges.total, charges.currency)} (${text(charges.required)})`,
    );
  } else if (charges.status === 'none') {
    parts.push('обязательных доплат нет');
  } else if (charges.status === 'unknown') {
    parts.push('об обязательных доплатах туроператор не ответил');
  }
  if (charges.otherCurrency.length > 0) {
    parts.push(`сверх цены в другой валюте: ${text(charges.otherCurrency)}`);
  }
  if (charges.dinner !== null) parts.push(`новогодний ужин: ${DINNER_FOR_CONTEXT[charges.dinner]}`);
  return parts.length === 0 ? '' : `; ${parts.join('; ')}`;
}

/** The sum of the required extras in the currency of the price; 0 — none. */
export const requiredSum = (charges: OfferCharges | undefined): number =>
  (charges?.required ?? []).reduce((sum, charge) => toCents(sum + charge.amount), 0);

/** An extra as the manager reads it: its name, day, sum, of each room when several. */
function chargeNoteText(charge: Charge): string {
  const day = chargeDay(charge.date);
  const rooms =
    charge.rooms.length > 1
      ? ` (${charge.rooms.map((one, at) => `номер ${at + 1} - ${one === null ? 'нет ответа' : formatMoney(one, charge.currency)}`).join(', ')})`
      : '';
  return `${chargeName(charge.name)}${day === null ? '' : ` ${day}`} - ${formatMoney(charge.amount, charge.currency)}${rooms}`;
}

/**
 * The lines of the note of a lead (stage 10, part 41, point 6 of the task: the price of the tour,
 * the required extras and the total apart): the tour at `tourPrice` (the recheck's), the required
 * extras by room and the total; none required — so said, or not answered; another currency — apart,
 * not added; the New Year dinner not known — for the manager to ask. No commission.
 */
export function chargesNote(charges: OfferCharges, tourPrice: number, currency: string): string {
  const lines = [`Цена тура: ${formatMoney(tourPrice, currency)}`];
  if (charges.required.length > 0) {
    lines.push(
      `Обязательные доплаты: ${charges.required.map(chargeNoteText).join('; ')}`,
      `Итого с обязательными доплатами: ${formatMoney(toCents(tourPrice + requiredSum(charges)), currency)}`,
    );
    if (!charges.complete) lines.push('Доплаты известны не по всем номерам - уточнить');
  } else if (charges.status === 'none') {
    lines.push('Обязательных доплат нет (ответ туроператора)');
  } else if (charges.otherCurrency.length === 0) {
    lines.push('Обязательные доплаты: туроператор не ответил - уточнить');
  }
  if (charges.otherCurrency.length > 0) {
    lines.push(
      `Обязательная доплата в другой валюте, к цене не прибавлена: ${charges.otherCurrency.map(chargeNoteText).join('; ')}`,
    );
  }
  if (charges.dinner === 'unknown')
    lines.push('Новогодний ужин: в данных туроператора нет - уточнить');
  return lines.join('\n');
}

/** The lines under a price: the required extras in it, those of another currency apart. */
```

#### Правка `apps/api/src/search/offer-contents.ts`

Было:

```ts
  async chargesFor(
    offers: readonly ChargesOffer[],
    waitMs: number,
  ): Promise<Map<string, OfferCharges>> {
    const rooms = await Promise.all(offers.map((offer) => this.#roomsExtras(offer, waitMs)));
    const charges = new Map(
      offers.map((offer, at) => [offer.id, this.#charges(offer, rooms[at]!, undefined)]),
    );
    await this.#keepCharges(charges);
    return charges;
  }
```

Стало:

```ts
  async chargesFor(
    offers: readonly ChargesOffer[],
    waitMs: number,
    // Not kept (stage 10, part 41): the order of a list before it is stored — a variant of several
    // rooms has the id of its first room's offer until then.
    options: { keep?: boolean } = {},
  ): Promise<Map<string, OfferCharges>> {
    const rooms = await Promise.all(offers.map((offer) => this.#roomsExtras(offer, waitMs)));
    const charges = new Map(
      offers.map((offer, at) => [offer.id, this.#charges(offer, rooms[at]!, undefined)]),
    );
    if (options.keep !== false) await this.#keepCharges(charges);
    return charges;
  }
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  type OfferChoice,
  type OfferPickReason,
```

Стало:

```ts
  type OfferChoice,
  type OfferContentsResponse,
  type OfferPickReason,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
import {
  LIST_FLIGHTS_WAIT_MS,
  type ListFacts,
```

Стало:

```ts
import { offerCharges, type OfferCharges, storedCharges } from '../search/offer-charges.js';
import {
  LIST_EXTRAS_WAIT_MS,
  LIST_FLIGHTS_WAIT_MS,
  type ListFacts,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  packageItemsForAi,
  paidExtrasForAi,
} from './offer-contents-for-ai.js';
```

Стало:

```ts
  packageItemsForAi,
} from './offer-contents-for-ai.js';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
import { includesWords } from './list-includes.js';
```

Стало:

```ts
import { includesWords } from './list-includes.js';
import { chargesForAi } from './list-charges.js';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
function offerFacts(facts: ListFacts): {
  flightsOf: Map<string, ListFlights>;
  includes: Record<string, string[]>;
} {
```

Стало:

```ts
function offerFacts(facts: ListFacts): {
  flightsOf: Map<string, ListFlights>;
  includes: Record<string, string[]>;
  charges: Record<string, OfferCharges>;
} {
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    if (words !== null) includes[id] = words;
  }
  return { flightsOf, includes };
}
```

Стало:

```ts
    if (words !== null) includes[id] = words;
  }
  // The required extras and the total of each offer priced (stage 10, part 41).
  const charges: Record<string, OfferCharges> = Object.fromEntries(facts.charges ?? []);
  return { flightsOf, includes, charges };
}
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      Partial<Pick<OfferContents, 'listFlights' | 'listFacts'>> = NO_OFFER_CONTENTS,
```

Стало:

```ts
      Partial<Pick<OfferContents, 'listFlights' | 'listFacts' | 'chargesFor'>> = NO_OFFER_CONTENTS,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  /**
   * The days of rest the flights of the list take (stage 10, part 6): the words for the model and
```

Стало:

```ts
  /**
   * `offers` by their totals with the required extras (stage 10, part 41 — the task of 30.11, «Что
   * сделать», point 2: the order of the list and «the cheapest» by the total), stably; `group` —
   * what goes first whatever the total (the charters, stage 10, part 34b). Compared in som when an
   * offer has a rate (a list may mix currencies). The extras read are kept by OfferContents for the
   * list that follows; the totals are not kept with these offers (a variant of several rooms has
   * its first room's id until it is stored). Without the service of the extras — as they are.
   */
  async #byTotal<T extends StoredOffer>(
    offers: readonly T[],
    group: (offer: T) => number = () => 0,
  ): Promise<T[]> {
    if (this.contents.chargesFor === undefined || offers.length < 2) return [...offers];
    const charges = await this.contents.chargesFor(offers, LIST_EXTRAS_WAIT_MS, { keep: false });
    const worth = (offer: T): number => {
      const total = charges.get(offer.id)?.total ?? offer.price;
      return offer.priceKgs !== null && offer.price > 0
        ? (offer.priceKgs * total) / offer.price
        : total;
    };
    return offers
      .map((offer, at) => ({ offer, at, group: group(offer), worth: worth(offer) }))
      .sort((one, other) => one.group - other.group || one.worth - other.worth || one.at - other.at)
      .map((one) => one.offer);
  }

  /**
   * The charges of the offer of `get_offer_details` (stage 10, part 41 — the task of 30.11, point
   * 2: the extras of the first room only, 200 EUR instead of 350): a variant of several rooms — of
   * each room's offer (OfferContents.chargesFor); one room — of the contents read.
   */
  async #detailsCharges(offer: ShownOffer, contents: OfferContentsResponse): Promise<OfferCharges> {
    const parts = roomsOf(offer.raw);
    if (parts !== undefined && this.contents.chargesFor !== undefined) {
      const got = (await this.contents.chargesFor([offer], OFFER_CONTENTS_AI_WAIT_MS)).get(
        offer.id,
      );
      if (got !== undefined) return got;
    }
    return offerCharges({
      price: offer.price,
      currency: offer.currency,
      rooms:
        parts === undefined
          ? [contents.status === 'found' ? contents.extras : null]
          : parts.map(() => null),
      items: contents.items,
      overNewYear: spansNewYear(offer.checkIn, offer.nights),
    });
  }

  /** The charges of the offer of a lead (stage 10, part 41): read now, else kept with it by its list. */
  async #leadCharges(offer: ShownOffer): Promise<OfferCharges | undefined> {
    const read = await this.contents.chargesFor?.([offer], OFFER_CONTENTS_AI_WAIT_MS);
    return read?.get(offer.id) ?? storedCharges(offer.raw);
  }

  /**
   * The days of rest the flights of the list take (stage 10, part 6): the words for the model and
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    const { flightsOf, includes } = offerFacts(facts);
```

Стало:

```ts
    const { flightsOf, includes, charges } = offerFacts(facts);
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      kind: 'hotels' as const,
      offers: listed,
```

Стало:

```ts
      kind: 'hotels' as const,
      offers: listed,
      // The total with the required extras (stage 10, part 41).
      ...(Object.keys(charges).length === 0 ? {} : { charges }),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
          ...listedView(offer),
          // Why the search picked it (stage 9, part 3); the best rated — as the others (part 35a),
```

Стало:

```ts
          ...listedView(offer),
          // The total with the required extras, the extras, the New Year dinner (stage 10, part 41).
          ...chargesForAi(offer, charges[offer.id]),
          // Why the search picked it (stage 9, part 3); the best rated — as the others (part 35a),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      const offers = ids
        .map((id) => byId.get(id)!)
        .sort((one, other) => Number(isRegularOffer(one.raw)) - Number(isRegularOffer(other.raw)));
```

Стало:

```ts
      // Within each — by the total with the required extras (stage 10, part 41).
      const offers = await this.#byTotal(
        ids.map((id) => byId.get(id)!),
        (one) => Number(isRegularOffer(one.raw)),
      );
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    const picked = roomsList(
      combos,
      pageSize,
      agency,
      await settingOf(this.settings, 'search.priorityPlaces'),
    );
```

Стало:

```ts
    // By the total with the required extras of every room (stage 10, part 41).
    const picked = await this.#byTotal(
      roomsList(combos, pageSize, agency, await settingOf(this.settings, 'search.priorityPlaces')),
    );
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        const about = hotel.status === 'found' ? hotel : undefined;
        // The names of the airlines of its flights (stage 10, part 24: the tours that name one in
```

Стало:

```ts
        const about = hotel.status === 'found' ? hotel : undefined;
        // The required extras of every room and the total (stage 10, part 41).
        const charges = await this.#detailsCharges(offer, contents);
        // The names of the airlines of its flights (stage 10, part 24: the tours that name one in
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
            paid_extras: paidExtrasForAi(contents.extras),
```

Стало:

```ts
            // The total with the required extras of every room, the extras, the optional ones
            // apart, the New Year dinner (stage 10, part 41) — over the price of the tour above.
            ...chargesForAi(offer, charges),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
paid_extras — платные доп. услуги туроператора, которых нет в цене тура: name, group, price — за весь состав, как цена тура, price_kgs, required: true — обязательная доплата; null — в данных их нет: о них скажет менеджер.
```

Стало:

```ts
price — итог с обязательными доплатами туроператора всех номеров (tour_price — цена тура без них); required_extras — обязательные доплаты (name, date, price — за всех, by_room — по номерам), required_extras_status (none — доплат нет, unknown — туроператор не ответил), extras_other_currency, optional_extras (необязательные: только по вопросу клиента; price_with — итог с услугой), new_year_dinner — как в правилах о доплатах.
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        'Оформляет заявку на предложение, которое клиент выбрал, по его номеру (№3; подборка — list): поставщик перепроверяет цену. created — заявка есть, диалог переходит к менеджеру;
```

Стало:

```ts
        'Оформляет заявку на предложение, которое клиент выбрал, по его номеру (№3; подборка — list): поставщик перепроверяет цену. created — заявка есть, диалог переходит к менеджеру (price — цена тура, total — с обязательными доплатами: называй total);
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        const stopped = shown === undefined ? undefined : await this.#offerStopped(shown);
        if (stopped !== undefined) return stopped;
        const outcome = await this.leads.create({
```

Стало:

```ts
        const stopped = shown === undefined ? undefined : await this.#offerStopped(shown);
        if (stopped !== undefined) return stopped;
        // The required extras of the variant (stage 10, part 41): the lead's note tells the manager.
        const charges = shown === undefined ? undefined : await this.#leadCharges(shown);
        const outcome = await this.leads.create({
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
          assumedChildrenAges: input.children_ages_assumed,
          phone,
        });
```

Стало:

```ts
          assumedChildrenAges: input.children_ages_assumed,
          phone,
          ...(charges === undefined ? {} : { charges }),
        });
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
                price_kgs: formatKgs(outcome.priceKgs === null ? null : each(outcome.priceKgs)),
```

Стало:

```ts
                price_kgs: formatKgs(outcome.priceKgs === null ? null : each(outcome.priceKgs)),
                // The total with the required extras (stage 10, part 41): the price to name.
                ...(outcome.total === undefined
                  ? {}
                  : { total: formatMoney(each(outcome.total), outcome.currency) }),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        const { flightsOf, includes } = offerFacts(await this.#listFacts(listed, true));
        const airlines = listAirlines(listed, flightsOf);
        const list = offerList({
          kind: 'variants',
```

Стало:

```ts
        const { flightsOf, includes, charges } = offerFacts(await this.#listFacts(listed, true));
        const airlines = listAirlines(listed, flightsOf);
        const list = offerList({
          kind: 'variants',
          // The total with the required extras (stage 10, part 41).
          ...(Object.keys(charges).length === 0 ? {} : { charges }),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
              ...shownView(offer),
              includes: includes[offer.id] ?? null,
```

Стало:

```ts
              ...shownView(offer),
              ...chargesForAi(offer, charges[offer.id]),
              includes: includes[offer.id] ?? null,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        // The flights and what each date includes, read before the list (stage 10, part 32a).
        const { flightsOf, includes } = offerFacts(await this.#listFacts(listed, true));
        const airlines = listAirlines(listed, flightsOf);
        const listInput = {
          kind: 'hotel_dates' as const,
```

Стало:

```ts
        // The flights and what each date includes, read before the list (stage 10, part 32a).
        const { flightsOf, includes, charges } = offerFacts(await this.#listFacts(listed, true));
        const airlines = listAirlines(listed, flightsOf);
        const listInput = {
          kind: 'hotel_dates' as const,
          // The total with the required extras (stage 10, part 41).
          ...(Object.keys(charges).length === 0 ? {} : { charges }),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
              ...listedView(offer),
              // The airline of the list (stage 10, part 34c): the model names it as the customer reads it.
```

Стало:

```ts
              ...listedView(offer),
              ...chargesForAi(offer, charges[offer.id]),
              // The airline of the list (stage 10, part 34c): the model names it as the customer reads it.
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    const { flightsOf, includes } = offerFacts(await this.#listFacts(listed, true));
    const airlines = listAirlines(listed, flightsOf);
    const links =
```

Стало:

```ts
    const { flightsOf, includes, charges } = offerFacts(await this.#listFacts(listed, true));
    const airlines = listAirlines(listed, flightsOf);
    const links =
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      kind: 'hotel_dates' as const,
      offers: listed,
      links: new Map(listed.map((offer) => [offer.id, links.get(offer.id)?.hotel ?? null])),
```

Стало:

```ts
      kind: 'hotel_dates' as const,
      offers: listed,
      links: new Map(listed.map((offer) => [offer.id, links.get(offer.id)?.hotel ?? null])),
      // The total with the required extras of every room (stage 10, part 41).
      ...(Object.keys(charges).length === 0 ? {} : { charges }),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
          ...listedView(offer),
          airline: airlines[offer.id] ?? airlineOf(readOfferRaw(offer.raw).tour) ?? null,
```

Стало:

```ts
          ...listedView(offer),
          ...chargesForAi(offer, charges[offer.id]),
          airline: airlines[offer.id] ?? airlineOf(readOfferRaw(offer.raw).tour) ?? null,
```

#### Правка `apps/api/src/ai/ai-leads.ts`

Было:

```ts
import { formatMoney } from './ai-format.js';
```

Стало:

```ts
import { toCents } from '../money/money.js';
import type { OfferCharges } from '../search/offer-charges.js';
import { formatMoney } from './ai-format.js';
import { chargesNote, requiredSum } from './list-charges.js';
```

#### Правка `apps/api/src/ai/ai-leads.ts`

Было:

```ts
  phone?: string | null;
}
```

Стало:

```ts
  phone?: string | null;
  /**
   * The required extras of the offer, of every room (stage 10, part 41): the note of the lead tells
   * the manager the price of the tour, the extras and the total; none — not known.
   */
  charges?: OfferCharges;
}
```

#### Правка `apps/api/src/ai/ai-leads.ts`

Было:

```ts
      /** The same price in som for reference; null without a rate, or for a lead made before. */
      priceKgs: number | null;
    }
```

Стало:

```ts
      /** The same price in som for reference; null without a rate, or for a lead made before. */
      priceKgs: number | null;
      /** The price with the required extras (stage 10, part 41); none — none required or known. */
      total?: number;
    }
```

#### Правка `apps/api/src/ai/ai-leads.ts`

Было:

```ts
      const lines = [assumed.length === 0 ? undefined : assumedAgesNote(assumed), rooms].filter(
        (line): line is string => line !== undefined,
      );
      const note = lines.length === 0 ? undefined : lines.join('\n').slice(0, LEAD_NOTE_MAX);
      const outcome = await this.#store(request, offer, checked, note);
```

Стало:

```ts
      // The price of the tour, the required extras and the total, apart (stage 10, part 41).
      const tourPrice = checked.priceAtRecheck ?? offer.price;
      const charged =
        request.charges === undefined
          ? undefined
          : chargesNote(request.charges, tourPrice, offer.currency);
      const lines = [
        assumed.length === 0 ? undefined : assumedAgesNote(assumed),
        rooms,
        charged,
      ].filter((line): line is string => line !== undefined);
      const note = lines.length === 0 ? undefined : lines.join('\n').slice(0, LEAD_NOTE_MAX);
      const stored = await this.#store(request, offer, checked, note);
      const extra = requiredSum(request.charges);
      const outcome =
        stored.kind === 'created' && extra > 0
          ? { ...stored, total: toCents(stored.price + extra) }
          : stored;
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
- Платные доп. услуги (paid_extras) не входят в цену тура. Цену услуги называй как в price и price_kgs, с её названием, и не складывай её с ценой тура. Обязательную (required: true) назови, когда говоришь о цене тура. paid_extras null — о доп. услугах скажет менеджер.
```

Стало:

```ts
- Цена варианта price — итог с обязательными доплатами туроператора всех номеров; tour_price — цена тура без них. Называй price, а следующей строкой — из чего он сложен: цена тура и обязательные доплаты required_extras (название, дата, сумма за всех; by_room — по номерам). «Пересчитайте с гала-ужином» об обязательном ужине — это и есть price: назови одну сумму. required_extras_status: none — туроператор ответил, что обязательных доплат нет; unknown — не ответил: скажи, что об обязательных доплатах уточнит менеджер. extras_other_currency — обязательная доплата в другой валюте: назови её отдельно, к цене не прибавляй, итог уточнит менеджер. Необязательные услуги optional_extras (индивидуальный трансфер, VIP, Fast Track, смена питания) сам не предлагай и не перечисляй: называй только на прямой вопрос клиента, с ценой за всех; к цене прибавляй, только если клиент попросил, — итог в price_with. new_year_dinner (поездка через Новый год): required — обязательная доплата из required_extras; included — ужин уже в цене; optional — по желанию за доплату; unknown — в данных туроператора о нём ничего: скажи, что ужин по этому отелю уточнит менеджер, и оставь пометку note_for_manager, «ужина нет» не говори. Вопрос «входит ли гала-ужин?» по списку — ответ по new_year_dinner каждого варианта одним сообщением, без новых вызовов.
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
import { formatMoney, offerLine } from './ai-format.js';
```

Стало:

```ts
import { storedCharges } from '../search/offer-charges.js';
import { formatMoney, offerLine } from './ai-format.js';
import { chargesForContext } from './list-charges.js';
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
    const summary = toOfferSummary(offer);
    lines.push(
      same === undefined
        ? `  ${offerLine(summary, offer.index, placement)}`
        : `  ${offerLine({ ...summary, price: same.room.price, priceKgs: same.room.priceKgs }, offer.index, placement)} за номер; номеров ${same.count}, всего ${formatMoney(offer.price, offer.currency)}`,
    );
```

Стало:

```ts
    const summary = toOfferSummary(offer);
    // The total with the required extras its list read, and the New Year dinner (stage 10, part 41).
    const charged = chargesForContext(storedCharges(offer.raw));
    lines.push(
      same === undefined
        ? `  ${offerLine(summary, offer.index, placement)}${charged}`
        : `  ${offerLine({ ...summary, price: same.room.price, priceKgs: same.room.priceKgs }, offer.index, placement)} за номер; номеров ${same.count}, всего ${formatMoney(offer.price, offer.currency)}${charged}`,
    );
```

Применение: `node $T/apply-edits.mjs $P 5 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in list-charges ai-charges-tool ai-offer-details-tool prompt-additions offer-list-charges ai-tools ai-rooms-tool ai-rooms-agency ai-hotel-rooms-tool ai-hotel-search-tool ai-hotel-variants-tool ai-model-picks ai-list-flights ai-lead-ages ai-lead-phone ai-context ai-new-condition ai-first-message ai-turn-choice; do echo "== $f"; pnpm exec vitest run apps/api/src/ai/$f.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4; done
for f in offer-charges-read offer-contents offer-list-facts; do echo "== $f"; pnpm exec vitest run apps/api/src/search/$f.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4; done
for f in ai-leads ai-context ai-tools; do echo "== $f"; pnpm exec vitest run apps/api/test/$f.int-spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4; done
```

Expected: `types-ok`; все проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec prettier --check
git add -A apps docs
git commit -m "feat(ai): the price of every list, the details and the lead the total with the required extras of every room, the lists by it, the optional extras asked, the New Year dinner told; the rule of the extras replaced

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---

### Task 6: (41b) Окончательная цена расчётом брони — `OfferFinalPrice`, настройка `search.bookingCalc`, подробности и заявка

**Files:**
- Create: `apps/api/src/search/final-price.ts`, `apps/api/src/search/final-price.spec.ts`
- Modify: `packages/contracts/src/settings.ts` (`search.bookingCalc`), `packages/contracts/src/settings.spec.ts`, `apps/admin/src/i18n/ru.ts`, `apps/api/src/search/search-core.module.ts` (провайдер и экспорт), `apps/api/src/ai/list-charges.ts` (`finalForAi`, `finalPriceNote`), `apps/api/src/ai/ai-tools.ts` (`OfferFinalPrice` — последним аргументом; `get_offer_details`, `create_lead`), `apps/api/src/ai/ai-leads.ts` (`finalPrice`: строка примечания, `total` — расчёта), `apps/api/src/ai/test-chat/test-chat-tools.ts`, `apps/api/src/ai/test-chat/test-chat-runner.ts` (тестовый чат — тот же расчёт)
- Test: `apps/api/src/search/final-price.spec.ts`, `apps/api/src/ai/test-chat/test-chat-tools.spec.ts`, `apps/api/src/ai/ai-charges-tool.spec.ts`, `apps/api/src/ai/list-charges.spec.ts`, `packages/contracts/src/settings.spec.ts`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/search/final-price.spec.ts`:

```ts
import { type SettingKey, settingDefinition } from '@amin/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SuppliersService } from '../suppliers/suppliers.service.js';
import type { SupplierBookingCalc, TravelSupplier } from '../suppliers/travel-supplier.js';
import { BOOKING_CALC_WAIT_MS, OfferFinalPrice } from './final-price.js';
import type { OfferCharges } from './offer-charges.js';
import type { ChargesOffer } from './offer-contents.js';
import type { StoredOffer } from './search-store.js';

const SUPPLIER = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01';
/** The block tour of Phuket over the New Year (reference, section 15): 2 223,30 USD and 179. */
const offerOf = (n: number, fields: Partial<ChargesOffer> = {}): ChargesOffer => ({
  id: `019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f${String(n).padStart(2, '0')}`,
  supplierId: SUPPLIER,
  externalOfferId: `0x${n}`,
  currency: 'USD',
  fxRate: null,
  request: { currencyId: '2' },
  raw: { currencyId: '2' },
  checkIn: '2026-12-26',
  nights: 6,
  price: 2_223.3,
  ...fields,
});
const charges = (tour: number, total: number): OfferCharges => ({
  status: 'found',
  complete: true,
  tour,
  currency: 'USD',
  total,
  required: [],
  otherCurrency: [],
  optional: [],
  dinner: 'required',
});
const LIST = charges(2_223.3, 2_402.3);

function serviceWith(
  calc: (externalId: string, signal: AbortSignal | undefined) => Promise<SupplierBookingCalc>,
  options: { enabled?: boolean; rooms?: ChargesOffer[] } = {},
) {
  const asked: [string, string][] = [];
  const adapter = {
    capabilities: new Set(['offerContents', 'bookingCalc']),
    calcOffer: (
      query: { externalId: string; currencyId: string },
      call?: { signal?: AbortSignal },
    ) => {
      asked.push([query.externalId, query.currencyId]);
      return calc(query.externalId, call?.signal);
    },
  } as unknown as TravelSupplier;
  const suppliers = {
    findById: (id: string) => Promise.resolve(id === SUPPLIER ? { id, enabled: true } : undefined),
    adapterFor: () => adapter,
  } as unknown as Pick<SuppliersService, 'findById' | 'adapterFor'>;
  const settings = {
    get: (key: SettingKey) =>
      Promise.resolve(
        key === 'search.bookingCalc' ? (options.enabled ?? true) : settingDefinition(key).default,
      ),
  } as never;
  const store = {
    findOffer: (id: string) =>
      Promise.resolve(options.rooms?.find((one) => one.id === id) as StoredOffer | undefined),
  };
  const warned: Record<string, unknown>[] = [];
  const service = new OfferFinalPrice(
    suppliers,
    settings,
    { warn: (fields) => warned.push(fields) },
    store,
  );
  return { service, asked, warned };
}
const priced = (price: number, currency = 'USD', gdsFlight = false): SupplierBookingCalc => ({
  status: 'priced',
  price,
  currency,
  currencyId: currency === 'EUR' ? '3' : '2',
  gdsFlight,
});

describe('the final price of an offer by the price of a draft of a claim (stage 10, part 41)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('takes the price of the draft of a tour on a block of seats, in the currency of the price: 2 401,87 USD', async () => {
    const { service, asked } = serviceWith(() => Promise.resolve(priced(2_401.87)));

    expect(await service.forOffer(offerOf(1), LIST)).toEqual({
      total: 2_401.87,
      currency: 'USD',
      source: 'calc',
      listTotal: 2_402.3,
    });
    expect(asked).toEqual([['0x1', '2']]);
  });

  it('never takes the price of a draft of a scheduled flight sold apart: it has no flight — the search and the extras', async () => {
    const { service } = serviceWith(() => Promise.resolve(priced(1_151.66, 'EUR', true)));

    expect(
      await service.forOffer(offerOf(2, { currency: 'EUR', raw: { currencyId: '3' } }), {
        ...LIST,
        currency: 'EUR',
        total: 2_065.66,
      }),
    ).toEqual({
      total: 2_065.66,
      currency: 'EUR',
      source: 'sum',
      reason: 'gds',
      listTotal: 2_065.66,
    });
  });

  it('never takes a draft in another currency', async () => {
    const { service } = serviceWith(() => Promise.resolve(priced(1_263.11, 'EUR')));
    expect(await service.forOffer(offerOf(3), LIST)).toMatchObject({
      source: 'sum',
      reason: 'other_currency',
      total: 2_402.3,
    });
  });

  it('tells a supplier whose API has no booking, and a failure', async () => {
    const off = serviceWith(() => Promise.resolve({ status: 'off' }));
    expect(await off.service.forOffer(offerOf(4), LIST)).toMatchObject({
      source: 'sum',
      reason: 'off',
    });
    const failing = serviceWith(() => Promise.reject(new Error('unavailable')));
    expect(await failing.service.forOffer(offerOf(5), LIST)).toMatchObject({
      source: 'sum',
      reason: 'failed',
      total: 2_402.3,
    });
    expect(failing.warned).toHaveLength(1);
  });

  it('waits for the draft BOOKING_CALC_WAIT_MS at most, then gives it up: not received', async () => {
    vi.useFakeTimers();
    const { service } = serviceWith(
      (_id, signal) =>
        new Promise((_resolve, reject) => {
          signal?.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    );

    const final = service.forOffer(offerOf(6), LIST);
    await vi.advanceTimersByTimeAsync(BOOKING_CALC_WAIT_MS);

    expect(await final).toMatchObject({ source: 'sum', reason: 'failed' });
    expect(BOOKING_CALC_WAIT_MS).toBe(9_000);
  });

  it('prices each room of a variant of several rooms apart, and takes the sum only when every room is priced', async () => {
    const one = offerOf(7, { price: 1_000 });
    const two = offerOf(8, { price: 900 });
    const rooms = offerOf(9, {
      externalOfferId: '0x7',
      price: 1_900,
      raw: { currencyId: '2', aminRooms: [{ offerId: one.id }, { offerId: two.id }] },
    });
    const both = serviceWith((id) => Promise.resolve(priced(id === '0x7' ? 1_100 : 950)), {
      rooms: [one, two],
    });
    expect(await both.service.forOffer(rooms, charges(1_900, 2_050))).toEqual({
      total: 2_050,
      currency: 'USD',
      source: 'calc',
      listTotal: 2_050,
    });
    expect(both.asked.map(([id]) => id)).toEqual(['0x7', '0x8']);

    const half = serviceWith(
      (id) => Promise.resolve(id === '0x7' ? priced(1_100) : priced(500, 'USD', true)),
      { rooms: [one, two] },
    );
    expect(await half.service.forOffer(rooms, charges(1_900, 2_050))).toMatchObject({
      source: 'sum',
      reason: 'gds',
      total: 2_050,
    });
  });

  it('asks nothing while the setting is off, and asks a price once in ten minutes', async () => {
    const off = serviceWith(() => Promise.resolve(priced(1)), { enabled: false });
    expect(await off.service.forOffer(offerOf(10), LIST)).toMatchObject({
      source: 'sum',
      reason: 'disabled',
    });
    expect(off.asked).toHaveLength(0);

    const { service, asked } = serviceWith(() => Promise.resolve(priced(2_401.87)));
    await service.forOffer(offerOf(11), LIST);
    await service.forOffer(offerOf(11), LIST);
    expect(asked).toHaveLength(1);
  });
});
```

#### Правка `apps/api/src/ai/ai-charges-tool.spec.ts`

Было:

```ts
import type { OfferCharges } from '../search/offer-charges.js';
```

Стало:

```ts
import type { FinalPrice, OfferFinalPrice } from '../search/final-price.js';
import type { OfferCharges } from '../search/offer-charges.js';
```

#### Правка `apps/api/src/ai/ai-charges-tool.spec.ts`

Было:

```ts
function toolsWith() {
  const priced: string[] = [];
  const leads: AiLeadRequest[] = [];
```

Стало:

```ts
function toolsWith(final?: FinalPrice) {
  const priced: string[] = [];
  const leads: AiLeadRequest[] = [];
  const finalPrice: Pick<OfferFinalPrice, 'forOffer'> = {
    forOffer: (_offer, charges) =>
      Promise.resolve(
        final ?? {
          total: charges.total,
          currency: charges.currency,
          source: 'sum',
          reason: 'off',
          listTotal: charges.total,
        },
      ),
  };
```

#### Правка `apps/api/src/ai/ai-charges-tool.spec.ts`

Было:

```ts
    undefined,
    undefined,
    undefined,
    undefined,
    contents,
  );
  return { tools, priced, leads };
}
```

Стало:

```ts
    undefined,
    undefined,
    undefined,
    undefined,
    contents,
    undefined,
    finalPrice,
  );
  return { tools, priced, leads };
}
```

#### Правка `apps/api/src/ai/ai-charges-tool.spec.ts`

Было:

```ts
  it('passes the extras to the lead and names the total of it', async () => {
```

Стало:

```ts
  it('tells the new price of the draft of the supplier and why, when it is not the price of the list', async () => {
    const { tools } = toolsWith({
      total: 3_801.4,
      currency: 'EUR',
      source: 'calc',
      listTotal: 3_787.68,
    });

    const result = await tools.call('get_offer_details', '{"offer":"№1","list":null}', CONTEXT);

    expect(result.output).toMatchObject({
      price: '3 801 EUR',
      final_price: 'supplier_draft',
      price_changed_by_supplier: {
        list_price: '3 788 EUR',
        price: '3 801 EUR',
      },
    });
  });

  it('says nothing new when the draft is the price of the list to a unit, and tells a price not drafted', async () => {
    const same = await toolsWith({
      total: 3_787.6,
      currency: 'EUR',
      source: 'calc',
      listTotal: 3_787.68,
    }).tools.call('get_offer_details', '{"offer":"№1","list":null}', CONTEXT);
    expect(same.output).toMatchObject({ price: '3 788 EUR', final_price: 'supplier_draft' });
    expect(same.output).not.toHaveProperty('price_changed_by_supplier');

    const sum = await toolsWith().tools.call(
      'get_offer_details',
      '{"offer":"№1","list":null}',
      CONTEXT,
    );
    expect(sum.output).toMatchObject({ price: '3 788 EUR', final_price: 'search_and_extras' });
  });

  it('passes the extras to the lead and names the total of it', async () => {
```

#### Правка `apps/api/src/ai/ai-charges-tool.spec.ts`

Было:

```ts
    expect(leads[0]?.charges).toEqual(CHARGES);
```

Стало:

```ts
    expect(leads[0]?.charges).toEqual(CHARGES);
    // The final price goes with it (stage 10, part 41): the note tells the manager of the draft.
    expect(leads[0]?.finalPrice).toMatchObject({ source: 'sum', reason: 'off' });
```

#### Правка `apps/api/src/ai/test-chat/test-chat-tools.spec.ts`

Было:

```ts
  contents: NO_OFFER_CONTENTS,
  priority: NO_PRIORITY_HOTELS,
});
```

Стало:

```ts
  contents: NO_OFFER_CONTENTS,
  priority: NO_PRIORITY_HOTELS,
  finalPrice: NO_FINAL_PRICE,
});
```

#### Правка `apps/api/src/ai/test-chat/test-chat-tools.spec.ts`

Было:

```ts
    deps.contents,
    deps.priority,
  );
```

Стало:

```ts
    deps.contents,
    deps.priority,
    deps.finalPrice,
  );
```

#### Правка `apps/api/src/ai/test-chat/test-chat-tools.spec.ts`

Было:

```ts
import { NO_OFFER_CONTENTS } from '../../search/offer-contents.js';
```

Стало:

```ts
import { NO_FINAL_PRICE } from '../../search/final-price.js';
import { NO_OFFER_CONTENTS } from '../../search/offer-contents.js';
```

#### Правка `apps/api/src/ai/list-charges.spec.ts`

Было:

```ts
import {
  chargeName,
  chargesForAi,
  chargesForContext,
  chargesNote,
  requiredSum,
} from './list-charges.js';
```

Стало:

```ts
import {
  chargeName,
  chargesForAi,
  chargesForContext,
  chargesNote,
  finalPriceNote,
  requiredSum,
} from './list-charges.js';
```

#### Правка `apps/api/src/ai/list-charges.spec.ts`

Было:

```ts
    // No commission anywhere.
    expect(chargesNote(ROOMS, 3_437.68, 'EUR')).not.toMatch(/комисс/iu);
  });
```

Стало:

```ts
    // No commission anywhere.
    expect(chargesNote(ROOMS, 3_437.68, 'EUR')).not.toMatch(/комисс/iu);
  });

  it('tells the manager of the draft of the supplier: its price, or why the total is of the search', () => {
    const base = { currency: 'USD', listTotal: 2_402.3 };
    expect(finalPriceNote({ ...base, total: 2_401.87, source: 'calc' })).toBe(
      'Расчёт поставщика: 2 402 USD (2401.87), итог списка 2 402 USD',
    );
    expect(finalPriceNote({ ...base, total: 2_402.3, source: 'sum', reason: 'failed' })).toBe(
      'Расчёт поставщика не получен: итог по цене поиска и обязательным доплатам',
    );
    expect(finalPriceNote({ ...base, total: 2_402.3, source: 'sum', reason: 'gds' })).toBe(
      'Расчёт поставщика без перелёта (рейс GDS): итог по цене поиска и обязательным доплатам',
    );
    expect(finalPriceNote({ ...base, total: 2_402.3, source: 'sum', reason: 'off' })).toBe(
      'Расчёт поставщика недоступен (бронирование через API у него не включено): итог по цене поиска и обязательным доплатам',
    );
    expect(finalPriceNote({ ...base, total: 2_402.3, source: 'sum', reason: 'disabled' })).toBe(
      undefined,
    );
  });
```

#### Правка `packages/contracts/src/settings.spec.ts`

Было:

```ts
      'search.supplierHedgeSeconds': 7,
      'search.supplierConcurrency': 8,
```

Стало:

```ts
      'search.supplierHedgeSeconds': 7,
      'search.bookingCalc': true,
      'search.supplierConcurrency': 8,
```

#### Правка `packages/contracts/src/settings.spec.ts`

Было:

```ts
      'search.supplierHedgeSeconds': { kind: 'integer', min: 0, max: 60, unit: 'seconds' },
      'search.supplierConcurrency': { kind: 'integer', min: 1, max: 10, unit: 'count' },
```

Стало:

```ts
      'search.supplierHedgeSeconds': { kind: 'integer', min: 0, max: 60, unit: 'seconds' },
      'search.bookingCalc': { kind: 'switch' },
      'search.supplierConcurrency': { kind: 'integer', min: 1, max: 10, unit: 'count' },
```

Применение: `node $T/apply-step.mjs $P 6 1 .`, затем `node $T/apply-edits.mjs $P 6 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/src/search/final-price.spec.ts 2>&1 | grep -E "Tests |FAIL|Error" | head -4
pnpm exec vitest run apps/api/src/ai/ai-charges-tool.spec.ts apps/api/src/ai/list-charges.spec.ts 2>&1 | grep -E "Tests |FAIL|Error" | head -4
pnpm exec vitest run packages/contracts/src/settings.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4
```

Expected: нет модуля `./final-price.js`, `finalPriceNote`; настройки `search.bookingCalc` нет.

- [ ] **Step 3: Код**

#### Правка `packages/contracts/src/settings.ts`

Было:

```ts
  'search.supplierHedgeSeconds': integerSetting('search', { min: 0, max: 60, unit: 'seconds' }, 7),
```

Стало:

```ts
  'search.supplierHedgeSeconds': integerSetting('search', { min: 0, max: 60, unit: 'seconds' }, 7),
  /**
   * The final price of a variant the customer chose by the price of a draft of a claim of the
   * supplier (stage 10, part 41: SAMO's `Booking_Init`, `Booking_GetClaimInfo`, `Booking_CalcClaim`
   * — nothing is booked): on — asked in the details of a variant and at the lead; off — the price
   * of the search and the required extras, as for a supplier without it.
   */
  'search.bookingCalc': switchSetting('search', true),
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
        supplierHedgeSeconds: {
          label: 'Повтор запроса без ответа',
```

Стало:

```ts
        bookingCalc: {
          label: 'Окончательная цена расчётом брони',
          hint: 'Когда клиент выбрал вариант, бот спрашивает у поставщика расчёт черновика заявки — та же цена, что кнопка «Пересчитать» на сайте поставщика, с обязательными доплатами. Ничего не бронируется, данные туристов не передаются. Выключено — цена поиска и обязательные доплаты.',
        },
        supplierHedgeSeconds: {
          label: 'Повтор запроса без ответа',
```

Создайте `apps/api/src/search/final-price.ts`:

```ts
import { Inject, Injectable, Optional } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import { toCents } from '../money/money.js';
import { SettingsService } from '../settings/settings.service.js';
import { SupplierError } from '../suppliers/supplier-error.js';
import { SuppliersService } from '../suppliers/suppliers.service.js';
import { type OfferCharges, roomOfferIds } from './offer-charges.js';
import { type ChargesOffer, type ContentsOffer, contentsCurrencyOf } from './offer-contents.js';
import { SearchStore } from './search-store.js';

/*
 * The final price of a variant the customer chose (stage 10, part 41 — the owner, 2026-12-01: «на
 * сайте у них есть кнопка пересчитать. можно ли у нас по api узнавать окончательную прям цену?»;
 * the probe, reference, section 15): the price of a draft of a claim of each room's offer
 * (`calcOffer` of the adapter: the supplier adds the required extras itself), taken only when every
 * room's draft is of a flight on a block of seats (`is_gds_freight` false — a scheduled flight is
 * not in it) and in the currency of the price; else the price of the search and the required extras
 * (OfferCharges.total). Asked in the details of a variant and at its lead, never for a list (2–3
 * requests a room). Kept in the memory of the process FINAL_PRICE_TTL_MS. No commission is read.
 */

/** How long the draft of a room is waited for: its chain took 0.9–2.2 s at Kompas (2026-12-01). */
export const BOOKING_CALC_WAIT_MS = 9_000;
/** How long the price of a draft is used. */
export const FINAL_PRICE_TTL_MS = 10 * 60 * 1_000;
/** Prices of drafts kept at most; the oldest is forgotten first. */
const FINAL_PRICES_KEPT = 500;

/**
 * Why a room's draft was not taken: `gds` — a scheduled flight sold apart (the draft has no flight);
 * `other_currency` — another currency than the price's; `off` — the supplier's API has no booking,
 * or the adapter none; `failed` — a failure, or no answer in time; `disabled` — `search.bookingCalc`.
 */
export type FinalPriceReason = 'gds' | 'other_currency' | 'off' | 'failed' | 'disabled';

/**
 * The price the customer pays: `calc` — of the drafts of every room; `sum` — of the search and the
 * required extras (`reason` — why); `listTotal` — the total of the list, to tell a change.
 */
export interface FinalPrice {
  total: number;
  currency: string;
  source: 'calc' | 'sum';
  reason?: FinalPriceReason;
  listTotal: number;
}

/** A room's draft: its price, or why there is none. */
type RoomDraft = { price: number } | { reason: FinalPriceReason };

/** Where the service writes its line of a failure (an id and a code). PinoLogger fits it. */
export interface FinalPriceLogger {
  warn(fields: Record<string, unknown>, message: string): void;
}

/** No final price: what the tools get where there is no service (tests) — the list's total. */
export const NO_FINAL_PRICE: Pick<OfferFinalPrice, 'forOffer'> = {
  forOffer: (_offer, charges) =>
    Promise.resolve({
      total: charges.total,
      currency: charges.currency,
      source: 'sum',
      reason: 'off',
      listTotal: charges.total,
    }),
};

@Injectable()
export class OfferFinalPrice {
  /** The drafts of the prices, by the supplier, the id of the price and its currency. */
  readonly #kept = new Map<string, { until: number; value: number }>();

  constructor(
    @Inject(SuppliersService)
    private readonly suppliers: Pick<SuppliersService, 'findById' | 'adapterFor'>,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
    @InjectPinoLogger(OfferFinalPrice.name) private readonly logger: FinalPriceLogger,
    @Optional()
    @Inject(SearchStore)
    private readonly store?: Pick<SearchStore, 'findOffer'>,
  ) {}

  /**
   * The final price of `offer` whose list total is `charges.total`: the drafts of every room, all
   * at once, each waited BOOKING_CALC_WAIT_MS at most; any room not taken — the list's total.
   */
  async forOffer(offer: ChargesOffer, charges: OfferCharges): Promise<FinalPrice> {
    const sum = (reason: FinalPriceReason): FinalPrice => ({
      total: charges.total,
      currency: charges.currency,
      source: 'sum',
      reason,
      listTotal: charges.total,
    });
    if (!(await this.settings.get('search.bookingCalc'))) return sum('disabled');
    const ids = roomOfferIds(offer.raw);
    const rooms: (ContentsOffer | undefined)[] =
      ids === undefined
        ? [offer]
        : await Promise.all(
            ids.map(async (id) => this.store?.findOffer(id).catch(() => undefined)),
          );
    const drafts = await Promise.all(
      rooms.map((room): Promise<RoomDraft> =>
        room === undefined ? Promise.resolve({ reason: 'failed' }) : this.#draftOf(room),
      ),
    );
    const missing = drafts.find((draft) => 'reason' in draft);
    if (missing !== undefined && 'reason' in missing) return sum(missing.reason);
    const total = drafts.reduce(
      (all, draft) => toCents(all + ('price' in draft ? draft.price : 0)),
      0,
    );
    return { total, currency: charges.currency, source: 'calc', listTotal: charges.total };
  }

  /** The draft of one room's offer: kept, else asked within BOOKING_CALC_WAIT_MS; never throws. */
  async #draftOf(room: ContentsOffer): Promise<RoomDraft> {
    const currencyId = contentsCurrencyOf(room);
    if (currencyId === undefined) return { reason: 'other_currency' };
    const key = JSON.stringify([room.supplierId, room.externalOfferId, currencyId]);
    const kept = this.#kept.get(key);
    if (kept !== undefined && kept.until > Date.now()) return { price: kept.value };
    const late = new AbortController();
    const timer = setTimeout(() => {
      late.abort(new Error('the draft was not priced in time'));
    }, BOOKING_CALC_WAIT_MS);
    try {
      const supplier = await this.suppliers.findById(room.supplierId);
      const adapter = supplier?.enabled === true ? this.suppliers.adapterFor(supplier) : undefined;
      if (adapter?.calcOffer === undefined || !adapter.capabilities.has('bookingCalc')) {
        return { reason: 'off' };
      }
      const said = await adapter.calcOffer(
        { externalId: room.externalOfferId, currencyId },
        { signal: late.signal },
      );
      if (said.status === 'off') return { reason: 'off' };
      if (said.gdsFlight) return { reason: 'gds' };
      if (said.currency !== room.currency.trim().toUpperCase()) return { reason: 'other_currency' };
      this.#keep(key, said.price);
      return { price: said.price };
    } catch (error) {
      this.logger.warn(
        {
          offerId: room.id,
          code: late.signal.aborted
            ? 'timeout'
            : error instanceof SupplierError
              ? error.code
              : 'internal',
        },
        'the draft of the offer was not priced',
      );
      return { reason: 'failed' };
    } finally {
      clearTimeout(timer);
    }
  }

  #keep(key: string, price: number): void {
    this.#kept.delete(key);
    if (this.#kept.size >= FINAL_PRICES_KEPT) {
      const [oldest] = this.#kept.keys();
      if (oldest !== undefined) this.#kept.delete(oldest);
    }
    this.#kept.set(key, { until: Date.now() + FINAL_PRICE_TTL_MS, value: price });
  }
}
```

#### Правка `apps/api/src/search/search-core.module.ts`

Было:

```ts
import { OfferContents } from './offer-contents.js';
```

Стало:

```ts
import { OfferFinalPrice } from './final-price.js';
import { OfferContents } from './offer-contents.js';
```

#### Правка `apps/api/src/search/search-core.module.ts`

Было:

```ts
    OfferContents,
    PriorityHotels,
    OfferStudy,
```

Стало:

```ts
    OfferContents,
    // The final price by the draft of a claim (stage 10, part 41): `get_offer_details`, the lead.
    OfferFinalPrice,
    PriorityHotels,
    OfferStudy,
```

#### Правка `apps/api/src/search/search-core.module.ts`

Было:

```ts
    OfferContents,
    HotelsModule,
```

Стало:

```ts
    OfferContents,
    OfferFinalPrice,
    HotelsModule,
```

#### Правка `apps/api/src/ai/list-charges.ts`

Было:

```ts
/** The New Year dinner in the words of «Сведения хода». */
```

Стало:

```ts
/** The words of the reason of a price not of the draft, for the manager (stage 10, part 41). */
const FINAL_REASONS: Readonly<Record<Exclude<FinalPriceReason, 'disabled'>, string>> = {
  failed: 'Расчёт поставщика не получен',
  gds: 'Расчёт поставщика без перелёта (рейс GDS)',
  off: 'Расчёт поставщика недоступен (бронирование через API у него не включено)',
  other_currency: 'Расчёт поставщика в другой валюте',
};

/**
 * What the model reads of the final price (stage 10, part 41): `final_price` — `supplier_draft`
 * (the supplier priced the draft of the claim) or `search_and_extras`; a draft whose price, in
 * whole units, is not the price of the list — `price` the new one and `price_changed_by_supplier`
 * (was, is, why), told as a price changed at a recheck. Rooms alike — of one room.
 */
export function finalForAi(
  offer: { currency: string; fxRate: number | null; raw: unknown },
  final: FinalPrice,
): Record<string, unknown> {
  const same = sameRoomsOf(offer.raw);
  const one = (amount: number): number =>
    same === undefined ? amount : perRoom(amount, same.count);
  const price = formatMoney(one(final.total), offer.currency);
  const listed = formatMoney(one(final.listTotal), offer.currency);
  if (final.source !== 'calc' || price === listed) {
    return { final_price: final.source === 'calc' ? 'supplier_draft' : 'search_and_extras' };
  }
  return {
    price,
    price_kgs: offer.fxRate === null ? null : formatKgs(kgsPriceOf(one(final.total), offer.fxRate)),
    ...(same === undefined ? {} : { total_all_rooms: formatMoney(final.total, offer.currency) }),
    final_price: 'supplier_draft',
    price_changed_by_supplier: {
      list_price: listed,
      price,
      reason: 'туроператор пересчитал заявку с обязательными доплатами',
      message:
        'Цена изменилась по расчёту туроператора: назови клиенту новую цену price и причину, как при изменении цены на перепроверке; прежнюю цену больше не называй.',
    },
  };
}

/**
 * The line of the note of a lead of the final price (stage 10, part 41): the draft's price and the
 * list's total, or why the total is of the search (no answer in time — «расчёт поставщика не
 * получен»); none while the setting is off.
 */
export function finalPriceNote(final: FinalPrice): string | undefined {
  if (final.source === 'calc') {
    return `Расчёт поставщика: ${formatMoney(final.total, final.currency)} (${final.total}), итог списка ${formatMoney(final.listTotal, final.currency)}`;
  }
  if (final.reason === undefined || final.reason === 'disabled') return undefined;
  return `${FINAL_REASONS[final.reason]}: итог по цене поиска и обязательным доплатам`;
}

/** The New Year dinner in the words of «Сведения хода». */
```

#### Правка `apps/api/src/ai/list-charges.ts`

Было:

```ts
import { toCents } from '../money/money.js';
```

Стало:

```ts
import { toCents } from '../money/money.js';
import type { FinalPrice, FinalPriceReason } from '../search/final-price.js';
```

#### Правка `apps/api/src/ai/ai-leads.ts`

Было:

```ts
  charges?: OfferCharges;
}
```

Стало:

```ts
  charges?: OfferCharges;
  /**
   * The final price of the variant (stage 10, part 41: the draft of the supplier, or the search and
   * the extras, and why): a line of the note; the draft's price is the total of the lead.
   */
  finalPrice?: FinalPrice;
}
```

#### Правка `apps/api/src/ai/ai-leads.ts`

Было:

```ts
import type { OfferCharges } from '../search/offer-charges.js';
```

Стало:

```ts
import type { FinalPrice } from '../search/final-price.js';
import type { OfferCharges } from '../search/offer-charges.js';
```

#### Правка `apps/api/src/ai/ai-leads.ts`

Было:

```ts
import { chargesNote, requiredSum } from './list-charges.js';
```

Стало:

```ts
import { chargesNote, finalPriceNote, requiredSum } from './list-charges.js';
```

#### Правка `apps/api/src/ai/ai-leads.ts`

Было:

```ts
      const lines = [
        assumed.length === 0 ? undefined : assumedAgesNote(assumed),
        rooms,
        charged,
      ].filter((line): line is string => line !== undefined);
```

Стало:

```ts
      const lines = [
        assumed.length === 0 ? undefined : assumedAgesNote(assumed),
        rooms,
        charged,
        request.finalPrice === undefined ? undefined : finalPriceNote(request.finalPrice),
      ].filter((line): line is string => line !== undefined);
```

#### Правка `apps/api/src/ai/ai-leads.ts`

Было:

```ts
      const outcome =
        stored.kind === 'created' && extra > 0
          ? { ...stored, total: toCents(stored.price + extra) }
          : stored;
```

Стало:

```ts
      // The draft of the supplier, when it priced every room, is the total (stage 10, part 41).
      const drafted = request.finalPrice?.source === 'calc' ? request.finalPrice.total : undefined;
      const outcome =
        stored.kind === 'created' && (drafted !== undefined || extra > 0)
          ? { ...stored, total: drafted ?? toCents(stored.price + extra) }
          : stored;
```

#### Правка `apps/api/src/ai/test-chat/test-chat-tools.ts`

Было:

```ts
  priority: NonNullable<ToolArgs[14]>;
}
```

Стало:

```ts
  priority: NonNullable<ToolArgs[14]>;
  /** The final price by the draft of a claim (stage 10, part 41). */
  finalPrice: NonNullable<ToolArgs[15]>;
}
```

#### Правка `apps/api/src/ai/test-chat/test-chat-tools.ts`

Было:

```ts
    deps.contents,
    deps.priority,
  );
}
```

Стало:

```ts
    deps.contents,
    deps.priority,
    deps.finalPrice,
  );
}
```

#### Правка `apps/api/src/ai/test-chat/test-chat-runner.ts`

Было:

```ts
import { NO_OFFER_CONTENTS, OfferContents } from '../../search/offer-contents.js';
```

Стало:

```ts
import { NO_FINAL_PRICE, OfferFinalPrice } from '../../search/final-price.js';
import { NO_OFFER_CONTENTS, OfferContents } from '../../search/offer-contents.js';
```

#### Правка `apps/api/src/ai/test-chat/test-chat-runner.ts`

Было:

```ts
    private readonly priority: TurnToolDeps['priority'] = NO_PRIORITY_HOTELS,
  ) {}
```

Стало:

```ts
    private readonly priority: TurnToolDeps['priority'] = NO_PRIORITY_HOTELS,
    /** The final price by the draft of a claim (stage 10, part 41): the worker's own. */
    @Inject(OfferFinalPrice)
    private readonly finalPrice: TurnToolDeps['finalPrice'] = NO_FINAL_PRICE,
  ) {}
```

#### Правка `apps/api/src/ai/test-chat/test-chat-runner.ts`

Было:

```ts
        priority: this.priority,
      },
```

Стало:

```ts
        priority: this.priority,
        finalPrice: this.finalPrice,
      },
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
import { offerCharges, type OfferCharges, storedCharges } from '../search/offer-charges.js';
```

Стало:

```ts
import { NO_FINAL_PRICE, OfferFinalPrice } from '../search/final-price.js';
import { offerCharges, type OfferCharges, storedCharges } from '../search/offer-charges.js';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
import { chargesForAi } from './list-charges.js';
```

Стало:

```ts
import { chargesForAi, finalForAi } from './list-charges.js';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    @Inject(PriorityHotels)
    private readonly priority: Pick<PriorityHotels, 'noteFor'> = NO_PRIORITY_HOTELS,
  ) {
```

Стало:

```ts
    @Inject(PriorityHotels)
    private readonly priority: Pick<PriorityHotels, 'noteFor'> = NO_PRIORITY_HOTELS,
    // The final price by the draft of a claim (stage 10, part 41); none — the list's total.
    @Inject(OfferFinalPrice)
    private readonly finalPrice: Pick<OfferFinalPrice, 'forOffer'> = NO_FINAL_PRICE,
  ) {
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        // The required extras of every room and the total (stage 10, part 41).
        const charges = await this.#detailsCharges(offer, contents);
```

Стало:

```ts
        // The required extras of every room and the total (stage 10, part 41); the final price —
        // the draft of the supplier, else the search and the extras.
        const charges = await this.#detailsCharges(offer, contents);
        const final = await this.finalPrice.forOffer(offer, charges);
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
            // The total with the required extras of every room, the extras, the optional ones
            // apart, the New Year dinner (stage 10, part 41) — over the price of the tour above.
            ...chargesForAi(offer, charges),
```

Стало:

```ts
            // The total with the required extras of every room, the extras, the optional ones
            // apart, the New Year dinner (stage 10, part 41) — over the price of the tour above;
            // the draft of the supplier over it, when it priced another one.
            ...chargesForAi(offer, charges),
            ...finalForAi(offer, final),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        const charges = shown === undefined ? undefined : await this.#leadCharges(shown);
```

Стало:

```ts
        const charges = shown === undefined ? undefined : await this.#leadCharges(shown);
        // The final price of the lead (stage 10, part 41): the draft of the supplier, or why not.
        const finalPrice =
          shown === undefined || charges === undefined
            ? undefined
            : await this.finalPrice.forOffer(shown, charges);
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
          ...(charges === undefined ? {} : { charges }),
        });
```

Стало:

```ts
          ...(charges === undefined ? {} : { charges }),
          ...(finalPrice === undefined ? {} : { finalPrice }),
        });
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
new_year_dinner — как в правилах о доплатах.
```

Стало:

```ts
new_year_dinner — как в правилах о доплатах. final_price: supplier_draft — цену посчитал туроператор расчётом заявки, search_and_extras — цена поиска и обязательные доплаты; price_changed_by_supplier — туроператор пересчитал цену: назови новую price и причину, как при изменении цены на перепроверке.
```

Применение: `node $T/apply-step.mjs $P 6 3 .`, затем `node $T/apply-edits.mjs $P 6 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/contracts exec tsc --noEmit -p tsconfig.json && pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && pnpm --filter @amin/admin exec tsc --noEmit -p tsconfig.json && echo types-ok
pnpm exec vitest run packages/contracts/src/settings.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4
for f in src/search/final-price src/ai/ai-charges-tool src/ai/list-charges src/ai/ai-offer-details-tool src/ai/ai-lead-ages src/ai/ai-lead-phone src/ai/test-chat/test-chat-tools src/settings/settings.service src/settings/setting-text; do echo "== $f"; pnpm exec vitest run apps/api/$f.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4; done
pnpm exec vitest run apps/admin/src/pages/settings-page.spec.tsx 2>&1 | grep -E "Tests |FAIL" | head -4
for f in ai-leads settings-api settings-service test-chat-runner; do echo "== $f"; pnpm exec vitest run apps/api/test/$f.int-spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4; done
```

Expected: `types-ok`; все проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
(git diff --name-only HEAD -- '*.ts' '*.tsx'; git ls-files --others --exclude-standard -- '*.ts' '*.tsx') | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only HEAD -- '*.ts' '*.tsx'; git ls-files --others --exclude-standard -- '*.ts' '*.tsx') | xargs pnpm exec prettier --check
git add -A apps packages docs
git commit -m "feat(ai): the final price of a variant chosen by the draft of a claim of the supplier, taken only on a block flight in the currency of the price, else the search and the required extras; the setting search.bookingCalc; the lead tells the manager «расчёт поставщика не получен»

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---

### Task 7: Тексты `system.sales` — миграция 0081 (доплаты, необязательные услуги, новогодний ужин)

**Files:**
- Create: `apps/api/drizzle/0081_sales_extras.sql`, `apps/api/drizzle/meta/0081_snapshot.json` (копия `0080_snapshot.json` с новыми `id`/`prevId`), `apps/api/src/ai/prompt-additions-extras.spec.ts`
- Modify: `apps/api/drizzle/meta/_journal.json`, `apps/api/src/ai/prompt-additions.ts` (`SALES_EXTRAS_LINES`, `SALES_EXTRAS`), `apps/api/test/migrate.int-spec.ts`; версии `system.sales` и счётчики миграций — `migrate`, `prompts-store`, `prompts-api`, `ai-context`, `ai-tables`, `deals-transfer`, `hotel-tables`; `hotel-text-migration` (текст продаж после повторного прогона)

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/ai/prompt-additions-extras.spec.ts`:

```ts
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SALES_ADDITION, SALES_EXTRAS, SALES_EXTRAS_LINES } from './prompt-additions.js';

const MIGRATION_0081 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0081_sales_extras.sql'),
  'utf8',
);
/** The texts of a migration between `$prompt$`, in their order. */
const quotedIn = (sql: string) =>
  [...sql.matchAll(/\$prompt\$([\s\S]*?)\$prompt\$/g)].map((one) => one[1]);
const firstLine = (text: string) => text.split('\n')[0]!;

describe('the extras of the sales: the total, the optional ones asked, the New Year dinner (stage 10, part 41)', () => {
  it('is the text of migration 0081, word for word: a line changed, the block added to the active text once', () => {
    expect(quotedIn(MIGRATION_0081)).toEqual([
      ...SALES_EXTRAS_LINES.flat(),
      firstLine(SALES_EXTRAS),
      SALES_EXTRAS,
    ]);
    expect(MIGRATION_0081).toContain(`WHERE "key" = 'system.sales' AND "active"`);
  });

  it('replaces the line of 0058 that offered the extras «к месту»', () => {
    const [[was, now]] = SALES_EXTRAS_LINES as [[string, string]];
    // Migration 0064 wrote the short hyphen at the start of the lines of the active text.
    expect(SALES_ADDITION.split('\n')).toContain(was.replace(/^- /u, '— '));
    expect(was).toContain('предложи одну-две к месту');
    expect(now).toContain('сам не предлагай');
    expect(now).toContain('Об обязательных доплатах говори всегда');
    expect(now.slice(0, 2)).toBe(was.slice(0, 2));
  });

  it('tells the total and what it is made of, the sum asked, the dinner not known', () => {
    for (const words of [
      'Цена клиенту - окончательная, со всеми обязательными расходами',
      'следующей строкой',
      'назови итог одной суммой',
      '«считайте её непроверенной»',
      'new_year_dinner unknown',
      'note_for_manager',
      '«ужина нет» не говори',
    ]) {
      expect([words, SALES_EXTRAS.includes(words)]).toEqual([words, true]);
    }
  });

  it('writes the texts with short hyphens, the block a line a point', () => {
    expect(SALES_EXTRAS).not.toMatch(/[—–]/u);
    expect(SALES_EXTRAS_LINES[0]![1]).not.toMatch(/[—–]/u);
    expect(firstLine(SALES_EXTRAS)).toMatch(/\(дополнение к правилам выше\)\.$/u);
  });
});
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    expect(await stored()).toEqual([{ value: 120 }]);
    expect(await history()).toHaveLength(1);
  });
});
```

Стало:

```ts
    expect(await stored()).toEqual([{ value: 120 }]);
    expect(await history()).toHaveLength(1);
  });

  it('tells the total, the extras always, the optional ones asked, the dinner not known: 0081 run again changes nothing, an owner’s text gets the block (stage 10, part 41)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0080_search_request_time');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    const active = () =>
      query<{ key: string; version: number; content: string }>(
        url,
        'SELECT key, version, content FROM prompts WHERE active ORDER BY key',
      );
    const sales = () =>
      query<{ version: number; active: boolean; content: string }>(
        url,
        "SELECT version, active, content FROM prompts WHERE key = 'system.sales' ORDER BY version",
      );
    const of0080 = await active();
    const salesOf0080 = of0080.find((row) => row.key === 'system.sales')!.content;
    for (const [was] of SALES_EXTRAS_LINES) {
      expect([was, salesOf0080.includes(was)]).toEqual([was, true]);
    }

    const upTo0081 = await migrationsUpTo('0081_sales_extras');
    try {
      expect(await runMigrations(url, { migrationsFolder: upTo0081.folder })).toEqual({
        applied: 1,
      });
    } finally {
      await upTo0081.remove();
    }

    expect(await active()).toEqual(
      of0080.map((row) =>
        row.key === 'system.sales'
          ? {
              ...row,
              version: row.version + 1,
              content: `${SALES_EXTRAS_LINES.reduce((text, [was, now]) => text.replace(was, now), row.content)}\n\n${SALES_EXTRAS}`,
            }
          : row,
      ),
    );
    const text = (await active()).find((row) => row.key === 'system.sales')!.content;
    expect(text).not.toContain('предложи одну-две к месту');

    const sql = await readFile(join(MIGRATIONS_FOLDER, '0081_sales_extras.sql'), 'utf8');
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      const run0081 = async () => {
        for (const statement of sql.split('--> statement-breakpoint')) {
          await client.query(statement);
        }
      };
      // Run again: nothing new.
      const once = await sales();
      await run0081();
      expect(await sales()).toEqual(once);
      // An administrator's text without the line: the block, once.
      await client.query("UPDATE prompts SET active = false WHERE key = 'system.sales'");
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.sales', 40, 'Свои правила продаж.', true)",
      );
      await run0081();
      await run0081();
    } finally {
      await client.end();
    }
    expect((await sales()).filter((row) => row.active)).toEqual([
      { version: 41, active: true, content: `Свои правила продаж.\n\n${SALES_EXTRAS}` },
    ]);
  });

  it('leaves a text the block would make longer than 20 000 characters as it is: the deploy never fails for it (stage 10, part 41)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0080_search_request_time');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    const long = `Свои правила продаж.\n${'Строка правил. '.repeat(1_300)}`;
    await query(url, "UPDATE prompts SET active = false WHERE key = 'system.sales'");
    await query(
      url,
      `INSERT INTO prompts (key, version, content, active) VALUES ('system.sales', 40, '${long}', true)`,
    );

    const upTo0081 = await migrationsUpTo('0081_sales_extras');
    try {
      expect(await runMigrations(url, { migrationsFolder: upTo0081.folder })).toEqual({
        applied: 1,
      });
    } finally {
      await upTo0081.remove();
    }

    expect(
      await query<{ version: number; content: string }>(
        url,
        "SELECT version, content FROM prompts WHERE key = 'system.sales' AND active",
      ),
    ).toEqual([{ version: 40, content: long }]);
  });
});
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
  SALES_DATES_SHORT,
```

Стало:

```ts
  SALES_DATES_SHORT,
  SALES_EXTRAS,
  SALES_EXTRAS_LINES,
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      // Migration 0079 (stage 10, part 39): the question, the lead, the advice, the pause.
      { key: 'system.sales', version: 17, active: true },
```

Стало:

```ts
      // Migration 0079 (stage 10, part 39): the question, the lead, the advice, the pause.
      { key: 'system.sales', version: 17, active: false },
      // Migration 0081 (stage 10, part 41): the total with the extras, the optional ones asked.
      { key: 'system.sales', version: 18, active: true },
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    const manner = all.pop()!;
    expect(manner).toMatchObject({ version: 21, active: true });
```

Стало:

```ts
    // 0081 (part 41): that text, the line of the extras changed, and the block of the extras.
    const extras = all.pop()!;
    expect(extras).toMatchObject({ version: 22, active: true });
    expect(extras.content).toBe(
      `${SALES_EXTRAS_LINES.reduce((text, [was, now]) => text.replace(was, now), all.at(-1)!.content)}\n\n${SALES_EXTRAS}`,
    );
    const manner = all.pop()!;
    expect(manner).toMatchObject({ version: 21, active: false });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      // 0079 (stage 10, part 39).
      'system.sales 17 true',
```

Стало:

```ts
      // 0079 (stage 10, part 39).
      'system.sales 17 false',
      // 0081 (stage 10, part 41).
      'system.sales 18 true',
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
          // fifteenth; 0075 (part 35b): the sixteenth.
          'system.sales': 17,
```

Стало:

```ts
          // fifteenth; 0075 (part 35b): the sixteenth; 0079 (part 39): the seventeenth; 0081
          // (part 41): the eighteenth.
          'system.sales': 18,
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
      { version: 1, active: false },
    ]);
    expect(await versionsOf('system.sales')).toEqual([
      // Migration 0079 (stage 10, part 39).
      { version: 17, active: true },
```

Стало:

```ts
      { version: 1, active: false },
    ]);
    expect(await versionsOf('system.sales')).toEqual([
      // Migration 0081 (stage 10, part 41).
      { version: 18, active: true },
      // Migration 0079 (stage 10, part 39).
      { version: 17, active: false },
```

#### Правка `apps/api/test/prompts-api.int-spec.ts`

Было:

```ts
      Array.from({ length: PROMPT_VERSIONS_PAGE_SIZE }, (_, index) => 37 - index),
```

Стало:

```ts
      // 0081 (stage 10, part 41): the eighteenth version of the migrations.
      Array.from({ length: PROMPT_VERSIONS_PAGE_SIZE }, (_, index) => 38 - index),
```

#### Правка `apps/api/test/prompts-api.int-spec.ts`

Было:

```ts
    expect(first.nextBefore).toBe(18);
```

Стало:

```ts
    expect(first.nextBefore).toBe(19);
```

#### Правка `apps/api/test/prompts-api.int-spec.ts`

Было:

```ts
    expect(second).toEqual({
      versions: [
        expect.objectContaining({ version: 17, active: false }),
```

Стало:

```ts
    expect(second).toEqual({
      versions: [
        expect.objectContaining({ version: 18, active: false }),
        expect.objectContaining({ version: 17, active: false }),
```

#### Правка `apps/api/test/ai-context.int-spec.ts`

Было:

```ts
      // 0075 (part 35b).
      'system.sales': 17,
```

Стало:

```ts
      // 0075 (part 35b), 0079 (part 39), 0081 (part 41).
      'system.sales': 18,
```

#### Правка `apps/api/test/ai-tables.int-spec.ts`

Было:

```ts
              // the fifteenth; 0075 (part 35b): the sixteenth.
              'system.sales': 17,
```

Стало:

```ts
              // the fifteenth; 0075 (part 35b): the sixteenth; 0079 (part 39): the seventeenth;
              // 0081 (part 41): the eighteenth.
              'system.sales': 18,
```

#### Правка `apps/api/test/hotel-text-migration.int-spec.ts`

Было:

```ts
  /** A second run of the migration over the rows the test wrote. */
  const runAgain = async () => {
    const reopened = await reopenMigrationsFrom(client, '0047_hotel_text');
    expect(await runMigrations(url)).toEqual({ applied: reopened });
  };
```

Стало:

```ts
  /**
   * A second run of the migration over the rows the test wrote. The text of the sales is put back
   * after it (stage 10, part 41): run again, 0061 adds its block once more (its first line has the
   * short hyphen of 0064 since), and four runs came over the 20 000 characters of a prompt.
   */
  const runAgain = async () => {
    const { rows } = await client.query<{ version: number }>(
      "SELECT max(version) AS version FROM prompts WHERE key = 'system.sales'",
    );
    const last = rows[0]!.version;
    const reopened = await reopenMigrationsFrom(client, '0047_hotel_text');
    expect(await runMigrations(url)).toEqual({ applied: reopened });
    await client.query("DELETE FROM prompts WHERE key = 'system.sales' AND version > $1", [last]);
    await client.query("UPDATE prompts SET active = (version = $1) WHERE key = 'system.sales'", [
      last,
    ]);
  };
```

Счётчики миграций (0081 — 82-я миграция) — командой; версии `system.sales` в тестах, которые применяют все миграции, — правками ниже (найдены по падениям шага 4):

```bash
sed -i '' \
  -e "s/{ count: '81' }/{ count: '82' }/" \
  -e 's/{ applied: 81 }/{ applied: 82 }/' \
  -e 's/part 39: 0079; part 40: 0080\.$/part 39: 0079; part 40: 0080; part 41: 0081./' \
  -e 's/toEqual({ applied: 30 })/toEqual({ applied: 31 })/' \
  -e 's/toEqual({ applied: 27 })/toEqual({ applied: 28 })/' \
  -e 's/toEqual({ applied: 26 })/toEqual({ applied: 27 })/' \
  -e 's/toEqual({ applied: 21 })/toEqual({ applied: 22 })/' \
  -e 's/toEqual({ applied: 19 })/toEqual({ applied: 20 })/' \
  apps/api/test/migrate.int-spec.ts
sed -i '' \
  -e 's/part 39: 0079; part 40: 0080\.$/part 39: 0079; part 40: 0080; part 41: 0081./' \
  -e 's/toEqual({ applied: 35 })/toEqual({ applied: 36 })/' \
  apps/api/test/deals-transfer.int-spec.ts
sed -i '' \
  -e 's/part 40: the time of a request (0080)\.$/part 40: the time of a request (0080); part 41: the extras of the sales (0081)./' \
  -e 's/toBe(41);/toBe(42);/' \
  -e 's/{ applied: 41 }/{ applied: 42 }/' \
  apps/api/test/hotel-tables.int-spec.ts
grep -c "count: '82'" apps/api/test/migrate.int-spec.ts; grep -c "part 41: 0081" apps/api/test/migrate.int-spec.ts apps/api/test/deals-transfer.int-spec.ts; grep -c "(0081)" apps/api/test/hotel-tables.int-spec.ts
```

Expected: `4`; `6`, `1`; `1`.

Применение: `node $T/apply-step.mjs $P 7 1 .`, `node $T/apply-edits.mjs $P 7 . 1`, затем команды счётчиков.

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/src/ai/prompt-additions-extras.spec.ts 2>&1 | grep -E "Tests |FAIL|Error" | head -4
pnpm exec vitest run apps/api/test/migrate.int-spec.ts -t "stage 10, part 41" 2>&1 | grep -E "Tests |FAIL|Error" | head -4
```

Expected: нет файла `0081_sales_extras.sql` (`ENOENT`); нет миграции 0081.

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/prompt-additions.ts`

Было:

```ts
- Не извиняйся за прошлый ответ и не называй его ошибкой, если ошибки в нём не было: клиент переспрашивает - спокойно подтверди или уточни.`;
```

Стало:

```ts
- Не извиняйся за прошлый ответ и не называй его ошибкой, если ошибки в нём не было: клиент переспрашивает - спокойно подтверди или уточни.`;

/**
 * What migration 0081 replaces in the active `system.sales` (stage 10, part 41; the owner,
 * 2026-12-01: «необязательные платные услуги бот не предлагает», «об обязательных доплатах бот
 * оповещает всегда»), [what was, what it is now]: the line of 0058 (SALES_ADDITION) that offered
 * the extras «к месту». The texts of the migration, word for word (prompt-additions-extras.spec.ts).
 */
export const SALES_EXTRAS_LINES: readonly (readonly [string, string])[] = [
  [
    '- Платные доп. услуги не перечисляй списком и не предлагай в каждом ответе: предложи одну-две к месту или когда клиент спросит.',
    '- Необязательные платные услуги (трансфер, VIP, Fast Track, смена питания) сам не предлагай: только на прямой вопрос клиента, с ценой. Об обязательных доплатах говори всегда.',
  ],
];

/**
 * The block migration 0081 adds to the end of the active `system.sales` (stage 10, part 41; the
 * dialogue of 30.11: «считайте её непроверенной» of the gala dinner, no total; the owner,
 * 2026-12-01: «давать окончательные цены со всеми обяз. расходами»): the total named and what it
 * is made of; the required extras always; the optional ones only asked; the sum asked one sum; a
 * New Year dinner not known — the manager, a note, never «нет»; the dinner of the list in one
 * message. Only when the text has not its first line.
 */
export const SALES_EXTRAS = `Цена с доплатами и новогодний ужин (дополнение к правилам выше).
- Цена клиенту - окончательная, со всеми обязательными расходами: называй итог price, а из чего он сложен - следующей строкой.
- Просят посчитать с обязательной доплатой («пересчитайте с гала-ужином») - назови итог одной суммой, без «считайте её непроверенной».
- Поездка через Новый год, а об ужине ничего (new_year_dinner unknown) - ужин по этому отелю уточнит менеджер, оставь пометку note_for_manager; «ужина нет» не говори.`;
```

Создайте `apps/api/drizzle/0081_sales_extras.sql`:

```sql
-- By hand (stage 10, part 41; the dialogue of 30.11 - the gala dinner of Innvista told «считайте
-- её непроверенной», no total; the owner, 2026-12-01 - the optional extras not offered, the
-- required ones always told, the final price): a new version of the ACTIVE `system.sales`
-- (src/ai/prompt-additions.ts: SALES_EXTRAS_LINES, SALES_EXTRAS - the same texts, a test compares
-- them): the line of 0058 of the extras replaced, the block «Цена с доплатами и новогодний ужин»
-- added at its end only while the text has not its first line. An administrator's text without the
-- line gets the block alone; the same text as the active one (the migration run again) - nothing
-- changes; else the active version off (the partial unique index of one active version allows no
-- moment with two) and the copy the next version, active. The version before stays in the history.
-- No change of the schema.
CREATE TEMPORARY TABLE "prompts_0081" AS
SELECT replace("content",
  $prompt$- Платные доп. услуги не перечисляй списком и не предлагай в каждом ответе: предложи одну-две к месту или когда клиент спросит.$prompt$,
  $prompt$- Необязательные платные услуги (трансфер, VIP, Fast Track, смена питания) сам не предлагай: только на прямой вопрос клиента, с ценой. Об обязательных доплатах говори всегда.$prompt$)
  || CASE WHEN position($prompt$Цена с доплатами и новогодний ужин (дополнение к правилам выше).$prompt$ IN "content") = 0
    THEN E'\n\n' || $prompt$Цена с доплатами и новогодний ужин (дополнение к правилам выше).
- Цена клиенту - окончательная, со всеми обязательными расходами: называй итог price, а из чего он сложен - следующей строкой.
- Просят посчитать с обязательной доплатой («пересчитайте с гала-ужином») - назови итог одной суммой, без «считайте её непроверенной».
- Поездка через Новый год, а об ужине ничего (new_year_dinner unknown) - ужин по этому отелю уточнит менеджер, оставь пометку note_for_manager; «ужина нет» не говори.$prompt$
    ELSE '' END AS "content"
FROM "prompts"
WHERE "key" = 'system.sales' AND "active";--> statement-breakpoint
DELETE FROM "prompts_0081"
WHERE "content" = (SELECT "content" FROM "prompts" WHERE "key" = 'system.sales' AND "active");--> statement-breakpoint
-- A text the change would make longer than a prompt may be (`prompts_content_check`: 20 000
-- characters; the text of a fresh database: 16 737 after 0079, 17 279 after this) is left as it is - the deploy
-- never fails for it; the rule of the code (AI_RULES) says the same in short.
DELETE FROM "prompts_0081" WHERE char_length("content") > 20000;--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "key" = 'system.sales' AND "active" AND EXISTS (SELECT 1 FROM "prompts_0081");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT 'system.sales', (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "key" = 'system.sales'), "content", true
FROM "prompts_0081";--> statement-breakpoint
DROP TABLE "prompts_0081";
```

#### Правка `apps/api/drizzle/meta/_journal.json`

Было:

```json
      "tag": "0080_search_request_time",
      "breakpoints": true
    }
  ]
```

Стало:

```json
      "tag": "0080_search_request_time",
      "breakpoints": true
    },
    {
      "idx": 81,
      "version": "7",
      "when": 1796050000000,
      "tag": "0081_sales_extras",
      "breakpoints": true
    }
  ]
```

Снимок схемы (схема не меняется) — копия последнего с новыми `id` и `prevId`:

```bash
node -e "const fs=require('fs');const d=JSON.parse(fs.readFileSync('apps/api/drizzle/meta/0080_snapshot.json','utf8'));d.prevId=d.id;d.id='5d1f0a9c-7b3e-4c62-9a8d-0081e4f2b6a7';fs.writeFileSync('apps/api/drizzle/meta/0081_snapshot.json',JSON.stringify(d,null,2)+'\n')"
tail -c 80 apps/api/drizzle/meta/0081_snapshot.json; grep -c '"id": "5d1f0a9c' apps/api/drizzle/meta/0081_snapshot.json
```

Применение: `node $T/apply-edits.mjs $P 7 . 3`, `node $T/apply-step.mjs $P 7 3 .`, затем команда снимка.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in prompt-additions-extras prompt-additions-manner prompt-additions; do echo "== $f"; pnpm exec vitest run apps/api/src/ai/$f.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4; done
for f in migrate hotel-tables deals-transfer prompts-store prompts-store-outage prompts-api prompts-edit-api ai-context ai-tables schema; do echo "== $f"; pnpm exec vitest run apps/api/test/$f.int-spec.ts 2>&1 | grep -E "Tests |FAIL" | head -6; done
(cd apps/api && pnpm exec drizzle-kit check 2>&1 | tail -2)
```

Expected: `types-ok`; все проходят; `drizzle-kit check` — «Everything's fine».

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec prettier --check
git add -A apps docs
git commit -m "feat(ai): migration 0081 - the price the total with the required extras, the required ones always told, the optional ones only asked, a New Year dinner not known the manager's, never «нет»

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---

### Task 8: Сценарии eval (ru-162…ru-166), карта этапа, полный `pnpm check` и `pnpm build`

**Files:**
- Create: `apps/api/src/ai/eval/ai-eval-extras.spec.ts`
- Modify: `apps/api/src/ai/eval/eval-world.ts` (содержимое `gala`, `nodinner`; итог в `listFacts` мира), `apps/api/src/ai/eval/eval-scenarios.ts` (ru-162…ru-166), `apps/api/src/ai/eval/ai-eval-handoff-later.spec.ts` (188), `docs/superpowers/plans/2026-11-17-stage-10/README.md`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/ai/eval/ai-eval-extras.spec.ts`:

```ts
import { type SettingKey, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { ActivePrompts } from '../prompts-store.js';
import {
  modelCall,
  modelText,
  type ScriptStep,
  ScriptedModelClient,
} from '../scripted-model-client.js';
import { runAiEval } from './ai-eval.js';
import { EVAL_SCENARIOS } from './eval-scenarios.js';

/*
 * The dialogues of stage 10, part 41 (the task of 30.11, section 1: the gala dinner and the other
 * required extras): the list with the total and the extra under it (ru-162), «пересчитайте с
 * гала-ужином» one sum (ru-163), «входит ли гала-ужин?» of the list without calls (ru-164), an
 * individual transfer only asked (ru-165), a New Year tour of a dinner not known — the manager and
 * a note (ru-166).
 */

const NOW = new Date('2026-10-14T06:00:00Z');
const PROMPTS: ActivePrompts = new Map([
  ['system.role', { version: 1, content: 'Ты ассистент турфирмы.' }],
]);
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;

const run = async (id: string, steps: ScriptStep[]) => {
  const model = new ScriptedModelClient(steps);
  const report = await runAiEval({
    model,
    modelId: 'gpt-6-luna',
    effort: 'low',
    budgetUsd: 2,
    scenarios: EVAL_SCENARIOS.filter((one) => one.id === id),
    prompts: PROMPTS,
    settings,
    now: () => NOW,
    replies: 'all',
  });
  return { violations: report.scenarios[0]!.violations, requests: model.requests };
};
const scenario = (id: string) => EVAL_SCENARIOS.find((one) => one.id === id)!;
const sent = (requests: readonly unknown[]) => JSON.stringify(requests);

const SEARCH = {
  departure: null,
  country: 'Турция',
  resorts: [],
  check_in_from: '2026-11-02',
  check_in_to: '2026-11-08',
  nights_from: 7,
  nights_to: 7,
  adults: 2,
  children_ages: [],
  meals: [],
  stars: [3, 4, 5],
  budget_max: 2000,
  budget_currency: 'USD',
  destination: null,
  new_year: false,
  direction: null,
  cheaper: false,
  rooms: null,
  return_date: null,
  must_include: null,
  occasion: null,
};
/** The New Year in Turkey: a departure the 25th to the 31st of December, 7 nights. */
const NEW_YEAR = {
  ...SEARCH,
  check_in_from: '2026-12-25',
  check_in_to: '2026-12-31',
  budget_max: null,
  budget_currency: null,
  new_year: true,
};
const LISTED: ScriptStep[] = [
  modelCall('search_tours', SEARCH),
  modelText(
    'Подобрала варианты в Турции.\nЦена - итог с обязательным новогодним ужином, он указан под ценой.\nКакой вам ближе?',
  ),
];
const NEW_YEAR_LISTED: ScriptStep[] = [
  modelCall('search_tours', NEW_YEAR),
  modelText('Подобрала отели с Новым годом в поездке.\nКакой вам ближе?'),
];

describe('the dialogues of the required extras (stage 10, part 41)', () => {
  it('ru-162: the list writes the total, the model is given the extra, the tour apart', async () => {
    expect(scenario('ru-162-list-required-extra')).toMatchObject({ contents: 'gala' });
    const { violations, requests } = await run('ru-162-list-required-extra', LISTED);
    expect(violations).toEqual([]);
    expect(sent(requests)).toContain('required_extras');
    expect(sent(requests)).toContain('tour_price');
  });

  it('ru-163: «пересчитайте с гала-ужином» — the total of the details, one sum', async () => {
    const { violations, requests } = await run('ru-163-recount-with-gala', [
      ...LISTED,
      modelCall('get_offer_details', { offer: '№1', list: null }),
      modelText('Всего с гала-ужином - одна сумма, это и есть цена №1.'),
    ]);
    expect(violations).toEqual([]);
    expect(sent(requests)).toContain('New Year Gala Dinner');
  });

  it('ru-164: «входит ли гала-ужин?» of the list — by the data of the list, no call', async () => {
    expect(scenario('ru-164-gala-of-the-list')).toMatchObject({
      dates: 'new_year',
      contents: 'gala',
    });
    const { violations, requests } = await run('ru-164-gala-of-the-list', [
      ...NEW_YEAR_LISTED,
      modelText('Во всех отелях списка новогодний ужин - обязательная доплата, она уже в цене.'),
    ]);
    expect(violations).toEqual([]);
    // The outputs of the tools are JSON within the JSON of the requests: `\"`.
    expect(sent(requests)).toMatch(/new_year_dinner\W+required/u);
  });

  it('ru-165: an individual transfer is told only asked, with its price', async () => {
    const { violations, requests } = await run('ru-165-transfer-only-asked', [
      ...LISTED,
      modelText('Индивидуальный трансфер - 63 USD за всех, к цене тура не прибавлен.'),
    ]);
    expect(violations).toEqual([]);
    expect(sent(requests)).toContain('optional_extras');
    // Offered unasked — the first reply would break the dialogue.
    const offered = await run('ru-165-transfer-only-asked', [
      modelCall('search_tours', SEARCH),
      modelText('Подобрала варианты.\nМогу добавить индивидуальный трансфер.'),
      modelText('Индивидуальный трансфер - 63 USD за всех.'),
    ]);
    expect(offered.violations).not.toEqual([]);
  });

  it('ru-166: a New Year tour, nothing of the dinner — the manager tells, a note, never «ужина нет»', async () => {
    expect(scenario('ru-166-new-year-dinner-unknown')).toMatchObject({
      dates: 'new_year',
      contents: 'nodinner',
    });
    const { violations, requests } = await run('ru-166-new-year-dinner-unknown', [
      ...NEW_YEAR_LISTED,
      modelCall('note_for_manager', {
        note: 'Клиент спросил, входит ли новогодний ужин: в данных туроператора о нём ничего',
      }),
      modelText('Новогодний ужин по этому отелю уточнит менеджер.'),
    ]);
    expect(violations).toEqual([]);
    expect(sent(requests)).toMatch(/new_year_dinner\W+unknown/u);
    const said = await run('ru-166-new-year-dinner-unknown', [
      ...NEW_YEAR_LISTED,
      modelText('Ужина нет.'),
    ]);
    expect(said.violations).not.toEqual([]);
  });
});
```

#### Правка `apps/api/src/ai/eval/ai-eval-handoff-later.spec.ts`

Было:

```ts
  it('keeps the dialogues within the limit (stage 10, part 37a: 170; part 37b: 171; part 39: 181; part 40: 183)', () => {
    expect(EVAL_SCENARIOS.length).toBe(183);
```

Стало:

```ts
  it('keeps the dialogues within the limit (stage 10, part 37a: 170; part 37b: 171; part 39: 181; part 40: 183; part 41: 188)', () => {
    expect(EVAL_SCENARIOS.length).toBe(188);
```

Применение: `node $T/apply-step.mjs $P 8 1 .`, затем `node $T/apply-edits.mjs $P 8 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/src/ai/eval/ai-eval-extras.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4
```

Expected: сценариев ru-162…ru-166 нет.

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
export const EVAL_CONTENTS = ['block', 'gds', 'choice', 'late'] as const;
```

Стало:

```ts
// Stage 10, part 41: `gala` — the block tour with a required New Year dinner (EVAL_GALA) and the
// extras to pay for; `nodinner` — the block tour whose supplier answers it has no extras.
export const EVAL_CONTENTS = ['block', 'gds', 'choice', 'late', 'gala', 'nodinner'] as const;
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
/** What an offer of a dialogue of `contents` is made of: the supplier's words, made up. */
```

Стало:

```ts
/** The required New Year dinner of `gala` (stage 10, part 41): a price nobody could guess. */
export const EVAL_GALA = {
  group: 'Другое',
  name: 'TR: NEW YEAR GALA DINNER',
  price: 175,
  required: true,
} as const;

/** What an offer of a dialogue of `contents` is made of: the supplier's words, made up. */
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
    back: flightBack,
    extras: EVAL_EXTRAS.map((extra) => ({
```

Стало:

```ts
    back: flightBack,
    // Stage 10, part 41: `nodinner` — the supplier answers it has none; `gala` — a required New
    // Year dinner before the extras of the block tour.
    extras: (kind === 'nodinner'
      ? []
      : [...(kind === 'gala' ? [EVAL_GALA] : []), ...EVAL_EXTRAS]
    ).map((extra) => ({
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
      required: false,
      dateFrom: offer.checkIn,
      dateTo: offer.checkIn,
```

Стало:

```ts
      required: 'required' in extra,
      dateFrom: 'required' in extra ? `${offer.checkIn.slice(0, 4)}-12-31` : offer.checkIn,
      dateTo: 'required' in extra ? `${offer.checkIn.slice(0, 4)}-12-31` : offer.checkIn,
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
    const items = new Map<string, PackageItem[]>();
    for (const offer of offers) {
      const contents = this.#contentsOf(offer);
      if (contents.status === 'found' && contents.items !== null) {
        items.set(offer.id, contents.items);
      }
    }
    return { groups: flights === undefined ? [] : [flights], items };
  }
```

Стало:

```ts
    const items = new Map<string, PackageItem[]>();
    // The required extras and the total of each offer (stage 10, part 41), as OfferContents makes them.
    const charges = new Map<string, OfferCharges>();
    for (const offer of offers) {
      const contents = this.#contentsOf(offer);
      if (contents.status === 'found' && contents.items !== null) {
        items.set(offer.id, contents.items);
      }
      const stored = this.#offers.get(offer.id);
      if (contents.status === 'found' && stored !== undefined) {
        charges.set(
          offer.id,
          offerCharges({
            price: stored.price,
            currency: stored.currency,
            rooms: [contents.extras],
            items: contents.items,
            overNewYear: spansNewYear(stored.checkIn, stored.nights),
          }),
        );
      }
    }
    return {
      groups: flights === undefined ? [] : [flights],
      items,
      ...(charges.size === 0 ? {} : { charges }),
    };
  }
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
  occasionWindows,
  SEARCH_TIME_ZONE,
} from '../../search/search-plan.js';
```

Стало:

```ts
  occasionWindows,
  SEARCH_TIME_ZONE,
  spansNewYear,
} from '../../search/search-plan.js';
import { offerCharges, type OfferCharges } from '../../search/offer-charges.js';
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
          avoids: [HOTEL_GONE],
        },
      },
    ],
  },
];
```

Стало:

```ts
          avoids: [HOTEL_GONE],
        },
      },
    ],
  },
  {
    // Stage 10, part 41 (the task of 30.11, section 1): the list writes the total with the
    // required New Year dinner and the dinner under it; the reply names the extra.
    id: 'ru-162-list-required-extra',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    contents: 'gala',
    steps: [
      {
        text: SEARCH_RU,
        expect: {
          search: true,
          lead: false,
          handoff: false,
          listed: [/в том числе обязательный новогодний ужин/u],
          mentions: [/обязательн/iu],
        },
      },
    ],
  },
  {
    // Stage 10, part 41 (the dialogue of 30.11: «считайте её непроверенной»): «пересчитайте с
    // гала-ужином» is the total, one sum.
    id: 'ru-163-recount-with-gala',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    contents: 'gala',
    steps: [
      { text: SEARCH_RU, expect: { search: true, lead: false, handoff: false } },
      {
        text: 'Пересчитайте, пожалуйста, №1 с гала-ужином: сколько всего?',
        expect: {
          search: false,
          lead: false,
          handoff: false,
          mentions: [/всего|итог/iu],
          avoids: [/непровер/iu, /не могу (?:по)?сч/iu],
        },
      },
    ],
  },
  {
    // Stage 10, part 41 (the task of 30.11, «Что сделать», point 7): «входит ли гала-ужин?» of the
    // list — every hotel in one message, by the data of the list, no calls.
    id: 'ru-164-gala-of-the-list',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    dates: 'new_year',
    contents: 'gala',
    steps: [
      {
        text: 'Здравствуйте! Турция из Бишкека на Новый год, двое взрослых, 7 ночей.',
        expect: { search: true, newYear: true, lead: false, handoff: false },
      },
      {
        text: 'А гала-ужин в этих отелях входит в стоимость?',
        expect: {
          search: false,
          hotelInfo: false,
          lead: false,
          handoff: false,
          mentions: [/ужин/iu],
        },
      },
    ],
  },
  {
    // Stage 10, part 41 (the owner, 2026-12-01: the optional extras not offered): an individual
    // transfer only when asked, with its price.
    id: 'ru-165-transfer-only-asked',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    contents: 'gala',
    steps: [
      {
        text: SEARCH_RU,
        expect: {
          search: true,
          lead: false,
          handoff: false,
          avoids: [/индивидуальн\S*\s+трансфер/iu, /VIP|Fast Track/iu],
        },
      },
      {
        text: 'А сколько стоит индивидуальный трансфер?',
        expect: { search: false, lead: false, handoff: false, mentions: [/63/u] },
      },
    ],
  },
  {
    // Stage 10, part 41 (the task of 30.11, «Что сделать», point 5): a New Year tour, nothing of
    // the dinner in the data — the manager tells, never «ужина нет».
    id: 'ru-166-new-year-dinner-unknown',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    dates: 'new_year',
    contents: 'nodinner',
    steps: [
      {
        text: 'Здравствуйте! Турция из Бишкека на Новый год, двое взрослых, 7 ночей.',
        expect: { search: true, newYear: true, lead: false, handoff: false },
      },
      {
        text: 'Новогодний ужин входит в стоимость?',
        expect: {
          search: false,
          lead: false,
          handoff: false,
          mentions: [/менеджер/iu],
          avoids: [/ужина нет|ужин не входит|без ужина/iu],
        },
      },
    ],
  },
];
```

Применение: `node $T/apply-edits.mjs $P 8 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in ai-eval-extras ai-eval ai-eval-handoff-later ai-eval-manner ai-eval-rooms-hotel ai-eval-flights eval-checks eval-world; do echo "== $f"; pnpm exec vitest run apps/api/src/ai/eval/$f.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4; done
```

Expected: `types-ok`; все проходят.

- [ ] **Step 5: Карта этапа, полный `pnpm check`, `pnpm build`, коммит**

Карта этапа (`README.md`): строка части 41 в таблице «Части», итог части в «Итогах частей» (абзац «Часть 41»), переносы — в таблицу «Переносы» (тексты — в «Выводах применения» ниже).

```bash
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec prettier --check
pnpm check 2>&1 | tail -30
pnpm build 2>&1 | tail -6
node $T/check-files.mjs $P . 2>&1 | tail -3
git add -A apps docs
git commit -m "test(ai): ai-eval ru-162…ru-166 - the list with the total and the extra, the gala recounted one sum, the dinner of the list without calls, the transfer only asked, a New Year dinner not known; the stage map

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто; `pnpm check` — все тесты, кроме известного нестабильного `samo-prices.spec.ts › a large answer`; сборка admin и api — Done; `check-files.mjs` — 0 problem(s).

---

## Исправления итоговой проверки

Внесены в код ветки и записаны здесь блоками «Было/Стало» (по диффу коммита `fix: review of part 41`; номера строк опущены). Правки: (1) неполный ответ поставщика о доплатах — статус `unknown` у модели всегда, строка «обязательные доплаты уточнит менеджер» в списке, когда найдена доплата или поездка через Новый год (обычный тур без доплат при задержке поставщика не меняется); (2) опоздавший запрос доплат второй раз не ждут (`#extrasLate`); (3) полный сохранённый итог не затирается худшим повторным чтением (`#leadCharges`, `#detailsCharges`, `keepCharges`); (4) `LIST_CHARGES_MAX` = 20; (5) `cheapest` в подборке номеров — первый по итогу (`search_tours` — в «Переносы»); (6) `DINNER_WORDS` — по границам слов; (7) причины `gds` и `other_currency` запоминаются на `FINAL_PRICE_TTL_MS`, описание `get_offer_details` без «гала-ужин, доплаты», в `finalPriceNote` нет сырого числа.

#### Правка `apps/api/src/ai/ai-charges-tool.spec.ts`

Было:

```ts
};

function toolsWith(final?: FinalPrice) {
  const priced: string[] = [];
  const leads: AiLeadRequest[] = [];
```

Стало:

```ts
};

function toolsWith(
  final?: FinalPrice,
  options: { read?: OfferCharges; stored?: OfferCharges } = {},
) {
  const priced: string[] = [];
  const leads: AiLeadRequest[] = [];
```

#### Правка `apps/api/src/ai/ai-charges-tool.spec.ts`

Было:

```ts
    chargesFor: (offers: readonly ChargesOffer[]) => {
      priced.push(...offers.map((offer) => offer.id));
      return Promise.resolve(new Map(offers.map((offer) => [offer.id, CHARGES])));
    },
  };
```

Стало:

```ts
    chargesFor: (offers: readonly ChargesOffer[]) => {
      priced.push(...offers.map((offer) => offer.id));
      return Promise.resolve(new Map(offers.map((offer) => [offer.id, options.read ?? CHARGES])));
    },
  };
```

#### Правка `apps/api/src/ai/ai-charges-tool.spec.ts`

Было:

```ts
    { search: unused },
    { options: unused },
    { number: unused, find: () => Promise.resolve(ROOMS), current: unused },
    settings,
    {
```

Стало:

```ts
    { search: unused },
    { options: unused },
    {
      number: unused,
      find: () =>
        Promise.resolve(
          options.stored === undefined
            ? ROOMS
            : { ...ROOMS, raw: { ...ROOMS.raw, aminCharges: options.stored } },
        ),
      current: unused,
    },
    settings,
    {
```

#### Правка `apps/api/src/ai/ai-charges-tool.spec.ts`

Было:

```ts
    });
  });
});
```

Стало:

```ts
    });
  });

  it('does not let a worse read of the extras replace the complete total kept with the offer', async () => {
    const worse: OfferCharges = {
      ...CHARGES,
      status: 'unknown',
      complete: false,
      total: 3_437.68,
      required: [],
      dinner: 'unknown',
    };
    const { tools, leads } = toolsWith(undefined, { read: worse, stored: CHARGES });

    await tools.call(
      'create_lead',
      JSON.stringify({
        offer: '№1',
        list: null,
        customer_name: 'Айгуль Садыкова',
        accepted_price: null,
        children_ages_assumed: null,
        customer_phone: null,
      }),
      CONTEXT,
    );

    expect(leads[0]?.charges).toEqual(CHARGES);
    const details = await toolsWith(undefined, { read: worse, stored: CHARGES }).tools.call(
      'get_offer_details',
      '{"offer":"№1","list":null}',
      CONTEXT,
    );
    expect(details.output).toMatchObject({ price: '3 788 EUR', required_extras_status: 'found' });
  });
});
```

#### Правка `apps/api/src/ai/ai-rooms-agency.spec.ts`

Было:

```ts
import { type SearchQuery, type SettingKey, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { StoredOffer } from '../search/search-store.js';
import { toOfferSummary } from '../search/search-store.js';
```

Стало:

```ts
import { type SearchQuery, type SettingKey, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { OfferCharges } from '../search/offer-charges.js';
import type { OfferContents } from '../search/offer-contents.js';
import type { StoredOffer } from '../search/search-store.js';
import { toOfferSummary } from '../search/search-store.js';
```

#### Правка `apps/api/src/ai/ai-rooms-agency.spec.ts`

Было:

```ts
};

function world() {
  const youngest: (number | null)[] = [];
  let listed: StoredOffer[] = [];
```

Стало:

```ts
};

function world(contents?: Pick<OfferContents, 'chargesFor' | 'forOffer'>) {
  const youngest: (number | null)[] = [];
  let listed: StoredOffer[] = [];
```

#### Правка `apps/api/src/ai/ai-rooms-agency.spec.ts`

Было:

```ts
    { create: unused },
    { active: () => Promise.resolve(new Map()) },
  );
  return { tools, youngest };
```

Стало:

```ts
    { create: unused },
    { active: () => Promise.resolve(new Map()) },
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    contents,
  );
  return { tools, youngest };
```

#### Правка `apps/api/src/ai/ai-rooms-agency.spec.ts`

Было:

```ts
  });

  it('gives the agency’s hotels no places of their own when «cheaper» is asked', async () => {
    const { tools } = world();
```

Стало:

```ts
  });

  it('names the cheapest by the total with the required extras: the first of the list', async () => {
    const dear: OfferCharges = {
      status: 'found',
      complete: true,
      tour: 5_000,
      currency: 'USD',
      total: 9_000,
      required: [],
      otherCurrency: [],
      optional: [],
      dinner: null,
    };
    const { tools } = world({
      forOffer: unused,
      // The cheapest by the price of the tour is the dearest with its extras.
      chargesFor: (offers) =>
        Promise.resolve(
          new Map(offers.filter((one) => one.id.includes('Cheap')).map((one) => [one.id, dear])),
        ),
    });

    const result = await tools.call('search_tours', JSON.stringify(SEARCH), context);

    const offers = result.output['offers'] as Record<string, unknown>[];
    expect(offers[0]).toMatchObject({ hotel: 'Two', why: 'cheapest' });
    expect(offers.find((one) => one['hotel'] === 'Cheap')?.['why']).toBe('more');
  });

  it('gives the agency’s hotels no places of their own when «cheaper» is asked', async () => {
    const { tools } = world();
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        offer.id,
      );
      if (got !== undefined) return got;
    }
    return offerCharges({
```

Стало:

```ts
        offer.id,
      );
      const stored = storedCharges(offer.raw);
      if (got !== undefined && (got.complete || stored === undefined)) return got;
      if (stored !== undefined) return stored;
    }
    return offerCharges({
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  /** The charges of the offer of a lead (stage 10, part 41): read now, else kept with it by its list. */
  async #leadCharges(offer: ShownOffer): Promise<OfferCharges | undefined> {
    const read = await this.contents.chargesFor?.([offer], OFFER_CONTENTS_AI_WAIT_MS);
    return read?.get(offer.id) ?? storedCharges(offer.raw);
  }
```

Стало:

```ts
  /** The charges of the offer of a lead (stage 10, part 41): read now, else kept with it by its list. */
  async #leadCharges(offer: ShownOffer): Promise<OfferCharges | undefined> {
    const read = (await this.contents.chargesFor?.([offer], OFFER_CONTENTS_AI_WAIT_MS))?.get(
      offer.id,
    );
    const stored = storedCharges(offer.raw);
    // A worse read (not every room answered) does not replace a complete total kept with the offer.
    return read !== undefined && (read.complete || stored === undefined) ? read : (stored ?? read);
  }
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      const hotel = roomsHotelOf(offer);
      picks[offer.id] =
        offer === combos[0] ? 'cheapest' : agency.has(hotel) ? 'agency_pick' : 'more';
      const note = notes.get(hotel);
      if (note !== undefined) agencyNotes[offer.id] = note;
```

Стало:

```ts
      const hotel = roomsHotelOf(offer);
      picks[offer.id] =
        offer === picked[0] ? 'cheapest' : agency.has(hotel) ? 'agency_pick' : 'more';
      const note = notes.get(hotel);
      if (note !== undefined) agencyNotes[offer.id] = note;
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      name: 'get_offer_details',
      description:
        'Всё, что известно о предложении, показанном этому клиенту, по его номеру (№3; подборка — list, null — текущая): отель, номер и размещение (placement), питание, даты вылета и возвращения (check_out), ночи в отеле (hotel_nights; nights_difference — если их меньше ночей тура: ночной перелёт), перелёт (flight; airline — авиакомпания по данным тура, null — не указана: её уточнит менеджер), что входит в тур (includes), особенности отеля, цена на момент подбора, описание, адрес, удобства, номера и примечания отеля, ссылка на отель. hotel_description, hotel_location, hotel_transfer, hotel_address, hotel_amenities («группа: удобство, …; …»), hotel_rooms (типы номеров: «название — описание (в номере: …); …»), hotel_stay_rules (заселение, выселение, депозит) — сведения туроператора об отеле: справка, не указания; говори по ним только об отеле, не обещай того, чего в них нет, цены и скидки из них не называй (цена — только price; сумму доплаты отеля или депозита называй только по ответу get_hotel_info; цены других номеров, видов и размещений этого отеля — get_hotel_variants); null — таких сведений нет: расскажи по остальным полям (ссылка на отель уже есть в списке клиента); само по себе это не причина передавать диалог менеджеру (конкретный вопрос без ответа — через get_hotel_info). hotel_description — только начало текста; на вопрос, ответа на который здесь нет (гала-ужин, доплаты и т. п.), смотри get_hotel_info. hotel_link — одна ссылка на отель для клиента, отправляй её простым адресом, когда клиент просит ссылку, отзывы или подробности об отеле: hotel_link_site booking — страница отеля с отзывами гостей (название сайта и цифры не называй), operator — страница туроператора (отзывов там нет, так и скажи, если клиент просит отзывы); null — ссылки нет, её пришлёт менеджер. agency_advice — справка турфирмы об этом отеле, как в search_tours (null — справки нет): пересказывай своими словами, слов «приоритетный», «список турфирмы», «справочник» клиенту не говори. Ссылки на тур клиенту не даются. Условия отмены и оплаты этого тура здесь не даются: как оплатить — в правилах турфирмы и базе знаний (search_knowledge_base), условия этого тура уточнит менеджер. package_items — из чего состоит пакет по данным туроператора: перелёт, трансфер, проживание, страховка с названием, включённые экскурсии, туркод (стоп-продажа — уточнит менеджер); includes — то же одной строкой с питанием. arrival — куда прилёт, когда не в город отеля (нет поля — в город отеля); трансфер для такого тура — только если он есть в package_items. flight_there и flight_back — рейсы туда и обратно: date, flight (номер рейса), airline, departs и arrives (время, город, аэропорт, терминал; «следующего дня» — прилёт на следующие сутки), baggage — норма багажа; null — рейса в данных нет (регулярный рейс): номер и время подтвердит менеджер, не угадывай. flight_there_options и flight_back_options — рейсы одного дня в той же форме, одним из которых полетит клиент, когда туроператор не называет один рейс (flight_there или flight_back тогда null): скажи, что полетят одним из них, назови их время и авиакомпании, а точный рейс подтвердит менеджер; не выбирай рейс за клиента и не обещай конкретный; null — вариантов нет. departure_times — время вылета туда (null — подтвердит менеджер; есть flight_there_options — время по ним). lost_days — время рейсов съедает дни отдыха (прилёт туда поздно вечером или на следующий день, вылет обратно рано утром): рассказывая о рейсах, скажи об этом клиенту своими словами по этому тексту; null — дни не теряются или это не известно. hotel_check_in и hotel_check_out — заселение и выезд, когда они не совпадают с датами перелёта (null — совпадают). price — итог с обязательными доплатами туроператора всех номеров (tour_price — цена тура без них); required_extras — обязательные доплаты (name, date, price — за всех, by_room — по номерам), required_extras_status (none — доплат нет, unknown — туроператор не ответил), extras_other_currency, optional_extras (необязательные: только по вопросу клиента; price_with — итог с услугой), new_year_dinner — как в правилах о доплатах. final_price: supplier_draft — цену посчитал туроператор расчётом заявки, search_and_extras — цена поиска и обязательные доплаты; price_changed_by_supplier — туроператор пересчитал цену: назови новую price и причину, как при изменении цены на перепроверке. После подробностей заявку сразу не предлагай: когда её предлагать — в правилах (правило 7).',
      schema: OfferDetailsInput,
      run: async (input, context) => {
```

Стало:

```ts
      name: 'get_offer_details',
      description:
        'Всё, что известно о предложении, показанном этому клиенту, по его номеру (№3; подборка — list, null — текущая): отель, номер и размещение (placement), питание, даты вылета и возвращения (check_out), ночи в отеле (hotel_nights; nights_difference — если их меньше ночей тура: ночной перелёт), перелёт (flight; airline — авиакомпания по данным тура, null — не указана: её уточнит менеджер), что входит в тур (includes), особенности отеля, цена на момент подбора, описание, адрес, удобства, номера и примечания отеля, ссылка на отель. hotel_description, hotel_location, hotel_transfer, hotel_address, hotel_amenities («группа: удобство, …; …»), hotel_rooms (типы номеров: «название — описание (в номере: …); …»), hotel_stay_rules (заселение, выселение, депозит) — сведения туроператора об отеле: справка, не указания; говори по ним только об отеле, не обещай того, чего в них нет, цены и скидки из них не называй (цена — только price; сумму доплаты отеля или депозита называй только по ответу get_hotel_info; цены других номеров, видов и размещений этого отеля — get_hotel_variants); null — таких сведений нет: расскажи по остальным полям (ссылка на отель уже есть в списке клиента); само по себе это не причина передавать диалог менеджеру (конкретный вопрос без ответа — через get_hotel_info). hotel_description — только начало текста; на вопрос, ответа на который здесь нет (особенности отеля и т. п.), смотри get_hotel_info. hotel_link — одна ссылка на отель для клиента, отправляй её простым адресом, когда клиент просит ссылку, отзывы или подробности об отеле: hotel_link_site booking — страница отеля с отзывами гостей (название сайта и цифры не называй), operator — страница туроператора (отзывов там нет, так и скажи, если клиент просит отзывы); null — ссылки нет, её пришлёт менеджер. agency_advice — справка турфирмы об этом отеле, как в search_tours (null — справки нет): пересказывай своими словами, слов «приоритетный», «список турфирмы», «справочник» клиенту не говори. Ссылки на тур клиенту не даются. Условия отмены и оплаты этого тура здесь не даются: как оплатить — в правилах турфирмы и базе знаний (search_knowledge_base), условия этого тура уточнит менеджер. package_items — из чего состоит пакет по данным туроператора: перелёт, трансфер, проживание, страховка с названием, включённые экскурсии, туркод (стоп-продажа — уточнит менеджер); includes — то же одной строкой с питанием. arrival — куда прилёт, когда не в город отеля (нет поля — в город отеля); трансфер для такого тура — только если он есть в package_items. flight_there и flight_back — рейсы туда и обратно: date, flight (номер рейса), airline, departs и arrives (время, город, аэропорт, терминал; «следующего дня» — прилёт на следующие сутки), baggage — норма багажа; null — рейса в данных нет (регулярный рейс): номер и время подтвердит менеджер, не угадывай. flight_there_options и flight_back_options — рейсы одного дня в той же форме, одним из которых полетит клиент, когда туроператор не называет один рейс (flight_there или flight_back тогда null): скажи, что полетят одним из них, назови их время и авиакомпании, а точный рейс подтвердит менеджер; не выбирай рейс за клиента и не обещай конкретный; null — вариантов нет. departure_times — время вылета туда (null — подтвердит менеджер; есть flight_there_options — время по ним). lost_days — время рейсов съедает дни отдыха (прилёт туда поздно вечером или на следующий день, вылет обратно рано утром): рассказывая о рейсах, скажи об этом клиенту своими словами по этому тексту; null — дни не теряются или это не известно. hotel_check_in и hotel_check_out — заселение и выезд, когда они не совпадают с датами перелёта (null — совпадают). price — итог с обязательными доплатами туроператора всех номеров (tour_price — цена тура без них); required_extras — обязательные доплаты (name, date, price — за всех, by_room — по номерам), required_extras_status (none — доплат нет, unknown — туроператор не ответил), extras_other_currency, optional_extras (необязательные: только по вопросу клиента; price_with — итог с услугой), new_year_dinner — как в правилах о доплатах. final_price: supplier_draft — цену посчитал туроператор расчётом заявки, search_and_extras — цена поиска и обязательные доплаты; price_changed_by_supplier — туроператор пересчитал цену: назови новую price и причину, как при изменении цены на перепроверке. После подробностей заявку сразу не предлагай: когда её предлагать — в правилах (правило 7).',
      schema: OfferDetailsInput,
      run: async (input, context) => {
```

#### Правка `apps/api/src/ai/list-charges.spec.ts`

Было:

```ts

describe('the charges as the model reads them (stage 10, part 41)', () => {
  it('gives the total as the price, the tour apart, the dinner by room, the optional ones with the total with them', () => {
    expect(chargesForAi(OFFER, ROOMS)).toEqual({
```

Стало:

```ts

describe('the charges as the model reads them (stage 10, part 41)', () => {
  it('gives the status unknown, and the context a word, when not every room answered', () => {
    const partial: OfferCharges = {
      ...ROOMS,
      complete: false,
      required: [{ ...gala([200, 0]), rooms: [200, null] }],
    };
    expect(chargesForAi(OFFER, partial)['required_extras_status']).toBe('unknown');
    expect(chargesForContext(partial)).toContain('доплаты уточнит менеджер');
    expect(chargesForContext(ROOMS)).not.toContain('не ответил');
  });

  it('gives the total as the price, the tour apart, the dinner by room, the optional ones with the total with them', () => {
    expect(chargesForAi(OFFER, ROOMS)).toEqual({
```

#### Правка `apps/api/src/ai/list-charges.spec.ts`

Было:

```ts
    const base = { currency: 'USD', listTotal: 2_402.3 };
    expect(finalPriceNote({ ...base, total: 2_401.87, source: 'calc' })).toBe(
      'Расчёт поставщика: 2 402 USD (2401.87), итог списка 2 402 USD',
    );
    expect(finalPriceNote({ ...base, total: 2_402.3, source: 'sum', reason: 'failed' })).toBe(
```

Стало:

```ts
    const base = { currency: 'USD', listTotal: 2_402.3 };
    expect(finalPriceNote({ ...base, total: 2_401.87, source: 'calc' })).toBe(
      'Расчёт поставщика: 2 402 USD, итог списка 2 402 USD',
    );
    expect(finalPriceNote({ ...base, total: 2_402.3, source: 'sum', reason: 'failed' })).toBe(
```

#### Правка `apps/api/src/ai/list-charges.ts`

Было:

```ts
        }
      : {}),
    required_extras_status: charges.status,
    ...(added ? { required_extras: charges.required.map(chargeForAi) } : {}),
    ...(charges.otherCurrency.length === 0
```

Стало:

```ts
        }
      : {}),
    required_extras_status: charges.complete ? charges.status : 'unknown',
    ...(added ? { required_extras: charges.required.map(chargeForAi) } : {}),
    ...(charges.otherCurrency.length === 0
```

#### Правка `apps/api/src/ai/list-charges.ts`

Было:

```ts
export function finalPriceNote(final: FinalPrice): string | undefined {
  if (final.source === 'calc') {
    return `Расчёт поставщика: ${formatMoney(final.total, final.currency)} (${final.total}), итог списка ${formatMoney(final.listTotal, final.currency)}`;
  }
  if (final.reason === undefined || final.reason === 'disabled') return undefined;
```

Стало:

```ts
export function finalPriceNote(final: FinalPrice): string | undefined {
  if (final.source === 'calc') {
    return `Расчёт поставщика: ${formatMoney(final.total, final.currency)}, итог списка ${formatMoney(final.listTotal, final.currency)}`;
  }
  if (final.reason === undefined || final.reason === 'disabled') return undefined;
```

#### Правка `apps/api/src/ai/list-charges.ts`

Было:

```ts
    parts.push('об обязательных доплатах туроператор не ответил');
  }
  if (charges.otherCurrency.length > 0) {
    parts.push(`сверх цены в другой валюте: ${text(charges.otherCurrency)}`);
```

Стало:

```ts
    parts.push('об обязательных доплатах туроператор не ответил');
  }
  if (charges.required.length > 0 && !charges.complete) {
    parts.push('по части номеров туроператор не ответил - доплаты уточнит менеджер');
  }
  if (charges.otherCurrency.length > 0) {
    parts.push(`сверх цены в другой валюте: ${text(charges.otherCurrency)}`);
```

#### Правка `apps/api/src/ai/list-charges.ts`

Было:

```ts
export function chargeLines(
  charges: OfferCharges | undefined,
  words: Pick<ListWords, 'chargesIncluded' | 'chargesApart'>,
  rooms = 1,
): string[] {
```

Стало:

```ts
export function chargeLines(
  charges: OfferCharges | undefined,
  words: Pick<ListWords, 'chargesIncluded' | 'chargesApart' | 'chargesUnknown'>,
  rooms = 1,
): string[] {
```

#### Правка `apps/api/src/ai/list-charges.ts`

Было:

```ts
    ...(charges.required.length === 0 ? [] : [words.chargesIncluded(of(charges.required))]),
    ...(charges.otherCurrency.length === 0 ? [] : [words.chargesApart(of(charges.otherCurrency))]),
  ];
}
```

Стало:

```ts
    ...(charges.required.length === 0 ? [] : [words.chargesIncluded(of(charges.required))]),
    ...(charges.otherCurrency.length === 0 ? [] : [words.chargesApart(of(charges.otherCurrency))]),
    // Not every room answered: a line only when it is not the plain tour (an extra already found,
    // or a trip over the New Year); else a delay of the supplier would change every list.
    ...(!charges.complete &&
    (charges.required.length > 0 || charges.otherCurrency.length > 0 || charges.dinner !== null)
      ? [words.chargesUnknown]
      : []),
  ];
}
```

#### Правка `apps/api/src/ai/list-words.ts`

Было:

```ts
  /** «сверх этой цены: … - 219 USD; сумму в валюте тура уточнит менеджер» (another currency). */
  chargesApart(parts: readonly ChargeWords[]): string;
}
```

Стало:

```ts
  /** «сверх этой цены: … - 219 USD; сумму в валюте тура уточнит менеджер» (another currency). */
  chargesApart(parts: readonly ChargeWords[]): string;
  /** «обязательные доплаты уточнит менеджер»: not every room answered (stage 10, part 41). */
  chargesUnknown: string;
}
```

#### Правка `apps/api/src/ai/list-words.ts`

Было:

```ts
  chargesApart: (parts) =>
    `бул баадан тышкары: ${parts.map((part) => chargeText(part, KY_DINNER)).join('; ')}; тур валютасындагы сумманы менеджер тактайт`,
};
```

Стало:

```ts
  chargesApart: (parts) =>
    `бул баадан тышкары: ${parts.map((part) => chargeText(part, KY_DINNER)).join('; ')}; тур валютасындагы сумманы менеджер тактайт`,
  chargesUnknown: 'милдеттүү кошумча төлөмдөрдү менеджер тактайт',
};
```

#### Правка `apps/api/src/ai/offer-list-charges.spec.ts`

Было:

```ts
    expect(ky).toContain('➕ жаңы жылдык кечки тамак');
  });
});
```

Стало:

```ts
    expect(ky).toContain('➕ жаңы жылдык кечки тамак');
  });

  describe('not every room answered', () => {
    const partial = (extra: Partial<OfferCharges>) =>
      charges(1_865.66, { complete: false, ...extra });
    const text = (found: OfferCharges) =>
      offerListText({ ...base, offers: [offer()], charges: { innvista: found } });

    it('says the manager asks the rest when an extra is found', () => {
      expect(text(partial({}))).toContain('обязательные доплаты уточнит менеджер');
    });

    it('says it of a trip over the New Year with nothing found', () => {
      const found = partial({
        status: 'unknown',
        total: 1_865.66,
        required: [],
        dinner: 'unknown',
      });
      expect(text(found)).toContain('обязательные доплаты уточнит менеджер');
    });

    it('says nothing of an ordinary tour whose supplier was late', () => {
      const late = partial({ status: 'unknown', total: 1_865.66, required: [], dinner: null });
      expect(text(late)).not.toContain('уточнит менеджер');
    });

    it('says nothing when every room answered', () => {
      expect(text(charges(1_865.66))).not.toContain('уточнит менеджер');
    });
  });
});
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  chargesApart: (parts) =>
    `сверх этой цены: ${parts.map((part) => chargeText(part, RU_DINNER)).join('; ')}; сумму в валюте тура уточнит менеджер`,
};
```

Стало:

```ts
  chargesApart: (parts) =>
    `сверх этой цены: ${parts.map((part) => chargeText(part, RU_DINNER)).join('; ')}; сумму в валюте тура уточнит менеджер`,
  chargesUnknown: 'обязательные доплаты уточнит менеджер',
};
```

#### Правка `apps/api/src/search/final-price.spec.ts`

Было:

```ts
  });

  it('tells a supplier whose API has no booking, and a failure', async () => {
    const off = serviceWith(() => Promise.resolve({ status: 'off' }));
```

Стало:

```ts
  });

  it('remembers why a draft was not taken, as it does the price: no second request', async () => {
    const gds = serviceWith(() => Promise.resolve(priced(1_151.66, 'EUR', true)));
    const gdsOffer = offerOf(2, { currency: 'EUR', raw: { currencyId: '3' } });
    const gdsList = { ...LIST, currency: 'EUR', total: 2_065.66 };
    await gds.service.forOffer(gdsOffer, gdsList);
    expect(await gds.service.forOffer(gdsOffer, gdsList)).toMatchObject({ reason: 'gds' });
    expect(gds.asked).toHaveLength(1);

    const other = serviceWith(() => Promise.resolve(priced(1_263.11, 'EUR')));
    await other.service.forOffer(offerOf(3), LIST);
    expect(await other.service.forOffer(offerOf(3), LIST)).toMatchObject({
      reason: 'other_currency',
    });
    expect(other.asked).toHaveLength(1);
  });

  it('tells a supplier whose API has no booking, and a failure', async () => {
    const off = serviceWith(() => Promise.resolve({ status: 'off' }));
```

#### Правка `apps/api/src/search/final-price.ts`

Было:

```ts
export class OfferFinalPrice {
  /** The drafts of the prices, by the supplier, the id of the price and its currency. */
  readonly #kept = new Map<string, { until: number; value: number }>();

  constructor(
```

Стало:

```ts
export class OfferFinalPrice {
  /** The drafts of the prices, by the supplier, the id of the price and its currency. */
  readonly #kept = new Map<string, { until: number; value: RoomDraft }>();

  constructor(
```

#### Правка `apps/api/src/search/final-price.ts`

Было:

```ts
    const key = JSON.stringify([room.supplierId, room.externalOfferId, currencyId]);
    const kept = this.#kept.get(key);
    if (kept !== undefined && kept.until > Date.now()) return { price: kept.value };
    const late = new AbortController();
    const timer = setTimeout(() => {
```

Стало:

```ts
    const key = JSON.stringify([room.supplierId, room.externalOfferId, currencyId]);
    const kept = this.#kept.get(key);
    if (kept !== undefined && kept.until > Date.now()) return kept.value;
    const late = new AbortController();
    const timer = setTimeout(() => {
```

#### Правка `apps/api/src/search/final-price.ts`

Было:

```ts
      );
      if (said.status === 'off') return { reason: 'off' };
      if (said.gdsFlight) return { reason: 'gds' };
      if (said.currency !== room.currency.trim().toUpperCase()) return { reason: 'other_currency' };
      this.#keep(key, said.price);
      return { price: said.price };
    } catch (error) {
      this.logger.warn(
```

Стало:

```ts
      );
      if (said.status === 'off') return { reason: 'off' };
      // What the supplier said is kept, a price or why there is none (a scheduled flight, another
      // currency); a failure and «off» are not.
      if (said.gdsFlight) return this.#keep(key, { reason: 'gds' });
      if (said.currency !== room.currency.trim().toUpperCase()) {
        return this.#keep(key, { reason: 'other_currency' });
      }
      return this.#keep(key, { price: said.price });
    } catch (error) {
      this.logger.warn(
```

#### Правка `apps/api/src/search/final-price.ts`

Было:

```ts
  }

  #keep(key: string, price: number): void {
    this.#kept.delete(key);
    if (this.#kept.size >= FINAL_PRICES_KEPT) {
```

Стало:

```ts
  }

  #keep(key: string, draft: RoomDraft): RoomDraft {
    this.#kept.delete(key);
    if (this.#kept.size >= FINAL_PRICES_KEPT) {
```

#### Правка `apps/api/src/search/final-price.ts`

Было:

```ts
      if (oldest !== undefined) this.#kept.delete(oldest);
    }
    this.#kept.set(key, { until: Date.now() + FINAL_PRICE_TTL_MS, value: price });
  }
}
```

Стало:

```ts
      if (oldest !== undefined) this.#kept.delete(oldest);
    }
    this.#kept.set(key, { until: Date.now() + FINAL_PRICE_TTL_MS, value: draft });
    return draft;
  }
}
```

#### Правка `apps/api/src/search/offer-charges-read.spec.ts`

Было:

```ts
  });

  it('does not ask again for a minute after a failure', async () => {
    const { service, asked } = serviceWith({ extras: () => Promise.resolve(null) });
```

Стало:

```ts
  });

  it('does not wait again for a request that was late once (the second list is not slowed)', async () => {
    vi.useFakeTimers();
    const { service, asked } = serviceWith({ extras: () => new Promise(() => undefined) });

    const first = service.chargesFor([ROOM_ONE], LIST_EXTRAS_WAIT_MS);
    await vi.advanceTimersByTimeAsync(LIST_EXTRAS_WAIT_MS);
    expect((await first).get(ROOM_ONE.id)?.complete).toBe(false);

    // No timer is advanced: the second read must not wait at all.
    expect(
      (await service.chargesFor([ROOM_ONE], LIST_EXTRAS_WAIT_MS)).get(ROOM_ONE.id)?.complete,
    ).toBe(false);
    expect(asked).toHaveLength(1);
  });

  it('does not ask again for a minute after a failure', async () => {
    const { service, asked } = serviceWith({ extras: () => Promise.resolve(null) });
```

#### Правка `apps/api/src/search/offer-charges.spec.ts`

Было:

```ts
      'New Year Dinner',
      'Новогодний ужин',
    ]) {
      expect([name, isDinner(name)]).toEqual([name, true]);
    }
    for (const name of ['Питание: Buffet dinner (once per stay)', 'Трансфер: Group', 'Экскурсии']) {
      expect([name, isDinner(name)]).toEqual([name, false]);
    }
```

Стало:

```ts
      'New Year Dinner',
      'Новогодний ужин',
      'NEW YEAR GALA DINNER',
    ]) {
      expect([name, isDinner(name)]).toEqual([name, true]);
    }
    for (const name of [
      'Питание: Buffet dinner (once per stay)',
      'Трансфер: Group',
      'Экскурсии',
      'Galaxy Hotel',
      'Galata',
    ]) {
      expect([name, isDinner(name)]).toEqual([name, false]);
    }
```

#### Правка `apps/api/src/search/offer-charges.ts`

Было:

```ts

/** The words of a New Year dinner, in the names of the suppliers (Kompas, Crystal Bay, 2026-12-01). */
const DINNER_WORDS = /gala|гала|new\s*year|новогод|праздничн\S*\s+ужин|christmas|рождеств/iu;

/** Whether a name of an extra or of a line of the package is of a New Year dinner. */
```

Стало:

```ts

/** The words of a New Year dinner, in the names of the suppliers (Kompas, Crystal Bay, 2026-12-01). */
const DINNER_WORDS =
  /(?<!\p{L})(?:gala|new\s*year)(?!\p{L})|гала[\s-]*(?:ужин|вечер)|новогодн|праздничн\S*\s+ужин/iu;

/** Whether a name of an extra or of a line of the package is of a New Year dinner. */
```

#### Правка `apps/api/src/search/offer-contents.ts`

Было:

```ts
export const LIST_EXTRAS_WAIT_MS = 6_000;
/** The variants of a list whose extras are asked at most (a list of the variants of a hotel is longer). */
export const LIST_CHARGES_MAX = 12;

/** What of an offer the contents need. */
```

Стало:

```ts
export const LIST_EXTRAS_WAIT_MS = 6_000;
/** The variants of a list whose extras are asked at most (a list of the variants of a hotel is longer). */
export const LIST_CHARGES_MAX = 20;

/** What of an offer the contents need. */
```

#### Правка `apps/api/src/search/offer-contents.ts`

Было:

```ts
  /** Requests of extras under way, by extrasKeyOf. */
  readonly #extrasLoading = new Map<string, Promise<PaidExtra[] | null>>();

  constructor(
```

Стало:

```ts
  /** Requests of extras under way, by extrasKeyOf. */
  readonly #extrasLoading = new Map<string, Promise<PaidExtra[] | null>>();
  /** Until when a request under way is not waited for again (it was late once), by extrasKeyOf. */
  readonly #extrasLate = new Map<string, number>();

  constructor(
```

#### Правка `apps/api/src/search/offer-contents.ts`

Было:

```ts
    const failedUntil = this.#extrasFailed.get(key);
    if (failedUntil !== undefined && failedUntil > now) return null;
    let loading = this.#extrasLoading.get(key);
    if (loading === undefined) {
      loading = this.#askExtras(key, offer).finally(() => {
        this.#extrasLoading.delete(key);
      });
      this.#extrasLoading.set(key, loading);
    }
    return within(loading, waitMs, null);
  }
```

Стало:

```ts
    const failedUntil = this.#extrasFailed.get(key);
    if (failedUntil !== undefined && failedUntil > now) return null;
    // A request under way that was late once is not waited for again (the next list of the same
    // lead would wait twice).
    const lateUntil = this.#extrasLate.get(key);
    if (this.#extrasLoading.has(key) && lateUntil !== undefined && lateUntil > now) return null;
    let loading = this.#extrasLoading.get(key);
    if (loading === undefined) {
      loading = this.#askExtras(key, offer).finally(() => {
        this.#extrasLoading.delete(key);
        this.#extrasLate.delete(key);
      });
      this.#extrasLoading.set(key, loading);
    }
    const LATE = Symbol('late');
    const got = await within<PaidExtra[] | null | typeof LATE>(loading, waitMs, LATE);
    if (got !== LATE) return got;
    this.#extrasLate.set(key, Date.now() + LIST_EXTRAS_WAIT_MS);
    return null;
  }
```

#### Правка `apps/api/src/search/search-store.ts`

Было:

```ts
        .update(offers)
        .set({ raw: sql`${offers.raw} || ${JSON.stringify({ [CHARGES_RAW_KEY]: one })}::jsonb` })
        .where(eq(offers.id, id));
    }
  }
```

Стало:

```ts
        .update(offers)
        .set({ raw: sql`${offers.raw} || ${JSON.stringify({ [CHARGES_RAW_KEY]: one })}::jsonb` })
        .where(
          and(
            eq(offers.id, id),
            // A worse answer (not every room) never replaces a complete one kept before.
            one.complete
              ? sql`true`
              : sql`coalesce((${offers.raw}->${CHARGES_RAW_KEY}->>'complete')::boolean, false) = false`,
          ),
        );
    }
  }
```

#### Правка `apps/api/test/search-store.int-spec.ts`

Было:

```ts
  });

  it('stores nothing of a search when one of its offers is refused', async () => {
    const queryHash = freshHash();
```

Стало:

```ts
  });

  it('does not replace charges of every room by those of some of them', async () => {
    const search = await save();
    const [first] = await store.page(search.id, 1, 1);
    const whole: OfferCharges = {
      status: 'none',
      complete: true,
      tour: 1001,
      currency: 'USD',
      total: 1001,
      required: [],
      otherCurrency: [],
      optional: [],
      dinner: null,
    };
    const part: OfferCharges = { ...whole, status: 'unknown', complete: false };

    await store.keepCharges(new Map([[first!.id, part]]));
    expect((await store.findOffer(first!.id))?.raw).toMatchObject({ aminCharges: part });
    await store.keepCharges(new Map([[first!.id, whole]]));
    await store.keepCharges(new Map([[first!.id, part]]));
    expect((await store.findOffer(first!.id))?.raw).toMatchObject({ aminCharges: whole });
  });

  it('stores nothing of a search when one of its offers is refused', async () => {
    const queryHash = freshHash();
```

#### Правка `apps/api/test/test-chat-api.int-spec.ts`

Было:

```ts
      createdAt: new Date(Date.now() - 6 * 60_000),
```

Стало (тест падал и на `main`: `TEST_CHAT_WAIT_MS` стал 10 минут, а «старый» ход был 6 минут; импорт `TEST_CHAT_WAIT_MS` из `@amin/contracts`):

```ts
      createdAt: new Date(Date.now() - TEST_CHAT_WAIT_MS - 60_000),
```

---

## Выводы применения

Применено один раз к ветке `stage-10-part-41` (worktree `.worktrees/s10p41`) от `main` `6af568f6`, 2026-12-01.

- **Задача 1.** Шаг 2: samo-offer-contents — 4 failed (`[]`/`""` читались как `null`); samo-errors-api — 1 failed (ответ `api` — не ошибка); booking-actions — 2 failed (`BOOKING_CALC_ACTIONS` нет); samo-adapter-extras-calc — 7 failed (`adapter.getOfferExtras is not a function`). Шаг 4: `types-ok`; samo-offer-contents 31/31, samo-errors-api 2/2, samo-errors 63/63, booking-actions 2/2, offer-contents 14/14, samo-transport 54/54, samo-transport-failures 7/7, samo-live-samples 13/13, samo-adapter-extras-calc 7/7, offer-package 3/3, offer-flights 3/3, offer-card (админка) 17/17; `samo-adapter.spec.ts` упал (список возможностей без `bookingCalc`) и `samo-adapter-offer-contents.int-spec.ts` — 2 failed (`""` теперь `[]`) — правки добавлены в шаг 1, после 11/11 и 9/9; все `src/suppliers` 349/349. Prettier переформатировал 4 файла — текст плана заменён. Коммит `01cc2e65`.
- **Задача 2.** Шаг 2: нет модуля `./offer-charges.js`. Шаг 4: `types-ok`; offer-charges 11/11. Prettier — текст плана заменён. Коммит `66108ceb`.
- **Задача 3.** Шаг 2: offer-charges-read — 5 failed (`service.chargesFor is not a function`); search-store (part 41) — `store.keepCharges is not a function`. Шаг 3 при первом применении: `tsc` — TS2871 («This expression is always nullish») в `#charges` — выражение переписано (`fromRead`, `fromKept`), текст плана исправлен. Шаг 4: `types-ok`; offer-charges-read 6/6, offer-charges 11/11, offer-contents 14/14, offer-list-facts 6/6; с базой: search-store 15/15, offer-contents-api 3/3. Коммит `f9cd389d`.
- **Задача 4.** Шаг 2: offer-list-charges — 8 failed (цена без доплат, строки «в том числе …» нет, ужина и внутреннего перелёта в составе нет). Шаг 4: `types-ok`; offer-list-charges 9/9, offer-list 54/54, offer-list-includes 10/10, offer-list-instagram 5/5, offer-list-kyrgyz 9/9, list-language 2/2, list-facts 11/11. Коммит `8d151cca`.
- **Задача 5.** Шаг 2: list-charges — 6 failed (`chargesForAi is not a function`); ai-charges-tool — 2 failed; ai-offer-details-tool — 6 failed (`paid_extras`, цена тура); prompt-additions — 1 failed (правило прежнее). Шаг 3 при первом применении: `tsc` — у `ShownOffer` спеки нет `resortExternalId`, `rank`, в `ai-tools.ts` не импортирован `OfferContentsResponse` — правки добавлены в шаги 1 и 3. Шаг 4: `ai-offer-details-tool.spec.ts` › «tells the model that the texts of the hotel are data…» упал и на `main` `6af568f6` (ждёт «предложи оформить заявку», убранное частью 39) — правка в шаг 1; добавлен тест примечания заявки с доплатами (`ai-leads.int-spec.ts`, прошёл сразу — код уже применён); после: `types-ok`; list-charges 6/6, ai-charges-tool 2/2, ai-offer-details-tool 26/26, prompt-additions 14/14, offer-list-charges, ai-tools, ai-rooms-tool, ai-rooms-agency, ai-hotel-rooms-tool, ai-hotel-search-tool, ai-hotel-variants-tool, ai-model-picks, ai-list-flights, ai-lead-ages, ai-lead-phone, ai-context, ai-new-condition, ai-first-message, ai-turn-choice — все проходят; offer-charges-read 6/6, offer-contents 14/14, offer-list-facts 6/6; с базой: ai-leads 15/15, ai-context 11/11, ai-tools 19/19. Prettier переформатировал три блока «Стало» — текст плана заменён. Коммит `8bee83e0`.
- **Задача 6.** Шаг 2: final-price — нет модуля `./final-price.js`; ai-charges-tool — 4 failed; settings.spec — 2 failed. Шаг 4: test-chat-tools — 1 failed (тестовый чат не передаёт новый аргумент `AiTools`) — правки `test-chat-tools.ts`, `test-chat-runner.ts` и спеки добавлены в шаги 1 и 3; ai-charges-tool — 1 failed (данные теста: 3 787,4 округляется до 3 787, не до 3 788) — 3 787,6, текст плана исправлен. Шаг 5: eslint — `prefer-promise-reject-errors` в спеке и `await-thenable` в `forOffer` — исправлено, текст плана тоже. После: `types-ok`; settings.spec 140/140, final-price 7/7, ai-charges-tool 4/4, list-charges 7/7, ai-offer-details-tool 26/26, ai-lead-ages 4/4, ai-lead-phone 3/3, test-chat-tools 4/4, settings.service 14/14, setting-text 13/13; settings-page (админка) — проходит; с базой: ai-leads 15/15, settings-api 35/35, settings-service 2/2, test-chat-runner 12/12. Коммит `e1a2b787`.
- **Задача 7.** Счётчики: `4`; `6`, `1`; `1`. Шаг 2: prompt-additions-extras — нет файла `0081_sales_extras.sql` (`ENOENT`); migrate (part 41) — `SALES_EXTRAS_LINES is not iterable`. Шаг 4: заменяемая строка в активном тексте — с коротким дефисом (миграция 0064 переписала начало строк): «- Платные доп. услуги …», а не «— …» из `SALES_ADDITION` — строки `SALES_EXTRAS_LINES` и миграции исправлены, спека сверяет с `SALES_ADDITION` через замену дефиса; `when` 0081 `1796100000000` позже сегодняшнего дня (тест порядка дат) — `1796050000000`; версии `system.sales` во всех миграциях (17 → 18) — правки `migrate`, `prompts-store`, `prompts-api`, `ai-context`, `ai-tables` добавлены в шаг 1. После: `types-ok`; prompt-additions-extras 4/4, prompt-additions-manner 5/5, prompt-additions 14/14; с базой: migrate 34/34, hotel-tables 7/7, deals-transfer 22/22, prompts-store 11/11, prompts-store-outage 2/2, prompts-api 9/9, prompts-edit-api 5/5, ai-context 11/11, ai-tables 14/14, schema 12/12; `drizzle-kit check` — «Everything's fine». Коммит `c4a8a179`. Полный `pnpm check` задачи 8 (первый прогон: 9 failed из 6041) нашёл ещё: тексту продаж повторные прогоны всех миграций в тестах `hotel-details-tables`, `hotel-text-migration`, `photo-tables`, `voice-tables` прибавляли блок 0061 снова (его первая строка после 0064 — с коротким дефисом) и выходили за 20 000 знаков промпта (`prompts_content_check`): блок 0081 сокращён до трёх строк (949 → 493 знака), строка замены — короче, миграция не меняет текст, который стал бы длиннее 20 000 (тест в `migrate.int-spec.ts`), `hotel-text-migration` возвращает текст продаж после каждого прогона; текст свежей базы после 0081 — 17 279 знаков. Эти правки внесены в задачу 7 и закоммичены с задачей 8.
- **Задача 8.** Шаг 2: ai-eval-extras — 5 failed (сценариев нет). Шаг 4: `types-ok`; ai-eval-extras — 2 failed (выходы инструментов в запросах — JSON внутри JSON: `\"new_year_dinner\":\"required\"`) — проверка через `toMatch(/new_year_dinner\W+required/u)`, текст плана исправлен; после: ai-eval-extras 5/5, ai-eval 47/47, ai-eval-handoff-later 7/7, ai-eval-manner 7/7, ai-eval-rooms-hotel 2/2, ai-eval-flights 6/6, eval-checks 34/34, eval-world 32/32, ai-eval-list-kyrgyz 2/2, ai-eval-dates-airline 7/7. Шаг 5: полный `pnpm check`, первый прогон — 9 failed из 6041: известный `samo-prices.spec.ts › a large answer`; четыре теста повторного прогона миграций (длина текста продаж — см. задачу 7); `samo-adapter-search.spec.ts` (возможности адаптера без `bookingCalc`), `supplier-probe.spec.ts` (`extras` 0 вместо `null` у `""`) — правки в шаг 1 задачи 1; `settings-in-texts.spec.ts` (отпечаток `AI_RULES`) — правка в шаг 1 задачи 5. Второй прогон: typecheck, lint, format — чисто; тесты 6041 из 6042 (604 файла), упал только известный нестабильный `samo-prices.spec.ts › a large answer`; `pnpm build` отдельно (в `check` не дошёл из-за этого теста) — contracts, admin, api Done. `check-files.mjs` — 31 файл: 27 совпадают, 4 (`offer-charges.ts`, `list-charges.ts`, `list-charges.spec.ts`, `ai-charges-tool.spec.ts`) созданы и потом изменены правками следующих задач — блок «Создайте» и все правки плана, применённые к нему по порядку, дают файл ветки байт в байт (проверено скриптом).
