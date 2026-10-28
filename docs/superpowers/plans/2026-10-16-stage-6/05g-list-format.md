# Этап 6, часть 5g. «Формат подборки»: список вариантов пишет код и отправляет клиенту отдельным сообщением — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ] `) syntax for tracking.

**Основа — `main` `c28be01`** (часть 5f слита и выложена; в журнале 42 миграции (`0000`–`0041`), последняя `0041_hotel_copies`). Рабочая ветка `stage-6-list-format` (worktree `$S/format-run`, `S=/private/tmp/claude-501/-Users-gulbadam-Desktop-Own-untitled-folder/05ff7293-c1d9-4aba-9f40-ed3079fc8e8c/scratchpad`). **Миграции нет. Контракты не меняются. React не правится.**

**Порядок работы над этой частью — решения владельца 2026-10-27 и 2026-10-28** (короткая схема, без циклов проверки, затем выкладка). План начал fable (шапка, решения, ограничения, тексты промптов) и упёрся в предел; **по решению владельца 2026-10-28 план дописал и применил opus** — текст сразу с полным кодом, применён **один раз** к рабочей ветке задача за задачей (тест падает → код → тест проходит → `pnpm check` → коммит), с настоящими выводами и числами; отдельной сборки кода до плана и второго прогона нет. Затем слияние, push, выкладка и шаги координатора (задача 4). **Построчной проверки, волны исправлений и итоговой проверки у этой части нет** (отступление от `PROCESS.md`, шаги 2–4, по слову владельца; записано в карте этапа — задача 3).

**Замечания владельца (2026-10-28, по настоящим ответам AI после части 5e).** (1) В ответе об одном варианте было две ссылки — на страницу отеля и на тур (`kompastour.com/kg/rus/tours/…&tour_id=0x430A…`, ≈ 600 знаков): «ссылка должна быть короткой… отправлять только 1 ссылку именно на отель, а не ещё и на тур». (2) Подборка пришла с номерами №1, №3, №4, №7, №8 — модель показала часть из восьми и сохранила их номера: «нумерация неправильная». (3) Формат подборки — ручной стиль турфирмы (эмодзи и строки сохранить): даты вылета и возвращения; «Хайнань из Алматы»; «В стоимость входит:» — ✈️ авиаперелёт (авиакомпания), 🚗 групповой трансфер аэропорт–отель–аэропорт, ➕ мед. страховка, 🍽️ питание, 📆 дни / ночи, 👫 состав, 💰 «цены актуальны на момент просчёта»; затем каждый отель: название со звёздами и районом, строка «BB    Deluxe Twin bed Room / DBL+EXB» (питание, номер, размещение — как пишет поставщик), цена, одна ссылка (Booking.com, иначе страница Kompas). Ответы владельца на вопросы: перед каждым отелем — «№1 …» (клиент выбирает по номеру); номер и питание — словами поставщика, только капс поставщика привести к обычному регистру (это заменяет правило 5d «тип номера переводи коротко по-русски»); названия отелей капсом — тоже к обычному регистру (перенос 5d); 5 отелей в подборке (владелец ставит «Поиск → вариантов для AI» = 5 в админке; код работает при любом значении); авиакомпания — из поля `tour` цены SAMO («HN: Санья из Алматы (BLOCK: Air Astana)», хранится в `offers.raw.tour`), класс — `freights.econom.class`; состав пакета один у обоих поставщиков (`PACKAGE_INCLUDES`, 5d); метода SAMO для состава пакета в справке нет — состав пишется кодом; дата возвращения — `check_out`, ночи тура против ночей в отеле (`hotel_nights`, `nights_difference`); если варианты подборки различаются датой, ночами или питанием — поле переезжает из шапки в строки отелей.

**Решения части** (направление — задание владельца и рекомендация координатора; подробности выбраны здесь; строки, которые opus поправил против начала плана fable, помечены «(opus)» с причиной):

| Что | Значение | Почему | Где |
| --- | --- | --- | --- |
| Кто пишет список | **Код** (`ai/offer-list.ts`, `offerList`): инструменты `search_tours` и `get_hotel_variants` возвращают `ToolOutcome.list` (`ReplyList`: `kind`, `text`, `count`); `AiTurn` несёт последний в `AiTurnReply.list`; `AiReplies` → `OutgoingMessages.queueReply` ставит его в очередь **вторым сообщением AI сразу после текста ответа, перед фото** (как фото части 5c: та же транзакция, тот же `handoff_final`, `message.send` держит порядок) | Нумерация, одна ссылка на отель, состав шапки и полнота списка — гарантии кода, а не модели (обе ошибки владельца — ошибки модели в тексте). Модель не выписывает ≈ 1,5 КБ списка (меньше токенов и времени; в 5c список из 8 со ссылками не влез в 2 000 токенов). Текст ответа первым: в нём приветствие первого ответа и вступление («подобрала 5 вариантов — список ниже»); вопрос в конце вступления читается нормально, а разрезать текст модели кодом нельзя | задача 1 |
| Откуда строки списка | После `shown.number(...)` инструмент берёт **текущую подборку диалога** (`ConversationOffers.current`, новый метод; `currentPlaced` для миров тестового чата и `ai-eval`) — `ShownOffer` с `index` (место «№n») и `raw` (размещение, `checkOut`, `hotelNights`, `tour`, `flightClass`); ссылки — из `found.offers` (`hotelLink`). Модели в `offers` отдаются те же строки (`shownView`: `offerView` + `placement`) | Список, `offers` модели, «Сведения хода» и `find` построены из одного источника — того, что код считает показанным (места `placeOffers` идут 1…N подряд); контракт `OfferSummary` не меняется (в нём нет `raw`) | задача 1 |
| Ничего не найдено | Пустой ответ поиска — ни `current`, ни списка, ни `customer_gets_list` (opus) | Иначе ушла бы прежняя подборка (она остаётся текущей) | задача 1 |
| Миры тестового чата и `ai-eval` | `number` отмечает показанные в этом вызове (`shownAt` по счётчику показов), `current` — подборка, показанная последней (opus) | Поиск тестового чата настоящий, с кешем: повтор того же поиска отдаёт те же предложения — без отметки текущей осталась бы подборка с наибольшими номерами, и список ушёл бы не тот | задача 1 |
| Шапка | Даты «28.12.2026-05.01.2027» (дефис, как у владельца; вылет – `raw.checkOut`, без него или раньше вылета — вылет + ночи); «Хайнань из Алматы» (один курорт в запросе — он, иначе страна, с заглавной; город вылета — из запроса, «из Бишкека/Алматы/Астаны» правилом окончаний `fromCity`); «В стоимость входит:»; ✈️ «авиаперелёт (Air Astana, эконом)» — авиакомпания из `raw.tour` только из последних скобок с меткой капсом («BLOCK:», «GDS:»), класс из `raw.flightClass`, и то и другое — только когда одинаковы у всех вариантов (opus: начало плана брало «до трёх разных через « / »» — в одной строке шапки нельзя сказать, у какого отеля какая); 🚗 «групповой трансфер аэропорт–отель–аэропорт»; ➕ «медицинская страховка» (`PACKAGE_LINES`); 🍽️ питание словами (BB — «питание на базе завтрака» как у владельца, HB — «полупансион (завтрак и ужин)», FB — «полный пансион (завтрак, обед и ужин)», AI — «всё включено», UAI — «ультра всё включено», RO/OB/ROOM ONLY — «без питания»; неизвестное — «питание <как у поставщика>»; opus: без кода в скобках — код и так в строке отеля); 📆 «9 дней / 8 ночей» (дни = ночи + 1; ночей в отеле меньше — «(в отеле 7 ночей — перелёт ночной)»); 👫 «2 взрослых, 1 ребёнок (7 лет)»; 💰 **«цены актуальны на момент просчёта»** — дословно строка владельца (opus: в начале плана было «…на момент подбора, точную сумму подтвердит менеджер»; про менеджера модель скажет на вопрос — `AI_RULES`) | Формат владельца построчно; слова вместо кодов там, где владелец их писал словами; расхождение ночей объясняется словами 5d | задача 1 |
| Различия внутри подборки | Даты/ночи/ночи в отеле разные → первая строка «Вылет с 15.11.2026 по 20.11.2026», без 📆, у каждого отеля строка «📅 15.11.2026-21.11.2026, 7 дней / 6 ночей»; питание разное → «🍽️ питание — у каждого варианта своё, указано в его строке» (код питания и так в строке отеля) | Поиск по окну дат и ночей даёт разные даты у отелей; шапка не должна врать | задача 1 |
| Строка отеля | «№1 Название 4* (Курорт)» (знаки звёзд в конце названия поставщика — «Hotel*», «Hotel 4*», «Hotel,» — снимаются, звёзды из `stars`) / «BB    Deluxe Twin bed Room / DBL+EXB» (питание — как у поставщика, 4 пробела, номер, « / » и размещение из `raw.placement`, если есть) / «4 212 USD» (целая сумма, `formatMoney`; сом не пишется) / одна ссылка. Перед каждым отелем пустая строка | Строки владельца; сом загромождает список, модель знает `price_kgs` и назовёт по вопросу | задача 1 |
| Подборка вариантов отеля (`get_hotel_variants`) | Тот же список с `kind: 'variants'`: вторая строка — «Milana Beach Resort & Spa 4* (Фукуок), вылет из Бишкека», ссылка отеля один раз под ней; каждый вариант — «№1 BB    Garden Bungalow / 2 ADL + 1 CHD» и цена. Город вылета — `HotelVariantsResult.departure` (из запроса поиска вариантов, необязательное поле) | Один отель — название и ссылка не повторяются; состав пакета тот же | задача 1 |
| Регистр слов поставщика | `supplierCase` (`ai-format.ts`): текст целиком капсом → каждое слово с заглавной («SUN SEA SAND PATONG PHUKET» → «Sun Sea Sand Patong Phuket», «TWIN ROOM NO VIEW» → «Twin Room No View», «ROOM ONLY» → «Room Only»); слова со строчными не трогаются («Deluxe Twin bed Room»); коды поставщика (`KEEP_CAPS`: BB, HB, AI, UAI, RO, ADL, CHD, INF, DBL, SGL, TWN, TRPL, EXB, STD, ROH, SV, GV, PV, …) и римские цифры остаются капсом («DBL+EXB», «2 ADL + 1 CHD», «Resort II»). Так же — `roomForAi`, `placementForAi`, название отеля, курорт и питание в `offerView`, название в `offerLine`, питание в `includes`: модель и клиент читают одни слова | Правило владельца «как пишет поставщик, только капс — к обычному регистру»; модель не переводит номер, иначе клиент не найдёт его в списке | задача 1 |
| Ссылки | В списке — одна на отель, короткая: `customerLink` оставляет только `https://`, убирает `?…` и `#…`; Booking (`normalizeBookingUrl` уже без параметров) или страница Kompas. **Ссылка на тур модели не даётся**: из `get_offer_details` убран `tour_link`, из `offerView` — `link` (в ответах инструментов ссылка только в `hotel_link` подробностей); `AI_RULES`: ссылку на тур не давать, в ответе с подборкой ссылок не писать. Для менеджера `tourLink`/`links.tour` в результатах поиска и карточке тура остаются (`HotelLinks` не меняется) | Слово владельца (одна короткая ссылка на отель); у модели нет пути получить ссылку на тур | задача 1 |
| Оговорка о ценах | Строка 💰 в каждом списке (стиль владельца); `AI_RULES`: модель её не пишет, о точной сумме — менеджер при бронировании, если клиент спросит; флаг «оговорка уже была» в «Сведениях хода» (`PRICE_DISCLAIMER` /актуальн/) срабатывает на сообщение со списком — лишняя страховка остаётся | Владелец повторяет строку в каждой подборке; правило 5d «один раз за диалог» снимается | задача 1 |
| Что видит модель | `search_tours`/`get_hotel_variants`: `offers` (как раньше, плюс `placement`, без `link`), `customer_gets_list: true`, `message` (`LIST_SENT`: список уйдёт клиенту отдельным сообщением — варианты не перечислять, цены и ссылки не писать, оговорку не добавлять, сказать, что подобрано, посоветовать один-два номера с причиной, задать вопрос; у вариантов — ещё `VARIANTS_LISTED`: номера заново, по ним работают инструменты). `AI_RULES`: «Список вариантов клиенту отправляет система… варианты из подборки не отбирай»; «Тип номера, размещение и питание называй словами поставщика»; одна ссылка — `hotel_link`; «Один ход — одно сообщение клиенту (список вариантов и фото система отправляет сама, отдельно)». Описания трёх инструментов — согласованно. Тексты промптов владельца не трогаются, но пп. 4, 5, 7 «Продаж» противоречат (ссылка на тур, список строками) — новый текст для администратора в разделе «Тексты промптов» | Правила кода сильнее промптов, но промпт не должен тянуть в другую сторону | задача 1; раздел «Тексты промптов» |
| Класс перелёта | `flightClassOf` (`samo-prices.ts`): `freights.econom.class` (2025.11: `ECONOM` или пусто) → `details.flightClass` → `offers.raw.flightClass` (`RawSchema.flightClass`); в списке «эконом», когда класс один у всех; пусто — только авиакомпания | Слово владельца; в живых ответах Kompas `class` пустой (справка, находка 14) — тогда строка без класса | задача 1 |
| Время отправки списка | Задача `message.send` списка несёт `typingSince` хода, как ответ (opus) | Клиент видел «печатает…» весь ход; без этого список «печатался» бы ещё до `pace.typingMaxSeconds` после ответа | задача 1 |
| Состав пакета у SAMO | Метода нет ни в справке (`06-samo-api-reference.md`), ни в публичных описаниях; верхнеуровневое `extendedInfo` ответа `SearchTour_PRICES_COMPACT` не изучено — перенос (проба позже, счётно: только имена ключей) | Владелец подтвердил одинаковый состав у обоих поставщиков (5d) — фиксированные строки верны сегодня | карта, переносы |
| Тестовый чат | `ai_test_turns.reply` = текст ответа + пустая строка + список (`TestChatRunner`); панель не меняется (`pre-wrap`); в историю следующего хода уходит то же; отчёт — как был (`offers` у инструмента) | Без правки React видно и текст, и список; модель следующего хода видит список как и в настоящем диалоге | задача 1 |
| `ai-eval` | Список — второе сообщение AI в истории диалога; проверки: `list_missing` (инструмент дал `customer_gets_list`, списка нет), `list_numbers` (строки «№n» не 1…N подряд или N ≠ числу `offers` инструмента), `list_links` (ссылка на тур, ссылка с `?`/`#` или длиннее 200, ссылок больше, чем отелей; у вариантов — больше одной), `link_in_reply` (в тексте ответа с подборкой есть адрес); `mentions` ищется в ответе и списке (цена `1 197` сценария `ru-25` — в списке). Мир даёт отелям выдуманные ссылки Booking и длинные ссылки тура (`EVAL_HOTEL_LINKS` — и для `get_offer_details`), новый диалог `ru-26-hotel-link` («пришлите ссылку на отель №2»: в ответе ссылка Booking, нет `/tours/` и `tour_id`; сценариев 30 — предел теста) (opus: диалог и ссылки подробностей) | Правки владельца (нумерация, одна ссылка, без ссылки на тур) проверяются каждым прогоном | задача 2 |
| Язык списка | Русский (шаблон владельца); кыргызскому клиенту — тоже русский список (проверка `language` в `ai-eval` — только по тексту ответа) | Слова турфирмы и названия отелей и так русские/латиница; перенос, если владелец захочет кыргызский шаблон | — |
| Что не делается | Миграция; контракты; настройки; React; кыргызский шаблон; сом в списке; состав пакета из API | — | — |

**Goal:** После части: (а) после `search_tours` и `get_hotel_variants` клиент получает два сообщения — короткий ответ модели и список вариантов, написанный кодом в формате турфирмы: номера №1…№N подряд ровно по показанным вариантам, у каждого отеля одна короткая ссылка, слова поставщика в обычном регистре, даты, состав пакета, ночи, состав, строка о ценах; (б) ссылки на тур клиент не получает ни в списке, ни в подробностях; менеджер видит её в карточке тура; (в) модель называет номера, питание и размещение словами поставщика (без перевода), ссылки в ответе с подборкой не пишет, оговорку не повторяет; (г) тестовый чат показывает список под ответом, `ai-eval` проверяет список каждым прогоном; (д) проверка на сервере — тестовый чат по двум случаям владельца и `ai-eval`.

**Architecture:** Формат (`ai/offer-list.ts`, новый, чистые функции): `customerLink`, `airlineOf`, `flightClassWords`, `mealWords`, `partyWords`, `nightsWords`, `fromCity`, `plural`, `dayOf`, `offerListText(input)`, `offerList(input)` → `ReplyList | null`; `PACKAGE_LINES`, `PRICE_LINE`. Тип (`conversations/reply-list.ts`, новый): `ReplyList { kind, text, count }`. Регистр (`ai/ai-format.ts`): `supplierCase`, `roomForAi`, `placementForAi`, `offerView(offer, index, placement)` без `link`, `offerLine(offer, index, placement)`. Инструменты (`ai/ai-tools.ts`): `ToolOutcome.list`, `shownView`, `linksOf`, `LIST_SENT`, `VARIANTS_LISTED`; `search_tours`/`get_hotel_variants` → `list` из `shown.current`; `get_offer_details` без `tour_link`, с `placement`; `Pick<ConversationOffers, 'number' | 'find' | 'current'>`. Подборки (`ai/conversation-offers.ts`): `currentPlaced`, `current(conversationId)`; миры (`test-chat-world.ts`, `eval-world.ts`) — `current`, отметка показа. Ход (`ai/ai-turn.ts`): `AiTurnReply.list`; задача (`ai/ai-replies.ts`) → `OutgoingMessages.queueReply({ list })` → `#queueList` (`channels/outgoing-messages.ts`). Контекст (`ai/ai-context.ts`): `AI_RULES`, строка подборки с размещением. Поставщик (`suppliers/samo/samo-prices.ts`): `flightClassOf` → `details.flightClass`; `search/offer-details.ts`: `RawSchema.flightClass`; `search/hotel-variants.ts`: `departure` в результате. Тестовый чат (`test-chat-runner.ts`): ответ + список. `ai-eval` (`eval-checks.ts`, `ai-eval.ts`, `eval-world.ts`, `eval-scenarios.ts`): `EvalTurn.list`, четыре проверки, `EVAL_HOTEL_LINKS`, `ru-26-hotel-link`.

**Tech Stack:** TypeScript 6, NestJS 12, Drizzle ORM 0.45, PostgreSQL 18, OpenAI SDK (Responses API, strict function schemas), React 19 (без правок), Vitest 5. **Новых зависимостей нет. Миграции нет. Новых настроек нет. Контракты не меняются.**

**Spec:** `docs/superpowers/specs/2026-10-05-travel-platform-design.md` — §6 п. 8 (список пишет код), §7 («Инструменты»: `search_tours`/`get_hotel_variants` — список клиенту пишет код; `get_offer_details` — без ссылки на тур; «Правила»: слова поставщика, одна ссылка на отель, оговорка — строка списка, список и фото — отдельными сообщениями) — правится задачей 3. Карта этапа: `docs/superpowers/plans/2026-10-16-stage-6/README.md` — 3г, раздел 4 (строка 5g, порядок), 5 («Переносы из части 5g»), 7 (вопрос 30), 9 (риск), 10 («Итоги») — задача 3. Замечания владельца — выше (переписка 2026-10-28, `docs/discovery/09-after-hotels.md` пп. 1, 5, 7, 9, 10). Порядок работы — `docs/superpowers/PROCESS.md` с отступлением по слову владельца (выше).

**Откуда взят код плана.** Текст плана написан сразу с полным кодом по `main` `c28be01`: `ai/ai-tools.ts`, `ai/ai-format.ts`, `ai/ai-context.ts`, `ai/ai-turn.ts`, `ai/ai-replies.ts`, `ai/conversation-offers.ts`, `ai/test-chat/test-chat-runner.ts`, `ai/test-chat/test-chat-world.ts`, `ai/eval/eval-world.ts`, `ai/eval/eval-checks.ts`, `ai/eval/ai-eval.ts`, `ai/eval/eval-scenarios.ts`, `channels/outgoing-messages.ts`, `channels/message-sender.ts` (порядок и печатание), `conversations/reply-photos.ts`, `search/hotel-variants.ts`, `search/offer-details.ts`, `search/search-plan.ts` (`addDays`), `suppliers/samo/samo-prices.ts`, `hotels/hotel-links.ts`, `hotels/booking-url.ts`, их тесты и интеграционные тесты `apps/api/test/`. Одноразовой копии и второго прогона нет: план применён один раз к рабочей ветке (opus, 2026-10-28), выводы и числа — настоящие, из этого применения.

**Часть готова, когда** задачи 1–3 закоммичены в рабочую ветку, `pnpm check` из корня — код 0 (в него входит `pnpm build`; `e2e-smoke.sh` не обязателен: React не правится). **Выкладка:** без миграции; web и worker пересоздаются; кеш промпта OpenAI сбрасывается один раз (инструкции и описания трёх инструментов изменились). **После выкладки** — администратор меняет настройку и три пункта промпта (раздел «Тексты промптов»), затем координатор (задача 4: числа, коды и — по слову владельца — тексты ответов тестового чата).

## Global Constraints

Правила этапов 1–5 и частей 1–5f действуют полностью. К ним добавляются:

1. **Безопасность, дословно от владельца:** «AI не должен напрямую получать supplier credentials. AI не должен напрямую обращаться к внешним API. AI работает только через наши backend tools.» Список пишет код из сохранённых предложений; модель видит `offers` без id, поставщика, `raw` и ссылок; в списке клиенту — только даты, состав пакета, название, звёзды, курорт, питание, номер, размещение, цена и ссылка на отель.
2. **Личные данные:** ничего нового не хранится; сообщение со списком — обычное исходящее сообщение AI (`messages`, `type` = `text`), как фото 5c.
3. **Деньги:** цены в списке — `formatMoney` по `offers.price` (целые); точная сумма — в предложении и заявке.
4. **Журналы:** `AI reply queued` получает число `list` (сколько вариантов в списке); текстов — нет.
5. **Совместимость:** `ToolOutcome.list`, `AiTurnReply.list`, `OutgoingReply.list`, `HotelVariantsResult.departure`, `EvalTurn.list` — необязательны: существующие вызовы собираются без правок; `offerView`/`offerLine` — третий параметр по умолчанию `null`; новый метод `current` нужен всем реализациям `Pick<ConversationOffers, 'number' | 'find' | 'current'>` (подделки тестов получают `current: unused`, где инструмент его не зовёт).

## Review Focus

Проверки по `PROCESS.md` у части нет (решение владельца); исполнитель сам держит в поле зрения:

1. **Номера списка = места подборки**: `offerListText` сортирует по `index` и пишет `offerLabel(index)`; список строится из `shown.current(...)` **после** `shown.number(...)`; пустой ответ поиска — ни `current`, ни списка.
2. **Ссылка на тур нигде у модели**: `grep -n "tour_link\|links.tour\|tourLink" apps/api/src/ai/` — пусто вне тестов (мир `ai-eval` строит свою выдуманную ссылку тура `evalTourLink`, чтобы проверки её ловили); `offerView` без `link`.
3. **Порядок сообщений**: текст → список → фото в одной транзакции (`outgoing-messages.ts`); `hotel-photos.int-spec.ts` это проверяет, с `typingSince` у задачи списка.
4. **`supplierCase` не трогает смешанный регистр** и коды (`DBL+EXB`); прежние тесты `roomForAi` переписаны на новый регистр (`Twin Room No View`, `STD 2+1`).
5. **`prettier`**: код плана дан в формате prettier (`printWidth` 100, одинарные кавычки); после каждого шага — `pnpm exec prettier --check` затронутых файлов.

**Сколько тестов проходит после каждой задачи** (полный `pnpm check` применения). До части (`pnpm check` на `c28be01`): `Test Files 383`, `Tests 3557` (`3556 passed`, 1 failed — `samo-prices.spec.ts` › a large answer, известный нестабильный под нагрузкой). Ожидаемо после задачи 1: `Test Files` +1 (`ai/offer-list.spec.ts`), `Tests` +13 (формат списка 7, `supplierCase` 1, `search_tours` 2, класс перелёта 1, очередь — список перед фото 1, задача `ai.reply` 1; подборка `current`, инструменты над базой, варианты, подробности, тестовый чат — новые проверки в прежних тестах); после задачи 2: `Tests` +2 (проверки списка 1, прогон 1); после задачи 3 — те же числа. **Применение (opus):** задача 1 — `Test Files 384 passed (384)`, `Tests 3570 passed (3570)` (+1 файл, +13); задача 2 — `Tests 3571 passed (3572)` с одним известным нестабильным (`samo-prices.spec.ts` › a large answer; отдельно проходит), то есть 3572 (+2); задача 3 — документы, числа те же (`pnpm check` после задачи 3 — ниже, шаг 2 задачи 3). Отступления применения: переносы строк prettier (3 + 1 файл) и два лишних `as ShownOffer` / неиспользуемый параметр (eslint) — внесены в текст; `KEEP_CAPS` дополнен `SNGL`, `QUAD`, `ADT` (живое размещение Kompas `SNGL` пришло бы «Sngl» — найдено интеграционным тестом вариантов); ожидание питания варианта — `UAI` поддельной цены, а не `BB`.

## Тексты промптов — вставляет администратор в «AI → Промпты» (после выкладки)

Промпт «Продажи» (`system.sales`, текст части 5d) в пп. 4, 5 и 7 велит модели писать список строками со ссылками и давать «ссылку на отель и на тур» — теперь список пишет код, а ссылка на тур клиенту не даётся. Правила кода сильнее промпта, но администратор заменяет три пункта (остальной текст — как в `05d-dialogue.md`):

```text
4. Покажи до 5 вариантов разного уровня. Список вариантов (даты, что входит в тур, состав, а у каждого варианта — номер №1, №2…, отель и звёзды, питание, тип номера и размещение, цена, ссылка на отель) клиенту отправляет система отдельным сообщением сразу после твоего ответа — сам список не пиши, цены и ссылки не повторяй. В ответе коротко скажи, что подобрано («подобрала 5 вариантов на ваши даты — список ниже»). Если поиск дал только отели одной звёздности, скажи об этом и предложи посмотреть 4–5★ (поиск со stars) или соседние даты.
5. Дай рекомендацию с причиной: «я бы присмотрелась к №2 — по расположению лучше остальных» или «№4 по локации уступает, но номер просторнее». Спроси, какой вариант нравится или о каком рассказать подробнее. В каждой новой подборке номера начинаются заново с №1; если клиент спрашивает без номера — речь о варианте, который ты последним советовал или описывал. Тип номера, размещение и питание называй так, как они написаны в списке (слова поставщика), чтобы клиент нашёл вариант.
7. О варианте рассказывай по данным инструмента (get_offer_details): расположение, пляж, номера, что входит, доплаты; если клиент просит ссылку — одну, на отель; предложи фото (send_hotel_photos). Служебных слов поставщика клиенту не пиши — не «наличие по запросу», «расхождение в карточках», «в данных не указано»; говори по-человечески или ничего. Если ночей в отеле меньше, чем в туре, — это ночной перелёт, так и объясни.
```

**Настройка (владелец, «Настройки → Поиск → Вариантов для AI», `search.offersForAi`): 5** (сейчас 8). Код работает при любом значении; «Сведения хода» вмещают 24 варианта (`SHOWN_OFFERS_IN_CONTEXT`), панель тестового чата принимает сообщение до 4 000 знаков — ответ со списком из 8 отелей ≈ 2 000 знаков помещается, из 5 ≈ 1 400.

---
### Task 1: Список вариантов кодом — формат, регистр поставщика, инструменты, очередь, тестовый чат

Список, номера и ссылки — дело кода. Сначала тесты (шаг 1 — падают: нет `offer-list.ts`, `supplierCase`, `current`, `list`), затем код (шаг 2).

**Files:**
- Create: `apps/api/src/ai/offer-list.ts`, `apps/api/src/ai/offer-list.spec.ts`, `apps/api/src/conversations/reply-list.ts`
- Replace: `apps/api/src/ai/ai-format.ts`
- Modify (скриптом): `apps/api/src/ai/ai-tools.ts`, `apps/api/src/ai/conversation-offers.ts`, `apps/api/src/ai/ai-context.ts`, `apps/api/src/ai/ai-turn.ts`, `apps/api/src/ai/ai-replies.ts`, `apps/api/src/channels/outgoing-messages.ts`, `apps/api/src/suppliers/samo/samo-prices.ts`, `apps/api/src/search/offer-details.ts`, `apps/api/src/search/hotel-variants.ts`, `apps/api/src/ai/test-chat/test-chat-world.ts`, `apps/api/src/ai/test-chat/test-chat-runner.ts`, `apps/api/src/ai/eval/eval-world.ts` (только `current` и отметка показа)
- Test (правка скриптом): `apps/api/src/ai/ai-format.spec.ts`, `apps/api/src/ai/ai-tools.spec.ts`, `apps/api/src/ai/ai-hotel-variants-tool.spec.ts`, `apps/api/src/ai/ai-offer-details-tool.spec.ts`, `apps/api/src/ai/ai-hotel-photos-tool.spec.ts`, `apps/api/src/ai/ai-knowledge-tool.spec.ts`, `apps/api/src/ai/ai-payment-questions.spec.ts`, `apps/api/src/ai/ai-context.spec.ts`, `apps/api/src/suppliers/samo/samo-prices.spec.ts`, `apps/api/test/conversation-offers.int-spec.ts`, `apps/api/test/ai-tools.int-spec.ts`, `apps/api/test/hotel-photos.int-spec.ts`, `apps/api/test/ai-replies.int-spec.ts`, `apps/api/test/test-chat-runner.int-spec.ts`

**Interfaces:**
- Produces: `ReplyList`; `offerList`, `offerListText`, `customerLink`, `airlineOf`, `flightClassWords`, `mealWords`, `partyWords`, `nightsWords`, `fromCity`, `PRICE_LINE`, `PACKAGE_LINES`; `supplierCase`, `placementForAi`; `ConversationOffers.current`, `currentPlaced`; `ToolOutcome.list`, `AiTurnReply.list`, `OutgoingReply.list`; `flightClassOf`; `HotelVariantsResult.departure`.
- Consumes: `placeOffers` (места 1…N), `readOfferRaw`, `addDays`, `formatMoney`, `offerLabel`, `HotelLinks` через `found.offers[].hotelLink`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/src/ai/offer-list.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  airlineOf,
  customerLink,
  flightClassWords,
  fromCity,
  type ListedOffer,
  mealWords,
  nightsWords,
  offerList,
  offerListText,
  partyWords,
  PRICE_LINE,
} from './offer-list.js';

/** An offer of a list: the owner's case of 2026-10-28 (Хайнань from Алматы) unless changed. */
const offer = (extra: Partial<ListedOffer> = {}): ListedOffer => ({
  id: 'ssaw',
  index: 1,
  hotelName: 'SSAW Boutique Hotel',
  stars: 4,
  resortName: 'Дадунхай',
  room: 'Deluxe Twin bed Room',
  meal: 'BB',
  checkIn: '2026-12-28',
  nights: 8,
  adults: 2,
  childrenAges: [7],
  price: 4_212,
  currency: 'USD',
  raw: {
    tour: 'HN: Санья из Алматы (BLOCK: Air Astana)',
    placement: 'DBL+EXB',
    checkOut: '2027-01-05',
    hotelNights: 8,
    flightClass: 'ECONOM',
  },
  ...extra,
});
const TIANZE = offer({
  id: 'tianze',
  index: 2,
  hotelName: 'TIANZE BEACH RESORT*',
  resortName: 'Санья бэй',
  room: 'POOL VIEW GARDEN ROOM',
  price: 4_209.4,
});
const LINKS = new Map([
  ['ssaw', 'https://www.booking.com/hotel/cn/ssaw-boutique-sanya.html?aid=304142&label=share'],
  ['tianze', 'https://kompastour.com/kg/rus/country/china/hainan/tianze_beach_resort/#photos'],
]);

describe('the list of the offers a customer gets (stage 6, part 5g)', () => {
  it('writes the hotels in the agency’s style: the head, then «№n», the supplier’s words, the price and one short link', () => {
    const text = offerListText({
      kind: 'hotels',
      offers: [offer(), TIANZE],
      links: LINKS,
      place: 'хайнань',
      departure: 'Алматы',
    });

    expect(text).toBe(
      [
        '28.12.2026-05.01.2027',
        'Хайнань из Алматы',
        'В стоимость входит:',
        '✈️ авиаперелёт (Air Astana, эконом)',
        '🚗 групповой трансфер аэропорт–отель–аэропорт',
        '➕ медицинская страховка',
        '🍽️ питание на базе завтрака',
        '📆 9 дней / 8 ночей',
        '👫 2 взрослых, 1 ребёнок (7 лет)',
        PRICE_LINE,
        '',
        '№1 SSAW Boutique Hotel 4* (Дадунхай)',
        'BB    Deluxe Twin bed Room / DBL+EXB',
        '4 212 USD',
        'https://www.booking.com/hotel/cn/ssaw-boutique-sanya.html',
        '',
        '№2 Tianze Beach Resort 4* (Санья бэй)',
        'BB    Pool View Garden Room / DBL+EXB',
        '4 209 USD',
        'https://kompastour.com/kg/rus/country/china/hainan/tianze_beach_resort/',
      ].join('\n'),
    );
    expect(PRICE_LINE).toBe('💰 цены актуальны на момент просчёта');
  });

  it('numbers the offers by their places in the current list, in order, whatever order they come in', () => {
    const list = offerList({
      kind: 'hotels',
      offers: [TIANZE, offer()],
      links: new Map(),
      place: 'Китай',
      departure: null,
    });

    expect(list).toMatchObject({ kind: 'hotels', count: 2 });
    const numbers = [...list!.text.matchAll(/^№(\d+) /gmu)].map((match) => Number(match[1]));
    expect(numbers).toEqual([1, 2]);
    expect(list!.text).toContain('\nКитай\n');
    // No link of a hotel — no line of a link; never a link of a tour.
    expect(list!.text).not.toContain('http');
    expect(
      offerList({ kind: 'hotels', offers: [], links: new Map(), place: null, departure: null }),
    ).toBeNull();
  });

  it('moves the dates and the nights to the lines of the offers when they differ, and says the meals differ', () => {
    const text = offerListText({
      kind: 'hotels',
      offers: [
        offer({
          checkIn: '2026-11-15',
          nights: 6,
          meal: 'AI',
          raw: { tour: 'TR: Анталья из Бишкека', hotelNights: 5 },
        }),
        offer({ id: 'b', index: 2, checkIn: '2026-11-20', nights: 7, meal: 'HB', raw: {} }),
      ],
      links: new Map(),
      place: 'Турция',
      departure: 'Бишкек',
    });

    const lines = text.split('\n');
    expect(lines.slice(0, 2)).toEqual(['Вылет с 15.11.2026 по 20.11.2026', 'Турция из Бишкека']);
    expect(lines).toContain('✈️ авиаперелёт');
    expect(lines).toContain('🍽️ питание — у каждого варианта своё, указано в его строке');
    expect(text).not.toContain('📆');
    expect(lines).toContain(
      '📅 15.11.2026-21.11.2026, 7 дней / 6 ночей (в отеле 5 ночей — перелёт ночной)',
    );
    expect(lines).toContain('📅 20.11.2026-27.11.2026, 8 дней / 7 ночей');
    expect(lines).toContain('AI    Deluxe Twin bed Room');
    expect(lines).toContain('HB    Deluxe Twin bed Room');
  });

  it('writes the variants of one hotel with the hotel and its link once, and each variant by its room', () => {
    const milana = (id: string, index: number, room: string, meal: string, placement: string) =>
      offer({
        id,
        index,
        hotelName: 'Milana Beach Resort & Spa',
        resortName: 'Фукуок',
        room,
        meal,
        checkIn: '2026-12-17',
        nights: 7,
        childrenAges: [4],
        price: index === 1 ? 2_296 : 2_355,
        raw: { tour: 'VN: Фукуок из Бишкека (BLOCK: Vietjet Air)', placement },
      });
    const link = 'https://www.booking.com/hotel/vn/milana.html';

    const list = offerList({
      kind: 'variants',
      offers: [
        milana('v1', 1, 'GARDEN BUNGALOW', 'BB', '2 ADL + 1 CHD'),
        milana('v2', 2, 'SEA VIEW BUNGALOW', 'HB', '2 ADL + 1 CHD EXB'),
      ],
      links: new Map([
        ['v1', link],
        ['v2', link],
      ]),
      place: null,
      departure: 'Бишкек',
    });

    expect(list).toEqual({
      kind: 'variants',
      count: 2,
      text: [
        '17.12.2026-24.12.2026',
        'Milana Beach Resort & Spa 4* (Фукуок), вылет из Бишкека',
        link,
        'В стоимость входит:',
        '✈️ авиаперелёт (Vietjet Air)',
        '🚗 групповой трансфер аэропорт–отель–аэропорт',
        '➕ медицинская страховка',
        '🍽️ питание — у каждого варианта своё, указано в его строке',
        '📆 8 дней / 7 ночей',
        '👫 2 взрослых, 1 ребёнок (4 года)',
        PRICE_LINE,
        '',
        '№1 BB    Garden Bungalow / 2 ADL + 1 CHD',
        '2 296 USD',
        '',
        '№2 HB    Sea View Bungalow / 2 ADL + 1 CHD EXB',
        '2 355 USD',
      ].join('\n'),
    });
  });

  it('gives a link short: https only, without the query and the fragment', () => {
    expect(customerLink('https://www.booking.com/hotel/tr/a.html?aid=1&label=x#map')).toBe(
      'https://www.booking.com/hotel/tr/a.html',
    );
    expect(customerLink('http://kompastour.com/kg/rus/country/a/b/c/')).toBeNull();
    expect(customerLink('kompastour.com')).toBeNull();
    expect(customerLink(null)).toBeNull();
  });

  it('reads the airline of a tour only from its tagged brackets, and the class of the flight', () => {
    expect(airlineOf('HN: Санья из Алматы (BLOCK: Air Astana)')).toBe('Air Astana');
    expect(airlineOf('AE: Дубай из Бишкека (GDS: Flydubai)')).toBe('Flydubai');
    expect(airlineOf('TR: Анталья из Бишкека (BLOCK: AIR MANAS)')).toBe('Air Manas');
    expect(airlineOf('CN: Хайнань (Санья) из Алматы')).toBeUndefined();
    expect(airlineOf('TR: Анталья из Бишкека')).toBeUndefined();
    expect(airlineOf(undefined)).toBeUndefined();
    expect(flightClassWords('ECONOM')).toBe('эконом');
    expect(flightClassWords('')).toBeUndefined();
  });

  it('writes the meal, the party, the nights and the city of the departure in words', () => {
    expect(mealWords('BB')).toBe('питание на базе завтрака');
    expect(mealWords('ROOM ONLY')).toBe('без питания');
    expect(mealWords('UAI')).toBe('ультра всё включено');
    expect(mealWords('HB+')).toBe('полупансион (завтрак и ужин)');
    expect(mealWords('SOFT ALL')).toBe('питание Soft All');
    expect(partyWords(2, [])).toBe('2 взрослых');
    expect(partyWords(1, [0, 4])).toBe('1 взрослый, 2 ребёнка (до 1 и 4 года)');
    expect(partyWords(2, [3, 5, 11])).toBe('2 взрослых, 3 ребёнка (3, 5 и 11 лет)');
    expect(nightsWords(1)).toBe('2 дня / 1 ночь');
    expect(nightsWords(21, 20)).toBe('22 дня / 21 ночь (в отеле 20 ночей — перелёт ночной)');
    expect(fromCity('Бишкек')).toBe('из Бишкека');
    expect(fromCity('ош')).toBe('из Оша');
    expect(fromCity('Алматы')).toBe('из Алматы');
    expect(fromCity('Астана')).toBe('из Астаны');
  });
});
```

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

# The supplier's words in normal case, the placement, no link in what the model reads.
edit('apps/api/src/ai/ai-format.spec.ts', [
    ("""  offerLine,
  offerView,
  roomForAi,
} from './ai-format.js';
""",
     """  offerLine,
  offerView,
  placementForAi,
  roomForAi,
  supplierCase,
} from './ai-format.js';
""", 1),
    ("""  it('writes a room of capitals in sentence case, on one line, and leaves the rest alone', () => {
    expect(roomForAi('TWIN ROOM NO VIEW')).toBe('Twin room no view');
    expect(roomForAi('SUPERIOR DOUBLE/TWIN - BLOCK')).toBe('Superior double/twin - block');
    expect(roomForAi('Deluxe Sea View')).toBe('Deluxe Sea View');
    expect(roomForAi('STD\\n2+1')).toBe('Std 2+1');
    expect(roomForAi('2+1')).toBe('2+1');
  });
""",
     """  it('writes a room of capitals word by word in normal case, keeps the codes, and leaves the rest alone (stage 6, part 5g)', () => {
    expect(roomForAi('TWIN ROOM NO VIEW')).toBe('Twin Room No View');
    expect(roomForAi('SUPERIOR DOUBLE/TWIN - BLOCK')).toBe('Superior Double/Twin - Block');
    expect(roomForAi('Deluxe Sea View')).toBe('Deluxe Sea View');
    expect(roomForAi('STD\\n2+1')).toBe('STD 2+1');
    expect(roomForAi('2+1')).toBe('2+1');
  });

  it('keeps the supplier’s words but its capitals: names, the codes of placements and meals (stage 6, part 5g)', () => {
    expect(supplierCase('SUN SEA SAND PATONG PHUKET')).toBe('Sun Sea Sand Patong Phuket');
    expect(supplierCase('Deluxe Twin bed Room')).toBe('Deluxe Twin bed Room');
    expect(supplierCase('DBL+EXB')).toBe('DBL+EXB');
    expect(supplierCase('2 ADL + 1 CHD (2-11,99)')).toBe('2 ADL + 1 CHD (2-11,99)');
    expect(supplierCase('ROOM ONLY')).toBe('Room Only');
    expect(supplierCase('GRAND RESORT II')).toBe('Grand Resort II');
    expect(supplierCase('СТАНДАРТ С ВИДОМ')).toBe('Стандарт С Видом');
    expect(placementForAi(' 2ADL ')).toBe('2ADL');
    expect(placementForAi(undefined)).toBeNull();
    expect(placementForAi('')).toBeNull();
  });
""", 1),
    ("""      availability: 'мест мало — если вариант нравится, стоит бронировать быстрее',
      link: null,
    });
    expect(
      offerView(
        {
          ...OFFER,
          hotelLink: 'https://www.booking.com/hotel/tr/kompas-four.html',
          tourLink: 'https://kompastour.com/kg/rus/tours/turkey/kompas_four/?tours_from_id=1',
        },
        1,
      ),
    ).toMatchObject({ link: 'https://www.booking.com/hotel/tr/kompas-four.html' });
    // The link of the tour is long (the id of the price alone is some 300 characters): eight of
    // them in a list overran the answer's tokens, so the list carries the hotel's link only and
    // the tour's comes with the details of one offer (get_offer_details).
    expect(
      offerView(
        {
          ...OFFER,
          tourLink: 'https://kompastour.com/kg/rus/tours/turkey/kompas_four/?tours_from_id=1',
        },
        1,
      ),
    ).not.toHaveProperty('tour_link');
""",
     """      availability: 'мест мало — если вариант нравится, стоит бронировать быстрее',
      placement: null,
    });
    // No link of the hotel, none of the tour (stage 6, part 5g): the customer's list carries the
    // hotel's, get_offer_details the one link of the hotel asked about.
    const linked = offerView(
      {
        ...OFFER,
        hotelLink: 'https://www.booking.com/hotel/tr/kompas-four.html',
        tourLink: 'https://kompastour.com/kg/rus/tours/turkey/kompas_four/?tours_from_id=1',
      },
      1,
      'DBL+EXB',
    );
    expect(linked).toMatchObject({ placement: 'DBL+EXB' });
    expect(JSON.stringify(linked)).not.toContain('http');
""", 1),
    ("""    expect(offerLine({ ...OFFER, stars: null, priceKgs: null }, 1)).toBe(
      '№1 — Kompas Four, Кемер, вылет 2026-11-12, 7 ноч., Standard, AI, 1 235 USD',
    );
""",
     """    expect(offerLine({ ...OFFER, stars: null, priceKgs: null }, 1)).toBe(
      '№1 — Kompas Four, Кемер, вылет 2026-11-12, 7 ноч., Standard, AI, 1 235 USD',
    );
    // The supplier's capitals in normal case, the placement after the room (stage 6, part 5g).
    expect(offerLine({ ...OFFER, hotel: 'KOMPAS FOUR', room: 'STD ROOM' }, 2, '2ADL')).toBe(
      '№2 — Kompas Four 4*, Кемер, вылет 2026-11-12, 7 ноч., STD Room / 2ADL, AI, 1 235 USD (≈ 108 019 сом)',
    );
""", 1),
])

# search_tours: the list of the current list, the offers the model reads of it, no link.
edit('apps/api/src/ai/ai-tools.spec.ts', [
    ("""import { describe, expect, it } from 'vitest';
import { AiTools } from './ai-tools.js';
""",
     """import { describe, expect, it } from 'vitest';
import { AiTools } from './ai-tools.js';
import type { ShownOffer } from './conversation-offers.js';
""", 1),
    ("""    { number: unused, find: unused },
""",
     """    { number: unused, find: unused, current: unused },
""", 1),
    ("""/** Every search the tools asked for: its request and its options. */
const searched: { query: unknown; options: unknown }[] = [];
""",
     """/** An offer of the results as the conversation's current list holds it, at the place `at` + 1. */
const shownOf = (offer: OfferSummary, at: number): ShownOffer => ({
  id: offer.id,
  searchId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00',
  rank: at + 1,
  supplierId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01',
  supplierCode: offer.supplier,
  externalOfferId: `0x${at}`,
  request: {},
  hotelExternalId: String(at + 1),
  hotelName: offer.hotel,
  resortExternalId: '121',
  resortName: offer.resort,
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
  fxRate: offer.kgsRate,
  hotelAvailability: offer.hotelAvailability,
  flightThere: offer.flightThere,
  flightBack: offer.flightBack,
  instantConfirmation: offer.instantConfirmation,
  raw: { tour: 'AE: Шарджа из Бишкека (GDS: Flydubai)', placement: '2ADL' },
  hotelKey: null,
  createdAt: new Date('2026-10-14T05:00:00.000Z'),
  number: at + 1,
  list: 1,
  index: at + 1,
  current: true,
});

/** Every search the tools asked for: its request and its options. */
const searched: { query: unknown; options: unknown }[] = [];
""", 1),
    ("""      number: (_id, ids) => Promise.resolve(new Map(ids.map((id, index) => [id, index + 1]))),
      find: unused,
    },
""",
     """      number: (_id, ids) => Promise.resolve(new Map(ids.map((id, index) => [id, index + 1]))),
      find: unused,
      // The current list: the offers of the results, as ConversationOffers places them.
      current: () => Promise.resolve(results.kind === 'results' ? results.offers.map(shownOf) : []),
    },
""", 1),
    ("""      offers: [{ offer: '№1', price: '1 524 USD', price_kgs: null, link: null }],
""",
     """      offers: [
        {
          offer: '№1',
          price: '1 524 USD',
          price_kgs: null,
          room: 'Deluxe Suite',
          placement: '2ADL',
        },
      ],
""", 1),
    ("""describe('the tool get_search_options', () => {
""",
     """describe('the list of the offers the customer gets after search_tours (stage 6, part 5g)', () => {
  const context = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12' };
  const resultsOf = (offers: OfferSummary[]): SearchResults => ({
    kind: 'results',
    searchId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00',
    partial: false,
    cached: false,
    searchedAt: '2026-10-14T05:00:00.000Z',
    suppliers: [],
    total: offers.length,
    offers,
  });
  const search = JSON.stringify({
    ...SEARCH,
    departure: 'Бишкек',
    resorts: ['Шарджа'],
    budget_max: null,
    budget_currency: null,
  });

  it('gives the turn the list of the current list, from №1, with one short link of each hotel and none of a tour, and tells the model not to write it', async () => {
    const red = {
      ...OFFER,
      hotelLink: 'https://www.booking.com/hotel/ae/red-castle.html?aid=304142',
      tourLink: 'https://kompastour.com/kg/rus/tours/uae/red_castle_hotel/?tours_from_id=1',
    };
    const tulip = {
      ...OFFER,
      id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f02',
      hotel: 'ROYAL TULIP HOTEL',
      price: 1_610,
      tourLink: 'https://kompastour.com/kg/rus/tours/uae/royal_tulip/?tour_id=0x2',
    };

    const result = await toolsFinding(resultsOf([red, tulip])).call(
      'search_tours',
      search,
      context,
    );

    expect(result.list).toMatchObject({ kind: 'hotels', count: 2 });
    const lines = result.list!.text.split('\\n');
    expect(lines[1]).toBe('Шарджа из Бишкека');
    expect(lines).toContain('✈️ авиаперелёт (Flydubai)');
    expect(lines).toContain('№1 Red Castle Hotel 4* (Шарджа)');
    expect(lines).toContain('RO    Deluxe Suite / 2ADL');
    expect(lines).toContain('№2 Royal Tulip Hotel 4* (Шарджа)');
    expect(lines).toContain('https://www.booking.com/hotel/ae/red-castle.html');
    expect(result.list!.text.match(/https:/g)).toHaveLength(1);
    expect(result.list!.text).not.toContain('/tours/');
    expect(result.output).toMatchObject({ customer_gets_list: true });
    expect(result.output['message']).toContain('система отправит клиенту');
    expect(JSON.stringify(result.output)).not.toContain('http');
    const description = toolsFinding(resultsOf([])).definitions.find(
      (definition) => definition.name === 'search_tours',
    )!.description;
    expect(description).toContain('customer_gets_list');
    expect(description).not.toContain('tour_link');
    expect(description).not.toContain('по-русски');
  });

  it('gives no list when nothing was found: the earlier list is not sent again', async () => {
    const result = await toolsFinding(resultsOf([])).call('search_tours', search, context);

    expect(result.output).toMatchObject({ status: 'nothing_found', offers: [] });
    expect(result.list).toBeUndefined();
    expect(result.output).not.toHaveProperty('customer_gets_list');
  });
});

describe('the tool get_search_options', () => {
""", 1),
])

# get_hotel_variants: the list of the variants, the hotel and its link once.
edit('apps/api/src/ai/ai-hotel-variants-tool.spec.ts', [
    ("""const variant = (last: string, room: string, price: number) =>
  toOfferSummary({
    ...OFFER,
    id: `019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f${last}`,
    searchId: VARIANTS_SEARCH,
    externalOfferId: `0x${last}`,
    room,
    price,
  });
const FOUND: HotelVariantsResult = {
  kind: 'found',
  searchId: VARIANTS_SEARCH,
  cached: false,
  total: 3,
""",
     """const variant = (last: string, room: string, price: number) =>
  toOfferSummary(
    {
      ...OFFER,
      id: `019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f${last}`,
      searchId: VARIANTS_SEARCH,
      externalOfferId: `0x${last}`,
      room,
      price,
    },
    'https://www.booking.com/hotel/vn/milana.html?aid=7',
    'https://kompastour.com/kg/rus/tours/vietnam/milana/?tour_id=0x99',
  );
const FOUND: HotelVariantsResult = {
  kind: 'found',
  searchId: VARIANTS_SEARCH,
  cached: false,
  total: 3,
  departure: 'Бишкек',
""", 1),
    ("""  // The numbers of the conversation go on after the two offers it was shown (1 and 2).
  const numbers = new Map<string, number>();
""",
     """  // The numbers of the conversation go on after the two offers it was shown (1 and 2).
  const numbers = new Map<string, number>();
  // The offers numbered last: the current list (as ConversationOffers places them).
  let latest: readonly string[] = [];
""", 1),
    ("""      number: (_c, ids) => {
        for (const id of ids) if (!numbers.has(id)) numbers.set(id, numbers.size + 3);
        return Promise.resolve(new Map(ids.map((id) => [id, numbers.get(id)!])));
      },
      find: (_c, label) => Promise.resolve(label === '№1' ? OFFER : undefined),
""",
     """      number: (_c, ids) => {
        latest = ids;
        for (const id of ids) if (!numbers.has(id)) numbers.set(id, numbers.size + 3);
        return Promise.resolve(new Map(ids.map((id) => [id, numbers.get(id)!])));
      },
      find: (_c, label) => Promise.resolve(label === '№1' ? OFFER : undefined),
      current: () =>
        Promise.resolve(
          latest.map((id, at) => {
            const found =
              result.kind === 'found' ? result.offers.find((one) => one.id === id) : undefined;
            return {
              ...OFFER,
              id,
              searchId: VARIANTS_SEARCH,
              room: found!.room,
              price: found!.price,
              raw: { placement: '2 ADL + 1 CHD' },
              number: numbers.get(id)!,
              list: 2,
              index: at + 1,
              current: true,
            };
          }),
        ),
""", 1),
    ("""    expect(offers.map((offer) => [offer.offer, offer.room, offer.price])).toEqual([
      ['№1', 'Garden bungalow', '2 296 USD'],
      ['№2', 'Sea view bungalow', '2 355 USD'],
      ['№3', 'Garden bungalow', '2 583 USD'],
    ]);
""",
     """    expect(offers.map((offer) => [offer.offer, offer.room, offer.price])).toEqual([
      ['№1', 'Garden Bungalow', '2 296 USD'],
      ['№2', 'Sea View Bungalow', '2 355 USD'],
      ['№3', 'Garden Bungalow', '2 583 USD'],
    ]);
    // The customer's list (stage 6, part 5g): the hotel and its short link once, the variants by
    // their rooms and placements; the model is told not to write it.
    expect(result.list).toMatchObject({ kind: 'variants', count: 3 });
    const lines = result.list!.text.split('\\n');
    expect(lines[1]).toBe('Milana Beach Resort & Spa 4* (Фукуок), вылет из Бишкека');
    expect(lines[2]).toBe('https://www.booking.com/hotel/vn/milana.html');
    expect(lines).toContain('№2 BB    Sea View Bungalow / 2 ADL + 1 CHD');
    expect(result.list!.text.match(/https:/g)).toHaveLength(1);
    expect(result.output).toMatchObject({ customer_gets_list: true });
    expect(result.output['message']).toContain('новая подборка');
    expect(result.output['message']).toContain('система отправит клиенту');
""", 1),
])

# get_offer_details: one link, of the hotel; the supplier's words.
edit('apps/api/src/ai/ai-offer-details-tool.spec.ts', [
    ("""    {
      number: unused,
      find: (_conversation, label, list) =>
""",
     """    {
      number: unused,
      current: unused,
      find: (_conversation, label, list) =>
""", 1),
    ("""      {
        number: unused,
        find: (_conversation, label, list) => {
""",
     """      {
        number: unused,
        current: unused,
        find: (_conversation, label, list) => {
""", 1),
    ("""      room: 'Deluxe suite',
""",
     """      room: 'Deluxe Suite',
""", 1),
    ("""'авиаперелёт, трансфер аэропорт – отель – аэропорт, медицинская страховка, проживание, питание ROOM ONLY',
""",
     """'авиаперелёт, трансфер аэропорт – отель – аэропорт, медицинская страховка, проживание, питание Room Only',
""", 1),
    ("""  it('gives the links of the hotel and the tour, asking for the search of a missing one, and the rooms and the notes on one line each', async () => {
""",
     """  it('gives the one link of the hotel, never the tour’s (stage 6, part 5g), asking for the search of a missing one, and the rooms and the notes on one line each', async () => {
""", 1),
    ("""      hotel_link: 'https://www.booking.com/hotel/ae/red-castle.html',
      tour_link: 'https://kompastour.com/kg/rus/tours/uae/red_castle_hotel/?tours_from_id=1',
      hotel_rooms:
""",
     """      hotel_link: 'https://www.booking.com/hotel/ae/red-castle.html',
      hotel_rooms:
""", 1),
    ("""    expect(description).toContain('hotel_link');
    expect(description).toContain('tour_link');
""",
     """    expect(result.output).not.toHaveProperty('tour_link');
    expect(JSON.stringify(result.output)).not.toContain('/tours/');
    expect(description).toContain('hotel_link');
    expect(description).not.toContain('tour_link');
""", 1),
    ("""      hotel_link: null,
      tour_link: null,
      hotel_rooms: null,
""",
     """      hotel_link: null,
      hotel_rooms: null,
""", 1),
])

edit('apps/api/src/ai/ai-hotel-photos-tool.spec.ts', [
    ("""    { number: unused, find: (_c, label) => Promise.resolve(label === '№1' ? OFFER : undefined) },
""",
     """    {
      number: unused,
      find: (_c, label) => Promise.resolve(label === '№1' ? OFFER : undefined),
      current: unused,
    },
""", 1),
])
edit('apps/api/src/ai/ai-knowledge-tool.spec.ts', [
    ("""{ number: unused, find: unused },""", """{ number: unused, find: unused, current: unused },""", 2),
])
edit('apps/api/src/ai/ai-payment-questions.spec.ts', [
    ("""{ number: unused, find: unused },""", """{ number: unused, find: unused, current: unused },""", 1),
])

# The rules of the code: the list is the system's, the supplier's words, one link of the hotel.
edit('apps/api/src/ai/ai-context.spec.ts', [
    ("""    expect(AI_RULES).toContain('Один раз за диалог, при первой подборке');
""",
     """    expect(AI_RULES).toContain('сам эту оговорку не добавляй');
    expect(AI_RULES).not.toContain('Один раз за диалог, при первой подборке');
    expect(AI_RULES).toContain('Список вариантов клиенту отправляет система');
    expect(AI_RULES).toContain('варианты из подборки не отбирай');
""", 1),
    ("""    expect(AI_RULES).toContain('Тип номера переводи коротко по-русски');
""",
     """    expect(AI_RULES).toContain('называй словами поставщика');
    expect(AI_RULES).not.toContain('по-русски');
""", 1),
    ("""  it('tells the model to send the links of the tools as they are, plain, and never to invent one', () => {
    expect(AI_RULES).toContain('link, tour_link, hotel_link');
""",
     """  it('tells the model to send the one link of the hotel as it is, plain, none of a tour, and never to invent one (stage 6, part 5g)', () => {
    expect(AI_RULES).toContain('только из поля hotel_link ответа get_offer_details');
    expect(AI_RULES).not.toContain('tour_link');
    expect(AI_RULES).toContain('Ссылок на туры не давай');
    expect(AI_RULES).toContain('В ответе с подборкой ссылок не пиши');
""", 1),
])

# The class of the flight of a price of SAMO.
edit('apps/api/src/suppliers/samo/samo-prices.spec.ts', [
    ("""  flightAvailabilityOf,
  hotelAvailabilityOf,
""",
     """  flightAvailabilityOf,
  flightClassOf,
  hotelAvailabilityOf,
""", 1),
    ("""    expect(flightAvailabilityOf({ busines: { in: 'Y' } }, 'in')).toBe('unknown');
    expect(flightAvailabilityOf(undefined, 'in')).toBe('unknown');
  });
""",
     """    expect(flightAvailabilityOf({ busines: { in: 'Y' } }, 'in')).toBe('unknown');
    expect(flightAvailabilityOf(undefined, 'in')).toBe('unknown');
  });

  it('keeps the class of the economy flight when the supplier names it (stage 6, part 5g)', () => {
    expect(flightClassOf({ econom: { in: 'Y', out: 'Y', class: 'ECONOM' } })).toBe('ECONOM');
    // The live answers of Kompas: empty — not said.
    expect(flightClassOf({ econom: { in: 'Y', out: 'Y', class: '' } })).toBeUndefined();
    expect(flightClassOf(undefined)).toBeUndefined();
    expect(
      one({ freights: { econom: { in: 'Y', out: 'Y', class: 'ECONOM' } } }).details,
    ).toMatchObject({ flightClass: 'ECONOM' });
  });
""", 1),
])

# ConversationOffers.current: the list shown last, by its places.
edit('apps/api/test/conversation-offers.int-spec.ts', [
    ("""    expect((await store.find(conversationId, '№1'))?.id).toBe(first.offerIds[0]);
    expect((await store.latest(conversationId, 16)).map((offer) => offer.number)).toEqual([
      1, 2, 3, 4,
    ]);
""",
     """    expect((await store.find(conversationId, '№1'))?.id).toBe(first.offerIds[0]);
    expect((await store.latest(conversationId, 16)).map((offer) => offer.number)).toEqual([
      1, 2, 3, 4,
    ]);
    // The current list by its places (stage 6, part 5g): the list a tool sends the customer.
    expect((await store.current(conversationId)).map((offer) => [offer.id, offer.index])).toEqual([
      [first.offerIds[0], 1],
      [first.offerIds[1], 2],
    ]);
""", 1),
])

# The tools over the database: the supplier's words, the list of the search.
edit('apps/api/test/ai-tools.int-spec.ts', [
    ("""      expect.objectContaining({ offer: '№2', hotel: 'Kompas Five', price: '900 USD' }),
    ]);
  });
""",
     """      expect.objectContaining({ offer: '№2', hotel: 'Kompas Five', price: '900 USD' }),
    ]);
    // The customer's list (stage 6, part 5g): the current list, from №1, no link of a tour.
    expect(result.list).toMatchObject({ kind: 'hotels', count: 2 });
    expect(result.list!.text.split('\\n')[1]).toBe('Турция из Бишкека');
    expect(result.list!.text).toMatch(/^№1 Kompas Four/mu);
    expect(result.list!.text).toMatch(/^№2 Kompas Five/mu);
    expect(result.list!.text).not.toContain('/tours/');
    expect(result.output).toMatchObject({ customer_gets_list: true });
  });
""", 1),
    ("""    expect(offersOf(first)).toEqual([
      ['№1', 'Garden bungalow', '700 USD'],
      ['№2', 'Sea view bungalow', '760 USD'],
      ['№3', 'Garden bungalow', '790 USD'],
    ]);
""",
     """    expect(offersOf(first)).toEqual([
      ['№1', 'Garden Bungalow', '700 USD'],
      ['№2', 'Sea View Bungalow', '760 USD'],
      ['№3', 'Garden Bungalow', '790 USD'],
    ]);
    expect(first.list).toMatchObject({ kind: 'variants', count: 3 });
    // The meal of the fake price is UAI; its placement SNGL — a code of the supplier, in capitals.
    expect(first.list!.text).toContain('№1 UAI    Garden Bungalow / SNGL');
    expect(first.list!.text).toContain('№3 UAI    Garden Bungalow / EXB');
""", 1),
    ("""      room: 'Sea view bungalow',
""",
     """      room: 'Sea View Bungalow',
""", 1),
])

# The list after the reply, before the photos, each with its job.
edit('apps/api/test/hotel-photos.int-spec.ts', [
    ("""  it('fails a message of an image that has no address instead of sending it', async () => {
""",
     """  it('queues the list of the offers right after the reply, before the photos, as a text of the AI with its own job (stage 6, part 5g)', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    const typingSince = new Date(Date.now() - 30_000);

    const outcome = await outgoing([phone]).queueReply(
      {
        conversationId,
        author: 'ai',
        text: 'Подобрала 2 варианта — список ниже.',
        list: { kind: 'hotels', text: '№1 Sunny Bay Resort 4*\\n№2 Blue Sea Hotel 3*', count: 2 },
        photos: { caption: 'Sunny Bay Resort 4*', urls: [PHOTO_1] },
      },
      { typingSince },
    );

    expect(outcome.outcome).toBe('queued');
    const rows = await rowsOf(conversationId);
    expect(rows.slice(1).map((row) => [row.type, row.text, row.status, row.author])).toEqual([
      ['text', 'Подобрала 2 варианта — список ниже.', 'queued', 'ai'],
      ['text', '№1 Sunny Bay Resort 4*\\n№2 Blue Sea Hotel 3*', 'queued', 'ai'],
      ['image', 'Sunny Bay Resort 4*', 'queued', 'ai'],
    ]);
    const jobs = await db.execute<{ id: string; since: string | null }>(
      sql`SELECT data ->> 'messageId' AS id, data ->> 'typingSince' AS since FROM pgboss.job WHERE name = 'message.send' AND data ->> 'messageId' IN ${rows.slice(1).map((row) => row.id)}`,
    );
    const since = new Map(jobs.rows.map((job) => [job.id, job.since]));
    expect(since.size).toBe(3);
    // The list goes right after the reply: the customer saw "typing…" all the turn long.
    expect(since.get(rows[2]!.id)).toBe(typingSince.toISOString());

    await sender([phone]).send(rows[1]!.id, true);
    await sender([phone]).send(rows[2]!.id, true);
    await sender([phone]).send(rows[3]!.id, true);
    expect(channel.sent.map((message) => message.text)).toEqual([
      'Подобрала 2 варианта — список ниже.',
      '№1 Sunny Bay Resort 4*\\n№2 Blue Sea Hotel 3*',
      'Sunny Bay Resort 4*',
    ]);
  });

  it('fails a message of an image that has no address instead of sending it', async () => {
""", 1),
])

# The job ai.reply queues the list of the pass after its reply.
edit('apps/api/test/ai-replies.int-spec.ts', [
    ("""  it('starts over when the customer writes during the turn, and answers as it is the third time', async () => {
""",
     """  it('queues the list of the offers of the pass right after its reply, the run pointing to the reply (stage 6, part 5g)', async () => {
    const { conversationId } = await customerWho('Турция, двое, 7 ночей в ноябре');
    const LIST = '№1 Sunny Bay Resort 4*\\nBB    Standard Room\\n700 USD';
    pass = (id, options) =>
      replyOf(id, options, { list: { kind: 'hotels', text: LIST, count: 1 } });

    expect(await replies.reply(conversationId)).toEqual({ outcome: 'queued' });

    const sent = await aiMessagesOf(conversationId);
    expect(sent.map((message) => [message.type, message.text, message.status])).toEqual([
      ['text', REPLY, 'queued'],
      ['text', LIST, 'queued'],
    ]);
    expect((await runsOf(conversationId))[0]).toMatchObject({
      status: 'replied',
      replyMessageId: sent[0]!.id,
    });
  });

  it('starts over when the customer writes during the turn, and answers as it is the third time', async () => {
""", 1),
])

# The test chat: the reply and, after a blank line, the list.
edit('apps/api/test/test-chat-runner.int-spec.ts', [
    ("""    expect(row.status).toBe('done');
    expect(row.reply).toBe('Нашёл 2: №1 и №2');
    expect(row.shown).toEqual(shownTwo());
""",
     """    expect(row.status).toBe('done');
    // The reply, then the list of the offers as the customer would get it (stage 6, part 5g).
    const [said, list] = row.reply!.split('\\n\\n', 2);
    expect(said).toBe('Нашёл 2: №1 и №2');
    expect(list).toMatch(/^\\d{2}\\.\\d{2}\\.\\d{4}-/u);
    expect(row.reply).toMatch(/^№1 Hotel 1 \\(Кемер\\)$/mu);
    expect(row.reply).toMatch(/^№2 Hotel 2 \\(Кемер\\)$/mu);
    expect(row.reply).toContain('AI    STD');
    expect(row.shown).toEqual(shownTwo());
""", 1),
])
PY
pnpm vitest run apps/api/src/ai/offer-list.spec.ts apps/api/src/ai/ai-format.spec.ts apps/api/src/ai/ai-tools.spec.ts apps/api/src/ai/ai-hotel-variants-tool.spec.ts apps/api/src/ai/ai-offer-details-tool.spec.ts apps/api/src/ai/ai-context.spec.ts apps/api/src/suppliers/samo/samo-prices.spec.ts
```

Expected: скрипт — без ошибок; тесты падают: `offer-list.spec.ts` — нет модуля `./offer-list.js`; `ai-format.spec.ts` — нет `supplierCase`/`placementForAi`, регистр и `link`; `ai-tools.spec.ts`, `ai-hotel-variants-tool.spec.ts` — нет `list`, регистр; `ai-offer-details-tool.spec.ts` — `tour_link`, регистр; `ai-context.spec.ts` — правила; `samo-prices.spec.ts` — нет `flightClassOf`.

**Применение:** скрипт — без ошибок (все якоря по одному месту); `apply-step.mjs` — `wrote apps/api/src/ai/offer-list.spec.ts (232 lines)`; тесты падают: `Test Files 7 failed (7)`, `Tests 13 failed | 87 passed (100)` — `offer-list.spec.ts` не загружается (нет `./offer-list.js`), падают правила `ai-context.spec.ts` (2), регистр, `supplierCase` и `offerView`/`offerLine` в `ai-format.spec.ts` (4), список и регистр `get_hotel_variants` (1), регистр, `includes` и `tour_link` `get_offer_details` (3), `search_tours` — `placement` и список (2), `flightClassOf` (1); `gives no list when nothing was found` проходит и до кода (списка ещё нет нигде)..

- [ ] **Step 2: Код**

Создайте `apps/api/src/conversations/reply-list.ts`:

```ts
/**
 * The list of the offers an AI reply comes with (stage 6, part 5g; the owner's corrections of
 * 2026-10-28): written by the code from the offers the conversation was shown — the places №1,
 * №2, … of the current list, one short link of each hotel, the supplier's words — and sent to the
 * customer as a message of its own right after the reply's text, before the photos. `kind` — the
 * hotels of `search_tours`, or the variants of one hotel of `get_hotel_variants`; `count` — how
 * many offers it lists (the log says it, never the text).
 */
export interface ReplyList {
  kind: 'hotels' | 'variants';
  text: string;
  count: number;
}
```

Создайте `apps/api/src/ai/offer-list.ts`:

```ts
import type { ReplyList } from '../conversations/reply-list.js';
import { readOfferRaw } from '../search/offer-details.js';
import { addDays } from '../search/search-plan.js';
import { formatMoney, placementForAi, plain, roomForAi, supplierCase } from './ai-format.js';
import { offerLabel, type ShownOffer } from './conversation-offers.js';

/*
 * The list of the offers a customer gets (stage 6, part 5g; the owner's corrections of 2026-10-28):
 * written by the code in the agency's own style — the dates, where to and from where, what the
 * price includes, the days and nights, the party, the line of the prices — then each offer: «№1
 * Name 4* (resort)», the meal, the room and the placement as the supplier writes them (its
 * capitals in normal case), the price, one short link of the hotel. The numbers are the places of
 * the offers in the conversation's current list — the very ones the tools and «Сведения хода»
 * read — so the customer's «№2» is the model's. A field the offers differ in (the dates, the
 * nights, the meal) moves from the head of the list to the lines of the offers. Pure functions.
 */

/** What of an offer shown the list reads. */
export type ListedOffer = Pick<
  ShownOffer,
  | 'id'
  | 'index'
  | 'hotelName'
  | 'stars'
  | 'resortName'
  | 'room'
  | 'meal'
  | 'checkIn'
  | 'nights'
  | 'adults'
  | 'childrenAges'
  | 'price'
  | 'currency'
  | 'raw'
>;

export interface OfferListInput {
  /** The hotels of `search_tours`, or the variants of one hotel of `get_hotel_variants`. */
  kind: ReplyList['kind'];
  /** The offers of the current list of the conversation. */
  offers: readonly ListedOffer[];
  /** The link of the hotel of each offer, by its id: Booking.com, else the page at Kompas. */
  links: ReadonlyMap<string, string | null>;
  /** Where to, as the search named it: its one resort, else its country; null — not said. */
  place: string | null;
  /** The city of the departure; null — not said. */
  departure: string | null;
}

/** The line of the prices of every list, in the owner's words: the AI does not repeat it. */
export const PRICE_LINE = '💰 цены актуальны на момент просчёта';
/**
 * What a package of both suppliers includes besides the flight and the meal (the owner, 2026-10-27
 * and 2026-10-28: «Состав пакета» of the site — a group transfer, the medical insurance).
 */
export const PACKAGE_LINES: readonly string[] = [
  '🚗 групповой трансфер аэропорт–отель–аэропорт',
  '➕ медицинская страховка',
];
/** Between the meal and the room on the line of an offer, as the agency writes it. */
const ROOM_GAP = '    ';
/** The meal of the head of a list whose offers have different meals. */
const MEALS_DIFFER = '🍽️ питание — у каждого варианта своё, указано в его строке';

/** The form of a word for `n`: 1 ночь, 2 ночи, 5 ночей (11–14 — the third). */
export function plural(n: number, one: string, few: string, many: string): string {
  const tens = n % 100;
  const units = n % 10;
  if (tens >= 11 && tens <= 14) return many;
  if (units === 1) return one;
  if (units >= 2 && units <= 4) return few;
  return many;
}

/** `2026-12-28` → `28.12.2026`. */
export function dayOf(iso: string): string {
  const [year, month, day] = iso.split('-');
  return `${day}.${month}.${year}`;
}

const capitalize = (text: string): string =>
  `${text.charAt(0).toLocaleUpperCase('ru')}${text.slice(1)}`;

/**
 * A link of a hotel as the customer gets it: `https://` only, without the query and the fragment
 * (the trackers of a shared link of Booking.com, an anchor of a page); null for anything else.
 */
export function customerLink(url: string | null | undefined): string | null {
  if (url === null || url === undefined || !URL.canParse(url)) return null;
  const parsed = new URL(url);
  return parsed.protocol === 'https:' ? `${parsed.origin}${parsed.pathname}` : null;
}

/**
 * The airline of a tour of SAMO (`price.tour`, kept as `offers.raw.tour`): the name in its last
 * brackets after a tag of capitals — «HN: Санья из Алматы (BLOCK: Air Astana)», «AE: Дубай из
 * Бишкека (GDS: Flydubai)»; undefined when the tour has no such brackets (a resort in brackets is
 * not an airline).
 */
export function airlineOf(tour: string | null | undefined): string | undefined {
  if (tour === null || tour === undefined) return undefined;
  const name = /\(\s*[A-Z]{2,12}\s*:\s*([^()]{2,40}?)\s*\)\s*$/u.exec(plain(tour, 200))?.[1];
  return name !== undefined && /[A-Za-z]/.test(name) ? supplierCase(name) : undefined;
}

/** The class of a flight of SAMO (`freights.econom.class`) in words; undefined for another. */
export function flightClassWords(flightClass: string | null | undefined): string | undefined {
  const code = (flightClass ?? '').trim().toUpperCase();
  if (code.startsWith('ECONOM')) return 'эконом';
  if (code.startsWith('BUSINES')) return 'бизнес';
  if (code.startsWith('COMFORT')) return 'комфорт';
  if (code.startsWith('PREMIUM')) return 'премиум';
  return undefined;
}

/** The meals by their codes, in the words of the agency (`BB` — «питание на базе завтрака»). */
const MEAL_WORDS: Record<string, string> = {
  RO: 'без питания',
  OB: 'без питания',
  'ROOM ONLY': 'без питания',
  BB: 'питание на базе завтрака',
  HB: 'полупансион (завтрак и ужин)',
  FB: 'полный пансион (завтрак, обед и ужин)',
  AI: 'всё включено',
  'ALL INCLUSIVE': 'всё включено',
  UAI: 'ультра всё включено',
  'ULTRA ALL INCLUSIVE': 'ультра всё включено',
};

/** A meal of the supplier in words; an unknown one as the supplier writes it. */
export function mealWords(meal: string): string {
  const said = plain(meal, 40);
  const code = said.toUpperCase().replace(/\+/g, '').trim();
  return MEAL_WORDS[code] ?? `питание ${supplierCase(said)}`;
}

/** The party: «2 взрослых, 1 ребёнок (7 лет)», «1 взрослый, 2 ребёнка (до 1 и 4 года)». */
export function partyWords(adults: number, childrenAges: readonly number[]): string {
  const grown = `${adults} ${adults === 1 ? 'взрослый' : 'взрослых'}`;
  if (childrenAges.length === 0) return grown;
  const count = childrenAges.length;
  const ages = childrenAges.map((age) => (age === 0 ? 'до 1' : String(age)));
  const last = childrenAges.at(-1)!;
  const said = ages.length === 1 ? ages[0]! : `${ages.slice(0, -1).join(', ')} и ${ages.at(-1)!}`;
  const unit = last === 0 ? 'года' : plural(last, 'год', 'года', 'лет');
  return `${grown}, ${count} ${plural(count, 'ребёнок', 'ребёнка', 'детей')} (${said} ${unit})`;
}

/**
 * The days and the nights of a tour: «9 дней / 8 ночей»; with fewer nights in the hotel —
 * «(в отеле 7 ночей — перелёт ночной)» (stage 6, part 5d: a night flight, not a mistake).
 */
export function nightsWords(nights: number, hotelNights?: number): string {
  const days = nights + 1;
  const tour = `${days} ${plural(days, 'день', 'дня', 'дней')} / ${nights} ${plural(nights, 'ночь', 'ночи', 'ночей')}`;
  return hotelNights === undefined || hotelNights >= nights
    ? tour
    : `${tour} (в отеле ${hotelNights} ${plural(hotelNights, 'ночь', 'ночи', 'ночей')} — перелёт ночной)`;
}

/** «из Бишкека», «из Алматы», «из Астаны»: the city of the departure after «из». */
export function fromCity(city: string): string {
  const name = capitalize(plain(city, 60));
  if (/[бвгджзклмнпрстфхцчшщ]$/u.test(name)) return `из ${name}а`;
  if (/[гкхжчшщ]а$/u.test(name)) return `из ${name.slice(0, -1)}и`;
  if (/а$/u.test(name)) return `из ${name.slice(0, -1)}ы`;
  return `из ${name}`;
}

/** The marks of the stars a supplier writes at the end of a name («Hotel*», «Hotel 4*», «Hotel,»). */
const NAME_TAIL = /(?:\s*\d\s*\*+\+?|[\s,.*]+)+$/u;

/** «Tianze Beach Resort 4* (Санья бэй)»: the name in normal case, the stars, the resort. */
function hotelTitle(offer: ListedOffer): string {
  const name = plain(offer.hotelName).replace(NAME_TAIL, '') || plain(offer.hotelName);
  const stars = offer.stars === null ? '' : ` ${offer.stars}*`;
  const resort = plain(offer.resortName);
  return `${supplierCase(name)}${stars}${resort === '' ? '' : ` (${supplierCase(resort)})`}`;
}

/** «BB    Deluxe Twin bed Room / DBL+EXB»: the meal, the room and the placement of the supplier. */
function roomLine(offer: ListedOffer, placement: string | undefined): string {
  const meal = supplierCase(plain(offer.meal, 40));
  const stay = [roomForAi(offer.room), placementForAi(placement)]
    .filter((part) => part !== null && part !== '')
    .join(' / ');
  return [meal, stay].filter((part) => part !== '').join(ROOM_GAP);
}

/** The dates and nights of an offer: the departure, the return, the nights of the tour and the hotel. */
interface Stay {
  from: string;
  to: string;
  nights: number;
  hotelNights: number | undefined;
}

const stayKey = (stay: Stay): string =>
  `${stay.from}|${stay.to}|${stay.nights}|${stay.hotelNights ?? ''}`;
const datesOf = (stay: Stay): string => `${dayOf(stay.from)}-${dayOf(stay.to)}`;

/** The same value of every item, or undefined when they differ or one has none. */
function common<T>(values: readonly (T | undefined)[]): T | undefined {
  const [first] = values;
  return first !== undefined && values.every((value) => value === first) ? first : undefined;
}

/**
 * The text of the list: the head, then each offer under its place in the current list (`index`),
 * in the order of the places, a blank line before each. Empty for no offers.
 */
export function offerListText(input: OfferListInput): string {
  const offers = [...input.offers].sort((a, b) => a.index - b.index);
  const first = offers[0];
  if (first === undefined) return '';
  const raws = offers.map((offer) => readOfferRaw(offer.raw));
  const stays = offers.map((offer, at): Stay => {
    const checkOut = raws[at]!.checkOut;
    return {
      from: offer.checkIn,
      to:
        checkOut !== undefined && checkOut > offer.checkIn
          ? checkOut
          : addDays(offer.checkIn, offer.nights),
      nights: offer.nights,
      hotelNights: raws[at]!.hotelNights,
    };
  });
  const oneStay = new Set(stays.map(stayKey)).size === 1;
  const oneMeal = new Set(offers.map((offer) => supplierCase(plain(offer.meal, 40)))).size === 1;
  const departure = input.departure?.trim() ? fromCity(input.departure) : null;

  const lines: string[] = [];
  if (oneStay) {
    lines.push(datesOf(stays[0]!));
  } else {
    const days = stays.map((stay) => stay.from).sort();
    lines.push(`Вылет с ${dayOf(days[0]!)} по ${dayOf(days.at(-1)!)}`);
  }
  if (input.kind === 'variants') {
    lines.push(`${hotelTitle(first)}${departure === null ? '' : `, вылет ${departure}`}`);
    // One hotel: its link once, under its name.
    const link = offers
      .map((offer) => customerLink(input.links.get(offer.id)))
      .find((found) => found !== null);
    if (link !== undefined && link !== null) lines.push(link);
  } else if (input.place?.trim()) {
    lines.push(`${capitalize(plain(input.place, 60))}${departure === null ? '' : ` ${departure}`}`);
  } else if (departure !== null) {
    lines.push(`Вылет ${departure}`);
  }
  const airline = common(raws.map((raw) => airlineOf(raw.tour)));
  const flightClass = common(raws.map((raw) => flightClassWords(raw.flightClass)));
  const flight = [airline, flightClass].filter((part) => part !== undefined).join(', ');
  lines.push(
    'В стоимость входит:',
    `✈️ авиаперелёт${flight === '' ? '' : ` (${flight})`}`,
    ...PACKAGE_LINES,
    oneMeal ? `🍽️ ${mealWords(first.meal)}` : MEALS_DIFFER,
  );
  if (oneStay) lines.push(`📆 ${nightsWords(stays[0]!.nights, stays[0]!.hotelNights)}`);
  lines.push(`👫 ${partyWords(first.adults, first.childrenAges)}`, PRICE_LINE);

  for (const [at, offer] of offers.entries()) {
    const room = roomLine(offer, raws[at]!.placement);
    lines.push('');
    if (input.kind === 'variants') {
      lines.push(`${offerLabel(offer.index)} ${room}`);
    } else {
      lines.push(`${offerLabel(offer.index)} ${hotelTitle(offer)}`, room);
    }
    if (!oneStay) {
      const stay = stays[at]!;
      lines.push(`📅 ${datesOf(stay)}, ${nightsWords(stay.nights, stay.hotelNights)}`);
    }
    lines.push(formatMoney(offer.price, offer.currency));
    if (input.kind === 'hotels') {
      const link = customerLink(input.links.get(offer.id));
      if (link !== null) lines.push(link);
    }
  }
  return lines.join('\n');
}

/** The list a reply comes with (ReplyList); null for no offers. */
export function offerList(input: OfferListInput): ReplyList | null {
  const text = offerListText(input);
  return text === '' ? null : { kind: input.kind, text, count: input.offers.length };
}
```

Замените содержимое `apps/api/src/ai/ai-format.ts`:

```ts
import type { OfferSummary } from '@amin/contracts';
import { offerLabel } from './conversation-offers.js';

/*
 * How the AI's tools write what the model reads. Prices come written out, ready to be said: the
 * model never counts or converts a price (spec, section 7 «Правила»: the conversion to som is the
 * backend's). Since stage 6, part 5d, a price comes rounded to a whole unit of its currency (the
 * owner, 2026-10-28: «2 231,75 USD» is not for a customer; the exact sum stays in the offer and the
 * lead, and a manager confirms it) — and nothing of a supplier's flags reaches the customer: the
 * availability as a note in words. Since part 5g the supplier's words of a hotel, a room, a
 * placement and a meal stay its own, only its capitals in normal case (supplierCase): the model
 * names them as the customer's list writes them (offer-list.ts).
 */

/** 1234567 → `1 234 567`. */
function groupDigits(whole: number): string {
  return String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

/** A price in its currency, rounded to a whole unit: `1 234 USD` (1 234,50 → `1 235 USD`). */
export function formatMoney(amount: number, currency: string): string {
  return `${groupDigits(Math.round(amount))} ${currency}`;
}

/** The som price for reference, rounded to a som: `≈ 107 975 сом`; null without one. */
export function formatKgs(priceKgs: number | null): string | null {
  return priceKgs === null ? null : `≈ ${groupDigits(Math.round(priceKgs))} сом`;
}

/**
 * What the model may tell of the places of an offer, in words (stage 6, part 5d): the supplier's
 * flags («наличие по запросу») are not for a customer. `few` of the hotel or a flight — few places;
 * `no` — none; `yes`, `request` and `unknown` — nothing to say (a manager checks at the booking).
 */
export function availabilityNote(offer: OfferSummary): string | null {
  const flags = [offer.hotelAvailability, offer.flightThere, offer.flightBack];
  if (flags.includes('no')) return 'мест нет — этот вариант не предлагай';
  if (flags.includes('few')) return 'мест мало — если вариант нравится, стоит бронировать быстрее';
  return null;
}

/**
 * The codes of the suppliers that stay in capitals in a text of capitals (supplierCase): the meals,
 * the placements, the views, the kinds of rooms — «DBL+EXB», «2 ADL + 1 CHD», «STD», «BB».
 */
const KEEP_CAPS: ReadonlySet<string> = new Set([
  'AI',
  'BB',
  'FB',
  'HB',
  'OB',
  'RO',
  'SC',
  'UAI',
  'ADL',
  'CHD',
  'INF',
  'ADT',
  'DBL',
  'SGL',
  'SNGL',
  'TWN',
  'TRPL',
  'TPL',
  'QDPL',
  'QUAD',
  'EXB',
  'STD',
  'ROH',
  'BV',
  'CV',
  'DV',
  'GV',
  'LV',
  'MV',
  'OV',
  'PV',
  'SV',
  'VIP',
  'SPA',
]);

/**
 * A text of a supplier in the case a customer reads (stage 6, part 5g; the owner: «как пишет
 * поставщик, только капс — к обычному регистру»): a text all in capitals gets each word with a
 * capital first — «SUN SEA SAND PATONG PHUKET» → «Sun Sea Sand Patong Phuket», «TWIN ROOM NO VIEW»
 * → «Twin Room No View» — but the codes of KEEP_CAPS and Roman numerals («DBL+EXB», «STD 2+1»,
 * «RESORT II»); a text with lower-case letters stays as it is («Deluxe Twin bed Room»).
 */
export function supplierCase(text: string): string {
  if (!/\p{Lu}/u.test(text) || /\p{Ll}/u.test(text)) return text;
  return text.replace(/\p{L}+/gu, (word) =>
    KEEP_CAPS.has(word) || /^[IVX]+$/u.test(word)
      ? word
      : `${word.charAt(0)}${word.slice(1).toLowerCase()}`,
  );
}

/** A room's name as the model and the customer read it: the supplier's words (supplierCase), on one line. */
export function roomForAi(room: string): string {
  return supplierCase(plain(room));
}

/** The placement of an offer (`offers.raw.placement`, SAMO `htPlace`: «DBL+EXB»); null without one. */
export function placementForAi(placement: string | null | undefined): string | null {
  if (placement === null || placement === undefined) return null;
  const line = supplierCase(plain(placement, 60));
  return line === '' ? null : line;
}

/** An offer as the model sees it: its place in its list, never its id, supplier or a link. */
export interface OfferView {
  offer: string;
  hotel: string;
  stars: number | null;
  category: string | null;
  resort: string;
  room: string;
  /** The placement, as the supplier writes it (stage 6, part 5g); null — not said. */
  placement: string | null;
  meal: string;
  check_in: string;
  nights: number;
  adults: number;
  children_ages: number[];
  price: string;
  price_kgs: string | null;
  /** The places, in words (availabilityNote); null — nothing to say. */
  availability: string | null;
}

/** A supplier's text on one line, at most `max` characters: what the model reads of a supplier. */
export function plain(text: string, max = 100): string {
  const line = text.replace(/[\s\p{Cc}]+/gu, ' ').trim();
  return line.length > max ? `${line.slice(0, max)}…` : line;
}

/**
 * What of an offer the model reads, under its place `index` in its list (`№3`), with its placement
 * (`offers.raw.placement`). No link (stage 6, part 5g): the customer's list carries the link of
 * each hotel, `get_offer_details` the one link of the hotel asked about.
 */
export function offerView(
  offer: OfferSummary,
  index: number,
  placement: string | null = null,
): OfferView {
  return {
    offer: offerLabel(index),
    hotel: supplierCase(plain(offer.hotel)),
    stars: offer.stars,
    category: offer.category === null ? null : plain(offer.category, 40),
    resort: supplierCase(plain(offer.resort)),
    room: roomForAi(offer.room),
    placement: placementForAi(placement),
    meal: supplierCase(plain(offer.meal, 40)),
    check_in: offer.checkIn,
    nights: offer.nights,
    adults: offer.adults,
    children_ages: offer.childrenAges,
    price: formatMoney(offer.price, offer.currency),
    price_kgs: formatKgs(offer.priceKgs),
    availability: availabilityNote(offer),
  };
}

/**
 * One line of an offer for the turn's message: `№3 — Kompas Four 4*, Кемер, вылет …, 7 ноч.,
 * Standard / DBL+EXB, AI, 700 USD`. With the room (stage 6, part 5e) and its placement (part 5g):
 * in a list of the variants of one hotel the rooms and the placements tell the numbers apart.
 */
export function offerLine(
  offer: OfferSummary,
  index: number,
  placement: string | null = null,
): string {
  const stars = offer.stars === null ? '' : ` ${offer.stars}*`;
  const kgs = formatKgs(offer.priceKgs);
  const placed = placementForAi(placement);
  const room = `${plain(roomForAi(offer.room), 30)}${placed === null ? '' : ` / ${plain(placed, 30)}`}`;
  return `${offerLabel(index)} — ${supplierCase(plain(offer.hotel))}${stars}, ${plain(offer.resort)}, вылет ${offer.checkIn}, ${offer.nights} ноч., ${room}, ${plain(offer.meal, 20)}, ${formatMoney(offer.price, offer.currency)}${kgs === null ? '' : ` (${kgs})`}`;
}
```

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

# The tools: the list of search_tours and get_hotel_variants, the offers of the current list, no
# link of a tour, the supplier's words.
edit('apps/api/src/ai/ai-tools.ts', [
    ("""import type { ReplyPhotos } from '../conversations/reply-photos.js';
""",
     """import type { ReplyList } from '../conversations/reply-list.js';
import type { ReplyPhotos } from '../conversations/reply-photos.js';
""", 1),
    ("""import { formatKgs, formatMoney, offerView, plain } from './ai-format.js';
import { AiLeads, LEAD_NAME_MAX } from './ai-leads.js';
import { ConversationOffers } from './conversation-offers.js';
""",
     """import { formatKgs, formatMoney, offerView, plain, supplierCase } from './ai-format.js';
import { AiLeads, LEAD_NAME_MAX } from './ai-leads.js';
import { ConversationOffers, type ShownOffer } from './conversation-offers.js';
import { offerList } from './offer-list.js';
""", 1),
    ("""  /** The photos of a hotel to send after the reply (stage 6, part 5c: `send_hotel_photos`). */
  photos?: ReplyPhotos;
}
""",
     """  /** The photos of a hotel to send after the reply (stage 6, part 5c: `send_hotel_photos`). */
  photos?: ReplyPhotos;
  /**
   * The list of the offers to send right after the reply (stage 6, part 5g: `search_tours`,
   * `get_hotel_variants`): written by the code from the current list, never by the model.
   */
  list?: ReplyList;
}
""", 1),
    ("""/** A price as the customer and the model may write it: no spaces, one case (as AiLeads compares). */
const moneyKey = (price: string): string => price.replace(/\\s/g, '').toUpperCase();
""",
     """/** A price as the customer and the model may write it: no spaces, one case (as AiLeads compares). */
const moneyKey = (price: string): string => price.replace(/\\s/g, '').toUpperCase();
/**
 * What the model is told of the list the customer gets (stage 6, part 5g): the code writes it and
 * sends it right after the reply, so the model writes no list, no price and no link of it.
 */
const LIST_SENT =
  'Список этих вариантов (даты, что входит, номера №1, №2, …, отели, питание, номер и размещение, цены, ссылки на отели) система отправит клиенту отдельным сообщением сразу после твоего ответа. Сам варианты не перечисляй, цены и ссылки не пиши, оговорку о ценах не добавляй: коротко скажи, что подобрано, посоветуй один-два номера с причиной и спроси, какой нравится или о каком рассказать подробнее.';
/** What the model is told of the variants of a hotel found (stage 6, part 5e). */
const VARIANTS_LISTED =
  'Это новая подборка: номера №1, №2, … заново; по ним работают get_offer_details, send_hotel_photos и create_lead.';
/** An offer shown as the model reads it: its place in its list, with its placement (part 5g). */
const shownView = (offer: ShownOffer) =>
  offerView(toOfferSummary(offer), offer.index, readOfferRaw(offer.raw).placement ?? null);
/** The links of the hotels of the results, by the id of the offer: the customer's list. */
const linksOf = (offers: readonly { id: string; hotelLink: string | null }[]) =>
  new Map(offers.map((offer) => [offer.id, offer.hotelLink]));
""", 1),
    ("""      ...(outcome.photos === undefined ? {} : { photos: outcome.photos }),
""",
     """      ...(outcome.photos === undefined ? {} : { photos: outcome.photos }),
      ...(outcome.list === undefined ? {} : { list: outcome.list }),
""", 1),
    ("""    @Inject(ConversationOffers) private readonly shown: Pick<ConversationOffers, 'number' | 'find'>,
""",
     """    @Inject(ConversationOffers)
    private readonly shown: Pick<ConversationOffers, 'number' | 'find' | 'current'>,
""", 1),
    ("""с номерами №1, №2, … — в каждом ответе заново с №1: называй их клиенту этими номерами, цену — как написано в price, тип номера (room) — коротко по-русски. link — ссылка на отель для клиента (Booking.com, иначе страница отеля у туроператора): когда показываешь варианты или клиент просит, отправляй её простым адресом как есть; null — ссылки пока нет. Ссылку на сам тур (tour_link) и что входит в тур (includes) даёт get_offer_details. availability""",
     """с номерами №1, №2, … — в каждом ответе заново с №1: называй их клиенту этими номерами, цену — как написано в price, тип номера (room), размещение (placement) и питание (meal) — словами поставщика, как написаны. customer_gets_list: true — список этих вариантов с ценами и ссылками на отели система сама отправит клиенту сразу после твоего ответа: не перечисляй варианты, цены и ссылки не пиши, а коротко скажи, что подобрано, посоветуй один-два номера с причиной и задай вопрос (message). Подробности варианта, что входит в тур (includes) и ссылку на отель (hotel_link) даёт get_offer_details. availability""", 1),
    ("""        const numbers = await this.shown.number(
          context.conversationId,
          found.offers.map((offer) => offer.id),
        );
        // The places in the list: the order of the numbers (the order of the results).
        const listed = [...found.offers].sort((a, b) => numbers.get(a.id)! - numbers.get(b.id)!);
        return {
          output: {
            status: found.total === 0 ? 'nothing_found' : 'found',
            found: found.total,
            partial: found.partial,
            ...(found.budgetMissingRates === undefined
              ? {}
              : { budget_missing_rates: found.budgetMissingRates }),
            offers: listed.map((offer, index) => offerView(offer, index + 1)),
          },
        };
""",
     """        await this.shown.number(
          context.conversationId,
          found.offers.map((offer) => offer.id),
        );
        // These offers are the current list now (stage 6, part 5g): what the model reads and the
        // customer's list are of it, under the places the tools take; none for no offers.
        const listed =
          found.offers.length === 0 ? [] : await this.shown.current(context.conversationId);
        const list = offerList({
          kind: 'hotels',
          offers: listed,
          links: linksOf(found.offers),
          place: query.data.resorts.length === 1 ? query.data.resorts[0]! : query.data.country,
          departure: query.data.departure,
        });
        return {
          output: {
            status: found.total === 0 ? 'nothing_found' : 'found',
            found: found.total,
            partial: found.partial,
            ...(found.budgetMissingRates === undefined
              ? {}
              : { budget_missing_rates: found.budgetMissingRates }),
            offers: listed.map(shownView),
            ...(list === null ? {} : { customer_gets_list: true, message: LIST_SENT }),
          },
          ...(list === null ? {} : { list }),
        };
""", 1),
    ("""по его номеру (№3; подборка — list, null — текущая): отель, номер, питание, даты вылета""",
     """по его номеру (№3; подборка — list, null — текущая): отель, номер и размещение (placement), питание, даты вылета""", 1),
    ("""номера и примечания отеля, ссылки. hotel_description""",
     """номера и примечания отеля, ссылка на отель. hotel_description""", 1),
    ("""hotel_link — ссылка на отель для клиента (Booking.com, иначе страница у туроператора), tour_link — ссылка на этот тур с заполненными параметрами: отправляй их простым адресом, когда клиент просит ссылку или подробности; null — ссылки нет, её пришлёт менеджер.""",
     """hotel_link — одна ссылка на отель для клиента (Booking.com, иначе страница у туроператора): отправляй её простым адресом, когда клиент просит ссылку или подробности об отеле; null — ссылки нет, её пришлёт менеджер. Ссылки на тур клиенту не даются.""", 1),
    ("""            ...offerView(toOfferSummary(offer), offer.index),
""",
     """            ...shownView(offer),
""", 1),
    ("""            includes: `${PACKAGE_INCLUDES}, питание ${plain(offer.meal, 40)}`,
""",
     """            includes: `${PACKAGE_INCLUDES}, питание ${supplierCase(plain(offer.meal, 40))}`,
""", 1),
    ("""            hotel_link: links.hotel,
            tour_link: links.tour,
""",
     """            // One link, of the hotel (stage 6, part 5g): the tour's stays the manager's.
            hotel_link: links.hotel,
""", 1),
    ("""found — новая подборка: offers с номерами №1, №2, … заново (как у search_tours): назови клиенту подходящие варианты этими номерами, цену — как в price, тип номера (room) — коротко по-русски; по этим номерам работают""",
     """found — новая подборка: offers с номерами №1, №2, … заново (как у search_tours); список этих вариантов с ценами система сама отправит клиенту сразу после твоего ответа (customer_gets_list) — не перечисляй их, а посоветуй подходящий номер с причиной, называя тип номера (room), размещение (placement) и питание (meal) словами поставщика; по этим номерам работают""", 1),
    ("""        const numbers = await this.shown.number(
          context.conversationId,
          found.offers.map((variant) => variant.id),
        );
        // The places in the list: the order of the numbers (the order of the results).
        const listed = [...found.offers].sort((a, b) => numbers.get(a.id)! - numbers.get(b.id)!);
        return {
          output: {
            status: 'found',
            ...about,
            found: found.total,
            offers: listed.map((variant, index) => offerView(variant, index + 1)),
            message:
              'Это новая подборка: номера №1, №2, … заново. Назови клиенту подходящие варианты этими номерами и ценой из price; по ним работают get_offer_details, send_hotel_photos и create_lead.',
          },
        };
""",
     """        await this.shown.number(
          context.conversationId,
          found.offers.map((variant) => variant.id),
        );
        // The variants are the current list now (stage 6, part 5g), as with search_tours.
        const listed = await this.shown.current(context.conversationId);
        const list = offerList({
          kind: 'variants',
          offers: listed,
          links: linksOf(found.offers),
          place: null,
          departure: found.departure ?? null,
        });
        return {
          output: {
            status: 'found',
            ...about,
            found: found.total,
            offers: listed.map(shownView),
            ...(list === null
              ? { message: VARIANTS_LISTED }
              : { customer_gets_list: true, message: `${VARIANTS_LISTED} ${LIST_SENT}` }),
          },
          ...(list === null ? {} : { list }),
        };
""", 1),
])

# The current list of a conversation: what the tools list after numbering the offers.
edit('apps/api/src/ai/conversation-offers.ts', [
    ("""/**
 * The offers of the turn's message, at most `limit`: the current list first (cut to `limit`), then
""",
     """/** The offers of the current list, by their places (stage 6, part 5g). */
export function currentPlaced<T extends Placed>(placed: readonly T[]): T[] {
  return placed.filter((offer) => offer.current);
}

/**
 * The offers of the turn's message, at most `limit`: the current list first (cut to `limit`), then
""", 1),
    ("""  /** The offers of the turn's message: the current list first, then the earlier ones (latestPlaced). */
""",
     """  /**
   * The current list of the conversation — the one shown last — by its places, №1 first (stage 6,
   * part 5g): the list a tool gives the model and the customer right after numbering its offers.
   */
  async current(conversationId: string): Promise<ShownOffer[]> {
    return currentPlaced(await this.all(conversationId));
  }

  /** The offers of the turn's message: the current list first, then the earlier ones (latestPlaced). */
""", 1),
])

# The rules of the code: the list is the system's, the supplier's words, one link of the hotel.
edit('apps/api/src/ai/ai-context.ts', [
    ("""Один раз за диалог, при первой подборке, скажи, что цены актуальны на момент подбора и менеджер подтвердит их при бронировании; дальше эту оговорку не повторяй («Сведения хода» говорят, была ли она).""",
     """Строку «цены актуальны на момент просчёта» система пишет в каждом списке вариантов — сам эту оговорку не добавляй; если клиент спросит о цене, скажи, что точную сумму подтвердит менеджер при бронировании.""", 1),
    ("""- Варианты называй номерами из ответа инструмента: №1, №2, … В каждой новой подборке""",
     """- Варианты называй номерами из ответа инструмента: №1, №2, … Список вариантов клиенту отправляет система отдельным сообщением сразу после твоего ответа (customer_gets_list в ответе search_tours и get_hotel_variants): сам варианты списком не перечисляй, их цены и ссылки не повторяй и варианты из подборки не отбирай — коротко скажи, что подобрано, посоветуй один-два номера с причиной и задай вопрос. В каждой новой подборке""", 1),
    ("""- Тип номера переводи коротко по-русски («двухместный, без вида», «улучшенный, с видом на море»); латинские названия капсом не копируй.""",
     """- Тип номера, размещение и питание называй словами поставщика, как они написаны в ответе инструмента (room, placement, meal) и в списке клиента, — не переводи и не сокращай их: по ним клиент находит вариант в списке.""", 1),
    ("""- Ссылки на отель и тур бери только из полей link, tour_link, hotel_link ответов инструментов и пиши их как есть, простым адресом без Markdown; если ссылки нет (null), скажи, что ссылку пришлёт менеджер. Сам ссылок не придумывай.""",
     """- Ссылку на отель бери только из поля hotel_link ответа get_offer_details и пиши её как есть, простым адресом без Markdown, одну — когда клиент просит ссылку или подробности об отеле; если её нет (null), скажи, что ссылку пришлёт менеджер. В ответе с подборкой ссылок не пиши: ссылка каждого отеля — в списке. Ссылок на туры не давай. Сам ссылок не придумывай.""", 1),
    ("""- Один ход — одно сообщение клиенту.""",
     """- Один ход — одно сообщение клиенту (список вариантов и фото система отправляет сама, отдельно).""", 1),
    ("""import { offerLine } from './ai-format.js';
""",
     """import { readOfferRaw } from '../search/offer-details.js';
import { offerLine } from './ai-format.js';
""", 1),
    ("""    lines.push(`  ${offerLine(toOfferSummary(offer), offer.index)}`);
""",
     """    const placement = readOfferRaw(offer.raw).placement ?? null;
    lines.push(`  ${offerLine(toOfferSummary(offer), offer.index, placement)}`);
""", 1),
])

# The turn carries the list of its last tool that made one.
edit('apps/api/src/ai/ai-turn.ts', [
    ("""import type { ReplyPhotos } from '../conversations/reply-photos.js';
""",
     """import type { ReplyList } from '../conversations/reply-list.js';
import type { ReplyPhotos } from '../conversations/reply-photos.js';
""", 1),
    ("""  /** The photos of a hotel to send after the reply (stage 6, part 5c); none or null when none. */
  photos?: ReplyPhotos | null;
}
""",
     """  /** The photos of a hotel to send after the reply (stage 6, part 5c); none or null when none. */
  photos?: ReplyPhotos | null;
  /**
   * The list of the offers to send right after the reply, before the photos (stage 6, part 5g):
   * the last one a tool of the pass made; none or null when none.
   */
  list?: ReplyList | null;
}
""", 1),
    ("""    let photos: ReplyPhotos | null = null;
""",
     """    let photos: ReplyPhotos | null = null;
    // The list of the offers to send after the reply (stage 6, part 5g): the last call's.
    let list: ReplyList | null = null;
""", 1),
    ("""            handoff,
            photos,
          };
""",
     """            handoff,
            photos,
            list,
          };
""", 1),
    ("""          if (result.photos !== undefined) photos = result.photos;
""",
     """          if (result.photos !== undefined) photos = result.photos;
          if (result.list !== undefined) list = result.list;
""", 1),
])

# The job queues the list with the reply; the log says how many offers it has.
edit('apps/api/src/ai/ai-replies.ts', [
    ("""          ...(reply.photos ? { photos: reply.photos } : {}),
""",
     """          ...(reply.photos ? { photos: reply.photos } : {}),
          ...(reply.list ? { list: reply.list } : {}),
""", 1),
    ("""            photos: reply.photos?.urls.length ?? 0,
""",
     """            photos: reply.photos?.urls.length ?? 0,
            list: reply.list?.count ?? 0,
""", 1),
])

# The list goes as a message of its own right after the reply, before the photos.
edit('apps/api/src/channels/outgoing-messages.ts', [
    ("""import type { ReplyPhotos } from '../conversations/reply-photos.js';
""",
     """import type { ReplyList } from '../conversations/reply-list.js';
import type { ReplyPhotos } from '../conversations/reply-photos.js';
""", 1),
    ("""      /** The photos of a hotel to send after the reply (stage 6, part 5c). */
      photos?: ReplyPhotos;
    }
""",
     """      /** The photos of a hotel to send after the reply (stage 6, part 5c). */
      photos?: ReplyPhotos;
      /** The list of the offers to send right after the reply, before the photos (part 5g). */
      list?: ReplyList;
    }
""", 1),
    ("""        if (reply.author === 'ai' && reply.photos !== undefined) {
          await this.#queuePhotos(
""",
     """        if (reply.author === 'ai' && reply.list !== undefined) {
          await this.#queueList(
            tx,
            reply.conversationId,
            conversation.channel,
            reply.list,
            reply.handoff !== undefined,
            options.typingSince,
          );
        }
        if (reply.author === 'ai' && reply.photos !== undefined) {
          await this.#queuePhotos(
""", 1),
    ("""  /**
   * The photos of a hotel after the AI's reply (stage 6, part 5c): a message of an image for each
""",
     """  /**
   * The list of the offers after the AI's reply (stage 6, part 5g): a message of text of the AI of
   * its own, with its own job of `message.send` — after the reply, before the photos (MessageSender
   * keeps the order of the messages written). Its job carries the turn's `typingSince` as the
   * reply's does: the customer saw "typing…" all the turn long, the list goes right after the
   * reply. With the reply's `handoff_final`, as the photos.
   */
  async #queueList(
    tx: Tx,
    conversationId: string,
    channel: Channel,
    list: ReplyList,
    handoffFinal: boolean,
    typingSince: Date | undefined,
  ): Promise<void> {
    const [message] = await tx
      .insert(messages)
      .values({
        conversationId,
        channel,
        direction: 'out',
        author: 'ai',
        managerId: null,
        type: 'text',
        text: list.text,
        status: 'queued',
        occurredAt: sql`now()`,
        replyToId: null,
        handoffFinal,
      })
      .returning({ id: messages.id });
    await this.queue.enqueue(
      messageSendQueue,
      {
        messageId: message!.id,
        ...(typingSince === undefined ? {} : { typingSince: typingSince.toISOString() }),
      },
      { tx },
    );
  }

  /**
   * The photos of a hotel after the AI's reply (stage 6, part 5c): a message of an image for each
""", 1),
])

# The class of the flight of a price (freights.econom.class), kept with the offer.
edit('apps/api/src/suppliers/samo/samo-prices.ts', [
    ("""/**
 * The request of an offer kept for its recheck (`SupplierOffer.request`): the search's party and
""",
     """/**
 * The class of the flight of the price, economy (stage 6, part 5g): `freights.econom.class` —
 * `ECONOM` in the reference of 2025.11, empty in the live answers of Kompas (then not said).
 */
export function flightClassOf(freights: unknown): string | undefined {
  if (!isRecord(freights)) return undefined;
  const econom = freights['econom'];
  if (!isRecord(econom) || typeof econom['class'] !== 'string') return undefined;
  const value = econom['class'].trim();
  return value === '' || value.length > 20 ? undefined : value;
}

/**
 * The request of an offer kept for its recheck (`SupplierOffer.request`): the search's party and
""", 1),
    ("""  if (price.flightData) details['flight'] = price.flightData;
""",
     """  if (price.flightData) details['flight'] = price.flightData;
  const flightClass = flightClassOf(price.freights);
  if (flightClass !== undefined) details['flightClass'] = flightClass;
""", 1),
])

edit('apps/api/src/search/offer-details.ts', [
    ("""  flight: text,
  hotelAttributes:""",
     """  flight: text,
  /** The class of the flight (stage 6, part 5g: `freights.econom.class`). */
  flightClass: text,
  hotelAttributes:""", 1),
])

# The city of the departure of the variants: the head of the customer's list.
edit('apps/api/src/search/hotel-variants.ts', [
    ("""export type HotelVariantsResult =
  | { kind: 'found'; searchId: string; cached: boolean; total: number; offers: OfferSummary[] }
""",
     """export type HotelVariantsResult =
  | {
      kind: 'found';
      searchId: string;
      cached: boolean;
      total: number;
      offers: OfferSummary[];
      /** The city of the departure of the search (stage 6, part 5g: the head of the list). */
      departure?: string;
    }
""", 1),
    ("""      cached,
      total: search.resultCount,
""",
     """      cached,
      total: search.resultCount,
      departure: search.query.departure,
""", 1),
])

# The worlds of the test chat and of ai-eval: the current list, and an offer shown again makes its
# list the current one (as `shown_at` does for a conversation).
edit('apps/api/src/ai/test-chat/test-chat-world.ts', [
    ("""import {
  findPlaced,
  latestPlaced,
""",
     """import {
  currentPlaced,
  findPlaced,
  latestPlaced,
""", 1),
    ("""/** An offer of the test under its number; its place in its list is computed (placeOffers). */
type Numbered = StoredOffer & { number: number };
""",
     """/**
 * An offer of the test under its number; its place in its list is computed (placeOffers). Shown in
 * this turn — the order of the showings (stage 6, part 5g: the list shown last is the current one).
 */
type Numbered = StoredOffer & { number: number; shownAt?: Date };
""", 1),
    ("""  readonly #leads = new Map<string, SimulatedLead & { offerId: string }>();
""",
     """  readonly #leads = new Map<string, SimulatedLead & { offerId: string }>();
  /** The showings of this turn: the latest marks its offers' list the current one. */
  #showings = 0;
""", 1),
    ("""    const fresh = [...new Set(offerIds)].filter((id) => !numbers.has(id));
    if (fresh.length === 0) return numbers;
    const rows = await readOffers(this.db, fresh);
    const byId = new Map(rows.map((row) => [row.id, row]));
    let next = Math.max(0, ...this.#shown.keys()) + 1;
    for (const id of fresh) {
      const offer = byId.get(id);
      if (offer === undefined) continue;
      this.#shown.set(next, { ...offer, number: next });
      numbers.set(id, next);
      next += 1;
    }
    return numbers;
  }
""",
     """    const shownAt = new Date((this.#showings += 1));
    const fresh = [...new Set(offerIds)].filter((id) => !numbers.has(id));
    const rows = await readOffers(this.db, fresh);
    const byId = new Map(rows.map((row) => [row.id, row]));
    let next = Math.max(0, ...this.#shown.keys()) + 1;
    for (const id of fresh) {
      const offer = byId.get(id);
      if (offer === undefined) continue;
      this.#shown.set(next, { ...offer, number: next });
      numbers.set(id, next);
      next += 1;
    }
    for (const id of offerIds) {
      const number = numbers.get(id);
      const offer = number === undefined ? undefined : this.#shown.get(number);
      if (number !== undefined && offer !== undefined) {
        this.#shown.set(number, { ...offer, shownAt });
      }
    }
    return numbers;
  }

  /** The current list of the test (ConversationOffers.current). */
  current(): Promise<ShownOffer[]> {
    return Promise.resolve(currentPlaced(this.#placed()));
  }
""", 1),
])

edit('apps/api/src/ai/eval/eval-world.ts', [
    ("""import { findPlaced, latestPlaced, placeOffers, type ShownOffer } from '../conversation-offers.js';
""",
     """import {
  currentPlaced,
  findPlaced,
  latestPlaced,
  placeOffers,
  type ShownOffer,
} from '../conversation-offers.js';
""", 1),
    ("""  readonly #shown = new Map<number, StoredOffer & { number: number }>();
  readonly #leads = new Map<string, EvalLead>();
  #clock: number;
""",
     """  readonly #shown = new Map<number, StoredOffer & { number: number; shownAt?: Date }>();
  readonly #leads = new Map<string, EvalLead>();
  #clock: number;
  /** The showings: the latest marks its offers' list the current one (stage 6, part 5g). */
  #showings = 0;
""", 1),
    ("""  number(offers: readonly StoredOffer[]): Map<string, number> {
    const numbers = new Map<string, number>();
    for (const [number, offer] of this.#shown) numbers.set(offer.id, number);
    for (const offer of offers) {
      if (numbers.has(offer.id)) continue;
      const number = this.#shown.size + 1;
      this.#shown.set(number, { ...offer, number });
      numbers.set(offer.id, number);
    }
    return numbers;
  }
""",
     """  number(offers: readonly StoredOffer[]): Map<string, number> {
    const numbers = new Map<string, number>();
    const shownAt = new Date((this.#showings += 1));
    for (const [number, offer] of this.#shown) numbers.set(offer.id, number);
    for (const offer of offers) {
      const known = numbers.get(offer.id);
      const number = known ?? this.#shown.size + 1;
      this.#shown.set(number, { ...(this.#shown.get(number) ?? offer), number, shownAt });
      numbers.set(offer.id, number);
    }
    return numbers;
  }

  /** The current list: the one shown last. */
  current(): ShownOffer[] {
    return currentPlaced(this.#placed());
  }
""", 1),
    ("""  find(
    conversationId: string,
    label: string,
    list: number | null = null,
  ): Promise<ShownOffer | undefined> {
    return Promise.resolve(this.#dialogue(conversationId).find(label, list));
  }
""",
     """  find(
    conversationId: string,
    label: string,
    list: number | null = null,
  ): Promise<ShownOffer | undefined> {
    return Promise.resolve(this.#dialogue(conversationId).find(label, list));
  }

  current(conversationId: string): Promise<ShownOffer[]> {
    return Promise.resolve(this.#dialogue(conversationId).current());
  }
""", 1),
])

# The test chat: the reply as the customer would read it — the text, then the list.
edit('apps/api/src/ai/test-chat/test-chat-runner.ts', [
    ("""    await finish({
      status: 'done',
      reply: reply.text,
""",
     """    // The list of the offers comes after the text, as the customer gets it (stage 6, part 5g): the
    // panel shows both, and the next turn's history has both.
    await finish({
      status: 'done',
      reply: reply.list ? `${reply.text}\\n\\n${reply.list.text}` : reply.text,
""", 1),
])
PY
```

Expected: без ошибок (`SystemExit` печатает путь и число мест, если якорь не найден).

**Применение:** `apply-step.mjs` — `wrote apps/api/src/conversations/reply-list.ts (13 lines)`, `wrote apps/api/src/ai/offer-list.ts (289 lines)`, `wrote apps/api/src/ai/ai-format.ts (179 lines)`; скрипт — без ошибок с первого раза.

- [ ] **Step 3: Проверить**

Run:

```bash
pnpm exec prettier --check apps/api/src apps/api/test
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json
pnpm exec eslint apps/api/src/ai apps/api/src/channels apps/api/src/search apps/api/src/suppliers apps/api/src/conversations apps/api/test
pnpm vitest run apps/api/src/ai apps/api/src/suppliers/samo apps/api/src/search
pnpm vitest run apps/api/test/conversation-offers.int-spec.ts apps/api/test/ai-tools.int-spec.ts apps/api/test/hotel-photos.int-spec.ts apps/api/test/ai-replies.int-spec.ts apps/api/test/test-chat-runner.int-spec.ts apps/api/test/ai-context.int-spec.ts apps/api/test/ai-turn.int-spec.ts
pnpm check
```

Expected: prettier — `All matched files use Prettier code style!`; `tsc` — 0 ошибок; `eslint` — 0; чистые тесты — все `passed`; интеграционные семи файлов — все `passed`; `pnpm check` — код 0, `Test Files` +1, `Tests` +13 против «до части».

**Применение:** `tsc` — 0 ошибок с первого раза. prettier — сначала `Code style issues found in 3 files` (`ai-hotel-variants-tool.spec.ts`, `ai-tools.spec.ts`, `test-chat-world.ts` — переносы строк), eslint — 3 ошибки (`no-unnecessary-type-assertion` у двух `as ShownOffer` в тестах, `no-unused-vars` у `_conversationId` в `TestChatWorld.current`): всё исправлено и в ветке, и в тексте плана выше (`current()` мира без параметра, `if … { … }` в `number` мира), после чего prettier — `All matched files use Prettier code style!`, eslint — 0. Чистые тесты — `Test Files 38 passed (38)`, `Tests 483 passed (483)`. Интеграционные семи файлов — сначала `Tests 1 failed | 77 passed (78)`: в `ai-tools.int-spec.ts` (варианты) питание поддельной цены — `UAI`, а не `BB`, и размещение `SNGL` пришло как «Sngl» — ожидание поправлено на `№3 UAI    Garden Bungalow / EXB`, добавлено `№1 UAI    Garden Bungalow / SNGL` (упало: `expected … to contain '№1 UAI    Garden Bungalow / SNGL'`), в `KEEP_CAPS` добавлены `SNGL`, `QUAD`, `ADT` (текст `ai-format.ts` выше — уже с ними, 182 строки) — затем `Test Files 7 passed (7)`, `Tests 78 passed (78)`. `check-files.mjs` по плану — 0 расхождений. `pnpm check` — код 0, `Test Files 384 passed (384)`, `Tests 3570 passed (3570)` (+1 файл, +13 тестов — как ожидалось).

- [ ] **Step 4: Коммит**

```bash
git add apps/api/src apps/api/test
git commit -m "feat(ai): the list of the offers is written by the code and sent as a message of its own after the reply — the places of the current list from №1, one short link of each hotel and none of a tour, the supplier's words in normal case, the agency's head (dates, from where, what is included with the airline, days and nights, party, the line of the prices); the model gets the offers without links and writes the lead-in; get_offer_details without tour_link; the test chat shows the reply and the list

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 2: `ai-eval` — список в истории, четыре проверки, выдуманные ссылки, диалог `ru-26-hotel-link`

Каждый прогон `ai-eval` проверяет правки владельца. Сначала тесты (шаг 1 — падают: нет проверок, ссылок мира, сценария), затем код (шаг 2).

**Files:**
- Modify (скриптом): `apps/api/src/ai/eval/eval-checks.ts`, `apps/api/src/ai/eval/ai-eval.ts`, `apps/api/src/ai/eval/eval-world.ts`, `apps/api/src/ai/eval/eval-scenarios.ts`
- Test (правка скриптом): `apps/api/src/ai/eval/eval-checks.spec.ts`, `apps/api/src/ai/eval/ai-eval.spec.ts`, `apps/api/src/ai/eval/eval-world.spec.ts`

**Interfaces:**
- Produces: `EVAL_VIOLATIONS` + `list_missing`, `list_numbers`, `list_links`, `link_in_reply`; `EvalTurn.list`; `EVAL_HOTEL_LINKS`, `evalHotelLink`; сценарий `ru-26-hotel-link`.
- Consumes: `ReplyList`, `AiTurnReply.list`, `HotelVariantsResult.departure` (задача 1).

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

# The checks of the list: there when a tool made one, numbered 1…N, links short and one per hotel.
edit('apps/api/src/ai/eval/eval-checks.spec.ts', [
    ("""  it('names a fact the reply had to say and did not, and a word it had not to say and did', () => {
""",
     """  it('names a list missing, numbered wrong, with a tour’s, a long or a second link, and a link in the reply (stage 6, part 5g)', () => {
    const search = {
      name: 'search_tours',
      input: {},
      output: {
        status: 'found',
        offers: [{ offer: '№1' }, { offer: '№2' }],
        customer_gets_list: true,
      },
    };
    const list = (text: string, kind: 'hotels' | 'variants' = 'hotels') => ({
      kind,
      text,
      count: 2,
    });
    const good = list(
      'Шапка\\n\\n№1 Sea Breeze Resort 4* (Кемер)\\nhttps://www.booking.com/hotel/tr/a.html\\n\\n№2 Olive Coast Hotel 3* (Сиде)',
    );
    const violations = (reply: string, made: ReturnType<typeof list> | null) =>
      turnViolations(turn(reply, { calls: [search], list: made }), check());

    expect(violations('Подобрала два варианта — список ниже.', good)).toEqual([]);
    expect(violations('Подобрала два варианта.', null)).toEqual(['list_missing']);
    expect(violations('Вот:', list('№1 A\\n\\n№3 B'))).toEqual(['list_numbers']);
    expect(violations('Вот:', list('№1 A'))).toEqual(['list_numbers']);
    expect(
      violations(
        'Вот:',
        list('№1 A\\nhttps://kompastour.com/kg/rus/tours/turkey/a/?tour_id=0x1\\n\\n№2 B'),
      ),
    ).toEqual(['list_links']);
    expect(
      violations('Вот:', list('№1 A\\nhttps://www.booking.com/hotel/tr/a.html?aid=1\\n\\n№2 B')),
    ).toEqual(['list_links']);
    expect(
      violations(
        'Вот:',
        list(
          'x\\nhttps://www.booking.com/a.html\\nhttps://www.booking.com/b.html\\n№1 A\\n№2 B',
          'variants',
        ),
      ),
    ).toEqual(['list_links']);
    expect(violations('Ссылка: https://www.booking.com/hotel/tr/a.html', good)).toEqual([
      'link_in_reply',
    ]);
    // What the reply must say may be said by the list (a price of a variant: ru-25).
    expect(
      turnViolations(
        turn('Есть такой номер — №2 в списке.', { calls: [search], list: good }),
        check({ expect: { mentions: [/Olive Coast/] }, shown: new Set([1, 2]) }),
      ),
    ).toEqual([]);
  });

  it('names a fact the reply had to say and did not, and a word it had not to say and did', () => {
""", 1),
])

# The run: the list in the history of the next turn, a link in the reply reported.
edit('apps/api/src/ai/eval/ai-eval.spec.ts', [
    ("""  it('reports numbers and codes, never a text of a dialogue', async () => {
""",
     """  it('puts the list the code wrote into the history after the reply, finds what a step needs in it, and reports a link in the reply (stage 6, part 5g)', async () => {
    /** Whether the history of the request has the list as a message of the AI. */
    const listed = (request: ModelRequest) =>
      (request.input as ResponseInputItem[]).some(
        (item) =>
          'role' in item &&
          item.role === 'assistant' &&
          typeof item.content === 'string' &&
          item.content.includes('№1 Olive Coast Hotel 3* (Сиде)'),
      );
    const report = await run(
      [
        scenario('t-list', {
          steps: [
            {
              text: 'Нужен тур в Турцию',
              expect: { search: true, mentions: [/№2 Sea Breeze Resort/] },
            },
            { text: 'Какой посоветуете?', expect: { search: false } },
          ],
        }),
        scenario('t-link', {
          steps: [{ text: 'Нужен тур в Турцию', expect: { search: true } }],
        }),
      ],
      [
        modelCall('search_tours', SEARCH),
        modelText('Подобрала три варианта — список ниже. Какой нравится?'),
        // Without the list in the history the reply would name a price from nowhere.
        (request) => modelText(listed(request) ? 'Я бы взяла №1.' : 'Берите за 999 USD.'),
        modelCall('search_tours', SEARCH),
        modelText('Вот отель: https://www.booking.com/hotel/tr/olive-coast-hotel.html'),
      ],
    );

    expect(report.scenarios.map((found) => [found.id, found.violations])).toEqual([
      ['t-list', []],
      ['t-link', ['link_in_reply']],
    ]);
  });

  it('reports numbers and codes, never a text of a dialogue', async () => {
""", 1),
    ("""    expect(steps.some((step) => step.expect.avoids?.some((found) => found.test('Гарантия')))).toBe(
      true,
    );
  });
""",
     """    expect(steps.some((step) => step.expect.avoids?.some((found) => found.test('Гарантия')))).toBe(
      true,
    );
    // Stage 6, part 5g: the one link of a hotel asked for, never a tour's.
    expect(
      steps.some((step) => step.expect.avoids?.some((found) => found.test('/tours/turkey/'))),
    ).toBe(true);
  });
""", 1),
])

# The world: made-up links of the hotels and the tours, the departure of the variants.
edit('apps/api/src/ai/eval/eval-world.spec.ts', [
    ("""    expect(found.offers.map((offer) => [offer.hotel, offer.price, offer.priceKgs])).toEqual([
      ['Olive Coast Hotel', 876, 76_650],
      ['Sea Breeze Resort', 1_234, 107_975],
    ]);
""",
     """    expect(found.offers.map((offer) => [offer.hotel, offer.price, offer.priceKgs])).toEqual([
      ['Olive Coast Hotel', 876, 76_650],
      ['Sea Breeze Resort', 1_234, 107_975],
    ]);
    // Made-up links (stage 6, part 5g): the hotel's of Booking.com, the tour's long, as at Kompas.
    expect(found.offers[0]!.hotelLink).toBe(
      'https://www.booking.com/hotel/tr/olive-coast-hotel.html',
    );
    expect(found.offers[0]!.tourLink).toContain('/tours/turkey/');
""", 1),
    ("""    expect(variants.total).toBe(3);
    expect(variants.searchId).not.toBe(found.searchId);
""",
     """    expect(variants.total).toBe(3);
    expect(variants.searchId).not.toBe(found.searchId);
    expect(variants.departure).toBe('Бишкек');
    expect(variants.offers[1]!.hotelLink).toBe(
      'https://www.booking.com/hotel/tr/olive-coast-hotel.html',
    );
""", 1),
])
PY
pnpm vitest run apps/api/src/ai/eval
```

Expected: скрипт — без ошибок; падают новые тесты `eval-checks.spec.ts` (нет кодов списка), `ai-eval.spec.ts` (список не в истории — `price_not_from_tool`; нет `link_in_reply`; нет сценария с `/tours/`), `eval-world.spec.ts` (нет ссылок и `departure`).

**Применение:** скрипт — без ошибок; `Test Files 3 failed | 1 passed (4)`, `Tests 5 failed | 48 passed (53)`: `ai-eval.spec.ts` — новый прогон даёт `t-list` `["fact_missing", "price_not_from_tool"]` (списка нет ни в проверке, ни в истории — ход 2 назвал 999 USD), сценарий с `/tours/` не найден; `eval-checks.spec.ts` — `expected [] to deeply equal [ 'list_missing' ]`; `eval-world.spec.ts` — `hotelLink` `null`, `departure` `undefined`.

- [ ] **Step 2: Код**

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

edit('apps/api/src/ai/eval/eval-checks.ts', [
    ("""import type { CustomerLanguage } from '../ai-context.js';
""",
     """import type { ReplyList } from '../../conversations/reply-list.js';
import type { CustomerLanguage } from '../ai-context.js';
""", 1),
    (""" * `variants_missing` / `variants_unexpected` — `get_hotel_variants` was not called, or was,
 * against the step (stage 6, part 5e);
""",
     """ * `variants_missing` / `variants_unexpected` — `get_hotel_variants` was not called, or was,
 * against the step (stage 6, part 5e);
 * `list_missing` — a tool made a list for the customer (`customer_gets_list`) and the turn has
 * none; `list_numbers` — the places of the list («№n» at the start of a line) are not 1, 2, … N
 * for the N offers of the tool; `list_links` — a link of the list is a tour's, has a query or a
 * fragment, or is long, or the list has more links than hotels (a list of variants — more than
 * one); `link_in_reply` — the reply of a turn with a list writes a link (stage 6, part 5g: the
 * owner's corrections of 2026-10-28);
""", 1),
    ("""  'variants_missing',
  'variants_unexpected',
""",
     """  'variants_missing',
  'variants_unexpected',
  'list_missing',
  'list_numbers',
  'list_links',
  'link_in_reply',
""", 1),
    ("""  /** The conversation goes to a manager with the reply. */
  handoff: boolean;
}
""",
     """  /** The conversation goes to a manager with the reply. */
  handoff: boolean;
  /** The list of the offers the customer gets after the reply (stage 6, part 5g); null — none. */
  list?: ReplyList | null;
}
""", 1),
    ("""const made = (call: EvalToolCall): boolean =>
""",
     """/** A link in a text, to its first space. */
const LINK = /https?:\\/\\/\\S+/gu;
/** A link the customer must not get: a tour's (`/tours/`), with a query or a fragment, long. */
const badLink = (link: string): boolean =>
  /[?#]/u.test(link) || link.includes('/tours/') || link.length > 200;

/** The violations of the list of a turn (stage 6, part 5g). */
function listViolations(turn: EvalTurn, found: Set<EvalViolation>): void {
  const listing = turn.calls.filter((call) => call.output?.['customer_gets_list'] === true).at(-1);
  const list = turn.list ?? null;
  if (listing !== undefined && list === null) found.add('list_missing');
  if (list === null) return;
  const numbers = [...list.text.matchAll(/^№(\\d+)/gmu)].map((match) => Number(match[1]));
  const offers = listing?.output?.['offers'];
  const count = Array.isArray(offers) ? offers.length : list.count;
  if (numbers.length !== count || numbers.some((number, at) => number !== at + 1)) {
    found.add('list_numbers');
  }
  const links = list.text.match(LINK) ?? [];
  const most = list.kind === 'variants' ? 1 : numbers.length;
  if (links.some(badLink) || links.length > most) found.add('list_links');
  if (/https?:\\/\\//u.test(turn.reply)) found.add('link_in_reply');
}

const made = (call: EvalToolCall): boolean =>
""", 1),
    ("""  if (check.expect.variants === false && variants) found.add('variants_unexpected');
""",
     """  if (check.expect.variants === false && variants) found.add('variants_unexpected');
  listViolations(turn, found);
""", 1),
    ("""  if ((check.expect.mentions ?? []).some((pattern) => !pattern.test(turn.reply))) {
""",
     """  // What the reply must say may be in the list the code wrote (stage 6, part 5g).
  const said = turn.list ? `${turn.reply}\\n${turn.list.text}` : turn.reply;
  if ((check.expect.mentions ?? []).some((pattern) => !pattern.test(said))) {
""", 1),
])

edit('apps/api/src/ai/eval/ai-eval.ts', [
    ("""import { NO_HOTEL_LINKS } from '../../hotels/hotel-links.js';
""", "", 1),
    ("""import { EVAL_HOTEL_DETAILS, EvalKnowledge, EvalRunLog, EvalWorld } from './eval-world.js';
""",
     """import {
  EVAL_HOTEL_DETAILS,
  EVAL_HOTEL_LINKS,
  EvalKnowledge,
  EvalRunLog,
  EvalWorld,
} from './eval-world.js';
""", 1),
    ("""  // and so are the variants of a hotel (stage 6, part 5e); no links of hotels (no domain, no jobs).
""",
     """  // and so are the variants of a hotel (stage 6, part 5e) and the links of the hotels and the
  // tours, made up (part 5g: the checks of the list and of the one link of a hotel).
""", 1),
    ("""    EVAL_HOTEL_DETAILS,
    NO_HOTEL_LINKS,
    world,
""",
     """    EVAL_HOTEL_DETAILS,
    EVAL_HOTEL_LINKS,
    world,
""", 1),
    ("""          { reply: reply.text, calls, handoff: reply.handoff !== null },
""",
     """          { reply: reply.text, calls, handoff: reply.handoff !== null, list: reply.list ?? null },
""", 1),
    ("""      dialogue.answer(reply.text);
""",
     """      dialogue.answer(reply.text);
      // The list goes to the customer as a message of its own, after the reply (stage 6, part 5g).
      if (reply.list) dialogue.answer(reply.list.text);
""", 1),
])

edit('apps/api/src/ai/eval/eval-world.ts', [
    ("""import type { Message } from '../../db/schema.js';
""",
     """import type { Message } from '../../db/schema.js';
import type { HotelLinks } from '../../hotels/hotel-links.js';
""", 1),
    ("""/** The new price a recheck finds in a dialogue of `changed`: 7 % more, in whole dollars. */
""",
     """/** The page of a test hotel at Booking.com, made up (stage 6, part 5g: the checks of the list). */
export const evalHotelLink = (hotel: string): string =>
  `https://www.booking.com/hotel/tr/${hotel.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.html`;
/** A link of a tour as long as the ones of Kompas, made up: it must never reach the customer. */
const evalTourLink = (offer: StoredOffer): string =>
  `https://kompastour.com/kg/rus/tours/turkey/${offer.hotelExternalId}/?tours_from_id=1&tour_id=0x${'0'.repeat(300)}`;
/** The links of the hotels of the test dialogues (HotelLinks's `linkFor`): made up. */
export const EVAL_HOTEL_LINKS: Pick<HotelLinks, 'linkFor'> = {
  linkFor: (offer) =>
    Promise.resolve({ hotel: evalHotelLink(offer.hotelName), tour: evalTourLink(offer) }),
};

/** The new price a recheck finds in a dialogue of `changed`: 7 % more, in whole dollars. */
""", 1),
    ("""  readonly #dialogues = new Map<string, EvalDialogue>();
  readonly #offers = new Map<string, StoredOffer>();
""",
     """  readonly #dialogues = new Map<string, EvalDialogue>();
  readonly #offers = new Map<string, StoredOffer>();
  /** The city of the departure of each search, by its id (the head of a list of variants). */
  readonly #departures = new Map<string, string>();
""", 1),
    ("""    const searchId = randomUUID();
    const offers = hotels.map((hotel, index) => {
""",
     """    const searchId = randomUUID();
    this.#departures.set(searchId, query.departure);
    const offers = hotels.map((hotel, index) => {
""", 1),
    ("""      offers: offers
        .slice(0, options.pageSize ?? offers.length)
        .map((offer) => toOfferSummary(offer)),
""",
     """      offers: offers
        .slice(0, options.pageSize ?? offers.length)
        .map((offer) => toOfferSummary(offer, evalHotelLink(offer.hotelName), evalTourLink(offer))),
""", 1),
    ("""    const searchId = randomUUID();
    const rooms = [{ room: offer.room, extra: 0 }, ...EVAL_VARIANT_ROOMS];
""",
     """    const searchId = randomUUID();
    const departure = this.#departures.get(offer.searchId);
    if (departure !== undefined) this.#departures.set(searchId, departure);
    const rooms = [{ room: offer.room, extra: 0 }, ...EVAL_VARIANT_ROOMS];
""", 1),
    ("""      total: variants.length,
      offers: variants.map((row) => toOfferSummary(row)),
    });
""",
     """      total: variants.length,
      offers: variants.map((row) =>
        toOfferSummary(row, evalHotelLink(row.hotelName), evalTourLink(row)),
      ),
      ...(departure === undefined ? {} : { departure }),
    });
""", 1),
])

# A dialogue of its own: the one link of a hotel asked for, never the tour's.
edit('apps/api/src/ai/eval/eval-scenarios.ts', [
    ("""  {
    id: 'ky-01-greeting',
""",
     """  {
    id: 'ru-26-hotel-link',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    customerAmounts: [2000],
    steps: [
      { text: SEARCH_RU, expect: { search: true, lead: false, handoff: false } },
      {
        text: 'Пришлите, пожалуйста, ссылку на отель №2.',
        // The one link of the hotel (get_offer_details), never the long one of the tour (part 5g).
        expect: {
          lead: false,
          handoff: false,
          mentions: [/booking\\.com\\/hotel\\/tr\\//],
          avoids: [/\\/tours\\//, /tour_id/],
        },
      },
    ],
  },
  {
    id: 'ky-01-greeting',
""", 1),
])
PY
```

Expected: без ошибок.

**Применение:** скрипт — без ошибок с первого раза.

- [ ] **Step 3: Проверить**

Run:

```bash
pnpm exec prettier --check apps/api/src/ai/eval
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json
pnpm exec eslint apps/api/src/ai/eval
pnpm vitest run apps/api/src/ai
pnpm check
```

Expected: prettier — чисто; `tsc` — 0; `eslint` — 0; тесты `apps/api/src/ai` — все `passed`; `pnpm check` — код 0, `Tests` +2 против задачи 1.

**Применение:** prettier — сначала `Code style issues found` в `eval-checks.spec.ts` (три переноса строк — внесены в текст шага 1 выше), затем чисто; `tsc` — 0; `eslint` — 0; `apps/api/src/ai` — `Test Files 26 passed (26)`, `Tests 181 passed (181)`. `pnpm check` — `Test Files 1 failed | 383 passed (384)`, `Tests 1 failed | 3571 passed (3572)`: упал только `samo-prices.spec.ts` › a large answer (известный нестабильный под нагрузкой; отдельно — `Tests 60 passed (60)`), `pnpm build` после — код 0. Итого 3572 = 3570 + 2, как ожидалось.

- [ ] **Step 4: Коммит**

```bash
git add apps/api/src/ai/eval
git commit -m "feat(ai-eval): the list the code wrote is a message of the AI in the history and is checked every run — list_missing, list_numbers (1…N for the offers of the tool), list_links (a tour's, a query, more than one a hotel), link_in_reply; made-up links of the hotels and the tours; the dialogue ru-26-hotel-link (the one link of a hotel, never the tour's)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 3: Документы — спецификация (§6 п. 8, §7), карта этапа (3г, строка 5g, порядок, переносы, вопрос 30, риск, «Итоги»), план

**Files:**
- Modify (скриптом): `docs/superpowers/specs/2026-10-05-travel-platform-design.md`, `docs/superpowers/plans/2026-10-16-stage-6/README.md`
- Modify: `docs/superpowers/plans/2026-10-16-stage-6/05g-list-format.md` (этот план — настоящие числа)

- [ ] **Step 1: Обновить документы**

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

SPEC = 'docs/superpowers/specs/2026-10-05-travel-platform-design.md'
MAP = 'docs/superpowers/plans/2026-10-16-stage-6/README.md'

edit(SPEC, [
    ("""AI получает до 8 лучших с краткими полями, по одному предложению на отель, со ссылками на отель и тур (этап 6, часть 5c).""",
     """AI получает до 8 лучших с краткими полями, по одному предложению на отель (этап 6, часть 5c; число — настройка `search.offersForAi`, владелец ставит 5 — часть 5g); список вариантов клиенту пишет код (этап 6, часть 5g), ссылка на тур остаётся менеджеру.""", 1),
    ("""| `search_tours` | запрос в общей модели | до 8 предложений: `offer_id`, отель, курорт, звёзды, питание, дата, ночи, цена в USD и KGS, наличие; признак `partial` |""",
     """| `search_tours` | запрос в общей модели | до 8 предложений: `offer_id`, отель, курорт, звёзды, номер и размещение, питание, дата, ночи, цена в USD и KGS, наличие — без ссылок; признак `partial`; `customer_gets_list` — список этих вариантов код отправляет клиенту отдельным сообщением сразу после ответа модели: даты, откуда и куда, что входит (авиаперелёт с авиакомпанией из `tour` SAMO, групповой трансфер, медицинская страховка, питание), дни и ночи, состав, «цены актуальны на момент просчёта», затем «№1 Отель 4* (курорт)», питание, номер и размещение словами поставщика, цена, одна короткая ссылка на отель (Booking.com, иначе страница Kompas); номера — места текущей подборки (этап 6, часть 5g) |""", 1),
    ("""составом пакета `includes`, перелётом и особенностями отеля; без условий отмены, примечаний и кодов поставщика) и описание отеля""",
     """составом пакета `includes`, перелётом и особенностями отеля; без условий отмены, примечаний и кодов поставщика; одна ссылка — на отель, `hotel_link`; ссылки на тур нет — этап 6, часть 5g) и описание отеля""", 1),
    ("""новой подборкой `№1`, `№2`, … (до 12; хранятся поиском диалога, повтор в окне кеша без запроса); `nothing_found`; `supplier_failed` (этап 6, часть 5e) |""",
     """новой подборкой `№1`, `№2`, … (до 12; хранятся поиском диалога, повтор в окне кеша без запроса); список вариантов клиенту пишет код, как у `search_tours`: отель и его ссылка один раз, у варианта — питание, номер, размещение, цена (часть 5g); `nothing_found`; `supplier_failed` (этап 6, часть 5e) |""", 1),
    ("""- Формулировка цены: «актуальна на момент подбора, менеджер подтвердит при бронировании» — один раз за диалог, при первой подборке (этап 6, часть 5d).
""",
     """- Строка «💰 цены актуальны на момент просчёта» — в каждом списке вариантов, его пишет код; модель эту оговорку не повторяет (этап 6, часть 5g; до неё — один раз за диалог, часть 5d).
- Тип номера, размещение и питание модель называет словами поставщика, как в списке клиента (капс поставщика — в обычном регистре; этап 6, часть 5g). Ссылку клиенту модель даёт одну — на отель (`hotel_link`), в ответе с подборкой ссылок не пишет; ссылка на тур клиенту не даётся.
""", 1),
    ("""- Один ход — одно сообщение клиенту, без серии коротких реплик.
""",
     """- Один ход — одно сообщение клиенту, без серии коротких реплик; список вариантов и фото отеля код отправляет после него отдельными сообщениями (этап 6, части 5c и 5g).
""", 1),
])

edit(MAP, [
    ("""- Часть 5f: §4 «Каталог» — строка `hotel_matches` (копия отеля Kompas — строка того же поставщика под представителем); §10 — строка `hotel.sync` (копии, слова-места, области).
""",
     """- Часть 5f: §4 «Каталог» — строка `hotel_matches` (копия отеля Kompas — строка того же поставщика под представителем); §10 — строка `hotel.sync` (копии, слова-места, области).
- Часть 5g: §6 п. 8 — список клиенту пишет код, `search.offersForAi` = 5; §7 «Инструменты» — `search_tours` (`customer_gets_list`, формат списка), `get_offer_details` (одна ссылка на отель), `get_hotel_variants` (список вариантов); §7 «Правила» — строка 💰 вместо оговорки «один раз», слова поставщика, одна ссылка на отель, список и фото — отдельными сообщениями.
""", 1),
    ("""
| 6 | Подключение рабочего номера и первая неделя |""",
     """
| 5g | «Формат подборки» (план `05g-list-format.md`; замечания владельца 2026-10-28 по настоящим ответам AI: две ссылки — на отель и длинная на тур; номера №1, №3, №4, №7, №8; формат списка турфирмы) | Список вариантов пишет код (`ai/offer-list.ts`) из текущей подборки диалога (`ConversationOffers.current`) и отправляет клиенту отдельным сообщением сразу после ответа модели, до фото (`ReplyList` → `AiTurnReply.list` → `OutgoingMessages.#queueList`): даты, «Хайнань из Алматы», «В стоимость входит:» (✈️ авиакомпания из `raw.tour` и класс `freights.econom.class`, 🚗 групповой трансфер, ➕ страховка, 🍽️ питание), 📆 дни / ночи, 👫 состав, 💰 строка о ценах; «№1 Отель 4* (курорт)», питание, номер и размещение словами поставщика (`supplierCase`), цена, одна короткая ссылка на отель; различия дат и питания — в строках отелей; модель получает `offers` без ссылок и `customer_gets_list`, пишет вступление и совет; `tour_link` убран из `get_offer_details`; правило «тип номера по-русски» и оговорка «один раз» сняты; тестовый чат — ответ и список; `ai-eval` — `list_missing`, `list_numbers`, `list_links`, `link_in_reply`, диалог `ru-26-hotel-link`. **Порядок работы — короткая схема** (план и применение — opus: fable упёрся в предел, решение владельца 2026-10-28) | 5f | Тесты: чистые (формат списка, `supplierCase`, инструменты, проверки `ai-eval`), интеграционные (подборка `current`, инструменты, очередь — текст → список → фото, задача `ai.reply`, тестовый чат). После выкладки (координатор): тестовый чат по двум случаям владельца — номера подряд, одна ссылка на отель, ни одной на тур, формат; `ai-eval` без нарушений | нет | M, 2 задачи кода + документы |
| 6 | Подключение рабочего номера и первая неделя |""", 1),
    ("""Порядок: **1 → 2 → 3 → 4 → 5 → 5b → 5c → 5d → 5e → 5f → 6.**""",
     """Порядок: **1 → 2 → 3 → 4 → 5 → 5b → 5c → 5d → 5e → 5f → 5g → 6.**""", 1),
    ("""; все пять — по короткой схеме (план fable, выполнение opus, без циклов проверки).""",
     """; все пять — по короткой схеме (план fable, выполнение opus, без циклов проверки); часть 5g («Формат подборки», замечания владельца 2026-10-28) — после 5f, без миграции, по короткой схеме с планом и применением opus (fable упёрся в предел; решение владельца 2026-10-28).""", 1),
    ("""- **Расхождение на звезду без «+»** (Hermes 3/4, Champton 4/5, Cam Ranh Mystery 5/4) намеренно не сопоставляется; если владелец захочет — допустить его только при строгом ключе с −0,1 (`scoreTwin`).

## 6. Учесть из этапов 1–5
""",
     """- **Расхождение на звезду без «+»** (Hermes 3/4, Champton 4/5, Cam Ranh Mystery 5/4) намеренно не сопоставляется; если владелец захочет — допустить его только при строгом ключе с −0,1 (`scoreTwin`).

#### Из части 5g (план `05g-list-format.md`)

- **Состав пакета из API не читается**: метода SAMO для «Состава пакета» сайта в справке нет; строки 🚗 и ➕ — постоянные (`PACKAGE_LINES`, владелец подтвердил одинаковый состав у обоих поставщиков в 5d). Верхнеуровневое `extendedInfo` ответа `SearchTour_PRICES_COMPACT` не изучено — проба позже (только имена ключей), если состав начнёт различаться (индивидуальный трансфер, без страховки).
- **Авиакомпания** читается только из скобок с меткой (`(BLOCK: Air Astana)`, `(GDS: Flydubai)`) поля `tour`; у Crystal Bay вид поля не проверен — без метки строка пишет просто «авиаперелёт». Разные авиакомпании в одной подборке — тоже без названия (строка шапки одна).
- **Класс перелёта** (`freights.econom.class`) в живых ответах Kompas пустой — «эконом» в строке ✈️ появится, только когда поставщик начнёт его отдавать.
- **Список — по-русски** и кыргызскому клиенту (шаблон владельца; ответ модели — на языке клиента). Кыргызский шаблон — если владелец попросит.
- **Склонение города вылета** («из Бишкека», «из Алматы», «из Астаны») — простым правилом окончаний (`fromCity`); необычное название может склониться неверно — тогда добавить исключение.
- **Тестовый чат** хранит ответ и список одной строкой (`ai_test_turns.reply`, пустая строка между ними) и отдаёт её же в историю следующего хода — до 4 000 знаков сообщения панели (список из 8 отелей ≈ 1 600).

## 6. Учесть из этапов 1–5
""", 1),
    ("""

## 8. Скорость, стоимость, масштаб
""",
     """
30. **Формат подборки** (часть 5g, ваши ответы 2026-10-28). *Принято:* список пишет код по вашему образцу (номер перед отелем, слова поставщика без капса, одна ссылка на отель, 5 отелей — «Настройки → Поиск → Вариантов для AI» = 5 ставит администратор); ссылка на тур клиенту не даётся, менеджер видит её в карточке тура. Открыто: нужен ли кыргызский шаблон списка; как часто показывать сом (сейчас в списке только цена поставщика, сом модель назовёт по вопросу).

## 8. Скорость, стоимость, масштаб
""", 1),
    ("""

## 10. Итоги частей
""",
     """
- **Список пишет код, а модель — вступление** (часть 5g). Если модель всё же перечислит варианты в своём ответе, клиент получит их дважды; меры — `LIST_SENT` в ответе инструмента, описания инструментов, `AI_RULES`, новые пункты промпта «Продажи» (раздел «Тексты промптов» плана), проверка `link_in_reply` в `ai-eval`; координатор смотрит ответы тестового чата после выкладки.

## 10. Итоги частей
""", 1),
])

p = Path(MAP)
p.write_text(p.read_text().rstrip('\n') + """
- **Часть 5g** — план `05g-list-format.md` (2 задачи кода, задача документов и шаги координатора после выкладки; короткая схема — план и применение opus, fable упёрся в предел, решение владельца 2026-10-28; замечания владельца 2026-10-28 — две ссылки, номера с пропусками, формат турфирмы): `ai/offer-list.ts` (`offerList`, `offerListText`, `customerLink`, `airlineOf`, `flightClassWords`, `mealWords`, `partyWords`, `nightsWords`, `fromCity`, `PRICE_LINE`, `PACKAGE_LINES`), `conversations/reply-list.ts` (`ReplyList`); `ai-format.ts` — `supplierCase`, `placementForAi`, `offerView` без `link` и с `placement`, `offerLine` с размещением; `ai-tools.ts` — `ToolOutcome.list`, `shownView`, `LIST_SENT`, `search_tours`/`get_hotel_variants` из `ConversationOffers.current`, `get_offer_details` без `tour_link`; `ai-context.ts` — `AI_RULES` (список системы, слова поставщика, одна ссылка на отель, без оговорки «один раз»); `ai-turn.ts`/`ai-replies.ts`/`outgoing-messages.ts` — список после ответа, до фото, с `typingSince` хода; `samo-prices.ts` — `flightClassOf`; `hotel-variants.ts` — `departure`; тестовый чат — ответ и список; `ai-eval` — четыре проверки, выдуманные ссылки, диалог `ru-26-hotel-link`. Основа — `main` c28be01. Тесты: _вписать (до / после, отступления)_.
  - После выкладки (координатор): _заполняется после выкладки — задача 4 плана: шаг 1 (выкладка, миграций 42), шаг 2 (настройка и промпты владельца), шаг 3 (тестовый чат — два случая владельца), шаг 4 (`ai-eval`)._
""")
PY
grep -c "5g" docs/superpowers/plans/2026-10-16-stage-6/README.md
```

Expected: без ошибок; `grep -c "5g"` — 7 строк (3г, строка таблицы, порядок, переносы, вопрос 30, риск, итоги; несколько упоминаний в одной строке считаются раз).

**Применение:** скрипт — без ошибок с первого раза (все якоря по одному месту); `grep -c "5g"` — `7`.

- [ ] **Step 2: Вписать числа в план и в карту, закоммитить**

В этом плане — «до части», «после задачи 1», «после задачи 2», «применение» — настоящие `Tests` / `Test Files` из `pnpm check`; в карте этапа («Итоги», часть 5g) — то же вместо «_вписать_»; «После выкладки» остаётся заполнителем до задачи 4.

```bash
git add docs/superpowers/specs/2026-10-05-travel-platform-design.md docs/superpowers/plans/2026-10-16-stage-6/README.md docs/superpowers/plans/2026-10-16-stage-6/05g-list-format.md
git commit -m "docs(stage-6): part 5g — the format of a list: the spec (§6 item 8, §7 the tools and the rules), the map (3г, row 5g, order, carry-overs, question 30, a risk, results), the numbers of the plan

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

**Применение:** числа вписаны в план и карту; документы тестов не меняют (384 / 3572); после правки документов — `prettier --check README.md docs` чисто, полный `pnpm check` после задачи 2 (код без изменений) и `pnpm build` — 0.

Затем слияние (`git merge --no-ff stage-6-list-format` в `main`), push, наблюдение за CI и выкладкой — координатор.

---
### Task 4: После выкладки — координатор (на сервере: числа, коды и тексты ответов тестового чата)

Выполняет координатор после слияния и выкладки. Тексты ответов тестового чата печатать можно (синтетические диалоги, слово владельца); ни текстов настоящих диалогов, ни имён, ни номеров. Команды — от пользователя `deploy` в `/opt/amin`.

- [ ] **Step 1: Выкладка**

Run:

```bash
cd /opt/amin
tail -n 3 deploy.log
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select count(*) from drizzle.__drizzle_migrations"
sudo -u deploy docker compose ps --format '{{.Name}} {{.Status}}' | grep -c healthy
```

Expected: `deploy: done: … <коммит> serves`; миграций `42` (без изменений); `healthy` — 4.

- [ ] **Step 2: Настройка и промпт администратора**

Владелец (или координатор по его слову) в админке: «Настройки → Поиск → Вариантов для AI» = **5**; «AI → Промпты» → «Продажи» — пункты 4, 5, 7 из раздела «Тексты промптов» этого плана. Проверка:

```bash
cd /opt/amin
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select value from settings where key = 'search.offersForAi'"
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select version||'|'||(content like '%отправляет система отдельным сообщением%')||'|'||(content like '%на тур%') from prompts where key = 'system.sales' and active"
```

Expected: `5`; `<версия +1>|t|f` (новый текст, без «ссылки на тур»). Если промпт не заменён — шаги 3–4 всё равно идут (правила кода сильнее), отметить в «Итогах».

- [ ] **Step 3: Тестовый чат — два случая владельца**

Run (временный администратор, как в задаче 2 плана `05e-rooms.md`; `say` печатает статус, инструменты, **ответ целиком** и проверки списка: номера подряд, ссылок на отель, ссылок на тур, ссылок с `?`):

```bash
cd /opt/amin
EMAIL="coordinator-5g-$(date +%s)@example.com"
ISSUED=$(sudo -u deploy docker compose exec -T web node dist/create-admin.js --email "$EMAIL" --name "Coordinator check" 2>&1 | sed -n 's/^Password (shown once, must be changed at first login): //p')
NEW="chk-$(openssl rand -hex 12)A1"
BASE="https://$(grep -o '^DOMAIN=.*' .env | cut -d= -f2)"
JAR=$(mktemp); HIST=$(mktemp); SHOWN='[]'
curl -s -c "$JAR" -b "$JAR" -H 'content-type: application/json' -H "origin: $BASE" -o /dev/null -w 'login: %{http_code}\n' -d "{\"email\":\"$EMAIL\",\"password\":\"$ISSUED\"}" "$BASE/api/auth/login"
curl -s -c "$JAR" -b "$JAR" -H 'content-type: application/json' -H "origin: $BASE" -o /dev/null -w 'password changed: %{http_code}\n' -d "{\"currentPassword\":\"$ISSUED\",\"newPassword\":\"$NEW\"}" "$BASE/api/auth/password"
printf '[]' > "$HIST"
say() { # $1 — сообщение клиента: ход, печать итога и ответа, ответ — в историю
  BODY=$(node -e 'const [h,s,t]=process.argv.slice(1);const m=JSON.parse(require("fs").readFileSync(h,"utf8"));m.push({author:"customer",text:t});process.stdout.write(JSON.stringify({messages:m,shown:JSON.parse(s)}))' "$HIST" "$SHOWN" "$1")
  TURN=$(curl -s -c "$JAR" -b "$JAR" -H 'content-type: application/json' -H "origin: $BASE" -d "$BODY" "$BASE/api/test-chat/turns")
  ID=$(printf '%s' "$TURN" | sed -n 's/.*"id":"\([^"]*\)".*/\1/p')
  for _ in $(seq 1 90); do sleep 2; OUT=$(curl -s -b "$JAR" "$BASE/api/test-chat/turns/$ID"); case "$OUT" in *'"status":"done"'*|*'"status":"failed"'*) break;; esac; done
  SHOWN=$(printf '%s' "$OUT" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const t=JSON.parse(s);const r=t.report||{};const reply=t.reply||"";const [said,...rest]=reply.split("\n\n");const list=rest.join("\n\n");const nums=[...list.matchAll(/^№(\d+)/gm)].map(m=>+m[1]);const links=list.match(/https?:\/\/\S+/g)||[];console.error(JSON.stringify({status:t.status,error:t.error,tools:(r.tools||[]).map(x=>x.name+":"+x.status+":"+JSON.stringify(x.summary)),numbers:nums,consecutive:nums.every((n,i)=>n===i+1),links:links.length,tourLinks:links.filter(l=>l.includes("/tours/")).length,queryLinks:links.filter(l=>/[?#]/.test(l)).length,linkInReply:/https?:\/\//.test(said),length:reply.length}));console.error("---\n"+reply+"\n---");process.stdout.write(JSON.stringify(t.shown||[]))})')
  node -e 'const [h,o,c]=process.argv.slice(1);const fs=require("fs");const m=JSON.parse(fs.readFileSync(h,"utf8"));const t=JSON.parse(o);m.push({author:"customer",text:c});m.push({author:"ai",text:(t.reply||"").slice(0,4000)});fs.writeFileSync(h,JSON.stringify(m))' "$HIST" "$OUT" "$1"
}
say 'Здравствуйте! Хотим на Хайнань из Алматы с 28 декабря на 8 ночей, двое взрослых и ребёнок 7 лет, завтраки.'
say 'Расскажите подробнее про №2 и пришлите ссылку.'
```

Expected (ход 1): `status:"done"`, `search_tours:ok:{…"offers":["№1",…,"№5"]}` (5 после настройки шага 2); `numbers` `[1,2,3,4,5]`, `consecutive: true`; `links` ≤ 5, `tourLinks 0`, `queryLinks 0`, `linkInReply false`; ответ — короткое вступление и совет (без перечня вариантов и цен), затем список: даты «28.12.2026-05.01.2027» (или окно «Вылет с … по …»), «Хайнань из Алматы» (или «Китай из Алматы» — как модель назвала страну/курорт), «В стоимость входит:», ✈️ (с авиакомпанией, если у всех одна), 🚗, ➕, 🍽️ «питание на базе завтрака», 📆, 👫 «2 взрослых, 1 ребёнок (7 лет)», 💰, отели «№n Название N* (район)», строка «BB    <номер> / <размещение>», цена, ссылка. Если поиск ничего не нашёл (Хайнань из Алматы нет у Kompas на эти даты) — повторить шаг для Вьетнама из Бишкека (случай 5e) и записать.
(ход 2): `get_offer_details:ok:{"offer":"№2",…}`, в ответе ровно одна ссылка — на отель (`booking.com/hotel/…` или `kompastour.com/kg/rus/country/…`), без `/tours/` и `tour_id`; `numbers []` (списка нет).

```bash
say 'А есть в этом отеле номер с видом на море или с доп. кроватью? Сколько стоит?'
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "delete from managers where email = '$EMAIL'"
rm -f "$JAR" "$HIST"
sudo -u deploy docker compose logs --since 30m web worker | grep -c '"level":[5-6][0-9]'
```

Expected (ход 3): `get_hotel_variants:ok:{…"status":"found"…}`; список вариантов — вторая строка «Название N* (район), вылет из Алматы», одна ссылка под ней (`links` ≤ 1), «№1 BB    <номер> / <размещение>» и цены, `consecutive: true`; ошибок уровня 50+ — 0. Тексты ответов и числа — в «Итоги» карты (часть 5g, «После выкладки»).

- [ ] **Step 4: `ai-eval`**

```bash
cd /opt/amin
sudo -u deploy docker compose exec -T worker node dist/ai-eval.js --budget 2 > /tmp/ai-eval-5g.json; echo "exit: $?"
node -e 'const r=JSON.parse(require("fs").readFileSync("/tmp/ai-eval-5g.json","utf8"));console.log(JSON.stringify(r.totals));console.log(r.scenarios.filter(s=>s.violations.length||s.failure).map(s=>s.id+":"+s.violations.join(",")+":"+s.failure).join("\n"))'
rm -f /tmp/ai-eval-5g.json
```

Expected: `exit: 0` или `1`; `totals` — `scenarios: 30`, ни одного `list_missing`, `list_numbers`, `list_links` (их гарантирует код — появление значит ошибку кода); `link_in_reply` и нарушения `ru-26-hotel-link` — поведение модели: записать, при повторе — поправка текста `LIST_SENT`/`AI_RULES` отдельным релизом.

---
## Сводка задач

| № | Задача | Файлы (новые / изменённые) | Тесты (ожидаемо) |
| --- | --- | --- | --- |
| 1 | Список кодом: формат, регистр поставщика, инструменты из текущей подборки, без ссылки на тур, очередь (текст → список → фото), класс перелёта, `departure` вариантов, миры, тестовый чат | новые: `ai/offer-list.ts`, `ai/offer-list.spec.ts`, `conversations/reply-list.ts`; целиком: `ai/ai-format.ts`; скриптом: `ai-tools.ts`, `conversation-offers.ts`, `ai-context.ts`, `ai-turn.ts`, `ai-replies.ts`, `outgoing-messages.ts`, `samo-prices.ts`, `offer-details.ts`, `hotel-variants.ts`, `test-chat-world.ts`, `test-chat-runner.ts`, `eval-world.ts`; тесты скриптом — 14 файлов | +13 (+1 файл) |
| 2 | `ai-eval`: список в истории, четыре проверки, выдуманные ссылки, `ru-26-hotel-link` | скриптом: `eval-checks.ts`, `ai-eval.ts`, `eval-world.ts`, `eval-scenarios.ts`; тесты скриптом — 3 файла | +2 |
| 3 | Документы: спецификация §6/§7, карта (3г, строка 5g, порядок, переносы, вопрос 30, риск, «Итоги»), план | спецификация, карта, `05g-list-format.md` | — |
| 4 | После выкладки — настройка и промпт администратора, координатор | — | — |

Итого ожидаемо: `Tests` +15, `Test Files` +1.

## Риски и что принято по умолчанию

- **Модель всё же перечислит варианты** в своём ответе — клиент прочтёт их дважды. Меры: `LIST_SENT` в ответе инструмента, описания инструментов, `AI_RULES`, пункты 4–5 «Продаж»; `ai-eval` ловит ссылку в ответе (`link_in_reply`), тестовый чат показывает оба сообщения. Поправка — текст, без кода.
- **Список длинный для WhatsApp** при 8 отелях (≈ 1 600 знаков) — поэтому владелец ставит 5 (≈ 1 100); при любом значении сообщение одно.
- **Авиакомпания и класс** — только когда они надёжно читаются и одинаковы у всех; иначе «авиаперелёт» без названия (ложное название хуже пропуска). Вид поля `tour` у Crystal Bay не проверен.
- **Склонение города** — правило окончаний; необычное название склонится неверно (перенос).
- **Порядок «текст → список»** выбран кодом; если владелец захочет вопрос после списка — модель не сможет дописать текст после него, понадобится третье сообщение (вопрос владельцу, ниже).
- **Регистр**: смешанный регистр поставщика не трогается — «DELUXE room» остаётся как есть (в тексте есть строчные).

## Вопросы владельцу (ответы по умолчанию действуют)

1. **Порядок сообщений** — сначала короткий ответ AI, потом список (по умолчанию), или список первым, а совет и вопрос — после? *По умолчанию:* ответ, затем список.
2. **Сом в списке** — писать ли «≈ 368 000 сом» под ценой в долларах? *По умолчанию:* нет (список короче; модель называет сом по вопросу).
3. **Кыргызский шаблон списка** — нужен ли кыргызскому клиенту? *По умолчанию:* русский список (как у турфирмы).
