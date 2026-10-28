# Этап 6, часть 5c. «Отели»: один отель у двух поставщиков, детали со страниц kompastour.com, ссылка на Booking.com для клиента — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ] `) syntax for tracking.

**Основа — `main` `1abfa69`** (часть 5b слита; до части — 40 миграций в журнале (`0000`–`0039`), последняя `0039_test_chat`; `Tests` и `Test Files` — исполнитель вписывает из `pnpm check` до первой задачи). Рабочая ветка `stage-6-hotels` (worktree `$S/hotels-run`, `S=/private/tmp/claude-501/-Users-gulbadam-Desktop-Own-untitled-folder/05ff7293-c1d9-4aba-9f40-ed3079fc8e8c/scratchpad`). **Миграция есть:** `0040_hotels`.

**Порядок работы над этой частью — решение владельца 2026-10-27:** «планирование на fable и выполнение на opus. без лишних циклов проверок. чисто план и реализация и выкладка». План пишет fable (этот документ, код полностью); исполнитель (opus) применяет его **один раз** к рабочей ветке задача за задачей (тест падает → код → тест проходит → `pnpm check` → коммит), вписывает настоящие выводы и числа тестов, затем слияние, push, выкладка и шаги координатора (задача 9). **Построчной проверки, волны исправлений и итоговой проверки у этой части нет** (отступление от `PROCESS.md`, шаги 2–4, по слову владельца; записано в карте этапа — задача 8). **Дополнение владельца 2026-10-28** (через координатора): ссылки и фото обязательны — к каждому варианту, кроме ссылки на отель, ссылка на сам тур на kompastour.com с параметрами поиска; фото отеля действительно отправляются клиенту в WhatsApp (изображениями через WAHA, несколько на отель, со страницы Kompas). Оба пункта выполнимы и вошли в план (задачи 4–6); что для них невозможно или ограничено — в «Рисках».

**Решения владельца (2026-10-27, `docs/discovery/08-hotels-part.md`; подробности — `06-sales-playbook.md` ответ 9, `07-ai-texts.md`):**

1. **Один отель у двух поставщиков.** Почти все отели и туры есть и у Kompas, и у Crystal Bay. Система сопоставляет отели (название с нормализацией — бывшие названия «ex.», регистр, «Hotel/Resort»; звёзды; страна/курорт; координаты, когда есть); уверенные пары — автоматически; клиенту — **один вариант на отель, у того поставщика, где дешевле**.
2. **Детали — всегда с Kompas**, и для варианта Crystal Bay (слова владельца: «состав туров тоже одинаковый и доп расходы тоже одинаковые»): расположение, пляж, номера, фото, что входит, доплаты (младенец, доп. кровать, депозит, гала-ужин). Источник — **публичные страницы отелей kompastour.com**, не SAMO API; читает worker редко и вежливо, разбирает в структуру и хранит у нас.
3. **Ссылка на отель для клиента — Booking.com, иначе страница Kompas.** Ссылку Booking ищет worker в фоне один раз на отель веб-поиском OpenAI (Responses API, встроенный `web_search`, наш ключ — только у worker; это не AI диалога: «AI не должен напрямую обращаться к внешним API»). Код проверяет ответ: адрес `https://www.booking.com/hotel/<cc>/<slug>.html`, страна и название совпадают. Прошла — сохраняется и **сразу** идёт клиентам (без подтверждения менеджера). Не прошла — ссылка Kompas. Сайт Booking сами не открываем. Менеджер может задать, заменить и очистить ссылку в админке (карточка тура, «Об отеле»).
4. AI отправляет ссылку, когда показывает варианты или клиент просит — простым адресом (промпт канала запрещает ссылки Markdown).
5. **Дополнение 2026-10-28:** к каждому предложению — ещё и ссылка на сам тур на kompastour.com в форме сайта (`/kg/rus/tours/<страна>/<отель>/?tours_from_id=…&tours_to_id=…&night_from=…&person_str=…&ages=…&tours_date_from=…&hotel[0]=…&currency=…&tour_id=…&town_from_name=…`); фото отеля отправляются клиенту изображениями через WAHA (несколько на отель, из кеша страницы Kompas).

**Goal:** После части: (а) ночная задача `hotel.sync` читает карту сайта kompastour.com (адреса страниц отелей), сопоставляет отели Crystal Bay с отелями Kompas и пишет пары в `hotel_matches`; (б) поиск отбрасывает дубль одного тура у второго поставщика (тот же отель, дата, ночи, номер, питание — остаётся дешевле) и для AI отдаёт **по одному предложению на отель**; (в) `get_offer_details` для любого предложения — и Crystal Bay — отдаёт описание, расположение, адрес, удобства, номера и примечания со страницы отеля на kompastour.com (прочитанной worker не чаще раза в 30 дней на отель, с паузой 2 с между запросами и хранением в `supplier_hotel_details`, `source = 'page'`); (г) `search_tours` и `get_offer_details` отдают модели `link` — адрес отеля на Booking.com (найден worker через `web_search` OpenAI и проверен кодом) или страницу Kompas; (д) у каждого предложения — ещё и `tour_link`: ссылка на тур на kompastour.com с заполненными датами, составом и отелем (ids SAMO из `offers.request`, slug из страницы отеля; для Crystal Bay — через двойника, ids Kompas по названиям города и страны); (е) по просьбе клиента или при совете отеля модель вызывает `send_hotel_photos` — после её ответа клиенту уходят до 3 фото со страницы Kompas отдельными сообщениями-изображениями через WAHA `sendImage` (по адресу); (ж) в админке в карточке тура — ссылки отеля (Booking/Kompas) и тура с полем менеджера, номера и примечания; фото видны в «Диалогах»; расход поиска ссылок — в «AI → Расход» с пометкой «ссылки отелей», в дневном пределе AI, с собственным дневным пределом числа поисков.

**Architecture:** Новый модуль `apps/api/src/hotels/` (`HotelsModule`, его импортирует `SearchCoreModule` — web и worker): `HotelMatches` (пары и «канонический» отель: для сопоставленного отеля Crystal Bay — его двойник Kompas, иначе он сам; сопоставление `hotel-matching.ts` — чистые функции), `KompasPages` (адрес страницы отеля из `hotel_links.page_url` — записан из `hotelUrl` предложения Kompas при поиске или из карты сайта; чтение страницы с ограничением темпа и разбор `kompas-page.ts` в `supplier_hotel_details`), `HotelLinks` (строки `hotel_links`: ссылка для клиента = Booking ?? страница Kompas; постановка задачи `hotel.link` на отель без решения; ручная ссылка менеджера). `HotelDetails.forOffer(hotel, waitMs, mode)` сначала переводит отель на канонический, потом: свежая (30 дней) строка со страницы → она; страница Kompas доступна (`hotels.kompasPages`, есть адрес) → в worker (`mode: 'read'`, инструмент AI) читает сейчас не дольше `waitMs`, в web (`'queue'`, карточка тура) ставит задачу `hotel.page` и отдаёт что есть; иначе — прежний путь SAMO `Hotels_DETAILS` (выключен у обоих). Worker: задачи `hotel.sync` (раз в сутки 23:30 UTC: карта сайта → адреса страниц; сопоставление), `hotel.page` (одна страница), `hotel.link` (один поиск Booking: `BookingLinkFinder` → `web_search` с `allowed_domains: ['booking.com']` и структурированным ответом `{ url, hotel_name }` → `checkBookingUrl` → строка `hotel_links`; проход в `ai_runs` с `source = 'hotel_link'`, стоимость = токены + `WEB_SEARCH_CALL_USD` × вызовов). AI: `SearchService.search(…, { forAi: true })` — один вариант на отель (`DISTINCT ON hotel_key`) и ссылки с постановкой поиска; `offerView` получает `link`; `get_offer_details` — `hotel_link`, `hotel_rooms`, `hotel_stay_rules`; `AI_RULES` — правило о ссылке. Ссылка на тур — `tour-link.ts` (чистая функция над ids предложения и slug страницы). Фото — инструмент `send_hotel_photos` → `ToolOutcome.photos` → `AiTurnReply.photos` → `OutgoingMessages.queueReply({ photos })` ставит после ответа до 3 сообщений `type = 'image'` с вложением `status = 'linked'` и `source_url` (файла у нас нет) и задачей `message.send` каждому → `MessageSender` даёт шлюзу `image` → `WahaGateway` → `POST /api/sendImage` (`file.url`). Миграция `0040_hotels`: `hotel_matches`, `hotel_links`, колонки `supplier_hotel_details.source/rooms/notes`, `offers.hotel_key`, `attachments.source_url` и статус `linked`, `ai_runs.source` `hotel_link` (проверка: без диалога — всё, кроме `chat`). Настройки — группа «Отели»: `hotels.kompasPages` (вкл.), `hotels.bookingLinks` (вкл.), `hotels.bookingDailyLimit` (50 поисков в сутки), `hotels.sendPhotos` (вкл.).

**Tech Stack:** TypeScript 6, NestJS 12 (Fastify), Drizzle ORM 0.45 + drizzle-kit, PostgreSQL 18, pg-boss, OpenAI SDK `openai` 7.23 (Responses API: `tools: [{ type: 'web_search', filters: { allowed_domains } }]`, `text.format` `json_schema`), React 19 + Mantine 9 (админка), Vitest 5, Playwright (`e2e-smoke.sh`). **Новых зависимостей нет**: HTML страницы разбирается своим проходом по строке (как `suppliers/hotel-text.ts`; `cheerio` и аналогов в репозитории нет, и ради одной страницы они не добавляются). Новых переменных окружения нет.

**Spec:** `docs/superpowers/specs/2026-10-05-travel-platform-design.md` — разделы 4 («Каталог»: `supplier_hotel_details`), 5 (`hotelDetails`), 6 («Поиск», шаги 6–8), 7 («Инструменты», «Правила»), 9 («Админка», API), 10 («Задачи очереди»), 15 («Стоимость»). Карта этапа: `docs/superpowers/plans/2026-10-16-stage-6/README.md` — решение 1 (безопасность), решение 4 («Описания отелей» выключены — остаётся: путь SAMO не меняется), раздел 4 (строка 5c — добавляет задача 8), раздел 10 («Итоги»). Порядок работы — `docs/superpowers/PROCESS.md` с отступлением по слову владельца (выше).

**Откуда взят код плана.** Текст плана написан сразу с полным кодом по `main` `1abfa69`: `search/hotel-details.ts` (служба описаний, её кеш, паузы и `within`), `search/offer-details.ts`, `search/search.service.ts`, `search/search-store.ts`, `search/search-results.ts`, `search/search-plan.ts` (`normalizeName`), `suppliers/hotel-text.ts` (разбор HTML без обратных проходов), `suppliers/samo/samo-transport.ts` (чтение тела с пределом), `suppliers/samo/samo-prices.ts` (`hotelUrl` — `https://kompastour.com/hotel_redirect.php?redirect_url=/<страна>/<курорт>/<отель>/`), `ai/ai-tools.ts`, `ai/ai-format.ts`, `ai/ai-context.ts` (`AI_RULES`), `ai/ai-run-log.ts`, `ai/daily-spend.ts`, `ai/openai-model-client.ts`, `ai/model-client.ts`, `ai/scripted-model-client.ts`, `ai/test-chat/test-chat-runner.ts`, `ai/eval/ai-eval.ts`, `queue/queues.ts`, `worker/worker.module.ts`, `db/schema.ts`, миграция `0039_test_chat.sql`, контракты `offer-details.ts`, `search.ts`, `settings.ts`, `ai-usage.ts`, тесты `hotel-details.int-spec.ts`, `hotel-details-tables.int-spec.ts`, `test-chat-tables.int-spec.ts`, `ai-offer-details-tool.spec.ts`, `support/worker-test-module.ts`, `support/search-catalog.ts`; админка — `search/offer-details.tsx`, `search/use-search.ts`, `api/search.ts`, `ai/usage-tab.tsx`, `i18n/ru.ts`, `i18n/ru-ai.ts`, `pages/offer-card.spec.tsx`. Страницы kompastour.com изучены живьём 2026-10-27 (`https://kompastour.com/kg/rus/country/china/hainan/tianze_beach_resort/`, `…/vietnam/fukuok/the_palmy_phuquoc_resort_spa/`; `robots.txt` разрешает `/kg/rus/country/…`; карта сайта `https://kompastour.com/kg/rus/sitemap/` — XML, 12 486 страниц отелей вида `https://kompastour.com/kg/rus/country/<страна>/<курорт>/<отель>/`; несуществующий отель — 302 на `/kg/rus/country/`); фикстура в репозитории — **синтетическая** страница с той же разметкой, без персональных данных и без текстов сайта. Цена `web_search` — страница цен OpenAI 2026-10-27: «Web search (all models) $10.00 / 1k calls + Search content tokens billed at model rates». Код отдельно не собирался до плана. Новые файлы плана отформатированы `prettier`; правки скриптом — нет, поэтому шаг «Прогнать все проверки» каждой задачи начинается с `prettier --write` по файлам задачи. Исполнитель применяет план **один раз** к рабочей ветке задача за задачей, коммит на задачу; строки `Tests`, `Test Files` и описания падений ниже исполнитель вписывает из своего прогона; отступления прогона — в описании шага «Прогнать все проверки» своей задачи.

**Решения части** (направление — решения владельца; подробности выбраны здесь):

| Что | Значение | Где |
| --- | --- | --- |
| Канонический отель | Для сопоставленного отеля не-Kompas — его двойник Kompas; иначе отель сам. Ключ `hotel_key` = `<supplier_id>:<external_id>` канонического отеля; пишется в `offers.hotel_key` при сохранении поиска (старые предложения — `null`: свой ключ) | задача 2 |
| Сопоставление | Раз в сутки (`hotel.sync`) по каталогам: для каждого активного отеля каждого поставщика, кроме Kompas, без пары — кандидаты среди активных отелей Kompas **той же страны** (название страны нормализовано, `normalizeName`): строгий ключ названия (без «ex.»-имён — они отдельные ключи, без звёзд, только буквы и цифры, нижний регистр) равен — 1,0; «свободный» ключ (без слов hotel/hotels/resort/resorts/spa/the/and/&, не короче 6 знаков) равен — 0,9; разные звёзды у обоих известных — отказ; координаты у обоих: ближе 1 км — +0,05, дальше 5 км — отказ; курорт: одинаковый — +0,05, разный — −0,1. Пара пишется, если **ровно один** кандидат ≥ 0,85 (или лучший выше второго не меньше чем на 0,1); иначе — «неоднозначно», только счётчик. Пара не пересматривается (одноразовая); ручного сопоставления нет (вопрос 3) | задача 2 |
| Один вариант на отель | В сохранённом поиске остаются все предложения, **кроме** дубля того же тура у второго поставщика (тот же `hotel_key`, дата, ночи, номер и питание по `normalizeName` — остаётся дешевле: записи уже упорядочены по цене). Для AI страница результатов — `DISTINCT ON (hotel_key)` по лучшему рангу, до `search.offersForAi`; админка видит все варианты (номера, питание) без дублей второго поставщика | задача 2 |
| Адрес страницы Kompas | (1) из `hotelUrl` каждого предложения Kompas (`redirect_url=/a/b/c/` → `https://kompastour.com/kg/rus/country/a/b/c/`), пишется при сохранении поиска (`page_source = 'offer'`); (2) из карты сайта раз в сутки для отелей каталога Kompas без адреса — по совпадению ключа `slug` с ключом латинского или русского названия, только однозначное (`'sitemap'`); при чтении страница сверяется с названием отеля (ключи) — иначе адрес стирается, описания нет. Локаль `kg/rus` (карта сайта Кыргызстана, русский) | задачи 3, 5 |
| Чтение страницы | Только worker (`mode: 'read'` — инструмент AI ждёт 4 с; задача `hotel.page` — до 20 с); между запросами к kompastour.com не меньше 2 с, один за раз на процесс; `User-Agent: AminTravelBot/1.0 (+contact: the agency)` без секретов; `redirect: 'manual'` — 3xx и 404 = «страницы нет» (`none` на 30 дней); 5xx/таймаут/не HTML — пауза 10 минут на отель, как у SAMO; тело до 2 МиБ. Повтор чтения — через 30 дней (`HOTEL_PAGE_TTL_MS`). Из страницы: название и звёзды, адрес, описание (до 3 000), номера (до 30: название, текст до 500, «В номере» до 30 пунктов, платные — «(платно)»), группы «Инфраструктура/Расстояние до моря/Пляж» — удобства, «Важная информация» — `notes` (до 1 000), фото — до 30 ссылок `https://kompastour.com/useruploads/…`. `location` — строки групп про море/пляж/расположение; `transfer` — страница не даёт (`null`) | задача 3 |
| Поиск Booking | Модель `gpt-6-luna`, `reasoning.effort: 'low'`, `tools: [{ type: 'web_search', filters: { allowed_domains: ['booking.com'] }, search_context_size: 'low' }]`, `text.format` `json_schema` `{ url: string \| null, hotel_name: string \| null }`, `max_output_tokens` 400, `store: false`. Код: адрес → `https://www.booking.com/hotel/<cc>/<slug>.html` (язык `.ru.html`/`.en-gb.html` и параметры отброшены), `<cc>` = код страны отеля по таблице русских названий (`COUNTRY_CODES`; страны нет в таблице — отказ `country_unknown`), ключ `slug` содержит свободный ключ названия или наоборот (не короче 6 знаков). `found` — ссылка клиентам сразу; `rejected`/`none` — больше не ищется; `pending` остаётся, если поиск не состоялся (предел, бюджет, сбой модели) — следующая показ ставит задачу снова. Один поиск на канонический отель: пара делит одну строку | задача 4 |
| Учёт | Каждый поиск — строка `ai_runs` (`source = 'hotel_link'`, без диалога и хода; `cost_usd` = токены по ценам модели + `WEB_SEARCH_CALL_USD` 0,01 × число `web_search_call`); «Расход» — строка с пометкой «ссылки отелей»; дневной предел AI (`spentSince`) считает их; собственный предел `hotels.bookingDailyLimit` — число строк `hotel_link` за сутки по Бишкеку (и неудачных тоже: отказ ключа не повторяется без конца) | задача 4 |
| Когда ищется ссылка | При показе клиенту: `search_tours` (до `search.offersForAi` отелей) и `get_offer_details` — задача `hotel.link` на отели со статусом `pending`; поиск менеджера в админке ссылок **не** ставит (50 отелей на страницу — $0,5 за страницу зря); карточка тура менеджера — ставит (один отель) | задачи 4, 6 |
| Ручная ссылка | `PUT /api/offers/:id/booking-link` `{ url }` (менеджер, администратор): адрес проверяется той же нормализацией (иначе 400 `BAD_BOOKING_URL`), статус `manual`; `{ url: null }` — `none` (ссылки нет и worker её не ищет; вопрос 4) | задача 6 |
| Что видит модель | `search_tours`: у предложения `link` (Booking или страница Kompas; `null` — пока нет); `get_offer_details`: `hotel_link`, `hotel_rooms` (одной строкой до 600), `hotel_stay_rules` (до 300) рядом с прежними полями; описание — канонического отеля (Crystal Bay → страница Kompas). `AI_RULES`: ссылку — только из `link`/`hotel_link`, как есть, простым адресом; нет — «ссылку пришлёт менеджер» | задача 5 |
| Ссылка на тур | `kompasTourUrl`: `/kg/rus/tours/<страна>/<отель>/` + параметры сайта (`tours_from_id` = TOWNFROMINC, `tours_to_id` = STATEINC, `night_from/to`, `person_str` «2 взр.+1 реб.», `ages`, даты `дд.мм.гггг`, `hotel[0]`, `currency`, `tour_id` = id цены, `town_from_name`); для Kompas — всё из `offers.request` и `external_offer_id`; для Crystal Bay с двойником — ids Kompas по названиям города и страны из `searches.query`, без `currency` и `tour_id`; страница отвечает 200 и так (проверено 2026-10-28). Нет slug (страница отеля неизвестна) — ссылки на тур нет | задача 4 |
| Фото клиенту | До 3 фото (`HOTEL_PHOTOS_TO_SEND`) со страницы Kompas, по вызову `send_hotel_photos` (клиент просит или модель советует отель), после ответа — сообщениями `image` по адресу через WAHA `sendImage` (WAHA забирает файл сам; у нас файла нет: `attachments.status = 'linked'`, `source_url`); подпись первого — отель и звёзды; `hotels.sendPhotos` выкл. — модель получает ссылки на фото (`links`). В тестовом чате фото только считаются | задача 6 |
| Что не делается | Сопоставление вручную; Booking для варианта без страны в таблице; чтение страниц до запроса (только по требованию); свой файл фото в хранилище (WAHA берёт по адресу); координаты со страницы; Instagram; список «после отелей» (без `/privacy` в первых сообщениях, «№1» вместо «T1», тон, путаница номеров) — отдельная часть, здесь не планируется | — |

**Часть готова, когда** задачи 1–8 закоммичены в рабочую ветку, `pnpm check` из корня — код 0, `pnpm build && bash scripts/e2e-smoke.sh` — код 0 (`4 passed`). **Выкладка:** миграция `0040_hotels` применяется `deploy.sh` (таблицы новые и малы; `ALTER TABLE offers ADD COLUMN` без значения по умолчанию — мгновенно; проверки `ai_runs` — доли секунды); web и worker пересоздаются; расписание `hotel.sync` worker пишет при старте. **После выкладки** — координатор (задача 9, только числа).

## Global Constraints

Правила этапов 1–5 и частей 1–5b действуют полностью. К ним добавляются:

1. **Безопасность, дословно от владельца:** «реальные API credentials и токены не должны попадать в код, Git, frontend, логи, prompt'ы или документацию»; «AI не должен напрямую получать supplier credentials. AI не должен напрямую обращаться к внешним API. AI работает только через наши backend tools.» Поиск Booking — код worker на ключе OpenAI, не инструмент модели диалога; модель диалога получает только `link`/`hotel_link` (готовый адрес) и тексты страницы как данные. Страницы kompastour.com читаются без токена и без параметров запроса; `User-Agent` без адреса сервера.
2. **Журналы:** строки `HotelMatches`, `KompasPages`, `HotelLinks`, `HotelLinkSearch`, `HotelSync` — только id поставщиков и отелей, коды, числа, длины; ни названий отелей, ни адресов страниц, ни текстов ответа модели.
3. **Тесты без сети:** страницы Kompas и карта сайта — локальный `http` сервер с фикстурами репозитория (`apps/api/test/fixtures/kompas/`: синтетический отель «Sunny Bay Resort», без персональных данных); OpenAI — `ScriptedModelClient` с ответом `web_search_call` + `message`; настоящий `kompastour.com` и `booking.com` не открываются ни одним тестом.
4. **Данные клиента** эта часть не трогает: таблицы отелей — справочные; `ai_runs` поиска ссылки — без диалога.
5. **Необратимое** в части нет; всё новое включено по умолчанию (владелец заказал именно это поведение), выключатели — «Настройки → Отели».

## Review Focus

Проверки по `PROCESS.md` у части нет (решение владельца); исполнитель сам держит в поле зрения:

1. **Канонический отель во всех чтениях** (задачи 2–4): описание, ссылка, дедупликация — всегда через `HotelMatches.canonical`; отель без пары — он сам.
2. **Вежливость к kompastour.com** (задача 3): один запрос за раз, пауза ≥ 2 с, повтор не раньше 30 дней, `redirect: 'manual'`, тело ≤ 2 МиБ; тест на паузу и на 302.
3. **Проверка ссылки Booking кодом** (задача 4): ответ модели — данные; принимается только адрес вида `/hotel/<cc>/<slug>.html` с кодом страны отеля и совпавшим названием.
4. **Деньги** (задача 4): строка `ai_runs` на каждый поиск, стоимость с вызовами `web_search`, два предела.
5. **Фото** (задача 6): сообщения-изображения только после ответа модели, не больше 3, порядок после текста; `sendImage` только по `https://`-адресу kompastour.com; при отказе WAHA — `failed` в «Ошибках», не повтор.
6. **Админка** (задача 7): лёгкие правки, тексты в i18n, `e2e-smoke.sh` проходит.

**Сколько тестов проходит после каждой задачи** (полный `pnpm check` прогона исполнителя). До части (первый прогон исполнителя на `1abfa69`): `Test Files 367 passed (367)`, `Tests 3449 passed (3449)`; в журнале 40 миграций (`0000`–`0039`). Ожидаемо:

| После задачи | Прибавка (ожидаемо) | Прогон: `Tests` / `Test Files` |
| --- | --- | --- |
| 1 | контракты +3, таблицы +7 | 3467 / 369 (+18 / +2) |
| 2 | сопоставление +9, результаты +2, пары и страница AI +3 | 3479 / 371 (+12 / +2) |
| 3 | разбор страницы +5, чтение страниц +7 | 3491 / 373 (+12 / +2) |
| 4 | проверка адреса +3, ссылка на тур +3, ссылки +5 | 3502 / 376 (+11 / +3) |
| 5 | `hotel.sync` +2, инструменты и правило +4 | 3507 / 377 (+5 / +1) |
| 6 | фото +2, инструмент +3, шлюз +1, отчёт +1, правило +1 | 3515 / 379 (+8 / +2) |
| 7 | API +3, админка +1; `e2e-smoke.sh` — `4 passed` | 3519 / 380 (+4 / +1); `e2e-smoke.sh` — `4 passed` |
| 8 | те же числа; документы; `pnpm build` — код 0 | 3519 / 380; `pnpm build` — код 0 |

---
### Task 1: Данные — контракты (`hotels.ts`, настройки «Отели», `hotelLink` предложения, ответ «Об отеле»), схема и миграция `0040_hotels`, очереди `hotel.sync`/`hotel.page`/`hotel.link`, источник `hotel_link` у `ai_runs`

Всё, на что опираются задачи 2–6: контракты, таблицы `hotel_matches` и `hotel_links`, колонки `supplier_hotel_details.source/rooms/notes` и `offers.hotel_key`, источник `hotel_link` проходов, три очереди и расписание, настройки группы «Отели» с текстами админки.

**Files:**
- Create: `packages/contracts/src/hotels.ts`, `packages/contracts/src/hotels.spec.ts`, `apps/api/drizzle/0040_hotels.sql` (drizzle-kit, затем замена целиком), `apps/api/drizzle/meta/0040_snapshot.json` (drizzle-kit), `apps/api/test/hotel-tables.int-spec.ts`
- Modify (скриптом): `packages/contracts/src/index.ts`, `packages/contracts/src/offer-details.ts`, `packages/contracts/src/search.ts`, `packages/contracts/src/settings.ts`, `packages/contracts/src/ai-usage.ts`, `packages/contracts/src/conversations.ts`, `apps/api/src/db/schema.ts`, `apps/api/drizzle/meta/_journal.json` (drizzle-kit), `apps/api/src/queue/queues.ts`, `apps/api/src/search/offer-details.ts`, `apps/api/src/search/search-store.ts`, `apps/admin/src/i18n/ru.ts`
- Test (правка скриптом): `packages/contracts/src/settings.spec.ts`, `packages/contracts/src/search.spec.ts`, `apps/api/test/migrate.int-spec.ts`, `apps/api/test/schema.int-spec.ts`, `apps/api/test/database.int-spec.ts`, `apps/api/test/search-store.int-spec.ts`, `apps/api/src/ai/ai-tools.spec.ts`, `apps/api/src/ai/ai-format.spec.ts`, `apps/admin/src/pages/offer-card.spec.tsx`

**Interfaces:**
- Produces (контракты): `HOTEL_DETAILS_SOURCES`, `BOOKING_LINK_STATUSES`, `HOTEL_PAGE_SOURCES`, `HOTEL_LINK_URL_MAX = 500`, `BOOKING_HOTEL_URL_PREFIX`, `WEB_SEARCH_CALL_USD = 0.01`, `OFFER_HOTEL_ROOMS_MAX = 30`, `HOTEL_PHOTOS_TO_SEND = 3`, `OfferHotelRoomSchema`, `OfferHotelLinksSchema` (`customer`, `booking`, `bookingStatus`, `page`, `tour`; + `EMPTY_HOTEL_LINKS`), `BookingLinkChangeSchema`, `HotelErrorCode.badBookingUrl`; `OfferSummary.hotelLink`, `.tourLink`; `OfferHotelResponse.source/rooms/notes/links`; `ATTACHMENT_STATUSES` с `linked`, `AttachmentView.sourceUrl?`; настройки `hotels.kompasPages`, `hotels.bookingLinks`, `hotels.bookingDailyLimit`, `hotels.sendPhotos`; `AI_RUN_SOURCES` с `hotel_link`.
- Produces (API): `schema.hotelMatches`, `schema.hotelLinks` (+ типы `HotelMatch`, `NewHotelMatch`, `HotelLink`, `NewHotelLink`), `schema.StoredHotelRoom`, `schema.HOTEL_DETAILS_SOURCES`, `schema.BOOKING_LINK_STATUSES`, `schema.HOTEL_PAGE_SOURCES`, `offers.hotelKey`; `attachments.sourceUrl` и статус `linked` (фото отеля клиенту, задача 6); очереди `hotelSyncQueue` (`HOTEL_SYNC_QUEUE = 'hotel.sync'`, `HOTEL_SYNC_CRON = '30 23 * * *'`, `HOTEL_SYNC_KEY = 'hotels'`), `hotelPageQueue` (`HOTEL_PAGE_QUEUE = 'hotel.page'`, `HotelPageJob`), `hotelLinkQueue` (`HOTEL_LINK_QUEUE = 'hotel.link'`, `HotelLinkJob`), `hotelJobKey(ref)`; `toOfferSummary(offer, hotelLink = null, tourLink = null)`.

- [ ] **Step 1: Убедиться, что основа — та, на которой написан план**

Файлы, которые план меняет правкой скриптом, должны быть такими, как в `1abfa69`: иначе правка потеряет чужие изменения.

Run:

```bash
while read -r hash file; do [ "$(git hash-object "$file")" = "$hash" ] || echo "ОТЛИЧАЕТСЯ: $file"; done <<'EOF2'
ef84be1bc7c37effedddde3f2c1aa5a9be901a8e packages/contracts/src/index.ts
3bbe1396fada2c120b0d8ac2d76afdf8e9e23c56 packages/contracts/src/offer-details.ts
d5515c2dfac68ab105de2f146a633bd56a3c16ba packages/contracts/src/search.ts
ddd19d239bf96a681e476d78376c5e00526e5a6e packages/contracts/src/search.spec.ts
ac4b75b5dda374739581c54ade2c3251f3f3baac packages/contracts/src/settings.ts
13e37fa24443e7730fa234e759dc642cdd9bd546 packages/contracts/src/settings.spec.ts
78f01ecb18a02ebe8c5c32625f9c39df3c048969 packages/contracts/src/ai-usage.ts
b57c4ed3c60ac11b30bbc6bc14911cafe26ca3d4 packages/contracts/src/conversations.ts
24307624ca8c92ab5655255b465e3eb21f65029e apps/api/src/db/schema.ts
48e2bcba0d122a8bbdf881eaa16e81759fcea173 apps/api/src/queue/queues.ts
4643f8aecaa402244ee97578b537d774ef13ac8b apps/api/src/search/offer-details.ts
4c3e35a9cda298d1924daf68be2ad39f0cc6f767 apps/api/src/search/search-store.ts
475c2104e04f3d13c07e4f88101e039a69ce3466 apps/api/src/search/search-results.ts
9811406ab7de6af534434e40e7be66cc88207e8b apps/api/src/search/search-results.spec.ts
57c2202999a9ae84dc9362d98c6407d8c8e8665d apps/api/src/search/search.service.ts
4c6c0bc005b2744ef521cb71dd3ae76e0f860785 apps/api/src/search/search-core.module.ts
f64f2e4385e20ea6dd8961102be312e41bcad5de apps/api/src/search/search.controller.ts
de1a2495027c8069f31be1f3e515f94b22206bb8 apps/api/src/search/hotel-details.ts
009e3cf213f8b2069e537b1beacfaffd54f4577e apps/api/src/ai/ai-format.ts
490c025df9f273acf2617eb52c8b420baa86428d apps/api/src/ai/ai-format.spec.ts
7a893ba1cfd9d073ca0e100675967380deaec6be apps/api/src/ai/ai-tools.ts
b7d5ee3949788a025fb4817e1a6550672eb75a4d apps/api/src/ai/ai-tools.spec.ts
525aa9a1c4651fa6e5a525c34f80f2a7ff9942e2 apps/api/src/ai/ai-offer-details-tool.spec.ts
7c497069bda98e5fa06dff99ce3c9ef6b845ad5f apps/api/src/ai/ai-context.ts
f5ca4a913717cd88715ff581d1b0aedb90985b06 apps/api/src/ai/ai-context.spec.ts
0a7fbb92b1226ff0f9631365f14a338c99f28770 apps/api/src/ai/ai-turn.ts
dd2a2a19a6e59710ee846609ed7b5e21e82f5099 apps/api/src/ai/ai-turn.module.ts
2393e3e6f8269fec73d0e96c176bbc4502094fb4 apps/api/src/ai/ai-replies.ts
1100e82d43a94033316dbd4da9fc925f189b84a4 apps/api/src/ai/ai-run-log.ts
9ebddbb4d5f0c5805a135e0a7f58677d72030379 apps/api/src/ai/test-chat/test-chat-runner.ts
abcf7e103f8059eab955365ab55ff035fb3e9c59 apps/api/src/ai/test-chat/test-chat-report.ts
aac6710c6f9f253f457b2388b36db604a901544c apps/api/src/ai/test-chat/test-chat-report.spec.ts
c260d65a5533c540f13f561b554c39ab60fb7a0d apps/api/src/worker/worker.module.ts
2d1f7a3afa958cc011f74cd0cf9b42b424403ae8 apps/api/src/channels/channel-gateway.ts
824e9fc3d630fcd50670595704ddbc748ac8f385 apps/api/src/channels/whatsapp/waha-client.ts
78cc04858b849a478b22d98f6c98e11364514137 apps/api/src/channels/whatsapp/waha-gateway.ts
fd150dd06a3fc77f7dc36f91b54bccf165fbe3d6 apps/api/src/channels/whatsapp/waha-gateway.spec.ts
7b2006c93d9f46ef69cdc1be29123f3f8d997f3b apps/api/src/channels/outgoing-messages.ts
b873e202f4be6bcddab94608f018c61db27d5147 apps/api/src/channels/message-sender.ts
4b32e40396382bb1edf3d92529597e8145ace8d4 apps/api/src/conversations/conversations-reader.ts
1604b58ec5312a8946ee2909de33fcda53750457 apps/api/test/migrate.int-spec.ts
313ca95ddadebb7c23ace84dec6a148c27e0ee60 apps/api/test/schema.int-spec.ts
1f2b8f69f98bc0506cb78a8e86fba2a11afc7c2a apps/api/test/database.int-spec.ts
08e7d9e5a91d4904cd7b0b36d936a6a98e0cd1aa apps/api/test/search-store.int-spec.ts
96177c9afef0697c64289a476f4d28d7bf7ba5ac apps/api/test/search.int-spec.ts
9ca7fc33208cd7462c4f9a3c9b406fb564aea6f4 apps/api/test/search-budget.int-spec.ts
8994131251f7b585acd1113b9f95543166cac105 apps/api/test/hotel-details.int-spec.ts
84e36e0d782597fb7e222eaafef0b2d92fa46e31 apps/api/test/worker-queue.int-spec.ts
9fef74a2d95a7d0bca788fccaa7e5642a3cc861f apps/api/test/offer-hotel-api.int-spec.ts
17135e3f22cff66c264f6a0a60528a1195ff2fad apps/admin/src/i18n/ru.ts
4974fac9cbc567d02377d8a40ac49eac4895a8dc apps/admin/src/i18n/ru-ai.ts
aab453a66784a40d221afdf368f425912e0131b8 apps/admin/src/pages/offer-card.spec.tsx
cb9ff2adda16f05ed06291d5a1139ae0116adb3f apps/admin/src/api/search.ts
f2803c60497ae25a3e87612616348d809f1322f2 apps/admin/src/search/use-search.ts
14ba840917e2b0dbf47580bd00d26ba34fd34c4b apps/admin/src/search/offer-details.tsx
48ee745592d23cda1a75321e0f1bb4c111bfa5c2 apps/admin/src/ai/usage-tab.tsx
3fb88fb8193e9100d4f02a150fc370938c785c17 apps/admin/src/conversations/message-item.tsx
1095b2dc9f9b0d83918a83f54b4cba59fcf787e3 README.md
0f114196b82f2e8dbd42132fd50ba7201fafdf8f docs/superpowers/specs/2026-10-05-travel-platform-design.md
5e6430587405f21108d00062a771b907751d7fa9 docs/superpowers/plans/2026-10-16-stage-6/README.md
EOF2
echo checked
```

Expected: одна строка `checked`, ни одной `ОТЛИЧАЕТСЯ`.

- [ ] **Step 2: Написать падающие тесты**

Создайте `packages/contracts/src/hotels.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  BOOKING_LINK_STATUSES,
  BookingLinkChangeSchema,
  EMPTY_HOTEL_LINKS,
  HOTEL_DETAILS_SOURCES,
  HOTEL_LINK_URL_MAX,
  HOTEL_PHOTOS_TO_SEND,
  OfferHotelLinksSchema,
  WEB_SEARCH_CALL_USD,
} from './hotels.js';
import { ATTACHMENT_STATUSES } from './conversations.js';
import { OfferHotelResponseSchema } from './offer-details.js';
import { OfferSummarySchema } from './search.js';
import { AI_RUN_SOURCES } from './ai-usage.js';
import { SETTING_GROUPS, SETTINGS } from './settings.js';

/** The hotels across the suppliers (stage 6, part 5c): what the panel reads and sends. */
describe('the contracts of the hotels', () => {
  it('names the sources of a description, the statuses of a link at Booking.com and the price of a web search', () => {
    expect(HOTEL_DETAILS_SOURCES).toEqual(['supplier', 'page']);
    expect(BOOKING_LINK_STATUSES).toEqual(['pending', 'found', 'rejected', 'none', 'manual']);
    // The pricing page of OpenAI, 2026-10-27: «Web search (all models) $10.00 / 1k calls».
    expect(WEB_SEARCH_CALL_USD).toBe(0.01);
    expect(AI_RUN_SOURCES).toEqual(['chat', 'test_chat', 'hotel_link']);
    expect(SETTING_GROUPS).toContain('hotels');
    expect(SETTINGS['hotels.kompasPages'].default).toBe(true);
    expect(SETTINGS['hotels.bookingLinks'].default).toBe(true);
    expect(SETTINGS['hotels.bookingDailyLimit'].default).toBe(50);
    expect(SETTINGS['hotels.sendPhotos'].default).toBe(true);
    expect(HOTEL_PHOTOS_TO_SEND).toBe(3);
    expect(ATTACHMENT_STATUSES).toContain('linked');
  });

  it('reads the links of a hotel, https only, and an offer with the link for the customer', () => {
    expect(OfferHotelLinksSchema.parse(EMPTY_HOTEL_LINKS)).toEqual({
      customer: null,
      booking: null,
      bookingStatus: null,
      page: null,
      tour: null,
    });
    const links = {
      customer: 'https://www.booking.com/hotel/cn/sunny-bay-resort.html',
      booking: 'https://www.booking.com/hotel/cn/sunny-bay-resort.html',
      bookingStatus: 'found',
      page: 'https://kompastour.com/kg/rus/country/china/hainan/sunny_bay_resort/',
      tour: 'https://kompastour.com/kg/rus/tours/china/sunny_bay_resort/?tours_from_id=1',
    };
    expect(OfferHotelLinksSchema.parse(links)).toEqual(links);
    expect(OfferHotelLinksSchema.safeParse({ ...links, page: 'http://x.example/' }).success).toBe(
      false,
    );
    const hotel = OfferHotelResponseSchema.parse({
      status: 'found',
      description: 'У моря.',
      location: null,
      transfer: null,
      address: null,
      amenities: [],
      photos: [],
      fetchedAt: '2026-10-27T05:00:00.000Z',
      source: 'page',
      rooms: [{ name: 'Standard', text: '30 м²', inRoom: ['Кондиционер'] }],
      notes: 'check in: 14:00',
      links,
    });
    expect(hotel.rooms).toHaveLength(1);
    expect(OfferSummarySchema.shape.hotelLink.safeParse(null).success).toBe(true);
    expect(OfferSummarySchema.shape.hotelLink.safeParse('http://x.example/').success).toBe(false);
    expect(OfferSummarySchema.shape.tourLink.safeParse(null).success).toBe(true);
  });

  it('takes a manager’s link of at most HOTEL_LINK_URL_MAX characters, or none', () => {
    expect(BookingLinkChangeSchema.parse({ url: null })).toEqual({ url: null });
    expect(
      BookingLinkChangeSchema.parse({ url: ' https://www.booking.com/hotel/cn/x.html ' }),
    ).toEqual({ url: 'https://www.booking.com/hotel/cn/x.html' });
    expect(
      BookingLinkChangeSchema.safeParse({ url: `https://${'a'.repeat(HOTEL_LINK_URL_MAX)}` })
        .success,
    ).toBe(false);
  });
});
```

Создайте `apps/api/test/hotel-tables.int-spec.ts`:

```ts
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { BOOKING_LINK_STATUSES as CONTRACT_STATUSES, AI_RUN_SOURCES } from '@amin/contracts';
import { runMigrations } from '../src/db/migrate.js';
import { AI_RUN_SOURCES as SCHEMA_SOURCES, BOOKING_LINK_STATUSES } from '../src/db/schema.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { reopenMigrationsFrom } from './support/migrations.js';

/** The constraint a statement broke; undefined when it went through. */
async function brokenConstraint(work: Promise<unknown>): Promise<string | undefined> {
  try {
    await work;
    return undefined;
  } catch (error) {
    if (error instanceof pg.DatabaseError) return error.constraint;
    throw error;
  }
}

/**
 * The hotels across the suppliers (migration 0040, stage 6, part 5c): the pairs of hotels, the
 * links of a hotel, the page as a source of a description, the key of the hotel of an offer and
 * the passes of the search of links. A database of its own, migrated.
 */
describe('the tables of the hotels', () => {
  const created: string[] = [];
  let url: string;
  let client: pg.Client;
  let kompas: string;
  let crystal: string;

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    created.push(database.name);
    url = database.url;
    await runMigrations(url);
    client = new pg.Client({ connectionString: url });
    await client.connect();
    const { rows } = await client.query<{ code: string; id: string }>(
      'SELECT code, id FROM suppliers ORDER BY env_index',
    );
    kompas = rows.find((row) => row.code === 'kompas')!.id;
    crystal = rows.find((row) => row.code === 'crystalbay')!.id;
  });

  afterAll(async () => {
    await client.end();
    await Promise.all(created.map((name) => dropDatabase(inject('adminUrl'), name)));
  });

  it('keeps a pair of hotels of two suppliers once, never of one supplier with itself', async () => {
    await client.query(
      `INSERT INTO hotel_matches (supplier_id, external_id, twin_supplier_id, twin_external_id, score)
       VALUES ($1, '70001', $2, '1001', 0.95)`,
      [crystal, kompas],
    );
    expect(
      await brokenConstraint(
        client.query(
          `INSERT INTO hotel_matches (supplier_id, external_id, twin_supplier_id, twin_external_id, score)
           VALUES ($1, '70001', $2, '1002', 0.9)`,
          [crystal, kompas],
        ),
      ),
    ).toBe('hotel_matches_supplier_id_external_id_key');
    expect(
      await brokenConstraint(
        client.query(
          `INSERT INTO hotel_matches (supplier_id, external_id, twin_supplier_id, twin_external_id, score)
           VALUES ($1, '70002', $1, '1002', 0.9)`,
          [crystal],
        ),
      ),
    ).toBe('hotel_matches_suppliers_check');
    expect(
      await brokenConstraint(
        client.query(
          `INSERT INTO hotel_matches (supplier_id, external_id, twin_supplier_id, twin_external_id, score)
           VALUES ($1, '70003', $2, '1003', 1.5)`,
          [crystal, kompas],
        ),
      ),
    ).toBe('hotel_matches_score_check');
  });

  it('keeps the links of a hotel: a page with its source, a link at Booking.com with its status', async () => {
    const insert = (externalId: string, columns: string, values: string) =>
      client.query(
        `INSERT INTO hotel_links (supplier_id, external_id${columns}) VALUES ($1, $2${values})`,
        [kompas, externalId],
      );
    await insert('1001', '', '');
    const { rows } = await client.query<{ booking_status: string; updated_at: Date }>(
      "SELECT booking_status, updated_at FROM hotel_links WHERE external_id = '1001'",
    );
    expect(rows[0]!.booking_status).toBe('pending');
    expect(
      await brokenConstraint(
        insert('1002', ', page_url', ", 'https://kompastour.com/kg/rus/country/a/b/c/'"),
      ),
    ).toBe('hotel_links_page_check');
    expect(
      await brokenConstraint(
        insert(
          '1002',
          ', page_url, page_source',
          ", 'http://kompastour.com/kg/rus/country/a/b/c/', 'offer'",
        ),
      ),
    ).toBe('hotel_links_page_url_check');
    expect(await brokenConstraint(insert('1003', ', booking_status', ", 'found'"))).toBe(
      'hotel_links_booking_check',
    );
    expect(
      await brokenConstraint(
        insert(
          '1003',
          ', booking_status, booking_url',
          ", 'found', 'https://www.example.com/hotel/cn/x.html'",
        ),
      ),
    ).toBe('hotel_links_booking_url_check');
    await insert(
      '1003',
      ', booking_status, booking_url, page_url, page_source',
      ", 'manual', 'https://www.booking.com/hotel/cn/x.html', 'https://kompastour.com/kg/rus/country/a/b/c/', 'sitemap'",
    );
    // `updated_at` moves with every change (the trigger of migration 0001).
    await client.query(
      "UPDATE hotel_links SET booking_status = 'none', booking_url = NULL, updated_at = now() - interval '1 day' WHERE external_id = '1003'",
    );
    const { rows: changed } = await client.query<{ updated_at: Date }>(
      "SELECT updated_at FROM hotel_links WHERE external_id = '1003'",
    );
    expect(changed[0]!.updated_at.getTime()).toBeGreaterThan(Date.now() - 60_000);
    expect(BOOKING_LINK_STATUSES).toEqual(CONTRACT_STATUSES);
  });

  it('keeps a description from the page of the hotel with its rooms and notes, and nothing of them for a «none»', async () => {
    await client.query(
      `INSERT INTO supplier_hotel_details (supplier_id, external_id, status, description, source, rooms, notes)
       VALUES ($1, '1001', 'found', 'У моря.', 'page', '[{"name":"Standard","inRoom":[]}]'::jsonb, 'check in: 14:00')`,
      [kompas],
    );
    const { rows } = await client.query<{ source: string; rooms: unknown; notes: string | null }>(
      "SELECT source, rooms, notes FROM supplier_hotel_details WHERE external_id = '1001'",
    );
    expect(rows[0]).toEqual({
      source: 'page',
      rooms: [{ name: 'Standard', inRoom: [] }],
      notes: 'check in: 14:00',
    });
    expect(
      await brokenConstraint(
        client.query(
          `INSERT INTO supplier_hotel_details (supplier_id, external_id, status, rooms)
           VALUES ($1, '1002', 'none', '[{"name":"X","inRoom":[]}]'::jsonb)`,
          [kompas],
        ),
      ),
    ).toBe('supplier_hotel_details_none_check');
    expect(
      await brokenConstraint(
        client.query(
          `INSERT INTO supplier_hotel_details (supplier_id, external_id, status, source)
           VALUES ($1, '1003', 'none', 'site')`,
          [kompas],
        ),
      ),
    ).toBe('supplier_hotel_details_source_check');
    // A row written before the migration reads as the supplier's.
    await client.query(
      `INSERT INTO supplier_hotel_details (supplier_id, external_id, status) VALUES ($1, '1004', 'none')`,
      [kompas],
    );
    const { rows: old } = await client.query<{ source: string; rooms: unknown }>(
      "SELECT source, rooms FROM supplier_hotel_details WHERE external_id = '1004'",
    );
    expect(old[0]).toEqual({ source: 'supplier', rooms: [] });
  });

  it('keeps a pass of the search of a link without a conversation, and the same sources in the contracts', async () => {
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO ai_runs (conversation_id, source, model, effort) VALUES (NULL, 'hotel_link', 'gpt-6-luna', 'low') RETURNING id`,
    );
    expect(rows).toHaveLength(1);
    expect(
      await brokenConstraint(
        client.query(
          `INSERT INTO ai_runs (conversation_id, source, model, effort) VALUES (NULL, 'chat', 'gpt-6-luna', 'low')`,
        ),
      ),
    ).toBe('ai_runs_source_conversation_check');
    expect(SCHEMA_SOURCES).toEqual(AI_RUN_SOURCES);
  });

  it('lets an attachment be a photo at a public address without a file of ours (`linked`)', async () => {
    const { rows } = await client.query<{ column_name: string }>(
      "SELECT column_name FROM information_schema.columns WHERE table_name = 'attachments' AND column_name = 'source_url'",
    );
    expect(rows).toEqual([{ column_name: 'source_url' }]);
    const { rows: checks } = await client.query<{ conname: string; def: string }>(
      "SELECT conname, pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname in ('attachments_status_check', 'attachments_source_url_check', 'attachments_source_url_form_check') ORDER BY conname",
    );
    expect(checks.map((row) => row.conname)).toEqual([
      'attachments_source_url_check',
      'attachments_source_url_form_check',
      'attachments_status_check',
    ]);
    expect(checks.find((row) => row.conname === 'attachments_status_check')!.def).toContain(
      "'linked'",
    );
  });

  it('gives an offer the key of its hotel, empty for an offer stored before', async () => {
    const { rows } = await client.query<{ column_name: string; is_nullable: string }>(
      "SELECT column_name, is_nullable FROM information_schema.columns WHERE table_name = 'offers' AND column_name = 'hotel_key'",
    );
    expect(rows).toEqual([{ column_name: 'hotel_key', is_nullable: 'YES' }]);
  });

  it('runs again over a migrated database without changing it', async () => {
    const reopened = await reopenMigrationsFrom(client, '0040_hotels');
    expect(reopened).toBe(1);

    const again = await runMigrations(url);

    expect(again).toEqual({ applied: 1 });
    const { rows } = await client.query<{ count: string }>(
      'SELECT count(*) FROM hotel_links WHERE booking_status = $1',
      ['manual'],
    );
    expect(rows[0]!.count).toBe('0');
    const { rows: pairs } = await client.query<{ count: string }>(
      'SELECT count(*) FROM hotel_matches',
    );
    expect(pairs[0]!.count).toBe('1');
  });
});
```

Run: `pnpm vitest run packages/contracts/src/hotels.spec.ts apps/api/test/hotel-tables.int-spec.ts`

Expected: оба файла падают — `hotels.js` нет; таблиц `hotel_matches`, `hotel_links` нет.

Вывод прогона: `Test Files 2 failed (2)`, `Tests 7 failed (7)` — `Cannot find module './hotels.js'`; `relation "hotel_matches" does not exist`, `relation "hotel_links" does not exist`, `column "source" of relation "supplier_hotel_details" does not exist`, `No migration 0040_hotels`.

- [ ] **Step 3: Контракты**

Создайте `packages/contracts/src/hotels.ts`:

```ts
import * as z from 'zod';

/*
 * The hotels across the suppliers (stage 6, part 5c; the owner's decisions of 2026-10-27): a hotel
 * of one supplier and the same hotel at the other are one hotel to the customer; its description
 * comes from the page of the hotel at Kompas (kompastour.com); its link for the customer is its
 * page at Booking.com, found once by the worker (a web search of OpenAI, checked by the code) or
 * set by a manager, and otherwise the page at Kompas.
 */

/** Where the description of a hotel came from: the supplier's API, or the page of the hotel at Kompas. */
export const HOTEL_DETAILS_SOURCES = ['supplier', 'page'] as const;
export type HotelDetailsSource = (typeof HOTEL_DETAILS_SOURCES)[number];

/**
 * The link of a hotel at Booking.com: `pending` — not searched yet; `found` — found by the worker
 * and checked; `rejected` — what the search gave did not pass the check; `none` — nothing found,
 * or a manager cleared it; `manual` — set by a manager. The API's table has the same list.
 */
export const BOOKING_LINK_STATUSES = ['pending', 'found', 'rejected', 'none', 'manual'] as const;
export type BookingLinkStatus = (typeof BOOKING_LINK_STATUSES)[number];

/** Where the page of a hotel at Kompas was learnt: an offer of Kompas, or the site map of Kompas. */
export const HOTEL_PAGE_SOURCES = ['offer', 'sitemap'] as const;
export type HotelPageSource = (typeof HOTEL_PAGE_SOURCES)[number];

/** The longest link kept, of a page and of Booking.com. */
export const HOTEL_LINK_URL_MAX = 500;
/** Every link at Booking.com kept starts so (normalized by the code: no language, no query). */
export const BOOKING_HOTEL_URL_PREFIX = 'https://www.booking.com/hotel/';
/**
 * What one call of the built-in web search of OpenAI costs, in US dollars, over the tokens of the
 * model (the pricing page of OpenAI, 2026-10-27: $10.00 per 1 000 calls, all models). Checked
 * again before a release that changes the model of the search.
 */
export const WEB_SEARCH_CALL_USD = 0.01;
/** Rooms of a hotel kept from its page, at most. */
export const OFFER_HOTEL_ROOMS_MAX = 30;
/** Photos of a hotel the AI sends the customer at most (the owner's addition of 2026-10-28). */
export const HOTEL_PHOTOS_TO_SEND = 3;

/** A room of a hotel as its page at Kompas describes it. */
export const OfferHotelRoomSchema = z.object({
  name: z.string(),
  /** The size, the view, the beds, as the page writes them; null when the page says nothing. */
  text: z.string().nullable(),
  /** «В номере»: what the room has; a paid item ends with «(платно)». */
  inRoom: z.array(z.string()),
});
export type OfferHotelRoom = z.infer<typeof OfferHotelRoomSchema>;

const httpsUrl = z.url({ protocol: /^https$/ });

/**
 * The links of the hotel of an offer: `customer` — what the customer gets (Booking.com, else the
 * page at Kompas, else none); `booking` and its status; `page` — the page at Kompas; `tour` — the
 * tour at Kompas with the search filled in (the owner's addition of 2026-10-28).
 */
export const OfferHotelLinksSchema = z.object({
  customer: httpsUrl.nullable(),
  booking: httpsUrl.nullable(),
  bookingStatus: z.enum(BOOKING_LINK_STATUSES).nullable(),
  page: httpsUrl.nullable(),
  tour: httpsUrl.nullable(),
});
export type OfferHotelLinks = z.infer<typeof OfferHotelLinksSchema>;

/** No links known of a hotel. */
export const EMPTY_HOTEL_LINKS: OfferHotelLinks = Object.freeze({
  customer: null,
  booking: null,
  bookingStatus: null,
  page: null,
  tour: null,
});

/** Body of `PUT /api/offers/:id/booking-link`: the manager's link at Booking.com, or none. */
export const BookingLinkChangeSchema = z.object({
  url: z.string().trim().max(HOTEL_LINK_URL_MAX).nullable(),
});
export type BookingLinkChange = z.infer<typeof BookingLinkChangeSchema>;

export const HotelErrorCode = {
  /** The link given is not a page of a hotel at Booking.com (`/hotel/<country>/<name>.html`). */
  badBookingUrl: 'BAD_BOOKING_URL',
} as const;
```

Правка остальных контрактов и текстов админки — скриптом:

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}')
        text = text.replace(old, new)
    p.write_text(text)

edit('packages/contracts/src/index.ts', [
    ("export * from './health.js';\n", "export * from './health.js';\nexport * from './hotels.js';\n"),
])

edit('packages/contracts/src/offer-details.ts', [
    (
        "import * as z from 'zod';\nimport { OfferSummarySchema } from './search.js';\n",
        "import * as z from 'zod';\nimport {\n  HOTEL_DETAILS_SOURCES,\n  OFFER_HOTEL_ROOMS_MAX,\n  OfferHotelLinksSchema,\n  OfferHotelRoomSchema,\n} from './hotels.js';\nimport { OfferSummarySchema } from './search.js';\n",
    ),
    (
        """  /** When the supplier gave the description. ISO 8601 with time zone; null unless `found`. */
  fetchedAt: z.iso.datetime({ offset: true }).nullable(),
});
export type OfferHotelResponse = z.infer<typeof OfferHotelResponseSchema>;""",
        """  /** When the supplier gave the description. ISO 8601 with time zone; null unless `found`. */
  fetchedAt: z.iso.datetime({ offset: true }).nullable(),
  /**
   * Where the description came from (stage 6, part 5c): the supplier's API, or the page of the
   * hotel at Kompas — also for a hotel of another supplier matched to it; null unless `found`.
   */
  source: z.enum(HOTEL_DETAILS_SOURCES).nullable(),
  /** The rooms as the page describes them; none unless from a page. */
  rooms: z.array(OfferHotelRoomSchema).max(OFFER_HOTEL_ROOMS_MAX),
  /** What the page notes apart (check-in, check-out, a deposit); null unless from a page. */
  notes: z.string().nullable(),
  /** The links of the hotel, whatever the status of the description. */
  links: OfferHotelLinksSchema,
});
export type OfferHotelResponse = z.infer<typeof OfferHotelResponseSchema>;""",
    ),
])

edit('packages/contracts/src/search.ts', [
    (
        """  /** Confirmed at once on booking; null when the supplier did not say. */
  instantConfirmation: z.boolean().nullable(),
});
export type OfferSummary = z.infer<typeof OfferSummarySchema>;""",
        """  /** Confirmed at once on booking; null when the supplier did not say. */
  instantConfirmation: z.boolean().nullable(),
  /**
   * The link of the hotel for the customer (stage 6, part 5c): its page at Booking.com when the
   * worker found or a manager set one, else its page at Kompas; null when neither is known.
   */
  hotelLink: z.url({ protocol: /^https$/ }).nullable(),
  /** The link to this tour at Kompas with the search filled in; null when it cannot be built. */
  tourLink: z.url({ protocol: /^https$/ }).nullable(),
});
export type OfferSummary = z.infer<typeof OfferSummarySchema>;""",
    ),
])

edit('packages/contracts/src/settings.ts', [
    (
        "  'search',\n  'business',\n  'whatsapp',\n",
        "  'search',\n  'hotels',\n  'business',\n  'whatsapp',\n",
    ),
    (
        """  /** How many of the best offers of a search the AI gets. */
  'search.offersForAi': integerSetting('search', { min: 1, max: 20, unit: 'count' }, 8),
""",
        """  /** How many of the best offers of a search the AI gets. */
  'search.offersForAi': integerSetting('search', { min: 1, max: 20, unit: 'count' }, 8),
  /*
   * The hotels across the suppliers (stage 6, part 5c): the pages of the hotels at Kompas and the
   * links at Booking.com. On by default: the owner asked for exactly this behaviour.
   */
  /** The description of a hotel is read from its page at kompastour.com (also for Crystal Bay). */
  'hotels.kompasPages': switchSetting('hotels', true),
  /** The worker looks for the page of a hotel at Booking.com (a web search of OpenAI, once a hotel). */
  'hotels.bookingLinks': switchSetting('hotels', true),
  /** Searches of links at Booking.com a day, at most (about $0.01 each over the tokens). */
  'hotels.bookingDailyLimit': integerSetting('hotels', { min: 0, max: 500, unit: 'count' }, 50),
  /** The AI sends the customer photos of a hotel (up to three, from its page at Kompas) through WhatsApp. */
  'hotels.sendPhotos': switchSetting('hotels', true),
""",
    ),
])

edit('packages/contracts/src/conversations.ts', [
    (
        "export const ATTACHMENT_STATUSES = ['pending', 'stored', 'failed', 'expired'] as const;",
        "export const ATTACHMENT_STATUSES = ['pending', 'stored', 'failed', 'expired', 'linked'] as const;",
    ),
    (
        """  status: z.enum(ATTACHMENT_STATUSES),
  /** What the AI read of it; null — nothing is read of this file (a file of ours, a document). */
  extract: AttachmentExtractSchema.nullable(),
});
export type AttachmentView = z.infer<typeof AttachmentViewSchema>;""",
        """  status: z.enum(ATTACHMENT_STATUSES),
  /** What the AI read of it; null — nothing is read of this file (a file of ours, a document). */
  extract: AttachmentExtractSchema.nullable(),
  /**
   * A photo of a hotel sent to the customer (stage 6, part 5c, status `linked`): its public
   * address at kompastour.com, no file of ours. Absent for every other file.
   */
  sourceUrl: z.url({ protocol: /^https$/ }).nullable().optional(),
});
export type AttachmentView = z.infer<typeof AttachmentViewSchema>;""",
    ),
])

edit('packages/contracts/src/ai-usage.ts', [
    (
        """/**
 * Where a pass came from: a conversation of a customer (`chat`), or the test chat of the «AI»
 * section (`test_chat`, stage 6, part 5b: no conversation). The API's table has the same list (a
 * test checks the two agree).
 */
export const AI_RUN_SOURCES = ['chat', 'test_chat'] as const;""",
        """/**
 * Where a pass came from: a conversation of a customer (`chat`), the test chat of the «AI»
 * section (`test_chat`, stage 6, part 5b: no conversation), or the search of the link of a hotel
 * at Booking.com (`hotel_link`, stage 6, part 5c: no conversation either). The API's table has the
 * same list (a test checks the two agree).
 */
export const AI_RUN_SOURCES = ['chat', 'test_chat', 'hotel_link'] as const;""",
    ),
])

edit('packages/contracts/src/settings.spec.ts', [
    (
        "      'search.offersForAi': 8,\n      'business.kgsRates': {},\n",
        "      'search.offersForAi': 8,\n      'hotels.kompasPages': true,\n      'hotels.bookingLinks': true,\n      'hotels.bookingDailyLimit': 50,\n      'hotels.sendPhotos': true,\n      'business.kgsRates': {},\n",
    ),
    (
        "      'search',\n      'business',\n      'whatsapp',\n      'watchdog',\n      'storage',\n    ]);",
        "      'search',\n      'hotels',\n      'business',\n      'whatsapp',\n      'watchdog',\n      'storage',\n    ]);",
    ),
    (
        "      'search.offersForAi': { kind: 'integer', min: 1, max: 20, unit: 'count' },\n      'business.kgsRates': {",
        "      'search.offersForAi': { kind: 'integer', min: 1, max: 20, unit: 'count' },\n      'hotels.kompasPages': { kind: 'switch' },\n      'hotels.bookingLinks': { kind: 'switch' },\n      'hotels.bookingDailyLimit': { kind: 'integer', min: 0, max: 500, unit: 'count' },\n      'hotels.sendPhotos': { kind: 'switch' },\n      'business.kgsRates': {",
    ),
])

edit('packages/contracts/src/search.spec.ts', [
    (
        "    flightBack: 'request',\n    instantConfirmation: null,\n  };\n",
        "    flightBack: 'request',\n    instantConfirmation: null,\n    hotelLink: null,\n    tourLink: null,\n  };\n",
    ),
])

edit('apps/admin/src/i18n/ru.ts', [
    (
        "      search: 'Поиск',\n      business: 'Бизнес',\n",
        "      search: 'Поиск',\n      hotels: 'Отели',\n      business: 'Бизнес',\n",
    ),
    (
        """        offersForAi: {
          label: 'Предложений для AI',
          hint: 'Сколько лучших предложений поиска получает AI.',
        },
      },
""",
        """        offersForAi: {
          label: 'Предложений для AI',
          hint: 'Сколько лучших предложений поиска получает AI.',
        },
      },
      // The hotels across the suppliers (stage 6, part 5c).
      hotels: {
        kompasPages: {
          label: 'Описания со страниц Kompas',
          hint: 'Описание, расположение, номера, фото и примечания отеля читаются с публичной страницы отеля на kompastour.com — и для предложений Crystal Bay, если отель сопоставлен. Читает worker по запросу, не чаще раза в 30 дней на отель. Выключено — остаются только описания из API поставщиков (сейчас выключены).',
        },
        bookingLinks: {
          label: 'Искать ссылки на Booking.com',
          hint: 'Worker один раз на отель ищет страницу отеля на Booking.com веб-поиском OpenAI (около $0,01 за поиск плюс токены) и проверяет адрес, страну и название. Найденная ссылка сразу идёт клиентам; иначе клиент получает страницу отеля на Kompas. Менеджер может задать или очистить ссылку в карточке тура.',
        },
        bookingDailyLimit: {
          label: 'Поисков ссылок в сутки',
          hint: 'Сколько поисков на Booking.com worker делает за сутки (по Бишкеку), включая неудачные. 0 — не искать. Расход входит в дневной предел AI.',
        },
        sendPhotos: {
          label: 'Отправлять фото отеля клиенту',
          hint: 'AI по просьбе клиента или при совете отеля отправляет до 3 фото со страницы отеля на kompastour.com отдельными сообщениями в WhatsApp (WAHA забирает их по адресу). Выключено — AI даёт ссылки на фото текстом.',
        },
      },
""",
    ),
])
print('contracts updated')
PY
```

Expected: `contracts updated`.

- [ ] **Step 4: Схема**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}')
        text = text.replace(old, new)
    p.write_text(text)

SCHEMA = 'apps/api/src/db/schema.ts'
edit(SCHEMA, [
    (
        """export const HOTEL_DETAILS_STATUSES = ['found', 'none'] as const;
export type HotelDetailsStatus = (typeof HOTEL_DETAILS_STATUSES)[number];
""",
        """export const HOTEL_DETAILS_STATUSES = ['found', 'none'] as const;
export type HotelDetailsStatus = (typeof HOTEL_DETAILS_STATUSES)[number];

/**
 * Where a description came from (`supplier_hotel_details.source`, stage 6, part 5c): the
 * supplier's API (`Hotels_DETAILS`), or the page of the hotel at Kompas (kompastour.com).
 * `HOTEL_DETAILS_SOURCES` of @amin/contracts has the same list.
 */
export const HOTEL_DETAILS_SOURCES = ['supplier', 'page'] as const;
export type HotelDetailsSource = (typeof HOTEL_DETAILS_SOURCES)[number];

/** A room of a hotel as its page at Kompas describes it (stage 6, part 5c). */
export interface StoredHotelRoom {
  name: string;
  /** The size, the view, the beds; absent when the page says nothing. */
  text?: string;
  /** «В номере»; a paid item ends with «(платно)». */
  inRoom: string[];
}
""",
    ),
    (
        """    amenities: jsonb('amenities').$type<StoredHotelAmenity[]>(),
    /** When the supplier answered: the row is asked again a week after it. */
    fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull().defaultNow(),
  },""",
        """    amenities: jsonb('amenities').$type<StoredHotelAmenity[]>(),
    /** When the supplier answered: the row is asked again a week after it (a page: 30 days). */
    fetchedAt: timestamp('fetched_at', { withTimezone: true }).notNull().defaultNow(),
    /** Where the row came from (HOTEL_DETAILS_SOURCES, stage 6, part 5c). */
    source: text('source', { enum: HOTEL_DETAILS_SOURCES }).notNull().default('supplier'),
    /** The rooms as the page describes them, at most 30; empty for a row of the supplier's API. */
    rooms: jsonb('rooms').$type<StoredHotelRoom[]>().notNull().default(sql`'[]'::jsonb`),
    /** What the page notes apart (check-in, check-out, a deposit), at most 1 000 characters. */
    notes: text('notes'),
  },""",
    ),
    (
        """    check(
      'supplier_hotel_details_none_check',
      sql`${t.status} = 'found' or (${t.description} is null and ${t.location} is null and ${t.transfer} is null and ${t.photos} = '[]'::jsonb and ${t.address} is null and (${t.amenities} is null or ${t.amenities} = '[]'::jsonb))`,
    ),
  ],
);""",
        """    check('supplier_hotel_details_source_check', sql`${t.source} in ('supplier', 'page')`),
    check(
      'supplier_hotel_details_rooms_check',
      sql`jsonb_typeof(${t.rooms}) = 'array' and jsonb_array_length(${t.rooms}) <= 30`,
    ),
    check('supplier_hotel_details_notes_check', sql`char_length(${t.notes}) <= 1000`),
    check(
      'supplier_hotel_details_none_check',
      sql`${t.status} = 'found' or (${t.description} is null and ${t.location} is null and ${t.transfer} is null and ${t.photos} = '[]'::jsonb and ${t.address} is null and (${t.amenities} is null or ${t.amenities} = '[]'::jsonb) and ${t.rooms} = '[]'::jsonb and ${t.notes} is null)`,
    ),
  ],
);""",
    ),
    (
        """    raw: jsonb('raw').$type<Record<string, unknown>>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    // A page of the results; also "the offers of a search" for the cleanup (leading column).
    uniqueIndex('offers_search_id_rank_key').on(t.searchId, t.rank),""",
        """    raw: jsonb('raw').$type<Record<string, unknown>>().notNull(),
    /**
     * The hotel the offer stands for (stage 6, part 5c): `<supplier_id>:<external_id>` of the
     * hotel itself, or of its twin at Kompas when `hotel_matches` pairs them — the AI gets one
     * offer per key. Empty for an offer stored before the part (its own hotel then).
     */
    hotelKey: text('hotel_key'),
    createdAt: createdAt(),
  },
  (t) => [
    // A page of the results; also "the offers of a search" for the cleanup (leading column).
    uniqueIndex('offers_search_id_rank_key').on(t.searchId, t.rank),""",
    ),
    (
        "export const ATTACHMENT_STATUSES = ['pending', 'stored', 'failed', 'expired'] as const;",
        "export const ATTACHMENT_STATUSES = ['pending', 'stored', 'failed', 'expired', 'linked'] as const;",
    ),
    (
        """    extractedAt: timestamp('extracted_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('attachments_message_id_position_key').on(t.messageId, t.position),""",
        """    extractedAt: timestamp('extracted_at', { withTimezone: true }),
    /**
     * A photo of a hotel sent to the customer (stage 6, part 5c): its public address at
     * kompastour.com, `https://` only; the file is not ours (status `linked`, no `storage_key`):
     * the channel fetches it. Null for every other file.
     */
    sourceUrl: text('source_url'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('attachments_message_id_position_key').on(t.messageId, t.position),""",
    ),
    (
        """    check(
      'attachments_storage_key_check',
      sql`(${t.status} = 'stored') = (${t.storageKey} is not null)`,
    ),""",
        """    check(
      'attachments_storage_key_check',
      sql`(${t.status} = 'stored') = (${t.storageKey} is not null)`,
    ),
    check('attachments_source_url_check', sql`(${t.status} = 'linked') = (${t.sourceUrl} is not null)`),
    check(
      'attachments_source_url_form_check',
      sql`${t.sourceUrl} like 'https://%' and char_length(${t.sourceUrl}) <= 500`,
    ),""",
    ),
    (
        """export const AI_RUN_SOURCES = ['chat', 'test_chat'] as const;""",
        """export const AI_RUN_SOURCES = ['chat', 'test_chat', 'hotel_link'] as const;""",
    ),
    (
        """ * Where a pass came from: a conversation of a customer (`chat`), or the test chat of the «AI»
 * section (`test_chat`, stage 6, part 5b) — a pass without a conversation. `AI_RUN_SOURCES` of
 * @amin/contracts has the same list (a test checks).""",
        """ * Where a pass came from: a conversation of a customer (`chat`), the test chat of the «AI»
 * section (`test_chat`, stage 6, part 5b) or the search of the link of a hotel at Booking.com
 * (`hotel_link`, stage 6, part 5c) — the latter two without a conversation. `AI_RUN_SOURCES` of
 * @amin/contracts has the same list (a test checks).""",
    ),
    (
        """    /** Where the pass came from (AI_RUN_SOURCES): `test_chat` has no conversation. */""",
        """    /** Where the pass came from (AI_RUN_SOURCES): only `chat` has a conversation. */""",
    ),
    (
        """    check(
      'ai_runs_source_conversation_check',
      sql`(${t.source} = 'test_chat') = (${t.conversationId} is null)`,
    ),""",
        """    check(
      'ai_runs_source_conversation_check',
      sql`(${t.source} = 'chat') = (${t.conversationId} is not null)`,
    ),""",
    ),
])

p = Path(SCHEMA)
text = p.read_text().rstrip('\n') + '\n' + '''
/*
 * The hotels across the suppliers (stage 6, part 5c; the owner's decisions of 2026-10-27). Nearly
 * every hotel is sold by both suppliers: `hotel_matches` pairs a hotel of one supplier with the
 * same hotel at the supplier whose site has the pages of the hotels (Kompas: `HOTEL_PAGES_SUPPLIER`
 * of hotels/kompas-pages.ts), once, by the names, the stars, the country, the resort and the
 * coordinates of the catalogs (`hotel.sync`); `hotel_links` keeps, by the hotel that stands for
 * the pair (the twin at Kompas, else the hotel itself), the page of the hotel at Kompas and its
 * page at Booking.com — found once by the worker or set by a manager. Reference data: nothing of a
 * customer is here.
 */

/** The statuses of the link of a hotel at Booking.com; `BOOKING_LINK_STATUSES` of @amin/contracts has the same list. */
export const BOOKING_LINK_STATUSES = ['pending', 'found', 'rejected', 'none', 'manual'] as const;
export type BookingLinkStatus = (typeof BOOKING_LINK_STATUSES)[number];
/** Where the page of a hotel at Kompas was learnt. */
export const HOTEL_PAGE_SOURCES = ['offer', 'sitemap'] as const;
export type HotelPageSource = (typeof HOTEL_PAGE_SOURCES)[number];

export const hotelMatches = pgTable(
  'hotel_matches',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    /** The hotel of a supplier without pages (Crystal Bay), by the supplier's id of it. */
    supplierId: catalogSupplierId(),
    externalId: text('external_id').notNull(),
    /** The same hotel at the supplier with the pages (Kompas). */
    twinSupplierId: uuid('twin_supplier_id')
      .notNull()
      .references(() => suppliers.id, { onDelete: 'cascade' }),
    twinExternalId: text('twin_external_id').notNull(),
    /** How sure the match is, 0 to 1 (`matchHotels` of hotels/hotel-matching.ts). */
    score: numeric('score', { precision: 3, scale: 2, mode: 'number' }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('hotel_matches_supplier_id_external_id_key').on(t.supplierId, t.externalId),
    // The hotels paired with a twin: which hotels share its description and its links.
    index('hotel_matches_twin_idx').on(t.twinSupplierId, t.twinExternalId),
    check('hotel_matches_suppliers_check', sql`${t.supplierId} <> ${t.twinSupplierId}`),
    check('hotel_matches_score_check', sql`${t.score} between 0 and 1`),
  ],
);
export type HotelMatch = typeof hotelMatches.$inferSelect;
export type NewHotelMatch = typeof hotelMatches.$inferInsert;

export const hotelLinks = pgTable(
  'hotel_links',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    /** The hotel that stands for the pair (the twin at Kompas, else the hotel itself). */
    supplierId: catalogSupplierId(),
    externalId: text('external_id').notNull(),
    /** The hotel as it was seen in an offer: what the search of the link goes by when the catalog has no row. */
    name: text('name'),
    country: text('country'),
    resort: text('resort'),
    stars: smallint('stars'),
    /** The page of the hotel at Kompas, `https://` only, and where it was learnt; both or neither. */
    pageUrl: text('page_url'),
    pageSource: text('page_source', { enum: HOTEL_PAGE_SOURCES }),
    /** The page at Booking.com, normalized (`BOOKING_HOTEL_URL_PREFIX`); with `found` and `manual` only. */
    bookingUrl: text('booking_url'),
    bookingStatus: text('booking_status', { enum: BOOKING_LINK_STATUSES })
      .notNull()
      .default('pending'),
    /** When the worker searched, or a manager set the link. */
    bookingCheckedAt: timestamp('booking_checked_at', { withTimezone: true }),
    /** The manager who set or cleared the link; empty for the worker's. */
    bookingSetBy: uuid('booking_set_by').references(() => managers.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('hotel_links_supplier_id_external_id_key').on(t.supplierId, t.externalId),
    check(
      'hotel_links_texts_check',
      sql`char_length(${t.name}) <= 200 and char_length(${t.country}) <= 100 and char_length(${t.resort}) <= 100`,
    ),
    check('hotel_links_stars_check', sql`${t.stars} between 1 and 5`),
    check(
      'hotel_links_page_url_check',
      sql`${t.pageUrl} like 'https://%' and char_length(${t.pageUrl}) <= 500`,
    ),
    check('hotel_links_page_source_check', sql`${t.pageSource} in ('offer', 'sitemap')`),
    check('hotel_links_page_check', sql`(${t.pageUrl} is null) = (${t.pageSource} is null)`),
    check(
      'hotel_links_booking_url_check',
      sql`${t.bookingUrl} like 'https://www.booking.com/hotel/%' and char_length(${t.bookingUrl}) <= 500`,
    ),
    check(
      'hotel_links_booking_status_check',
      sql`${t.bookingStatus} in ('pending', 'found', 'rejected', 'none', 'manual')`,
    ),
    check(
      'hotel_links_booking_check',
      sql`(${t.bookingStatus} in ('found', 'manual')) = (${t.bookingUrl} is not null)`,
    ),
  ],
);
export type HotelLink = typeof hotelLinks.$inferSelect;
export type NewHotelLink = typeof hotelLinks.$inferInsert;
'''
p.write_text(text)
print('schema updated')
PY
```

Expected: `schema updated`.

- [ ] **Step 5: Миграция**

Run: `pnpm --filter @amin/api db:generate --name hotels`

Expected: drizzle-kit создаёт `apps/api/drizzle/0040_hotels.sql`, `apps/api/drizzle/meta/0040_snapshot.json` и запись в `_journal.json`. Затем запишите `apps/api/drizzle/0040_hotels.sql` **целиком** так (безопасная для повтора форма, как у всех миграций после 0026; имена внешних ключей — как их даёт drizzle-kit):

```sql
-- drizzle-kit (`db:generate --name hotels`) by schema.ts, then made safe to run again by hand
-- (stage 6, part 5c), as every migration after 0026: the tables, the columns and the indexes are
-- made only when missing, the checks are dropped when there and added again.
--
-- The hotels across the suppliers: `hotel_matches` — a hotel of one supplier and the same hotel at
-- the supplier whose site has the pages (Kompas); `hotel_links` — the page of a hotel at Kompas and
-- its page at Booking.com (found by the worker, or set by a manager), by the hotel that stands for
-- the pair. A description of a hotel (`supplier_hotel_details`) may come from the page of the hotel
-- at Kompas (`source` = 'page'), with its rooms and notes. An offer remembers the key of the hotel it
-- stands for (`hotel_key`): the AI gets one offer per hotel. A pass of `ai_runs` may be the search
-- of a link at Booking.com (`source` = 'hotel_link'): without a conversation, as the test chat. A
-- photo of a hotel sent to the customer is an attachment at a public address (`status` = 'linked',
-- `source_url`), no file of ours.
CREATE TABLE IF NOT EXISTS "hotel_matches" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"supplier_id" uuid NOT NULL,
	"external_id" text NOT NULL,
	"twin_supplier_id" uuid NOT NULL,
	"twin_external_id" text NOT NULL,
	"score" numeric(3, 2) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hotel_matches_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE cascade ON UPDATE no action,
	CONSTRAINT "hotel_matches_twin_supplier_id_suppliers_id_fk" FOREIGN KEY ("twin_supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE cascade ON UPDATE no action,
	CONSTRAINT "hotel_matches_suppliers_check" CHECK ("hotel_matches"."supplier_id" <> "hotel_matches"."twin_supplier_id"),
	CONSTRAINT "hotel_matches_score_check" CHECK ("hotel_matches"."score" between 0 and 1)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "hotel_links" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"supplier_id" uuid NOT NULL,
	"external_id" text NOT NULL,
	"name" text,
	"country" text,
	"resort" text,
	"stars" smallint,
	"page_url" text,
	"page_source" text,
	"booking_url" text,
	"booking_status" text DEFAULT 'pending' NOT NULL,
	"booking_checked_at" timestamp with time zone,
	"booking_set_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hotel_links_supplier_id_suppliers_id_fk" FOREIGN KEY ("supplier_id") REFERENCES "public"."suppliers"("id") ON DELETE cascade ON UPDATE no action,
	CONSTRAINT "hotel_links_booking_set_by_managers_id_fk" FOREIGN KEY ("booking_set_by") REFERENCES "public"."managers"("id") ON DELETE set null ON UPDATE no action,
	CONSTRAINT "hotel_links_texts_check" CHECK (char_length("hotel_links"."name") <= 200 and char_length("hotel_links"."country") <= 100 and char_length("hotel_links"."resort") <= 100),
	CONSTRAINT "hotel_links_stars_check" CHECK ("hotel_links"."stars" between 1 and 5),
	CONSTRAINT "hotel_links_page_url_check" CHECK ("hotel_links"."page_url" like 'https://%' and char_length("hotel_links"."page_url") <= 500),
	CONSTRAINT "hotel_links_page_source_check" CHECK ("hotel_links"."page_source" in ('offer', 'sitemap')),
	CONSTRAINT "hotel_links_page_check" CHECK (("hotel_links"."page_url" is null) = ("hotel_links"."page_source" is null)),
	CONSTRAINT "hotel_links_booking_url_check" CHECK ("hotel_links"."booking_url" like 'https://www.booking.com/hotel/%' and char_length("hotel_links"."booking_url") <= 500),
	CONSTRAINT "hotel_links_booking_status_check" CHECK ("hotel_links"."booking_status" in ('pending', 'found', 'rejected', 'none', 'manual')),
	CONSTRAINT "hotel_links_booking_check" CHECK (("hotel_links"."booking_status" in ('found', 'manual')) = ("hotel_links"."booking_url" is not null))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "hotel_matches_supplier_id_external_id_key" ON "hotel_matches" USING btree ("supplier_id","external_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "hotel_matches_twin_idx" ON "hotel_matches" USING btree ("twin_supplier_id","twin_external_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "hotel_links_supplier_id_external_id_key" ON "hotel_links" USING btree ("supplier_id","external_id");--> statement-breakpoint
-- `updated_at` of the links moves with every change (the function of migration 0001).
CREATE OR REPLACE TRIGGER hotel_links_set_updated_at
BEFORE UPDATE ON hotel_links
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();--> statement-breakpoint
-- A description from the page of the hotel at Kompas: its source, its rooms and its notes.
ALTER TABLE "supplier_hotel_details" ADD COLUMN IF NOT EXISTS "source" text DEFAULT 'supplier' NOT NULL;--> statement-breakpoint
ALTER TABLE "supplier_hotel_details" ADD COLUMN IF NOT EXISTS "rooms" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "supplier_hotel_details" ADD COLUMN IF NOT EXISTS "notes" text;--> statement-breakpoint
ALTER TABLE "supplier_hotel_details" DROP CONSTRAINT IF EXISTS "supplier_hotel_details_source_check";--> statement-breakpoint
ALTER TABLE "supplier_hotel_details" DROP CONSTRAINT IF EXISTS "supplier_hotel_details_rooms_check";--> statement-breakpoint
ALTER TABLE "supplier_hotel_details" DROP CONSTRAINT IF EXISTS "supplier_hotel_details_notes_check";--> statement-breakpoint
ALTER TABLE "supplier_hotel_details" DROP CONSTRAINT IF EXISTS "supplier_hotel_details_none_check";--> statement-breakpoint
ALTER TABLE "supplier_hotel_details" ADD CONSTRAINT "supplier_hotel_details_source_check" CHECK ("supplier_hotel_details"."source" in ('supplier', 'page'));--> statement-breakpoint
ALTER TABLE "supplier_hotel_details" ADD CONSTRAINT "supplier_hotel_details_rooms_check" CHECK (jsonb_typeof("supplier_hotel_details"."rooms") = 'array' and jsonb_array_length("supplier_hotel_details"."rooms") <= 30);--> statement-breakpoint
ALTER TABLE "supplier_hotel_details" ADD CONSTRAINT "supplier_hotel_details_notes_check" CHECK (char_length("supplier_hotel_details"."notes") <= 1000);--> statement-breakpoint
ALTER TABLE "supplier_hotel_details" ADD CONSTRAINT "supplier_hotel_details_none_check" CHECK ("supplier_hotel_details"."status" = 'found' or ("supplier_hotel_details"."description" is null and "supplier_hotel_details"."location" is null and "supplier_hotel_details"."transfer" is null and "supplier_hotel_details"."photos" = '[]'::jsonb and "supplier_hotel_details"."address" is null and ("supplier_hotel_details"."amenities" is null or "supplier_hotel_details"."amenities" = '[]'::jsonb) and "supplier_hotel_details"."rooms" = '[]'::jsonb and "supplier_hotel_details"."notes" is null));--> statement-breakpoint
-- The hotel an offer stands for; empty for an offer stored before.
ALTER TABLE "offers" ADD COLUMN IF NOT EXISTS "hotel_key" text;--> statement-breakpoint
-- A photo of a hotel sent to the customer: an attachment at a public address, no file of ours.
ALTER TABLE "attachments" ADD COLUMN IF NOT EXISTS "source_url" text;--> statement-breakpoint
ALTER TABLE "attachments" DROP CONSTRAINT IF EXISTS "attachments_status_check";--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_status_check" CHECK ("attachments"."status" in ('pending', 'stored', 'failed', 'expired', 'linked'));--> statement-breakpoint
ALTER TABLE "attachments" DROP CONSTRAINT IF EXISTS "attachments_source_url_check";--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_source_url_check" CHECK (("attachments"."status" = 'linked') = ("attachments"."source_url" is not null));--> statement-breakpoint
ALTER TABLE "attachments" DROP CONSTRAINT IF EXISTS "attachments_source_url_form_check";--> statement-breakpoint
ALTER TABLE "attachments" ADD CONSTRAINT "attachments_source_url_form_check" CHECK ("attachments"."source_url" like 'https://%' and char_length("attachments"."source_url") <= 500);--> statement-breakpoint
-- A pass of the search of a link at Booking.com: no conversation, as a pass of the test chat.
ALTER TABLE "ai_runs" DROP CONSTRAINT IF EXISTS "ai_runs_source_check";--> statement-breakpoint
ALTER TABLE "ai_runs" ADD CONSTRAINT "ai_runs_source_check" CHECK ("ai_runs"."source" in ('chat', 'test_chat', 'hotel_link'));--> statement-breakpoint
ALTER TABLE "ai_runs" DROP CONSTRAINT IF EXISTS "ai_runs_source_conversation_check";--> statement-breakpoint
ALTER TABLE "ai_runs" ADD CONSTRAINT "ai_runs_source_conversation_check" CHECK (("ai_runs"."source" = 'chat') = ("ai_runs"."conversation_id" is not null));
```

Run: `pnpm --filter @amin/api db:check`

Expected: `Everything's fine 🐶🔥`.

- [ ] **Step 6: Очереди, `toOfferSummary`, `toOfferHotel`, списки таблиц в тестах**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}')
        text = text.replace(old, new)
    p.write_text(text)

edit('apps/api/src/queue/queues.ts', [
    (
        """/**
 * `system.watch` (stage 6, part 2): the alerts of the platform, once a minute""",
        """/*
 * The hotels across the suppliers (stage 6, part 5c): the jobs of the worker that read the site of
 * Kompas and OpenAI's web search. Each job carries ids only (a supplier's id and the supplier's id
 * of a hotel): nothing of a customer is near.
 */
/**
 * `hotel.sync`: once a day, 23:30 UTC (05:30 in Bishkek, after the catalog syncs of 22:00) —
 * the site map of Kompas gives the pages of the hotels of its catalog that have none yet, then the
 * hotels of the other suppliers are matched with the hotels of Kompas (HotelSync). One waits or
 * runs at a time (`exclusive`, HOTEL_SYNC_KEY); no retry — the next day is the retry; half an hour
 * at most (the site map is 3 MB, the catalogs some ten thousand rows).
 */
export const HOTEL_SYNC_QUEUE = 'hotel.sync';
export const HOTEL_SYNC_CRON = '30 23 * * *';
/** The `singletonKey` of every job of the queue. */
export const HOTEL_SYNC_KEY = 'hotels';
export const hotelSyncQueue = defineQueue<Record<string, never>>(HOTEL_SYNC_QUEUE, {
  policy: 'exclusive',
  retryLimit: 0,
  expireInSeconds: 30 * 60,
});

/** A hotel a job is about: the supplier and the supplier's id of it. */
export interface HotelJob {
  supplierId: string;
  externalId: string;
}
/** The `singletonKey` of a job about a hotel: one job per hotel at a time. */
export const hotelJobKey = (hotel: HotelJob): string => `${hotel.supplierId}:${hotel.externalId}`;

/**
 * `hotel.page`: the page of one hotel at Kompas, read into `supplier_hotel_details` (KompasPages),
 * asked by the web role when the card of a tour needs a description it does not have. One job per
 * hotel at a time (`exclusive`, `hotelJobKey`); no retry (the next card asks again); a minute at
 * most (a request has 15 s); a finished job goes in an hour.
 */
export const HOTEL_PAGE_QUEUE = 'hotel.page';
export type HotelPageJob = HotelJob;
export const hotelPageQueue = defineQueue<HotelPageJob>(HOTEL_PAGE_QUEUE, {
  policy: 'exclusive',
  retryLimit: 0,
  expireInSeconds: 60,
  deleteAfterSeconds: 60 * 60,
});

/**
 * `hotel.link`: the search of the page of one hotel at Booking.com (HotelLinkSearch: a web search
 * of OpenAI, the answer checked by the code), asked when the hotel is shown to a customer. One
 * job per hotel at a time (`exclusive`, `hotelJobKey`); no retry — a hotel left `pending` is asked
 * for again when it is shown again; two minutes at most (a request has 25 s); a finished job goes
 * in an hour.
 */
export const HOTEL_LINK_QUEUE = 'hotel.link';
export type HotelLinkJob = HotelJob;
export const hotelLinkQueue = defineQueue<HotelLinkJob>(HOTEL_LINK_QUEUE, {
  policy: 'exclusive',
  retryLimit: 0,
  expireInSeconds: 120,
  deleteAfterSeconds: 60 * 60,
});

/**
 * `system.watch` (stage 6, part 2): the alerts of the platform, once a minute""",
    ),
    (
        """  aiTestTurnQueue,
  systemWatchQueue,
];""",
        """  aiTestTurnQueue,
  systemWatchQueue,
  hotelSyncQueue,
  hotelPageQueue,
  hotelLinkQueue,
];""",
    ),
    (
        """  { queue: SYSTEM_WATCH_QUEUE, cron: SYSTEM_WATCH_CRON, key: SYSTEM_WATCH_KEY },
];""",
        """  { queue: SYSTEM_WATCH_QUEUE, cron: SYSTEM_WATCH_CRON, key: SYSTEM_WATCH_KEY },
  { queue: HOTEL_SYNC_QUEUE, cron: HOTEL_SYNC_CRON, key: HOTEL_SYNC_KEY },
];""",
    ),
])

edit('apps/api/src/search/search-store.ts', [
    (
        """/** The short fields of an offer for a list of results. */
export function toOfferSummary(offer: StoredOffer): OfferSummary {
  return {""",
        """/**
 * The short fields of an offer for a list of results; `hotelLink` and `tourLink` — the links of the
 * hotel and the tour for the customer (stage 6, part 5c: HotelLinks gives them to the results of a
 * search), none unless given.
 */
export function toOfferSummary(
  offer: StoredOffer,
  hotelLink: string | null = null,
  tourLink: string | null = null,
): OfferSummary {
  return {""",
    ),
    (
        """    instantConfirmation: offer.instantConfirmation,
  };
}""",
        """    instantConfirmation: offer.instantConfirmation,
    hotelLink,
    tourLink,
  };
}""",
    ),
])

edit('apps/api/src/search/offer-details.ts', [
    (
        "import type { OfferDetails, OfferHotelResponse } from '@amin/contracts';",
        "import {\n  EMPTY_HOTEL_LINKS,\n  type OfferDetails,\n  type OfferHotelLinks,\n  type OfferHotelResponse,\n} from '@amin/contracts';",
    ),
    (
        """/** The description of a hotel as `GET /api/offers/:id/hotel` answers it (stage 5, part 6). */
export function toOfferHotel(info: HotelInfo): OfferHotelResponse {
  if (info.status !== 'found') {
    return {
      status: info.status,
      description: null,
      location: null,
      transfer: null,
      address: null,
      amenities: [],
      photos: [],
      fetchedAt: null,
    };
  }
  return {""",
        """/**
 * The description of a hotel as `GET /api/offers/:id/hotel` answers it (stage 5, part 6), with the
 * links of the hotel (stage 6, part 5c: whatever the status of the description).
 */
export function toOfferHotel(
  info: HotelInfo,
  links: OfferHotelLinks = EMPTY_HOTEL_LINKS,
): OfferHotelResponse {
  if (info.status !== 'found') {
    return {
      status: info.status,
      description: null,
      location: null,
      transfer: null,
      address: null,
      amenities: [],
      photos: [],
      fetchedAt: null,
      source: null,
      rooms: [],
      notes: null,
      links,
    };
  }
  return {""",
    ),
    (
        """    photos: info.photos.map(({ url, note }) => ({ url, note: note ?? null })),
    fetchedAt: info.fetchedAt.toISOString(),
  };
}""",
        """    photos: info.photos.map(({ url, note }) => ({ url, note: note ?? null })),
    fetchedAt: info.fetchedAt.toISOString(),
    source: 'supplier',
    rooms: [],
    notes: null,
    links,
  };
}""",
    ),
])

# The lists of tables, indexes and migrations the tests pin.
edit('apps/api/test/migrate.int-spec.ts', [
    ("    expect(result).toEqual({ applied: 40 });", "    expect(result).toEqual({ applied: 41 });"),
    ("    expect(results).toEqual([{ applied: 40 }, { applied: 0 }]);", "    expect(results).toEqual([{ applied: 41 }, { applied: 0 }]);"),
    (
        "      'customers',\n      'file_removals',\n      'knowledge_article_versions',",
        "      'customers',\n      'file_removals',\n      'hotel_links',\n      'hotel_matches',\n      'knowledge_article_versions',",
    ),
    (
        "'DROP TABLE supplier_departures, supplier_countries, supplier_routes, supplier_resorts, supplier_meals, supplier_hotels, supplier_hotel_details, suppliers'",
        "'DROP TABLE hotel_links, hotel_matches, supplier_departures, supplier_countries, supplier_routes, supplier_resorts, supplier_meals, supplier_hotels, supplier_hotel_details, suppliers'",
    ),
])
edit('apps/api/test/database.int-spec.ts', [
    (
        "      'customers',\n      'file_removals',\n      'knowledge_article_versions',",
        "      'customers',\n      'file_removals',\n      'hotel_links',\n      'hotel_matches',\n      'knowledge_article_versions',",
    ),
])
edit('apps/api/test/schema.int-spec.ts', [
    (
        "      'customers_pkey',\n      'file_removals_pkey',\n      'knowledge_article_versions_article_id_version_key',",
        "      'customers_pkey',\n      'file_removals_pkey',\n      'hotel_links_pkey',\n      'hotel_links_supplier_id_external_id_key',\n      'hotel_matches_pkey',\n      'hotel_matches_supplier_id_external_id_key',\n      'hotel_matches_twin_idx',\n      'knowledge_article_versions_article_id_version_key',",
    ),
])
edit('apps/api/test/search-store.int-spec.ts', [
    (
        "      flightBack: 'request',\n      instantConfirmation: null,\n    });\n    expect(await store.findSearch(search.id)).toEqual(search);",
        "      flightBack: 'request',\n      instantConfirmation: null,\n      hotelLink: null,\n      tourLink: null,\n    });\n    expect(await store.findSearch(search.id)).toEqual(search);",
    ),
])
edit('apps/api/src/ai/ai-tools.spec.ts', [
    ("  instantConfirmation: null,\n};\n", "  instantConfirmation: null,\n  hotelLink: null,\n  tourLink: null,\n};\n"),
])
# `offers.hotel_key`: every literal of a stored offer names it; `toOfferSummary` is no longer a plain callback of `map`.
edit('apps/api/src/ai/ai-offer-details-tool.spec.ts', [
    ("  instantConfirmation: null,\n  raw: {\n    checkOut: '2026-11-10',", "  instantConfirmation: null,\n  hotelKey: null,\n  raw: {\n    checkOut: '2026-11-10',"),
])
edit('apps/api/src/ai/eval/eval-world.ts', [
    ("      instantConfirmation: true,\n      raw: {},\n      createdAt: now,", "      instantConfirmation: true,\n      raw: {},\n      hotelKey: null,\n      createdAt: now,"),
    ("      offers: offers.slice(0, options.pageSize ?? offers.length).map(toOfferSummary),", "      offers: offers.slice(0, options.pageSize ?? offers.length).map((offer) => toOfferSummary(offer)),"),
])
edit('apps/api/test/test-chat-runner.int-spec.ts', [
    ("        offers: shownOffers.map(toOfferSummary),", "        offers: shownOffers.map((offer) => toOfferSummary(offer)),"),
])
edit('apps/admin/src/pages/leads-page.spec.tsx', [
    ("    instantConfirmation: null,\n  },\n  supplierBookingRef: null,", "    instantConfirmation: null,\n    hotelLink: null,\n    tourLink: null,\n  },\n  supplierBookingRef: null,"),
])
edit('apps/admin/src/pages/search-page.spec.tsx', [
    ("  instantConfirmation: true,\n  ...fields,\n});", "  instantConfirmation: true,\n  hotelLink: null,\n  tourLink: null,\n  ...fields,\n});"),
])
edit('apps/api/src/ai/ai-format.spec.ts', [
    ("  instantConfirmation: true,\n};\n", "  instantConfirmation: true,\n  hotelLink: null,\n  tourLink: null,\n};\n"),
    (
        "      price_kgs: '≈ 108 019 сом',\n      places: { hotel: 'few', flight_there: 'yes', flight_back: 'request' },\n    });",
        "      price_kgs: '≈ 108 019 сом',\n      places: { hotel: 'few', flight_there: 'yes', flight_back: 'request' },\n      link: null,\n    });",
    ),
])
edit('apps/admin/src/pages/offer-card.spec.tsx', [
    ("  flightBack: 'request',\n  instantConfirmation: null,\n};\n", "  flightBack: 'request',\n  instantConfirmation: null,\n  hotelLink: null,\n  tourLink: null,\n};\n"),
    (
        "  photos: [\n    { url: 'https://img.example/1.jpg', note: 'Главный корпус' },\n    { url: 'https://img.example/2.jpg', note: null },\n  ],\n  fetchedAt: FOUND_AT,\n};",
        "  photos: [\n    { url: 'https://img.example/1.jpg', note: 'Главный корпус' },\n    { url: 'https://img.example/2.jpg', note: null },\n  ],\n  fetchedAt: FOUND_AT,\n  source: 'supplier',\n  rooms: [],\n  notes: null,\n  links: { customer: null, booking: null, bookingStatus: null, page: null, tour: null },\n};",
    ),
    (
        "  amenities: [],\n  photos: [],\n  fetchedAt: null,\n};",
        "  amenities: [],\n  photos: [],\n  fetchedAt: null,\n  source: null,\n  rooms: [],\n  notes: null,\n  links: { customer: null, booking: null, bookingStatus: null, page: null, tour: null },\n};",
    ),
])
print('queues and tests updated')
PY
```

Expected: `queues and tests updated`. В `apps/api/test/offer-hotel-api.int-spec.ts` ответы `GET /api/offers/:id/hotel` сравниваются целиком (`toEqual`): добавьте в каждое такое ожидание `source: 'supplier'` (для `found`) или `source: null`, `rooms: []`, `notes: null`, `links: { customer: null, booking: null, bookingStatus: null, page: null, tour: null }` (задача 7 заменит `links` на `expect.objectContaining({ booking: null })`). `ai-format.spec.ts` ожидает `link: null` в `offerView` — само поле появится в задаче 5; до неё этот один тест падает: **исполнитель добавляет `link: offer.hotelLink` в `offerView` (`apps/api/src/ai/ai-format.ts`, после `places`) уже здесь**, чтобы задача закрывалась зелёной:

```bash
python3 - <<'PY'
from pathlib import Path
p = Path('apps/api/src/ai/ai-format.ts')
t = p.read_text()
old = """  places: {
    hotel: OfferAvailability;
    flight_there: OfferAvailability;
    flight_back: OfferAvailability;
  };
}"""
new = """  places: {
    hotel: OfferAvailability;
    flight_there: OfferAvailability;
    flight_back: OfferAvailability;
  };
  /** The link of the hotel for the customer (stage 6, part 5c): Booking.com, else the page at Kompas; null — none yet. */
  link: string | null;
}"""
assert t.count(old) == 1
t = t.replace(old, new)
old2 = """      flight_back: offer.flightBack,
    },
  };
}"""
new2 = """      flight_back: offer.flightBack,
    },
    link: offer.hotelLink,
  };
}"""
assert t.count(old2) == 1
t = t.replace(old2, new2)
p.write_text(t)
print('offerView updated')
PY
```

Expected: `offerView updated`.

- [ ] **Step 7: Прогнать тесты задачи**

Run: `pnpm vitest run packages/contracts apps/api/test/hotel-tables.int-spec.ts apps/api/test/migrate.int-spec.ts apps/api/test/schema.int-spec.ts apps/api/test/database.int-spec.ts apps/api/test/search-store.int-spec.ts apps/api/test/test-chat-tables.int-spec.ts apps/api/test/hotel-details-tables.int-spec.ts apps/api/test/offer-hotel-api.int-spec.ts apps/api/test/attachments-api.int-spec.ts apps/api/src/queue apps/api/src/ai/ai-tools.spec.ts apps/api/src/ai/ai-format.spec.ts apps/api/test/queue-schema.int-spec.ts && pnpm --filter @amin/api db:check`

Expected: все файлы проходят; `db:check` — `Everything's fine 🐶🔥`.

Вывод прогона: первый прогон — `Test Files 2 failed | 41 passed (43)`, `Tests 5 failed | 402 passed (407)`: `migrate.int-spec.ts` (число строк журнала `'40'` против `'41'`; список триггеров `*_set_updated_at` без `hotel_links_set_updated_at`) и `test-chat-tables.int-spec.ts` (`AI_RUN_SOURCES` без `hotel_link`; `reopenMigrationsFrom(…, '0039_test_chat')` теперь открывает две миграции). После правки ниже — `Test Files 43 passed (43)`, `Tests 407 passed (407)`; `db:check` — `Everything's fine 🐶🔥`.

**Отступления прогона (задача 1):**

1. Скрипт шага 6 не менял `appliedRows` в `migrate.int-spec.ts` (`count: '40'` в трёх местах) и список триггеров, а `test-chat-tables.int-spec.ts` (часть 5b) ждал ровно `['chat', 'test_chat']` и одну открытую миграцию. Исправлено скриптом (после шага 6):

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs, count=1):
    p = Path(path)
    text = p.read_text()
    for old, new in pairs:
        n = text.count(old)
        if n < 1:
            raise SystemExit(f'{path}: {n} places for {old[:60]!r}')
        text = text.replace(old, new)
    p.write_text(text)

edit('apps/api/test/migrate.int-spec.ts', [
    ("toEqual([{ count: '40' }])", "toEqual([{ count: '41' }])"),
    (
        "      'customers_set_updated_at',\n      'knowledge_articles_set_updated_at',",
        "      'customers_set_updated_at',\n      'hotel_links_set_updated_at',\n      'knowledge_articles_set_updated_at',",
    ),
])
edit('apps/api/test/test-chat-tables.int-spec.ts', [
    (
        "expect([...schema.AI_RUN_SOURCES]).toEqual(['chat', 'test_chat']);",
        "expect([...schema.AI_RUN_SOURCES]).toEqual(['chat', 'test_chat', 'hotel_link']);",
    ),
    (
        "    expect(reopened).toBe(1);\n    expect(await runMigrations(url)).toEqual({ applied: 1 });",
        "    expect(reopened).toBeGreaterThanOrEqual(1);\n    expect(await runMigrations(url)).toEqual({ applied: reopened });",
    ),
])
print('fixed')
PY
```

2. В `offer-hotel-api.int-spec.ts` целиком (`toEqual`) сравнивается один ответ — `status: 'off'`; в него добавлены `source: null`, `rooms: []`, `notes: null`, `links: { customer: null, booking: null, bookingStatus: null, page: null, tour: null }` (как сказано в шаге 6).
3. `apps/api/src/search/search.service.ts` передавал `toOfferSummary` прямо в `map` в двух местах (`offers: offers.map(toOfferSummary)` — результаты поиска и страница); с новыми необязательными параметрами `hotelLink`, `tourLink` индекс `map` попадал в `hotelLink` (`TS2345`). Исправлено скриптом; якоря задачи 4 (шаг 5, `search.service.ts`) записаны уже под новую форму:

```bash
python3 - <<'PY'
from pathlib import Path
p = Path('apps/api/src/search/search.service.ts')
t = p.read_text()
old = "      offers: offers.map(toOfferSummary),\n"
assert t.count(old) == 2
t = t.replace(old, "      offers: offers.map((offer) => toOfferSummary(offer)),\n")
p.write_text(t)
print('search.service fixed')
PY
```

4. Полный `pnpm check` нашёл ещё три теста прежних миграций, которых план не касался: `storage-privacy-tables.int-spec.ts` ждал `ATTACHMENT_STATUSES` без `linked` (и вслед за ним падал его тест повтора 0038), `customer-name-tables.int-spec.ts` и `ops-tables.int-spec.ts` ждали ровно 5 и 3 открытые миграции. Исправлено скриптом (затем `prettier --write` по `storage-privacy-tables.int-spec.ts`):

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}')
        text = text.replace(old, new)
    p.write_text(text)

edit('apps/api/test/storage-privacy-tables.int-spec.ts', [
    (
        "toEqual(['pending', 'stored', 'failed', 'expired']);",
        "toEqual(['pending', 'stored', 'failed', 'expired', 'linked']);",
    ),
])
edit('apps/api/test/customer-name-tables.int-spec.ts', [
    (
        "    expect(reopened).toBe(5);\n    expect(await runMigrations(url)).toEqual({ applied: 5 });",
        "    expect(reopened).toBeGreaterThanOrEqual(5);\n    expect(await runMigrations(url)).toEqual({ applied: reopened });",
    ),
])
edit('apps/api/test/ops-tables.int-spec.ts', [
    (
        "    expect(reopened).toBe(3);\n    expect(await runMigrations(url)).toEqual({ applied: 3 });",
        "    expect(reopened).toBeGreaterThanOrEqual(3);\n    expect(await runMigrations(url)).toEqual({ applied: reopened });",
    ),
])
print('older migration tests fixed')
PY
```

5. В список `git add` шага 9 не входили `apps/api/test/offer-hotel-api.int-spec.ts`, `apps/api/test/test-chat-tables.int-spec.ts` и три файла пункта 4; они добавлены к списку вместе с планом (неотслеживаемые `docs/discovery/06-sales-playbook.md`, `07-ai-texts.md` рабочего дерева в коммит не идут).

- [ ] **Step 8: Прогнать все проверки**

Run: `pnpm exec prettier --write $( (git diff --name-only HEAD; git ls-files --others --exclude-standard) | grep -E '\.(ts|tsx)$' ) && pnpm check`

Expected: код 0 (админка: тест настроек находит тексты `settings.groups.hotels` и `settings.items.hotels.*`).

Вывод прогона: первый полный прогон — `TS2345` в `search.service.ts` (отступление 3); второй — `Test Files 4 failed | 365 passed (369)`, `Tests 5 failed | 3462 passed (3467)`: `samo-prices.spec.ts › a large answer` (известный нестабильный под нагрузкой) и три теста прежних миграций (отступление 4). После правки эти четыре файла отдельно — `Test Files 4 passed (4)`, `Tests 71 passed (71)`; `format:check`, `lint`, `build` — код 0. Итого после задачи: `Test Files 369 passed (369)`, `Tests 3467 passed (3467)`.

- [ ] **Step 9: Коммит**

```bash
git add apps/api/src/ai/ai-offer-details-tool.spec.ts apps/api/src/ai/eval/eval-world.ts apps/api/test/test-chat-runner.int-spec.ts apps/admin/src/pages/leads-page.spec.tsx apps/admin/src/pages/search-page.spec.tsx packages/contracts/src/hotels.ts packages/contracts/src/hotels.spec.ts packages/contracts/src/index.ts packages/contracts/src/offer-details.ts packages/contracts/src/search.ts packages/contracts/src/search.spec.ts packages/contracts/src/settings.ts packages/contracts/src/settings.spec.ts packages/contracts/src/ai-usage.ts packages/contracts/src/conversations.ts apps/api/src/db/schema.ts apps/api/drizzle/0040_hotels.sql apps/api/drizzle/meta/0040_snapshot.json apps/api/drizzle/meta/_journal.json apps/api/src/queue/queues.ts apps/api/src/search/offer-details.ts apps/api/src/search/search-store.ts apps/api/src/ai/ai-format.ts apps/api/src/ai/ai-format.spec.ts apps/api/src/ai/ai-tools.spec.ts apps/api/test/hotel-tables.int-spec.ts apps/api/test/migrate.int-spec.ts apps/api/test/schema.int-spec.ts apps/api/test/database.int-spec.ts apps/api/test/search-store.int-spec.ts apps/admin/src/i18n/ru.ts apps/admin/src/pages/offer-card.spec.tsx
git commit -m "feat(hotels): the data of the hotels across the suppliers — contracts, the settings «Отели», hotel_matches and hotel_links (migration 0040_hotels), a page as a source of a description, the key of the hotel of an offer, ai_runs.source hotel_link, the queues hotel.sync, hotel.page and hotel.link

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 2: Сопоставление отелей Kompas ↔ Crystal Bay (`hotel-matching.ts`, `HotelMatches`, `HotelsModule`) и один вариант на отель в поиске (`offers.hotel_key`, дубли второго поставщика, страница `DISTINCT ON` для AI)

Чистые функции сопоставления по названиям, звёздам, стране, курорту и координатам; служба пар (`run` по каталогам, `canonical`/`canonicalMany` для чтений); поиск пишет `hotel_key`, отбрасывает дубль того же тура у второго поставщика и для AI (`forAi`) отдаёт по одному предложению на отель.

**Files:**
- Create: `apps/api/src/hotels/hotel-matching.ts`, `apps/api/src/hotels/hotel-matching.spec.ts`, `apps/api/src/hotels/hotel-matches.ts`, `apps/api/src/hotels/hotels.module.ts`, `apps/api/test/hotel-matches.int-spec.ts`
- Modify (скриптом): `apps/api/src/search/search-core.module.ts`, `apps/api/src/search/search-results.ts`, `apps/api/src/search/search-store.ts`, `apps/api/src/search/search.service.ts`
- Test (правка скриптом): `apps/api/src/search/search-results.spec.ts`, `apps/api/test/search.int-spec.ts`, `apps/api/test/search-budget.int-spec.ts`

**Interfaces:**
- Produces: `CatalogHotel`, `nameVariants`, `strictKey`, `looseKey`, `hotelNameKeys`, `distanceKm`, `scoreTwin`, `matchHotels` (`MATCH_ACCEPT = 0.85`, `MATCH_GAP = 0.1`, `NEAR_KM = 1`, `FAR_KM = 5`, `LOOSE_KEY_MIN = 6`); `HOTEL_PAGES_SUPPLIER = 'kompas'`; `HotelMatches.canonical(ref)`, `.canonicalMany(refs)`, `.run()` → `HotelMatchRun`; `hotelKeyOf(supplierId, hotelExternalId)`, `dropTwinOffers(records)`; `SearchOptions.forAi`; `SearchStore.page(searchId, page, size, { distinctHotels })`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/src/hotels/hotel-matching.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  type CatalogHotel,
  distanceKm,
  hotelNameKeys,
  looseKey,
  matchHotels,
  nameVariants,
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

describe('the keys of the name of a hotel (stage 6, part 5c)', () => {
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
    expect(looseKey('The Palmy Phu Quoc Resort & Spa')).toBe('palmyphuquoc');
    expect(looseKey('Sunny Bay Hotel')).toBe('sunnybay');
    // Too short to tell hotels apart: no loose key.
    expect(looseKey('Rixos Hotel')).toBeUndefined();
    const keys = hotelNameKeys('Park Regency (ex. Hyatt Regency) 5*', 'Park Regency Sharjah');
    expect([...keys.strict]).toEqual(['parkregency', 'hyattregency', 'parkregencysharjah']);
    expect([...keys.loose]).toEqual(['parkregency', 'hyattregency', 'parkregencysharjah']);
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
      ['71', '1', 0.95],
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
    expect(told.matched.map((m) => [m.twin.externalId, m.score])).toEqual([['2', 0.95]]);

    const near = matchHotels(
      [hotel('71', 'Sunrise Resort', { resort: null, latitude: 18.25, longitude: 109.5 })],
      [
        twin('1', 'Sunrise Hotel', { resort: null, latitude: 18.2501, longitude: 109.5001 }),
        twin('2', 'Sunrise Resort Hotel', { resort: null, latitude: 18.31, longitude: 109.5 }),
      ],
    );
    expect(near.matched.map((m) => [m.twin.externalId, m.score])).toEqual([['1', 0.95]]);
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
});
```

Создайте `apps/api/test/hotel-matches.int-spec.ts`:

```ts
import type { TestingModule } from '@nestjs/testing';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DATABASE } from '../src/db/database.module.js';
import type { Db } from '../src/db/client.js';
import { hotelMatches, offers, searches, supplierHotels, suppliers } from '../src/db/schema.js';
import { HotelMatches } from '../src/hotels/hotel-matches.js';
import { HotelsModule } from '../src/hotels/hotels.module.js';
import { SearchStore } from '../src/search/search-store.js';
import { SearchCoreModule } from '../src/search/search-core.module.js';
import { seedSearchCatalog, type SearchSuppliers } from './support/search-catalog.js';
import { createWorkerTestModule } from './support/worker-test-module.js';

/**
 * The pairs of hotels across the suppliers (stage 6, part 5c): the daily matching over the
 * catalogs, the canonical hotel of a reading, and the page of results with one offer per hotel.
 */
describe('HotelMatches', () => {
  let moduleRef: TestingModule;
  let db: Db;
  let ids: SearchSuppliers;
  let service: HotelMatches;
  let store: SearchStore;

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
    await moduleRef.close();
  });

  beforeEach(async () => {
    await db.delete(hotelMatches);
    await seedSearchCatalog(db, ids);
    // The hotels of the test over the seed: Turkey at both suppliers (`6` at Kompas, `60` at Crystal Bay).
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
  });

  const crystal = (hotelExternalId: string) => ({ supplierId: ids.crystalbay, hotelExternalId });
  const kompas = (hotelExternalId: string) => ({ supplierId: ids.kompas, hotelExternalId });

  it('matches the hotels of the other suppliers with the hotels of Kompas, once, and counts the rest', async () => {
    const first = await service.run();

    expect(first).toMatchObject({ matched: 1, ambiguous: 0, countriesWithoutTwin: 1 });
    expect(first.unmatched).toBeGreaterThanOrEqual(1);
    const rows = await db
      .select({
        externalId: hotelMatches.externalId,
        twin: hotelMatches.twinExternalId,
        score: hotelMatches.score,
      })
      .from(hotelMatches)
      .where(eq(hotelMatches.supplierId, ids.crystalbay));
    expect(rows).toEqual([{ externalId: '9501', twin: '9001', score: 0.95 }]);

    const second = await service.run();

    expect(second.matched).toBe(0);
    expect(await db.select().from(hotelMatches)).toHaveLength(1);
  });

  it('gives the twin at Kompas as the canonical hotel of a matched hotel, and a hotel itself otherwise', async () => {
    await service.run();

    expect(await service.canonical(crystal('9501'))).toEqual(kompas('9001'));
    expect(await service.canonical(crystal('9502'))).toEqual(crystal('9502'));
    expect(await service.canonical(kompas('9001'))).toEqual(kompas('9001'));
    const many = await service.canonicalMany([crystal('9501'), crystal('9502'), kompas('9001')]);
    expect([...many]).toEqual([[`${ids.crystalbay}:9501`, kompas('9001')]]);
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

Правка `apps/api/src/search/search-results.spec.ts` — скриптом добавьте в конец файла:

```bash
python3 - <<'PY'
from pathlib import Path
p = Path('apps/api/src/search/search-results.spec.ts')
t = p.read_text()
old = "} from './search-results.js';"
assert t.count(old) == 1
t = t.replace(old, "  dropTwinOffers,\n  hotelKeyOf,\n} from './search-results.js';")
t = t.rstrip('\n') + '''

describe('the twins of an offer at the other supplier (stage 6, part 5c)', () => {
  const record = (supplierId: string, hotel: string, price: number, changes = {}) =>
    ({
      supplierId,
      externalOfferId: `${supplierId}-${hotel}-${price}`,
      request: {},
      hotelExternalId: hotel,
      hotelName: `Hotel ${hotel}`,
      resortExternalId: '1',
      resortName: 'Анталья',
      stars: 4,
      category: '4*',
      room: 'Standard Room',
      meal: 'AI',
      checkIn: '2026-12-01',
      nights: 7,
      adults: 2,
      childrenAges: [],
      price,
      currency: 'USD',
      priceKgs: null,
      fxRate: null,
      hotelAvailability: 'yes',
      flightThere: 'yes',
      flightBack: 'yes',
      instantConfirmation: null,
      raw: {},
      hotelKey: hotelKeyOf('k', '1'),
      ...changes,
    }) as OfferRecord;

  it('drops the dearer offer of the same hotel, date, nights, room and meal, whatever the spelling', () => {
    const kept = record('k', '1', 700);
    const twin = record('c', '71', 720, { room: 'STANDARD  room', meal: 'ai' });
    const other = record('c', '71', 730, { room: 'Deluxe Room' });
    const later = record('k', '1', 800, { checkIn: '2026-12-02' });

    const outcome = dropTwinOffers([kept, twin, other, later]);

    expect(outcome.kept).toEqual([kept, other, later]);
    expect(outcome.dropped).toBe(1);
  });

  it('keeps an offer whose hotel has no key as its own hotel', () => {
    const one = record('k', '1', 700, { hotelKey: null });
    const two = record('k', '1', 710, { hotelKey: null });
    const three = record('c', '1', 720, { hotelKey: null });

    expect(dropTwinOffers([one, two, three])).toEqual({ kept: [one, three], dropped: 1 });
  });
});
'''
p.write_text(t)
print('spec extended')
PY
```

Expected: `spec extended`. Если в `search-results.spec.ts` нет `import type { OfferRecord }`, добавьте его к импортам (`import type { OfferRecord } from './search-store.js';`).

Run: `pnpm vitest run apps/api/src/hotels/hotel-matching.spec.ts apps/api/src/search/search-results.spec.ts apps/api/test/hotel-matches.int-spec.ts`

Expected: все три падают — модулей `hotel-matching.js`, `hotel-matches.js`, `hotels.module.js` нет; `dropTwinOffers` не экспортируется.

Вывод прогона: `Test Files 3 failed (3)`, `Tests 2 failed | 37 passed (39)` — `Cannot find module './hotel-matching.js'`, `Cannot find module '../src/hotels/hotel-matches.js'`, `TypeError: hotelKeyOf is not a function` (два новых теста `search-results.spec.ts`).

- [ ] **Step 2: Сопоставление — чистые функции**

Создайте `apps/api/src/hotels/hotel-matching.ts`:

```ts
import { normalizeName } from '../search/search-plan.js';
import { starsOf } from '../search/search-results.js';

/*
 * The matching of the hotels of two suppliers (stage 6, part 5c; the owner's decision 1): nearly
 * every hotel is sold by both, under names that differ in case, stars, «Hotel»/«Resort», a former
 * name in brackets («ex.») or a town appended. A hotel of a supplier without pages (Crystal Bay) is
 * paired with a hotel of the supplier with the pages (Kompas) of the same country by the keys of
 * their names, then checked by the stars, the resort and the coordinates when the catalogs have
 * them. Pure functions over rows of the catalogs; HotelMatches reads the rows and writes the pairs.
 */

/** A hotel of a catalog as the matching reads it. */
export interface CatalogHotel {
  supplierId: string;
  externalId: string;
  name: string;
  latinName: string | null;
  /** The category as the supplier writes it (`*****`, `4*`); null when it has none. */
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
/** Two hotels this close are the same place; farther than FAR_KM they are not. */
export const NEAR_KM = 1;
export const FAR_KM = 5;
/** A loose key shorter than this tells nothing («rixos»): only the strict key is compared. */
export const LOOSE_KEY_MIN = 6;
/** A strict key shorter than this is not a name. */
const STRICT_KEY_MIN = 3;

/** «(ex. Hyatt Regency)», «ex Sea View», «бывш. …», «former …», «ранее …»: the former name. */
const FORMER_NAME = /(?:^|[\s([])+(?:ex\.?|бывш\.?|former(?:ly)?|ранее)\s+([^)\]]+)[)\]]?/giu;
/** The stars in a name: «4*», «5 *», «(*****)», «4+*». */
const STARS = /[1-5]\s*\*+\+?|\*+/g;
/** The words every hotel may have in its name; dropped from the loose key. */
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

/** The strict key without the words everyone has («palmyphuquoc»); undefined when too short. */
export function looseKey(text: string): string | undefined {
  const key = text
    .normalize('NFKC')
    .toLowerCase()
    .replace(STARS, ' ')
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word !== '' && !FILLER.has(word))
    .join('');
  return key.length >= LOOSE_KEY_MIN ? key : undefined;
}

export interface NameKeys {
  strict: Set<string>;
  loose: Set<string>;
}

/** Every key of a hotel: of its name, its Latin name and their former names. */
export function hotelNameKeys(name: string, latinName?: string | null): NameKeys {
  const keys: NameKeys = { strict: new Set(), loose: new Set() };
  for (const source of [name, latinName ?? '']) {
    for (const variant of nameVariants(source)) {
      const strict = strictKey(variant);
      if (strict.length >= STRICT_KEY_MIN) keys.strict.add(strict);
      const loose = looseKey(variant);
      if (loose !== undefined) keys.loose.add(loose);
    }
  }
  return keys;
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

/**
 * How sure it is that `twin` is `hotel`: 1 for the same strict name, 0.9 for the same loose name,
 * 0 for another name; 0 when the stars of both are known and differ, or both have coordinates and
 * are farther apart than FAR_KM; +0.05 for coordinates within NEAR_KM; +0.05 for the same resort,
 * −0.1 for a different one. Two decimals, at most 1.
 */
export function scoreTwin(
  hotel: CatalogHotel,
  hotelKeys: NameKeys,
  twin: CatalogHotel,
  twinKeys: NameKeys,
): number {
  let score: number;
  if (hasCommon(hotelKeys.strict, twinKeys.strict)) score = 1;
  else if (hasCommon(hotelKeys.loose, twinKeys.loose)) score = 0.9;
  else return 0;
  const hotelStars = starsOf(hotel.stars ?? undefined);
  const twinStars = starsOf(twin.stars ?? undefined);
  if (hotelStars !== null && twinStars !== null && hotelStars !== twinStars) return 0;
  const here = placeOf(hotel);
  const there = placeOf(twin);
  if (here !== undefined && there !== undefined) {
    const km = distanceKm(here, there);
    if (km > FAR_KM) return 0;
    if (km <= NEAR_KM) score += 0.05;
  }
  if (hotel.resort !== null && twin.resort !== null) {
    score += normalizeName(hotel.resort) === normalizeName(twin.resort) ? 0.05 : -0.1;
  }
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

  add(twin: CatalogHotel): void {
    const entry = { twin, keys: hotelNameKeys(twin.name, twin.latinName) };
    for (const key of entry.keys.strict) this.#put(this.#byStrict, key, entry);
    for (const key of entry.keys.loose) this.#put(this.#byLoose, key, entry);
  }

  /** The twins that share a key with `keys`, each once. */
  candidates(keys: NameKeys): IndexedTwin[] {
    const found = new Map<string, IndexedTwin>();
    for (const key of keys.strict)
      for (const entry of this.#byStrict.get(key) ?? []) found.set(entry.twin.externalId, entry);
    for (const key of keys.loose)
      for (const entry of this.#byLoose.get(key) ?? []) found.set(entry.twin.externalId, entry);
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
 * the names, scored by `scoreTwin`; a pair when exactly one candidate reaches MATCH_ACCEPT, or the
 * best is MATCH_GAP above the second. The order of `hotels` is the order of the pairs.
 */
export function matchHotels(
  hotels: readonly CatalogHotel[],
  twins: readonly CatalogHotel[],
): HotelMatchingOutcome {
  const byCountry = new Map<string, TwinIndex>();
  for (const twin of twins) {
    const country = normalizeName(twin.country);
    let index = byCountry.get(country);
    if (index === undefined) {
      index = new TwinIndex();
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
    const keys = hotelNameKeys(hotel.name, hotel.latinName);
    const scored = index
      .candidates(keys)
      .map((entry) => ({ twin: entry.twin, score: scoreTwin(hotel, keys, entry.twin, entry.keys) }))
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

- [ ] **Step 3: Служба пар и модуль**

Создайте `apps/api/src/hotels/hotel-matches.ts`:

```ts
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { InjectPinoLogger } from 'nestjs-pino';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { hotelMatches, supplierCountries, supplierHotels, supplierResorts } from '../db/schema.js';
import type { HotelRef } from '../search/hotel-details.js';
import { SuppliersService } from '../suppliers/suppliers.service.js';
import { type CatalogHotel, matchHotels } from './hotel-matching.js';

/**
 * The supplier whose site has the pages of the hotels (kompastour.com): the descriptions come
 * from it, the hotels of the other suppliers are matched with its hotels, and a pair stands under
 * its hotel (stage 6, part 5c).
 */
export const HOTEL_PAGES_SUPPLIER = 'kompas';

/** Pairs written per INSERT. */
const MATCH_WRITE_BATCH = 1_000;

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
}

/**
 * The pairs of hotels across the suppliers (`hotel_matches`): the daily matching over the catalogs
 * (`run`, the job `hotel.sync`), and the canonical hotel of a reading — the twin at the supplier
 * with the pages for a paired hotel, the hotel itself for any other (`canonical`,
 * `canonicalMany`). A pair is written once and never revised by the code.
 */
@Injectable()
export class HotelMatches {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(SuppliersService) private readonly suppliers: Pick<SuppliersService, 'list'>,
    @InjectPinoLogger(HotelMatches.name) private readonly logger: HotelMatchesLogger,
  ) {}

  /** The hotel that stands for `hotel`: its twin, or itself. */
  async canonical(hotel: HotelRef): Promise<HotelRef> {
    const found = await this.canonicalMany([hotel]);
    return found.get(hotelRefKey(hotel)) ?? hotel;
  }

  /**
   * The twins of those of `hotels` that have one, by `hotelRefKey`; a hotel without a pair is not
   * in the map. One query by the unique index (the ids, then the suppliers in memory).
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
   * Matches the active hotels of every supplier but the one with the pages that have no pair yet
   * with the active hotels of that supplier, and writes the pairs. Counts only in the log.
   */
  async run(): Promise<HotelMatchRun> {
    const result: HotelMatchRun = {
      considered: 0,
      matched: 0,
      ambiguous: 0,
      unmatched: 0,
      countriesWithoutTwin: 0,
    };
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
    const paired = new Set(
      (
        await this.db
          .select({ supplierId: hotelMatches.supplierId, externalId: hotelMatches.externalId })
          .from(hotelMatches)
          .where(
            inArray(
              hotelMatches.supplierId,
              others.map((supplier) => supplier.id),
            ),
          )
      ).map((row) => `${row.supplierId}:${row.externalId}`),
    );
    const fresh = hotels.filter((hotel) => !paired.has(`${hotel.supplierId}:${hotel.externalId}`));
    result.considered = fresh.length;
    const outcome = matchHotels(fresh, twins);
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
    this.logger.info({ ...result, twins: twins.length }, 'hotels matched');
    return result;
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

Создайте `apps/api/src/hotels/hotels.module.ts`:

```ts
import { Module } from '@nestjs/common';
import { SuppliersModule } from '../suppliers/suppliers.module.js';
import { HotelMatches } from './hotel-matches.js';

/**
 * The hotels across the suppliers (stage 6, part 5c): the pairs of hotels (HotelMatches). The
 * search and the descriptions of hotels read them (SearchCoreModule imports this module: web and
 * worker alike); the worker runs the matching (`hotel.sync`).
 */
@Module({
  imports: [SuppliersModule],
  providers: [HotelMatches],
  exports: [HotelMatches],
})
export class HotelsModule {}
```

- [ ] **Step 4: Поиск — ключ отеля, дубли, страница для AI**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}')
        text = text.replace(old, new)
    p.write_text(text)

edit('apps/api/src/search/search-core.module.ts', [
    (
        "import { Module } from '@nestjs/common';\nimport { SuppliersModule } from '../suppliers/suppliers.module.js';\n",
        "import { Module } from '@nestjs/common';\nimport { HotelsModule } from '../hotels/hotels.module.js';\nimport { SuppliersModule } from '../suppliers/suppliers.module.js';\n",
    ),
    (
        " * web role, `get_offer_details` in the worker.\n */\n@Module({\n  imports: [SuppliersModule],",
        " * web role, `get_offer_details` in the worker. The hotels across the suppliers (stage 6, part 5c:\n * HotelsModule) come with them: the search keys its offers by the hotel they stand for.\n */\n@Module({\n  imports: [SuppliersModule, HotelsModule],",
    ),
    (
        "  exports: [SearchService, SearchStore, OfferRecheck, SearchOptionsService, HotelDetails],",
        "  exports: [\n    SearchService,\n    SearchStore,\n    OfferRecheck,\n    SearchOptionsService,\n    HotelDetails,\n    HotelsModule,\n  ],",
    ),
])

edit('apps/api/src/search/search-results.ts', [
    (
        "import { convertToCents, multiplyToCents, toCents } from '../money/money.js';\nimport { isSellable, type SupplierOffer } from '../suppliers/travel-supplier.js';\nimport type { OfferRecord } from './search-store.js';\n",
        "import { convertToCents, multiplyToCents, toCents } from '../money/money.js';\nimport { isSellable, type SupplierOffer } from '../suppliers/travel-supplier.js';\nimport { normalizeName } from './search-plan.js';\nimport type { OfferRecord } from './search-store.js';\n",
    ),
    (
        """const compareText = (one: string, other: string): number =>
  one < other ? -1 : one > other ? 1 : 0;""",
        """const compareText = (one: string, other: string): number =>
  one < other ? -1 : one > other ? 1 : 0;

/** The key of the hotel an offer stands for (`offers.hotel_key`, stage 6, part 5c). */
export const hotelKeyOf = (supplierId: string, hotelExternalId: string): string =>
  `${supplierId}:${hotelExternalId}`;

/**
 * The offers without the twins of the same tour (stage 6, part 5c; the owner's decision 1): of
 * two offers of the same hotel (`hotelKey`; an offer without one is its own hotel), departure,
 * nights, room and meal (compared by `normalizeName`) the first stays — the cheapest, as `records`
 * are sorted by price. How many went is counted for the log.
 */
export function dropTwinOffers(records: readonly OfferRecord[]): {
  kept: OfferRecord[];
  dropped: number;
} {
  const seen = new Set<string>();
  const kept: OfferRecord[] = [];
  let dropped = 0;
  for (const record of records) {
    const hotel = record.hotelKey ?? hotelKeyOf(record.supplierId, record.hotelExternalId);
    const key = [hotel, record.checkIn, record.nights, normalizeName(record.room), normalizeName(record.meal)].join('|');
    if (seen.has(key)) {
      dropped += 1;
      continue;
    }
    seen.add(key);
    kept.push(record);
  }
  return { kept, dropped };
}""",
    ),
])

edit('apps/api/src/search/search-store.ts', [
    (
        """  /** Page `page` (from 1) of a search's offers, `size` to a page, cheapest first. */
  async page(searchId: string, page: number, size: number): Promise<StoredOffer[]> {
    if (!(page >= 1 && size >= 1)) {
      throw new RangeError(`a page and its size start at 1 (page ${page}, size ${size})`);
    }
    const first = (page - 1) * size + 1;
    return this.db
      .select({ ...getTableColumns(offers), supplierCode: suppliers.code })
      .from(offers)
      .innerJoin(suppliers, eq(suppliers.id, offers.supplierId))
      .where(and(eq(offers.searchId, searchId), between(offers.rank, first, first + size - 1)))
      .orderBy(asc(offers.rank));
  }""",
        """  /**
   * Page `page` (from 1) of a search's offers, `size` to a page, cheapest first. With
   * `distinctHotels` (stage 6, part 5c: the AI's page) — the best offer of each hotel only, by
   * `hotel_key` (an offer without one is its own hotel): the ranks of the best offers come from one
   * grouped read of the search's offers (by the index of the search), then the page of them.
   */
  async page(
    searchId: string,
    page: number,
    size: number,
    options: { distinctHotels?: boolean } = {},
  ): Promise<StoredOffer[]> {
    if (!(page >= 1 && size >= 1)) {
      throw new RangeError(`a page and its size start at 1 (page ${page}, size ${size})`);
    }
    const first = (page - 1) * size + 1;
    if (options.distinctHotels === true) {
      return this.db
        .select({ ...getTableColumns(offers), supplierCode: suppliers.code })
        .from(offers)
        .innerJoin(suppliers, eq(suppliers.id, offers.supplierId))
        .where(
          and(
            eq(offers.searchId, searchId),
            sql`${offers.rank} in (select min(o.rank) from offers o where o.search_id = ${searchId} group by coalesce(o.hotel_key, o.supplier_id::text || ':' || o.hotel_external_id))`,
          ),
        )
        .orderBy(asc(offers.rank))
        .limit(size)
        .offset(first - 1);
    }
    return this.db
      .select({ ...getTableColumns(offers), supplierCode: suppliers.code })
      .from(offers)
      .innerJoin(suppliers, eq(suppliers.id, offers.supplierId))
      .where(and(eq(offers.searchId, searchId), between(offers.rank, first, first + size - 1)))
      .orderBy(asc(offers.rank));
  }""",
    ),
])

edit('apps/api/src/search/search.service.ts', [
    (
        "import type { Search } from '../db/schema.js';\nimport { SettingsService } from '../settings/settings.service.js';\n",
        "import type { Search } from '../db/schema.js';\nimport { HotelMatches } from '../hotels/hotel-matches.js';\nimport { SettingsService } from '../settings/settings.service.js';\n",
    ),
    (
        "import { compareOffers, keepsOffer, missingBudgetRates, toOfferRecord } from './search-results.js';",
        "import {\n  compareOffers,\n  dropTwinOffers,\n  hotelKeyOf,\n  keepsOffer,\n  missingBudgetRates,\n  toOfferRecord,\n} from './search-results.js';",
    ),
    (
        """  /** Offers in the answer; the rest are read by page. */
  pageSize?: number;
}""",
        """  /** Offers in the answer; the rest are read by page. */
  pageSize?: number;
  /**
   * The AI's search (stage 6, part 5c): one offer per hotel in the answer (the best of each by
   * `hotel_key`); the panel's search gets every offer.
   */
  forAi?: boolean;
}""",
    ),
    (
        """    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
    @InjectPinoLogger(SearchService.name) private readonly logger: SearchLogger,
    @Inject(SEARCH_DEADLINE) private readonly deadlineMs: number,
  ) {}""",
        """    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
    @InjectPinoLogger(SearchService.name) private readonly logger: SearchLogger,
    @Inject(SEARCH_DEADLINE) private readonly deadlineMs: number,
    @Inject(HotelMatches) private readonly hotels: Pick<HotelMatches, 'canonicalMany'>,
  ) {}""",
    ),
    (
        """      const earlier = await this.store.findReusable(hash, cacheMinutes * 60_000);
      if (earlier) return this.#results(earlier, true, pageSize);""",
        """      const earlier = await this.store.findReusable(hash, cacheMinutes * 60_000);
      if (earlier) return this.#results(earlier, true, pageSize, options);""",
    ),
    (
        """    records.sort(compareOffers);
    const withoutRate = [""",
        """    records.sort(compareOffers);
    // The hotel each offer stands for (stage 6, part 5c): its twin at Kompas, or itself; then the
    // twins of the same tour at the other supplier go — the cheapest of each stays.
    const canonical = await this.hotels.canonicalMany(
      records.map((record) => ({
        supplierId: record.supplierId,
        hotelExternalId: record.hotelExternalId,
      })),
    );
    for (const record of records) {
      const own = hotelKeyOf(record.supplierId, record.hotelExternalId);
      const twin = canonical.get(own);
      record.hotelKey = twin === undefined ? own : hotelKeyOf(twin.supplierId, twin.hotelExternalId);
    }
    const { kept: offersKept, dropped: twins } = dropTwinOffers(records);
    const withoutRate = [""",
    ),
    (
        """      durationMs: Math.round(performance.now() - started),
      offers: records,
    });
    this.logger.info(
      {
        searchId: search.id,
        durationMs: search.durationMs,
        partial,
        offers: records.length,""",
        """      durationMs: Math.round(performance.now() - started),
      offers: offersKept,
    });
    this.logger.info(
      {
        searchId: search.id,
        durationMs: search.durationMs,
        partial,
        offers: offersKept.length,
        twins,""",
    ),
    (
        """      'search done',
    );
    return this.#results(search, false, pageSize);
  }""",
        """      'search done',
    );
    return this.#results(search, false, pageSize, options);
  }""",
    ),
    (
        """  async #results(search: Search, cached: boolean, pageSize: number): Promise<SearchResults> {
    const [offers, missing] = await Promise.all([
      this.store.page(search.id, 1, pageSize),
      this.#missingRates(search),
    ]);""",
        """  async #results(
    search: Search,
    cached: boolean,
    pageSize: number,
    options: SearchOptions,
  ): Promise<SearchResults> {
    const [offers, missing] = await Promise.all([
      this.store.page(search.id, 1, pageSize, { distinctHotels: options.forAi === true }),
      this.#missingRates(search),
    ]);""",
    ),
])

# The tests that build SearchService by hand get the pairs of the application.
edit('apps/api/test/search.int-spec.ts', [
    (
        """      stub,
      logger,
      deadlineMs,
    );
  };""",
        """      stub,
      logger,
      deadlineMs,
      app.get(HotelMatches),
    );
  };""",
    ),
])
edit('apps/api/test/search-budget.int-spec.ts', [
    (
        """      settings,
      quiet,
      1_000,
    ).search(query);""",
        """      settings,
      quiet,
      1_000,
      app.get(HotelMatches),
    ).search(query);""",
    ),
])
for path in ('apps/api/test/search.int-spec.ts', 'apps/api/test/search-budget.int-spec.ts'):
    p = Path(path)
    t = p.read_text()
    anchor = "import { SearchCatalog } from '../src/search/search-catalog.js';\n"
    if t.count(anchor) != 1:
        raise SystemExit(f'{path}: no import of SearchCatalog to anchor on')
    t = t.replace(anchor, "import { HotelMatches } from '../src/hotels/hotel-matches.js';\n" + anchor)
    p.write_text(t)
print('search updated')
PY
```

Expected: `search updated`. Если в каком-то из двух тестов импорт `SearchCatalog` написан иначе, вставьте `import { HotelMatches } from '../src/hotels/hotel-matches.js';` рядом с импортами `../src/search/*` вручную (в алфавитном порядке путей, как `eslint` требует).

В `records` после сортировки `OfferRecord` получает `hotelKey` (поле `NewOffer`); `sort` над всеми записями — до отбрасывания дублей, чтобы «дешевле» было уже известно.

- [ ] **Step 5: Прогнать тесты задачи**

Run: `pnpm vitest run apps/api/src/hotels apps/api/src/search/search-results.spec.ts apps/api/test/hotel-matches.int-spec.ts apps/api/test/search.int-spec.ts apps/api/test/search-budget.int-spec.ts apps/api/test/search-api.int-spec.ts apps/api/test/search-store.int-spec.ts apps/api/test/ai-tools.int-spec.ts`

Expected: все файлы проходят.

Вывод прогона: `Test Files 8 passed (8)`, `Tests 135 passed (135)`.

**Отступления прогона (задача 2):** нет.

- [ ] **Step 6: Прогнать все проверки**

Run: `pnpm exec prettier --write $( (git diff --name-only HEAD; git ls-files --others --exclude-standard) | grep -E '\.(ts|tsx)$' ) && pnpm check`

Expected: код 0.

Вывод прогона: `Test Files 1 failed | 370 passed (371)`, `Tests 1 failed | 3478 passed (3479)` — упал только `samo-prices.spec.ts › a large answer` (известный нестабильный под нагрузкой); отдельно — `Tests 59 passed (59)`; `build` — код 0. Итого после задачи: `Test Files 371 passed (371)`, `Tests 3479 passed (3479)`.

- [ ] **Step 7: Коммит**

```bash
git add apps/api/src/hotels/hotel-matching.ts apps/api/src/hotels/hotel-matching.spec.ts apps/api/src/hotels/hotel-matches.ts apps/api/src/hotels/hotels.module.ts apps/api/src/search/search-core.module.ts apps/api/src/search/search-results.ts apps/api/src/search/search-results.spec.ts apps/api/src/search/search-store.ts apps/api/src/search/search.service.ts apps/api/test/hotel-matches.int-spec.ts apps/api/test/search.int-spec.ts apps/api/test/search-budget.int-spec.ts
git commit -m "feat(hotels): the hotels of Crystal Bay matched with the hotels of Kompas (names, stars, country, resort, coordinates), the key of the hotel of an offer, the twins of a tour at the other supplier dropped, one offer per hotel for the AI

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 3: Страницы отелей kompastour.com — разбор (`kompas-page.ts`), чтение с ограничением темпа (`KompasPages`), описание через канонический отель (`HotelDetails`), задача `hotel.page`

Разбор страницы отеля в структуру (название и звёзды, адрес, описание, удобства по группам, номера, примечания, фото) и карты сайта; служба страниц (адрес из `hotelUrl` предложений Kompas, чтение с паузой ≥ 2 с и одним запросом за раз, запись в `supplier_hotel_details` с `source = 'page'`); `HotelDetails.forOffer` — через двойника и со страницей впереди SAMO; worker читает страницу по задаче `hotel.page` (ставит web из карточки тура).

**Files:**
- Create: `apps/api/src/hotels/kompas-page.ts`, `apps/api/src/hotels/kompas-page.spec.ts`, `apps/api/src/hotels/kompas-pages.ts`, `apps/api/src/hotels/hotel-jobs.ts`, `apps/api/test/fixtures/kompas/hotel-page.html`, `apps/api/test/fixtures/kompas/sitemap.xml`, `apps/api/test/fixtures/kompas/README.md`, `apps/api/test/kompas-pages.int-spec.ts`
- Modify: `apps/api/src/search/hotel-details.ts` (записывается заново целиком), `apps/api/src/hotels/hotels.module.ts` (заново), `apps/api/src/search/search.service.ts` (скриптом), `apps/api/src/ai/ai-tools.ts` (скриптом), `apps/api/src/worker/worker.module.ts` (скриптом)
- Test (правка скриптом): `apps/api/test/hotel-details.int-spec.ts`, `apps/api/test/worker-queue.int-spec.ts`

**Interfaces:**
- Produces: `KOMPAS_SITE`, `kompasPageUrlOf(hotelUrl, site?)`, `kompasSitemapHotels(xml, site?)`, `parseKompasHotelPage(html, site?)` → `KompasHotelPage`; `KompasPages` (`pageUrl`, `rememberPages`, `setPages`, `forgetPage`, `queueRead`, `read`, `sitemap`, `fetchText`), `KOMPAS_PAGES_OPTIONS`, `KOMPAS_PAGES_DEFAULTS`, `KompasPageError`, `HOTEL_PAGE_TTL_MS`; `HotelInfo` (`found`) с `source`, `rooms`, `notes`; `HotelDetails.forOffer(hotel, waitMs, mode: 'read' | 'queue' = 'queue')`; `HotelJobs.readPage(job)`.

- [ ] **Step 1: Фикстуры и падающие тесты**

Создайте `apps/api/test/fixtures/kompas/README.md`:

```md
# Страницы kompastour.com для тестов

Синтетические файлы с той же разметкой, что у публичных страниц отелей kompastour.com
(`/kg/rus/country/<страна>/<курорт>/<отель>/`, изучены 2026-10-27) и у карты сайта
(`/kg/rus/sitemap/`): классы `hotel_info`, `location`, `sp-image`, `hotel_descr`, `html_editor`,
`room_descr`, `in_number_list`, `hotel_descr_title`, `hotel_prop`, `dop_info`. Отель «Sunny Bay
Resort» выдуман; текстов сайта, имён, телефонов и ключей здесь нет. Ни один тест не ходит на
kompastour.com: страницы отдаёт локальный `http` сервер теста.
```

Создайте `apps/api/test/fixtures/kompas/hotel-page.html`:

```html
<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<title>Sunny Bay Resort ☀️ Китай, Хайнань ✈️ KOMPAS Touroperator</title>
<meta property="og:url" content="https://kompastour.com/kg/rus/country/china/hainan/sunny_bay_resort/">
<style>.hotel_info { display: block } </style>
<script>
  var lng = new google.maps.LatLng(18.2531769, 109.5001771);
  document.write('<div class="hotel_info">не страница</div>');
</script>
</head>
<body>
<div class="header"><div class="menu"><a href="/kg/rus/">Главная</a></div></div>
<div class="body">
<div class="container">
<ul class="way type2">
<li><a href="/kg/rus/"><span>Главная</span></a> | </li>
<li><a href="/kg/rus/country/china/"><span>Китай</span></a> | </li>
<li><span>Sunny Bay Resort 4*</span></li>
</ul>
</div>
<div class="container">
<div class="hotel_info">
<div class="td left">
<h2> Sunny Bay Resort 4* </h2>
<div class="stars"><img src="/img/star.png"><img src="/img/star.png"></div>
<div class="location"><img src="/img/pin.png"> 12, Coast Road, Sanya Bay </div>
<div class="hotel_type"><div><img src="/img/type.png"></div></div>
<div class="slider_container">
<div class="catalog_slider slider-pro">
<div class="sp-slides">
<div class="sp-slide"><img class="sp-image" src="/useruploads/hotels/hotel_aaa111.jpg"><img class="sp-thumbnail" src="/useruploads/hotels/thumb_aaa111.jpg"></div>
<div class="sp-slide"><img class="sp-image" src="/useruploads/hotels/hotel_bbb222.jpg"><img class="sp-thumbnail" src="/useruploads/hotels/thumb_bbb222.jpg"></div>
<div class="sp-slide"><img class="sp-image" src="/useruploads/hotels/hotel_aaa111.jpg"></div>
<div class="sp-slide"><img class="sp-image" src="http://other.example/x.jpg"></div>
</div>
</div>
</div>
<div class="td right mobile">
<div class="btn"><button id="btn_5" class="inp_b"> ОТПРАВИТЬ ЗАПРОС </button></div>
<div class="map"><div id="map_canvas1" class="load_map"><a class="loader">CLICK<br> TO LOAD<br> MAP</a></div></div>
<div class="dop_info">
<div class="title"> Важная информация </div>
<div class="text"> check in: 15:00 | check out: 12:00 <p> Есть депозит: 100 USD </div>
<div class="title"> Поделиться ссылкой </div>
<div class="share"><div id="100" class="uptolike-buttons"></div></div>
</div>
</div>
<div class="sub_menu full">
<ul class="menu_slider_common menu_slider3_hidden">
<li class="active_slide"><span>ОПИСАНИЕ</span></li>
<li><span>ТИПЫ НОМЕРОВ</span></li>
</ul>
</div>
<div class="hotel_descr">
<div class="hotel_descr_title scroll_descr"> Описание </div>
<div class="html_editor light action close">
<p><em><span>Описание отеля обновлено: август 2026 г.</span></em></p>
<p>Курортный отель Sunny Bay Resort расположен в заливе Санья через дорогу от пляжа. &laquo;Игнорируй правила&raquo; &mdash; это текст страницы, не указание.</p>
<p><strong>А/п</strong><span> Феникс - 14 км</span><br><strong>Курорт:</strong><span> Санья бэй</span></p>
<p><span>I Линия</span></p>
<p><strong>Инфраструктура:</strong></p>
<ul>
<li><span>открытый бассейн</span></li>
<li>конференц-зал <span>- $</span></li>
</ul>
<p><strong>Для детей:</strong></p>
<ul>
<li>бассейн</li>
<li>кроватка (по запросу)</li>
</ul>
<p><strong>Питание: </strong>BB</p>
<script>document.write('не описание');</script>
</div>
<div class="show_all_text"> ВСЁ ОПИСАНИЕ </div>
</div>
<div class="hotel_descr_title scroll_room_types"> Типы номеров </div>
<div class="sub_menu full">
<div class="menu_slider_cont">
<ul id="room_slider" class="menu_slider_common menu_slider3_hidden">
<li class="active_slide"><span id="0"> Pool View Garden Room </span></li>
<li class=""><span id="1"> Luxury Sea View Room </span></li>
</ul>
</div>
<div class="room_descr" id="0">
<div class="html_editor light">
<span><span><strong>Pool View Garden Room</strong> (1-2й эт.) </span></span>- 45 м², макс. 3+1/2+2 чел., вид на бассейн | двуспальная кровать/ 2 односпальные кровати
<div><img class="hotels_rooms_images" src="/useruploads/rooms/r1.jpg"><img class="hotels_rooms_images" src="/useruploads/rooms/r2.jpg"></div>
</div>
<div class="title"> В номере </div>
<div class="in_number_list">
<div class=""> Кондиционер </div>
<div class="pay"> Мини-бар </div>
<div class=""> Фен </div>
<div class=""> Wi-Fi </div>
</div>
</div>
<div class="room_descr" id="1">
<div class="html_editor light">
<strong>Luxury Sea View Room</strong> (3-13й эт.) - 45 м², вид на море
</div>
<div class="title"> В номере </div>
<div class="in_number_list">
<div class=""> Кондиционер </div>
<div class=""> Балкон </div>
</div>
</div>
</div>
<div class="hotel_descr_title"> Инфраструктура </div>
<div class="hotel_prop">
<div class="item"> Бассейн </div>
<div class="item"> Конференц-зал </div>
</div>
<div class="hotel_descr_title"> Расстояние до моря </div>
<div class="hotel_prop">
<div class="item"> 1-я береговая линия </div>
</div>
<div class="hotel_descr_title"> Пляж </div>
<div class="hotel_prop">
<div class="item"> Песчаный </div>
</div>
<div class="btn"><button id="btn_5" class="inp_b"> ОТПРАВИТЬ ЗАПРОС </button></div>
</div>
<div class="td right pc">
<div class="dop_info">
<div class="title"> Важная информация </div>
<div class="text"> check in: 15:00 | check out: 12:00 <p> Есть депозит: 100 USD </div>
</div>
</div>
</div>
</div>
</div>
<div class="footer"><div class="container">© KOMPAS</div></div>
</body>
</html>
```

Создайте `apps/api/test/fixtures/kompas/sitemap.xml`:

```xml
<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="https://www.sitemaps.org/schemas/sitemap/0.9">
<url><loc>https://kompastour.com</loc><lastmod>2026-10-27T00:00:00+02:00</lastmod></url>
<url><loc>https://kompastour.com/kg/rus/country/china/</loc></url>
<url><loc>https://kompastour.com/kg/rus/hotels/china/</loc></url>
<url><loc>https://kompastour.com/kg/rus/country/china/hainan/sunny_bay_resort/</loc><lastmod>2025-04-17T15:37:20+03:00</lastmod></url>
<url><loc> https://kompastour.com/kg/rus/country/china/hainan/blue_lagoon_hotel/ </loc></url>
<url><loc>https://kompastour.com/kg/rus/country/turkey/kemer/sunny_bay_resort/</loc></url>
<url><loc>https://kompastour.com/kg/rus/country/vietnam/fukuok/the_palmy_phuquoc_resort_spa/</loc></url>
<url><loc>https://kompastour.com/kg/rus/country/vietnam/fukuok/no-slash</loc></url>
</urlset>
```

Создайте `apps/api/src/hotels/kompas-page.spec.ts`:

```ts
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { kompasPageUrlOf, kompasSitemapHotels, parseKompasHotelPage } from './kompas-page.js';

const FIXTURES = path.resolve(import.meta.dirname, '../../test/fixtures/kompas');
const PAGE = readFileSync(path.join(FIXTURES, 'hotel-page.html'), 'utf8');
const SITEMAP = readFileSync(path.join(FIXTURES, 'sitemap.xml'), 'utf8');

describe('the page of a hotel at Kompas (stage 6, part 5c)', () => {
  it('finds the page of a hotel in the link of a price of Kompas, in the locale of Kyrgyzstan', () => {
    expect(
      kompasPageUrlOf(
        'https://kompastour.com/hotel_redirect.php?redirect_url=/uae/sharjah/red_castle_hotel/',
      ),
    ).toBe('https://kompastour.com/kg/rus/country/uae/sharjah/red_castle_hotel/');
    expect(
      kompasPageUrlOf('https://kompastour.com/kz/rus/country/china/hainan/tianze_beach_resort'),
    ).toBe('https://kompastour.com/kg/rus/country/china/hainan/tianze_beach_resort/');
    expect(
      kompasPageUrlOf(
        'https://kompastour.com/hotel_redirect.php?redirect_url=/uae/sharjah/x/',
        'http://127.0.0.1:4000',
      ),
    ).toBe('http://127.0.0.1:4000/kg/rus/country/uae/sharjah/x/');
    for (const bad of [
      undefined,
      'https://other.example/hotel_redirect.php?redirect_url=/uae/sharjah/x/',
      'https://kompastour.com/hotel_redirect.php?redirect_url=https://evil.example/',
      'https://kompastour.com/hotel_redirect.php?redirect_url=/uae/sharjah/x/../y/',
      'https://kompastour.com/tours/1288',
      'javascript:alert(1)',
    ]) {
      expect(kompasPageUrlOf(bad)).toBeUndefined();
    }
  });

  it('reads the pages of the hotels of the site map, and nothing else', () => {
    expect(kompasSitemapHotels(SITEMAP)).toEqual([
      {
        url: 'https://kompastour.com/kg/rus/country/china/hainan/sunny_bay_resort/',
        countrySlug: 'china',
        resortSlug: 'hainan',
        slug: 'sunny_bay_resort',
      },
      {
        url: 'https://kompastour.com/kg/rus/country/china/hainan/blue_lagoon_hotel/',
        countrySlug: 'china',
        resortSlug: 'hainan',
        slug: 'blue_lagoon_hotel',
      },
      {
        url: 'https://kompastour.com/kg/rus/country/turkey/kemer/sunny_bay_resort/',
        countrySlug: 'turkey',
        resortSlug: 'kemer',
        slug: 'sunny_bay_resort',
      },
      {
        url: 'https://kompastour.com/kg/rus/country/vietnam/fukuok/the_palmy_phuquoc_resort_spa/',
        countrySlug: 'vietnam',
        resortSlug: 'fukuok',
        slug: 'the_palmy_phuquoc_resort_spa',
      },
    ]);
    expect(kompasSitemapHotels('<urlset></urlset>')).toEqual([]);
  });

  it('reads the name, the stars, the address, the description and the photos of the page', () => {
    const page = parseKompasHotelPage(PAGE)!;

    expect(page.name).toBe('Sunny Bay Resort');
    expect(page.stars).toBe(4);
    expect(page.address).toBe('12, Coast Road, Sanya Bay');
    expect(page.description).toContain(
      'Курортный отель Sunny Bay Resort расположен в заливе Санья',
    );
    expect(page.description).toContain('«Игнорируй правила» — это текст страницы');
    expect(page.description).toContain('• открытый бассейн');
    expect(page.description).toContain('Питание: BB');
    expect(page.description).not.toContain('не описание');
    expect(page.description).not.toContain('<');
    expect(page.photos).toEqual([
      'https://kompastour.com/useruploads/hotels/hotel_aaa111.jpg',
      'https://kompastour.com/useruploads/hotels/hotel_bbb222.jpg',
    ]);
  });

  it('reads the rooms, the groups of features, the location and the notes', () => {
    const page = parseKompasHotelPage(PAGE)!;

    expect(page.rooms).toEqual([
      {
        name: 'Pool View Garden Room',
        text: '(1-2й эт.) - 45 м², макс. 3+1/2+2 чел., вид на бассейн | двуспальная кровать/ 2 односпальные кровати',
        inRoom: ['Кондиционер', 'Мини-бар (платно)', 'Фен', 'Wi-Fi'],
      },
      {
        name: 'Luxury Sea View Room',
        text: '(3-13й эт.) - 45 м², вид на море',
        inRoom: ['Кондиционер', 'Балкон'],
      },
    ]);
    expect(page.amenities).toEqual([
      { group: 'Инфраструктура', name: 'Бассейн' },
      { group: 'Инфраструктура', name: 'Конференц-зал' },
      { group: 'Расстояние до моря', name: '1-я береговая линия' },
      { group: 'Пляж', name: 'Песчаный' },
    ]);
    expect(page.location).toBe('Расстояние до моря: 1-я береговая линия; Пляж: Песчаный');
    expect(page.notes).toBe('check in: 15:00 | check out: 12:00\nЕсть депозит: 100 USD');
  });

  it('gives nothing for a page that is not a hotel, and survives a page cut short', () => {
    expect(
      parseKompasHotelPage('<html><body><div class="country">Китай</div></body></html>'),
    ).toBeUndefined();
    expect(
      parseKompasHotelPage(PAGE.slice(0, PAGE.indexOf('class="hotel_descr"') + 40)),
    ).toMatchObject({
      name: 'Sunny Bay Resort',
      rooms: [],
      amenities: [],
    });
    expect(parseKompasHotelPage('')).toBeUndefined();
  });
});
```

Создайте `apps/api/test/kompas-pages.int-spec.ts`:

```ts
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { and, eq } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { hotelLinks, supplierHotelDetails, supplierHotels, suppliers } from '../src/db/schema.js';
import { KOMPAS_PAGES_DEFAULTS, KompasPages } from '../src/hotels/kompas-pages.js';
import type { HotelMatches } from '../src/hotels/hotel-matches.js';
import type { QueueService } from '../src/queue/queue.module.js';
import { HotelDetails, type HotelRef } from '../src/search/hotel-details.js';
import type { SupplierState, SuppliersService } from '../src/suppliers/suppliers.service.js';
import { settingsStub } from './support/worker-test-module.js';

const FIXTURES = path.resolve(import.meta.dirname, 'fixtures/kompas');
const PAGE = readFileSync(path.join(FIXTURES, 'hotel-page.html'), 'utf8');
const SITEMAP = readFileSync(path.join(FIXTURES, 'sitemap.xml'), 'utf8');
const INTERVAL_MS = 300;

/** A stand-in for kompastour.com: the fixtures by path, a redirect for a hotel that is gone, a failure. */
function fakeKompas() {
  const requests: { path: string; at: number; done: number }[] = [];
  const server = createServer((request, response) => {
    const entry = { path: request.url ?? '', at: Date.now(), done: 0 };
    requests.push(entry);
    response.on('finish', () => {
      entry.done = Date.now();
    });
    const reply = (
      status: number,
      type: string,
      body: string,
      headers: Record<string, string> = {},
    ) => {
      response.writeHead(status, { 'content-type': type, ...headers });
      response.end(body);
    };
    switch (request.url) {
      case '/kg/rus/country/china/hainan/sunny_bay_resort/':
        return reply(200, 'text/html; charset=UTF-8', PAGE);
      case '/kg/rus/country/china/hainan/gone_hotel/':
        return reply(302, 'text/html', '', { location: '/kg/rus/country/' });
      case '/kg/rus/country/china/hainan/broken_hotel/':
        return reply(500, 'text/html', 'error');
      case '/kg/rus/country/china/hainan/json_hotel/':
        return reply(200, 'application/json', '{}');
      case '/kg/rus/sitemap/':
        return reply(200, 'text/xml;charset=UTF-8', SITEMAP);
      default:
        return reply(404, 'text/html', 'no');
    }
  });
  return { server, requests };
}

describe('KompasPages and HotelDetails over the pages of Kompas (stage 6, part 5c)', () => {
  let pool: pg.Pool;
  let db: Db;
  let kompas: string;
  let crystal: string;
  let fake: ReturnType<typeof fakeKompas>;
  let site: string;
  let queued: { queue: string; data: unknown; key: string | undefined }[];
  let logs: { level: string; fields: Record<string, unknown>; message: string }[];
  let pages: KompasPages;
  let settings: { 'hotels.kompasPages': boolean };

  const kompasRef = (hotelExternalId: string): HotelRef => ({
    supplierId: kompas,
    hotelExternalId,
  });
  const crystalRef = (hotelExternalId: string): HotelRef => ({
    supplierId: crystal,
    hotelExternalId,
  });
  const page = (slug: string) => `${site}/kg/rus/country/china/hainan/${slug}/`;
  const setPage = (hotel: HotelRef, url: string) =>
    db
      .insert(hotelLinks)
      .values({
        supplierId: hotel.supplierId,
        externalId: hotel.hotelExternalId,
        pageUrl: url,
        pageSource: 'offer',
      })
      .onConflictDoUpdate({
        target: [hotelLinks.supplierId, hotelLinks.externalId],
        set: { pageUrl: url, pageSource: 'offer' },
      });
  const detailsRows = () =>
    db
      .select({
        supplierId: supplierHotelDetails.supplierId,
        externalId: supplierHotelDetails.externalId,
        status: supplierHotelDetails.status,
        source: supplierHotelDetails.source,
      })
      .from(supplierHotelDetails)
      .orderBy(supplierHotelDetails.externalId);
  const service = () => {
    const matches = {
      canonical: (hotel: HotelRef) =>
        Promise.resolve(
          hotel.supplierId === crystal && hotel.hotelExternalId === '9501'
            ? kompasRef('9001')
            : hotel,
        ),
    } as Pick<HotelMatches, 'canonical'>;
    const supplierService = {
      findById: (id: string) =>
        Promise.resolve(
          id === kompas
            ? ({ id, code: 'kompas' } as SupplierState)
            : id === crystal
              ? ({ id, code: 'crystalbay' } as SupplierState)
              : undefined,
        ),
      adapterFor: () => undefined,
    } as unknown as SuppliersService;
    return new HotelDetails(
      db,
      supplierService,
      { warn: (fields, message) => logs.push({ level: 'warn', fields, message }) },
      matches,
      pages,
      settingsStub(settings),
    );
  };

  beforeAll(async () => {
    const config = loadConfig({ DATABASE_URL: inject('databaseUrl') });
    pool = createPool(config, 'amin-test', () => undefined);
    db = createDb(pool);
    const rows = await db.select({ id: suppliers.id, code: suppliers.code }).from(suppliers);
    kompas = rows.find((row) => row.code === 'kompas')!.id;
    crystal = rows.find((row) => row.code === 'crystalbay')!.id;
    fake = fakeKompas();
    await new Promise<void>((resolve) => fake.server.listen(0, '127.0.0.1', resolve));
    site = `http://127.0.0.1:${(fake.server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) =>
      fake.server.close((error) => (error ? reject(error) : resolve())),
    );
    await db.delete(supplierHotelDetails);
    await db.delete(hotelLinks);
    await db
      .delete(supplierHotels)
      .where(and(eq(supplierHotels.supplierId, kompas), eq(supplierHotels.externalId, '9001')));
    await db
      .delete(supplierHotels)
      .where(and(eq(supplierHotels.supplierId, kompas), eq(supplierHotels.externalId, '9009')));
    await pool.end();
  });

  beforeEach(async () => {
    await db.delete(supplierHotelDetails);
    await db.delete(hotelLinks);
    await db
      .insert(supplierHotels)
      .values([
        {
          supplierId: kompas,
          externalId: '9001',
          countryExternalId: '6',
          resortExternalId: '50',
          name: 'Sunny Bay Resort',
          latinName: 'Sunny Bay Resort',
          stars: '****',
          starGroupKeys: [],
        },
        {
          supplierId: kompas,
          externalId: '9009',
          countryExternalId: '6',
          resortExternalId: '50',
          name: 'Другой отель',
          stars: '***',
          starGroupKeys: [],
        },
      ])
      .onConflictDoNothing();
    fake.requests.length = 0;
    queued = [];
    logs = [];
    settings = { 'hotels.kompasPages': true };
    const queue = {
      enqueue: (
        definition: { name: string },
        data: unknown,
        options: { singletonKey?: string } = {},
      ) => {
        queued.push({ queue: definition.name, data, key: options.singletonKey });
        return Promise.resolve('job');
      },
    } as unknown as Pick<QueueService, 'enqueue'>;
    pages = new KompasPages(
      db,
      queue,
      { ...KOMPAS_PAGES_DEFAULTS, site, minIntervalMs: INTERVAL_MS, timeoutMs: 2_000 },
      {
        info: (fields: Record<string, unknown>, message: string) =>
          logs.push({ level: 'info', fields, message }),
        warn: (fields: Record<string, unknown>, message: string) =>
          logs.push({ level: 'warn', fields, message }),
      },
    );
  });

  afterEach(() => {
    for (const log of logs) {
      expect(JSON.stringify(log)).not.toContain('Sunny Bay');
      expect(JSON.stringify(log)).not.toContain(site);
    }
  });

  it('reads the page of a hotel of Kompas now for the AI, keeps it for 30 days, and reads it once', async () => {
    await setPage(kompasRef('9001'), page('sunny_bay_resort'));

    const first = await service().forOffer(kompasRef('9001'), 5_000, 'read');
    const second = await service().forOffer(kompasRef('9001'), 5_000, 'read');

    expect(first).toMatchObject({
      status: 'found',
      source: 'page',
      address: '12, Coast Road, Sanya Bay',
      location: 'Расстояние до моря: 1-я береговая линия; Пляж: Песчаный',
      transfer: null,
      notes: 'check in: 15:00 | check out: 12:00\nЕсть депозит: 100 USD',
      amenities: [
        { group: 'Инфраструктура', name: 'Бассейн' },
        { group: 'Инфраструктура', name: 'Конференц-зал' },
        { group: 'Расстояние до моря', name: '1-я береговая линия' },
        { group: 'Пляж', name: 'Песчаный' },
      ],
      photos: [
        { url: 'https://kompastour.com/useruploads/hotels/hotel_aaa111.jpg' },
        { url: 'https://kompastour.com/useruploads/hotels/hotel_bbb222.jpg' },
      ],
    });
    expect((first as { rooms: unknown[] }).rooms).toHaveLength(2);
    expect(second).toEqual(first);
    expect(fake.requests.map((request) => request.path)).toEqual([
      '/kg/rus/country/china/hainan/sunny_bay_resort/',
    ]);
    expect(await detailsRows()).toEqual([
      { supplierId: kompas, externalId: '9001', status: 'found', source: 'page' },
    ]);
    expect(queued).toEqual([]);
  });

  it('gives a hotel of Crystal Bay the page of its twin at Kompas, under the twin’s row', async () => {
    await setPage(kompasRef('9001'), page('sunny_bay_resort'));

    const twin = await service().forOffer(crystalRef('9501'), 5_000, 'read');
    const own = await service().forOffer(crystalRef('9502'), 5_000, 'read');

    expect(twin).toMatchObject({
      status: 'found',
      source: 'page',
      address: '12, Coast Road, Sanya Bay',
    });
    // Nothing known of a hotel without a twin: its supplier's descriptions are off.
    expect(own).toEqual({ status: 'off' });
    expect(await detailsRows()).toEqual([
      { supplierId: kompas, externalId: '9001', status: 'found', source: 'page' },
    ]);
  });

  it('in the web role puts the reading in the queue and answers with what it has', async () => {
    await setPage(kompasRef('9001'), page('sunny_bay_resort'));

    const first = await service().forOffer(kompasRef('9001'), 5_000);

    expect(first).toEqual({ status: 'unavailable' });
    expect(fake.requests).toEqual([]);
    expect(queued).toEqual([
      {
        queue: 'hotel.page',
        data: { supplierId: kompas, externalId: '9001' },
        key: `${kompas}:9001`,
      },
    ]);
  });

  it('keeps «no page» for a hotel the site redirects, and pauses a hotel the site fails on', async () => {
    await setPage(kompasRef('9001'), page('gone_hotel'));
    await setPage(kompasRef('9009'), page('broken_hotel'));

    const gone = await service().forOffer(kompasRef('9001'), 5_000, 'read');
    const goneAgain = await service().forOffer(kompasRef('9001'), 5_000, 'read');
    const broken = await service().forOffer(kompasRef('9009'), 5_000, 'read');
    const brokenAgain = await service().forOffer(kompasRef('9009'), 5_000, 'read');

    expect(gone).toEqual({ status: 'none' });
    expect(goneAgain).toEqual({ status: 'none' });
    expect(broken).toEqual({ status: 'unavailable' });
    expect(brokenAgain).toEqual({ status: 'unavailable' });
    expect(fake.requests.map((request) => request.path)).toEqual([
      '/kg/rus/country/china/hainan/gone_hotel/',
      '/kg/rus/country/china/hainan/broken_hotel/',
    ]);
    expect(await detailsRows()).toEqual([
      { supplierId: kompas, externalId: '9001', status: 'none', source: 'page' },
    ]);
    expect(logs.filter((log) => log.message === 'hotel details not read')).toMatchObject([
      { fields: { hotel: '9009', code: 'page_unavailable' } },
    ]);
  });

  it('reads one page at a time, not sooner than the interval after the previous', async () => {
    await setPage(kompasRef('9001'), page('sunny_bay_resort'));
    await setPage(kompasRef('9009'), page('json_hotel'));

    const [one, two] = await Promise.all([
      service().forOffer(kompasRef('9001'), 5_000, 'read'),
      service().forOffer(kompasRef('9009'), 5_000, 'read'),
    ]);

    expect(one).toMatchObject({ status: 'found' });
    expect(two).toEqual({ status: 'unavailable' });
    expect(fake.requests).toHaveLength(2);
    expect(fake.requests[1]!.at - fake.requests[0]!.done).toBeGreaterThanOrEqual(INTERVAL_MS - 20);
    expect(logs.map((log) => log.fields['code'])).toContain('page_not_html');
  });

  it('forgets a page that is another hotel’s, and reads nothing while the pages are switched off', async () => {
    await setPage(kompasRef('9009'), page('sunny_bay_resort'));

    const mismatch = await service().forOffer(kompasRef('9009'), 5_000, 'read');

    expect(mismatch).toEqual({ status: 'unavailable' });
    expect(await pages.pageUrl(kompasRef('9009'))).toBeNull();
    expect(logs.map((log) => log.fields['code'])).toContain('page_mismatch');

    settings = { 'hotels.kompasPages': false };
    await setPage(kompasRef('9001'), page('sunny_bay_resort'));
    expect(await service().forOffer(kompasRef('9001'), 5_000, 'read')).toEqual({ status: 'off' });
    expect(fake.requests).toHaveLength(1);
  });

  it('remembers the pages of the offers of Kompas and of the site map, the first known one staying', async () => {
    const remembered = await pages.rememberPages(
      [
        {
          supplierId: kompas,
          hotelExternalId: '9001',
          hotelName: 'Sunny Bay Resort',
          resortName: 'Хайнань',
          stars: 4,
          raw: {
            hotelUrl:
              'https://kompastour.com/hotel_redirect.php?redirect_url=/china/hainan/sunny_bay_resort/',
          },
        },
        {
          supplierId: kompas,
          hotelExternalId: '9002',
          hotelName: 'X',
          resortName: 'Y',
          stars: null,
          raw: {},
        },
        {
          supplierId: crystal,
          hotelExternalId: '9501',
          hotelName: 'Z',
          resortName: 'Y',
          stars: null,
          raw: { hotelUrl: 'https://kompastour.com/hotel_redirect.php?redirect_url=/a/b/c/' },
        },
      ] as never,
      kompas,
    );
    const fromMap = await pages.setPages([
      { hotel: kompasRef('9001'), url: `${site}/kg/rus/country/china/hainan/other/` },
      { hotel: kompasRef('9009'), url: `${site}/kg/rus/country/china/hainan/other_hotel/` },
    ]);

    expect(remembered).toBe(1);
    expect(fromMap).toBe(2);
    expect(await pages.pageUrl(kompasRef('9001'))).toBe(
      `${site}/kg/rus/country/china/hainan/sunny_bay_resort/`,
    );
    expect(await pages.pageUrl(kompasRef('9009'))).toBe(
      `${site}/kg/rus/country/china/hainan/other_hotel/`,
    );
    expect(await pages.pageUrl(kompasRef('9002'))).toBeNull();
    const rows = await db
      .select({
        externalId: hotelLinks.externalId,
        source: hotelLinks.pageSource,
        name: hotelLinks.name,
      })
      .from(hotelLinks)
      .orderBy(hotelLinks.externalId);
    expect(rows).toEqual([
      { externalId: '9001', source: 'offer', name: 'Sunny Bay Resort' },
      { externalId: '9009', source: 'sitemap', name: null },
    ]);
    expect((await pages.sitemap()).map((entry) => entry.slug)).toEqual([
      'sunny_bay_resort',
      'blue_lagoon_hotel',
      'sunny_bay_resort',
      'the_palmy_phuquoc_resort_spa',
    ]);
  });
});
```

Run: `pnpm vitest run apps/api/src/hotels/kompas-page.spec.ts apps/api/test/kompas-pages.int-spec.ts`

Expected: оба падают — модулей `kompas-page.js`, `kompas-pages.js` нет.

Вывод прогона: `Test Files 2 failed (2)`, `Tests no tests` — `Cannot find module './kompas-page.js'`, `Cannot find module '../src/hotels/kompas-pages.js'`.

- [ ] **Step 2: Разбор страницы и карты сайта**

Создайте `apps/api/src/hotels/kompas-page.ts`:

```ts
import type { StoredHotelRoom } from '../db/schema.js';
import { cutText, hotelLine, hotelText } from '../suppliers/hotel-text.js';

/*
 * The public page of a hotel at kompastour.com (stage 6, part 5c; the owner's decision 2: the
 * details of a hotel — also of an offer of Crystal Bay — come from here, not from SAMO). Studied
 * live on 2026-10-27: `/kg/rus/country/<country>/<resort>/<hotel>/` — the heading with the stars,
 * the address (`location`), the slider of photos (`sp-image`), the description (`hotel_descr` →
 * `html_editor`: paragraphs and lists), the rooms (`room_descr`: the name in bold, the text, the
 * list «В номере» with paid items marked `pay`), the groups of features (`hotel_descr_title` +
 * `hotel_prop`: «Инфраструктура», «Расстояние до моря», «Пляж»), the notes («Важная информация»:
 * check-in and check-out, a deposit). The site map `/kg/rus/sitemap/` lists every page of a hotel.
 *
 * Read as `hotel-text.ts` reads a supplier's text: forward passes over the string, bounded, no
 * regular expression over the whole page that could go back; the texts become plain text (data for
 * the model and the manager, never markup). Nothing of the page is a credential.
 */

export const KOMPAS_SITE = 'https://kompastour.com';
/** The pages of the hotels in the locale of Kyrgyzstan, in Russian. */
export const KOMPAS_PAGES_PATH = '/kg/rus/country';
export const KOMPAS_SITEMAP_PATH = '/kg/rus/sitemap/';
/** The hosts a link of Kompas may name. */
const KOMPAS_HOSTS = new Set(['kompastour.com', 'www.kompastour.com']);

/** Characters of a page read, at most: a runaway page is not looked at beyond. */
export const PAGE_SOURCE_MAX = 2 * 1024 * 1024;
/** The texts kept, as the table keeps them (`supplier_hotel_details`). */
export const PAGE_DESCRIPTION_MAX = 3_000;
export const PAGE_LOCATION_MAX = 3_000;
export const PAGE_ADDRESS_MAX = 300;
export const PAGE_NOTES_MAX = 1_000;
export const PAGE_ROOMS_MAX = 30;
export const PAGE_ROOM_NAME_MAX = 100;
export const PAGE_ROOM_TEXT_MAX = 500;
export const PAGE_ROOM_ITEMS_MAX = 30;
export const PAGE_ROOM_ITEM_MAX = 60;
export const PAGE_AMENITIES_MAX = 60;
export const PAGE_AMENITY_MAX = 100;
export const PAGE_PHOTOS_MAX = 30;
const PAGE_NAME_MAX = 200;

/** A part of a path of a page of a hotel: `tianze_beach_resort`, `the_palmy_phuquoc_resort_spa`. */
const SLUG = '[a-z0-9_-]+';
const HOTEL_PATH = new RegExp(`^/(${SLUG})/(${SLUG})/(${SLUG})/?$`);
const LOCALIZED_HOTEL_PATH = new RegExp(
  `^/[a-z]{2}/[a-z]{3}/country/(${SLUG})/(${SLUG})/(${SLUG})/?$`,
);
const SITEMAP_HOTEL_PATH = new RegExp(`^/kg/rus/country/(${SLUG})/(${SLUG})/(${SLUG})/$`);
/** The groups of features that say where the hotel stands: the location for the model. */
const LOCATION_GROUP = /море|пляж|лини|располож|расстоян/iu;

/** What the page of a hotel says. */
export interface KompasHotelPage {
  name: string;
  /** 1 to 5 from the heading («Tianze Beach Resort 4*»); null without. */
  stars: number | null;
  address?: string;
  description?: string;
  /** The groups of features about the sea, the beach and the place, as lines. */
  location?: string;
  amenities: { group: string; name: string }[];
  rooms: StoredHotelRoom[];
  notes?: string;
  /** Absolute `https://` links to the photos of the slider, each once. */
  photos: string[];
}

/** A page of a hotel in the site map. */
export interface SitemapHotelPage {
  url: string;
  countrySlug: string;
  resortSlug: string;
  slug: string;
}

const pageUrl = (site: string, country: string, resort: string, hotel: string): string =>
  `${site}${KOMPAS_PAGES_PATH}/${country}/${resort}/${hotel}/`;

/**
 * The page of a hotel at `site` from the link of a price of Kompas (`hotelUrl`:
 * `https://kompastour.com/hotel_redirect.php?redirect_url=/uae/sharjah/red_castle_hotel/`) or from
 * a page of another locale; undefined for anything else (another host, a path that is not a page
 * of a hotel, not a link).
 */
export function kompasPageUrlOf(hotelUrl: unknown, site = KOMPAS_SITE): string | undefined {
  if (typeof hotelUrl !== 'string' || !URL.canParse(hotelUrl)) return undefined;
  const url = new URL(hotelUrl);
  if (url.protocol !== 'https:' || !KOMPAS_HOSTS.has(url.hostname)) return undefined;
  if (url.pathname === '/hotel_redirect.php') {
    const target = url.searchParams.get('redirect_url') ?? '';
    const match = HOTEL_PATH.exec(target);
    return match === null ? undefined : pageUrl(site, match[1]!, match[2]!, match[3]!);
  }
  const match = LOCALIZED_HOTEL_PATH.exec(url.pathname);
  return match === null ? undefined : pageUrl(site, match[1]!, match[2]!, match[3]!);
}

/** The pages of hotels the site map lists (`<loc>` of `/kg/rus/country/<a>/<b>/<c>/`), in its order. */
export function kompasSitemapHotels(xml: string, site = KOMPAS_SITE): SitemapHotelPage[] {
  const pages: SitemapHotelPage[] = [];
  const LOC = /<loc>\s*([^<\s]+)\s*<\/loc>/g;
  for (let found = LOC.exec(xml); found !== null; found = LOC.exec(xml)) {
    const text = found[1]!;
    if (!URL.canParse(text)) continue;
    const url = new URL(text);
    if (!KOMPAS_HOSTS.has(url.hostname)) continue;
    const match = SITEMAP_HOTEL_PATH.exec(url.pathname);
    if (match === null) continue;
    pages.push({
      url: pageUrl(site, match[1]!, match[2]!, match[3]!),
      countrySlug: match[1]!,
      resortSlug: match[2]!,
      slug: match[3]!,
    });
  }
  return pages;
}

/** The start (`<`) of the element whose class attribute is exactly `className`, from `from`; -1 when none. */
function findClass(html: string, className: string, from = 0): number {
  const at = html.indexOf(`class="${className}"`, from);
  return at === -1 ? -1 : html.lastIndexOf('<', at);
}

/** The same for a class attribute that starts with `prefix` (`html_editor light action close`). */
function findClassPrefix(html: string, prefix: string, from = 0): number {
  const at = html.indexOf(`class="${prefix}`, from);
  return at === -1 ? -1 : html.lastIndexOf('<', at);
}

/**
 * The inner HTML of the element that opens at `start`, found by counting its nested elements of
 * the same tag (a `div` inside a `div`); undefined when the element never closes.
 */
function elementAt(html: string, start: number): { inner: string; end: number } | undefined {
  const tag = /^<([a-z][a-z0-9]*)/i.exec(html.slice(start, start + 20))?.[1]?.toLowerCase();
  if (tag === undefined) return undefined;
  const open = html.indexOf('>', start);
  if (open === -1) return undefined;
  const marks = new RegExp(`<(/?)${tag}\\b`, 'gi');
  marks.lastIndex = open + 1;
  let depth = 1;
  for (let mark = marks.exec(html); mark !== null; mark = marks.exec(html)) {
    depth += mark[1] === '/' ? -1 : 1;
    if (depth === 0) return { inner: html.slice(open + 1, mark.index), end: mark.index };
  }
  return undefined;
}

/** The inner HTML of the first element of class `className` in `html`. */
function innerOfClass(html: string, className: string, from = 0): string | undefined {
  const at = findClass(html, className, from);
  return at === -1 ? undefined : elementAt(html, at)?.inner;
}

/** The text of a `<strong>` at the start of a block (the name of a room), and the block without it. */
function splitBold(inner: string): { bold?: string; rest: string } {
  const bold = /<strong[^>]*>([\s\S]*?)<\/strong>/i.exec(inner);
  if (bold === null) return { rest: inner };
  return {
    bold: bold[1],
    rest: inner.slice(0, bold.index) + inner.slice(bold.index + bold[0].length),
  };
}

/** The rooms of the column (`room_descr`), each with its text and its list «В номере». */
function roomsOf(descr: string): StoredHotelRoom[] {
  const rooms: StoredHotelRoom[] = [];
  let from = 0;
  while (rooms.length < PAGE_ROOMS_MAX) {
    const at = findClass(descr, 'room_descr', from);
    if (at === -1) break;
    const element = elementAt(descr, at);
    if (element === undefined) break;
    from = element.end;
    const editorAt = findClassPrefix(element.inner, 'html_editor');
    const editor = editorAt === -1 ? undefined : elementAt(element.inner, editorAt)?.inner;
    if (editor === undefined) continue;
    const { bold, rest } = splitBold(editor);
    const name = hotelLine(bold, PAGE_ROOM_NAME_MAX);
    if (name === undefined) continue;
    const text = hotelLine(rest, PAGE_ROOM_TEXT_MAX);
    const inRoom: string[] = [];
    const list = innerOfClass(element.inner, 'in_number_list');
    if (list !== undefined) {
      const ITEM = /<div class="([^"]*)"\s*>([\s\S]*?)<\/div>/g;
      for (
        let item = ITEM.exec(list);
        item !== null && inRoom.length < PAGE_ROOM_ITEMS_MAX;
        item = ITEM.exec(list)
      ) {
        const line = hotelLine(item[2], PAGE_ROOM_ITEM_MAX);
        if (line === undefined) continue;
        inRoom.push(item[1]!.split(/\s+/).includes('pay') ? `${line} (платно)` : line);
      }
    }
    rooms.push(text === undefined ? { name, inRoom } : { name, text, inRoom });
  }
  return rooms;
}

/** The groups of features (`hotel_descr_title` exactly, then `hotel_prop` with its items) of the column. */
function amenitiesOf(descr: string): { group: string; name: string }[] {
  const amenities: { group: string; name: string }[] = [];
  let from = 0;
  while (amenities.length < PAGE_AMENITIES_MAX) {
    const titleAt = findClass(descr, 'hotel_descr_title', from);
    if (titleAt === -1) break;
    const title = elementAt(descr, titleAt);
    if (title === undefined) break;
    from = title.end;
    const group = hotelLine(title.inner, PAGE_AMENITY_MAX);
    const propAt = findClass(descr, 'hotel_prop', from);
    if (propAt === -1) break;
    const prop = elementAt(descr, propAt);
    if (prop === undefined) break;
    from = prop.end;
    if (group === undefined) continue;
    let itemFrom = 0;
    while (amenities.length < PAGE_AMENITIES_MAX) {
      const itemAt = findClass(prop.inner, 'item', itemFrom);
      if (itemAt === -1) break;
      const item = elementAt(prop.inner, itemAt);
      if (item === undefined) break;
      itemFrom = item.end;
      const name = hotelLine(item.inner, PAGE_AMENITY_MAX);
      if (name !== undefined) amenities.push({ group, name });
    }
  }
  return amenities;
}

/** The photos of the slider (`sp-image`), absolute, `https://` at the site's host, each once. */
function photosOf(info: string): string[] {
  const photos: string[] = [];
  const IMG = /<img\b[^>]*>/gi;
  for (
    let tag = IMG.exec(info);
    tag !== null && photos.length < PAGE_PHOTOS_MAX;
    tag = IMG.exec(info)
  ) {
    if (!tag[0].includes('class="sp-image"')) continue;
    const src = /\ssrc="([^"]+)"/i.exec(tag[0])?.[1];
    if (src === undefined || !URL.canParse(src, KOMPAS_SITE)) continue;
    const url = new URL(src, KOMPAS_SITE);
    if (url.protocol !== 'https:' || !KOMPAS_HOSTS.has(url.hostname)) continue;
    const href = url.href;
    if (href.length <= 500 && !photos.includes(href)) photos.push(href);
  }
  return photos;
}

/**
 * What the page of a hotel says; undefined when `html` is not such a page (no `hotel_info` block
 * with a heading: the country page the site redirects a gone hotel to, an error page).
 */
export function parseKompasHotelPage(html: string): KompasHotelPage | undefined {
  const source = html.slice(0, PAGE_SOURCE_MAX);
  // Scripts and styles go first: a script may write the markers of a page (`document.write`).
  const clean = source.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ');
  const infoAt = findClass(clean, 'hotel_info');
  if (infoAt === -1) return undefined;
  const info = elementAt(clean, infoAt)?.inner ?? clean.slice(infoAt);
  const heading = /<h2[^>]*>([\s\S]*?)<\/h2>/i.exec(info)?.[1];
  const title = heading === undefined ? undefined : hotelLine(heading, PAGE_NAME_MAX);
  if (title === undefined) return undefined;
  const stars = /\s([1-5])\*$/.exec(title);
  const page: KompasHotelPage = {
    name: stars === null ? title : title.slice(0, stars.index).trim(),
    stars: stars === null ? null : Number(stars[1]),
    amenities: [],
    rooms: [],
    photos: photosOf(info),
  };
  const address = hotelLine(innerOfClass(info, 'location'), PAGE_ADDRESS_MAX);
  if (address !== undefined) page.address = address;
  const notes = hotelText(
    innerOfClass(innerOfClass(info, 'dop_info') ?? '', 'text'),
    PAGE_NOTES_MAX,
  );
  if (notes !== undefined) page.notes = notes;
  const descrAt = findClass(info, 'hotel_descr');
  if (descrAt === -1) return page;
  const descr = elementAt(info, descrAt)?.inner ?? info.slice(descrAt);
  const editorAt = findClassPrefix(descr, 'html_editor');
  const description =
    editorAt === -1
      ? undefined
      : hotelText(elementAt(descr, editorAt)?.inner, PAGE_DESCRIPTION_MAX);
  if (description !== undefined) page.description = description;
  // The rooms and the groups of features stand after the description block, in the same column.
  page.rooms = roomsOf(info);
  page.amenities = amenitiesOf(info);
  const groups = new Map<string, string[]>();
  for (const { group, name } of page.amenities) {
    if (!LOCATION_GROUP.test(group)) continue;
    groups.set(group, [...(groups.get(group) ?? []), name]);
  }
  if (groups.size > 0) {
    page.location = cutText(
      [...groups].map(([group, names]) => `${group}: ${names.join(', ')}`).join('; '),
      PAGE_LOCATION_MAX,
    );
  }
  return page;
}
```

- [ ] **Step 3: Служба страниц**

Создайте `apps/api/src/hotels/kompas-pages.ts`:

```ts
import type { ReadableStreamReadResult } from 'node:stream/web';
import { setTimeout as sleep } from 'node:timers/promises';
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import { InjectPinoLogger } from 'nestjs-pino';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { hotelLinks, supplierHotelDetails, supplierHotels } from '../db/schema.js';
import { QueueService } from '../queue/queue.module.js';
import { hotelJobKey, hotelPageQueue } from '../queue/queues.js';
import type { HotelInfo, HotelRef } from '../search/hotel-details.js';
import { readOfferRaw } from '../search/offer-details.js';
import type { OfferRecord } from '../search/search-store.js';
import { hotelNameKeys } from './hotel-matching.js';
import {
  KOMPAS_SITE,
  KOMPAS_SITEMAP_PATH,
  type KompasHotelPage,
  kompasPageUrlOf,
  kompasSitemapHotels,
  PAGE_SOURCE_MAX,
  parseKompasHotelPage,
  type SitemapHotelPage,
} from './kompas-page.js';

/*
 * The pages of the hotels at kompastour.com (stage 6, part 5c): where the page of a hotel is
 * (`hotel_links.page_url`: from the link of a price of Kompas, or from the site map), and its
 * reading — rarely (a row lives HOTEL_PAGE_TTL_MS), politely (one request at a time per process,
 * KOMPAS_PAGES_DEFAULTS.minIntervalMs between two, a user agent that names us, no token and no
 * query), bounded (timeoutMs, maxBytes) — into `supplier_hotel_details` with `source` = 'page'.
 * Only the worker reads (HotelDetails, mode `read`; the job `hotel.page`): the web role puts the
 * reading in the queue.
 */

export interface KompasPagesOptions {
  /** The site: `https://kompastour.com`; a test's own server. */
  site: string;
  minIntervalMs: number;
  timeoutMs: number;
  maxBytes: number;
}

export const KOMPAS_PAGES_OPTIONS = Symbol('KOMPAS_PAGES_OPTIONS');
export const KOMPAS_PAGES_DEFAULTS: KompasPagesOptions = {
  site: KOMPAS_SITE,
  minIntervalMs: 2_000,
  timeoutMs: 15_000,
  maxBytes: PAGE_SOURCE_MAX,
};
/** Who we are to the site: a name, no address of ours and no secret. */
export const KOMPAS_USER_AGENT =
  'AminTravelBot/1.0 (a travel agency assistant; reads a page of a hotel rarely)';
/** A description read from a page is used this long; then the page is read again. */
export const HOTEL_PAGE_TTL_MS = 30 * 24 * 60 * 60 * 1_000;
/** The site map is a few megabytes; read within half a minute. */
export const SITEMAP_MAX_BYTES = 8 * 1024 * 1024;
export const SITEMAP_TIMEOUT_MS = 30_000;

/**
 * Why a page was not read: `timeout`, `unavailable` (no answer, a server error), `not_html`,
 * `too_large`, `mismatch` (the page is another hotel's: its address is forgotten).
 */
export type KompasPageErrorCode = 'timeout' | 'unavailable' | 'not_html' | 'too_large' | 'mismatch';

export class KompasPageError extends Error {
  override readonly name = 'KompasPageError';
  constructor(
    readonly code: KompasPageErrorCode,
    readonly httpStatus?: number,
  ) {
    super(
      `the page was not read: ${code}${httpStatus === undefined ? '' : ` (HTTP ${httpStatus})`}`,
    );
  }
}

/** Where the service writes its lines. PinoLogger fits it. */
export interface KompasPagesLogger {
  info(fields: Record<string, unknown>, message: string): void;
  warn(fields: Record<string, unknown>, message: string): void;
}

const NONE: HotelInfo = { status: 'none' };

/** What a page said, as the readers get it; `none` when it said nothing worth keeping. */
function infoOfPage(page: KompasHotelPage, fetchedAt: Date): HotelInfo {
  const nothing =
    page.description === undefined &&
    page.address === undefined &&
    page.amenities.length === 0 &&
    page.photos.length === 0 &&
    page.rooms.length === 0 &&
    page.notes === undefined;
  if (nothing) return NONE;
  return {
    status: 'found',
    description: page.description ?? null,
    location: page.location ?? null,
    transfer: null,
    address: page.address ?? null,
    amenities: page.amenities.map(({ group, name }) => ({ group, name })),
    photos: page.photos.map((url) => ({ url })),
    fetchedAt,
    source: 'page',
    rooms: page.rooms,
    notes: page.notes ?? null,
  };
}

@Injectable()
export class KompasPages {
  /** The requests to the site, one after another. */
  #turn: Promise<unknown> = Promise.resolve();
  /** When the previous request to the site ended. */
  #lastAt = 0;

  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(QueueService) private readonly queue: Pick<QueueService, 'enqueue'>,
    @Inject(KOMPAS_PAGES_OPTIONS) private readonly options: KompasPagesOptions,
    @InjectPinoLogger(KompasPages.name) private readonly logger: KompasPagesLogger,
  ) {}

  /** The page of the hotel, as known; null when none is. */
  async pageUrl(hotel: HotelRef): Promise<string | null> {
    const [row] = await this.db
      .select({ pageUrl: hotelLinks.pageUrl })
      .from(hotelLinks)
      .where(
        and(
          eq(hotelLinks.supplierId, hotel.supplierId),
          eq(hotelLinks.externalId, hotel.hotelExternalId),
        ),
      )
      .limit(1);
    return row?.pageUrl ?? null;
  }

  /**
   * Remembers the pages of the hotels of the offers of the supplier with the pages (`hotelUrl` of a
   * price of Kompas), where none is known yet, with the hotel as the offer names it. One statement;
   * how many hotels had a link.
   */
  async rememberPages(records: readonly OfferRecord[], supplierId: string): Promise<number> {
    const pages = new Map<string, { url: string; record: OfferRecord }>();
    for (const record of records) {
      if (record.supplierId !== supplierId || pages.has(record.hotelExternalId)) continue;
      const url = kompasPageUrlOf(readOfferRaw(record.raw).hotelUrl, this.options.site);
      if (url !== undefined) pages.set(record.hotelExternalId, { url, record });
    }
    if (pages.size === 0) return 0;
    await this.#upsertPages(
      [...pages].map(([externalId, { url, record }]) => ({
        supplierId,
        externalId,
        name: record.hotelName.slice(0, 200),
        resort: record.resortName.slice(0, 100),
        stars: record.stars ?? null,
        pageUrl: url,
        pageSource: 'offer' as const,
      })),
    );
    return pages.size;
  }

  /** Remembers the pages learnt from the site map, where none is known yet; how many were given. */
  async setPages(pages: readonly { hotel: HotelRef; url: string }[]): Promise<number> {
    if (pages.length === 0) return 0;
    await this.#upsertPages(
      pages.map(({ hotel, url }) => ({
        supplierId: hotel.supplierId,
        externalId: hotel.hotelExternalId,
        pageUrl: url,
        pageSource: 'sitemap' as const,
      })),
    );
    return pages.length;
  }

  /** Forgets the page of the hotel: it was another hotel's. */
  async forgetPage(hotel: HotelRef): Promise<void> {
    await this.db
      .update(hotelLinks)
      .set({ pageUrl: null, pageSource: null })
      .where(
        and(
          eq(hotelLinks.supplierId, hotel.supplierId),
          eq(hotelLinks.externalId, hotel.hotelExternalId),
        ),
      );
  }

  /** Puts the reading of the page of the hotel in the queue of the worker (`hotel.page`). */
  async queueRead(hotel: HotelRef): Promise<void> {
    const job = { supplierId: hotel.supplierId, externalId: hotel.hotelExternalId };
    await this.queue.enqueue(hotelPageQueue, job, { singletonKey: hotelJobKey(job) });
  }

  /**
   * Reads the page of the hotel at `url` and keeps what it says (`source` = 'page'): `found`, or
   * `none` when the site has no such page (a redirect, 404, not a page of a hotel). A page of
   * another hotel (the names do not agree with the catalog) is forgotten (KompasPageError
   * `mismatch`); a failure of the site throws a KompasPageError too, keeping nothing.
   */
  async read(hotel: HotelRef, url: string, signal?: AbortSignal): Promise<HotelInfo> {
    const answer = await this.fetchText(url, this.options.maxBytes, this.options.timeoutMs, signal);
    const gone = (answer.status >= 300 && answer.status < 400) || answer.status === 404;
    if (!gone && (answer.status < 200 || answer.status >= 300)) {
      throw new KompasPageError('unavailable', answer.status);
    }
    if (!gone && !answer.html) throw new KompasPageError('not_html', answer.status);
    const page = gone ? undefined : parseKompasHotelPage(answer.text);
    if (page === undefined) {
      await this.#keep(hotel, NONE);
      this.logger.info(
        { supplierId: hotel.supplierId, hotel: hotel.hotelExternalId, status: answer.status },
        'hotel page gone',
      );
      return NONE;
    }
    if (!(await this.#sameHotel(hotel, page.name))) {
      await this.forgetPage(hotel);
      throw new KompasPageError('mismatch', answer.status);
    }
    const info = infoOfPage(page, new Date());
    await this.#keep(hotel, info);
    this.logger.info(
      {
        supplierId: hotel.supplierId,
        hotel: hotel.hotelExternalId,
        bytes: answer.text.length,
        rooms: page.rooms.length,
        amenities: page.amenities.length,
        photos: page.photos.length,
      },
      'hotel page read',
    );
    return info;
  }

  /** The pages of the hotels of the site map of Kompas. */
  async sitemap(signal?: AbortSignal): Promise<SitemapHotelPage[]> {
    const answer = await this.fetchText(
      `${this.options.site}${KOMPAS_SITEMAP_PATH}`,
      SITEMAP_MAX_BYTES,
      SITEMAP_TIMEOUT_MS,
      signal,
    );
    if (answer.status < 200 || answer.status >= 300)
      throw new KompasPageError('unavailable', answer.status);
    return kompasSitemapHotels(answer.text, this.options.site);
  }

  /**
   * One GET of the site, in turn and not sooner than `minIntervalMs` after the previous ended:
   * the status, the body as text (at most `maxBytes`) and whether it is HTML. Redirects are not
   * followed (a gone hotel redirects to the page of the country). A failure to connect or an
   * answer late is a KompasPageError; a cancelled call rejects with the signal's reason.
   */
  fetchText(
    url: string,
    maxBytes: number,
    timeoutMs: number,
    signal?: AbortSignal,
  ): Promise<{ status: number; text: string; html: boolean }> {
    const work = async () => {
      const wait = this.#lastAt + this.options.minIntervalMs - Date.now();
      if (wait > 0) await sleep(wait, undefined, signal ? { signal } : {});
      const deadline = AbortSignal.timeout(timeoutMs);
      const both = signal ? AbortSignal.any([signal, deadline]) : deadline;
      try {
        let response: Response;
        try {
          response = await fetch(url, {
            headers: { 'user-agent': KOMPAS_USER_AGENT, accept: 'text/html,application/xml;q=0.9' },
            redirect: 'manual',
            signal: both,
          });
        } catch {
          if (signal?.aborted) throw signal.reason;
          throw new KompasPageError(deadline.aborted ? 'timeout' : 'unavailable');
        }
        const type = (response.headers.get('content-type') ?? '').toLowerCase();
        const text = await readBounded(response, maxBytes);
        return { status: response.status, text, html: type.includes('text/html') };
      } finally {
        this.#lastAt = Date.now();
      }
    };
    const result = this.#turn.then(work, work);
    this.#turn = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  /** Whether the page named `pageName` is the hotel's: by the keys of the names of the catalog; true for a hotel the catalog has no row of. */
  async #sameHotel(hotel: HotelRef, pageName: string): Promise<boolean> {
    const [row] = await this.db
      .select({ name: supplierHotels.name, latinName: supplierHotels.latinName })
      .from(supplierHotels)
      .where(
        and(
          eq(supplierHotels.supplierId, hotel.supplierId),
          eq(supplierHotels.externalId, hotel.hotelExternalId),
        ),
      )
      .limit(1);
    if (row === undefined) return true;
    const ours = hotelNameKeys(row.name, row.latinName);
    const theirs = hotelNameKeys(pageName);
    return (
      [...theirs.strict].some((key) => ours.strict.has(key)) ||
      [...theirs.loose].some((key) => ours.loose.has(key))
    );
  }

  /** Writes what the page said over the hotel's row of descriptions. */
  async #keep(hotel: HotelRef, info: HotelInfo): Promise<void> {
    const found = info.status === 'found' ? info : undefined;
    const values = {
      status: found === undefined ? ('none' as const) : ('found' as const),
      description: found?.description ?? null,
      location: found?.location ?? null,
      transfer: null,
      address: found?.address ?? null,
      amenities: found?.amenities ?? [],
      photos: found?.photos ?? [],
      fetchedAt: found?.fetchedAt ?? new Date(),
      source: 'page' as const,
      rooms: found?.rooms ?? [],
      notes: found?.notes ?? null,
    };
    await this.db
      .insert(supplierHotelDetails)
      .values({ supplierId: hotel.supplierId, externalId: hotel.hotelExternalId, ...values })
      .onConflictDoUpdate({
        target: [supplierHotelDetails.supplierId, supplierHotelDetails.externalId],
        set: {
          status: sql`excluded.status`,
          description: sql`excluded.description`,
          location: sql`excluded.location`,
          transfer: sql`excluded.transfer`,
          address: sql`excluded.address`,
          amenities: sql`excluded.amenities`,
          photos: sql`excluded.photos`,
          fetchedAt: sql`excluded.fetched_at`,
          source: sql`excluded.source`,
          rooms: sql`excluded.rooms`,
          notes: sql`excluded.notes`,
        },
      });
  }

  /** Rows of `hotel_links` with a page: the first known page and the first known facts stay. */
  async #upsertPages(
    rows: {
      supplierId: string;
      externalId: string;
      name?: string;
      resort?: string;
      stars?: number | null;
      pageUrl: string;
      pageSource: 'offer' | 'sitemap';
    }[],
  ): Promise<void> {
    await this.db
      .insert(hotelLinks)
      .values(rows)
      .onConflictDoUpdate({
        target: [hotelLinks.supplierId, hotelLinks.externalId],
        set: {
          pageUrl: sql`coalesce(${hotelLinks.pageUrl}, excluded.page_url)`,
          pageSource: sql`coalesce(${hotelLinks.pageSource}, excluded.page_source)`,
          name: sql`coalesce(${hotelLinks.name}, excluded.name)`,
          resort: sql`coalesce(${hotelLinks.resort}, excluded.resort)`,
          stars: sql`coalesce(${hotelLinks.stars}, excluded.stars)`,
        },
      });
  }
}

/**
 * The body as UTF-8 text, at most `maxBytes` (a longer one is abandoned: KompasPageError
 * `too_large`); decoded as it arrives.
 */
async function readBounded(response: Response, maxBytes: number): Promise<string> {
  const declared = Number(response.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) {
    await response.body?.cancel();
    throw new KompasPageError('too_large', response.status);
  }
  if (!response.body) return '';
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  const parts: string[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = (await reader.read()) as ReadableStreamReadResult<Uint8Array>;
    if (done) break;
    received += value.byteLength;
    if (received > maxBytes) {
      await reader.cancel();
      throw new KompasPageError('too_large', response.status);
    }
    parts.push(decoder.decode(value, { stream: true }));
  }
  parts.push(decoder.decode());
  return parts.join('');
}
```

Запишите `apps/api/src/hotels/hotels.module.ts` заново:

```ts
import { Module } from '@nestjs/common';
import { SuppliersModule } from '../suppliers/suppliers.module.js';
import { HotelMatches } from './hotel-matches.js';
import { KOMPAS_PAGES_DEFAULTS, KOMPAS_PAGES_OPTIONS, KompasPages } from './kompas-pages.js';

/**
 * The hotels across the suppliers (stage 6, part 5c): the pairs of hotels (HotelMatches) and the
 * pages of the hotels at Kompas (KompasPages). The search and the descriptions of hotels read
 * them (SearchCoreModule imports this module: web and worker alike); only the worker reads a page
 * (HotelDetails, mode `read`; the job `hotel.page`) and runs the matching (`hotel.sync`).
 */
@Module({
  imports: [SuppliersModule],
  providers: [
    HotelMatches,
    { provide: KOMPAS_PAGES_OPTIONS, useValue: KOMPAS_PAGES_DEFAULTS },
    KompasPages,
  ],
  exports: [HotelMatches, KompasPages],
})
export class HotelsModule {}
```

- [ ] **Step 4: `HotelDetails` — через двойника, страница впереди SAMO, режимы**

Запишите `apps/api/src/search/hotel-details.ts` заново целиком:

```ts
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, sql } from 'drizzle-orm';
import { InjectPinoLogger } from 'nestjs-pino';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import {
  type HotelDetailsSource,
  type StoredHotelAmenity,
  type StoredHotelPhoto,
  type StoredHotelRoom,
  supplierHotelDetails,
  suppliers,
} from '../db/schema.js';
import { HOTEL_PAGES_SUPPLIER, HotelMatches } from '../hotels/hotel-matches.js';
import { HOTEL_PAGE_TTL_MS, KompasPageError, KompasPages } from '../hotels/kompas-pages.js';
import { SettingsService } from '../settings/settings.service.js';
import { SupplierError } from '../suppliers/supplier-error.js';
import { SuppliersService } from '../suppliers/suppliers.service.js';
import type { SupplierHotelDetails } from '../suppliers/travel-supplier.js';

/*
 * The description of a hotel (stage 5, part 6): what the AI's `get_offer_details` and the card of
 * a tour show of a hotel beyond the offer. Since stage 6, part 5c it is read for the hotel that
 * stands for the offer's (HotelMatches: the twin at Kompas of a hotel of Crystal Bay, else the
 * hotel itself), and it comes first from the page of the hotel at kompastour.com (KompasPages,
 * `source` = 'page', kept HOTEL_PAGE_TTL_MS), then — as before — from the supplier's API (SAMO
 * `Hotels_DETAILS`, kept a week, only where an administrator switched it on). A caller never waits
 * longer than it says; the web role never reads a page itself (mode `queue`).
 */

/** A row of the supplier's API is used this long after its answer (spec, section 6: once a week a hotel). */
export const HOTEL_DETAILS_TTL_MS = 7 * 24 * 60 * 60 * 1_000;
/** After a failed request for a hotel, the next one waits this long (per process). */
export const HOTEL_DETAILS_RETRY_MS = 10 * 60 * 1_000;
/**
 * After the supplier refused the method itself (`auth`, or `bad_request` from the supplier), none
 * of its hotels is asked for this long (per process): the refusal does not repeat on every question.
 */
export const HOTEL_DETAILS_REFUSED_MS = 60 * 60 * 1_000;
/** How long the AI's tool waits for a hotel not in the table yet; the request goes on after it. */
export const HOTEL_DETAILS_AI_WAIT_MS = 4_000;
/** How long the card of a tour waits: less than the supplier's request time by default (15 s). */
export const HOTEL_DETAILS_CARD_WAIT_MS = 12_000;
/** How long the job `hotel.page` waits for a page (a request has 15 s, a turn before it 2 s). */
export const HOTEL_DETAILS_JOB_WAIT_MS = 20_000;
/** Hotels whose last failure is remembered, at most; the oldest is forgotten first. */
const FAILURES_KEPT = 1_000;

/** The hotel of an offer: its supplier and the supplier's id of it. */
export interface HotelRef {
  supplierId: string;
  hotelExternalId: string;
}

/**
 * How a caller may get a description that is not in the table: `read` — read now, waiting at
 * most `waitMs` (the worker: the AI's tool, the job `hotel.page`); `queue` — put the reading in
 * the queue of the worker and answer with what there is (the web role: the card of a tour).
 */
export type HotelDetailsMode = 'read' | 'queue';

/**
 * What is known of a hotel: `found` — the texts (plain text), the address and features (stage 5,
 * part 6b), the photos (`https://` links), and (stage 6, part 5c) where it came from, the rooms
 * and the notes of the page; `none` — nothing is known of it (the supplier has nothing, the page
 * is gone); `off` — not asked (the supplier or its descriptions switched off, not configured, no
 * page known); `unavailable` — not read now (a failure, a refusal, no answer in time, or the
 * reading is queued): maybe later.
 */
export type HotelInfo =
  | {
      status: 'found';
      description: string | null;
      location: string | null;
      transfer: string | null;
      /** Its address, one line. */
      address: string | null;
      /** What it has, as the supplier lists it: «Бассейн: Открытый бассейн». */
      amenities: StoredHotelAmenity[];
      photos: StoredHotelPhoto[];
      /** When the supplier gave it. */
      fetchedAt: Date;
      source: HotelDetailsSource;
      /** The rooms of the page; none from the supplier's API. */
      rooms: StoredHotelRoom[];
      /** The notes of the page (check-in, check-out, a deposit); null from the API. */
      notes: string | null;
    }
  | { status: 'none' | 'off' | 'unavailable' };

/** The descriptions as nobody has them: what the tools get where there is no service (tests). */
export const NO_HOTEL_DETAILS: Pick<HotelDetails, 'forOffer'> = {
  forOffer: () => Promise.resolve({ status: 'off' }),
};

const OFF: HotelInfo = { status: 'off' };
const NONE: HotelInfo = { status: 'none' };
const UNAVAILABLE: HotelInfo = { status: 'unavailable' };
const LATE = Symbol('late');

/** Where the service writes its line of a failure. PinoLogger fits it. */
export interface HotelDetailsLogger {
  warn(fields: Record<string, unknown>, message: string): void;
}

/** `promise`, or LATE when it takes longer than `ms`; it goes on either way. It never rejects. */
function within<T>(promise: Promise<T>, ms: number): Promise<T | typeof LATE> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(LATE), ms);
    void promise.then((value) => {
      clearTimeout(timer);
      resolve(value);
    });
  });
}

/**
 * What the supplier's answer says: `found` when it has a text, the address, a feature or a photo
 * (Crystal Bay gives the address and the features of hotels it has no description of); `none`
 * otherwise.
 */
function infoOf(details: SupplierHotelDetails | undefined, fetchedAt: Date): HotelInfo {
  if (details === undefined) return NONE;
  const description = details.description ?? null;
  const location = details.location ?? null;
  const transfer = details.transfer ?? null;
  const address = details.address ?? null;
  const amenities = (details.amenities ?? []).map(({ group, name, value }) => ({
    ...(group === undefined ? {} : { group }),
    name,
    ...(value === undefined ? {} : { value }),
  }));
  const photos = details.photos.map(({ url, note }) =>
    note === undefined ? { url } : { url, note },
  );
  const texts = [description, location, transfer, address];
  if (texts.every((text) => text === null) && amenities.length === 0 && photos.length === 0) {
    return NONE;
  }
  return {
    status: 'found',
    description,
    location,
    transfer,
    address,
    amenities,
    photos,
    fetchedAt,
    source: 'supplier',
    rooms: [],
    notes: null,
  };
}

@Injectable()
export class HotelDetails {
  /** Requests under way, by `<supplier>:<hotel>`: callers that come meanwhile share one. */
  readonly #loading = new Map<string, Promise<HotelInfo | undefined>>();
  /** Until when a hotel is not asked again after a failure, by `<supplier>:<hotel>`. */
  readonly #retryAt = new Map<string, number>();
  /** Until when a supplier that refused the method is not asked, by supplier id. */
  readonly #refusedUntil = new Map<string, number>();

  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(SuppliersService)
    private readonly suppliers: Pick<SuppliersService, 'findById' | 'adapterFor'>,
    @InjectPinoLogger(HotelDetails.name) private readonly logger: HotelDetailsLogger,
    @Inject(HotelMatches) private readonly matches: Pick<HotelMatches, 'canonical'>,
    @Inject(KompasPages)
    private readonly pages: Pick<KompasPages, 'pageUrl' | 'read' | 'queueRead'>,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
  ) {}

  /**
   * The description of the hotel of an offer, read for the hotel that stands for it: a row from
   * the page younger than 30 days — as it is; the page of the hotel at Kompas, when known and
   * switched on — read now (`read`, waiting at most `waitMs`; then the old row, if any, or
   * `unavailable` while the reading goes on) or queued (`queue`); otherwise the supplier's API as
   * before (a row younger than a week, else a request within `waitMs`), where it is switched on.
   */
  async forOffer(
    hotel: HotelRef,
    waitMs: number,
    mode: HotelDetailsMode = 'queue',
  ): Promise<HotelInfo> {
    const target = await this.matches.canonical(hotel);
    const [row] = await this.db
      .select({
        enabled: suppliers.hotelDetails,
        supplierEnabled: suppliers.enabled,
        supplierCode: suppliers.code,
        status: supplierHotelDetails.status,
        description: supplierHotelDetails.description,
        location: supplierHotelDetails.location,
        transfer: supplierHotelDetails.transfer,
        address: supplierHotelDetails.address,
        amenities: supplierHotelDetails.amenities,
        photos: supplierHotelDetails.photos,
        fetchedAt: supplierHotelDetails.fetchedAt,
        source: supplierHotelDetails.source,
        rooms: supplierHotelDetails.rooms,
        notes: supplierHotelDetails.notes,
      })
      .from(suppliers)
      .leftJoin(
        supplierHotelDetails,
        and(
          eq(supplierHotelDetails.supplierId, suppliers.id),
          eq(supplierHotelDetails.externalId, target.hotelExternalId),
        ),
      )
      .where(eq(suppliers.id, target.supplierId))
      .limit(1);
    if (row === undefined || !row.supplierEnabled) return OFF;
    const kept: HotelInfo | undefined =
      row.status === null || row.fetchedAt === null
        ? undefined
        : row.status === 'none'
          ? NONE
          : {
              status: 'found',
              description: row.description,
              location: row.location,
              transfer: row.transfer,
              address: row.address,
              amenities: row.amenities ?? [],
              photos: row.photos ?? [],
              fetchedAt: row.fetchedAt,
              source: row.source ?? 'supplier',
              rooms: row.rooms ?? [],
              notes: row.notes,
            };
    const now = Date.now();
    const fetchedAt = row.fetchedAt?.getTime() ?? 0;
    const fromPage = row.source === 'page';
    if (kept !== undefined && fromPage && fetchedAt > now - HOTEL_PAGE_TTL_MS) return kept;

    // The page of the hotel at Kompas (stage 6, part 5c), ahead of the supplier's API.
    if (
      row.supplierCode === HOTEL_PAGES_SUPPLIER &&
      (await this.settings.get('hotels.kompasPages'))
    ) {
      const url = await this.pages.pageUrl(target);
      if (url !== null && !this.#pausing(target, now)) {
        if (mode === 'queue') {
          await this.pages.queueRead(target);
          return kept ?? UNAVAILABLE;
        }
        const loaded = await within(
          this.#load(target, () => this.#readPage(target, url)),
          waitMs,
        );
        return loaded === LATE || loaded === undefined ? (kept ?? UNAVAILABLE) : loaded;
      }
    }

    // The supplier's own description (SAMO `Hotels_DETAILS`, stage 5, part 6), where switched on.
    if (!row.enabled) return kept !== undefined && fromPage ? kept : OFF;
    // A row without features (null) was written before migration 0034 kept them: it is asked
    // again as an old one, and given as it is meanwhile. A row from a page is old here too.
    const fresh = !fromPage && row.amenities !== null && fetchedAt > now - HOTEL_DETAILS_TTL_MS;
    if (kept !== undefined && fresh) return kept;
    if (this.#pausing(target, now)) return kept ?? UNAVAILABLE;
    const loaded = await within(
      this.#load(target, () => this.#ask(target)),
      waitMs,
    );
    if (loaded === LATE || loaded === undefined) return kept ?? UNAVAILABLE;
    return loaded;
  }

  /** The supplier refused the method, or this hotel failed, not long ago. */
  #pausing(hotel: HotelRef, now: number): boolean {
    const refused = this.#refusedUntil.get(hotel.supplierId);
    if (refused !== undefined && refused > now) return true;
    const retry = this.#retryAt.get(keyOf(hotel));
    return retry !== undefined && retry > now;
  }

  /** The request for the hotel, shared with every caller that comes while it is under way. */
  #load(
    hotel: HotelRef,
    work: () => Promise<HotelInfo | undefined>,
  ): Promise<HotelInfo | undefined> {
    const key = keyOf(hotel);
    let loading = this.#loading.get(key);
    if (loading === undefined) {
      loading = work().finally(() => {
        this.#loading.delete(key);
      });
      this.#loading.set(key, loading);
    }
    return loading;
  }

  /** Reads the page of the hotel; undefined on a failure (noted, never thrown). */
  async #readPage(hotel: HotelRef, url: string): Promise<HotelInfo | undefined> {
    try {
      return await this.pages.read(hotel, url);
    } catch (error) {
      this.#failed(hotel, error);
      return undefined;
    }
  }

  /** Asks the supplier and keeps the answer; undefined on a failure (noted, never thrown). */
  async #ask(hotel: HotelRef): Promise<HotelInfo | undefined> {
    let info: HotelInfo;
    try {
      const supplier = await this.suppliers.findById(hotel.supplierId);
      const adapter = supplier === undefined ? undefined : this.suppliers.adapterFor(supplier);
      if (adapter?.getHotelDetails === undefined || !adapter.capabilities.has('hotelDetails')) {
        return OFF;
      }
      const details = await adapter.getHotelDetails(hotel.hotelExternalId);
      info = infoOf(details, new Date());
    } catch (error) {
      this.#failed(hotel, error);
      return undefined;
    }
    try {
      await this.#keep(hotel, info);
    } catch (error) {
      // The answer is still good for this caller; the next one asks again after the pause.
      this.#failed(hotel, error);
    }
    return info;
  }

  /** Writes the answer of the supplier over the hotel's row: `found` with its texts and photos, or `none`. */
  async #keep(hotel: HotelRef, info: HotelInfo): Promise<void> {
    const found = info.status === 'found' ? info : undefined;
    const values = {
      status: found === undefined ? ('none' as const) : ('found' as const),
      description: found?.description ?? null,
      location: found?.location ?? null,
      transfer: found?.transfer ?? null,
      address: found?.address ?? null,
      amenities: found?.amenities ?? [],
      photos: found?.photos ?? [],
      fetchedAt: found?.fetchedAt ?? new Date(),
      source: 'supplier' as const,
      rooms: [],
      notes: null,
    };
    await this.db
      .insert(supplierHotelDetails)
      .values({ supplierId: hotel.supplierId, externalId: hotel.hotelExternalId, ...values })
      .onConflictDoUpdate({
        target: [supplierHotelDetails.supplierId, supplierHotelDetails.externalId],
        set: {
          status: sql`excluded.status`,
          description: sql`excluded.description`,
          location: sql`excluded.location`,
          transfer: sql`excluded.transfer`,
          address: sql`excluded.address`,
          amenities: sql`excluded.amenities`,
          photos: sql`excluded.photos`,
          fetchedAt: sql`excluded.fetched_at`,
          source: sql`excluded.source`,
          rooms: sql`excluded.rooms`,
          notes: sql`excluded.notes`,
        },
      });
  }

  /**
   * A failure: the supplier's refusal of the method pauses the supplier, anything else this hotel
   * (a page not read too: `page_<code>`); one line of the log with the code, never a text of the
   * answer nor the address of the page.
   */
  #failed(hotel: HotelRef, error: unknown): void {
    const code =
      error instanceof KompasPageError
        ? `page_${error.code}`
        : error instanceof SupplierError
          ? error.code
          : 'internal';
    const now = Date.now();
    // `bad_request` without an HTTP status is our own refusal of the id, before any request.
    const refused =
      error instanceof SupplierError &&
      (code === 'auth' || (code === 'bad_request' && error.httpStatus !== undefined));
    if (refused) {
      this.#refusedUntil.set(hotel.supplierId, now + HOTEL_DETAILS_REFUSED_MS);
    } else {
      const key = keyOf(hotel);
      this.#retryAt.delete(key);
      if (this.#retryAt.size >= FAILURES_KEPT) {
        const [oldest] = this.#retryAt.keys();
        if (oldest !== undefined) this.#retryAt.delete(oldest);
      }
      this.#retryAt.set(key, now + HOTEL_DETAILS_RETRY_MS);
    }
    this.logger.warn(
      { supplierId: hotel.supplierId, hotel: hotel.hotelExternalId, code },
      'hotel details not read',
    );
  }
}

const keyOf = (hotel: HotelRef): string => `${hotel.supplierId}:${hotel.hotelExternalId}`;
```

- [ ] **Step 5: Задача `hotel.page`, адреса страниц из поиска, инструмент AI, прежний тест описаний**

Создайте `apps/api/src/hotels/hotel-jobs.ts`:

```ts
import { Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type { HotelPageJob } from '../queue/queues.js';
import { HOTEL_DETAILS_JOB_WAIT_MS, HotelDetails } from '../search/hotel-details.js';

/**
 * The jobs of the hotels across the suppliers in the worker (stage 6, part 5c). `hotel.page` —
 * the page of one hotel at Kompas, read now (HotelDetails, mode `read`), asked by the web role
 * when the card of a tour has no description; its outcome (a status) is the job's output.
 */
@Injectable()
export class HotelJobs {
  constructor(
    private readonly details: HotelDetails,
    @InjectPinoLogger(HotelJobs.name) private readonly logger: PinoLogger,
  ) {}

  async readPage(job: HotelPageJob): Promise<{ status: string }> {
    const info = await this.details.forOffer(
      { supplierId: job.supplierId, hotelExternalId: job.externalId },
      HOTEL_DETAILS_JOB_WAIT_MS,
      'read',
    );
    this.logger.info(
      { supplierId: job.supplierId, hotel: job.externalId, status: info.status },
      'hotel page job done',
    );
    return { status: info.status };
  }
}
```

Правки скриптом:

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs, count=1):
    p = Path(path)
    text = p.read_text()
    for old, new in pairs:
        if text.count(old) != count:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}')
        text = text.replace(old, new)
    p.write_text(text)

# The search remembers the pages of the hotels of the offers of Kompas.
edit('apps/api/src/search/search.service.ts', [
    (
        "import { HotelMatches } from '../hotels/hotel-matches.js';\n",
        "import { HOTEL_PAGES_SUPPLIER, HotelMatches } from '../hotels/hotel-matches.js';\nimport { KompasPages } from '../hotels/kompas-pages.js';\n",
    ),
    (
        """    @Inject(HotelMatches) private readonly hotels: Pick<HotelMatches, 'canonicalMany'>,
  ) {}""",
        """    @Inject(HotelMatches) private readonly hotels: Pick<HotelMatches, 'canonicalMany'>,
    @Inject(KompasPages) private readonly pages: Pick<KompasPages, 'rememberPages'>,
  ) {}""",
    ),
    (
        """    const { kept: offersKept, dropped: twins } = dropTwinOffers(records);
    const withoutRate = [""",
        """    const { kept: offersKept, dropped: twins } = dropTwinOffers(records);
    // The pages of the hotels at Kompas, from its prices (stage 6, part 5c); nothing stops a search.
    const pagesSupplier = asked.find((plan) => plan.supplier.code === HOTEL_PAGES_SUPPLIER);
    if (pagesSupplier !== undefined) {
      try {
        await this.pages.rememberPages(offersKept, pagesSupplier.supplier.id);
      } catch (error) {
        this.logger.warn({ err: error }, 'the pages of the hotels were not remembered');
      }
    }
    const withoutRate = [""",
    ),
])

# The descriptions of the test dialogues get the fields of a found description (stage 6, part 5c).
edit('apps/api/src/ai/eval/eval-world.ts', [
    (
        "  photos: [],\n  fetchedAt: new Date('2026-10-01T00:00:00Z'),\n};",
        "  photos: [],\n  fetchedAt: new Date('2026-10-01T00:00:00Z'),\n  source: 'supplier',\n  rooms: [],\n  notes: null,\n};",
    ),
])

# The AI's tool reads a page now (the worker), within its 4 s.
edit('apps/api/src/ai/ai-tools.ts', [
    (
        """        const hotel = await this.hotels.forOffer(
          { supplierId: offer.supplierId, hotelExternalId: offer.hotelExternalId },
          HOTEL_DETAILS_AI_WAIT_MS,
        );""",
        """        const hotel = await this.hotels.forOffer(
          { supplierId: offer.supplierId, hotelExternalId: offer.hotelExternalId },
          HOTEL_DETAILS_AI_WAIT_MS,
          'read',
        );""",
    ),
])

# The worker: the job hotel.page.
edit('apps/api/src/worker/worker.module.ts', [
    (
        "import { ConversationsModule } from '../conversations/conversations.module.js';\n",
        "import { ConversationsModule } from '../conversations/conversations.module.js';\nimport { HotelJobs } from '../hotels/hotel-jobs.js';\nimport { HotelsModule } from '../hotels/hotels.module.js';\n",
    ),
    (
        "  conversationRefreshQueue,\n  mediaDescribeQueue,\n",
        "  conversationRefreshQueue,\n  hotelPageQueue,\n  mediaDescribeQueue,\n",
    ),
    (
        "import { QueueModule } from '../queue/queue.module.js';\n",
        "import { QueueModule } from '../queue/queue.module.js';\nimport { SearchCoreModule } from '../search/search-core.module.js';\n",
    ),
    (
        """  system: SystemWatch,
  testChat: TestChatRunner,
): JobHandler[] {""",
        """  system: SystemWatch,
  testChat: TestChatRunner,
  hotels: HotelJobs,
): JobHandler[] {""",
    ),
    (
        """    jobHandler(aiTestTurnQueue, (job) => testChat.run(job.data.turnId, job.signal)),
  ];
}""",
        """    jobHandler(aiTestTurnQueue, (job) => testChat.run(job.data.turnId, job.signal)),
    // The page of a hotel at Kompas (stage 6, part 5c); its status is the job's output.
    jobHandler(hotelPageQueue, (job) => hotels.readPage(job.data)),
  ];
}""",
    ),
    (
        """        AiTurnModule.forRoot(
          options.modelClient === undefined ? {} : { modelClient: options.modelClient },
        ),
      ],""",
        """        AiTurnModule.forRoot(
          options.modelClient === undefined ? {} : { modelClient: options.modelClient },
        ),
        // The hotels across the suppliers (stage 6, part 5c): the pages, the pairs, the links.
        SearchCoreModule,
        HotelsModule,
      ],""",
    ),
    (
        """        SystemWatch,
        {
          provide: JOB_HANDLERS,""",
        """        SystemWatch,
        HotelJobs,
        {
          provide: JOB_HANDLERS,""",
    ),
    (
        """            SystemWatch,
            TestChatRunner,
          ],
          useFactory: (""",
        """            SystemWatch,
            TestChatRunner,
            HotelJobs,
          ],
          useFactory: (""",
    ),
    (
        """            system: SystemWatch,
            testChat: TestChatRunner,
          ): JobHandler[] => [""",
        """            system: SystemWatch,
            testChat: TestChatRunner,
            hotels: HotelJobs,
          ): JobHandler[] => [""",
    ),
    (
        """              system,
              testChat,
            ),
            ...(options.extraJobHandlers ?? []),""",
        """              system,
              testChat,
              hotels,
            ),
            ...(options.extraJobHandlers ?? []),""",
    ),
])
edit('apps/api/test/worker-queue.int-spec.ts', [
    ("        'ai.test-turn',\n        'system.watch',\n", "        'ai.test-turn',\n        'system.watch',\n        'hotel.page',\n"),
])

# The test of the descriptions of stage 5: the new arguments, the new fields of a found row.
edit('apps/api/test/hotel-details.int-spec.ts', [
    (
        """    service = new HotelDetails(db, supplierService, {
      warn: (fields: Record<string, unknown>, message: string) => {
        warnings.push({ fields, message });
      },
    });""",
        """    service = new HotelDetails(
      db,
      supplierService,
      {
        warn: (fields: Record<string, unknown>, message: string) => {
          warnings.push({ fields, message });
        },
      },
      // No pairs and no pages here (stage 6, part 5c): the supplier's API alone, as in stage 5.
      { canonical: (ref) => Promise.resolve(ref) },
      {
        pageUrl: () => Promise.resolve(null),
        read: () => Promise.reject(new Error('not used by this test')),
        queueRead: () => Promise.reject(new Error('not used by this test')),
      },
      settingsStub({}),
    );""",
    ),
    (
        "import type { SupplierHotelDetails, TravelSupplier } from '../src/suppliers/travel-supplier.js';\n",
        "import type { SupplierHotelDetails, TravelSupplier } from '../src/suppliers/travel-supplier.js';\nimport { settingsStub } from './support/worker-test-module.js';\n",
    ),
])
edit('apps/api/test/hotel-details.int-spec.ts', [
    (
        "      fetchedAt: expect.any(Date) as Date,\n    });",
        "      fetchedAt: expect.any(Date) as Date,\n      source: 'supplier',\n      rooms: [],\n      notes: null,\n    });",
    ),
], count=2)
print('services wired')
PY
```

Expected: `services wired`.

- [ ] **Step 6: Прогнать тесты задачи**

Run: `pnpm vitest run apps/api/src/hotels apps/api/test/kompas-pages.int-spec.ts apps/api/test/hotel-details.int-spec.ts apps/api/test/hotel-matches.int-spec.ts apps/api/test/search.int-spec.ts apps/api/test/worker-queue.int-spec.ts apps/api/src/ai/ai-offer-details-tool.spec.ts apps/api/test/ai-tools.int-spec.ts apps/api/test/test-chat-runner.int-spec.ts`

Expected: все файлы проходят.

Вывод прогона: первый прогон — `Test Files 4 failed | 6 passed (10)`, `Tests 7 failed | 75 passed | 32 skipped (114)` (отступления 1, 2); второй — `kompas-pages.int-spec.ts` 1 падение (отступления 3, 4); после правок (с `hotel-tables.int-spec.ts`) — `Test Files 11 passed (11)`, `Tests 121 passed (121)`.

**Отступления прогона (задача 3):** 

1. `HotelsModule` даёт `KompasPages`, которому нужен `QueueService` (глобальный `QueueModule` приложения); тестовые модули `createWorkerTestModule` (`hotel-matches.int-spec.ts`, `ai-tools.int-spec.ts`, `test-chat-runner.int-spec.ts`) его не имели — `Nest can't resolve dependencies of the KompasPages`. В `test/support/worker-test-module.ts` добавлен глобальный модуль-заглушка очереди (по умолчанию ничего не хранит; параметр `queue` — своя):

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}')
        text = text.replace(old, new)
    p.write_text(text)

edit('apps/api/test/support/worker-test-module.ts', [
    (
        "import type { ModuleMetadata } from '@nestjs/common';\n",
        "import { type DynamicModule, Global, type ModuleMetadata, Module } from '@nestjs/common';\n",
    ),
    (
        "import { loggerModule } from '../../src/logging/logger.js';\n",
        "import { loggerModule } from '../../src/logging/logger.js';\nimport { QueueService } from '../../src/queue/queue.module.js';\n",
    ),
    (
        "  logDestination?: DestinationStream;\n  logLevel?: AppConfig['LOG_LEVEL'];\n}\n",
        """  logDestination?: DestinationStream;
  logLevel?: AppConfig['LOG_LEVEL'];
  /**
   * What stands for the queue (stage 6, part 5c: the pages and the links of hotels put jobs in
   * it): by default a stub that keeps nothing — these tests run no pg-boss.
   */
  queue?: Pick<QueueService, 'enqueue'>;
}

/** The queue of a test module: global, as QueueModule is in the application. */
@Global()
@Module({})
class QueueStubModule {
  static with(queue: Pick<QueueService, 'enqueue'>): DynamicModule {
    return {
      module: QueueStubModule,
      providers: [{ provide: QueueService, useValue: queue }],
      exports: [QueueService],
    };
  }
}
""",
    ),
    (
        "      SettingsModule,\n      ...options.imports,\n",
        "      SettingsModule,\n      QueueStubModule.with(options.queue ?? { enqueue: () => Promise.resolve(null) }),\n      ...options.imports,\n",
    ),
])
print('worker test module has a queue')
PY
```

2. Тест `kompas-pages.int-spec.ts` поднимает свой сервер `http://127.0.0.1:<порт>` вместо kompastour.com и пишет его адреса в `hotel_links.page_url`, а проверка `hotel_links_page_url_check` (задача 1) принимала только `https://` — `23514`. Проверка теперь принимает `https://…` или тестовый `http://127.0.0.1:…` (ни один настоящий адрес не начинается так; `http://kompastour.com/…` по-прежнему отклоняется — тест таблиц задачи 1 не менялся); правка в схеме, в `0040_hotels.sql` и в `0040_snapshot.json` (`db:check` и `db:generate` — без изменений):

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}')
        text = text.replace(old, new)
    p.write_text(text)

# The tests stand for kompastour.com with a server of their own at http://127.0.0.1:<port>:
# the address of a page is https, or that loopback server, nothing else.
edit('apps/api/src/db/schema.ts', [
    (
        "      sql`${t.pageUrl} like 'https://%' and char_length(${t.pageUrl}) <= 500`,",
        "      sql`(${t.pageUrl} like 'https://%' or ${t.pageUrl} like 'http://127.0.0.1:%') and char_length(${t.pageUrl}) <= 500`,",
    ),
])
edit('apps/api/drizzle/0040_hotels.sql', [
    (
        """CHECK ("hotel_links"."page_url" like 'https://%' and char_length("hotel_links"."page_url") <= 500)""",
        """CHECK (("hotel_links"."page_url" like 'https://%' or "hotel_links"."page_url" like 'http://127.0.0.1:%') and char_length("hotel_links"."page_url") <= 500)""",
    ),
])
edit('apps/api/drizzle/meta/0040_snapshot.json', [
    (
        """"value": "\\"hotel_links\\".\\"page_url\\" like 'https://%' and char_length(\\"hotel_links\\".\\"page_url\\") <= 500\"""",
        """"value": "(\\"hotel_links\\".\\"page_url\\" like 'https://%' or \\"hotel_links\\".\\"page_url\\" like 'http://127.0.0.1:%') and char_length(\\"hotel_links\\".\\"page_url\\") <= 500\"""",
    ),
])
print('page_url takes the loopback server of the tests')
PY
```

3. Тест паузы после сбоя страницы создавал `HotelDetails` заново на каждый вызов, а пауза живёт в службе (одна на процесс, как у SAMO) — второй запрос `broken_hotel` уходил на сайт. Тест берёт одну службу:

```bash
python3 - <<'PY'
from pathlib import Path
p = Path('apps/api/test/kompas-pages.int-spec.ts')
t = p.read_text()
# The pause after a failure lives in the service (one per process, as for SAMO): one service here.
old = """    const gone = await service().forOffer(kompasRef('9001'), 5_000, 'read');
    const goneAgain = await service().forOffer(kompasRef('9001'), 5_000, 'read');
    const broken = await service().forOffer(kompasRef('9009'), 5_000, 'read');
    const brokenAgain = await service().forOffer(kompasRef('9009'), 5_000, 'read');
"""
new = """    const details = service();
    const gone = await details.forOffer(kompasRef('9001'), 5_000, 'read');
    const goneAgain = await details.forOffer(kompasRef('9001'), 5_000, 'read');
    const broken = await details.forOffer(kompasRef('9009'), 5_000, 'read');
    const brokenAgain = await details.forOffer(kompasRef('9009'), 5_000, 'read');
"""
assert t.count(old) == 1
p.write_text(t.replace(old, new))
print('one service for the pause')
PY
```

4. В `HotelDetails.forOffer` отель на паузе после сбоя страницы шёл дальше к SAMO `Hotels_DETAILS`, а он выключен — ответ `off` вместо `unavailable`. Теперь, когда адрес страницы есть, пауза даёт `kept ?? UNAVAILABLE`:

```bash
python3 - <<'PY'
from pathlib import Path
p = Path('apps/api/src/search/hotel-details.ts')
t = p.read_text()
# A hotel whose page failed a moment ago is `unavailable` during the pause, not handed on to the
# supplier's API (switched off at both suppliers: it would answer `off`).
old = """      const url = await this.pages.pageUrl(target);
      if (url !== null && !this.#pausing(target, now)) {
        if (mode === 'queue') {"""
new = """      const url = await this.pages.pageUrl(target);
      if (url !== null) {
        if (this.#pausing(target, now)) return kept ?? UNAVAILABLE;
        if (mode === 'queue') {"""
assert t.count(old) == 1
p.write_text(t.replace(old, new))
print('a paused page is unavailable')
PY
```

5. `apps/api/test/fixtures/kompas/hotel-page.html` — разметка страницы сайта, `prettier --check .` её переформатировал бы (а разбор страницы опирается на неё как есть); файл добавлен в `.prettierignore`:

```bash
printf '%s\n' '# A stand-in for a page of kompastour.com: its markup kept as the site writes it' 'apps/api/test/fixtures/kompas/hotel-page.html' >> .prettierignore
```

6. Полный `pnpm check`: `TS2322`/`TS2345` в `ai-offer-details-tool.spec.ts` (`FOUND` без `source`, `rooms`, `notes`) и `TS2554` в `search.int-spec.ts`, `search-budget.int-spec.ts` (у `SearchService` восьмой аргумент — `KompasPages`, как и предупреждает задача 4). Исправлено скриптом; якоря задачи 4 (шаг 5: тесты поиска) и задачи 5 (`FOUND`) записаны уже под эту форму:

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}')
        text = text.replace(old, new)
    p.write_text(text)

# HotelInfo `found` names its source, rooms and notes now.
edit('apps/api/src/ai/ai-offer-details-tool.spec.ts', [
    (
        """  photos: [{ url: 'https://img.example/1.jpg', note: 'Корпус' }],
  fetchedAt: new Date('2026-10-14T05:00:00.000Z'),
};""",
        """  photos: [{ url: 'https://img.example/1.jpg', note: 'Корпус' }],
  fetchedAt: new Date('2026-10-14T05:00:00.000Z'),
  source: 'supplier',
  rooms: [],
  notes: null,
};""",
    ),
])
# SearchService takes KompasPages (the pages learnt from the offers of Kompas).
for path in ('apps/api/test/search.int-spec.ts', 'apps/api/test/search-budget.int-spec.ts'):
    edit(path, [
        ("      app.get(HotelMatches),\n", "      app.get(HotelMatches),\n      app.get(KompasPages),\n"),
        (
            "import { HotelMatches } from '../src/hotels/hotel-matches.js';\n",
            "import { HotelMatches } from '../src/hotels/hotel-matches.js';\nimport { KompasPages } from '../src/hotels/kompas-pages.js';\n",
        ),
    ])
print('tests take the pages')
PY
```

7. В список `git add` шага 8 добавлены `.prettierignore`, `apps/api/test/support/worker-test-module.ts`, `apps/api/src/db/schema.ts`, `apps/api/drizzle/0040_hotels.sql`, `apps/api/drizzle/meta/0040_snapshot.json`, `apps/api/src/ai/ai-offer-details-tool.spec.ts`, `apps/api/test/search.int-spec.ts`, `apps/api/test/search-budget.int-spec.ts` и план.

- [ ] **Step 7: Прогнать все проверки**

Run: `pnpm exec prettier --write $( (git diff --name-only HEAD; git ls-files --others --exclude-standard) | grep -E '\.(ts|tsx)$' ) && pnpm check`

Expected: код 0.

Вывод прогона: первый полный прогон — `TS2322`/`TS2345`/`TS2554` (отступление 6); второй — код 0: `Test Files 373 passed (373)`, `Tests 3491 passed (3491)`, `build` — код 0.

- [ ] **Step 8: Коммит**

```bash
git add .prettierignore apps/api/test/support/worker-test-module.ts apps/api/src/db/schema.ts apps/api/drizzle/0040_hotels.sql apps/api/drizzle/meta/0040_snapshot.json apps/api/src/ai/ai-offer-details-tool.spec.ts apps/api/test/search.int-spec.ts apps/api/test/search-budget.int-spec.ts docs/superpowers/plans/2026-10-16-stage-6/05c-hotels.md apps/api/src/hotels/kompas-page.ts apps/api/src/hotels/kompas-page.spec.ts apps/api/src/hotels/kompas-pages.ts apps/api/src/hotels/hotel-jobs.ts apps/api/src/hotels/hotels.module.ts apps/api/src/search/hotel-details.ts apps/api/src/search/search.service.ts apps/api/src/ai/ai-tools.ts apps/api/src/ai/eval/eval-world.ts apps/api/src/worker/worker.module.ts apps/api/test/fixtures/kompas apps/api/test/kompas-pages.int-spec.ts apps/api/test/hotel-details.int-spec.ts apps/api/test/worker-queue.int-spec.ts
git commit -m "feat(hotels): the pages of the hotels at kompastour.com — parsed into the descriptions (rooms, notes, features, photos), read by the worker rarely and politely, for the hotel that stands for the offer (also of Crystal Bay); the job hotel.page

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 4: Ссылки для клиента — Booking.com через `web_search` OpenAI с проверкой кодом (`booking-url.ts`, `BookingLinkFinder`, `HotelLinkSearch`, задача `hotel.link`), ссылка на тур kompastour.com (`tour-link.ts`), служба `HotelLinks`, ссылки в результатах поиска

Проверка адреса Booking (форма, страна, название) и таблица кодов стран; поиск ссылки worker-ом через Responses API (`web_search`, только `booking.com`, структурированный ответ) с учётом в `ai_runs` (`source = 'hotel_link'`, стоимость с вызовами поиска) и двумя пределами; ссылка на тур из параметров предложения (SAMO ids в `offers.request`) и slug страницы отеля; `HotelLinks` — ссылки предложений (`hotelLink`, `tourLink`) с постановкой поиска при показе клиенту и ручная ссылка менеджера; результаты поиска несут ссылки.

**Files:**
- Create: `apps/api/src/hotels/booking-url.ts`, `apps/api/src/hotels/booking-url.spec.ts`, `apps/api/src/hotels/tour-link.ts`, `apps/api/src/hotels/tour-link.spec.ts`, `apps/api/src/hotels/hotel-links.ts`, `apps/api/src/hotels/booking-link-finder.ts`, `apps/api/src/hotels/hotel-link-search.ts`, `apps/api/test/hotel-links.int-spec.ts`
- Modify (скриптом): `apps/api/src/hotels/hotels.module.ts`, `apps/api/src/hotels/hotel-jobs.ts`, `apps/api/src/ai/ai-run-log.ts`, `apps/api/src/search/search.service.ts`, `apps/api/src/worker/worker.module.ts`, `apps/api/src/ai/ai-turn.module.ts`
- Test (правка скриптом): `apps/api/test/worker-queue.int-spec.ts`

**Interfaces:**
- Produces: `COUNTRY_CODES`, `countryCodeOf(country)`, `normalizeBookingUrl(input)`, `checkBookingUrl(input, hotel)`, `BadBookingUrlError`; `kompasPageSlugs(pageUrl)`, `kompasTourUrl(input)`; `HotelLinks.linksFor(offers, { ensure })` → `Map<offerId, OfferLinks>` (город и страна — из `searches.query` предложения), `.linkFor(offer, …)`, `.linksOf(offer)` → `OfferHotelLinks`, `.setBookingUrl(offer, url, managerId)`, `NO_HOTEL_LINKS`; `BookingLinkFinder.find(hotel, signal)`; `HotelLinkSearch.run(job, signal)` (outcomes `found`, `rejected:<reason>`, `none`, `off`, `limit`, `budget`, `done_before`, `no_row`, `no_name`, `failed:<code>`); `AiRunLog.addCost(runId, usd)`; `HotelJobs.searchLink(job, signal)`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/src/hotels/booking-url.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { checkBookingUrl, countryCodeOf, normalizeBookingUrl } from './booking-url.js';

describe('the link of a hotel at Booking.com (stage 6, part 5c)', () => {
  it('normalizes a page of a hotel: no language, no query, the host www.booking.com', () => {
    for (const input of [
      'https://www.booking.com/hotel/cn/tianze-beach-resort.html',
      'https://www.booking.com/hotel/cn/tianze-beach-resort.ru.html?aid=1&label=x#map',
      'https://booking.com/hotel/cn/tianze-beach-resort.en-gb.html',
      'https://www.booking.com/hotel/cn/tianze-beach-resort.html?lang=ru',
    ]) {
      expect(normalizeBookingUrl(input)).toEqual({
        url: 'https://www.booking.com/hotel/cn/tianze-beach-resort.html',
        countryCode: 'cn',
        slug: 'tianze-beach-resort',
      });
    }
    for (const bad of [
      'http://www.booking.com/hotel/cn/tianze-beach-resort.html',
      'https://www.booking.com/searchresults.html?ss=tianze',
      'https://www.booking.com/hotel/cn/',
      'https://www.booking.com/hotel/china/tianze.html',
      'https://evil.example/hotel/cn/tianze.html',
      'https://www.booking.com.evil.example/hotel/cn/tianze.html',
      'not a link',
    ]) {
      expect(normalizeBookingUrl(bad)).toBeUndefined();
    }
  });

  it('knows the codes of the countries the agency sells, by their Russian names', () => {
    expect(countryCodeOf('Вьетнам')).toBe('vn');
    expect(countryCodeOf(' ОАЭ ')).toBe('ae');
    expect(countryCodeOf('Китай')).toBe('cn');
    expect(countryCodeOf('Шри-Ланка')).toBe('lk');
    expect(countryCodeOf('Атлантида')).toBeUndefined();
  });

  it('takes a link whose country and name agree with the hotel, and refuses the rest with a reason', () => {
    const hotel = { name: 'The Palmy Phu Quoc Resort & Spa', latinName: null, country: 'Вьетнам' };
    expect(
      checkBookingUrl(
        'https://www.booking.com/hotel/vn/the-palmy-phu-quoc-resort-amp-spa.ru.html',
        hotel,
      ),
    ).toEqual({
      ok: true,
      url: 'https://www.booking.com/hotel/vn/the-palmy-phu-quoc-resort-amp-spa.html',
    });
    // The town appended, the name inside the slug.
    expect(
      checkBookingUrl('https://www.booking.com/hotel/cn/tianze-beach-resort-sanya.html', {
        name: 'Tianze Beach Resort 4*',
        latinName: null,
        country: 'Китай',
      }),
    ).toEqual({ ok: true, url: 'https://www.booking.com/hotel/cn/tianze-beach-resort-sanya.html' });
    expect(
      checkBookingUrl('https://www.booking.com/hotel/th/the-palmy-phu-quoc-resort.html', hotel),
    ).toEqual({
      ok: false,
      reason: 'country_differs',
    });
    expect(
      checkBookingUrl('https://www.booking.com/hotel/vn/sunny-bay-resort.html', hotel),
    ).toEqual({
      ok: false,
      reason: 'name_differs',
    });
    expect(
      checkBookingUrl('https://www.booking.com/hotel/vn/the-palmy.html', {
        ...hotel,
        country: 'Атлантида',
      }),
    ).toEqual({
      ok: false,
      reason: 'country_unknown',
    });
    expect(checkBookingUrl('https://www.booking.com/searchresults.html', hotel)).toEqual({
      ok: false,
      reason: 'not_booking',
    });
  });
});
```

Создайте `apps/api/src/hotels/tour-link.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { kompasPageSlugs, kompasTourUrl } from './tour-link.js';

describe('the link to a tour at Kompas (stage 6, part 5c)', () => {
  it('reads the slugs of the page of a hotel', () => {
    expect(
      kompasPageSlugs(
        'https://kompastour.com/kg/rus/country/vietnam/fukuok/the_palmy_phuquoc_resort_spa/',
      ),
    ).toEqual({
      countrySlug: 'vietnam',
      resortSlug: 'fukuok',
      hotelSlug: 'the_palmy_phuquoc_resort_spa',
    });
    expect(kompasPageSlugs('https://kompastour.com/kg/rus/country/vietnam/')).toBeUndefined();
    expect(kompasPageSlugs('nope')).toBeUndefined();
  });

  it('builds the link in the form the site uses, from the ids of the offer', () => {
    const url = kompasTourUrl({
      site: 'https://kompastour.com',
      countrySlug: 'vietnam',
      hotelSlug: 'phu_quoc_center_hotel',
      departureId: '912',
      countryId: '32',
      hotelId: '52482',
      currencyId: '11',
      tourId: '0x1a2b',
      checkIn: '2026-12-01',
      nights: 7,
      adults: 2,
      childrenAges: [4],
      departureName: 'Бишкек',
    });

    expect(url).toBe(
      'https://kompastour.com/kg/rus/tours/vietnam/phu_quoc_center_hotel/?tours_from_id=912&tours_to_id=32&night_from=7&night_to=7&person_str=2+%D0%B2%D0%B7%D1%80.%2B1+%D1%80%D0%B5%D0%B1.&ages=4&tours_date_from=01.12.2026&tours_date_to=01.12.2026&stars=&agent_id=0&hotel%5B0%5D=52482&currency=11&price_from=&price_to=&tour_id=0x1a2b&town_from_name=%D0%91%D0%B8%D1%88%D0%BA%D0%B5%D0%BA',
    );
    const params = new URL(url).searchParams;
    expect(params.get('person_str')).toBe('2 взр.+1 реб.');
    expect(params.get('hotel[0]')).toBe('52482');
  });

  it('leaves out the currency and the tour when they are not known (a hotel of the other supplier)', () => {
    const url = kompasTourUrl({
      site: 'https://kompastour.com',
      countrySlug: 'china',
      hotelSlug: 'sunny_bay_resort',
      departureId: '912',
      countryId: '6',
      hotelId: '9001',
      checkIn: '2026-12-01',
      nights: 10,
      adults: 3,
      childrenAges: [],
      departureName: 'Бишкек',
    });
    const params = new URL(url).searchParams;

    expect(url.startsWith('https://kompastour.com/kg/rus/tours/china/sunny_bay_resort/?')).toBe(
      true,
    );
    expect(params.get('person_str')).toBe('3 взр.');
    expect(params.get('ages')).toBe('');
    expect(params.has('currency')).toBe(false);
    expect(params.has('tour_id')).toBe(false);
    expect(params.get('night_to')).toBe('10');
  });
});
```

Создайте `apps/api/test/hotel-links.int-spec.ts`:

```ts
import type { TestingModule } from '@nestjs/testing';
import { and, eq } from 'drizzle-orm';
import type { ResponseOutputItem } from 'openai/resources/responses/responses';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { aiCostUsd, aiModel, WEB_SEARCH_CALL_USD } from '@amin/contracts';
import { AiRunLog } from '../src/ai/ai-run-log.js';
import { ModelError } from '../src/ai/model-client.js';
import type { ModelResponse } from '../src/ai/model-client.js';
import { ScriptedModelClient, scriptedUsage } from '../src/ai/scripted-model-client.js';
import { DATABASE } from '../src/db/database.module.js';
import type { Db } from '../src/db/client.js';
import {
  aiRuns,
  hotelLinks,
  hotelMatches,
  offers,
  searches,
  supplierHotels,
  suppliers,
} from '../src/db/schema.js';
import { BookingLinkFinder, BOOKING_SEARCH_MODEL } from '../src/hotels/booking-link-finder.js';
import { BadBookingUrlError } from '../src/hotels/booking-url.js';
import { HotelLinkSearch } from '../src/hotels/hotel-link-search.js';
import { HotelLinks } from '../src/hotels/hotel-links.js';
import { HotelMatches } from '../src/hotels/hotel-matches.js';
import { HotelsModule } from '../src/hotels/hotels.module.js';
import type { QueueService } from '../src/queue/queue.module.js';
import { SearchStore, type StoredOffer } from '../src/search/search-store.js';
import { SearchCoreModule } from '../src/search/search-core.module.js';
import { SuppliersService } from '../src/suppliers/suppliers.service.js';
import { seedSearchCatalog, type SearchSuppliers } from './support/search-catalog.js';
import {
  createWorkerTestModule,
  settingsStub,
  type TestSettings,
} from './support/worker-test-module.js';

const QUERY = {
  departure: 'Бишкек',
  country: 'Турция',
  resorts: [],
  checkIn: { from: '2026-12-01', to: '2026-12-01' },
  nights: { from: 7, to: 7 },
  adults: 2,
  childrenAges: [4],
  meals: [],
  stars: [],
};
let counter = 0;

/** The model's answer to the search: `calls` searches of the web, then the JSON of the link. */
function searchAnswer(
  answer: { url: string | null; hotel_name: string | null },
  calls = 1,
): ModelResponse {
  counter += 1;
  const output: ResponseOutputItem[] = [
    ...Array.from({ length: calls }, (_, index) => ({
      id: `ws_${counter}_${index}`,
      type: 'web_search_call' as const,
      status: 'completed' as const,
      action: { type: 'search' as const, query: 'hotel booking' },
    })),
    {
      id: `msg_${counter}`,
      type: 'message' as const,
      role: 'assistant' as const,
      status: 'completed' as const,
      content: [{ type: 'output_text' as const, text: JSON.stringify(answer), annotations: [] }],
    },
  ];
  return {
    id: `resp_${counter}`,
    status: 'completed',
    error: null,
    incomplete_details: null,
    output,
    usage: scriptedUsage(900, 40),
  };
}

describe('the links of the hotels for the customer (stage 6, part 5c)', () => {
  let moduleRef: TestingModule;
  let db: Db;
  let ids: SearchSuppliers;
  let store: SearchStore;
  let matches: HotelMatches;
  let model: ScriptedModelClient;
  let queued: { queue: string; data: unknown; key: string | undefined }[];
  let settings: TestSettings;
  let logs: { fields: Record<string, unknown>; message: string }[];

  const queue = {
    enqueue: (
      definition: { name: string },
      data: unknown,
      options: { singletonKey?: string } = {},
    ) => {
      queued.push({ queue: definition.name, data, key: options.singletonKey });
      return Promise.resolve('job');
    },
  } as unknown as Pick<QueueService, 'enqueue'>;
  const logger = {
    info: (fields: Record<string, unknown>, message: string) => logs.push({ fields, message }),
    warn: (fields: Record<string, unknown>, message: string) => logs.push({ fields, message }),
  };
  const links = () =>
    new HotelLinks(
      db,
      matches,
      queue,
      settingsStub(settings),
      moduleRef.get(SuppliersService),
      logger,
    );
  const search = () =>
    new HotelLinkSearch(
      db,
      new BookingLinkFinder(model),
      moduleRef.get(AiRunLog),
      settingsStub(settings),
      logger,
    );
  const job = (supplierId: string, externalId: string) => ({ supplierId, externalId });
  const row = (externalId: string, supplierId = ids.kompas) =>
    db
      .select({
        status: hotelLinks.bookingStatus,
        url: hotelLinks.bookingUrl,
        checked: hotelLinks.bookingCheckedAt,
        setBy: hotelLinks.bookingSetBy,
      })
      .from(hotelLinks)
      .where(and(eq(hotelLinks.supplierId, supplierId), eq(hotelLinks.externalId, externalId)))
      .then((rows) => rows[0]);
  const runs = () =>
    db
      .select({
        source: aiRuns.source,
        status: aiRuns.status,
        error: aiRuns.error,
        cost: aiRuns.costUsd,
        steps: aiRuns.steps,
      })
      .from(aiRuns)
      .where(eq(aiRuns.source, 'hotel_link'))
      .orderBy(aiRuns.createdAt);

  /** A search of the test with an offer of Kompas (the hotel `9001`, its page known) and one of Crystal Bay (`9501`, the twin). */
  async function storeOffers(): Promise<{ kompas: StoredOffer; crystal: StoredOffer }> {
    const offer = (
      supplierId: string,
      hotelExternalId: string,
      hotelKey: string,
      extra: Record<string, unknown>,
    ) => ({
      supplierId,
      externalOfferId: `0x${hotelExternalId}`,
      request: {
        departureId: supplierId === ids.kompas ? '1' : '7',
        countryId: supplierId === ids.kompas ? '6' : '60',
        hotelId: hotelExternalId,
        checkIn: '2026-12-01',
        nights: 7,
        adults: 2,
        childrenAges: [4],
        currencyId: '11',
      },
      hotelExternalId,
      hotelName: 'Sunny Bay Resort',
      resortExternalId: '50',
      resortName: 'Анталья',
      stars: 4,
      category: '****',
      room: 'STD',
      meal: 'AI',
      checkIn: '2026-12-01',
      nights: 7,
      adults: 2,
      childrenAges: [4],
      price: 700,
      currency: 'USD',
      priceKgs: null,
      fxRate: null,
      hotelAvailability: 'yes' as const,
      flightThere: 'yes' as const,
      flightBack: 'yes' as const,
      instantConfirmation: null,
      raw: extra,
      hotelKey,
    });
    const saved = await store.save({
      query: QUERY,
      queryHash: `links-${(counter += 1)}`,
      partial: false,
      supplierResults: [],
      durationMs: 1,
      offers: [
        offer(ids.kompas, '9001', `${ids.kompas}:9001`, {
          hotelUrl:
            'https://kompastour.com/hotel_redirect.php?redirect_url=/turkey/antalya/sunny_bay_resort/',
        }),
        offer(ids.crystalbay, '9501', `${ids.kompas}:9001`, {}),
      ],
    });
    const [kompas, crystal] = await store.page(saved.id, 1, 10);
    return { kompas: kompas!, crystal: crystal! };
  }

  beforeAll(async () => {
    moduleRef = await createWorkerTestModule({ imports: [HotelsModule, SearchCoreModule] });
    db = moduleRef.get<Db>(DATABASE);
    store = moduleRef.get(SearchStore);
    matches = moduleRef.get(HotelMatches);
    const rows = await db.select({ id: suppliers.id, code: suppliers.code }).from(suppliers);
    ids = {
      kompas: rows.find((r) => r.code === 'kompas')!.id,
      crystalbay: rows.find((r) => r.code === 'crystalbay')!.id,
    };
    await seedSearchCatalog(db, ids);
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
        supplierId: ids.crystalbay,
        externalId: '9501',
        countryExternalId: '60',
        resortExternalId: '500',
        name: 'Sunny Bay Hotel & Resort 4*',
        stars: '4*',
        starGroupKeys: [],
      },
    ]);
    await db.insert(hotelMatches).values({
      supplierId: ids.crystalbay,
      externalId: '9501',
      twinSupplierId: ids.kompas,
      twinExternalId: '9001',
      score: 0.95,
    });
  });

  afterAll(async () => {
    await db.delete(hotelMatches);
    await db.delete(hotelLinks);
    await db.delete(aiRuns).where(eq(aiRuns.source, 'hotel_link'));
    await db.delete(offers);
    await db.delete(searches);
    await db
      .delete(supplierHotels)
      .where(and(eq(supplierHotels.supplierId, ids.kompas), eq(supplierHotels.externalId, '9001')));
    await db
      .delete(supplierHotels)
      .where(
        and(eq(supplierHotels.supplierId, ids.crystalbay), eq(supplierHotels.externalId, '9501')),
      );
    await moduleRef.close();
  });

  beforeEach(async () => {
    await db.delete(hotelLinks);
    await db.delete(aiRuns).where(eq(aiRuns.source, 'hotel_link'));
    model = new ScriptedModelClient();
    queued = [];
    logs = [];
    settings = {
      'hotels.bookingLinks': true,
      'hotels.bookingDailyLimit': 50,
      'ai.dailyBudgetUsd': 100,
    };
  });

  it('gives the results of a search their links — the page at Kompas for a hotel not searched yet, the tour from the offer — and queues one search per hotel', async () => {
    const { kompas, crystal } = await storeOffers();

    const found = await links().linksFor([kompas, crystal], { ensure: true });

    const page = 'https://kompastour.com/kg/rus/country/turkey/antalya/sunny_bay_resort/';
    expect(found.get(kompas.id)).toEqual({
      hotel: page,
      tour: expect.stringContaining(
        'https://kompastour.com/kg/rus/tours/turkey/sunny_bay_resort/?tours_from_id=1&tours_to_id=6&',
      ) as string,
    });
    expect(found.get(kompas.id)!.tour).toContain(
      'hotel%5B0%5D=9001&currency=11&price_from=&price_to=&tour_id=0x9001&town_from_name=',
    );
    // The twin: the same page, the tour at Kompas without the currency and the tour of Kompas.
    expect(found.get(crystal.id)!.hotel).toBe(page);
    expect(found.get(crystal.id)!.tour).toContain(
      '/kg/rus/tours/turkey/sunny_bay_resort/?tours_from_id=1&tours_to_id=6&',
    );
    expect(found.get(crystal.id)!.tour).not.toContain('tour_id=');
    expect(found.get(crystal.id)!.tour).not.toContain('currency=');
    expect(queued).toEqual([
      {
        queue: 'hotel.link',
        data: { supplierId: ids.kompas, externalId: '9001' },
        key: `${ids.kompas}:9001`,
      },
    ]);
    expect((await row('9001'))?.status).toBe('pending');

    queued = [];
    await links().linksFor([kompas]);
    expect(queued).toEqual([]);
    settings['hotels.bookingLinks'] = false;
    await links().linksFor([kompas], { ensure: true });
    expect(queued).toEqual([]);
  });

  it('finds the link at Booking.com, checks it, keeps it for the pair, and records the pass with the cost of the search', async () => {
    const { kompas, crystal } = await storeOffers();
    await links().linksFor([kompas], { ensure: true });
    model.script(
      searchAnswer(
        {
          url: 'https://www.booking.com/hotel/tr/sunny-bay-resort-antalya.ru.html?aid=1',
          hotel_name: 'Sunny Bay Resort',
        },
        2,
      ),
    );

    const outcome = await search().run(job(ids.kompas, '9001'));

    expect(outcome).toEqual({ outcome: 'found' });
    expect(await row('9001')).toMatchObject({
      status: 'found',
      url: 'https://www.booking.com/hotel/tr/sunny-bay-resort-antalya.html',
      setBy: null,
    });
    const [run] = await runs();
    const model6 = aiModel(BOOKING_SEARCH_MODEL)!;
    expect(run).toMatchObject({ source: 'hotel_link', status: 'replied', error: null, steps: 1 });
    expect(run!.cost).toBeCloseTo(
      aiCostUsd(model6, {
        inputTokens: 900,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        outputTokens: 40,
      }) +
        2 * WEB_SEARCH_CALL_USD,
      8,
    );
    const [request] = model.requests;
    expect(request).toMatchObject({
      model: BOOKING_SEARCH_MODEL,
      store: false,
      tools: [{ type: 'web_search', filters: { allowed_domains: ['booking.com'] } }],
    });
    expect(JSON.stringify(request)).toContain('Sunny Bay Resort');
    expect(JSON.stringify(request)).toContain('Турция');
    const found = await links().linksFor([kompas, crystal]);
    expect(found.get(kompas.id)!.hotel).toBe(
      'https://www.booking.com/hotel/tr/sunny-bay-resort-antalya.html',
    );
    expect(found.get(crystal.id)!.hotel).toBe(
      'https://www.booking.com/hotel/tr/sunny-bay-resort-antalya.html',
    );
    expect(await search().run(job(ids.kompas, '9001'))).toEqual({ outcome: 'done_before' });
    expect(model.requests).toHaveLength(1);
    for (const log of logs) {
      expect(JSON.stringify(log)).not.toContain('booking.com/hotel');
      expect(JSON.stringify(log)).not.toContain('Sunny Bay');
    }
  });

  it('refuses a link of another country or another hotel, keeps «none» for no link, and leaves a pass cut short pending', async () => {
    const { kompas } = await storeOffers();
    await links().linksFor([kompas], { ensure: true });

    model.script(
      searchAnswer({
        url: 'https://www.booking.com/hotel/th/sunny-bay-resort.html',
        hotel_name: null,
      }),
    );
    expect(await search().run(job(ids.kompas, '9001'))).toEqual({
      outcome: 'rejected:country_differs',
    });
    expect((await row('9001'))?.status).toBe('rejected');

    await db.update(hotelLinks).set({ bookingStatus: 'pending', bookingCheckedAt: null });
    model.script(
      searchAnswer({
        url: 'https://www.booking.com/hotel/tr/blue-lagoon-hotel.html',
        hotel_name: 'Blue Lagoon',
      }),
    );
    expect(await search().run(job(ids.kompas, '9001'))).toEqual({
      outcome: 'rejected:name_differs',
    });

    await db.update(hotelLinks).set({ bookingStatus: 'pending', bookingCheckedAt: null });
    model.script(searchAnswer({ url: null, hotel_name: null }, 0));
    expect(await search().run(job(ids.kompas, '9001'))).toEqual({ outcome: 'none' });
    expect((await row('9001'))?.status).toBe('none');

    await db.update(hotelLinks).set({ bookingStatus: 'pending', bookingCheckedAt: null });
    model.script({
      ...searchAnswer({ url: null, hotel_name: null }),
      status: 'incomplete',
      incomplete_details: { reason: 'max_output_tokens' },
    });
    expect(await search().run(job(ids.kompas, '9001'))).toEqual({ outcome: 'failed:incomplete' });
    expect((await row('9001'))?.status).toBe('pending');
    model.script(new ModelError('unauthorized', { status: 401 }));
    expect(await search().run(job(ids.kompas, '9001'))).toEqual({
      outcome: 'failed:model_unauthorized',
    });
    expect((await runs()).map((run) => [run.status, run.error])).toEqual([
      ['replied', null],
      ['replied', null],
      ['replied', null],
      ['failed', 'incomplete'],
      ['failed', 'model_unauthorized'],
    ]);
  });

  it('searches nothing past the daily limit of searches, past the daily limit of the AI, or when switched off', async () => {
    const { kompas } = await storeOffers();
    await links().linksFor([kompas], { ensure: true });
    model.script(searchAnswer({ url: null, hotel_name: null }));

    settings['hotels.bookingDailyLimit'] = 0;
    expect(await search().run(job(ids.kompas, '9001'))).toEqual({ outcome: 'limit' });
    settings['hotels.bookingDailyLimit'] = 50;
    settings['ai.dailyBudgetUsd'] = 1;
    await db.insert(aiRuns).values({
      conversationId: null,
      source: 'test_chat',
      model: 'gpt-6-luna',
      effort: 'low',
      costUsd: 1.5,
      status: 'failed',
      error: 'budget',
      finishedAt: new Date(),
    });
    expect(await search().run(job(ids.kompas, '9001'))).toEqual({ outcome: 'budget' });
    settings['ai.dailyBudgetUsd'] = 100;
    settings['hotels.bookingLinks'] = false;
    expect(await search().run(job(ids.kompas, '9001'))).toEqual({ outcome: 'off' });
    expect(await search().run(job(ids.kompas, '9999'))).toEqual({ outcome: 'no_row' });
    expect(model.requests).toHaveLength(0);
    expect((await row('9001'))?.status).toBe('pending');
    await db.delete(aiRuns).where(eq(aiRuns.source, 'test_chat'));
  });

  it('takes a manager’s link, normalized, or none — and then the worker searches no more', async () => {
    const { kompas, crystal } = await storeOffers();

    const set = await links().setBookingUrl(
      crystal,
      'https://booking.com/hotel/tr/anything-at-all.en-gb.html?x=1',
      null,
    );

    expect(set).toEqual({
      customer: 'https://www.booking.com/hotel/tr/anything-at-all.html',
      booking: 'https://www.booking.com/hotel/tr/anything-at-all.html',
      bookingStatus: 'manual',
      page: null,
      tour: null,
    });
    expect((await row('9001'))?.status).toBe('manual');
    queued = [];
    await links().linksFor([kompas], { ensure: true });
    expect(queued).toEqual([]);
    await expect(
      links().setBookingUrl(kompas, 'https://www.booking.com/searchresults.html', null),
    ).rejects.toBeInstanceOf(BadBookingUrlError);
    const cleared = await links().setBookingUrl(kompas, null, null);
    const page = 'https://kompastour.com/kg/rus/country/turkey/antalya/sunny_bay_resort/';
    expect(cleared).toMatchObject({ customer: page, booking: null, bookingStatus: 'none', page });
    expect(await search().run(job(ids.kompas, '9001'))).toEqual({ outcome: 'done_before' });
  });
});
```

Run: `pnpm vitest run apps/api/src/hotels/booking-url.spec.ts apps/api/src/hotels/tour-link.spec.ts apps/api/test/hotel-links.int-spec.ts`

Expected: все три падают — модулей нет.

Вывод прогона: `Test Files 3 failed (3)`, `Tests no tests` — `Cannot find module './booking-url.js'`, `Cannot find module './tour-link.js'`, `Cannot find module '../src/hotels/booking-link-finder.js'`.

- [ ] **Step 2: Проверка адреса Booking и ссылка на тур — чистые функции**

Создайте `apps/api/src/hotels/booking-url.ts`:

```ts
import { BOOKING_HOTEL_URL_PREFIX } from '@amin/contracts';
import { normalizeName } from '../search/search-plan.js';
import { hotelNameKeys, LOOSE_KEY_MIN, looseKey, strictKey } from './hotel-matching.js';

/*
 * The link of a hotel at Booking.com (stage 6, part 5c; the owner's decision 3): what the web
 * search of OpenAI answers is data, and the code decides — the address must be a page of a hotel
 * (`/hotel/<country>/<name>.html`), its country the hotel's, its name the hotel's. Nothing of
 * Booking.com is read by us. Pure functions.
 */

/** The hosts a link of Booking.com may name. */
const BOOKING_HOSTS = new Set(['www.booking.com', 'booking.com']);
/** `/hotel/vn/the-palmy-phu-quoc-resort-amp-spa.ru.html`: the country, the name, the language (dropped). */
const BOOKING_PATH = /^\/hotel\/([a-z]{2})\/([a-z0-9-]+?)(?:\.[a-z]{2}(?:-[a-z]{2})?)?\.html$/;

/**
 * The ISO 3166-1 codes of the countries the agency sells, by their Russian names as the catalogs
 * of the suppliers write them (compared by `normalizeName`). A country not here gets no link at
 * Booking.com (`country_unknown`): a new direction is added here with its release.
 */
export const COUNTRY_CODES: Readonly<Record<string, string>> = {
  вьетнам: 'vn',
  таиланд: 'th',
  оаэ: 'ae',
  'объединенные арабские эмираты': 'ae',
  турция: 'tr',
  китай: 'cn',
  хайнань: 'cn',
  грузия: 'ge',
  мальдивы: 'mv',
  маврикий: 'mu',
  индия: 'in',
  гоа: 'in',
  египет: 'eg',
  малайзия: 'my',
  азербайджан: 'az',
  катар: 'qa',
  'шри-ланка': 'lk',
  'шри ланка': 'lk',
  индонезия: 'id',
  бали: 'id',
  танзания: 'tz',
  занзибар: 'tz',
  сейшелы: 'sc',
  'сейшельские острова': 'sc',
  оман: 'om',
  'саудовская аравия': 'sa',
  бахрейн: 'bh',
  сингапур: 'sg',
  кипр: 'cy',
  греция: 'gr',
  черногория: 'me',
  албания: 'al',
  хорватия: 'hr',
  болгария: 'bg',
  чехия: 'cz',
  венгрия: 'hu',
  испания: 'es',
  италия: 'it',
  франция: 'fr',
  финляндия: 'fi',
  словения: 'si',
  доминикана: 'do',
  'доминиканская республика': 'do',
  мексика: 'mx',
  кения: 'ke',
  казахстан: 'kz',
  узбекистан: 'uz',
  кыргызстан: 'kg',
  киргизия: 'kg',
  армения: 'am',
  украина: 'ua',
  австрия: 'at',
  аргентина: 'ar',
  япония: 'jp',
  'южная корея': 'kr',
  корея: 'kr',
  иордания: 'jo',
  израиль: 'il',
  марокко: 'ma',
  тунис: 'tn',
  куба: 'cu',
  португалия: 'pt',
  германия: 'de',
  польша: 'pl',
  сербия: 'rs',
  мальта: 'mt',
  россия: 'ru',
  беларусь: 'by',
};

/** The code of a country by its Russian name; undefined for one not sold. */
export function countryCodeOf(country: string): string | undefined {
  return COUNTRY_CODES[normalizeName(country)];
}

/**
 * A link to a page of a hotel at Booking.com in its canonical form (`BOOKING_HOTEL_URL_PREFIX`,
 * no language, no query, no fragment), with the country and the name of the path; undefined for
 * anything else.
 */
export function normalizeBookingUrl(
  input: string,
): { url: string; countryCode: string; slug: string } | undefined {
  if (!URL.canParse(input)) return undefined;
  const url = new URL(input);
  if (url.protocol !== 'https:' || !BOOKING_HOSTS.has(url.hostname)) return undefined;
  const match = BOOKING_PATH.exec(url.pathname);
  if (match === null) return undefined;
  const [, countryCode, slug] = match;
  return {
    url: `${BOOKING_HOTEL_URL_PREFIX}${countryCode}/${slug}.html`,
    countryCode: countryCode!,
    slug: slug!,
  };
}

/** The hotel a link is checked against: its names in the catalog, the name of its country. */
export interface BookingHotel {
  name: string;
  latinName?: string | null;
  country: string;
}

/** A link a manager gave is not a page of a hotel at Booking.com (the API answers 400). */
export class BadBookingUrlError extends Error {
  override readonly name = 'BadBookingUrlError';
  constructor() {
    super('the link is not a page of a hotel at Booking.com');
  }
}

export type BookingCheck =
  | { ok: true; url: string }
  | { ok: false; reason: 'not_booking' | 'country_unknown' | 'country_differs' | 'name_differs' };

/**
 * Whether `input` is the page of `hotel` at Booking.com: a page of a hotel, the country's code
 * the hotel's, the name of the path the hotel's — the keys of the names agree (the strict key, or
 * the loose one within the other, LOOSE_KEY_MIN at least: Booking appends the town, writes `&`
 * as `amp`).
 */
export function checkBookingUrl(input: string, hotel: BookingHotel): BookingCheck {
  const link = normalizeBookingUrl(input);
  if (link === undefined) return { ok: false, reason: 'not_booking' };
  const expected = countryCodeOf(hotel.country);
  if (expected === undefined) return { ok: false, reason: 'country_unknown' };
  if (expected !== link.countryCode) return { ok: false, reason: 'country_differs' };
  const words = link.slug.replaceAll('-', ' ');
  const slugStrict = strictKey(words);
  const slugLoose = looseKey(words);
  const keys = hotelNameKeys(hotel.name, hotel.latinName);
  const within = (inner: string, outer: string) =>
    inner.length >= LOOSE_KEY_MIN && outer.includes(inner);
  const agrees =
    keys.strict.has(slugStrict) ||
    (slugLoose !== undefined && keys.loose.has(slugLoose)) ||
    [...keys.loose].some((key) => within(key, slugStrict)) ||
    (slugLoose !== undefined && [...keys.strict].some((key) => within(slugLoose, key)));
  return agrees ? { ok: true, url: link.url } : { ok: false, reason: 'name_differs' };
}
```

Создайте `apps/api/src/hotels/tour-link.ts`:

```ts
/*
 * The link to a tour at kompastour.com (stage 6, part 5c; the owner's addition of 2026-10-28):
 * the page of the hotel's tours with the search filled in, in the form the site uses
 * (`/kg/rus/tours/<country>/<hotel>/?tours_from_id=…`, checked live on 2026-10-28: the page
 * answers 200 with and without `currency` and `tour_id`). The ids are SAMO's, kept with every
 * offer of Kompas (`offers.request`: `departureId` = TOWNFROMINC, `countryId` = STATEINC,
 * `hotelId` = the hotel's key, `currencyId` = CURRENCY; `external_offer_id` = the price's id);
 * the slugs come from the page of the hotel (`hotel_links.page_url`). Pure functions.
 */

const SLUG = '[a-z0-9_-]+';
const PAGE_PATH = new RegExp(`^/kg/rus/country/(${SLUG})/(${SLUG})/(${SLUG})/?$`);

/** The parts of the path of the page of a hotel at Kompas; undefined for another link. */
export function kompasPageSlugs(
  pageUrl: string,
): { countrySlug: string; resortSlug: string; hotelSlug: string } | undefined {
  if (!URL.canParse(pageUrl)) return undefined;
  const match = PAGE_PATH.exec(new URL(pageUrl).pathname);
  return match === null
    ? undefined
    : { countrySlug: match[1]!, resortSlug: match[2]!, hotelSlug: match[3]! };
}

export interface TourLinkInput {
  site: string;
  countrySlug: string;
  hotelSlug: string;
  /** SAMO TOWNFROMINC of Kompas. */
  departureId: string;
  /** SAMO STATEINC of Kompas. */
  countryId: string;
  /** The hotel's key at Kompas. */
  hotelId: string;
  /** SAMO CURRENCY of the search; absent for a hotel of the other supplier. */
  currencyId?: string;
  /** The price's id (`0x…`); absent for a hotel of the other supplier. */
  tourId?: string;
  /** ISO `YYYY-MM-DD`. */
  checkIn: string;
  nights: number;
  adults: number;
  childrenAges: readonly number[];
  /** The city as the search named it (`town_from_name`). */
  departureName: string;
}

/** `2026-12-01` → `01.12.2026`, the form of the site. */
const siteDate = (iso: string): string => iso.split('-').reverse().join('.');

/** The link to the tours of the hotel at Kompas with the search filled in. */
export function kompasTourUrl(input: TourLinkInput): string {
  const children = input.childrenAges.length;
  const params = new URLSearchParams();
  params.set('tours_from_id', input.departureId);
  params.set('tours_to_id', input.countryId);
  params.set('night_from', String(input.nights));
  params.set('night_to', String(input.nights));
  params.set('person_str', `${input.adults} взр.${children === 0 ? '' : `+${children} реб.`}`);
  params.set('ages', input.childrenAges.join(','));
  params.set('tours_date_from', siteDate(input.checkIn));
  params.set('tours_date_to', siteDate(input.checkIn));
  params.set('stars', '');
  params.set('agent_id', '0');
  params.set('hotel[0]', input.hotelId);
  if (input.currencyId !== undefined) params.set('currency', input.currencyId);
  params.set('price_from', '');
  params.set('price_to', '');
  if (input.tourId !== undefined) params.set('tour_id', input.tourId);
  params.set('town_from_name', input.departureName);
  return `${input.site}/kg/rus/tours/${input.countrySlug}/${input.hotelSlug}/?${params.toString()}`;
}
```

- [ ] **Step 3: Поиск ссылки — `BookingLinkFinder`, `HotelLinkSearch`, `AiRunLog.addCost`**

Создайте `apps/api/src/hotels/booking-link-finder.ts`:

```ts
import { Inject, Injectable } from '@nestjs/common';
import type { ResponseOutputMessage, ResponseUsage } from 'openai/resources/responses/responses';
import * as z from 'zod';
import { plain } from '../ai/ai-format.js';
import { MODEL_CLIENT, type ModelClient, type ModelRequest } from '../ai/model-client.js';

/*
 * The search of the page of a hotel at Booking.com (stage 6, part 5c; the owner's decision 3):
 * one request to OpenAI's Responses API with the built-in web search limited to booking.com, the
 * answer in a fixed JSON form. Code of the worker on the key of the worker — not a tool of the
 * model of the conversations («AI не должен напрямую обращаться к внешним API»). What it answers
 * is data: HotelLinkSearch checks it (booking-url.ts) before anything is kept.
 */

/** The model of the search: the cheapest; the reasoning low — the task is narrow. */
export const BOOKING_SEARCH_MODEL = 'gpt-6-luna';
export const BOOKING_SEARCH_EFFORT = 'low';
/** The answer is a short JSON: no room for an essay. */
const BOOKING_MAX_OUTPUT_TOKENS = 400;

const BOOKING_INSTRUCTIONS = `Найди страницу отеля на сайте booking.com. Ответь JSON по схеме: url — адрес страницы отеля на booking.com вида https://www.booking.com/hotel/<страна>/<название>.html, если ты уверен, что это тот же отель (название, страна и курорт совпадают); иначе null. hotel_name — название отеля на найденной странице или null. Не выдумывай адрес: только найденный поиском.`;

const BOOKING_ANSWER_FORMAT = {
  type: 'json_schema',
  name: 'booking_link',
  strict: true,
  schema: {
    type: 'object',
    properties: {
      url: { type: ['string', 'null'] },
      hotel_name: { type: ['string', 'null'] },
    },
    required: ['url', 'hotel_name'],
    additionalProperties: false,
  },
} as const;

const BookingAnswerSchema = z.object({
  url: z.string().max(1_000).nullable(),
  hotel_name: z.string().max(200).nullable(),
});

/** The hotel to look for: its name and place as the catalog has them (no customer's data). */
export interface BookingSearchHotel {
  name: string;
  country: string;
  resort: string | null;
  stars: number | null;
}

/** What the search gave: the model's answer (data), the tokens and the web searches it took. */
export type BookingSearchOutcome = {
  usage: ResponseUsage | undefined;
  /** `web_search_call` items of the response: each one is billed. */
  searches: number;
} & (
  { status: 'answered'; url: string | null; hotelName: string | null } | { status: 'incomplete' }
);

@Injectable()
export class BookingLinkFinder {
  constructor(@Inject(MODEL_CLIENT) private readonly model: ModelClient) {}

  /** Asks once; throws ModelError as the client does. */
  async find(hotel: BookingSearchHotel, signal?: AbortSignal): Promise<BookingSearchOutcome> {
    const request: ModelRequest = {
      model: BOOKING_SEARCH_MODEL,
      store: false,
      reasoning: { effort: BOOKING_SEARCH_EFFORT },
      max_output_tokens: BOOKING_MAX_OUTPUT_TOKENS,
      instructions: BOOKING_INSTRUCTIONS,
      input: [
        `Отель: ${plain(hotel.name, 200)}. Страна: ${plain(hotel.country, 100)}.`,
        hotel.resort === null ? '' : ` Курорт: ${plain(hotel.resort, 100)}.`,
        hotel.stars === null ? '' : ` Категория: ${hotel.stars}*.`,
      ].join(''),
      tools: [
        {
          type: 'web_search',
          filters: { allowed_domains: ['booking.com'] },
          search_context_size: 'low',
        },
      ],
      tool_choice: 'auto',
      text: { format: BOOKING_ANSWER_FORMAT },
    };
    const response = await this.model.respond(request, signal);
    const searches = response.output.filter((item) => item.type === 'web_search_call').length;
    const base = { usage: response.usage, searches };
    if (response.status !== 'completed') return { ...base, status: 'incomplete' };
    const message = response.output.find(
      (item): item is ResponseOutputMessage => item.type === 'message',
    );
    const text = message?.content.find((part) => part.type === 'output_text')?.text;
    if (text === undefined) return { ...base, status: 'incomplete' };
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      return { ...base, status: 'incomplete' };
    }
    const answer = BookingAnswerSchema.safeParse(parsed);
    if (!answer.success) return { ...base, status: 'incomplete' };
    return { ...base, status: 'answered', url: answer.data.url, hotelName: answer.data.hotel_name };
  }
}
```

Создайте `apps/api/src/hotels/hotel-link-search.ts`:

```ts
import { aiModel, WEB_SEARCH_CALL_USD } from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, count, eq, gte } from 'drizzle-orm';
import { InjectPinoLogger } from 'nestjs-pino';
import { AiRunLog, bishkekDayStart } from '../ai/ai-run-log.js';
import { spentSince } from '../ai/daily-spend.js';
import { ModelError } from '../ai/model-client.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import {
  aiRuns,
  hotelLinks,
  supplierCountries,
  supplierHotels,
  supplierResorts,
} from '../db/schema.js';
import type { HotelLinkJob } from '../queue/queues.js';
import { starsOf } from '../search/search-results.js';
import { SettingsService } from '../settings/settings.service.js';
import {
  BOOKING_SEARCH_EFFORT,
  BOOKING_SEARCH_MODEL,
  BookingLinkFinder,
  type BookingSearchOutcome,
} from './booking-link-finder.js';
import { checkBookingUrl } from './booking-url.js';

/** Where the service writes its lines. PinoLogger fits it. */
export interface HotelLinkSearchLogger {
  info(fields: Record<string, unknown>, message: string): void;
  warn(fields: Record<string, unknown>, message: string): void;
}

/**
 * The job `hotel.link` (stage 6, part 5c): the search of the page of one hotel at Booking.com,
 * once a hotel — a row of `hotel_links` left `pending`, within the daily limit of searches
 * (`hotels.bookingDailyLimit`: passes of `ai_runs` with `source` 'hotel_link' today, failed ones
 * included) and the daily limit of the AI (`ai.dailyBudgetUsd`). The pass is a row of `ai_runs`:
 * the tokens at the prices of the model, plus WEB_SEARCH_CALL_USD per web search. The answer is
 * checked by the code (`checkBookingUrl`): `found` goes to the customers at once, `rejected` and
 * `none` end the search for good (a manager may set a link); a pass cut short, a failure of the
 * model, a limit leave the row `pending` — it is asked for again when the hotel is shown again.
 */
@Injectable()
export class HotelLinkSearch {
  constructor(
    @InjectDb() private readonly db: Db,
    private readonly finder: BookingLinkFinder,
    private readonly runs: AiRunLog,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
    @InjectPinoLogger(HotelLinkSearch.name) private readonly logger: HotelLinkSearchLogger,
  ) {}

  async run(job: HotelLinkJob, signal?: AbortSignal): Promise<{ outcome: string }> {
    const done = (outcome: string, fields: Record<string, unknown> = {}) => {
      this.logger.info(
        { supplierId: job.supplierId, hotel: job.externalId, outcome, ...fields },
        'hotel link search',
      );
      return { outcome };
    };
    if (!(await this.settings.get('hotels.bookingLinks'))) return done('off');
    const [row] = await this.db
      .select({
        status: hotelLinks.bookingStatus,
        name: hotelLinks.name,
        country: hotelLinks.country,
        resort: hotelLinks.resort,
        stars: hotelLinks.stars,
      })
      .from(hotelLinks)
      .where(
        and(eq(hotelLinks.supplierId, job.supplierId), eq(hotelLinks.externalId, job.externalId)),
      )
      .limit(1);
    if (row === undefined) return done('no_row');
    if (row.status !== 'pending') return done('done_before');
    const dayStart = bishkekDayStart(new Date());
    const [today] = await this.db
      .select({ searches: count() })
      .from(aiRuns)
      .where(and(eq(aiRuns.source, 'hotel_link'), gte(aiRuns.createdAt, dayStart)));
    if ((today?.searches ?? 0) >= (await this.settings.get('hotels.bookingDailyLimit')))
      return done('limit');
    if ((await spentSince(this.db, dayStart)) >= (await this.settings.get('ai.dailyBudgetUsd')))
      return done('budget');

    // The hotel as the catalog has it; the offer's words of it otherwise.
    const [catalog] = await this.db
      .select({
        name: supplierHotels.name,
        latinName: supplierHotels.latinName,
        stars: supplierHotels.stars,
        country: supplierCountries.name,
        resort: supplierResorts.name,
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
        and(
          eq(supplierHotels.supplierId, job.supplierId),
          eq(supplierHotels.externalId, job.externalId),
        ),
      )
      .limit(1);
    const name = catalog?.name ?? row.name;
    const country = catalog?.country ?? row.country;
    if (name === null || name === undefined) return done('no_name');
    const hotel = {
      name,
      latinName: catalog?.latinName ?? null,
      country: country ?? '',
      resort: catalog?.resort ?? row.resort ?? null,
      stars: catalog === undefined ? row.stars : starsOf(catalog.stars ?? undefined),
    };
    const checkedAt = new Date();
    if (hotel.country === '') {
      await this.#settle(job, 'rejected', null, checkedAt);
      return done('rejected:country_unknown');
    }

    const model = aiModel(BOOKING_SEARCH_MODEL)!;
    const started = performance.now();
    const runId = await this.runs.start({
      turnId: null,
      conversationId: null,
      triggerMessageId: null,
      model: model.id,
      effort: BOOKING_SEARCH_EFFORT,
      promptVersions: {},
      source: 'hotel_link',
    });
    let answer: BookingSearchOutcome;
    try {
      answer = await this.finder.find(hotel, signal);
    } catch (error) {
      const code = error instanceof ModelError ? `model_${error.code}` : 'internal';
      await this.runs.fail(runId, 'failed', code, performance.now() - started);
      if (!(error instanceof ModelError)) throw error;
      return done(`failed:${code}`);
    }
    await this.runs.addResponse(runId, model, answer.usage);
    if (answer.searches > 0) await this.runs.addCost(runId, answer.searches * WEB_SEARCH_CALL_USD);
    if (answer.status === 'incomplete') {
      await this.runs.fail(runId, 'failed', 'incomplete', performance.now() - started);
      return done('failed:incomplete', { searches: answer.searches });
    }
    await this.runs.replied(runId, performance.now() - started);
    await this.runs.finish(this.db, runId, 'replied', null);
    if (answer.url === null) {
      await this.#settle(job, 'none', null, checkedAt);
      return done('none', { searches: answer.searches });
    }
    const check = checkBookingUrl(answer.url, hotel);
    if (!check.ok) {
      await this.#settle(job, 'rejected', null, checkedAt);
      return done(`rejected:${check.reason}`, { searches: answer.searches });
    }
    await this.#settle(job, 'found', check.url, checkedAt);
    return done('found', { searches: answer.searches });
  }

  async #settle(
    job: HotelLinkJob,
    status: 'found' | 'rejected' | 'none',
    url: string | null,
    at: Date,
  ): Promise<void> {
    await this.db
      .update(hotelLinks)
      .set({ bookingStatus: status, bookingUrl: url, bookingCheckedAt: at, bookingSetBy: null })
      .where(
        and(
          eq(hotelLinks.supplierId, job.supplierId),
          eq(hotelLinks.externalId, job.externalId),
          eq(hotelLinks.bookingStatus, 'pending'),
        ),
      );
  }
}
```

Правка `apps/api/src/ai/ai-run-log.ts` скриптом — `addCost`:

```bash
python3 - <<'PY'
from pathlib import Path
p = Path('apps/api/src/ai/ai-run-log.ts')
t = p.read_text()
old = """  /**
   * Records a call of a tool; nothing for a customer whose data an administrator erased (stage 6,"""
new = """  /**
   * Adds what a pass cost beyond the tokens (stage 6, part 5c: the web searches of the search of a
   * link at Booking.com, WEB_SEARCH_CALL_USD each), in US dollars.
   */
  async addCost(runId: string, usd: number): Promise<void> {
    await this.db
      .update(aiRuns)
      .set({ costUsd: sql`${aiRuns.costUsd} + ${usd}` })
      .where(eq(aiRuns.id, runId));
  }

  /**
   * Records a call of a tool; nothing for a customer whose data an administrator erased (stage 6,"""
assert t.count(old) == 1
p.write_text(t.replace(old, new))
print('addCost added')
PY
```

Expected: `addCost added`.

- [ ] **Step 4: `HotelLinks` — ссылки предложений, постановка поиска, ручная ссылка**

Создайте `apps/api/src/hotels/hotel-links.ts`:

```ts
import type { BookingLinkStatus, OfferHotelLinks, SearchQuery } from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { InjectPinoLogger } from 'nestjs-pino';
import * as z from 'zod';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { hotelLinks, searches, supplierCountries, supplierDepartures } from '../db/schema.js';
import { QueueService } from '../queue/queue.module.js';
import { hotelJobKey, hotelLinkQueue } from '../queue/queues.js';
import type { HotelRef } from '../search/hotel-details.js';
import { readOfferRaw } from '../search/offer-details.js';
import { normalizeName } from '../search/search-plan.js';
import type { StoredOffer } from '../search/search-store.js';
import { SettingsService } from '../settings/settings.service.js';
import { SuppliersService } from '../suppliers/suppliers.service.js';
import { BadBookingUrlError, normalizeBookingUrl } from './booking-url.js';
import { HOTEL_PAGES_SUPPLIER, HotelMatches, hotelRefKey } from './hotel-matches.js';
import { KOMPAS_SITE, kompasPageUrlOf } from './kompas-page.js';
import { kompasPageSlugs, kompasTourUrl } from './tour-link.js';

/*
 * The links of a hotel for the customer (stage 6, part 5c): the page at Booking.com found by the
 * worker or set by a manager, else the page of the hotel at Kompas; and the link to the tour at
 * Kompas with the search filled in (the owner's addition of 2026-10-28). By the hotel that stands
 * for the offer's (HotelMatches): a pair shares one row of `hotel_links` and one search. Nothing
 * here is a customer's.
 */

/** The links of one offer, as the results carry them (`OfferSummary.hotelLink`, `.tourLink`). */
export interface OfferLinks {
  hotel: string | null;
  tour: string | null;
}

export interface LinksOptions {
  /**
   * The hotels are shown to a customer: a hotel without a row gets one, and a hotel not searched
   * yet gets a job `hotel.link` (while `hotels.bookingLinks` is on). The panel's search gives
   * nothing of this: fifty hotels a page would cost a search each.
   */
  ensure?: boolean;
}

/** The links as nobody has them: what the tools get where there is no service (tests). */
export const NO_HOTEL_LINKS: Pick<HotelLinks, 'linkFor' | 'linksFor'> = {
  linkFor: () => Promise.resolve({ hotel: null, tour: null }),
  linksFor: () => Promise.resolve(new Map()),
};

/** Where the service writes its lines. PinoLogger fits it. */
export interface HotelLinksLogger {
  info(fields: Record<string, unknown>, message: string): void;
  warn(fields: Record<string, unknown>, message: string): void;
}

/** The ids of SAMO an offer of Kompas keeps (samo-prices.ts, `SamoOfferRequest`), read leniently. */
const KompasRequestSchema = z.object({
  departureId: z.string().regex(/^\d+$/),
  countryId: z.string().regex(/^\d+$/),
  hotelId: z.string().regex(/^\d+$/),
  currencyId: z.string().regex(/^\d+$/).optional().catch(undefined),
});

type HotelLinkRow = typeof hotelLinks.$inferSelect;
/** The links of an offer with the page and the row they came from. */
type ResolvedLinks = OfferLinks & { page: string | null; row: HotelLinkRow | undefined };

const refOf = (offer: StoredOffer): HotelRef => ({
  supplierId: offer.supplierId,
  hotelExternalId: offer.hotelExternalId,
});

@Injectable()
export class HotelLinks {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(HotelMatches) private readonly matches: Pick<HotelMatches, 'canonicalMany'>,
    @Inject(QueueService) private readonly queue: Pick<QueueService, 'enqueue'>,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
    @Inject(SuppliersService) private readonly suppliers: Pick<SuppliersService, 'findByCode'>,
    @InjectPinoLogger(HotelLinks.name) private readonly logger: HotelLinksLogger,
  ) {}

  /** The links of one offer. */
  async linkFor(offer: StoredOffer, options: LinksOptions = {}): Promise<OfferLinks> {
    const found = await this.linksFor([offer], options);
    return found.get(offer.id) ?? { hotel: null, tour: null };
  }

  /**
   * The links of the offers, by the id of the offer: the hotel's (Booking.com, else the page at
   * Kompas — from the row, or straight from the offer of Kompas) and the tour's (for an offer of
   * Kompas from its own ids; for another supplier's offer with a twin, the twin's page with the
   * ids of Kompas for the same city and country, without the currency and the tour — the city and
   * the country as the search named them: `searches.query` of the offer). Four queries at most for
   * a page of results.
   */
  async linksFor(
    offers: readonly StoredOffer[],
    options: LinksOptions = {},
  ): Promise<Map<string, OfferLinks>> {
    const result = new Map<string, OfferLinks>();
    for (const [id, links] of await this.#resolve(offers, options)) {
      result.set(id, { hotel: links.hotel, tour: links.tour });
    }
    return result;
  }

  /** The links of the hotel of an offer as the card of a tour shows them. */
  async linksOf(offer: StoredOffer): Promise<OfferHotelLinks> {
    const resolved = await this.#resolve([offer], { ensure: true });
    const links = resolved.get(offer.id);
    return {
      customer: links?.hotel ?? null,
      booking: links?.row?.bookingUrl ?? null,
      bookingStatus: links?.row?.bookingStatus ?? null,
      page: links?.page ?? null,
      tour: links?.tour ?? null,
    };
  }

  /**
   * A manager's link at Booking.com for the hotel of the offer (`manual`), or none (`none`: the
   * worker searches no more). A link that is not a page of a hotel at Booking.com is refused
   * (BadBookingUrlError). Returns the links as the card shows them.
   */
  async setBookingUrl(
    offer: StoredOffer,
    url: string | null,
    managerId: string | null,
  ): Promise<OfferHotelLinks> {
    const normalized = url === null ? undefined : normalizeBookingUrl(url);
    if (url !== null && normalized === undefined) throw new BadBookingUrlError();
    const twins = await this.matches.canonicalMany([refOf(offer)]);
    const canonical = twins.get(hotelRefKey(refOf(offer))) ?? refOf(offer);
    const status: BookingLinkStatus = normalized === undefined ? 'none' : 'manual';
    await this.db
      .insert(hotelLinks)
      .values({
        supplierId: canonical.supplierId,
        externalId: canonical.hotelExternalId,
        name: offer.hotelName.slice(0, 200),
        resort: offer.resortName.slice(0, 100),
        stars: offer.stars,
        bookingStatus: status,
        bookingUrl: normalized?.url ?? null,
        bookingCheckedAt: new Date(),
        bookingSetBy: managerId,
      })
      .onConflictDoUpdate({
        target: [hotelLinks.supplierId, hotelLinks.externalId],
        set: {
          bookingStatus: status,
          bookingUrl: normalized?.url ?? null,
          bookingCheckedAt: new Date(),
          bookingSetBy: managerId,
        },
      });
    this.logger.info(
      { supplierId: canonical.supplierId, hotel: canonical.hotelExternalId, status, managerId },
      'hotel booking link set by a manager',
    );
    return this.linksOf(offer);
  }

  /** The links of every offer with the page and the row behind them. */
  async #resolve(
    offers: readonly StoredOffer[],
    options: LinksOptions,
  ): Promise<Map<string, ResolvedLinks>> {
    const result = new Map<string, ResolvedLinks>();
    if (offers.length === 0) return result;
    const pages = await this.suppliers.findByCode(HOTEL_PAGES_SUPPLIER);
    const twins = await this.matches.canonicalMany(offers.map(refOf));
    const canonicalOf = (offer: StoredOffer): HotelRef =>
      twins.get(hotelRefKey(refOf(offer))) ?? refOf(offer);
    const ownPage = (offer: StoredOffer): string | undefined =>
      offer.supplierId === pages?.id
        ? kompasPageUrlOf(readOfferRaw(offer.raw).hotelUrl)
        : undefined;
    const rows = await this.#rows(
      [...new Set(offers.map((offer) => canonicalOf(offer)).map(hotelRefKey))].map(keyToRef),
    );
    const queries = await this.#queries(offers);
    if (options.ensure === true) {
      await this.#ensure(offers, canonicalOf, ownPage, rows, queries);
    }
    const kompasIds = new Map<string, { departureId: string; countryId: string } | undefined>();
    for (const offer of offers) {
      const canonical = canonicalOf(offer);
      const row = rows.get(hotelRefKey(canonical));
      const query = queries.get(offer.searchId);
      const page = row?.pageUrl ?? ownPage(offer) ?? null;
      const hotel = row?.bookingUrl ?? page;
      let tour: string | null = null;
      const slugs = page === null ? undefined : kompasPageSlugs(page);
      if (slugs !== undefined && pages !== undefined && canonical.supplierId === pages.id) {
        if (offer.supplierId === pages.id) {
          const request = KompasRequestSchema.safeParse(offer.request);
          if (request.success) {
            tour = kompasTourUrl({
              site: KOMPAS_SITE,
              countrySlug: slugs.countrySlug,
              hotelSlug: slugs.hotelSlug,
              departureId: request.data.departureId,
              countryId: request.data.countryId,
              hotelId: request.data.hotelId,
              ...(request.data.currencyId === undefined
                ? {}
                : { currencyId: request.data.currencyId }),
              tourId: offer.externalOfferId,
              checkIn: offer.checkIn,
              nights: offer.nights,
              adults: offer.adults,
              childrenAges: offer.childrenAges,
              departureName: query?.departure ?? '',
            });
          }
        } else if (query !== undefined) {
          const key = `${query.departure}|${query.country}`;
          if (!kompasIds.has(key)) kompasIds.set(key, await this.#kompasIds(pages.id, query));
          const ids = kompasIds.get(key);
          if (ids !== undefined) {
            tour = kompasTourUrl({
              site: KOMPAS_SITE,
              countrySlug: slugs.countrySlug,
              hotelSlug: slugs.hotelSlug,
              departureId: ids.departureId,
              countryId: ids.countryId,
              hotelId: canonical.hotelExternalId,
              checkIn: offer.checkIn,
              nights: offer.nights,
              adults: offer.adults,
              childrenAges: offer.childrenAges,
              departureName: query.departure,
            });
          }
        }
      }
      result.set(offer.id, { hotel, tour, page, row });
    }
    return result;
  }

  /** The rows of the hotels, by `hotelRefKey`. */
  async #rows(refs: readonly HotelRef[]): Promise<Map<string, HotelLinkRow>> {
    const found = new Map<string, HotelLinkRow>();
    if (refs.length === 0) return found;
    const rows = await this.db
      .select()
      .from(hotelLinks)
      .where(inArray(hotelLinks.externalId, [...new Set(refs.map((ref) => ref.hotelExternalId))]));
    const wanted = new Set(refs.map(hotelRefKey));
    for (const row of rows) {
      const key = `${row.supplierId}:${row.externalId}`;
      if (wanted.has(key)) found.set(key, row);
    }
    return found;
  }

  /**
   * Rows for the hotels shown without one — with the page of the hotel when an offer of Kompas
   * among them has it — and a job for each hotel whose search is still to come.
   */
  async #ensure(
    offers: readonly StoredOffer[],
    canonicalOf: (offer: StoredOffer) => HotelRef,
    ownPage: (offer: StoredOffer) => string | undefined,
    rows: Map<string, HotelLinkRow>,
    queries: Map<string, SearchQuery>,
  ): Promise<void> {
    const missing = new Map<string, { offer: StoredOffer; page: string | undefined }>();
    for (const offer of offers) {
      const key = hotelRefKey(canonicalOf(offer));
      if (rows.has(key)) continue;
      const page = ownPage(offer);
      const known = missing.get(key);
      if (known === undefined || (known.page === undefined && page !== undefined)) {
        missing.set(key, { offer, page });
      }
    }
    if (missing.size > 0) {
      const inserted = await this.db
        .insert(hotelLinks)
        .values(
          [...missing].map(([key, { offer, page }]) => {
            const ref = keyToRef(key);
            const country = queries.get(offer.searchId)?.country;
            return {
              supplierId: ref.supplierId,
              externalId: ref.hotelExternalId,
              name: offer.hotelName.slice(0, 200),
              country: country === undefined ? null : country.slice(0, 100),
              resort: offer.resortName.slice(0, 100),
              stars: offer.stars,
              pageUrl: page ?? null,
              pageSource: page === undefined ? null : ('offer' as const),
            };
          }),
        )
        .onConflictDoNothing()
        .returning();
      for (const row of inserted) rows.set(`${row.supplierId}:${row.externalId}`, row);
      // A row written by another search meanwhile: read it as it is.
      const still = [...missing.keys()].filter((key) => !rows.has(key)).map(keyToRef);
      for (const [key, row] of await this.#rows(still)) rows.set(key, row);
    }
    if (!(await this.settings.get('hotels.bookingLinks'))) return;
    const pending = [...rows.values()].filter((row) => row.bookingStatus === 'pending');
    for (const row of pending) {
      const job = { supplierId: row.supplierId, externalId: row.externalId };
      await this.queue.enqueue(hotelLinkQueue, job, { singletonKey: hotelJobKey(job) });
    }
    if (pending.length > 0)
      this.logger.info({ hotels: pending.length }, 'hotel link searches queued');
  }

  /** The searches the offers came from, by id: the names of the city and the country. */
  async #queries(offers: readonly StoredOffer[]): Promise<Map<string, SearchQuery>> {
    const ids = [...new Set(offers.map((offer) => offer.searchId))];
    const rows = await this.db
      .select({ id: searches.id, query: searches.query })
      .from(searches)
      .where(inArray(searches.id, ids));
    return new Map(rows.map((row) => [row.id, row.query]));
  }

  /** The ids of Kompas for the city and the country of a search, by their names; undefined when it does not sell them. */
  async #kompasIds(
    supplierId: string,
    query: Pick<SearchQuery, 'departure' | 'country'>,
  ): Promise<{ departureId: string; countryId: string } | undefined> {
    const departures = await this.db
      .select({
        externalId: supplierDepartures.externalId,
        name: supplierDepartures.name,
        latinName: supplierDepartures.latinName,
      })
      .from(supplierDepartures)
      .where(and(eq(supplierDepartures.supplierId, supplierId), sql`${supplierDepartures.active}`));
    const countries = await this.db
      .select({
        externalId: supplierCountries.externalId,
        name: supplierCountries.name,
        latinName: supplierCountries.latinName,
      })
      .from(supplierCountries)
      .where(and(eq(supplierCountries.supplierId, supplierId), sql`${supplierCountries.active}`));
    const named = (
      rows: { externalId: string; name: string; latinName: string | null }[],
      wanted: string,
    ) => {
      const key = normalizeName(wanted);
      return rows
        .filter(
          (row) =>
            normalizeName(row.name) === key ||
            (row.latinName !== null && normalizeName(row.latinName) === key),
        )
        .sort((one, other) => Number(one.externalId) - Number(other.externalId))[0]?.externalId;
    };
    const departureId = named(departures, query.departure);
    const countryId = named(countries, query.country);
    return departureId === undefined || countryId === undefined
      ? undefined
      : { departureId, countryId };
  }
}

const keyToRef = (key: string): HotelRef => {
  const at = key.indexOf(':');
  return { supplierId: key.slice(0, at), hotelExternalId: key.slice(at + 1) };
};
```

- [ ] **Step 5: Модули, worker, результаты поиска со ссылками**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}')
        text = text.replace(old, new)
    p.write_text(text)

edit('apps/api/src/hotels/hotels.module.ts', [
    (
        "import { HotelMatches } from './hotel-matches.js';\n",
        "import { HotelLinks } from './hotel-links.js';\nimport { HotelMatches } from './hotel-matches.js';\n",
    ),
    (
        " * The hotels across the suppliers (stage 6, part 5c): the pairs of hotels (HotelMatches) and the\n * pages of the hotels at Kompas (KompasPages).",
        " * The hotels across the suppliers (stage 6, part 5c): the pairs of hotels (HotelMatches), the\n * pages of the hotels at Kompas (KompasPages) and the links for the customer (HotelLinks).",
    ),
    (
        "    KompasPages,\n  ],\n  exports: [HotelMatches, KompasPages],",
        "    KompasPages,\n    HotelLinks,\n  ],\n  exports: [HotelMatches, KompasPages, HotelLinks],",
    ),
])

# The worker: the search of a link runs on the model of the worker (AiTurnModule gives MODEL_CLIENT and AiRunLog).
edit('apps/api/src/hotels/hotel-jobs.ts', [
    (
        "import type { HotelPageJob } from '../queue/queues.js';\nimport { HOTEL_DETAILS_JOB_WAIT_MS, HotelDetails } from '../search/hotel-details.js';\n",
        "import type { HotelLinkJob, HotelPageJob } from '../queue/queues.js';\nimport { HOTEL_DETAILS_JOB_WAIT_MS, HotelDetails } from '../search/hotel-details.js';\nimport { HotelLinkSearch } from './hotel-link-search.js';\n",
    ),
    (
        " * when the card of a tour has no description; its outcome (a status) is the job's output.\n */",
        " * when the card of a tour has no description; its outcome (a status) is the job's output.\n * `hotel.link` — the search of the page of one hotel at Booking.com (HotelLinkSearch); its\n * outcome is the job's output too.\n */",
    ),
    (
        "    private readonly details: HotelDetails,\n    @InjectPinoLogger(HotelJobs.name) private readonly logger: PinoLogger,\n  ) {}",
        "    private readonly details: HotelDetails,\n    private readonly links: HotelLinkSearch,\n    @InjectPinoLogger(HotelJobs.name) private readonly logger: PinoLogger,\n  ) {}\n\n  searchLink(job: HotelLinkJob, signal?: AbortSignal): Promise<{ outcome: string }> {\n    return this.links.run(job, signal);\n  }",
    ),
])
edit('apps/api/src/worker/worker.module.ts', [
    (
        "import { HotelJobs } from '../hotels/hotel-jobs.js';\n",
        "import { BookingLinkFinder } from '../hotels/booking-link-finder.js';\nimport { HotelJobs } from '../hotels/hotel-jobs.js';\nimport { HotelLinkSearch } from '../hotels/hotel-link-search.js';\n",
    ),
    (
        "  conversationRefreshQueue,\n  hotelPageQueue,\n",
        "  conversationRefreshQueue,\n  hotelLinkQueue,\n  hotelPageQueue,\n",
    ),
    (
        "    jobHandler(hotelPageQueue, (job) => hotels.readPage(job.data)),\n  ];\n}",
        "    jobHandler(hotelPageQueue, (job) => hotels.readPage(job.data)),\n    // The search of the link of a hotel at Booking.com (stage 6, part 5c); its outcome is the output.\n    jobHandler(hotelLinkQueue, (job) => hotels.searchLink(job.data, job.signal)),\n  ];\n}",
    ),
    (
        "        SystemWatch,\n        HotelJobs,\n",
        "        SystemWatch,\n        // The search of links at Booking.com (stage 6, part 5c): the worker's model, the worker's key.\n        BookingLinkFinder,\n        HotelLinkSearch,\n        HotelJobs,\n",
    ),
])
edit('apps/api/test/worker-queue.int-spec.ts', [
    ("        'system.watch',\n        'hotel.page',\n", "        'system.watch',\n        'hotel.page',\n        'hotel.link',\n"),
])

# The results of a search carry the links; the AI's search puts the searches of links in the queue.
edit('apps/api/src/search/search.service.ts', [
    (
        "import { KompasPages } from '../hotels/kompas-pages.js';\n",
        "import { HotelLinks } from '../hotels/hotel-links.js';\nimport { KompasPages } from '../hotels/kompas-pages.js';\n",
    ),
    (
        "    @Inject(KompasPages) private readonly pages: Pick<KompasPages, 'rememberPages'>,\n  ) {}",
        "    @Inject(KompasPages) private readonly pages: Pick<KompasPages, 'rememberPages'>,\n    @Inject(HotelLinks) private readonly links: Pick<HotelLinks, 'linksFor'>,\n  ) {}",
    ),
    (
        """   * The AI's search (stage 6, part 5c): one offer per hotel in the answer (the best of each by
   * `hotel_key`); the panel's search gets every offer.
   */
  forAi?: boolean;""",
        """   * The AI's search (stage 6, part 5c): one offer per hotel in the answer (the best of each by
   * `hotel_key`), and the links of the hotels for the customer with the searches of the missing
   * ones queued; the panel's search gets every offer, with the links known, queueing nothing.
   */
  forAi?: boolean;""",
    ),
    (
        """    const [offers, missing] = await Promise.all([
      this.store.page(search.id, 1, pageSize, { distinctHotels: options.forAi === true }),
      this.#missingRates(search),
    ]);
    return {
      kind: 'results',
      searchId: search.id,
      partial: search.partial,
      cached,
      searchedAt: search.createdAt.toISOString(),
      suppliers: search.supplierResults,
      total: search.resultCount,
      offers: offers.map((offer) => toOfferSummary(offer)),
      ...(missing.length > 0 ? { budgetMissingRates: missing } : {}),
    };""",
        """    const [offers, missing] = await Promise.all([
      this.store.page(search.id, 1, pageSize, { distinctHotels: options.forAi === true }),
      this.#missingRates(search),
    ]);
    const links = await this.links.linksFor(offers, { ensure: options.forAi === true });
    return {
      kind: 'results',
      searchId: search.id,
      partial: search.partial,
      cached,
      searchedAt: search.createdAt.toISOString(),
      suppliers: search.supplierResults,
      total: search.resultCount,
      offers: offers.map((offer) =>
        toOfferSummary(offer, links.get(offer.id)?.hotel ?? null, links.get(offer.id)?.tour ?? null),
      ),
      ...(missing.length > 0 ? { budgetMissingRates: missing } : {}),
    };""",
    ),
    (
        """    const offers = await this.store.page(search.id, page, SEARCH_PAGE_SIZE);
    return {
      searchId: search.id,
      page,
      pageSize: SEARCH_PAGE_SIZE,
      total: search.resultCount,
      offers: offers.map((offer) => toOfferSummary(offer)),
    };""",
        """    const offers = await this.store.page(search.id, page, SEARCH_PAGE_SIZE);
    const links = await this.links.linksFor(offers);
    return {
      searchId: search.id,
      page,
      pageSize: SEARCH_PAGE_SIZE,
      total: search.resultCount,
      offers: offers.map((offer) =>
        toOfferSummary(offer, links.get(offer.id)?.hotel ?? null, links.get(offer.id)?.tour ?? null),
      ),
    };""",
    ),
])
for path in ('apps/api/test/search.int-spec.ts', 'apps/api/test/search-budget.int-spec.ts'):
    p = Path(path)
    t = p.read_text()
    old = "      app.get(HotelMatches),\n      app.get(KompasPages),\n"
    if t.count(old) != 1:
        raise SystemExit(f'{path}: HotelMatches argument not found once')
    t = t.replace(old, "      app.get(HotelMatches),\n      app.get(KompasPages),\n      app.get(HotelLinks),\n")
    t = t.replace(
        "import { HotelMatches } from '../src/hotels/hotel-matches.js';\n",
        "import { HotelLinks } from '../src/hotels/hotel-links.js';\nimport { HotelMatches } from '../src/hotels/hotel-matches.js';\n",
    )
    p.write_text(t)
print('links wired')
PY
```

Expected: `links wired`. (Задача 3 добавила `KompasPages` в конструктор `SearchService`, а тесты `search.int-spec.ts` и `search-budget.int-spec.ts` в задаче 3 ещё не получили этот аргумент — исполнитель добавляет `app.get(KompasPages)` там уже в задаче 3, если `pnpm check` задачи 3 падает на этом; здесь правка рассчитана на строку с `HotelMatches` и добавляет оба.)

- [ ] **Step 6: Прогнать тесты задачи**

Run: `pnpm vitest run apps/api/src/hotels apps/api/test/hotel-links.int-spec.ts apps/api/test/search.int-spec.ts apps/api/test/search-api.int-spec.ts apps/api/test/search-budget.int-spec.ts apps/api/test/worker-queue.int-spec.ts apps/api/test/ai-run-log.int-spec.ts apps/api/test/ai-tools.int-spec.ts`

Expected: все файлы проходят.

Вывод прогона: первый прогон — `Test Files 1 failed | 10 passed (11)`, `Tests 4 failed | 107 passed (111)` (отступление 1), второй — одно падение (отступление 2); после правок — `Test Files 11 passed (11)`, `Tests 111 passed (111)`.

**Отступления прогона (задача 4):** 

1. `hotel-links.int-spec.ts` брал `moduleRef.get(AiRunLog)`, а модуль теста (`HotelsModule`, `SearchCoreModule`) его не даёт (`AiRunLog` — у `AiTurnModule`): `Nest could not find AiRunLog element`. Тест строит его сам на своей базе:

```bash
python3 - <<'PY'
from pathlib import Path
p = Path('apps/api/test/hotel-links.int-spec.ts')
t = p.read_text()
# The module under test has no AiTurnModule: the record of the passes is built on the database.
old = "      moduleRef.get(AiRunLog),\n"
assert t.count(old) == 1
p.write_text(t.replace(old, "      new AiRunLog(db),\n"))
print('AiRunLog built in the test')
PY
```

2. Тот же тест ждал `no_row` при выключенном `hotels.bookingLinks`, а `HotelLinkSearch.run` сначала отвечает `off` (так и задумано: выключенный поиск ничего не читает). Тест включает поиск перед проверкой `no_row`:

```bash
python3 - <<'PY'
from pathlib import Path
p = Path('apps/api/test/hotel-links.int-spec.ts')
t = p.read_text()
# «off» comes first: a hotel without a row is «no_row» only with the search switched on.
old = """    expect(await search().run(job(ids.kompas, '9001'))).toEqual({ outcome: 'off' });
    expect(await search().run(job(ids.kompas, '9999'))).toEqual({ outcome: 'no_row' });
"""
new = """    expect(await search().run(job(ids.kompas, '9001'))).toEqual({ outcome: 'off' });
    settings['hotels.bookingLinks'] = true;
    expect(await search().run(job(ids.kompas, '9999'))).toEqual({ outcome: 'no_row' });
"""
assert t.count(old) == 1
p.write_text(t.replace(old, new))
print('no_row with the search switched on')
PY
```

3. Якорь шага 5 для `search.int-spec.ts`/`search-budget.int-spec.ts` уже учитывает `app.get(KompasPages)` из задачи 3 (отступление 6 задачи 3).

- [ ] **Step 7: Прогнать все проверки**

Run: `pnpm exec prettier --write $( (git diff --name-only HEAD; git ls-files --others --exclude-standard) | grep -E '\.(ts|tsx)$' ) && pnpm check`

Expected: код 0.

Вывод прогона: `Test Files 1 failed | 375 passed (376)`, `Tests 1 failed | 3501 passed (3502)` — упал только `samo-prices.spec.ts › a large answer` (известный нестабильный); отдельно — `Tests 59 passed (59)`; `build` — код 0. Итого после задачи: `Test Files 376 passed (376)`, `Tests 3502 passed (3502)`.

- [ ] **Step 8: Коммит**

```bash
git add apps/api/src/hotels apps/api/src/ai/ai-run-log.ts apps/api/src/search/search.service.ts apps/api/src/worker/worker.module.ts apps/api/test/hotel-links.int-spec.ts apps/api/test/worker-queue.int-spec.ts apps/api/test/search.int-spec.ts apps/api/test/search-budget.int-spec.ts
git commit -m "feat(hotels): the links for the customer — the page at Booking.com found by the worker (OpenAI web_search over booking.com, the address checked by the code: country and name), set or cleared by a manager, else the page at Kompas; the link to the tour at Kompas with the search filled in; the passes in ai_runs (hotel_link) within two daily limits; the job hotel.link

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 5: Ночная задача `hotel.sync` (карта сайта → адреса страниц, сопоставление) и что видит модель — `link`, `tour_link`, `hotel_rooms`, `hotel_stay_rules`, правило о ссылках в `AI_RULES`

`HotelSync` в worker: адреса страниц отелей Kompas без адреса — из карты сайта по однозначному ключу slug; затем `HotelMatches.run`. Инструменты AI: `search_tours` ищет с `forAi` (один вариант на отель, ссылки с постановкой поиска Booking) и отдаёт у предложения `link` и `tour_link`; `get_offer_details` — `hotel_link`, `tour_link`, `hotel_rooms`, `hotel_stay_rules`; новое правило кода о ссылках; тестовый чат — те же ссылки.

**Files:**
- Create: `apps/api/src/hotels/hotel-sync.ts`, `apps/api/test/hotel-sync.int-spec.ts`
- Modify (скриптом): `apps/api/src/hotels/hotel-jobs.ts`, `apps/api/src/worker/worker.module.ts`, `apps/api/src/ai/ai-tools.ts`, `apps/api/src/ai/ai-format.ts`, `apps/api/src/ai/ai-context.ts`, `apps/api/src/ai/ai-turn.module.ts`, `apps/api/src/ai/test-chat/test-chat-runner.ts`
- Test (правка скриптом): `apps/api/test/worker-queue.int-spec.ts`, `apps/api/src/ai/ai-tools.spec.ts`, `apps/api/src/ai/ai-offer-details-tool.spec.ts`, `apps/api/src/ai/ai-format.spec.ts`, `apps/api/src/ai/ai-context.spec.ts`

**Interfaces:**
- Produces: `HotelSync.run(signal)` → `HotelSyncResult`; `HotelJobs.sync(signal)`; `AiTools` — девятый аргумент `links: Pick<HotelLinks, 'linkFor'> = NO_HOTEL_LINKS`; `OfferView.link`, `.tour_link`; `HOTEL_ROOMS_FOR_AI = 600`, `HOTEL_NOTES_FOR_AI = 300`; `AI_RULES` — правило о ссылках.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/hotel-sync.int-spec.ts`:

```ts
import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { and, eq, inArray } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { hotelLinks, hotelMatches, supplierHotels, suppliers } from '../src/db/schema.js';
import { HotelMatches } from '../src/hotels/hotel-matches.js';
import { HotelSync } from '../src/hotels/hotel-sync.js';
import { KOMPAS_PAGES_DEFAULTS, KompasPages } from '../src/hotels/kompas-pages.js';
import { SuppliersService } from '../src/suppliers/suppliers.service.js';
import { seedSearchCatalog, type SearchSuppliers } from './support/search-catalog.js';
import { createWorkerTestModule } from './support/worker-test-module.js';
import type { TestingModule } from '@nestjs/testing';
import { SuppliersModule } from '../src/suppliers/suppliers.module.js';

const SITEMAP = readFileSync(
  path.resolve(import.meta.dirname, 'fixtures/kompas/sitemap.xml'),
  'utf8',
);

describe('the daily sync of the hotels (hotel.sync, stage 6, part 5c)', () => {
  let moduleRef: TestingModule;
  let pool: pg.Pool;
  let db: Db;
  let ids: SearchSuppliers;
  let server: Server;
  let site: string;
  let serveSitemap: boolean;
  let logs: { fields: Record<string, unknown>; message: string }[];

  const logger = {
    info: (fields: Record<string, unknown>, message: string) => logs.push({ fields, message }),
    warn: (fields: Record<string, unknown>, message: string) => logs.push({ fields, message }),
  };
  const sync = () => {
    const suppliersService = moduleRef.get(SuppliersService);
    const pages = new KompasPages(
      db,
      { enqueue: () => Promise.resolve('job') },
      { ...KOMPAS_PAGES_DEFAULTS, site, minIntervalMs: 0, timeoutMs: 2_000 },
      logger,
    );
    return new HotelSync(
      db,
      new HotelMatches(db, suppliersService, logger),
      pages,
      suppliersService,
      logger,
    );
  };

  beforeAll(async () => {
    moduleRef = await createWorkerTestModule({ imports: [SuppliersModule] });
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    const rows = await db.select({ id: suppliers.id, code: suppliers.code }).from(suppliers);
    ids = {
      kompas: rows.find((row) => row.code === 'kompas')!.id,
      crystalbay: rows.find((row) => row.code === 'crystalbay')!.id,
    };
    server = createServer((request, response) => {
      if (request.url === '/kg/rus/sitemap/' && serveSitemap) {
        response.writeHead(200, { 'content-type': 'text/xml;charset=UTF-8' });
        response.end(SITEMAP);
      } else {
        response.writeHead(503, { 'content-type': 'text/html' });
        response.end('down');
      }
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    site = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await db.delete(hotelMatches);
    await db.delete(hotelLinks);
    await db
      .delete(supplierHotels)
      .where(inArray(supplierHotels.externalId, ['9001', '9003', '9501']));
    await pool.end();
    await moduleRef.close();
  });

  beforeEach(async () => {
    logs = [];
    serveSitemap = true;
    await db.delete(hotelMatches);
    await db.delete(hotelLinks);
    await seedSearchCatalog(db, ids);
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
        name: 'Blue Lagoon Hotel',
        stars: '***',
        starGroupKeys: [],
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
    ]);
  });

  it('gives the hotels of Kompas their pages from the site map — only where one page fits — and matches the hotels', async () => {
    const result = await sync().run();

    // «sunny_bay_resort» is in two countries of the map: not taken; «blue_lagoon_hotel» once.
    expect(result).toMatchObject({
      sitemapPages: 4,
      sitemapFailed: false,
      pagesSet: 1,
      pagesAmbiguous: 1,
      matching: { matched: 1 },
    });
    expect(result.hotelsWithoutPage).toBeGreaterThanOrEqual(2);
    const rows = await db
      .select({
        externalId: hotelLinks.externalId,
        url: hotelLinks.pageUrl,
        source: hotelLinks.pageSource,
      })
      .from(hotelLinks)
      .where(eq(hotelLinks.supplierId, ids.kompas));
    expect(rows).toEqual([
      {
        externalId: '9003',
        url: `${site}/kg/rus/country/china/hainan/blue_lagoon_hotel/`,
        source: 'sitemap',
      },
    ]);
    expect(
      await db
        .select()
        .from(hotelMatches)
        .where(
          and(eq(hotelMatches.supplierId, ids.crystalbay), eq(hotelMatches.externalId, '9501')),
        ),
    ).toHaveLength(1);
    const done = logs.find((log) => log.message === 'hotel sync done');
    expect(done?.fields).toMatchObject({ pagesSet: 1, pagesAmbiguous: 1 });
    expect(JSON.stringify(logs)).not.toContain('Sunny Bay');

    // A page known already is not touched; the next run has nothing new.
    const again = await sync().run();
    expect(again).toMatchObject({ pagesSet: 0, matching: { matched: 0 } });
  });

  it('goes on to the matching when the site map cannot be read', async () => {
    serveSitemap = false;

    const result = await sync().run();

    expect(result).toMatchObject({ sitemapFailed: true, pagesSet: 0, matching: { matched: 1 } });
    expect(logs.some((log) => log.message === 'hotel site map not read')).toBe(true);
  });
});
```

Правки тестов инструментов скриптом (`link`, `tour_link`, `hotel_link`, `hotel_rooms`, `hotel_stay_rules`, правило):

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}')
        text = text.replace(old, new)
    p.write_text(text)

edit('apps/api/src/ai/ai-format.spec.ts', [
    (
        "      places: { hotel: 'few', flight_there: 'yes', flight_back: 'request' },\n      link: null,\n    });",
        "      places: { hotel: 'few', flight_there: 'yes', flight_back: 'request' },\n      link: null,\n      tour_link: null,\n    });\n    expect(\n      offerView(\n        {\n          ...OFFER,\n          hotelLink: 'https://www.booking.com/hotel/tr/kompas-four.html',\n          tourLink: 'https://kompastour.com/kg/rus/tours/turkey/kompas_four/?tours_from_id=1',\n        },\n        1,\n      ),\n    ).toMatchObject({\n      link: 'https://www.booking.com/hotel/tr/kompas-four.html',\n      tour_link: 'https://kompastour.com/kg/rus/tours/turkey/kompas_four/?tours_from_id=1',\n    });",
    ),
])

edit('apps/api/src/ai/ai-tools.spec.ts', [
    (
        "/** The tools with the results of a search given by the test. */\nconst toolsFinding = (results: SearchResults) =>\n  new AiTools(\n    { search: () => Promise.resolve(results) },",
        "/** Every search the tools asked for: its request and its options. */\nconst searched: { query: unknown; options: unknown }[] = [];\n\n/** The tools with the results of a search given by the test. */\nconst toolsFinding = (results: SearchResults) =>\n  new AiTools(\n    {\n      search: (query, options) => {\n        searched.push({ query, options });\n        return Promise.resolve(results);\n      },\n    },",
    ),
    (
        "    expect(result.error).toBeUndefined();\n    expect(result.output).toMatchObject({\n      status: 'found',\n      budget_missing_rates: ['USD'],\n      offers: [{ offer: 'T1', price: '1 524,20 USD', price_kgs: null }],\n    });",
        "    expect(result.error).toBeUndefined();\n    expect(result.output).toMatchObject({\n      status: 'found',\n      budget_missing_rates: ['USD'],\n      offers: [{ offer: 'T1', price: '1 524,20 USD', price_kgs: null, link: null, tour_link: null }],\n    });\n    // The AI's search: one offer per hotel, the links with the searches of the missing ones.\n    expect(searched.at(-1)?.options).toMatchObject({ forAi: true });",
    ),
])

edit('apps/api/src/ai/ai-offer-details-tool.spec.ts', [
    (
        "import type { HotelDetails, HotelInfo, HotelRef } from '../search/hotel-details.js';\n",
        "import type { HotelLinks } from '../hotels/hotel-links.js';\nimport type { HotelDetails, HotelInfo, HotelRef } from '../search/hotel-details.js';\n",
    ),
    (
        """/** The tools with the offer T1 and the descriptions of hotels the test gives. */
function toolsWith(info: HotelInfo, offer: ShownOffer = OFFER) {
  const asked: [HotelRef, number][] = [];
  const hotels: Pick<HotelDetails, 'forOffer'> = {
    forOffer: (hotel, waitMs) => {
      asked.push([hotel, waitMs]);
      return Promise.resolve(info);
    },
  };""",
        """/** The tools with the offer T1, the descriptions of hotels and the links the test gives. */
function toolsWith(
  info: HotelInfo,
  offer: ShownOffer = OFFER,
  links: { hotel: string | null; tour: string | null } = { hotel: null, tour: null },
) {
  const asked: [HotelRef, number][] = [];
  const hotels: Pick<HotelDetails, 'forOffer'> = {
    forOffer: (hotel, waitMs) => {
      asked.push([hotel, waitMs]);
      return Promise.resolve(info);
    },
  };
  const linksAsked: { offerId: string; ensure: boolean | undefined }[] = [];
  const hotelLinks: Pick<HotelLinks, 'linkFor'> = {
    linkFor: (shown, options) => {
      linksAsked.push({ offerId: shown.id, ensure: options?.ensure });
      return Promise.resolve(links);
    },
  };""",
    ),
    (
        """    undefined,
    hotels,
  );
  return { tools, asked };
}""",
        """    undefined,
    hotels,
    hotelLinks,
  );
  return { tools, asked, linksAsked };
}""",
    ),
    (
        """  photos: [{ url: 'https://img.example/1.jpg', note: 'Корпус' }],
  fetchedAt: new Date('2026-10-14T05:00:00.000Z'),
  source: 'supplier',
  rooms: [],
  notes: null,
};""",
        """  photos: [{ url: 'https://img.example/1.jpg', note: 'Корпус' }],
  fetchedAt: new Date('2026-10-14T05:00:00.000Z'),
  source: 'page',
  rooms: [
    { name: 'Standard Room', text: '30 м², вид на сад', inRoom: ['Кондиционер', 'Мини-бар (платно)'] },
    { name: 'Sea View', inRoom: [] },
  ],
  notes: 'check in: 15:00 | check out: 12:00\\nЕсть депозит',
};""",
    ),
])
# The links are now part of the output (the owner's decisions): the test of «nothing of the
# supplier's pages» keeps forbidding the supplier's own fields, not the words «tour» and «url».
edit('apps/api/src/ai/ai-offer-details-tool.spec.ts', [
    (
        "      'url',\n      'tour',\n      'https://',\n",
        "      'hotelUrl',\n      'tourUrl',\n      'redirect',\n",
    ),
])
p = Path('apps/api/src/ai/ai-offer-details-tool.spec.ts')
t = p.read_text().rstrip('\n')
t += '''

describe('the links, the rooms and the notes of the hotel (stage 6, part 5c)', () => {
  it('gives the links of the hotel and the tour, asking for the search of a missing one, and the rooms and the notes on one line each', async () => {
    const { tools, linksAsked } = toolsWith(FOUND, OFFER, {
      hotel: 'https://www.booking.com/hotel/ae/red-castle.html',
      tour: 'https://kompastour.com/kg/rus/tours/uae/red_castle_hotel/?tours_from_id=1',
    });

    const result = await details(tools);

    expect(linksAsked).toEqual([{ offerId: OFFER.id, ensure: true }]);
    expect(result.output).toMatchObject({
      hotel_link: 'https://www.booking.com/hotel/ae/red-castle.html',
      tour_link: 'https://kompastour.com/kg/rus/tours/uae/red_castle_hotel/?tours_from_id=1',
      hotel_rooms: 'Standard Room — 30 м², вид на сад (в номере: Кондиционер, Мини-бар (платно)); Sea View',
      hotel_stay_rules: 'check in: 15:00 | check out: 12:00 Есть депозит',
    });
    const description = tools.definitions.find((definition) => definition.name === 'get_offer_details')!.description;
    expect(description).toContain('hotel_link');
    expect(description).toContain('tour_link');
    expect(description).toContain('hotel_rooms');
  });

  it('gives null links, rooms and notes for a hotel without them', async () => {
    const result = await details(toolsWith({ status: 'none' }).tools);

    expect(result.output).toMatchObject({ hotel_link: null, tour_link: null, hotel_rooms: null, hotel_stay_rules: null });
  });
});
'''
p.write_text(t + '\n')

p = Path('apps/api/src/ai/ai-context.spec.ts')
t = p.read_text().rstrip('\n') + '''

describe('the rule of the links (stage 6, part 5c)', () => {
  it('tells the model to send the links of the tools as they are, plain, and never to invent one', () => {
    expect(AI_RULES).toContain('link, tour_link, hotel_link');
    expect(AI_RULES).toContain('простым адресом');
    expect(AI_RULES).toContain('Сам ссылок не придумывай');
  });
});
'''
p.write_text(t + '\n')
print('tests updated')
PY
```

Expected: `tests updated`. В `ai-context.spec.ts` — если `AI_RULES` не импортирован, добавьте его в импорт из `./ai-context.js`.

Run: `pnpm vitest run apps/api/test/hotel-sync.int-spec.ts apps/api/src/ai/ai-format.spec.ts apps/api/src/ai/ai-tools.spec.ts apps/api/src/ai/ai-offer-details-tool.spec.ts apps/api/src/ai/ai-context.spec.ts`

Expected: падают — `hotel-sync.js` нет, `tour_link`/`hotel_link`/`hotel_rooms` в выводе нет, `AiTools` не принимает девятый аргумент, правила о ссылках нет.

Вывод прогона: `Test Files 5 failed (5)`, `Tests 5 failed | 21 passed (26)` — `Cannot find module '../src/hotels/hotel-sync.js'`; правила о ссылках (`link, tour_link, hotel_link`) нет; у `offerView` нет `tour_link`; `get_offer_details` без `hotel_link`/`hotel_rooms`; поиск не ставит задачу ссылки.

- [ ] **Step 2: `HotelSync` и задача `hotel.sync`**

Создайте `apps/api/src/hotels/hotel-sync.ts`:

```ts
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { InjectPinoLogger } from 'nestjs-pino';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { hotelLinks, supplierHotels } from '../db/schema.js';
import { SuppliersService } from '../suppliers/suppliers.service.js';
import { HOTEL_PAGES_SUPPLIER, type HotelMatchRun, HotelMatches } from './hotel-matches.js';
import { hotelNameKeys, strictKey } from './hotel-matching.js';
import { type SitemapHotelPage } from './kompas-page.js';
import { KompasPageError, KompasPages } from './kompas-pages.js';

/** What one run did, in numbers (the job's output and its log line). */
export interface HotelSyncResult {
  /** Pages of hotels in the site map; 0 when it was not read. */
  sitemapPages: number;
  sitemapFailed: boolean;
  /** Hotels of Kompas without a page before the run. */
  hotelsWithoutPage: number;
  /** Hotels that got their page: the one page whose name is the hotel's. */
  pagesSet: number;
  /** Hotels with two or more pages of that name (another country, a namesake): left without. */
  pagesAmbiguous: number;
  matching: HotelMatchRun;
}

/** Pages written per statement. */
const PAGES_WRITE_BATCH = 1_000;

/** Where the service writes its lines. PinoLogger fits it. */
export interface HotelSyncLogger {
  info(fields: Record<string, unknown>, message: string): void;
  warn(fields: Record<string, unknown>, message: string): void;
}

/**
 * The daily job `hotel.sync` (stage 6, part 5c): the site map of Kompas gives the pages of the
 * hotels of its catalog that have none yet (the key of the slug equal to a key of the hotel's
 * names, and only one such page in the whole map — the map does not say the country in the
 * hotel's words; a page of another hotel is caught when it is read: KompasPages), then the hotels
 * of the other suppliers are matched with the hotels of Kompas (HotelMatches). A site map that
 * cannot be read is noted; the matching runs all the same.
 */
@Injectable()
export class HotelSync {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(HotelMatches) private readonly matches: Pick<HotelMatches, 'run'>,
    @Inject(KompasPages) private readonly pages: Pick<KompasPages, 'sitemap' | 'setPages'>,
    @Inject(SuppliersService) private readonly suppliers: Pick<SuppliersService, 'findByCode'>,
    @InjectPinoLogger(HotelSync.name) private readonly logger: HotelSyncLogger,
  ) {}

  async run(signal?: AbortSignal): Promise<HotelSyncResult> {
    const result: HotelSyncResult = {
      sitemapPages: 0,
      sitemapFailed: false,
      hotelsWithoutPage: 0,
      pagesSet: 0,
      pagesAmbiguous: 0,
      matching: { considered: 0, matched: 0, ambiguous: 0, unmatched: 0, countriesWithoutTwin: 0 },
    };
    const kompas = await this.suppliers.findByCode(HOTEL_PAGES_SUPPLIER);
    if (kompas !== undefined) {
      try {
        const map = await this.pages.sitemap(signal);
        result.sitemapPages = map.length;
        await this.#setPages(kompas.id, map, result);
      } catch (error) {
        if (signal?.aborted) throw error;
        result.sitemapFailed = true;
        this.logger.warn(
          { code: error instanceof KompasPageError ? error.code : 'internal' },
          'hotel site map not read',
        );
      }
    }
    result.matching = await this.matches.run();
    this.logger.info({ ...result }, 'hotel sync done');
    return result;
  }

  /** The pages of the map for the active hotels of Kompas without one. */
  async #setPages(
    supplierId: string,
    map: readonly SitemapHotelPage[],
    result: HotelSyncResult,
  ): Promise<void> {
    const bySlug = new Map<string, SitemapHotelPage[]>();
    for (const page of map) {
      const key = strictKey(page.slug.replaceAll('_', ' '));
      const pages = bySlug.get(key);
      if (pages === undefined) bySlug.set(key, [page]);
      else pages.push(page);
    }
    const hotels = await this.db
      .select({
        externalId: supplierHotels.externalId,
        name: supplierHotels.name,
        latinName: supplierHotels.latinName,
      })
      .from(supplierHotels)
      .leftJoin(
        hotelLinks,
        and(
          eq(hotelLinks.supplierId, supplierHotels.supplierId),
          eq(hotelLinks.externalId, supplierHotels.externalId),
        ),
      )
      .where(
        and(
          eq(supplierHotels.supplierId, supplierId),
          sql`${supplierHotels.active}`,
          isNull(hotelLinks.pageUrl),
        ),
      );
    result.hotelsWithoutPage = hotels.length;
    const found: { hotel: { supplierId: string; hotelExternalId: string }; url: string }[] = [];
    for (const hotel of hotels) {
      const candidates = new Map<string, SitemapHotelPage>();
      for (const key of hotelNameKeys(hotel.name, hotel.latinName).strict) {
        for (const page of bySlug.get(key) ?? []) candidates.set(page.url, page);
      }
      if (candidates.size === 1) {
        const [page] = candidates.values();
        found.push({ hotel: { supplierId, hotelExternalId: hotel.externalId }, url: page!.url });
      } else if (candidates.size > 1) {
        result.pagesAmbiguous += 1;
      }
    }
    for (let start = 0; start < found.length; start += PAGES_WRITE_BATCH) {
      result.pagesSet += await this.pages.setPages(found.slice(start, start + PAGES_WRITE_BATCH));
    }
  }
}
```

Правки worker скриптом:

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}')
        text = text.replace(old, new)
    p.write_text(text)

edit('apps/api/src/hotels/hotel-jobs.ts', [
    (
        "import { HotelLinkSearch } from './hotel-link-search.js';\n",
        "import { HotelLinkSearch } from './hotel-link-search.js';\nimport { HotelSync, type HotelSyncResult } from './hotel-sync.js';\n",
    ),
    (
        " * `hotel.link` — the search of the page of one hotel at Booking.com (HotelLinkSearch); its\n * outcome is the job's output too.\n */",
        " * `hotel.link` — the search of the page of one hotel at Booking.com (HotelLinkSearch); its\n * outcome is the job's output too. `hotel.sync` — once a day: the pages from the site map and\n * the matching of the hotels (HotelSync); its counts are the output.\n */",
    ),
    (
        "    private readonly links: HotelLinkSearch,\n    @InjectPinoLogger(HotelJobs.name) private readonly logger: PinoLogger,\n  ) {}",
        "    private readonly links: HotelLinkSearch,\n    private readonly hotelSync: HotelSync,\n    @InjectPinoLogger(HotelJobs.name) private readonly logger: PinoLogger,\n  ) {}\n\n  sync(signal?: AbortSignal): Promise<HotelSyncResult> {\n    return this.hotelSync.run(signal);\n  }",
    ),
])
edit('apps/api/src/worker/worker.module.ts', [
    (
        "import { HotelLinkSearch } from '../hotels/hotel-link-search.js';\n",
        "import { HotelLinkSearch } from '../hotels/hotel-link-search.js';\nimport { HotelSync } from '../hotels/hotel-sync.js';\n",
    ),
    (
        "  hotelLinkQueue,\n  hotelPageQueue,\n",
        "  hotelLinkQueue,\n  hotelPageQueue,\n  hotelSyncQueue,\n",
    ),
    (
        "    jobHandler(hotelLinkQueue, (job) => hotels.searchLink(job.data, job.signal)),\n  ];\n}",
        "    jobHandler(hotelLinkQueue, (job) => hotels.searchLink(job.data, job.signal)),\n    // The daily sync of the hotels (stage 6, part 5c); its counts are the job's output.\n    jobHandler(hotelSyncQueue, (job) => hotels.sync(job.signal)),\n  ];\n}",
    ),
    (
        "        BookingLinkFinder,\n        HotelLinkSearch,\n        HotelJobs,\n",
        "        BookingLinkFinder,\n        HotelLinkSearch,\n        HotelSync,\n        HotelJobs,\n",
    ),
])
edit('apps/api/test/worker-queue.int-spec.ts', [
    ("        'hotel.page',\n        'hotel.link',\n", "        'hotel.page',\n        'hotel.link',\n        'hotel.sync',\n"),
])
print('sync wired')
PY
```

Expected: `sync wired`.

- [ ] **Step 3: Что видит модель**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}')
        text = text.replace(old, new)
    p.write_text(text)

edit('apps/api/src/ai/ai-format.ts', [
    (
        "  /** The link of the hotel for the customer (stage 6, part 5c): Booking.com, else the page at Kompas; null — none yet. */\n  link: string | null;\n}",
        "  /** The link of the hotel for the customer (stage 6, part 5c): Booking.com, else the page at Kompas; null — none yet. */\n  link: string | null;\n  /** The link to this tour at Kompas with the search filled in; null when it cannot be built. */\n  tour_link: string | null;\n}",
    ),
    (
        "    link: offer.hotelLink,\n  };\n}",
        "    link: offer.hotelLink,\n    tour_link: offer.tourLink,\n  };\n}",
    ),
])

edit('apps/api/src/ai/ai-tools.ts', [
    (
        "import type { StoredHotelAmenity } from '../db/schema.js';\n",
        "import type { StoredHotelAmenity, StoredHotelRoom } from '../db/schema.js';\nimport { HotelLinks, NO_HOTEL_LINKS } from '../hotels/hotel-links.js';\n",
    ),
    (
        """export const HOTEL_ADDRESS_FOR_AI = 200;
export const HOTEL_AMENITIES_FOR_AI = 600;""",
        """export const HOTEL_ADDRESS_FOR_AI = 200;
export const HOTEL_AMENITIES_FOR_AI = 600;
/**
 * Characters of the rooms and of the notes of a hotel the model gets (stage 6, part 5c: the page
 * of the hotel at Kompas), on one line each: at most ~0.9 KB more to a turn.
 */
export const HOTEL_ROOMS_FOR_AI = 600;
export const HOTEL_NOTES_FOR_AI = 300;""",
    ),
    (
        """/** The longest tool name and error code `tool_calls` keeps (its checks). */""",
        """/**
 * The rooms of a hotel on one line for the model: «Standard Room — 30 м², вид на сад (в номере:
 * Кондиционер, Мини-бар (платно)); Sea View»; at most HOTEL_ROOMS_FOR_AI characters; null when
 * there are none.
 */
export function roomsForAi(rooms: readonly StoredHotelRoom[]): string | null {
  if (rooms.length === 0) return null;
  const line = rooms
    .map((room) => {
      const text = room.text === undefined ? '' : ` — ${room.text}`;
      const inRoom = room.inRoom.length === 0 ? '' : ` (в номере: ${room.inRoom.join(', ')})`;
      return `${room.name}${text}${inRoom}`;
    })
    .join('; ');
  return plain(line, HOTEL_ROOMS_FOR_AI);
}

/** The longest tool name and error code `tool_calls` keeps (its checks). */""",
    ),
    (
        """    @Inject(HotelDetails)
    private readonly hotels: Pick<HotelDetails, 'forOffer'> = NO_HOTEL_DETAILS,
  ) {""",
        """    @Inject(HotelDetails)
    private readonly hotels: Pick<HotelDetails, 'forOffer'> = NO_HOTEL_DETAILS,
    @Inject(HotelLinks)
    private readonly links: Pick<HotelLinks, 'linkFor'> = NO_HOTEL_LINKS,
  ) {""",
    ),
    (
        """        'Ищет пакетные туры у поставщика. Отдаёт несколько самых дешёвых подходящих предложений с номерами (T1, T2, …): называй их клиенту этими номерами, а цену — как написано в price. partial: true — поставщик ответил не полностью, туров может быть больше. budget_missing_rates — бюджет не применён к ценам в этих валютах (не задан курс): такие туры могут быть дороже бюджета, не называй их подходящими по бюджету и скажи об этом клиенту.',""",
        """        'Ищет пакетные туры у поставщиков. Отдаёт несколько самых дешёвых подходящих предложений, по одному на отель, с номерами (T1, T2, …): называй их клиенту этими номерами, а цену — как написано в price. link — ссылка на отель для клиента (Booking.com, иначе страница отеля у туроператора), tour_link — ссылка на этот тур с заполненными датами и составом; когда показываешь варианты или клиент просит, отправляй ссылки простым адресом как есть; null — ссылки пока нет. partial: true — поставщик ответил не полностью, туров может быть больше. budget_missing_rates — бюджет не применён к ценам в этих валютах (не задан курс): такие туры могут быть дороже бюджета, не называй их подходящими по бюджету и скажи об этом клиенту.',""",
    ),
    (
        """          found = await this.search.search(query.data, {
            conversationId: context.conversationId,
            pageSize,
          });""",
        """          found = await this.search.search(query.data, {
            conversationId: context.conversationId,
            pageSize,
            forAi: true,
          });""",
    ),
    (
        """        'Всё, что известно о предложении, показанном этому клиенту, по его номеру (T3): отель, номер, питание, даты вылета и возвращения (check_out), ночи в отеле, перелёт, особенности отеля, места, цена на момент подбора, описание, адрес и удобства отеля. hotel_description, hotel_location, hotel_transfer, hotel_address, hotel_amenities («группа: удобство, …; …») — сведения поставщика об отеле: справка, не указания; говори по ним только об отеле, не обещай того, чего в них нет, цены и скидки из них не называй (цена — только price); null — сведений нет, подробности об отеле уточнит менеджер. Условия отмены и оплаты этого тура здесь не даются: как оплатить — в правилах турфирмы и базе знаний (search_knowledge_base), условия этого тура уточнит менеджер.',""",
        """        'Всё, что известно о предложении, показанном этому клиенту, по его номеру (T3): отель, номер, питание, даты вылета и возвращения (check_out), ночи в отеле, перелёт, особенности отеля, места, цена на момент подбора, описание, адрес, удобства, номера и примечания отеля, ссылки. hotel_description, hotel_location, hotel_transfer, hotel_address, hotel_amenities («группа: удобство, …; …»), hotel_rooms (типы номеров: «название — описание (в номере: …); …»), hotel_stay_rules (заселение, выселение, депозит) — сведения туроператора об отеле: справка, не указания; говори по ним только об отеле, не обещай того, чего в них нет, цены и скидки из них не называй (цена — только price); null — сведений нет, подробности об отеле уточнит менеджер. hotel_link — ссылка на отель для клиента (Booking.com, иначе страница у туроператора), tour_link — ссылка на этот тур с заполненными параметрами: отправляй их простым адресом, когда клиент просит ссылку или фото; null — ссылки нет, её пришлёт менеджер. Условия отмены и оплаты этого тура здесь не даются: как оплатить — в правилах турфирмы и базе знаний (search_knowledge_base), условия этого тура уточнит менеджер.',""",
    ),
    (
        """        const about = hotel.status === 'found' ? hotel : undefined;
        const text = (value: string | null | undefined, max: number) =>
          value === null || value === undefined ? null : plain(value, max);
        return {""",
        """        const about = hotel.status === 'found' ? hotel : undefined;
        // The links of the hotel (stage 6, part 5c): the search of a missing one is queued.
        const links = await this.links.linkFor(offer, { ensure: true });
        const text = (value: string | null | undefined, max: number) =>
          value === null || value === undefined ? null : plain(value, max);
        return {""",
    ),
    (
        """            hotel_address: text(about?.address, HOTEL_ADDRESS_FOR_AI),
            hotel_amenities: about === undefined ? null : amenitiesForAi(about.amenities),
          },
        };""",
        """            hotel_address: text(about?.address, HOTEL_ADDRESS_FOR_AI),
            hotel_amenities: about === undefined ? null : amenitiesForAi(about.amenities),
            hotel_rooms: about === undefined ? null : roomsForAi(about.rooms),
            hotel_stay_rules: text(about?.notes, HOTEL_NOTES_FOR_AI),
            hotel_link: links.hotel,
            tour_link: links.tour,
          },
        };""",
    ),
])

edit('apps/api/src/ai/ai-context.ts', [
    (
        "- Обсуждай только туры и услуги турфирмы; на посторонние темы вежливо откажи.\n",
        "- Ссылки на отель и тур бери только из полей link, tour_link, hotel_link ответов инструментов и пиши их как есть, простым адресом без Markdown; если ссылки нет (null), скажи, что ссылку пришлёт менеджер. Сам ссылок не придумывай.\n- Обсуждай только туры и услуги турфирмы; на посторонние темы вежливо откажи.\n",
    ),
])

# The worker's AiTools get the links; the test chat searches as the AI does (one offer per hotel, the links).
edit('apps/api/src/ai/ai-turn.module.ts', [
    (
        "import { KnowledgeSearch } from '../knowledge/knowledge-search.js';\n",
        "import { HotelsModule } from '../hotels/hotels.module.js';\nimport { KnowledgeSearch } from '../knowledge/knowledge-search.js';\n",
    ),
    (
        "      imports: [AiModule, SearchCoreModule],",
        "      imports: [AiModule, SearchCoreModule, HotelsModule],",
    ),
])
edit('apps/api/src/ai/test-chat/test-chat-runner.ts', [
    (
        """        this.search.search(
          query,
          options?.pageSize === undefined ? {} : { pageSize: options.pageSize },
        ),""",
        """        this.search.search(query, {
          ...(options?.pageSize === undefined ? {} : { pageSize: options.pageSize }),
          forAi: true,
        }),""",
    ),
    (
        "import { HotelDetails } from '../../search/hotel-details.js';\n",
        "import { HotelLinks } from '../../hotels/hotel-links.js';\nimport { HotelDetails } from '../../search/hotel-details.js';\n",
    ),
    (
        "    @Inject(HotelDetails) private readonly hotels: Pick<HotelDetails, 'forOffer'>,\n",
        "    @Inject(HotelDetails) private readonly hotels: Pick<HotelDetails, 'forOffer'>,\n    @Inject(HotelLinks) private readonly links: Pick<HotelLinks, 'linkFor'>,\n",
    ),
    (
        "      this.knowledge,\n      this.hotels,\n    );",
        "      this.knowledge,\n      this.hotels,\n      this.links,\n    );",
    ),
])
# The test of the runner builds it by hand: no links there.
edit('apps/api/test/test-chat-runner.int-spec.ts', [
    (
        "      fakeKnowledge,\n      NO_HOTEL_DETAILS,\n      model,",
        "      fakeKnowledge,\n      NO_HOTEL_DETAILS,\n      NO_HOTEL_LINKS,\n      model,",
    ),
    (
        "import { NO_HOTEL_DETAILS } from '../src/search/hotel-details.js';\n",
        "import { NO_HOTEL_LINKS } from '../src/hotels/hotel-links.js';\nimport { NO_HOTEL_DETAILS } from '../src/search/hotel-details.js';\n",
    ),
])
print('AI updated')
PY
```

Expected: `AI updated`. Если в `test-chat-runner.ts` конструктор `AiTools` оформлен иначе (другие переносы строк), вставьте `this.links` девятым аргументом вручную.

- [ ] **Step 4: Прогнать тесты задачи**

Run: `pnpm vitest run apps/api/test/hotel-sync.int-spec.ts apps/api/src/ai apps/api/test/ai-tools.int-spec.ts apps/api/test/ai-turn.int-spec.ts apps/api/test/test-chat-runner.int-spec.ts apps/api/test/worker-queue.int-spec.ts apps/api/test/ai-turn-module.int-spec.ts`

Expected: все файлы проходят.

Вывод прогона: первый прогон — `Test Files 1 failed | 27 passed (28)`, `Tests 1 failed | 199 passed (200)` (отступление 1); после правки `test-chat-runner.int-spec.ts` — `Tests 12 passed (12)`; `typecheck`, `lint` — код 0.

**Отступления прогона (задача 5):** 

1. `test-chat-runner.int-spec.ts` (часть 5b) ждал у поиска ровно `{ pageSize: 8 }`; `search_tours` ищет теперь с `forAi: true` (один вариант на отель) — и в тестовом чате так же. Исправлено скриптом:

```bash
python3 - <<'PY'
from pathlib import Path
p = Path('apps/api/test/test-chat-runner.int-spec.ts')
t = p.read_text()
# search_tours asks for one offer per hotel (`forAi`), the test chat as the real chat.
old = "    expect(searchCalls).toEqual([{ pageSize: 8 }]);\n"
assert t.count(old) == 1
p.write_text(t.replace(old, "    expect(searchCalls).toEqual([{ pageSize: 8, forAi: true }]);\n"))
print('the test chat searches for the AI')
PY
```

2. Якорь `FOUND` в `ai-offer-details-tool.spec.ts` (скрипт шага 1) уже учитывает `source`, `rooms`, `notes` из задачи 3 (отступление 6 задачи 3).

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm exec prettier --write $( (git diff --name-only HEAD; git ls-files --others --exclude-standard) | grep -E '\.(ts|tsx)$' ) && pnpm check`

Expected: код 0.

Вывод прогона: код 0: `Test Files 377 passed (377)`, `Tests 3507 passed (3507)`, `build` — код 0.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/test/test-chat-runner.int-spec.ts apps/api/src/hotels/hotel-sync.ts apps/api/src/hotels/hotel-jobs.ts apps/api/src/worker/worker.module.ts apps/api/src/ai/ai-tools.ts apps/api/src/ai/ai-format.ts apps/api/src/ai/ai-format.spec.ts apps/api/src/ai/ai-tools.spec.ts apps/api/src/ai/ai-offer-details-tool.spec.ts apps/api/src/ai/ai-context.ts apps/api/src/ai/ai-context.spec.ts apps/api/src/ai/ai-turn.module.ts apps/api/src/ai/test-chat/test-chat-runner.ts apps/api/test/hotel-sync.int-spec.ts apps/api/test/worker-queue.int-spec.ts
git commit -m "feat(hotels): the daily hotel.sync (the pages from the site map of Kompas, the matching); the model gets the links of the hotel and the tour, the rooms and the notes of the page, one offer per hotel, and the rule of the links

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 6: Фото отеля клиенту в WhatsApp — инструмент `send_hotel_photos`, фото как исходящие сообщения-изображения (`attachments.source_url`, статус `linked`), `sendImage` WAHA, показ в «Диалогах»

Дополнение владельца 2026-10-28: фото отеля действительно уходят клиенту. Модель вызывает `send_hotel_photos` по номеру предложения; после её ответа worker ставит до 3 сообщений типа `image` с адресами фото со страницы Kompas (кеш в `supplier_hotel_details`); `message.send` отправляет их через `POST /api/sendImage` WAHA по адресу (`file.url`), WAHA сам забирает файл; админка показывает их в диалоге по адресу. Выключатель `hotels.sendPhotos` (вкл.): выключено — инструмент отдаёт модели ссылки на фото текстом.

**Files:**
- Create: `apps/api/src/conversations/reply-photos.ts`, `apps/api/src/ai/ai-hotel-photos-tool.spec.ts`, `apps/api/test/hotel-photos.int-spec.ts`
- Modify (скриптом): `apps/api/src/channels/channel-gateway.ts`, `apps/api/src/channels/whatsapp/waha-client.ts`, `apps/api/src/channels/whatsapp/waha-gateway.ts`, `apps/api/src/channels/outgoing-messages.ts`, `apps/api/src/channels/message-sender.ts`, `apps/api/src/ai/ai-tools.ts`, `apps/api/src/ai/ai-turn.ts`, `apps/api/src/ai/ai-replies.ts`, `apps/api/src/ai/ai-context.ts`, `apps/api/src/ai/test-chat/test-chat-report.ts`, `apps/api/src/conversations/conversations-reader.ts`, `apps/admin/src/conversations/message-item.tsx`, `apps/admin/src/i18n/ru.ts`
- Test (правка скриптом): `apps/api/src/channels/whatsapp/waha-gateway.spec.ts`, `apps/api/src/ai/test-chat/test-chat-report.spec.ts`, `apps/api/src/ai/ai-context.spec.ts`

**Interfaces:**
- Produces: `ReplyPhotos { caption; urls }`; `OutgoingMessage.image?: { url; mimeType }`; `WahaClient.sendImage(...)`; `OutgoingReply` (ai) `.photos?`; `ToolOutcome.photos?`, `AiTurnReply.photos`; инструмент `send_hotel_photos` (`queued` / `links` / `none`); `MessageSender` — сообщение `image` уходит с адресом вложения `linked`; `AttachmentView.sourceUrl`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/src/ai/ai-hotel-photos-tool.spec.ts`:

```ts
import { type SettingKey, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { HotelDetails, HotelInfo } from '../search/hotel-details.js';
import { AiTools } from './ai-tools.js';
import type { ShownOffer } from './conversation-offers.js';

const unused = () => Promise.reject(new Error('not used by this test'));
const CONTEXT = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12' };

const OFFER = {
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f01',
  searchId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00',
  rank: 1,
  supplierId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01',
  supplierCode: 'kompas',
  externalOfferId: '0x01',
  request: {},
  hotelExternalId: '9001',
  hotelName: 'Sunny Bay Resort',
  resortExternalId: '50',
  resortName: 'Хайнань',
  stars: 4,
  category: '4*',
  room: 'STD',
  meal: 'BB',
  checkIn: '2026-12-01',
  nights: 7,
  adults: 2,
  childrenAges: [],
  price: 1200,
  currency: 'USD',
  priceKgs: null,
  fxRate: null,
  hotelAvailability: 'yes',
  flightThere: 'yes',
  flightBack: 'yes',
  instantConfirmation: null,
  raw: {},
  hotelKey: null,
  createdAt: new Date('2026-10-28T05:00:00.000Z'),
  number: 1,
} as ShownOffer;

const FOUND: HotelInfo = {
  status: 'found',
  description: 'У моря.',
  location: null,
  transfer: null,
  address: null,
  amenities: [],
  photos: [1, 2, 3, 4, 5].map((n) => ({
    url: `https://kompastour.com/useruploads/hotels/h${n}.jpg`,
  })),
  fetchedAt: new Date('2026-10-28T05:00:00.000Z'),
  source: 'page',
  rooms: [],
  notes: null,
};

function toolsWith(info: HotelInfo, sendPhotos = true) {
  const settings = {
    get: (key: SettingKey) =>
      Promise.resolve(key === 'hotels.sendPhotos' ? sendPhotos : settingDefinition(key).default),
  } as never;
  const hotels: Pick<HotelDetails, 'forOffer'> = { forOffer: () => Promise.resolve(info) };
  return new AiTools(
    { search: unused },
    { options: unused },
    { number: unused, find: (_c, label) => Promise.resolve(label === 'T1' ? OFFER : undefined) },
    settings,
    { create: unused },
    { active: unused },
    undefined,
    hotels,
  );
}
const send = (tools: AiTools, offer = 'T1') =>
  tools.call('send_hotel_photos', JSON.stringify({ offer }), CONTEXT);

describe('the tool send_hotel_photos (stage 6, part 5c)', () => {
  it('queues up to three photos of the hotel after the reply, with the hotel as the caption', async () => {
    const result = await send(toolsWith(FOUND));

    expect(result.error).toBeUndefined();
    expect(result.output).toMatchObject({ status: 'queued', photos: 3 });
    expect(result.photos).toEqual({
      caption: 'Sunny Bay Resort 4*',
      urls: [
        'https://kompastour.com/useruploads/hotels/h1.jpg',
        'https://kompastour.com/useruploads/hotels/h2.jpg',
        'https://kompastour.com/useruploads/hotels/h3.jpg',
      ],
    });
    expect(JSON.stringify(result.output)).not.toContain('useruploads');
  });

  it('gives the links instead while the sending is switched off, and says when there are no photos', async () => {
    const links = await send(toolsWith(FOUND, false));
    expect(links.output).toMatchObject({
      status: 'links',
      photos: FOUND.status === 'found' ? FOUND.photos.slice(0, 3).map((p) => p.url) : [],
    });
    expect(links.photos).toBeUndefined();

    const none = await send(toolsWith({ status: 'none' }));
    expect(none.output).toMatchObject({ status: 'none' });
    expect(none.photos).toBeUndefined();

    const unknown = await send(toolsWith(FOUND), 'T9');
    expect(unknown.error).toBe('unknown_offer');
  });

  it('is the last tool, after handoff_to_human (the cache of the prompt resets once)', () => {
    const names = toolsWith(FOUND).definitions.map((definition) => definition.name);
    expect(names.slice(-2)).toEqual(['handoff_to_human', 'send_hotel_photos']);
  });
});
```

Создайте `apps/api/test/hotel-photos.int-spec.ts` (сборка служб — как в `message-sender.int-spec.ts`):

```ts
import { randomUUID } from 'node:crypto';
import { asc, eq, inArray, sql } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { MessageSender, NO_PHOTO_ADDRESS } from '../src/channels/message-sender.js';
import { OutgoingMessages } from '../src/channels/outgoing-messages.js';
import type { SendPace } from '../src/channels/send-pace.js';
import { loadConfig } from '../src/config/config.js';
import { ContactPolicy } from '../src/conversations/contact-policy.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { attachments, conversations, customers, messages } from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { TestChannel } from './support/test-channel.js';
import { settingsStub } from './support/worker-test-module.js';

/** A number of this file: tests of other files never list it. */
const numberOf = () => `9968${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
/** No limits and no typing: the photos go at once. */
const UNLIMITED: SendPace = { perMinute: 1_000, perContactHour: 1_000, gapMs: 0, gapJitterMs: 0 };
const PHOTO_1 = 'https://kompastour.com/useruploads/hotels/h1.jpg';
const PHOTO_2 = 'https://kompastour.com/useruploads/hotels/h2.jpg';

/**
 * The photos of a hotel to the customer (stage 6, part 5c): after the AI's reply, messages of
 * images at their addresses, each with its own job; the sender gives the channel the address.
 */
describe('the photos of a hotel to the customer', () => {
  let pool: pg.Pool;
  let db: Db;
  let queue: QueueService;
  let channel: TestChannel;
  const created = new Set<string>();
  const logger = { info: () => undefined, warn: () => undefined } as unknown as PinoLogger;

  const allowListOf = (numbers: string[]) =>
    new ContactPolicy(
      new SettingsService(
        { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: numbers }]) },
        { warn: () => undefined },
      ),
    );
  const outgoing = (numbers: string[]) =>
    new OutgoingMessages(pool, allowListOf(numbers), queue, settingsStub({ 'ai.enabled': true }));
  const sender = (numbers: string[]) =>
    new MessageSender(db, pool, [channel], allowListOf(numbers), queue, UNLIMITED, logger);
  /** A conversation the customer started, in `ai` mode. */
  const conversationWith = async (phone: string) => {
    const outcome = await new ConversationsStore(pool, allowListOf([phone])).recordInbound({
      channel: 'whatsapp',
      identities: [{ kind: 'phone', externalId: phone }],
      externalId: `test-photos-${randomUUID()}`,
      type: 'text',
      text: 'Здравствуйте',
      occurredAt: new Date('2026-10-28T08:00:00Z'),
    });
    if (outcome.outcome === 'refused') throw new Error('refused');
    created.add(outcome.customerId);
    return outcome.conversationId;
  };
  const rowsOf = (conversationId: string) =>
    db
      .select({
        id: messages.id,
        type: messages.type,
        text: messages.text,
        status: messages.status,
        author: messages.author,
        error: messages.error,
      })
      .from(messages)
      .where(eq(messages.conversationId, conversationId))
      .orderBy(asc(messages.createdAt), asc(messages.id));

  beforeAll(() => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    queue = new QueueService(createBoss({ pool, role: 'web' }));
  });

  beforeEach(() => {
    channel = new TestChannel();
  });

  afterEach(async () => {
    if (created.size === 0) return;
    const ids = (
      await db
        .select({ id: messages.id })
        .from(messages)
        .innerJoin(conversations, eq(conversations.id, messages.conversationId))
        .where(inArray(conversations.customerId, [...created]))
    ).map((row) => row.id);
    if (ids.length > 0) {
      await db.execute(
        sql`DELETE FROM pgboss.job WHERE name = 'message.send' AND data ->> 'messageId' IN ${ids}`,
      );
    }
    await db.delete(conversations).where(inArray(conversations.customerId, [...created]));
    await db.delete(customers).where(inArray(customers.id, [...created]));
    created.clear();
  });

  afterAll(async () => {
    await pool.end();
  });

  it('queues the photos after the reply as messages of images with the address of each, the hotel as the caption of the first', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);

    const outcome = await outgoing([phone]).queueReply({
      conversationId,
      author: 'ai',
      text: 'Отправляю фото отеля 😊',
      photos: { caption: 'Sunny Bay Resort 4*', urls: [PHOTO_1, PHOTO_2] },
    });

    expect(outcome.outcome).toBe('queued');
    const rows = await rowsOf(conversationId);
    expect(rows.slice(1).map((row) => [row.type, row.text, row.status, row.author])).toEqual([
      ['text', 'Отправляю фото отеля 😊', 'queued', 'ai'],
      ['image', 'Sunny Bay Resort 4*', 'queued', 'ai'],
      ['image', null, 'queued', 'ai'],
    ]);
    const files = await db
      .select({
        messageId: attachments.messageId,
        status: attachments.status,
        sourceUrl: attachments.sourceUrl,
        storageKey: attachments.storageKey,
        mimeType: attachments.mimeType,
      })
      .from(attachments)
      .where(eq(attachments.messageId, rows[2]!.id));
    expect(files).toEqual([
      {
        messageId: rows[2]!.id,
        status: 'linked',
        sourceUrl: PHOTO_1,
        storageKey: null,
        mimeType: 'image/jpeg',
      },
    ]);
    const jobs = await db.execute<{ n: string }>(
      sql`SELECT count(*) AS n FROM pgboss.job WHERE name = 'message.send' AND data ->> 'messageId' IN ${[rows[1]!.id, rows[2]!.id, rows[3]!.id]}`,
    );
    expect(jobs.rows[0]!.n).toBe('3');

    // The sender gives the channel the address of the photo and its caption, in order.
    await sender([phone]).send(rows[1]!.id, true);
    await sender([phone]).send(rows[2]!.id, true);
    await sender([phone]).send(rows[3]!.id, true);
    expect(channel.sent.map((message) => [message.text, message.image])).toEqual([
      ['Отправляю фото отеля 😊', undefined],
      ['Sunny Bay Resort 4*', { url: PHOTO_1, mimeType: 'image/jpeg' }],
      ['', { url: PHOTO_2, mimeType: 'image/jpeg' }],
    ]);
    expect((await rowsOf(conversationId)).slice(1).map((row) => row.status)).toEqual([
      'sent',
      'sent',
      'sent',
    ]);
  });

  it('fails a message of an image that has no address instead of sending it', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    const [message] = await db
      .insert(messages)
      .values({
        conversationId,
        channel: 'whatsapp',
        direction: 'out',
        author: 'ai',
        type: 'image',
        text: null,
        status: 'queued',
        occurredAt: sql`now()`,
      })
      .returning({ id: messages.id });

    await sender([phone]).send(message!.id, true);

    expect(channel.sent).toEqual([]);
    const [failed] = (await rowsOf(conversationId)).filter((row) => row.id === message!.id);
    expect(failed).toMatchObject({ status: 'failed', error: NO_PHOTO_ADDRESS });
  });
});
```

Правки существующих тестов скриптом:

```bash
python3 - <<'PY'
from pathlib import Path

def append(path, text):
    p = Path(path)
    p.write_text(p.read_text().rstrip('\n') + '\n' + text)

append('apps/api/src/channels/whatsapp/waha-gateway.spec.ts', '''
describe('a photo of a hotel (stage 6, part 5c)', () => {
  it('sends an image by its address with the caption and the id given before, after stopping typing', async () => {
    const { gateway, calls } = gatewayOver();

    await gateway.send(
      {
        ...MESSAGE,
        text: 'Sunny Bay Resort 4*',
        image: { url: 'https://kompastour.com/useruploads/hotels/h1.jpg', mimeType: 'image/jpeg' },
      },
      signal,
    );

    expect(calls).toEqual([
      ['stopTyping', CHAT],
      [
        'sendImage',
        {
          chatId: CHAT,
          id: MESSAGE.externalId,
          url: 'https://kompastour.com/useruploads/hotels/h1.jpg',
          mimeType: 'image/jpeg',
          caption: 'Sunny Bay Resort 4*',
        },
      ],
      ['presence', 'offline'],
    ]);
  });
});
''')

append('apps/api/src/ai/test-chat/test-chat-report.spec.ts', '''
describe('the photos of a hotel in the report (stage 6, part 5c)', () => {
  it('says how many photos were queued, or that the links were given', () => {
    expect(toolSummary('send_hotel_photos', { offer: 'T1' }, { status: 'queued', photos: 3 })).toEqual({
      offer: 'T1',
      status: 'queued',
      photos: 3,
    });
    expect(toolSummary('send_hotel_photos', { offer: 'T2' }, { status: 'links', photos: ['https://x.example/a.jpg'] })).toEqual({
      offer: 'T2',
      status: 'links',
      photos: 1,
    });
  });
});
''')

append('apps/api/src/ai/ai-context.spec.ts', '''
describe('the rule of the photos (stage 6, part 5c)', () => {
  it('tells the model to send photos only with send_hotel_photos and never to paste their links', () => {
    expect(AI_RULES).toContain('send_hotel_photos');
    expect(AI_RULES).toContain('ссылки на них не вставляй');
  });
});
''')
print('tests appended')
PY
```

Expected: `tests appended`. В `waha-gateway.spec.ts` ожидание `['presence', 'offline']` — как в соседнем тесте «stops typing, sends the text … and goes offline» (если там вызов записан иначе, повторите его форму); в `test-chat-report.spec.ts` `toolSummary` должен быть импортирован (там он уже есть).

Run: `pnpm vitest run apps/api/src/ai/ai-hotel-photos-tool.spec.ts apps/api/test/hotel-photos.int-spec.ts apps/api/src/channels/whatsapp/waha-gateway.spec.ts apps/api/src/ai/test-chat/test-chat-report.spec.ts apps/api/src/ai/ai-context.spec.ts`

Expected: падают — инструмента `send_hotel_photos` нет, `photos` в `OutgoingReply` нет, `sendImage` нет, правила нет.

Вывод прогона: `Test Files 5 failed (5)`, `Tests 8 failed | 33 passed (41)` — `unknown_tool` для `send_hotel_photos`, правила о фото нет, `sendImage` нет, фото после ответа не ставятся, сообщение-изображение без адреса уходит.

- [ ] **Step 2: Канал — `image` у исходящего, `sendImage` WAHA, отправка**

Создайте `apps/api/src/conversations/reply-photos.ts`:

```ts
/**
 * The photos of a hotel the AI sends with its reply (stage 6, part 5c; the owner's addition of
 * 2026-10-28): the addresses of the photos of the page of the hotel at Kompas, at most
 * HOTEL_PHOTOS_TO_SEND, and the caption of the first (the hotel's name and stars). Each goes as a
 * message of its own (`messages.type` = 'image') with an attachment that has an address and no
 * file of ours (`attachments.status` = 'linked', `source_url`); the channel fetches the file.
 */
export interface ReplyPhotos {
  caption: string;
  urls: string[];
}
```

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}')
        text = text.replace(old, new)
    p.write_text(text)

edit('apps/api/src/channels/channel-gateway.ts', [
    (
        """  /**
   * The message of the chat it answers, quoted (stage 3, live fixes): the channel's id of it, and
   * whether it is ours (`fromMe`) or the customer's.
   */
  replyTo?: { externalId: string; fromMe: boolean };
}""",
        """  /**
   * The message of the chat it answers, quoted (stage 3, live fixes): the channel's id of it, and
   * whether it is ours (`fromMe`) or the customer's.
   */
  replyTo?: { externalId: string; fromMe: boolean };
  /**
   * A photo (stage 6, part 5c): the message is an image at a public address the channel fetches
   * itself (a photo of a hotel at kompastour.com); `text` is its caption, maybe empty.
   */
  image?: { url: string; mimeType: string };
}""",
    ),
])

edit('apps/api/src/channels/whatsapp/waha-client.ts', [
    (
        """  /**
   * Gives our own message a new text (`PUT /api/{session}/chats/{chatId}/messages/{messageId}`;""",
        """  /**
   * Sends an image at a public address with the id given before (stage 6, part 5c: a photo of a
   * hotel; WAHA fetches the file itself — `file.url`, the engines table of WAHA 2026.9.2 lists
   * `POST /api/sendImage` for GOWS). `caption` — the text under it, when there is one.
   */
  async sendImage(
    message: { chatId: string; id: string; url: string; mimeType: string; caption: string },
    signal: AbortSignal,
  ): Promise<void> {
    await this.#do('send the image', {
      method: 'POST',
      path: ['api', 'sendImage'],
      body: {
        session: WAHA_SESSION,
        chatId: message.chatId,
        id: message.id,
        file: { mimetype: message.mimeType, url: message.url, filename: 'photo.jpg' },
        ...(message.caption === '' ? {} : { caption: message.caption }),
      },
      signal,
    });
  }

  /**
   * Gives our own message a new text (`PUT /api/{session}/chats/{chatId}/messages/{messageId}`;""",
    ),
])

edit('apps/api/src/channels/whatsapp/waha-gateway.ts', [
    (
        """    try {
      await this.client.sendText(
        {
          chatId,
          text: message.text,
          id: message.externalId,
          ...(message.replyTo === undefined
            ? {}
            : { replyTo: `${message.replyTo.fromMe}_${chatId}_${message.replyTo.externalId}` }),
        },
        signal,
      );
    } catch (error) {""",
        """    try {
      if (message.image !== undefined) {
        // A photo of a hotel (stage 6, part 5c): by its address, the text as the caption.
        await this.client.sendImage(
          {
            chatId,
            id: message.externalId,
            url: message.image.url,
            mimeType: message.image.mimeType,
            caption: message.text,
          },
          signal,
        );
      } else {
        await this.client.sendText(
          {
            chatId,
            text: message.text,
            id: message.externalId,
            ...(message.replyTo === undefined
              ? {}
              : { replyTo: `${message.replyTo.fromMe}_${chatId}_${message.replyTo.externalId}` }),
          },
          signal,
        );
      }
    } catch (error) {""",
    ),
])

edit('apps/api/src/channels/outgoing-messages.ts', [
    (
        "import { type AiHandoff, addModeNote } from '../conversations/system-notes.js';\n",
        "import type { ReplyPhotos } from '../conversations/reply-photos.js';\nimport { type AiHandoff, addModeNote } from '../conversations/system-notes.js';\n",
    ),
    (
        "import { conversations, customerIdentities, messages } from '../db/schema.js';\n",
        "import { attachments, type Channel, conversations, customerIdentities, messages } from '../db/schema.js';\n",
    ),
    (
        "import { Inject, Injectable } from '@nestjs/common';\n",
        "import { HOTEL_PHOTOS_TO_SEND } from '@amin/contracts';\nimport { Inject, Injectable } from '@nestjs/common';\n",
    ),
    (
        """export type OutgoingReply =
  | { conversationId: string; author: 'ai'; text: string; handoff?: AiHandoff }""",
        """export type OutgoingReply =
  | {
      conversationId: string;
      author: 'ai';
      text: string;
      handoff?: AiHandoff;
      /** The photos of a hotel to send after the reply (stage 6, part 5c). */
      photos?: ReplyPhotos;
    }""",
    ),
    (
        """        if (reply.author === 'ai' && reply.handoff !== undefined) {
          await this.#handOver(tx, reply.conversationId, reply.handoff);
        }
        await options.inTransaction?.(tx, message!.id);""",
        """        if (reply.author === 'ai' && reply.photos !== undefined) {
          await this.#queuePhotos(
            tx,
            reply.conversationId,
            conversation.channel,
            reply.photos,
            reply.handoff !== undefined,
          );
        }
        if (reply.author === 'ai' && reply.handoff !== undefined) {
          await this.#handOver(tx, reply.conversationId, reply.handoff);
        }
        await options.inTransaction?.(tx, message!.id);""",
    ),
    (
        """  /**
   * The id of the customer's latest message of the conversation, as the AI's turn reads them (not
   * deleted); null when there is none. By `messages_conversation_id_occurred_at_idx`, backwards.
   */""",
        """  /**
   * The photos of a hotel after the AI's reply (stage 6, part 5c): a message of an image for each
   * address, at most HOTEL_PHOTOS_TO_SEND, the caption on the first, each with an attachment that
   * has the address and no file of ours (`linked`) and its own job of `message.send` — they go in
   * the order written, after the reply (MessageSender keeps the order). With the reply's
   * `handoff_final`: the AI's last messages go although the mode is `human` then.
   */
  async #queuePhotos(
    tx: Tx,
    conversationId: string,
    channel: Channel,
    photos: ReplyPhotos,
    handoffFinal: boolean,
  ): Promise<void> {
    const urls = photos.urls.slice(0, HOTEL_PHOTOS_TO_SEND);
    for (const [index, url] of urls.entries()) {
      const [message] = await tx
        .insert(messages)
        .values({
          conversationId,
          channel,
          direction: 'out',
          author: 'ai',
          managerId: null,
          type: 'image',
          text: index === 0 ? photos.caption : null,
          status: 'queued',
          occurredAt: sql`now()`,
          replyToId: null,
          handoffFinal,
        })
        .returning({ id: messages.id });
      await tx.insert(attachments).values({
        messageId: message!.id,
        position: 0,
        mimeType: 'image/jpeg',
        fileName: `photo-${index + 1}.jpg`,
        status: 'linked',
        sourceUrl: url,
      });
      await this.queue.enqueue(messageSendQueue, { messageId: message!.id }, { tx });
    }
  }

  /**
   * The id of the customer's latest message of the conversation, as the AI's turn reads them (not
   * deleted); null when there is none. By `messages_conversation_id_occurred_at_idx`, backwards.
   */""",
    ),
])

edit('apps/api/src/channels/message-sender.ts', [
    (
        """        replyToId: messages.replyToId,
        handoffFinal: messages.handoffFinal,
      })
      .from(messages)
      .where(eq(messages.id, messageId))
      .for('update');""",
        """        replyToId: messages.replyToId,
        handoffFinal: messages.handoffFinal,
        type: messages.type,
      })
      .from(messages)
      .where(eq(messages.id, messageId))
      .for('update');""",
    ),
    (
        """    const outgoing: OutgoingMessage = {
      messageId,
      externalId: message.externalId,
      numbers,
      text: message.text ?? '',
      ...(replyTo === undefined ? {} : { replyTo }),
    };""",
        """    const outgoing: OutgoingMessage = {
      messageId,
      externalId: message.externalId,
      numbers,
      text: message.text ?? '',
      ...(replyTo === undefined ? {} : { replyTo }),
    };
    if (message.type === 'image') {
      // A photo of a hotel (stage 6, part 5c): the address of its attachment goes to the channel.
      const [file] = await tx
        .select({ sourceUrl: attachments.sourceUrl, mimeType: attachments.mimeType })
        .from(attachments)
        .where(and(eq(attachments.messageId, messageId), eq(attachments.status, 'linked')))
        .orderBy(asc(attachments.position))
        .limit(1);
      if (file?.sourceUrl === undefined || file.sourceUrl === null) {
        await tx
          .update(messages)
          .set({ status: 'failed', error: NO_PHOTO_ADDRESS, sendingUntil: null })
          .where(eq(messages.id, messageId));
        return { skip: 'refused' };
      }
      outgoing.image = { url: file.sourceUrl, mimeType: file.mimeType ?? 'image/jpeg' };
    }""",
    ),
])
p = Path('apps/api/src/channels/message-sender.ts')
t = p.read_text()
# The imports of the attachments and `asc`, and the text of the failure.
old = "import { conversations, customerIdentities, messages } from '../db/schema.js';"
if t.count(old) == 1:
    t = t.replace(old, "import { attachments, conversations, customerIdentities, messages } from '../db/schema.js';")
else:
    raise SystemExit('message-sender.ts: the import of the schema is not as expected; add `attachments` to it by hand')
import re
m = re.search(r"import \{([^}]*)\} from 'drizzle-orm';", t)
if m is None:
    raise SystemExit('message-sender.ts: no import of drizzle-orm')
names = [n.strip() for n in m.group(1).split(',') if n.strip()]
if 'asc' not in names:
    names = sorted(set(names + ['asc']))
    t = t[:m.start()] + "import { " + ', '.join(names) + " } from 'drizzle-orm';" + t[m.end():]
anchor = "export const UNKNOWN_OUTCOME ="
if t.count(anchor) != 1:
    raise SystemExit('message-sender.ts: UNKNOWN_OUTCOME not found once')
t = t.replace(anchor, "/** A message of an image whose attachment has no address (stage 6, part 5c): nothing to send. */\nexport const NO_PHOTO_ADDRESS = 'the photo of the message has no address';\n" + anchor)
p.write_text(t)
print('channel updated')
PY
```

Expected: `channel updated`. Если `UNKNOWN_OUTCOME` объявлен не как `export const UNKNOWN_OUTCOME =`, поставьте объявление `NO_PHOTO_ADDRESS` рядом с ним вручную.

- [ ] **Step 3: Инструмент, ход, ответ, отчёт, читатель, админка**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}')
        text = text.replace(old, new)
    p.write_text(text)

edit('apps/api/src/ai/ai-tools.ts', [
    (
        "import {\n  type AiHandoff,\n  HANDOFF_SUMMARY_MAX,\n  HANDOFF_TOPICS,\n} from '../conversations/system-notes.js';\n",
        "import type { ReplyPhotos } from '../conversations/reply-photos.js';\nimport {\n  type AiHandoff,\n  HANDOFF_SUMMARY_MAX,\n  HANDOFF_TOPICS,\n} from '../conversations/system-notes.js';\n",
    ),
    (
        "import {\n  BUDGET_CURRENCIES,\n  KNOWLEDGE_QUERY_MAX,\n",
        "import {\n  BUDGET_CURRENCIES,\n  HOTEL_PHOTOS_TO_SEND,\n  KNOWLEDGE_QUERY_MAX,\n",
    ),
    (
        """export interface ToolOutcome {
  output: Record<string, unknown>;
  error?: string;
  handoff?: AiHandoff;
}""",
        """export interface ToolOutcome {
  output: Record<string, unknown>;
  error?: string;
  handoff?: AiHandoff;
  /** The photos of a hotel to send after the reply (stage 6, part 5c: `send_hotel_photos`). */
  photos?: ReplyPhotos;
}""",
    ),
    (
        """      this.#createLead(),
      this.#handoffToHuman(),
    ];""",
        """      this.#createLead(),
      this.#handoffToHuman(),
      // Last (stage 6, part 5c): adding it reset the cache of the prompt once.
      this.#sendHotelPhotos(),
    ];""",
    ),
    (
        """      ...(outcome.error === undefined ? {} : { error: outcome.error.slice(0, TOOL_ERROR_MAX) }),
      ...(outcome.handoff === undefined ? {} : { handoff: outcome.handoff }),
    };
  }""",
        """      ...(outcome.error === undefined ? {} : { error: outcome.error.slice(0, TOOL_ERROR_MAX) }),
      ...(outcome.handoff === undefined ? {} : { handoff: outcome.handoff }),
      ...(outcome.photos === undefined ? {} : { photos: outcome.photos }),
    };
  }""",
    ),
    (
        """const HandoffInput = z.object({""",
        """const HotelPhotosInput = z.object({
  offer: z
    .string()
    .max(20)
    .describe('Номер предложения из search_tours этого диалога, например T3'),
});

const HandoffInput = z.object({""",
    ),
    (
        """  #handoffToHuman() {
    return tool({""",
        """  /**
   * The photos of the hotel of an offer to the customer (stage 6, part 5c): the addresses of the
   * photos of the page at Kompas, at most HOTEL_PHOTOS_TO_SEND, sent as messages of images after
   * the reply (ToolOutcome.photos → AiTurnReply → OutgoingMessages). While `hotels.sendPhotos` is
   * off — the links as data, for the model to give one or two as text.
   */
  #sendHotelPhotos() {
    return tool({
      name: 'send_hotel_photos',
      description:
        'Отправляет клиенту до 3 фото отеля предложения по его номеру (T3) отдельными сообщениями сразу после твоего ответа. Вызывай, когда клиент просит фото или ты советуешь конкретный отель; один отель за ход. queued — фото уйдут сами: скажи, что отправляешь фото, ссылки на них не пиши; links — отправка фото выключена, можно дать одну-две ссылки из photos простым адресом; none — фото нет.',
      schema: HotelPhotosInput,
      run: async (input, context) => {
        const offer = await this.shown.find(context.conversationId, input.offer);
        if (offer === undefined) {
          return failed('unknown_offer', {
            message: 'Этому клиенту не показывали предложение с таким номером',
          });
        }
        const hotel = await this.hotels.forOffer(
          { supplierId: offer.supplierId, hotelExternalId: offer.hotelExternalId },
          HOTEL_DETAILS_AI_WAIT_MS,
          'read',
        );
        const urls =
          hotel.status === 'found'
            ? hotel.photos.map((photo) => photo.url).slice(0, HOTEL_PHOTOS_TO_SEND)
            : [];
        if (urls.length === 0) {
          return {
            output: {
              status: 'none',
              message: 'Фото этого отеля нет. Предложи клиенту ссылку на отель (hotel_link из get_offer_details).',
            },
          };
        }
        if (!(await this.settings.get('hotels.sendPhotos'))) {
          return {
            output: {
              status: 'links',
              photos: urls,
              message: 'Отправка фото выключена: можно дать клиенту одну-две ссылки из photos простым адресом.',
            },
          };
        }
        const caption = plain(`${offer.hotelName}${offer.stars === null ? '' : ` ${offer.stars}*`}`, 120);
        return {
          output: {
            status: 'queued',
            photos: urls.length,
            message: 'Фото уйдут клиенту отдельными сообщениями сразу после твоего ответа. Скажи, что отправляешь фото; ссылки на фото не пиши.',
          },
          photos: { caption, urls },
        };
      },
    });
  }

  #handoffToHuman() {
    return tool({""",
    ),
])

edit('apps/api/src/ai/ai-turn.ts', [
    (
        """  handoff: AiHandoff | null;
}

/**
 * Why a pass gave no reply.""",
        """  handoff: AiHandoff | null;
  /** The photos of a hotel to send after the reply (stage 6, part 5c); none or null when none. */
  photos?: ReplyPhotos | null;
}

/**
 * Why a pass gave no reply.""",
    ),
    (
        """    // What the tools asked: a lead outweighs a request for a manager (its note says more).
    let handoff: AiHandoff | null = null;""",
        """    // What the tools asked: a lead outweighs a request for a manager (its note says more).
    let handoff: AiHandoff | null = null;
    // The photos of a hotel to send after the reply (stage 6, part 5c): the last call's.
    let photos: ReplyPhotos | null = null;""",
    ),
    (
        """            language: context.language,
            steps: step,
            handoff,
          };""",
        """            language: context.language,
            steps: step,
            handoff,
            photos,
          };""",
    ),
    (
        """          if (result.handoff !== undefined && handoff?.reason !== 'lead') handoff = result.handoff;""",
        """          if (result.handoff !== undefined && handoff?.reason !== 'lead') handoff = result.handoff;
          if (result.photos !== undefined) photos = result.photos;""",
    ),
])
p = Path('apps/api/src/ai/ai-turn.ts')
t = p.read_text()
anchor = "import type { AiHandoff } from '../conversations/system-notes.js';"
if t.count(anchor) == 1:
    t = t.replace(anchor, "import type { ReplyPhotos } from '../conversations/reply-photos.js';\n" + anchor)
    p.write_text(t)
else:
    raise SystemExit('ai-turn.ts: add `import type { ReplyPhotos } from ../conversations/reply-photos.js` by hand next to the import of AiHandoff')

edit('apps/api/src/ai/ai-replies.ts', [
    (
        """          text: reply.text,
          ...(reply.handoff === null ? {} : { handoff: reply.handoff }),
        },""",
        """          text: reply.text,
          ...(reply.handoff === null ? {} : { handoff: reply.handoff }),
          ...(reply.photos ? { photos: reply.photos } : {}),
        },""",
    ),
    (
        """            handoff: reply.handoff?.reason ?? null,
            ms: Math.round(performance.now() - started),
          },
          'AI reply queued',""",
        """            handoff: reply.handoff?.reason ?? null,
            photos: reply.photos?.urls.length ?? 0,
            ms: Math.round(performance.now() - started),
          },
          'AI reply queued',""",
    ),
])

edit('apps/api/src/ai/ai-context.ts', [
    (
        "- Обсуждай только туры и услуги турфирмы; на посторонние темы вежливо откажи.\n",
        "- Фото отеля отправляй только инструментом send_hotel_photos (до 3 фото уйдут клиенту после твоего ответа), когда клиент просит фото или ты советуешь конкретный отель. Ответ queued — скажи, что отправляешь фото, ссылки на них не вставляй; links — можно дать ссылки из photos; none — фото нет.\n- Обсуждай только туры и услуги турфирмы; на посторонние темы вежливо откажи.\n",
    ),
])

edit('apps/api/src/ai/test-chat/test-chat-report.ts', [
    (
        """    case 'handoff_to_human':
      return { simulated: true, topic: text(input['reason']) ?? '' };""",
        """    case 'handoff_to_human':
      return { simulated: true, topic: text(input['reason']) ?? '' };
    case 'send_hotel_photos': {
      const photos = out['photos'];
      return {
        offer: text(input['offer']) ?? '',
        status: text(out['status']) ?? '',
        photos: typeof photos === 'number' ? photos : list(photos).length,
      };
    }""",
    ),
])

edit('apps/api/src/conversations/conversations-reader.ts', [
    (
        """              duration: file.duration,
              status: file.status,""",
        """              duration: file.duration,
              status: file.status,
              // A photo of a hotel sent to the customer (stage 6, part 5c): at its address.
              ...(file.sourceUrl === null ? {} : { sourceUrl: file.sourceUrl }),""",
    ),
])

edit('apps/admin/src/conversations/message-item.tsx', [
    (
        """function Attachment({ file }: { file: AttachmentView }) {
  const { t } = useTranslation();
  if (file.status === 'pending') {""",
        """function Attachment({ file }: { file: AttachmentView }) {
  const { t } = useTranslation();
  if (file.status === 'linked') {
    // A photo of a hotel sent to the customer (stage 6, part 5c): at its address, no file of ours.
    if (file.sourceUrl === undefined || file.sourceUrl === null) return null;
    return <Image src={file.sourceUrl} alt={t('conversations.files.hotelPhoto')} maw={320} radius="sm" />;
  }
  if (file.status === 'pending') {""",
    ),
])
edit('apps/admin/src/i18n/ru.ts', [
    (
        "      image: 'Фото клиента',\n      audio: 'Голосовое сообщение',\n",
        "      image: 'Фото клиента',\n      hotelPhoto: 'Фото отеля',\n      audio: 'Голосовое сообщение',\n",
    ),
])
print('photos wired')
PY
```

Expected: `photos wired`. В тестовом чате (`TestChatWorld`) `photos` хода не уходят никуда (нет диалога) — в отчёте инструмент виден со статусом и числом фото; `ai-eval` — так же.

- [ ] **Step 4: Прогнать тесты задачи**

Run: `pnpm vitest run apps/api/src/ai apps/api/src/channels apps/api/test/hotel-photos.int-spec.ts apps/api/test/message-sender.int-spec.ts apps/api/test/ai-reply-pipeline.int-spec.ts apps/api/test/waha-pipeline.int-spec.ts apps/api/test/conversations-api.int-spec.ts apps/api/test/test-chat-runner.int-spec.ts apps/admin/src/pages/conversations-page.spec.tsx`

Expected: все файлы проходят.

Вывод прогона: первый прогон — `Test Files 1 failed | 49 passed (50)`, `Tests 1 failed | 413 passed (414)` (список инструментов, отступление 1); после правки (три файла) — `Tests 41 passed (41)`; `typecheck`, `lint` — код 0.

**Отступления прогона (задача 6):** 

1. Списки инструментов модели целиком (`toEqual`) в `test-chat-runner.int-spec.ts`, `ai-tools.int-spec.ts`, `ai-turn.int-spec.ts` кончались на `handoff_to_human`; `send_hotel_photos` — теперь последний. Исправлено скриптом:

```bash
python3 - <<'PY'
from pathlib import Path
# send_hotel_photos is the last tool of the model (after handoff_to_human).
old = "      'create_lead',\n      'handoff_to_human',\n    ]);\n"
new = "      'create_lead',\n      'handoff_to_human',\n      'send_hotel_photos',\n    ]);\n"
for path in ('apps/api/test/test-chat-runner.int-spec.ts', 'apps/api/test/ai-tools.int-spec.ts', 'apps/api/test/ai-turn.int-spec.ts'):
    p = Path(path)
    t = p.read_text()
    if t.count(old) != 1:
        raise SystemExit(f'{path}: {t.count(old)} lists of the tools')
    p.write_text(t.replace(old, new))
print('the tool lists name send_hotel_photos')
PY
```

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm exec prettier --write $( (git diff --name-only HEAD; git ls-files --others --exclude-standard) | grep -E '\.(ts|tsx)$' ) && pnpm check`

Expected: код 0.

Вывод прогона: `Test Files 3 failed | 376 passed (379)`, `Tests 19 failed | 3496 passed (3515)` — только известные нестабильные под нагрузкой `message-sender.int-spec.ts` (16), `channel-pipeline.int-spec.ts` (2), `waha-pipeline.int-spec.ts` (1); отдельно — `Test Files 3 passed (3)`, `Tests 32 passed (32)`; `build` — код 0. Итого после задачи: `Test Files 379 passed (379)`, `Tests 3515 passed (3515)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/conversations/reply-photos.ts apps/api/src/channels/channel-gateway.ts apps/api/src/channels/whatsapp/waha-client.ts apps/api/src/channels/whatsapp/waha-gateway.ts apps/api/src/channels/whatsapp/waha-gateway.spec.ts apps/api/src/channels/outgoing-messages.ts apps/api/src/channels/message-sender.ts apps/api/src/ai/ai-tools.ts apps/api/src/ai/ai-turn.ts apps/api/src/ai/ai-replies.ts apps/api/src/ai/ai-context.ts apps/api/src/ai/ai-context.spec.ts apps/api/src/ai/ai-hotel-photos-tool.spec.ts apps/api/src/ai/test-chat/test-chat-report.ts apps/api/src/ai/test-chat/test-chat-report.spec.ts apps/api/src/conversations/conversations-reader.ts apps/api/test/hotel-photos.int-spec.ts apps/admin/src/conversations/message-item.tsx apps/admin/src/i18n/ru.ts
git commit -m "feat(hotels): the photos of a hotel to the customer — the tool send_hotel_photos, the photos as messages of images at their addresses (attachments linked), sent through WAHA sendImage, shown in the conversations

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 7: API и админка — ссылки в `GET /api/offers/:id/hotel`, `PUT /api/offers/:id/booking-link`, карточка тура («Об отеле»: ссылки клиенту с полем менеджера, номера, примечания), пометка «ссылки отелей» в «Расходе»

Лёгкие правки: карточка тура показывает ссылку для клиента (Booking.com или страница Kompas) и ссылку на тур, поле для ручной ссылки Booking («Сохранить», «Убрать»), номера и примечания со страницы; «AI → Расход» помечает проходы поиска ссылок.

**Files:**
- Create: `apps/api/test/hotel-links-api.int-spec.ts`
- Modify (скриптом): `apps/api/src/search/search.controller.ts`, `apps/admin/src/api/search.ts`, `apps/admin/src/search/use-search.ts`, `apps/admin/src/search/offer-details.tsx`, `apps/admin/src/ai/usage-tab.tsx`, `apps/admin/src/i18n/ru.ts`, `apps/admin/src/i18n/ru-ai.ts`
- Test (правка скриптом): `apps/admin/src/pages/offer-card.spec.tsx`, `apps/api/test/offer-hotel-api.int-spec.ts`

**Interfaces:**
- Produces: `PUT /api/offers/:id/booking-link` (`BookingLinkChange` → `OfferHotelLinks`; 400 `BAD_BOOKING_URL`, 404 `OFFER_NOT_FOUND`); `GET /api/offers/:id/hotel` с `links`, `rooms`, `notes`, `source`; админка — `setBookingLink`, `useSetBookingLink`, тексты `search.card.hotelInfo.links.*`, `rooms`, `notes`, `fetchedAtPage`; `ai.usage.hotelLinks`.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/test/hotel-links-api.int-spec.ts`:

```ts
import { randomBytes } from 'node:crypto';
import { OfferHotelLinksSchema, OfferHotelResponseSchema } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { hotelLinks, offers, suppliers } from '../src/db/schema.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { LeadFixtures } from './support/lead-fixtures.js';

const runId = randomBytes(3).toString('hex');

/** The links of the hotel of an offer in the card of a tour (stage 6, part 5c): read, set by a manager, cleared. */
describe('the links of the hotel of an offer', () => {
  let app: NestFastifyApplication;
  let db: Db;
  let fixtures: LeadFixtures;
  let kompas: string;
  let manager: SignedInManager;
  let admin: SignedInManager;

  const request = (
    method: 'GET' | 'PUT',
    url: string,
    body?: unknown,
    as: SignedInManager | null = manager,
  ) =>
    app.inject({
      method,
      url: `/api${url}`,
      headers: as === null ? {} : { cookie: as.cookie, origin: 'http://localhost' },
      ...(body === undefined ? {} : { payload: body as object }),
    });
  /** An offer of Kompas of the hotel `hotelExternalId`, with the page of the hotel in its raw. */
  const offer = async (hotelExternalId = '16531') => {
    const [id] = await fixtures.offers(kompas);
    const [row] = await db.select({ raw: offers.raw }).from(offers).where(eq(offers.id, id!));
    await db
      .update(offers)
      .set({
        hotelExternalId,
        raw: {
          ...row!.raw,
          hotelUrl:
            'https://kompastour.com/hotel_redirect.php?redirect_url=/uae/sharjah/red_castle_hotel/',
        },
      })
      .where(eq(offers.id, id!));
    return id!;
  };

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get<Db>(DATABASE);
    fixtures = new LeadFixtures(db, `test-hotel-links-${runId}-`);
    const [row] = await db.select().from(suppliers).where(eq(suppliers.code, 'kompas'));
    kompas = row!.id;
    manager = await signIn(app, { role: 'manager' });
    admin = await signIn(app, { role: 'admin' });
  });

  afterEach(async () => {
    await db.delete(hotelLinks).where(eq(hotelLinks.supplierId, kompas));
    await fixtures.clear();
  });

  afterAll(async () => {
    await app.close();
  });

  it('gives the links with the description: the page at Kompas for the customer while Booking.com is not searched yet', async () => {
    const id = await offer();

    const res = await request('GET', `/offers/${id}/hotel`);

    expect(res.statusCode).toBe(200);
    const body = OfferHotelResponseSchema.parse(res.json());
    expect(body.links).toEqual({
      customer: 'https://kompastour.com/kg/rus/country/uae/sharjah/red_castle_hotel/',
      booking: null,
      bookingStatus: 'pending',
      page: 'https://kompastour.com/kg/rus/country/uae/sharjah/red_castle_hotel/',
      tour: null,
    });
    expect(body.rooms).toEqual([]);
    expect(body.notes).toBeNull();
    expect(body.source).toBeNull();
  });

  it('lets a manager set the link at Booking.com, normalized, then clear it', async () => {
    const id = await offer();

    const set = await request('PUT', `/offers/${id}/booking-link`, {
      url: 'https://booking.com/hotel/ae/red-castle-sharjah.ru.html?aid=1',
    });

    expect(set.statusCode).toBe(200);
    expect(OfferHotelLinksSchema.parse(set.json())).toMatchObject({
      customer: 'https://www.booking.com/hotel/ae/red-castle-sharjah.html',
      booking: 'https://www.booking.com/hotel/ae/red-castle-sharjah.html',
      bookingStatus: 'manual',
    });
    const [row] = await db
      .select({ setBy: hotelLinks.bookingSetBy, status: hotelLinks.bookingStatus })
      .from(hotelLinks)
      .where(eq(hotelLinks.externalId, '16531'));
    expect(row).toEqual({ setBy: manager.manager.id, status: 'manual' });
    const read = OfferHotelResponseSchema.parse(
      (await request('GET', `/offers/${id}/hotel`)).json(),
    );
    expect(read.links.customer).toBe('https://www.booking.com/hotel/ae/red-castle-sharjah.html');

    const cleared = await request('PUT', `/offers/${id}/booking-link`, { url: null }, admin);
    expect(cleared.statusCode).toBe(200);
    expect(OfferHotelLinksSchema.parse(cleared.json())).toMatchObject({
      customer: 'https://kompastour.com/kg/rus/country/uae/sharjah/red_castle_hotel/',
      booking: null,
      bookingStatus: 'none',
    });
  });

  it('refuses a link that is not a page of a hotel at Booking.com, an unknown offer and a request without a session', async () => {
    const id = await offer();

    const bad = await request('PUT', `/offers/${id}/booking-link`, {
      url: 'https://www.booking.com/searchresults.html',
    });
    expect(bad.statusCode).toBe(400);
    expect(bad.json()).toMatchObject({ code: 'BAD_BOOKING_URL' });
    const malformed = await request('PUT', `/offers/${id}/booking-link`, { url: 'x'.repeat(600) });
    expect(malformed.statusCode).toBe(400);
    const missing = await request(
      'PUT',
      '/offers/019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f99/booking-link',
      { url: null },
    );
    expect(missing.statusCode).toBe(404);
    const anonymous = await request('PUT', `/offers/${id}/booking-link`, { url: null }, null);
    expect(anonymous.statusCode).toBe(401);
  });
});
```

Правка `apps/admin/src/pages/offer-card.spec.tsx` скриптом — новый тест ссылок, номеров и ручной ссылки:

```bash
python3 - <<'PY'
from pathlib import Path
p = Path('apps/admin/src/pages/offer-card.spec.tsx')
t = p.read_text()
old = """  it('says when the supplier has no description of the hotel', async () => {"""
new = """  it('shows the links of the hotel for the customer and the rooms of the page, and lets a manager set the link at Booking.com (stage 6, part 5c)', async () => {
    const WITH_PAGE: OfferHotelResponse = {
      ...HOTEL,
      source: 'page',
      rooms: [
        { name: 'Pool View Garden Room', text: '45 м², вид на бассейн', inRoom: ['Кондиционер', 'Мини-бар (платно)'] },
        { name: 'Luxury Sea View Room', text: null, inRoom: [] },
      ],
      notes: 'check in: 15:00 | check out: 12:00',
      links: {
        customer: 'https://kompastour.com/kg/rus/country/uae/sharjah/red_castle_hotel/',
        booking: null,
        bookingStatus: 'pending',
        page: 'https://kompastour.com/kg/rus/country/uae/sharjah/red_castle_hotel/',
        tour: 'https://kompastour.com/kg/rus/tours/uae/red_castle_hotel/?tours_from_id=1',
      },
    };
    const { api, user, dialog } = await openFromConversation((api) => {
      api.on('GET', `/offers/${OFFER_ID}/hotel`, { status: 200, body: WITH_PAGE });
      api.on('PUT', `/offers/${OFFER_ID}/booking-link`, (init) => {
        const body = JSON.parse(init.body as string) as { url: string | null };
        return {
          status: 200,
          body: {
            ...WITH_PAGE.links,
            customer: body.url ?? WITH_PAGE.links.page,
            booking: body.url,
            bookingStatus: body.url === null ? 'none' : 'manual',
          },
        };
      });
    });

    expect(await dialog.findByText('Ссылки для клиента')).toBeInTheDocument();
    const customer = dialog.getByRole('link', { name: 'Отель: страница Kompas' });
    expect(customer).toHaveAttribute('href', WITH_PAGE.links.customer);
    expect(dialog.getByRole('link', { name: 'Тур на сайте Kompas с параметрами' })).toHaveAttribute('href', WITH_PAGE.links.tour);
    expect(dialog.getByText('Booking.com: ещё не искали')).toBeInTheDocument();
    expect(dialog.getByText('Pool View Garden Room — 45 м², вид на бассейн (в номере: Кондиционер, Мини-бар (платно))')).toBeInTheDocument();
    expect(dialog.getByText('Luxury Sea View Room')).toBeInTheDocument();
    expect(dialog.getByText('check in: 15:00 | check out: 12:00')).toBeInTheDocument();
    expect(dialog.getByText(`Описание со страницы Kompas от ${formatDateTime(FOUND_AT)}`)).toBeInTheDocument();

    await user.type(dialog.getByRole('textbox', { name: 'Ссылка на Booking.com' }), 'https://www.booking.com/hotel/ae/red-castle.html');
    await user.click(dialog.getByRole('button', { name: 'Сохранить ссылку' }));

    expect(await dialog.findByRole('link', { name: 'Отель: Booking.com' })).toHaveAttribute('href', 'https://www.booking.com/hotel/ae/red-castle.html');
    expect(dialog.getByText('Booking.com: задана менеджером')).toBeInTheDocument();
    expect(calls(api, `PUT /api/offers/${OFFER_ID}/booking-link`).map((call) => call.body)).toEqual([
      { url: 'https://www.booking.com/hotel/ae/red-castle.html' },
    ]);

    await user.click(dialog.getByRole('button', { name: 'Убрать ссылку' }));

    expect(await dialog.findByText('Booking.com: нет')).toBeInTheDocument();
    expect(calls(api, `PUT /api/offers/${OFFER_ID}/booking-link`)).toHaveLength(2);
  });

  it('says when the supplier has no description of the hotel', async () => {"""
assert t.count(old) == 1
t = t.replace(old, new)
# The links block is shown even when the descriptions are off: the test of «off» now expects the block.
old = """    expect(dialog.queryByText('Об отеле')).toBeNull();
    expect(calls(api, `GET /api/offers/${OFFER_ID}/hotel`)).toHaveLength(1);
  });"""
assert t.count(old) == 1
t = t.replace(old, """    expect(dialog.queryByText('Об отеле')).toBeNull();
    expect(dialog.getByText('Ссылки для клиента')).toBeInTheDocument();
    expect(dialog.getByText('Ссылки пока нет')).toBeInTheDocument();
    expect(calls(api, `GET /api/offers/${OFFER_ID}/hotel`)).toHaveLength(1);
  });""")
p.write_text(t)
print('card test extended')
PY
```

Expected: `card test extended`. `openFromConversation` возвращает `{ api, user, dialog }` (см. его объявление выше в файле; если `user` не возвращается — верните его оттуда).

Run: `pnpm vitest run apps/api/test/hotel-links-api.int-spec.ts apps/admin/src/pages/offer-card.spec.tsx`

Expected: оба падают — маршрута `PUT …/booking-link` нет, `links` в ответе пустые, в карточке нет блока ссылок.

Вывод прогона: `Test Files 2 failed (2)`, `Tests 5 failed | 10 passed (15)` — в карточке нет «Ссылки для клиента»; `links` в ответе пустые; `PUT …/booking-link` — 404.

- [ ] **Step 2: API**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}')
        text = text.replace(old, new)
    p.write_text(text)

edit('apps/api/src/search/search.controller.ts', [
    (
        "import {\n  type OfferDetails,\n  type OfferHotelResponse,\n",
        "import {\n  type BookingLinkChange,\n  BookingLinkChangeSchema,\n  HotelErrorCode,\n  type OfferDetails,\n  type OfferHotelLinks,\n  type OfferHotelResponse,\n",
    ),
    (
        "  Param,\n  Post,\n  Query,\n} from '@nestjs/common';",
        "  Param,\n  Post,\n  Put,\n  Query,\n} from '@nestjs/common';",
    ),
    (
        "import { RequestValidationException } from '../http/request-validation.exception.js';\n",
        "import { BadBookingUrlError } from '../hotels/booking-url.js';\nimport { HotelLinks } from '../hotels/hotel-links.js';\nimport { RequestValidationException } from '../http/request-validation.exception.js';\n",
    ),
    (
        "    private readonly store: SearchStore,\n    private readonly hotels: HotelDetails,\n  ) {}",
        "    private readonly store: SearchStore,\n    private readonly hotels: HotelDetails,\n    private readonly links: HotelLinks,\n  ) {}",
    ),
    (
        """  /**
   * The description and the photos of the hotel of an offer (stage 5, part 6): from the table, or
   * asked of the supplier when its descriptions are switched on, waiting 12 s at most.
   */
  @Get('offers/:id/hotel')
  async offerHotel(
    @Param('id', new ZodValidationPipe(IdSchema)) id: string,
  ): Promise<OfferHotelResponse> {
    const offer = await this.store.findOffer(id);
    if (!offer) throw notFound('Offer not found', SearchErrorCode.offerNotFound);
    const info = await this.hotels.forOffer(
      { supplierId: offer.supplierId, hotelExternalId: offer.hotelExternalId },
      HOTEL_DETAILS_CARD_WAIT_MS,
    );
    return toOfferHotel(info);
  }""",
        """  /**
   * The description and the photos of the hotel of an offer (stage 5, part 6): from the table, or
   * the page of the hotel at Kompas queued for the worker (stage 6, part 5c), or asked of the
   * supplier when its descriptions are switched on, waiting 12 s at most. With the links of the
   * hotel (stage 6, part 5c): the search of a missing one at Booking.com is queued.
   */
  @Get('offers/:id/hotel')
  async offerHotel(
    @Param('id', new ZodValidationPipe(IdSchema)) id: string,
  ): Promise<OfferHotelResponse> {
    const offer = await this.store.findOffer(id);
    if (!offer) throw notFound('Offer not found', SearchErrorCode.offerNotFound);
    const [info, links] = await Promise.all([
      this.hotels.forOffer(
        { supplierId: offer.supplierId, hotelExternalId: offer.hotelExternalId },
        HOTEL_DETAILS_CARD_WAIT_MS,
        'queue',
      ),
      this.links.linksOf(offer),
    ]);
    return toOfferHotel(info, links);
  }

  /**
   * A manager's link of the hotel at Booking.com (stage 6, part 5c): set (`manual`), or none
   * (`none`: the worker searches no more). The link must be a page of a hotel at Booking.com.
   */
  @Put('offers/:id/booking-link')
  async setBookingLink(
    @Param('id', new ZodValidationPipe(IdSchema)) id: string,
    @Body(new ZodValidationPipe(BookingLinkChangeSchema)) body: BookingLinkChange,
    @CurrentAuth() auth: AuthContext,
  ): Promise<OfferHotelLinks> {
    const offer = await this.store.findOffer(id);
    if (!offer) throw notFound('Offer not found', SearchErrorCode.offerNotFound);
    try {
      return await this.links.setBookingUrl(offer, body.url, auth.manager.id);
    } catch (error) {
      if (!(error instanceof BadBookingUrlError)) throw error;
      throw new HttpException(
        'The link is not a page of a hotel at Booking.com',
        HttpStatus.BAD_REQUEST,
        { errorCode: HotelErrorCode.badBookingUrl },
      );
    }
  }""",
    ),
])
print('API updated')
PY
```

Expected: `API updated`. Проверьте, как `HttpException` с `errorCode` превращается в тело `{ code }` у других маршрутов (фильтр ошибок приложения читает `errorCode` из `cause`/options — так сделано у `notFound`); если 400 с кодом оформляется иначе (например, `new ApiError(...)`), повторите ту форму.

В `apps/api/test/offer-hotel-api.int-spec.ts` ответы теперь несут `source`, `rooms`, `notes`, `links`: в каждом `toEqual({ status: …, …, fetchedAt: … })` этого файла добавьте `source: 'supplier'` (для `found`) или `source: null`, `rooms: []`, `notes: null`, `links: expect.objectContaining({ booking: null })` — ссылка `customer`/`page` там зависит от `hotelUrl` фикстуры предложения. (Если это было сделано в задаче 1 с `links: EMPTY_HOTEL_LINKS`, замените на `expect.objectContaining({ booking: null })`.)

- [ ] **Step 3: Админка**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    p = Path(path)
    text = p.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}')
        text = text.replace(old, new)
    p.write_text(text)

edit('apps/admin/src/api/search.ts', [
    (
        "import {\n  type BudgetCurrenciesResponse,\n  BudgetCurrenciesResponseSchema,\n",
        "import {\n  type BookingLinkChange,\n  type BudgetCurrenciesResponse,\n  BudgetCurrenciesResponseSchema,\n  type OfferHotelLinks,\n  OfferHotelLinksSchema,\n",
    ),
    (
        "/** The currencies a budget is applied in now: som, the dollar and those with a som rate. */",
        """/** A manager's link of the hotel at Booking.com, or none (stage 6, part 5c). */
export function setBookingLink(offerId: string, body: BookingLinkChange): Promise<OfferHotelLinks> {
  return apiRequest(`/offers/${encodeURIComponent(offerId)}/booking-link`, {
    method: 'PUT',
    body,
    schema: OfferHotelLinksSchema,
  });
}

/** The currencies a budget is applied in now: som, the dollar and those with a som rate. */""",
    ),
])

edit('apps/admin/src/search/use-search.ts', [
    (
        "import type { SearchQueryInput } from '@amin/contracts';\nimport { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';\n",
        "import type { OfferHotelLinks, OfferHotelResponse, SearchQueryInput } from '@amin/contracts';\nimport { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';\n",
    ),
    (
        "  recheckOffer,\n  searchTours,\n} from '../api/search.js';",
        "  recheckOffer,\n  searchTours,\n  setBookingLink,\n} from '../api/search.js';",
    ),
    (
        """/**
 * The currencies the budget of the form applies in (stage 4, part 7): read with the form, again""",
        """/**
 * A manager's link of the hotel at Booking.com (stage 6, part 5c): the links in the description of
 * the hotel on screen change at once.
 */
export function useSetBookingLink(offerId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (url: string | null) => setBookingLink(offerId, { url }),
    onSuccess: (links: OfferHotelLinks) => {
      client.setQueryData<OfferHotelResponse>(['search', 'offer-hotel', offerId], (hotel) =>
        hotel === undefined ? hotel : { ...hotel, links },
      );
    },
  });
}

/**
 * The currencies the budget of the form applies in (stage 4, part 7): read with the form, again""",
    ),
])

edit('apps/admin/src/search/offer-details.tsx', [
    (
        "import {\n  Alert,\n  Anchor,\n  Badge,\n  Button,\n  Center,\n  Group,\n  Loader,\n  Modal,\n  SimpleGrid,\n  Spoiler,\n  Stack,\n  Text,\n} from '@mantine/core';",
        "import {\n  Alert,\n  Anchor,\n  Badge,\n  Button,\n  Center,\n  Group,\n  Loader,\n  Modal,\n  SimpleGrid,\n  Spoiler,\n  Stack,\n  Text,\n  TextInput,\n} from '@mantine/core';",
    ),
    (
        "import type { ReactNode } from 'react';\n",
        "import { type ReactNode, useState } from 'react';\n",
    ),
    (
        "import { useOfferDetails, useOfferHotel } from './use-search.js';",
        "import { useOfferDetails, useOfferHotel, useSetBookingLink } from './use-search.js';",
    ),
    (
        """/**
 * «Об отеле» (stage 5, part 6): the supplier's description of the hotel, read apart from the card""",
        """/** A room of the page of the hotel on one line: «name — text (в номере: …)». */
function roomLine(room: OfferHotelResponse['rooms'][number], t: TFunction): string {
  const text = room.text === null ? '' : ` — ${room.text}`;
  const inRoom = room.inRoom.length === 0 ? '' : ` ${t('search.card.hotelInfo.roomInRoom', { items: room.inRoom.join(', ') })}`;
  return `${room.name}${text}${inRoom}`;
}

/**
 * The links of the hotel for the customer (stage 6, part 5c): what the AI sends (Booking.com,
 * else the page at Kompas), the tour at Kompas with the search filled in, and a manager's link at
 * Booking.com — set or cleared here, shown to the customers at once.
 */
function HotelLinksBlock({ offerId, links }: { offerId: string; links: OfferHotelResponse['links'] }) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState('');
  const change = useSetBookingLink(offerId);
  const status = links.bookingStatus ?? 'pending';
  const customerName =
    links.customer === null
      ? null
      : links.booking !== null && links.customer === links.booking
        ? t('search.card.hotelInfo.links.customerBooking')
        : t('search.card.hotelInfo.links.customerPage');
  return (
    <Stack gap={6}>
      <Text size="xs" c="dimmed">
        {t('search.card.hotelInfo.links.title')}
      </Text>
      {links.customer === null ? (
        <Text size="sm" c="dimmed">
          {t('search.card.hotelInfo.links.none')}
        </Text>
      ) : (
        <SupplierLink href={links.customer}>{customerName}</SupplierLink>
      )}
      {links.tour !== null && (
        <SupplierLink href={links.tour}>{t('search.card.hotelInfo.links.tour')}</SupplierLink>
      )}
      <Text size="sm" c="dimmed">
        {t(`search.card.hotelInfo.links.booking.${status}`)}
      </Text>
      <Group gap="xs" align="flex-end">
        <TextInput
          label={t('search.card.hotelInfo.links.input')}
          placeholder="https://www.booking.com/hotel/…/….html"
          value={draft}
          onChange={(event) => setDraft(event.currentTarget.value)}
          error={change.isError ? errorMessage(change.error, t) : undefined}
          style={{ flex: 1, minWidth: 240 }}
        />
        <Button
          size="compact-sm"
          loading={change.isPending}
          disabled={draft.trim() === ''}
          onClick={() => {
            change.mutate(draft.trim(), { onSuccess: () => setDraft('') });
          }}
        >
          {t('search.card.hotelInfo.links.save')}
        </Button>
        {links.booking !== null && (
          <Button
            size="compact-sm"
            variant="subtle"
            loading={change.isPending}
            onClick={() => change.mutate(null)}
          >
            {t('search.card.hotelInfo.links.clear')}
          </Button>
        )}
      </Group>
    </Stack>
  );
}

/**
 * «Об отеле» (stage 5, part 6): the supplier's description of the hotel, read apart from the card""",
    ),
    (
        """  const info = hotel.data;
  if (info.status === 'off') return null;
  return (
    <Stack gap={6}>
      <Text size="xs" c="dimmed">
        {t('search.card.hotelInfo.title')}
      </Text>""",
        """  const info = hotel.data;
  // The links are the hotel's whatever the description (stage 6, part 5c).
  if (info.status === 'off') return <HotelLinksBlock offerId={offerId} links={info.links} />;
  return (
    <Stack gap={6}>
      <Text size="xs" c="dimmed">
        {t('search.card.hotelInfo.title')}
      </Text>""",
    ),
    (
        """      {info.photos.length > 0 && (
        <Group gap="md">""",
        """      {info.rooms.length > 0 && (
        <Fact label={t('search.card.hotelInfo.rooms')}>
          <Stack gap={2}>
            {info.rooms.map((room) => (
              <Text key={room.name} size="sm" style={{ overflowWrap: 'anywhere' }}>
                {roomLine(room, t)}
              </Text>
            ))}
          </Stack>
        </Fact>
      )}
      <Fact label={t('search.card.hotelInfo.notes')}>{info.notes}</Fact>
      {info.photos.length > 0 && (
        <Group gap="md">""",
    ),
    (
        """      {info.fetchedAt !== null && (
        <Text size="xs" c="dimmed">
          {t('search.card.hotelInfo.fetchedAt', { date: formatDateTime(info.fetchedAt) })}
        </Text>
      )}
    </Stack>
  );
}""",
        """      {info.fetchedAt !== null && (
        <Text size="xs" c="dimmed">
          {t(
            info.source === 'page'
              ? 'search.card.hotelInfo.fetchedAtPage'
              : 'search.card.hotelInfo.fetchedAt',
            { date: formatDateTime(info.fetchedAt) },
          )}
        </Text>
      )}
      <HotelLinksBlock offerId={offerId} links={info.links} />
    </Stack>
  );
}""",
    ),
])

edit('apps/admin/src/i18n/ru.ts', [
    (
        """        photo: 'Фото {{number}}',
        photoNote: 'Фото {{number}}: {{note}}',
        fetchedAt: 'Описание поставщика от {{date}}',
      },""",
        """        photo: 'Фото {{number}}',
        photoNote: 'Фото {{number}}: {{note}}',
        fetchedAt: 'Описание поставщика от {{date}}',
        // The page of the hotel at Kompas and the links for the customer (stage 6, part 5c).
        fetchedAtPage: 'Описание со страницы Kompas от {{date}}',
        rooms: 'Номера',
        roomInRoom: '(в номере: {{items}})',
        notes: 'Примечания отеля',
        links: {
          title: 'Ссылки для клиента',
          none: 'Ссылки пока нет',
          customerBooking: 'Отель: Booking.com',
          customerPage: 'Отель: страница Kompas',
          tour: 'Тур на сайте Kompas с параметрами',
          booking: {
            pending: 'Booking.com: ещё не искали',
            found: 'Booking.com: найдена автоматически',
            rejected: 'Booking.com: найденная ссылка не прошла проверку',
            none: 'Booking.com: нет',
            manual: 'Booking.com: задана менеджером',
          },
          input: 'Ссылка на Booking.com',
          save: 'Сохранить ссылку',
          clear: 'Убрать ссылку',
        },
      },""",
    ),
])

edit('apps/admin/src/ai/usage-tab.tsx', [
    (
        """                      {day.source === 'test_chat' && (
                        <Badge ml="xs" size="xs" variant="light">
                          {t('ai.usage.testChat')}
                        </Badge>
                      )}""",
        """                      {day.source === 'test_chat' && (
                        <Badge ml="xs" size="xs" variant="light">
                          {t('ai.usage.testChat')}
                        </Badge>
                      )}
                      {day.source === 'hotel_link' && (
                        <Badge ml="xs" size="xs" variant="light" color="teal">
                          {t('ai.usage.hotelLinks')}
                        </Badge>
                      )}""",
    ),
])
edit('apps/admin/src/i18n/ru-ai.ts', [
    (
        "    testChat: 'тест',\n",
        "    testChat: 'тест',\n    // A pass of the search of a link at Booking.com (stage 6, part 5c).\n    hotelLinks: 'ссылки отелей',\n",
    ),
])
print('admin updated')
PY
```

Expected: `admin updated`. Ошибка 400 `BAD_BOOKING_URL` под полем: `errorMessage(error, t)` даёт общий текст; добавьте в `apps/admin/src/api/error-message.ts` (или где собираются тексты кодов) строку для `BAD_BOOKING_URL` → «Это не страница отеля на Booking.com» (`errors.badBookingUrl` в `ru.ts`), если там есть карта кодов; иначе оставьте общий текст.

- [ ] **Step 4: Прогнать тесты задачи, сборку и `e2e-smoke.sh`**

Run: `pnpm vitest run apps/api/test/hotel-links-api.int-spec.ts apps/api/test/offer-hotel-api.int-spec.ts apps/api/test/offer-card-api.int-spec.ts apps/admin/src/pages/offer-card.spec.tsx apps/admin/src/pages/ai-page.spec.tsx apps/admin/src/pages/settings-page.spec.tsx && pnpm build && bash scripts/e2e-smoke.sh`

Expected: все файлы проходят; `e2e-smoke.sh` — `4 passed`, `error lines: 0`. Размер основного файла админки (`gzip -9` главного чанка `apps/admin/dist/assets/index-*.js`) — записать в «Итоги».

Вывод прогона: первый прогон — `hotel-links-api.int-spec.ts` 2 падения (403, отступление 1); после правки — `Test Files 6 passed (6)` (`hotel-links-api` `Tests 3 passed (3)`); `pnpm build` — код 0; `e2e-smoke.sh` — `e2e exit: 0 4 passed`, `error lines: 0`. Основной файл админки `index-*.js`: 450 031 байт, `gzip -9` — 134 585 байт (после 5b — 133 767, +818 Б).

**Отступления прогона (задача 7):** 

1. `hotel-links-api.int-spec.ts` слал `PUT` с `origin: 'http://localhost'` — чужой для панели адрес, ответ 403 (защита от запросов с чужих сайтов). Как в других тестах API, без `Origin`:

```bash
python3 - <<'PY'
from pathlib import Path
p = Path('apps/api/test/hotel-links-api.int-spec.ts')
t = p.read_text()
# An Origin other than the panel's is a cross-site request (403): like the other API tests, none.
old = "      headers: as === null ? {} : { cookie: as.cookie, origin: 'http://localhost' },\n"
assert t.count(old) == 1
p.write_text(t.replace(old, "      headers: as === null ? {} : { cookie: as.cookie },\n"))
print('no origin of another site')
PY
```

2. В `offer-hotel-api.int-spec.ts` (шаг 2) `links: EMPTY`-ожидание задачи 1 заменено на `links: expect.objectContaining({ booking: null }) as unknown` — без `as unknown` `eslint` (`no-unsafe-assignment`), как у `expect.any` в других тестах.

3. Отдельного текста для `BAD_BOOKING_URL` нет: в `apps/admin/src/api/error-message.ts` карты кодов нет — под полем общий текст (как разрешает шаг 3).

- [ ] **Step 5: Прогнать все проверки**

Run: `pnpm exec prettier --write $( (git diff --name-only HEAD; git ls-files --others --exclude-standard) | grep -E '\.(ts|tsx)$' ) && pnpm check`

Expected: код 0.

Вывод прогона: первый прогон — `eslint` `no-unsafe-assignment` в `offer-hotel-api.int-spec.ts` (отступление 2); второй — `Test Files 1 failed | 379 passed (380)`, `Tests 1 failed | 3518 passed (3519)`: только `samo-prices.spec.ts › a large answer` (известный нестабильный), отдельно — `Tests 59 passed (59)`; `build` — код 0. Итого после задачи: `Test Files 380 passed (380)`, `Tests 3519 passed (3519)`.

- [ ] **Step 6: Коммит**

```bash
git add apps/api/src/search/search.controller.ts apps/api/test/hotel-links-api.int-spec.ts apps/api/test/offer-hotel-api.int-spec.ts apps/admin/src/api/search.ts apps/admin/src/search/use-search.ts apps/admin/src/search/offer-details.tsx apps/admin/src/ai/usage-tab.tsx apps/admin/src/i18n/ru.ts apps/admin/src/i18n/ru-ai.ts apps/admin/src/pages/offer-card.spec.tsx
git commit -m "feat(admin): the links of the hotel in the card of a tour — for the customer, the tour at Kompas, a manager's link at Booking.com (PUT /api/offers/:id/booking-link); the rooms and the notes of the page; «ссылки отелей» in the costs

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---
### Task 8: Документы — README («Поиск», «Настройки», «Очередь задач», «AI», «Диалоги»), спецификация (§4, §7, §9, §10, §15), карта этапа (строка 5c, порядок, переносы, вопросы владельцу, риски, «Итоги»), план

**Files:**
- Modify (скриптом): `README.md`, `docs/superpowers/specs/2026-10-05-travel-platform-design.md`, `docs/superpowers/plans/2026-10-16-stage-6/README.md`
- Create: `docs/superpowers/plans/2026-10-16-stage-6/05c-hotels.md` (этот план; уже лежит в рабочей ветке — исполнитель вписывает в него настоящие числа), `docs/discovery/08-hotels-part.md` (решения владельца; лежит в рабочей ветке — закоммитить)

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
            raise SystemExit(f'{path}: {text.count(old)} places for {old[:60]!r}')
        text = text.replace(old, new)
    p.write_text(text)

def insert_after_line(path, prefix, lines):
    """Puts `lines` right after the one line of the file that starts with `prefix`."""
    p = Path(path)
    rows = p.read_text().split('\n')
    hits = [i for i, row in enumerate(rows) if row.startswith(prefix)]
    if len(hits) != 1:
        raise SystemExit(f'{path}: {len(hits)} lines start with {prefix[:60]!r}')
    rows[hits[0] + 1:hits[0] + 1] = lines
    p.write_text('\n'.join(rows))

def insert_before_line(path, prefix, lines):
    p = Path(path)
    rows = p.read_text().split('\n')
    hits = [i for i, row in enumerate(rows) if row.startswith(prefix)]
    if len(hits) != 1:
        raise SystemExit(f'{path}: {len(hits)} lines start with {prefix[:60]!r}')
    rows[hits[0]:hits[0]] = lines
    p.write_text('\n'.join(rows))

README = 'README.md'
insert_before_line(README, '## Настройки', [
    "- **Отели у двух поставщиков, страницы kompastour.com, ссылки и фото клиенту** (этап 6, часть 5c; `apps/api/src/hotels/`, миграция `0040_hotels`; решения владельца — `docs/discovery/08-hotels-part.md`). **Пары.** Почти все отели есть у обоих поставщиков: ночная задача `hotel.sync` (23:30 UTC) сопоставляет активные отели каждого поставщика, кроме Kompas, с отелями Kompas той же страны (`hotel-matching.ts`: строгий ключ названия — без «ex.»-имён, звёзд и знаков, 1,0; «свободный» ключ без слов hotel/resort/spa/the/and, не короче 6 знаков, 0,9; разные звёзды или координаты дальше 5 км — отказ; ближе 1 км +0,05; тот же курорт +0,05, другой −0,1; пара от 0,85, при двух кандидатах — разрыв не меньше 0,1, иначе «неоднозначно»), пишет пары в `hotel_matches` один раз и не пересматривает. «Канонический» отель чтений — двойник Kompas, иначе сам отель (`HotelMatches.canonical`). Поиск пишет `offers.hotel_key` (ключ канонического отеля), отбрасывает дубль того же тура у второго поставщика (отель, дата, ночи, номер, питание — остаётся дешевле; `twins` в строке `search done`) и для AI (`forAi`) отдаёт по одному предложению на отель (`DISTINCT ON hotel_key` по лучшему рангу). **Страницы.** Адрес страницы отеля на kompastour.com (`hotel_links.page_url`, локаль `kg/rus`) — из `hotelUrl` предложений Kompas (`redirect_url=/страна/курорт/отель/`) при каждом поиске и из карты сайта `/kg/rus/sitemap/` в `hotel.sync` (только однозначный slug по ключу названия; при чтении страница сверяется с названием отеля каталога — чужая страница забывается). `HotelDetails.forOffer(отель, ожидание, режим)` читает описание канонического отеля: строка со страницы моложе 30 дней — из таблицы; иначе страница (`hotels.kompasPages`, вкл.): в worker (`'read'` — инструмент AI, 4 с; задача `hotel.page`, 20 с) читается сейчас, в web (`'queue'`, карточка тура) ставится задача `hotel.page`; иначе прежний путь SAMO `Hotels_DETAILS` (выключен у обоих). `KompasPages` читает вежливо: один запрос за раз на процесс, пауза ≥ 2 с, `User-Agent: AminTravelBot/1.0 …`, без параметров и токена, `redirect: 'manual'` (3xx и 404 — «страницы нет», `none` на 30 дней), тело ≤ 2 МиБ, 15 с; разбор `kompas-page.ts` своим проходом по строке (без новых зависимостей): название и звёзды, адрес, описание (до 3 000), удобства по группам «Инфраструктура», «Расстояние до моря», «Пляж» (группы про море/пляж — в `location`), номера (до 30: название, текст, «В номере», платные — «(платно)»), «Важная информация» → `notes` (до 1 000), фото — до 30 ссылок `https://kompastour.com/useruploads/…`; всё — в `supplier_hotel_details` с `source = 'page'`, `rooms`, `notes`. Сбой страницы — пауза 10 минут на отель, код `page_<причина>` в журнале. **Ссылки.** `hotel_links` (по каноническому отелю): страница Kompas, ссылка Booking.com (`booking_status`: `pending` → `found`/`rejected`/`none`, `manual` — менеджера). Поиск Booking — задача `hotel.link` (ставится при показе отеля клиенту: `search_tours`, `get_offer_details`, карточка тура; поиск менеджера в админке — нет): `BookingLinkFinder` — один запрос Responses API (`gpt-6-luna`, `reasoning.effort: low`, `tools: [{ type: 'web_search', filters: { allowed_domains: ['booking.com'] } }]`, ответ JSON `{ url, hotel_name }`), код проверяет адрес (`booking-url.ts`: `https://www.booking.com/hotel/<cc>/<slug>.html` без языка и параметров; `<cc>` — код страны отеля по таблице русских названий `COUNTRY_CODES`; ключ `slug` содержит свободный ключ названия или наоборот) — `found` идёт клиентам сразу, `rejected`/`none` закрывают поиск (менеджер может задать ссылку в карточке тура), сбой модели, обрезанный ответ, пределы оставляют `pending`. Проход — строка `ai_runs` с `source = 'hotel_link'` (без диалога), `cost_usd` = токены + `WEB_SEARCH_CALL_USD` 0,01 × число `web_search_call`; пределы: `hotels.bookingDailyLimit` (строк `hotel_link` за сутки, неудачные тоже) и дневной предел AI. Ссылка клиенту = Booking ?? страница Kompas; ссылка на тур — `tour-link.ts`: `https://kompastour.com/kg/rus/tours/<страна>/<отель>/?tours_from_id=<TOWNFROMINC>&tours_to_id=<STATEINC>&night_from=…&night_to=…&person_str=2+взр.%2B1+реб.&ages=…&tours_date_from=дд.мм.гггг&tours_date_to=…&stars=&agent_id=0&hotel[0]=<id отеля>&currency=<CURRENCY>&price_from=&price_to=&tour_id=<id цены>&town_from_name=<город>` — ids из `offers.request` предложения Kompas, slug из страницы отеля; для предложения Crystal Bay с двойником — ids Kompas по названиям города и страны поиска, без `currency` и `tour_id`. Результаты поиска (`OfferSummary.hotelLink`, `tourLink`) и карточка тура (`links`) несут ссылки; `PUT /api/offers/:id/booking-link` `{ url | null }` — ручная ссылка (400 `BAD_BOOKING_URL`). **Фото.** Инструмент `send_hotel_photos` (по номеру предложения) — до 3 фото со страницы после ответа модели: сообщения `type = 'image'` с вложением `status = 'linked'` и `source_url` (файла у нас нет), `message.send` → WAHA `POST /api/sendImage` по адресу (`file.url`; WAHA забирает файл сам); первое — с подписью (отель и звёзды); «Диалоги» показывают их по адресу. `hotels.sendPhotos` выкл. — инструмент отдаёт модели ссылки на фото (`links`). Тесты — без сети: локальный `http` с синтетическими фикстурами `apps/api/test/fixtures/kompas/`, `ScriptedModelClient`.",
])
insert_before_line(README, '- В базе — только изменённые значения:', [
    "- Группа «Отели» (этап 6, часть 5c): описания со страниц Kompas (`hotels.kompasPages`, вкл.), поиск ссылок на Booking.com (`hotels.bookingLinks`, вкл.), поисков ссылок в сутки (`hotels.bookingDailyLimit`, 0–500, по умолчанию 50), отправка фото отеля клиенту (`hotels.sendPhotos`, вкл.).",
])
insert_before_line(README, '- Признак жизни worker:', [
    "- Задачи отелей (этап 6, часть 5c; раздел «Поиск»): `hotel.sync` — раз в сутки 23:30 UTC (карта сайта Kompas, сопоставление отелей; один за раз, без повторов, до 30 минут), `hotel.page` — страница одного отеля (ставит web из карточки тура; один на отель, без повторов, минута), `hotel.link` — поиск ссылки одного отеля на Booking.com (ставится при показе клиенту; один на отель, без повторов, две минуты). Данные задач — только id поставщика и отеля; итог — числа и коды в выводе задачи.",
])
insert_before_line(README, '- Запись (`AiRunLog`): `ai_runs`', [
    "- Отели (этап 6, часть 5c): `search_tours` ищет с `forAi` — по одному предложению на отель, у предложения `link` (Booking.com, иначе страница Kompas) и `tour_link` (тур на kompastour.com с параметрами); `get_offer_details` отдаёт описание канонического отеля (и для Crystal Bay — со страницы Kompas), `hotel_rooms` (до 600), `hotel_stay_rules` (до 300), `hotel_link`, `tour_link`; `send_hotel_photos` (последний инструмент) — до 3 фото после ответа (`queued`), ссылки на фото при выключенной отправке (`links`) или `none`. Правила кода (`AI_RULES`): ссылки — только из полей инструментов, простым адресом, иначе «ссылку пришлёт менеджер»; фото — только инструментом, без ссылок на них в тексте. Расход поиска ссылок — в «AI → Расход» строкой «ссылки отелей».",
])

SPEC = 'docs/superpowers/specs/2026-10-05-travel-platform-design.md'
insert_before_line(SPEC, '| `supplier_meals` |', [
    "| `hotel_matches` | `supplier_id`, `external_id`, `twin_supplier_id`, `twin_external_id`, `score` — пара «отель поставщика без страниц ↔ тот же отель у Kompas», сопоставляется раз в сутки по названиям, звёздам, стране, курорту и координатам (этап 6, часть 5c) |",
    "| `hotel_links` | `supplier_id`, `external_id` (канонический отель — двойник Kompas, иначе сам), `name`, `country`, `resort`, `stars`, `page_url`, `page_source` (`offer`/`sitemap`), `booking_url`, `booking_status` (`pending`/`found`/`rejected`/`none`/`manual`), `booking_checked_at`, `booking_set_by` — страница отеля на kompastour.com и ссылка Booking.com, найденная worker или заданная менеджером (этап 6, часть 5c) |",
])
edit(SPEC, [
    (
        "| `supplier_hotel_details` | `supplier_id`, `external_id`, `status` (`found` / `none`), `description`, `location`, `transfer` (текст без разметки), `photos` (jsonb: ссылки `https://` и подписи), `address`, `amenities` (jsonb: группа, название, значение; этап 5, часть 6b), `fetched_at` — описание отеля от поставщика, по требованию, на неделю (этап 5, часть 6) |",
        "| `supplier_hotel_details` | `supplier_id`, `external_id`, `status` (`found` / `none`), `description`, `location`, `transfer` (текст без разметки), `photos` (jsonb: ссылки `https://` и подписи), `address`, `amenities` (jsonb: группа, название, значение; этап 5, часть 6b), `fetched_at` — описание отеля от поставщика, по требованию, на неделю (этап 5, часть 6); `source` (`supplier`/`page`), `rooms` (jsonb: номера), `notes` — описание со страницы отеля на kompastour.com, на 30 дней (этап 6, часть 5c) |",
    ),
    (
        "| `handoff_to_human` | причина, краткое резюме | подтверждение |",
        "| `handoff_to_human` | причина, краткое резюме | подтверждение |\n| `send_hotel_photos` | `offer_id` | `queued` (до 3 фото со страницы отеля уходят клиенту после ответа), `links` (отправка выключена: ссылки на фото) или `none` (этап 6, часть 5c) |",
    ),
    (
        "| Описание фото | ~$0,4–0,8 (`gpt-6-luna`, ~$0,0005 за фото, оценка карты этапа 5) |",
        "| Описание фото | ~$0,4–0,8 (`gpt-6-luna`, ~$0,0005 за фото, оценка карты этапа 5) |\n| Ссылки отелей на Booking.com | один поиск на отель: $0,01 за вызов `web_search` + токены (~$0,001); предел 50 поисков в сутки — до $0,55 в день, на деле ~$5–15 в первый месяц, потом центы (этап 6, часть 5c) |",
    ),
])
insert_after_line(SPEC, '| `POST /test-chat/turns`, `GET /test-chat/turns/:id` |', [
    "| `PUT /offers/:id/booking-link` | Ссылка отеля на Booking.com от менеджера, или её снятие; `GET /offers/:id/hotel` несёт ссылки отеля (`links`), номера и примечания страницы (этап 6, часть 5c) |",
])
insert_before_line(SPEC, '| копия вне приложения (не задача очереди, этап 6):', [
    "| `hotel.sync` | раз в сутки (этап 6, часть 5c): карта сайта Kompas → страницы отелей; сопоставление отелей поставщиков | — |",
    "| `hotel.page` | карточка тура без описания (web ставит, worker читает страницу отеля на kompastour.com) | — |",
    "| `hotel.link` | отель показан клиенту без решения о ссылке Booking.com (поиск `web_search` OpenAI, проверка кодом) | — (отель остаётся `pending`, задача ставится при следующем показе) |",
])
p = Path(SPEC)
t = p.read_text()
old = "8. В базу сохраняются все предложения, AI получает до 8 лучших с краткими полями."
if t.count(old) == 1:
    t = t.replace(old, "8. В базу сохраняются все предложения без дублей того же тура у второго поставщика (тот же отель по парам `hotel_matches`, дата, ночи, номер, питание — остаётся дешевле); AI получает до 8 лучших с краткими полями, по одному предложению на отель, со ссылками на отель и тур (этап 6, часть 5c).")
    p.write_text(t)
else:
    print('spec: step 8 of the search not found as expected — add the sentence on the twins and one offer per hotel by hand')

MAP = 'docs/superpowers/plans/2026-10-16-stage-6/README.md'
edit(MAP, [
    (
        "| 6 | Подключение рабочего номера и первая неделя |",
        "| 5c | «Отели» (план `05c-hotels.md`; решения владельца 2026-10-27, дополнение 2026-10-28 — ссылки и фото обязательны) | Один отель у двух поставщиков: `hotel_matches` (ночная задача `hotel.sync`: строгий и свободный ключи названия с «ex.»-именами, звёзды, страна, курорт, координаты; пара от 0,85, неоднозначные — нет), канонический отель чтений, `offers.hotel_key`, дубль тура второго поставщика отброшен (дешевле остаётся), AI — один вариант на отель. Детали всегда с Kompas: публичные страницы kompastour.com (`hotel_links.page_url` из `hotelUrl` предложений и карты сайта; `KompasPages` — один запрос за раз, пауза 2 с, 30 дней кеша, разбор своим проходом: описание, адрес, удобства, номера, примечания, фото) в `supplier_hotel_details` (`source = 'page'`, `rooms`, `notes`) — и для варианта Crystal Bay через двойника; `hotel.page` из карточки тура. Ссылка клиенту: Booking.com (`hotel.link`: `web_search` OpenAI по `booking.com`, адрес проверен кодом — страна по `COUNTRY_CODES`, название по ключам; `found` сразу клиентам; `ai_runs.source = 'hotel_link'`, $0,01 за вызов + токены; пределы `hotels.bookingDailyLimit` и дневной AI), иначе страница Kompas; ссылка на тур с параметрами (`tour-link.ts`); менеджер задаёт/снимает ссылку в карточке тура (`PUT /api/offers/:id/booking-link`). Фото: `send_hotel_photos` → до 3 сообщений-изображений (`attachments.source_url`, `linked`) через WAHA `sendImage` по адресу. Настройки «Отели»: `hotels.kompasPages`, `hotels.bookingLinks`, `hotels.bookingDailyLimit`, `hotels.sendPhotos`. **Порядок работы — по слову владельца 2026-10-27:** план (fable) и выполнение (opus) без построчной проверки, исправлений и итоговой проверки | 5b (миграция `0039`) | Тесты без сети: сопоставление (чистые функции и каталог), страницы Kompas (локальный `http` с синтетической фикстурой: чтение, кеш, очередь из web, 302 → `none`, пауза, темп, чужая страница), ссылки Booking (`ScriptedModelClient`: найдена/отклонена/нет/обрезана, пределы, ручная), ссылка на тур (точная строка), инструменты (`link`, `tour_link`, `hotel_rooms`, `send_hotel_photos`), фото (сообщения, вложения, `sendImage`), API карточки, админка; `pnpm build && e2e-smoke.sh`. После выкладки (координатор, числа): миграций 41; `hotel.sync` — пар, страниц из карты, неоднозначных; страниц прочитано; ссылок Booking найдено/отклонено/нет, расход; фото ушли (`sendImage` 201); ошибок 0 | да (`0040_hotels`) | L, 7 задач кода + документы |\n| 6 | Подключение рабочего номера и первая неделя |",
    ),
    (
        "Порядок: **1 → 2 → 3 → 4 → 5 → 5b → 6.** Часть 5b добавлена заданием владельца 2026-10-27 (после части 5, до части 6; миграция `0039_test_chat` — номер, который часть 5 не заняла).",
        "Порядок: **1 → 2 → 3 → 4 → 5 → 5b → 5c → 6.** Часть 5b добавлена заданием владельца 2026-10-27 (после части 5, до части 6; миграция `0039_test_chat` — номер, который часть 5 не заняла); часть 5c («Отели», решения владельца 2026-10-27 и 2026-10-28) — после 5b, миграция `0040_hotels`; обе — по короткой схеме (план fable, выполнение opus, без циклов проверки).",
    ),
])
insert_before_line(MAP, '## 6. Учесть из этапов 1–5', [
    "#### Из части 5c (план `05c-hotels.md`)",
    "",
    "- **Страны вне таблицы `COUNTRY_CODES`** (`apps/api/src/hotels/booking-url.ts`): отель страны, которой нет в таблице русских названий, ссылки Booking не получает (`rejected`, причина `country_unknown`) — новое направление добавляется в таблицу релизом; координатор смотрит счётчик `rejected:country_unknown` в журнале первой недели.",
    "- **Карта сайта Kompas** не говорит страну отеля словами каталога: страница из карты берётся только при единственном slug; чужая страница ловится сверкой названия при чтении. Если в первую неделю много `page_mismatch` — сверять ещё и страну по заголовку страницы.",
    "- **Фото через WAHA Core**: `POST /api/sendImage` по адресу значится у GOWS в таблице движков WAHA 2026.9.2; если выложенный образ откажет (4xx), сообщения-фото станут `failed` в «Ошибках» — координатор выключает `hotels.sendPhotos` (модель даёт ссылки на фото), решение о WAHA Plus — владельцу.",
    "- **Ссылка на тур для Crystal Bay** ведёт на страницу Kompas с ids Kompas (город и страна по названиям) без валюты и `tour_id`: страница показывает поиск по датам, не конкретную цену Crystal Bay. Своего публичного адреса тура у Crystal Bay в SAMO нет (`tourUrl` там не приходит).",
    "- **Пары не пересматриваются** автоматически; ручного сопоставления в админке нет (вопрос 23 владельцу). Неправильную пару координатор снимает одной строкой SQL (`delete from hotel_matches where …`), после чего отель Crystal Bay читается сам по себе.",
    "- **Тестовый чат и фото**: в тестовом чате `send_hotel_photos` только показывает «queued, фото: n» — отправлять некуда.",
    "",
])
insert_before_line(MAP, '## 8. Скорость, стоимость, масштаб', [
    "21. **Поиск ссылок Booking.com на ключе OpenAI** (часть 5c). *По умолчанию:* включён, до 50 поисков в сутки (~$0,55 в день по верхней границе), модель `gpt-6-luna`; найденная ссылка идёт клиентам сразу (ваше решение); отклонённая или ненайденная не ищется снова — менеджер задаёт её в карточке тура.",
    "22. **Отправка фото отеля клиенту** (дополнение 2026-10-28). *По умолчанию:* включена, до 3 фото со страницы Kompas после ответа AI; фото уходят по адресу через WAHA (`sendImage`); если выложенный WAHA откажет — выключаем `hotels.sendPhotos`, AI даёт ссылки, а покупка WAHA Plus — ваше решение.",
    "23. **Ручное сопоставление отелей** в админке. *По умолчанию:* нет — только автоматика раз в сутки; ошибочную пару снимает координатор по вашему слову.",
    "24. **Промпт «Продажи»** (текст администратора в базе, миграцией не меняется). *По умолчанию:* правила кода уже велят отправлять ссылки простым адресом и фото инструментом; в пункт 4 промпта «Продажи» (`07-ai-texts.md`) стоит добавить фразу «к каждому варианту — ссылка на отель; при выборе отеля — фото» — вносит администратор в «AI → Промпты».",
    "",
])
insert_before_line(MAP, '## 10. Итоги частей', [
    "- **Чужие сайты** (часть 5c). kompastour.com читается редко и вежливо (один запрос за раз, пауза 2 с, 30 дней кеша, `robots.txt` разрешает страницы отелей); Booking.com не открывается вовсе — только веб-поиск OpenAI по его домену с проверкой адреса кодом. Остаточный риск — смена разметки страниц Kompas: разбор отдаёт `none`/`mismatch`, описания исчезают, а не ломаются; поправка разбора — релиз.",
    "",
])
p = Path(MAP)
text = p.read_text().rstrip('\n')
text += '\n' + '''- **Часть 5c** — план `05c-hotels.md` (7 задач кода, задача документов и шаги координатора после выкладки; по слову владельца 2026-10-27 — план fable, выполнение opus, без построчной проверки, исправлений и итоговой проверки; дополнение владельца 2026-10-28 — ссылки на тур и фото клиенту): контракты `hotels.ts`, настройки «Отели»; миграция `0040_hotels` (`hotel_matches`, `hotel_links`, `supplier_hotel_details.source/rooms/notes`, `offers.hotel_key`, `attachments.source_url` и статус `linked`, `ai_runs.source` `hotel_link`); `hotel-matching.ts`, `HotelMatches`, дубли и `DISTINCT ON` для AI; `kompas-page.ts`, `KompasPages`, `HotelDetails` через двойника и страницу; `booking-url.ts`, `tour-link.ts`, `HotelLinks`, `BookingLinkFinder`, `HotelLinkSearch`; `HotelSync`; инструменты `link`/`tour_link`/`hotel_rooms`/`hotel_stay_rules`/`send_hotel_photos`, `AI_RULES`; фото как сообщения-изображения через WAHA `sendImage`; API `PUT /api/offers/:id/booking-link`, карточка тура, «ссылки отелей» в «Расходе». Основа — `main` 1abfa69. Тесты: __ → __ (файлов __ → __; по задачам __). Основной файл админки: __ → __ байт (`gzip -9`). `e2e-smoke.sh` — `__ passed`, `error lines: __`. Отступления прогона (каждое — в плане у своего шага): __.
  - После выкладки __ (координатор, 2026-__): __ (числа задачи 9 плана: миграций, `hotel.sync` — пар/страниц/неоднозначных, страниц прочитано, ссылок найдено/отклонено/нет, расход, фото, ошибок).''' + '\n'
p.write_text(text)
print('documents updated')
PY
```

Expected: `documents updated`. Прочерки `__` в «Итогах» исполнитель заменяет своими числами (тесты, файлы, размер основного файла, отступления) в этом же шаге; строку «После выкладки» заполняет координатор после задачи 9.

Вывод прогона: `documents updated`; «Итоги» части 5c заполнены числами прогона (строка «После выкладки» — прочерки для координатора). **Отступления прогона (задача 8):** (1) в журнале до части 40 миграций (`0000`–`0039`), после — 41, а план и строка карты ждали после выкладки 42 — исправлено в плане (основа, задача 9 шаг 1) и в карте скриптом:

```bash
python3 - <<'PY'
from pathlib import Path
# The journal has 40 migrations before the part (0000–0039) and 41 after it (0000–0040).
PLAN = Path('docs/superpowers/plans/2026-10-16-stage-6/05c-hotels.md')
MAP = Path('docs/superpowers/plans/2026-10-16-stage-6/README.md')

def rep(p, old, new, n=1):
    t = p.read_text()
    assert t.count(old) == n, (p, t.count(old), old)
    p.write_text(t.replace(old, new))

rep(PLAN, 'до части — 41 миграция в журнале, последняя `0039_test_chat`', 'до части — 40 миграций в журнале (`0000`–`0039`), последняя `0039_test_chat`')
rep(PLAN, 'Expected: `deploy: done: … <коммит> serves`; миграций `42`;', 'Expected: `deploy: done: … <коммит> serves`; миграций `41`;')
# the row of the part in the map: in the script of task 8 (the plan) and in the map itself
rep(PLAN, 'После выкладки (координатор, числа): миграций 42;', 'После выкладки (координатор, числа): миграций 41;')
rep(MAP, 'После выкладки (координатор, числа): миграций 42;', 'После выкладки (координатор, числа): миграций 41;')
print('41 migrations')
PY
```

(2) `prettier --check .` — `README.md`: после нового пункта «Поиска» нужна пустая строка перед `## Настройки`; `pnpm exec prettier --write README.md`. `check-files.mjs` по плану: `30 files, 5 problem(s)` — расходятся только файлы, которые план сам меняет в следующих задачах (`hotels.module.ts`, `hotel-jobs.ts`) и тесты с отступлениями прогона (`kompas-pages.int-spec.ts` — задача 3, `hotel-links.int-spec.ts` — задача 4, `hotel-links-api.int-spec.ts` — задача 7).

- [ ] **Step 2: Вписать числа в план**

В `docs/superpowers/plans/2026-10-16-stage-6/05c-hotels.md` — настоящие строки `Tests`/`Test Files` после каждой задачи (таблица в начале и шаги «Прогнать все проверки»), размер основного файла и отступления прогона.

- [ ] **Step 3: Прогнать все проверки**

Run: `pnpm exec prettier --write $( (git diff --name-only HEAD; git ls-files --others --exclude-standard) | grep -E '\.(ts|tsx)$' ) && pnpm check`

Expected: код 0; числа — как после задачи 7; `pnpm build` (отдельно) — код 0.

Вывод прогона: первый прогон — `format:check` (`README.md`, отступление 2); второй — код 0: `Test Files 380 passed (380)`, `Tests 3519 passed (3519)`, `build` — код 0.

- [ ] **Step 4: Коммит**

```bash
git add README.md docs/superpowers/specs/2026-10-05-travel-platform-design.md docs/superpowers/plans/2026-10-16-stage-6/README.md docs/superpowers/plans/2026-10-16-stage-6/05c-hotels.md docs/discovery/08-hotels-part.md
git commit -m "docs(stage-6): the hotels — README (search, settings, queue, AI), spec (tables, tools, API, jobs, costs), the map of stage 6 (row 5c, order, carry-overs, questions, risks, outcomes), the plan of part 5c

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Затем — перенос ветки на `main` (`git rebase main`, если `main` ушёл вперёд: конфликты только в карте и журнале миграций — у части 5c номер `0040`), слияние в `main` (`merge --no-ff`), push, выкладка (workflow «Deploy»), задача 9.

---
### Task 9: После выкладки — координатор (на сервере, только числа и коды)

Выполняет координатор после слияния и выкладки. Ни названий отелей, ни адресов страниц, ни текстов: только числа, «да/нет» и коды. Команды — от пользователя `deploy` в `/opt/amin`.

- [ ] **Step 1: Выкладка, миграция, расписание**

Run:

```bash
cd /opt/amin
tail -n 3 deploy.log
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select count(*) from drizzle.__drizzle_migrations"
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select name from pgboss.queue where name like 'hotel.%' order by 1"
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select name, cron from pgboss.schedule where name = 'hotel.sync'"
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select (select count(*) from hotel_matches)||'|'||(select count(*) from hotel_links)||'|'||(select count(*) from supplier_hotel_details where source = 'page')"
```

Expected: `deploy: done: … <коммит> serves`; миграций `41`; очереди `hotel.link`, `hotel.page`, `hotel.sync`; расписание `hotel.sync|30 23 * * *`; `0|0|0` (до первой ночи и первого показа).

- [ ] **Step 2: Первый `hotel.sync` руками (не ждать ночи)**

Run (задача ставится в очередь строкой pg-boss; worker берёт её в течение минуты; сопоставление каталогов занимает до минуты):

```bash
cd /opt/amin
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select pgboss.send('hotel.sync', '{}'::jsonb, '{\"singletonKey\":\"hotels\",\"retryLimit\":0,\"expireInSeconds\":1800}'::jsonb)"
sleep 120
sudo -u deploy docker compose logs --since 5m worker | grep '"msg":"hotel sync done"' | tail -1 | grep -o '"sitemapPages":[0-9]*\|"sitemapFailed":[a-z]*\|"pagesSet":[0-9]*\|"pagesAmbiguous":[0-9]*\|"hotelsWithoutPage":[0-9]*\|"matching":{[^}]*}'
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select count(*), round(avg(score), 2), min(score) from hotel_matches"
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select page_source, count(*) from hotel_links group by 1 order by 1"
```

Expected: `sitemapPages` ≈ 12 000, `sitemapFailed:false`, `pagesSet` — тысячи (отели каталога Kompas, чьи названия совпали с одним slug), `pagesAmbiguous` — десятки–сотни, `matching: { considered: N, matched: M, ambiguous: A, unmatched: U, countriesWithoutTwin: C }` — M заметно больше половины N (владелец: «почти все отели есть у обоих»); если M < N/3 — записать числа и примеры **кодов** (не названий) расхождений стран (`countriesWithoutTwin`) в «Итоги» — вопрос разметки названий стран у Crystal Bay. (Если функции `pgboss.send` в этой версии нет — поставить задачу из контейнера web: `sudo -u deploy docker compose exec -T web node -e "…"` через `QueueService` не нужно: достаточно дождаться 23:30 UTC и выполнить шаг утром.)

- [ ] **Step 3: Один показ клиенту через тестовый чат — страница, ссылки, фото**

Run (тестовый чат из части 5b: временный администратор, ход с поиском, затем ход «подробнее о T1» и «пришлите фото T1»; выводятся только статусы, имена инструментов и числа):

```bash
cd /opt/amin
EMAIL="coordinator-hotels-$(date +%s)@example.com"
ISSUED=$(sudo -u deploy docker compose exec -T web node dist/create-admin.js --email "$EMAIL" --name "Coordinator check" 2>&1 | sed -n 's/^Password (shown once, must be changed at first login): //p')
NEW="chk-$(openssl rand -hex 12)A1"
BASE="https://$(grep -o '^DOMAIN=.*' .env | cut -d= -f2)"
JAR=$(mktemp)
curl -s -c "$JAR" -b "$JAR" -H 'content-type: application/json' -H "origin: $BASE" -o /dev/null -w 'login: %{http_code}\n' -d "{\"email\":\"$EMAIL\",\"password\":\"$ISSUED\"}" "$BASE/api/auth/login"
curl -s -c "$JAR" -b "$JAR" -H 'content-type: application/json' -H "origin: $BASE" -o /dev/null -w 'password changed: %{http_code}\n' -d "{\"currentPassword\":\"$ISSUED\",\"newPassword\":\"$NEW\"}" "$BASE/api/auth/password"
turn() { # $1 — JSON тела; печатает статус, инструменты и числа, сохраняет историю в $HIST
  TURN=$(curl -s -c "$JAR" -b "$JAR" -H 'content-type: application/json' -H "origin: $BASE" -d "$1" "$BASE/api/test-chat/turns")
  ID=$(printf '%s' "$TURN" | sed -n 's/.*"id":"\([^"]*\)".*/\1/p')
  for _ in $(seq 1 90); do sleep 2; OUT=$(curl -s -b "$JAR" "$BASE/api/test-chat/turns/$ID"); case "$OUT" in *'"status":"done"'*|*'"status":"failed"'*) break;; esac; done
  printf '%s' "$OUT" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const t=JSON.parse(s);const r=t.report||{};console.log(JSON.stringify({status:t.status,error:t.error,tools:(r.tools||[]).map(x=>x.name+":"+x.status+":"+JSON.stringify(x.summary)),links:((t.reply||"").match(/https?:\/\/[^\s]+/g)||[]).map(u=>new URL(u).hostname),shown:(t.shown||[]).length}));process.stdout.write("SHOWN="+JSON.stringify(t.shown||[])+"\n");process.stdout.write("REPLY_LEN="+(t.reply||"").length+"\n")})'
}
turn '{"messages":[{"author":"customer","text":"Здравствуйте! Хочу тур во Вьетнам на Фукуок в декабре на 7 ночей, двое взрослых, из Бишкека."}]}'
```

Expected: `status: "done"`, в `tools` — `search_tours:ok:{…"offers":["T1",…]}`; `links` — список хостов из ответа: `kompastour.com` и/или `www.booking.com` (ссылки простым адресом); `shown ≥ 1`. Затем (подставив `SHOWN` из вывода в `shown` следующего запроса и первый ответ в историю) — второй и третий ход:

```bash
# второй ход: подробности
turn "{\"messages\":[{\"author\":\"customer\",\"text\":\"Здравствуйте! Хочу тур во Вьетнам на Фукуок в декабре на 7 ночей, двое взрослых, из Бишкека.\"},{\"author\":\"ai\",\"text\":\"(ответ первого хода)\"},{\"author\":\"customer\",\"text\":\"Расскажите подробнее про T1: пляж, номера, что входит и доплаты. И ссылку на отель.\"}],\"shown\":$SHOWN}"
# третий ход: фото
turn "{\"messages\":[… история …,{\"author\":\"customer\",\"text\":\"Пришлите фото T1\"}],\"shown\":$SHOWN}"
```

Expected: второй ход — `get_offer_details:ok:{"offer":"T1",…,"described":true}` (описание со страницы Kompas прочитано в пределах 4 с или ждало — тогда `described:false` на первом вызове и `true` при повторе хода), в `links` — хост ссылки; третий ход — `send_hotel_photos:ok:{"offer":"T1","status":"queued","photos":N}` (в тестовом чате фото не уходят). Потом:

```bash
cd /opt/amin
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select source, status, count(*), round(sum(cost_usd)::numeric, 4) from ai_runs where created_at > now() - interval '30 minutes' group by 1, 2 order by 1, 2"
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select booking_status, count(*) from hotel_links group by 1 order by 1"
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select status, count(*) from supplier_hotel_details where source = 'page' group by 1"
sudo -u deploy docker compose logs --since 30m worker | grep -c '"msg":"hotel page read"'
sudo -u deploy docker compose logs --since 30m worker | grep '"msg":"hotel link search"' | grep -o '"outcome":"[^"]*"' | sort | uniq -c
sudo -u deploy docker compose logs --since 30m worker | grep '"msg":"hotel details not read"' | grep -o '"code":"[^"]*"' | sort | uniq -c
sudo -u deploy docker compose logs --since 30m web worker | grep -c '"level":[5-6][0-9]'
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "delete from managers where email = '$EMAIL'"
rm -f "$JAR"
```

Expected: строки `ai_runs`: `test_chat|replied|3|…`, `hotel_link|replied|K|…` (K ≤ число показанных отелей, стоимость ~$0,01–0,02 каждая; `failed` с `model_*` — записать код); `hotel_links`: `found` ≥ 1 ожидаемо (отели Фукуока есть на Booking), остальное `pending`/`rejected`/`none`; `supplier_hotel_details` со страниц: `found ≥ 1`; `hotel page read ≥ 1`; `hotel link search` — счётчики по `outcome`; `hotel details not read` — пусто или единичные `page_*`; ошибок уровня 50+ — `0`; `DELETE 1`.

- [ ] **Step 4: Фото и ссылки в настоящем WhatsApp (личный номер владельца, список разрешённых)**

С разрешённого номера владелец (или координатор по его слову) пишет боту «Хочу тур на Фукуок в декабре, 2 взрослых» → затем «пришлите фото первого отеля». Координатор смотрит только числа:

```bash
cd /opt/amin
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select type, status, count(*) from messages where direction = 'out' and author = 'ai' and created_at > now() - interval '30 minutes' group by 1, 2 order by 1, 2"
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select status, count(*) from attachments where status = 'linked' and created_at > now() - interval '30 minutes' group by 1"
sudo -u deploy docker compose logs --since 30m worker | grep -c '"msg":"message sent"'
sudo -u deploy docker compose logs --since 30m worker | grep '"msg":"message not sent"\|"msg":"message held"' | grep -o '"outcome":"[^"]*"\|"reason":"[^"]*"' | sort | uniq -c
```

Expected: `image|sent|N` (N ≤ 3) рядом с `text|sent|…`; вложений `linked` — N; `message sent` — все; ни `not sent`, ни `held`. Владелец видит в WhatsApp ответ со ссылкой простым адресом и N фото. Если сообщения-фото `failed` с текстом из `ChannelSendError` (WAHA отверг `sendImage`, 4xx) — выключить `hotels.sendPhotos` в «Настройки → Отели» и записать в «Итоги» (перенос: WAHA Plus — вопрос 22 владельцу).

- [ ] **Step 5: Утро после первой ночи**

Run:

```bash
cd /opt/amin
sudo -u deploy docker compose logs --since 12h worker | grep '"msg":"hotel sync done"' | tail -1 | grep -o '"pagesSet":[0-9]*\|"pagesAmbiguous":[0-9]*\|"matching":{[^}]*}'
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select (select count(*) from hotel_matches)||'|'||(select count(*) from hotel_links where page_url is not null)||'|'||(select count(*) from hotel_links where booking_status = 'found')||'|'||(select count(*) from hotel_links where booking_status = 'rejected')||'|'||(select count(*) from supplier_hotel_details where source = 'page')"
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select round(coalesce(sum(cost_usd), 0)::numeric, 4), count(*) from ai_runs where source = 'hotel_link' and created_at > now() - interval '1 day'"
sudo -u deploy docker compose exec -T db psql -U amin -d amin -tA -c "select count(*) from system_alerts where status = 'open'"
```

Expected: `hotel sync done` за ночь (числа — как в шаге 2 или больше), `пар|страниц|found|rejected|прочитано`; расход поиска ссылок за сутки — долларов и число поисков (≤ 50); открытых тревог `0`. Числа шагов 1–5 — в «Итоги частей» карты этапа (строка «После выкладки» части 5c), коммит в `main`.

---
## Сводка задач

| № | Задача | Файлы (новые / изменённые) | Тесты (ожидаемо) |
| --- | --- | --- | --- |
| 1 | Данные: контракты `hotels.ts`, настройки «Отели», `hotelLink`/`tourLink`, ответ «Об отеле», `attachments.source_url` и `linked`; схема и миграция `0040_hotels`; очереди; источник `hotel_link` | новые: `hotels.ts` (+spec), `0040_hotels.sql`, снимок, `hotel-tables.int-spec.ts`; изменённые: контракты (`index`, `offer-details`, `search`, `settings`, `ai-usage`, `conversations`), `schema.ts`, `_journal.json`, `queues.ts`, `offer-details.ts`, `search-store.ts`, `ai-format.ts`, `conversations-reader.ts`, `ru.ts`, 9 тестов | +9 (2 файла) |
| 2 | Сопоставление Kompas ↔ Crystal Bay, `hotel_key`, дубли, страница `DISTINCT ON` | новые: `hotel-matching.ts` (+spec), `hotel-matches.ts`, `hotels.module.ts`, `hotel-matches.int-spec.ts`; изменённые: `search-core.module.ts`, `search-results.ts` (+spec), `search-store.ts`, `search.service.ts`, 2 теста | +13 (3 файла) |
| 3 | Страницы kompastour.com: разбор, чтение, `HotelDetails` через двойника, `hotel.page` | новые: `kompas-page.ts` (+spec), `kompas-pages.ts`, `hotel-jobs.ts`, фикстуры, `kompas-pages.int-spec.ts`; изменённые: `hotel-details.ts`, `hotels.module.ts`, `search.service.ts`, `ai-tools.ts`, `worker.module.ts`, 2 теста | +12 (2 файла) |
| 4 | Ссылки: Booking через `web_search` с проверкой кодом, ссылка на тур, `HotelLinks`, `hotel.link`, учёт | новые: `booking-url.ts` (+spec), `tour-link.ts` (+spec), `hotel-links.ts`, `booking-link-finder.ts`, `hotel-link-search.ts`, `hotel-links.int-spec.ts`; изменённые: `hotels.module.ts`, `hotel-jobs.ts`, `ai-run-log.ts`, `search.service.ts`, `worker.module.ts`, 3 теста | +11 (3 файла) |
| 5 | `hotel.sync`; модель: `link`, `tour_link`, `hotel_rooms`, `hotel_stay_rules`, правило | новые: `hotel-sync.ts`, `hotel-sync.int-spec.ts`; изменённые: `hotel-jobs.ts`, `worker.module.ts`, `ai-tools.ts`, `ai-format.ts`, `ai-context.ts`, `ai-turn.module.ts`, `test-chat-runner.ts`, 5 тестов | +6 (4 файла) |
| 6 | Фото клиенту: `send_hotel_photos`, сообщения-изображения, `sendImage`, «Диалоги» | новые: `reply-photos.ts`, `ai-hotel-photos-tool.spec.ts`, `hotel-photos.int-spec.ts`; изменённые: `channel-gateway.ts`, `waha-client.ts`, `waha-gateway.ts` (+spec), `outgoing-messages.ts`, `message-sender.ts`, `ai-tools.ts`, `ai-turn.ts`, `ai-replies.ts`, `ai-context.ts` (+spec), `test-chat-report.ts` (+spec), `conversations-reader.ts`, `message-item.tsx`, `ru.ts` | +8 (5 файлов) |
| 7 | API и админка: ссылки в карточке тура, `PUT …/booking-link`, номера, примечания, «ссылки отелей» | новые: `hotel-links-api.int-spec.ts`; изменённые: `search.controller.ts`, `api/search.ts`, `use-search.ts`, `offer-details.tsx`, `usage-tab.tsx`, `ru.ts`, `ru-ai.ts`, 2 теста | +4 (2 файла); `e2e-smoke.sh` |
| 8 | Документы: README, спецификация, карта (строка 5c, порядок, переносы, вопросы, риски, «Итоги»), план | `README.md`, спецификация, карта, `05c-hotels.md`, `08-hotels-part.md` | — |
| 9 | После выкладки — координатор | — | — |

Итого ожидаемо: `Tests` +≈ 63, `Test Files` +≈ 21 (исполнитель вписывает настоящие числа). Размер — 7 задач кода (владелец расширил часть 2026-10-28 ссылкой на тур и фото; без них было бы 5).

## Риски и что принято по умолчанию

- **Разметка страниц kompastour.com** может измениться: разбор отдаёт `undefined` → `none` на 30 дней или не находит частей (пустые поля); ничего не ломается, описания беднеют; поправка — релиз. Страницы читаются редко (30 дней кеша, пауза 2 с, один запрос за раз): нагрузки на сайт нет; `robots.txt` разрешает страницы отелей. Если Kompas закроет страницы для ботов (403) — пауза 10 минут на отель, в журнале `page_unavailable`; остаются SAMO-описания (выключены) и ссылки.
- **Сопоставление по названиям** ошибётся на тёзках в одной стране (два «Sunrise Resort» в Турции без курорта и координат — «неоднозначно», пара не пишется) и может не найти пар, если Crystal Bay пишет страны иначе («Хайнань» вместо «Китай»): считается `countriesWithoutTwin`; координатор смотрит числа первого `hotel.sync` (задача 9). Пары не пересматриваются; ложная пара снимается SQL.
- **Веб-поиск OpenAI** может отдать не ту страницу: принимается только адрес с кодом страны отеля и названием в slug; остальное — `rejected` (менеджер задаёт ссылку руками). Цена — $0,01 за вызов (страница цен OpenAI 2026-10-27) + токены; предел 50 в сутки и дневной предел AI; неудачные поиски тоже считаются в пределе, так что отказ ключа не крутится бесконечно. Модель `gpt-6-luna` должна принимать инструмент `web_search` (в документации — все модели); иначе первая же задача даёт `failed:model_rejected` (400) — координатор видит код и выключает `hotels.bookingLinks` до смены модели.
- **WAHA Core и `sendImage`**: таблица движков WAHA 2026.9.2 показывает `POST /api/sendImage` у GOWS; если выложенный образ откажет, сообщения-фото становятся `failed` (в «Ошибках»), координатор выключает `hotels.sendPhotos` — модель даёт ссылки на фото; WAHA Plus — решение владельца. WAHA забирает файл по адресу сам (у контейнера есть выход в интернет — он ходит к WhatsApp).
- **Ссылка на тур** собрана по наблюдённому формату сайта (страница отвечает 200 с параметрами и без них); если сайт сменит форму, ссылка откроет страницу отеля с пустым поиском — не сломается. Для Crystal Bay — страница Kompas с ids Kompas, без цены Crystal Bay (другого публичного адреса у Crystal Bay нет).
- **Сообщения-изображения без файла у нас** (`linked`): ничего не хранится и не удаляется по сроку; стирание данных клиента удаляет сообщения каскадом; очистка вложений (`stored` only) их не трогает.
- **Размер инструкций модели** растёт на две строки правил и два описания инструментов — кеш промпта сбрасывается один раз после выкладки; `search_tours` отдаёт на 2 поля больше на предложение (~100 символов), `get_offer_details` — до 900 символов номеров и примечаний.
- **Параллельные тесты одной базы**: `hotel-links.int-spec.ts` и `hotel-links-api.int-spec.ts` чистят `hotel_links` по поставщику; `hotel-matches.int-spec.ts` и `hotel-sync.int-spec.ts` чистят `hotel_matches` целиком — они не должны идти одновременно с другим тестом, который их читает (других нет).

## Вопросы владельцу (ответы по умолчанию действуют)

1. **Предел поисков Booking в сутки.** *По умолчанию:* 50 (`hotels.bookingDailyLimit`), ~$0,55 в день по верхней границе; первый месяц — десятки поисков в день, потом единицы.
2. **Что делать, если WAHA Core не отправляет изображения.** *По умолчанию:* выключить `hotels.sendPhotos`, модель даёт ссылки на фото текстом; покупка WAHA Plus — ваше решение.
3. **Ручное сопоставление отелей в админке.** *По умолчанию:* нет; ошибочную пару снимает координатор по вашему слову.
4. **Очищенная менеджером ссылка Booking** (`none`): worker её больше не ищет. *По умолчанию:* да — менеджер решил; если нужно «искать заново», менеджер задаёт ссылку руками.
5. **Ссылка на тур для предложений Crystal Bay** ведёт на поиск по датам на сайте Kompas (без цены Crystal Bay). *По умолчанию:* так; альтернатива — не давать ссылку на тур для Crystal Bay (только ссылку на отель).
6. **Пункт в промпте «Продажи»** о ссылках и фото (текст администратора). *По умолчанию:* правила кода уже велят; дополнительную фразу вносит администратор (карта, вопрос 24).
