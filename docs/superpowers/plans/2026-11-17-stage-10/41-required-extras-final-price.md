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
11. **Миграция 0081** — новая версия активного `system.sales`: строка 0058 «Платные доп. услуги не перечисляй списком и не предлагай в каждом ответе: предложи одну-две к месту или когда клиент спросит» заменена (необязательные — только по прямому вопросу; об обязательных — всегда), блок «Цена с доплатами и новогодний ужин» в конце, если его нет. Идемпотентно, как 0079.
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

