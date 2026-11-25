# Этап 10, часть 31 — поставщик по стране, чартеры раньше регулярных, все даты окна

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок». Часть меняет список вариантов и цены, которые видит клиент: после неё — одна итоговая проверка (opus). Полный `pnpm check` в этой пачке не запускается (решение владельца: одна выкладка в конце пачки, `pnpm check` — у координатора на слитом `main`).

**Источник.** `.claude/tasks/task-2.md`, задача 5, пункты 1–4 «Что сделать» (слова турфирмы 2026-11-25: «Кристал только по Вьетнаму больше», «Тайланд компас», «Лучше отправлять чартерные рейсы, а не регулярные»; решения владельца того же дня). Пункт 5 (проверка на сервере) — координатор. Задача 2 (авиакомпания в списке, состав тура, вид списка в Instagram, первое сообщение) — часть 32, здесь не делается. Voyager не трогается.

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. План применён один раз к ветке `stage-10-part-31` от `main` `a9092248` (новые файлы — `apply-step.mjs`, правки — `apply-edits.mjs` по блокам «Было/Стало», одинаковые замены — командой шага), коммит на задачу; настоящие выводы — в конце плана.

## Что выяснено живыми запросами (2026-11-25, сервер, только чтение)

Запросы — `SearchTour_PRICES` с сервера (`docker exec amin-worker-1 node -`, адрес и ключ из окружения контейнера, в вывод не попадали), те же параметры, что шлёт адаптер (`FREIGHT=1`, `FILTER=1`, `SORT=ASC`, USD), Алматы — Таиланд у Kompas (`TOWNFROMINC=9`, `STATEINC=28`), 2 взрослых, 6–8 ночей. Всего около 95 запросов цен у Kompas и 8 у Crystal Bay.

**Почему у Kompas видны только первые дни окна (п. 3 задачи) — причина подтверждена.** Поставщик собирает ответ на запрос по датам вылета по порядку и обрывает его на внутреннем пределе (около 600 строк, 5–6 страниц); группировка и сортировка по цене делаются уже внутри обрезанного набора:

| Запрос | Страниц | Строк | Даты в ответе |
| --- | --- | --- | --- |
| окно 17–31.01, `PARTITION_PRICE=32` (как поиск бота), стр. 1 | 6 | 100 | 17.01 — 1, 18.01 — 99 |
| окно 01–31.01, `160` (отель × дата), все страницы | 5 | 485 | только 01.01 и 02.01 |
| окно 25–27.01, `160`, все страницы | 6 | 587 | только 25.01 |
| окно 01–31.01, `128` (дата), 7 ночей | 1 | 4 | 01–04.01 |
| 77 отелей Андаманского моря (`HOTELS=`), 01–31.01, `160`, все страницы | 6 | 575 | 01–09.01 |
| один день 26.01, `32`, все страницы | 6 | 593 отеля | 26.01; из 271 отеля Пхукета (запрос с `TOWNS` Пхукета) в нём 270 — день почти полный |
| Ramada By Wyndham Phuket Deevana (`HOTELS=40898,10312`), 17–31.01, `160` | 1 | 15 | все 15 дат; 26.01, 7 ночей — 2 318,07 USD, «а/к Sunday Airlines block», `freightExternal=N` — самая низкая цена отеля в этом окне |

Вывод: окно в 15 дней у Таиланда Kompas даёт цены только первых 1–2 дней (дальше предел); чтение следующих страниц не помогает (они того же обрезанного набора); группировка по датам (`128`) обрезается так же. Один день на 6–8 ночей у Таиланда помещается в предел. Crystal Bay ведёт себя так же: Бишкек — Вьетнам, 01–31.01, `128` — только даты до 14.01 (07, 09, 12, 14), а 15–31.01 отдельно — ещё 16, 19, 21, 23, 26, 28.

**Сколько стоит запрос на каждый день.** 31 запрос по одному дню (01–31.01, стр. 1, `32`), 8 одновременно — **9,9 с** на все, каждый 1,2–5,4 с, у каждой даты 100 строк; 10 запросов (22–31.01) по 2 одновременно — 10,6 с, по 5 — 5,2 с. Сейчас поиск Таиланда на сервере идёт 15,3–15,4 с (`searches.duration_ms` 25.11: Crystal Bay упирается в предел 15 с), без Crystal Bay Kompas отвечает за 2 с.

**Crystal Bay под нагрузкой — не проверено.** Первые 4 запроса Crystal Bay (по одному) ответили за 0,35–1,15 с; запрос 16 дней по 8 одновременно и затем каждый запрос по одному (5 попыток за 20 минут) — таймаут 60 с. В журнале ошибок сервера у Crystal Bay таймауты были и до проб (25.11 07:49, `SearchTour_PRICES`, «no complete answer within 15000 ms»), поэтому причина — нагрузка от проб или сбой самого Crystal Bay — не установлена.

**Признак регулярного рейса.** В каждой строке цены есть `freightExternal`: у туров «… GDS» и «… GDS +1» — `Y`, у «… block», «… Block», «… Charter (my seat, business class)» и Crystal Bay «Bishkek Phu Quoc» — `N` (все строки проб выше; документация SAMO поле не описывает).

## Разбор названий туров (решение координатора; для владельца — в «Переносы» карты этапа)

Правило (`apps/api/src/search/flight-kind.ts`, `flightKindOf`): «block» или «charter» в названии — **чартер**; иначе «GDS» или «Regular» — **регулярный**; иначе `freightExternal = Y` — регулярный; иначе — чартер (как сейчас «прочие»). Название с «block» главнее `Y` (так «Soft Block» — места на регулярном рейсе — остаются блоком, как их назвал поставщик; живьём такого сочетания не было).

Все названия из базы сервера: предложения за 30 дней (`offers`, 10 112 строк с 15.10) и туры календаря направлений (`destination_calendar`, обновляется ночью). Число — предложений за 30 дней; «кал.» — тур только в календаре.

| Поставщик | Название тура | Предложений | Разбор |
| --- | --- | --- | --- |
| Kompas | HN: Санья из Бишкека (BLOCK: SCAT) - раннее заселение | 3 232 | чартер |
| Kompas | VN: Фукуок из Бишкека (BLOCK) | 1 591 | чартер |
| Kompas | AE: Шарджа из Бишкека (Air Arabia) | 1 017 | по `freightExternal` (в пробах этого тура не было; в образце `details/kompas.regular-bishkek-sharjah.price.json` — см. тест) |
| Kompas | AE: Дубай из Бишкека (GDS: Flydubai) | 793 | регулярный |
| Kompas | HN: Санья из Алматы (BLOCK) | 546 | чартер |
| Kompas | TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Air Astana block | 383 | чартер |
| Kompas | AE: Шарджа из Бишкека (GDS: Air Arabia) | 372 | регулярный |
| Kompas | TH: Курорты Сиамского залива, Бангкок из Алматы (прилет в Бангкок Донмуанг) а/к Thai AirAsia X Block | 280 | чартер |
| Kompas | TR: Стамбул из Бишкека (GDS) | 206 (+170 до 30 дней) | регулярный |
| Kompas | TH: Курорты Сиамского залива, Бангкок из Алматы (прилет в Бангкок) а/к Air Astana GDS +1 | 202 | регулярный |
| Kompas | TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Air Astana GDS | 159 | регулярный |
| Kompas | TR: Анталия из Бишкека (GDS: Pegasus Airlines прямой рейс) | 99 (+24) | регулярный |
| Kompas | VN: Фукуок из Алматы (BLOCK: Scat) | 38 | чартер |
| Kompas | TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Sunday Airlines block | 19 | чартер |
| Kompas | VN: Dynamic Фукуок из Бишкека (BLOCK) | 5 | чартер |
| Kompas | HN: Санья + Atlantis 5* (2 ночи в конце) из Бишкека (BLOCK: SCAT) - раннее заселение | 4 | чартер |
| Kompas | TR: Стамбул из Бишкека - Экскурсионные программы (GDS) | 2 (+6) | регулярный |
| Kompas | HN: Санья + Atlantis 5* (2 ночи в конце) из Алматы (BLOCK) | 2 | чартер |
| Kompas | HN: Санья из Алматы + Лечение (BLOCK) | 1 | чартер |
| Kompas | TH: Курорты Андаманского моря из Алматы (Пхукет) а/к Air Astana Charter (my seat, business class) | кал. | чартер (`N` в пробе) |
| Kompas | «… (Soft Block: AirAstana)», «… (Soft block AirAstana)», «… (Soft Block: SCAT)» (UZB, TR, KOR, IND, AZ, CZ, CH) | кал. | чартер |
| Kompas | «… (BLOCK: …)», «… BLOCK SUMMER/WINTER …», «… прямой рейс а/к Air Astana BLOCK», «… Scat Block» (MY, TR, AE, CH, VN, EG, MDV, CYP, IND, TH) | кал. | чартер |
| Kompas | «… (GDS)», «… (GDS: …)», «… (GDS:AirAsia)», «… (GDS + KidsGoFree)», «… ПРЯМОЙ перелет (GDS: …)» (TZ, ID, QA, MY, AR, UZB, TR, CH, US, AE, SL, GE, SP, MDV, IT, AUT, UK, SLO, KOR, IND, AZ, HU, AM, KZ, SEY, OM, MRU, JP, TN, BR) | кал. | регулярный |
| Kompas | AE: Dynamic Шарджа из Алматы (Air Arabia), AE: Шарджа из Алматы (Air Arabia), AE: Dynamic Шарджа из Бишкека (Air Arabia) | кал. | по `freightExternal` |
| Kompas | SRB: Dynamic Cербия из Алматы SCAT Airlines(Fix) | кал. | по `freightExternal` |
| Kompas | CH: Экскурсионный тур 4 города Китая (…) из Алматы (FlyArystan) | кал. | по `freightExternal` |
| Kompas | KZ: Турпоезд Keruen Express (Алматы - Туркестан - Самарканд - Ташкент - Алматы) | кал. | по `freightExternal` (поезд) |
| Crystal Bay | Bishkek Phu Quoc | 691 | чартер (`N` в пробе) |
| Crystal Bay | Almaty Phuket Regular | 270 | регулярный |
| Crystal Bay | Almaty Phu Quoc Scat Airline | кал. | по `freightExternal` |

## Решения автора

1. **Все даты окна — запрос на каждый день вылета (поиск AI).** Новая настройка `search.windowDays` «Дней вылета в одном запросе к поставщику» (по умолчанию 1, от 1 до 31): поиск AI по стране делит окно клиента на окна по столько дней (`planRequests` с `windowDays`), пока хватает предела запросов и слотов поставщика: окон у поставщика не больше `search.supplierConcurrency × WINDOWS_PER_SLOT` (4 — запросы, ждущие слота, тратят свои 15 с: 4 × ~2,5 с). Окна праздника (`occasionWindows`, Новый год) делятся так же (`splitWindows`). Чтение всех страниц и группировка по датам отвергнуты: следующие страницы — того же обрезанного набора, `128` обрезается так же (таблица выше). Поиск менеджера в админке (`forAi` нет) и поиск одного отеля (`find_hotel_tours`, свои окна) — как раньше (недельные окна; перенос — в «Переносы»).
2. **Числа по умолчанию.** `search.maxRequestsPerSearch` 6 → **80** (предел настройки 30 → 150): месяц у одного поставщика — 31 запрос по дням + до 5 запросов отелей турфирмы; запасной поставщик (п. 4) — ещё столько же; остаток — повтор узкого окна, «пустой поиск» и рейсы списка, как было. `search.supplierConcurrency` 2 → **8**: 31 день за 9,9 с (замер), по 2 одновременно было бы около 32 с (больше срока поиска 25 с). Синхронизация каталога ночью остаётся по 2 запроса (`CATALOG_SYNC_AT_A_TIME`), чтобы ночная работа не изменилась.
3. **Оценка запросов и времени (Таиланд из Алматы, январь, 6–8 ночей, 2 взрослых).** Kompas — основной: 31 запрос по дню + 5 запросов отелей турфирмы (по 7 дней) = **36 запросов**, около **10–12 с** (замер 31 запроса — 9,9 с; запросы отелей турфирмы идут, когда ответили все дни своей недели). Было: 6 запросов (по 3 у каждого поставщика), 15,4 с из-за таймаута Crystal Bay, даты только 01, 02, 05–07, 17, 18 января. Crystal Bay по Таиланду не спрашивается. Вьетнам из Бишкека (Crystal Bay основной) — 31 запрос, по пробам 0,35–1,15 с каждый, около 4–5 с, если Crystal Bay отвечает (не проверено — см. выше).
4. **Отели турфирмы — запрос на неделю дат, когда ответили все дни недели.** Окна поиска AI собираются в группы подряд идущих дней не длиннее `AGENCY_WINDOW_DAYS` = 7 (`agencyGroups`); запрос отелей турфирмы — один на группу, по её датам, после ответа всех её окон, без отелей, уже найденных в них, если хоть одно окно группы ответило без сбоя и с вариантами (раньше — то же для одного окна). 77 отелей на 7 дней помещаются в предел поставщика (проба: 77 отелей на месяц — 9 дней). При недельных окнах (поиск менеджера, тесты со `search.windowDays` = 7) группа — одно окно, как раньше.
5. **Поставщик по стране — сначала основной, к другим — только когда у основного вариантов нет совсем.** Настройка `search.countrySuppliers` «Поставщики по направлениям» (`main` — основной поставщик всех стран, `countries` — исключения строками «Страна: поставщик»), по умолчанию `Kompas` и `Вьетнам: Crystal Bay` (значение по умолчанию настройки — миграция не нужна; на сервере настройки нет, действует оно). Поставщик — по названию или коду без регистра и пробелов («Crystal Bay», «crystalbay»). Выбран не «спросить всех и отбросить»: при днях окна это удвоило бы запросы (72 вместо 36) и держало бы ход до ответа медленного Crystal Bay (15 с). Поведение: основной не включён, не продаёт страну из этого города или пуст — спрашиваются все, как раньше; у основного есть хоть один вариант на запрос клиента (после звёзд, бюджета, мест и — когда AI передал направление и его города известны — в городах направления) — другие не спрашиваются (статус `not_searched`, причина `other_supplier`, поиск не частичный), даже если основной ответил частично (`partial` — по основному); у основного нет ни одного варианта — и потому, что ответил «нет», и потому, что не ответил (таймаут) — спрашиваются другие тем же порядком, с оставшимся пределом запросов и в оставшееся время поиска (без этого клиент остался бы ни с чем; при таймауте основного поиск и так частичный). Сравнения «дешевле» между поставщиками нет: другие не спрашиваются. Действует только в поиске AI (`forAi`), поиск менеджера — все поставщики.
6. **Чартер раньше регулярного.** Поиск AI до удаления двойников (иначе более дешёвый двойник регулярным рейсом выбросил бы чартер, а потом ушёл сам) убирает предложения регулярным рейсом у отеля, у которого в окне клиента есть предложение чартером (`dropRegularBesideCharter`); в поиске одного отеля (`find_hotel_tours`) — на ту же дату. Отель только с регулярными остаётся с ними; так сохранённый поиск, список, даты (`dates`, `cheapest_dates`) и «дешевле» строятся по одним и тем же предложениям. Модель получает у варианта `regular_flight: true` (в списке и у кандидатов), правило «скажи, что рейс регулярный, точный рейс подтвердит менеджер» — в новой версии `system.sales` (миграция **0069**, блок «Чартер и регулярный рейс»). «Клиент сам просит регулярный рейс или авиакомпанию» — отдельного поля `search_tours` нет: новое обязательное поле инструмента меняет вход двадцати с лишним файлов тестов; модель по тексту предлагает передать такой запрос менеджеру (перенос — в «Переносы», к части 32).
7. **`requestplace` — «под запрос».** Места рейса `FreightMonitor_FREIGHTSBYPACKET` `requestplace` (живой ответ Crystal Bay, KC 563) — `request` модели мест (`OfferAvailability` уже его имеет), а не `unknown`.

## Global Constraints

1. Полный `pnpm check` не запускается (задание координатора): `pnpm typecheck`, eslint и prettier по изменённым файлам, затронутые файлы тестов по одному (`pnpm exec vitest run <файл>`), `db:check`, `pnpm build`, `e2e-smoke.sh` (затронута админка).
2. Живая модель не используется; поставщики — только запросы на чтение при подготовке плана (выше).
3. Новые тексты бота (промпты, то, что уходит клиенту) — без «—» и «–»; подписи и ошибки настроек в админке — как соседние (с «—»).

Инструменты применения: `T=/Users/gulbadam/Desktop/Own/untitled\ folder/.superpowers/stage3-wip/plan-tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/31-supplier-by-country-charters-all-dates.md`, рабочая папка — корень ветки.

---

### Task 1: Признак регулярного рейса, разбор тура, «под запрос» у мест рейса

**Files:**
- Create: `apps/api/src/search/flight-kind.ts`, `apps/api/src/search/flight-kind.spec.ts`
- Modify: `apps/api/src/suppliers/samo/samo-prices.ts`, `apps/api/src/suppliers/samo/samo-prices.spec.ts`, `apps/api/src/search/offer-details.ts`, `apps/api/src/suppliers/samo/samo-offer-contents.ts`, `apps/api/src/suppliers/samo/samo-offer-contents.spec.ts`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/search/flight-kind.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { dropTwinOffers } from './search-results.js';
import { dropRegularBesideCharter, flightKindOf, isRegularOffer } from './flight-kind.js';

describe('the kind of the flight of a tour (stage 10, part 31)', () => {
  it('reads the live names of the tours: block and charter are charters, GDS and Regular scheduled', () => {
    const charters = [
      'HN: Санья из Бишкека (BLOCK: SCAT) - раннее заселение',
      'VN: Фукуок из Бишкека (BLOCK)',
      'TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Air Astana block',
      'TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Sunday Airlines block',
      'TH: Курорты Сиамского залива, Бангкок из Алматы (прилет в Бангкок Донмуанг) а/к Thai AirAsia X Block',
      'TH: Курорты Андаманского моря из Алматы (Пхукет) а/к Air Astana Charter (my seat, business class)',
      'UZB: Ташкент из Алматы (Soft Block: AirAstana)',
      'IND: Dynamic Индия из Алматы (Soft block AirAstana)',
      'TR: Анталия из Алматы (BLOCK WINTER: Air Astana)',
      'MY: Лангкави из Алматы (прямой рейс а/к Air Astana BLOCK)',
    ];
    for (const tour of charters)
      expect([tour, flightKindOf(tour, true)]).toEqual([tour, 'charter']);
    const regular = [
      'AE: Дубай из Бишкека (GDS: Flydubai)',
      'TH: Курорты Сиамского залива, Бангкок из Алматы (прилет в Бангкок) а/к Air Astana GDS +1',
      'TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Air Astana GDS',
      'TR: Стамбул из Бишкека (GDS)',
      'MY: Куала-Лумпур из Алматы (GDS:AirAsia)',
      'KZ: Актау из Алматы (GDS + KidsGoFree)',
      'Almaty Phuket Regular',
    ];
    for (const tour of regular)
      expect([tour, flightKindOf(tour, false)]).toEqual([tour, 'regular']);
  });

  it('takes the mark of the supplier when the name says neither', () => {
    expect(flightKindOf('AE: Шарджа из Бишкека (Air Arabia)', true)).toBe('regular');
    expect(flightKindOf('AE: Шарджа из Бишкека (Air Arabia)', false)).toBe('charter');
    expect(flightKindOf('Bishkek Phu Quoc', undefined)).toBe('charter');
    expect(flightKindOf(undefined, true)).toBe('regular');
    expect(flightKindOf(undefined, undefined)).toBe('charter');
    // A word inside another is no mark: «Blockbuster», «Irregular».
    expect(flightKindOf('Blockbuster tour', true)).toBe('regular');
    expect(flightKindOf('Irregular tour', false)).toBe('charter');
  });

  it('reads the offer as stored', () => {
    expect(isRegularOffer({ tour: 'Almaty Phuket Regular' })).toBe(true);
    expect(isRegularOffer({ tour: 'Bishkek Phu Quoc', regularFlight: false })).toBe(false);
    expect(isRegularOffer({ regularFlight: true })).toBe(true);
    expect(isRegularOffer(null)).toBe(false);
  });
});

describe('the scheduled flights of a hotel that has a charter (stage 10, part 31)', () => {
  const offer = (hotel: string, checkIn: string, tour: string, regularFlight?: boolean) => ({
    hotelKey: hotel,
    supplierId: 's',
    hotelExternalId: hotel,
    checkIn,
    raw: regularFlight === undefined ? { tour } : { tour, regularFlight },
  });

  it('go when the hotel has a charter in the window; a hotel of scheduled flights only keeps them', () => {
    const offers = [
      offer('ramada', '2027-01-26', 'Almaty Phuket Regular'),
      offer('ramada', '2027-01-07', 'TH: … а/к Air Astana GDS', true),
      offer('ramada', '2027-01-26', 'TH: … а/к Sunday Airlines block', false),
      offer('kata', '2027-01-26', 'Almaty Phuket Regular'),
    ];
    const { kept, dropped } = dropRegularBesideCharter(offers);
    expect(kept).toEqual([offers[2], offers[3]]);
    expect(dropped).toBe(2);
  });

  it('go only on the date of a charter for the dates of one hotel', () => {
    const offers = [
      offer('ramada', '2027-01-26', 'Almaty Phuket Regular'),
      offer('ramada', '2027-01-07', 'TH: … а/к Air Astana GDS', true),
      offer('ramada', '2027-01-26', 'TH: … а/к Sunday Airlines block', false),
    ];
    expect(dropRegularBesideCharter(offers, true).kept).toEqual([offers[1], offers[2]]);
  });

  it('tell a hotel without a key by its supplier', () => {
    const one = { ...offer('x', '2027-01-26', 'Regular'), hotelKey: null };
    const other = { ...offer('x', '2027-01-26', 'block'), hotelKey: null, supplierId: 'other' };
    expect(dropRegularBesideCharter([one, other]).kept).toEqual([one, other]);
  });

  it('leave the charter of a date when the scheduled flight of it was cheaper: the scheduled go first, then the twins', () => {
    const same = { room: 'Standard', meal: 'BB', nights: 7 };
    const offers = [
      { ...offer('ramada', '2027-01-26', 'Almaty Phuket GDS', true), ...same, price: 2241 },
      { ...offer('ramada', '2027-01-26', 'Sunday Airlines block', false), ...same, price: 2318 },
      { ...offer('ramada', '2027-01-05', 'Sunday Airlines block', false), ...same, price: 2400 },
    ];
    const chartered = dropRegularBesideCharter(offers);
    const { kept } = dropTwinOffers(
      chartered.kept as unknown as Parameters<typeof dropTwinOffers>[0],
    );
    expect(kept).toEqual([offers[1], offers[2]]);
  });
});
```

#### Правка `apps/api/src/suppliers/samo/samo-prices.spec.ts`

Было:

```ts
            // `<bron>1</bron>`: kept, not acted on.
            bookable: true,
```

Стало:

```ts
            // `<bron>1</bron>`: kept, not acted on.
            bookable: true,
            // `"freightExternal": "N"` (stage 10, part 31).
            regularFlight: false,
```

#### Правка `apps/api/src/suppliers/samo/samo-prices.spec.ts`

Было:

```ts
        // `"bron": true`.
        bookable: true,
```

Стало:

```ts
        // `"bron": true`.
        bookable: true,
        // `"freightExternal": "Y"`: the tour «(GDS: Flydubai)» (stage 10, part 31).
        regularFlight: true,
```

#### Правка `apps/api/src/suppliers/samo/samo-prices.spec.ts`

Было:

```ts
  it('keeps a link to the supplier only when it is https, and nothing of a field of another form', () => {
```

Стало:

```ts
  it('keeps whether the flight is a scheduled one, when the supplier says Y or N (stage 10, part 31)', () => {
    expect(one({ freightExternal: 'Y' }).details).toMatchObject({ regularFlight: true });
    expect(one({ freightExternal: ' n ' }).details).toMatchObject({ regularFlight: false });
    for (const unsaid of ['', 'X', 1, null, undefined]) {
      expect(one({ freightExternal: unsaid }).details).not.toHaveProperty('regularFlight');
    }
  });

  it('keeps a link to the supplier only when it is https, and nothing of a field of another form', () => {
```

#### Правка `apps/api/src/suppliers/samo/samo-offer-contents.spec.ts`

Было:

```ts
  it('reads the time of a flight and the days after the departure', () => {
```

Стало:

```ts
  it('reads the seats of the economy class on request as on request (stage 10, part 31)', () => {
    const flight = (status: string) => ({
      date: '20270126',
      name: 'KC 563',
      transportCompany: 'AIR ASTANA',
      departure: { port: 'ALA', time: '00:30' },
      arrival: { port: 'HKT', time: '09:30' },
      places: [
        { class: 'econom', status },
        { class: 'business', status: 'noplace' },
      ],
    });
    const seats = (status: string) =>
      readFlights({ direct: [flight(status)], back: [] }).there?.[0]?.seats;
    expect(seats('requestplace')).toBe('request');
    expect(seats('yesplace')).toBe('yes');
    expect(seats('noplace')).toBe('no');
    expect(seats('fewplace')).toBe('unknown');
  });

  it('reads the time of a flight and the days after the departure', () => {
```

Применение: `node $T/apply-step.mjs $P 1 1 .`, `node $T/apply-edits.mjs $P 1 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
for f in apps/api/src/search/flight-kind.spec.ts apps/api/src/suppliers/samo/samo-prices.spec.ts apps/api/src/suppliers/samo/samo-offer-contents.spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests " | head -2; done
```

Expected: `flight-kind` — файл не собирается (нет модуля); `samo-prices` и `samo-offer-contents` — падают новые и изменённые тесты.

- [ ] **Step 3: Код**

Создайте `apps/api/src/search/flight-kind.ts`:

```ts
import { readOfferRaw } from './offer-details.js';
import { hotelKeyOf } from './search-results.js';

/*
 * A charter or a scheduled flight of a tour (stage 10, part 31 — the agency, 2026-11-25: «Лучше
 * отправлять чартерные рейсы, а не регулярные»; the coordinator's reading of the names of the tours
 * of the server, the plan of the part, «Разбор названий туров»). Pure functions.
 */

export type FlightKind = 'charter' | 'regular';

/** A tour on a charter or a block of seats: «(BLOCK: SCAT)», «Soft Block», «а/к Air Astana Charter». */
export const CHARTER_TOUR = /\b(?:block|charter)\b/iu;
/** A tour on a scheduled flight: «(GDS: Flydubai)», «а/к Air Astana GDS +1», «Almaty Phuket Regular». */
export const REGULAR_TOUR = /\b(?:gds|regular)\b/iu;

/**
 * The kind of the flight of a tour: «block» or «charter» in its name — a charter; else «GDS» or
 * «Regular» — a scheduled flight; else the supplier's mark (`freightExternal` `Y`, the offer's
 * `regularFlight`) — a scheduled flight; else a charter. The name goes first: a «Soft Block» stays a
 * block, as the operator named it.
 */
export function flightKindOf(
  tour: string | undefined,
  regularFlight: boolean | undefined,
): FlightKind {
  const name = tour ?? '';
  if (CHARTER_TOUR.test(name)) return 'charter';
  if (REGULAR_TOUR.test(name)) return 'regular';
  return regularFlight === true ? 'regular' : 'charter';
}

/** Whether a stored offer (its `raw`) flies a scheduled flight. */
export function isRegularOffer(raw: unknown): boolean {
  const { tour, regularFlight } = readOfferRaw(raw);
  return flightKindOf(tour, regularFlight) === 'regular';
}

/** What dropRegularBesideCharter reads of an offer. */
interface FlightOffer {
  hotelKey?: string | null;
  supplierId: string;
  hotelExternalId: string;
  checkIn: string;
  raw: unknown;
}

/**
 * The offers without the scheduled flights of a hotel that has a charter (stage 10, part 31 — the
 * owner: a scheduled flight only when there is no charter): of a hotel (`hotelKey`; an offer
 * without one is its supplier's hotel) with an offer on a charter, its offers on a scheduled flight
 * go — over the whole window of the customer, or, `sameDate` (the dates of one hotel), on the date
 * of a charter only. A hotel of scheduled flights only keeps them. The order stays.
 */
export function dropRegularBesideCharter<T extends FlightOffer>(
  offers: readonly T[],
  sameDate = false,
): { kept: T[]; dropped: number } {
  const keyOf = (offer: T): string => {
    const hotel = offer.hotelKey ?? hotelKeyOf(offer.supplierId, offer.hotelExternalId);
    return sameDate ? `${hotel}|${offer.checkIn}` : hotel;
  };
  const regular = offers.map((offer) => isRegularOffer(offer.raw));
  const charters = new Set(offers.filter((_, at) => !regular[at]).map(keyOf));
  const kept = offers.filter((offer, at) => !regular[at] || !charters.has(keyOf(offer)));
  return { kept, dropped: offers.length - kept.length };
}
```

#### Правка `apps/api/src/suppliers/samo/samo-prices.ts`

Было:

```ts
  bron: extraFlag,
  spo: extra(z.string().trim()),
});
```

Стало:

```ts
  bron: extraFlag,
  spo: extra(z.string().trim()),
  /**
   * `Y` — the flight of the price is a scheduled one (stage 10, part 31; not in the reference: live
   * at Kompas and Crystal Bay on 2026-11-25 — `Y` on every price of the tours «… GDS», `N` on those
   * «… block», «… Charter», «Bishkek Phu Quoc»).
   */
  freightExternal: extra(z.string().trim()),
});
```

#### Правка `apps/api/src/suppliers/samo/samo-prices.ts`

Было:

```ts
  if (price.bron !== undefined) details['bookable'] = price.bron;
```

Стало:

```ts
  if (price.bron !== undefined) details['bookable'] = price.bron;
  // A scheduled flight or not (stage 10, part 31): only `Y` and `N` say it.
  const external = price.freightExternal?.toUpperCase();
  if (external === 'Y' || external === 'N') details['regularFlight'] = external === 'Y';
```

#### Правка `apps/api/src/search/offer-details.ts`

Было:

```ts
  bookable: said(z.boolean()),
});
```

Стало:

```ts
  bookable: said(z.boolean()),
  /** The flight is a scheduled one (`freightExternal`, stage 10, part 31: flight-kind.ts). */
  regularFlight: said(z.boolean()),
});
```

#### Правка `apps/api/src/suppliers/samo/samo-offer-contents.ts`

Было:

```ts
/** The status of the seats of a class (`yesplace`, `noplace`) in the common model. */
function seatsOf(status: unknown): OfferAvailability {
  switch (status) {
    case 'yesplace':
      return 'yes';
    case 'noplace':
      return 'no';
```

Стало:

```ts
/**
 * The status of the seats of a class (`yesplace`, `noplace`, `requestplace` — on request: the live
 * answer of Crystal Bay for KC 563, stage 10, part 31) in the common model.
 */
function seatsOf(status: unknown): OfferAvailability {
  switch (status) {
    case 'yesplace':
      return 'yes';
    case 'noplace':
      return 'no';
    case 'requestplace':
      return 'request';
```

Применение: `node $T/apply-step.mjs $P 1 3 .`, `node $T/apply-edits.mjs $P 1 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in apps/api/src/search/flight-kind.spec.ts apps/api/src/suppliers/samo/samo-prices.spec.ts apps/api/src/suppliers/samo/samo-offer-contents.spec.ts apps/api/src/suppliers/samo/samo-codecs.spec.ts apps/api/test/samo-adapter-search.spec.ts apps/api/src/search/offer-contents.spec.ts apps/api/src/suppliers/supplier-probe.spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |FAIL|Expected|Received" | head -6; done
```

Expected: `types-ok`; все проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec eslint && echo eslint-ok
git ls-files --others --exclude-standard -- '*.ts' | xargs pnpm exec eslint && echo eslint-new-ok
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec prettier --check
git ls-files --others --exclude-standard -- '*.ts' | xargs pnpm exec prettier --check
git add -A apps/api
git commit -m "feat(search): the mark of a scheduled flight of a price, the kind of the flight of a tour, seats on request

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`, `eslint-new-ok`; prettier — чисто.

---
### Task 2: Настройки «Поставщики по направлениям», «Дней вылета в одном запросе», новые числа поиска

**Files:**
- Modify: `packages/contracts/src/setting-lines.ts`, `packages/contracts/src/setting-lines.spec.ts`, `packages/contracts/src/settings.ts`, `packages/contracts/src/settings.spec.ts`, `packages/contracts/src/search.ts`, `apps/admin/src/i18n/ru.ts`, `apps/admin/src/settings/edit-setting-dialog.tsx`, `apps/api/test/settings-api.int-spec.ts`, `apps/api/src/catalog/catalog-jobs.ts`, `apps/api/src/catalog/catalog-jobs.spec.ts`, `apps/api/src/settings/settings.service.spec.ts` (умолчание `search.supplierConcurrency` — командой)

- [ ] **Step 1: Тесты**

#### Правка `packages/contracts/src/setting-lines.spec.ts`

Было:

```ts
  parseDirectionNames,
  parseMealWords,
} from './setting-lines.js';
```

Стало:

```ts
  parseCountrySuppliers,
  parseDirectionNames,
  parseMealWords,
} from './setting-lines.js';
```

#### Правка `packages/contracts/src/setting-lines.spec.ts`

Было:

```ts
  it('reads the names of the directions: «как у поставщика = как клиенту»', () => {
```

Стало:

```ts
  it('reads the main suppliers of the countries: «Страна: поставщик» (stage 10, part 31)', () => {
    expect(parseCountrySuppliers('Вьетнам: Crystal Bay\n Камбоджа , Лаос :Kompas ')).toEqual({
      rules: [
        { country: 'Вьетнам', supplier: 'Crystal Bay' },
        { country: 'Камбоджа', supplier: 'Kompas' },
        { country: 'Лаос', supplier: 'Kompas' },
      ],
      errors: [],
    });
    expect(
      parseCountrySuppliers(
        'Вьетнам Crystal Bay\nВьетнам:\n: Kompas\nТаиланд: Kompas\nтаиланд: Crystal Bay',
      ).errors,
    ).toEqual([
      'Строка 1: нет двоеточия — пишите «Страна: поставщик», например «Вьетнам: Crystal Bay»',
      'Строка 2: нужны страна и поставщик через двоеточие: «Страна: поставщик»',
      'Строка 3: нужны страна и поставщик через двоеточие: «Страна: поставщик»',
      'Строка 5: «таиланд» уже есть в строке 4',
    ]);
    expect(SETTINGS['search.countrySuppliers'].default).toEqual({
      main: 'Kompas',
      countries: 'Вьетнам: Crystal Bay',
    });
    expect(parsed('search.countrySuppliers', { main: '', countries: '' })).toBe(true);
    expect(parsed('search.countrySuppliers', { main: 'Kompas', countries: 'Вьетнам' })).toBe(false);
  });

  it('reads the names of the directions: «как у поставщика = как клиенту»', () => {
```

#### Правка `packages/contracts/src/settings.spec.ts`

Было:

```ts
      'search.supplierConcurrency': 2,
      'search.supplierMaxResponseMebibytes': 32,
      'search.maxRequestsPerSearch': 6,
```

Стало:

```ts
      'search.supplierConcurrency': 8,
      'search.supplierMaxResponseMebibytes': 32,
      'search.maxRequestsPerSearch': 80,
      'search.windowDays': 1,
```

#### Правка `packages/contracts/src/settings.spec.ts`

Было:

```ts
      'search.noDirectionCountries': {
        countries:
          'Казахстан, Маврикий, Сейшельские Острова, Грузия, Черногория, Греция, Шри-Ланка, Азербайджан',
      },
```

Стало:

```ts
      'search.noDirectionCountries': {
        countries:
          'Казахстан, Маврикий, Сейшельские Острова, Грузия, Черногория, Греция, Шри-Ланка, Азербайджан',
      },
      'search.countrySuppliers': { main: 'Kompas', countries: 'Вьетнам: Crystal Bay' },
```

#### Правка `packages/contracts/src/settings.spec.ts`

Было:

```ts
      'search.maxRequestsPerSearch': { kind: 'integer', min: 1, max: 30, unit: 'count' },
```

Стало:

```ts
      'search.maxRequestsPerSearch': { kind: 'integer', min: 1, max: 150, unit: 'count' },
      'search.windowDays': { kind: 'integer', min: 1, max: 31, unit: 'days' },
```

#### Правка `packages/contracts/src/settings.spec.ts`

Было:

```ts
      'search.noDirectionCountries': { kind: 'texts', fields: ['countries'], maxLength: 300 },
```

Стало:

```ts
      'search.noDirectionCountries': { kind: 'texts', fields: ['countries'], maxLength: 300 },
      'search.countrySuppliers': { kind: 'texts', fields: ['main', 'countries'], maxLength: 1000 },
```

#### Правка `apps/api/test/settings-api.int-spec.ts`

Было:

```ts
        setting: expect.objectContaining({
          value: 6,
          overridden: false,
```

Стало:

```ts
        setting: expect.objectContaining({
          value: 80,
          overridden: false,
```

Замените содержимое `apps/api/src/catalog/catalog-jobs.spec.ts`:

```ts
import type { SettingKey } from '@amin/contracts';
import type { PinoLogger } from 'nestjs-pino';
import type { Job } from 'pg-boss';
import { describe, expect, it } from 'vitest';
import type { QueueService } from '../queue/queue.module.js';
import type { CatalogSyncJob } from '../queue/queues.js';
import type { SettingsService } from '../settings/settings.service.js';
import type { SupplierState, SuppliersService } from '../suppliers/suppliers.service.js';
import type { TravelSupplier } from '../suppliers/travel-supplier.js';
import { CATALOG_SYNC_AT_A_TIME, CatalogJobs } from './catalog-jobs.js';
import type { CatalogSync } from './catalog-sync.js';

const SUPPLIER: SupplierState = {
  id: '0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b',
  code: 'kompas',
  name: 'Kompas',
  adapter: 'samo',
  envIndex: 1,
  enabled: true,
  configured: true,
};

/** A sync run by CatalogJobs whose setting of the requests at a time is `concurrency`. */
async function syncWith(concurrency: number) {
  const adapter = { capabilities: new Set(['reference', 'hotels']) } as unknown as TravelSupplier;
  const syncs: unknown[][] = [];
  const asked: SettingKey[] = [];
  const jobs = new CatalogJobs(
    {} as QueueService,
    {
      findById: () => Promise.resolve(SUPPLIER),
      adapterFor: () => adapter,
    } as unknown as SuppliersService,
    {
      sync: (...args: unknown[]) => {
        syncs.push(args);
        return Promise.resolve();
      },
    } as unknown as CatalogSync,
    {
      get: (key: SettingKey) => {
        asked.push(key);
        return Promise.resolve(concurrency);
      },
    } as unknown as SettingsService,
    { info: () => undefined, warn: () => undefined } as unknown as PinoLogger,
  );
  const { signal } = new AbortController();
  await jobs.runSync({ data: { supplierId: SUPPLIER.id }, signal } as Job<CatalogSyncJob>);
  return { adapter, syncs, asked, signal };
}

describe('CatalogJobs', () => {
  it('runs a sync with as many requests at a time as the setting allows', async () => {
    const { adapter, syncs, asked, signal } = await syncWith(1);

    expect(asked).toEqual(['search.supplierConcurrency']);
    expect(syncs).toEqual([[SUPPLIER, adapter, signal, 1]]);
  });

  it('keeps the sync of the night at two requests at a time when the search takes more (stage 10, part 31)', async () => {
    const { adapter, syncs, signal } = await syncWith(8);

    expect(CATALOG_SYNC_AT_A_TIME).toBe(2);
    expect(syncs).toEqual([[SUPPLIER, adapter, signal, 2]]);
  });
});
```

Умолчание `search.supplierConcurrency` в тестах службы настроек (`toBe(2)` — значение по умолчанию; тест с хранимым 2 не трогается — его нет):

```bash
sed -i '' "s/get('search.supplierConcurrency')).toBe(2)/get('search.supplierConcurrency')).toBe(8)/" apps/api/src/settings/settings.service.spec.ts
grep -c "toBe(8)" apps/api/src/settings/settings.service.spec.ts
```

Применение: `node $T/apply-edits.mjs $P 2 . 1`, `node $T/apply-step.mjs $P 2 1 .`, затем команда `sed`.

- [ ] **Step 2: Тесты падают**

```bash
pnpm --filter @amin/contracts build >/dev/null 2>&1; for f in packages/contracts/src/setting-lines.spec.ts packages/contracts/src/settings.spec.ts apps/api/src/catalog/catalog-jobs.spec.ts apps/api/src/settings/settings.service.spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests " | head -2; done
```

Expected: падают все четыре.

- [ ] **Step 3: Код**

#### Правка `packages/contracts/src/setting-lines.ts`

Было:

```ts
  if (names.length > DIRECTION_NAMES_MAX) errors.push(`Не больше ${DIRECTION_NAMES_MAX} пар`);
  return { names, errors };
}
```

Стало:

```ts
  if (names.length > DIRECTION_NAMES_MAX) errors.push(`Не больше ${DIRECTION_NAMES_MAX} пар`);
  return { names, errors };
}

/** A country and its main supplier (`search.countrySuppliers`, stage 10, part 31). */
export interface CountrySupplier {
  readonly country: string;
  readonly supplier: string;
}
/** The countries of the exceptions at most, and the longest name of a country or a supplier. */
export const COUNTRY_SUPPLIERS_MAX = 50;
export const COUNTRY_SUPPLIER_NAME_MAX = 60;

/**
 * The exceptions of `search.countrySuppliers` (stage 10, part 31) — a line «Страна: поставщик», the
 * countries of one supplier by commas («Камбоджа, Лаос: Kompas») — and what is wrong in them; a
 * country once (without regard to case).
 */
export function parseCountrySuppliers(text: string): {
  rules: CountrySupplier[];
  errors: string[];
} {
  const rules: CountrySupplier[] = [];
  const errors: string[] = [];
  const seen = new Map<string, number>();
  for (const { line, at } of textLines(text)) {
    const fail = (why: string) => errors.push(`Строка ${at}: ${why}`);
    const colon = line.indexOf(':');
    if (colon < 0) {
      fail('нет двоеточия — пишите «Страна: поставщик», например «Вьетнам: Crystal Bay»');
      continue;
    }
    const supplier = line.slice(colon + 1).trim();
    const countries = line
      .slice(0, colon)
      .split(',')
      .map((one) => one.trim());
    if (supplier === '' || countries.some((one) => one === '')) {
      fail('нужны страна и поставщик через двоеточие: «Страна: поставщик»');
      continue;
    }
    if ([supplier, ...countries].some((one) => one.length > COUNTRY_SUPPLIER_NAME_MAX)) {
      fail(`название длиннее ${COUNTRY_SUPPLIER_NAME_MAX} символов`);
      continue;
    }
    for (const country of countries) {
      const key = country.toLowerCase();
      const before = seen.get(key);
      if (before !== undefined) {
        fail(`«${country}» уже есть в строке ${before}`);
        continue;
      }
      seen.set(key, at);
      rules.push({ country, supplier });
    }
  }
  if (rules.length > COUNTRY_SUPPLIERS_MAX) errors.push(`Не больше ${COUNTRY_SUPPLIERS_MAX} стран`);
  return { rules, errors };
}
```

#### Правка `packages/contracts/src/settings.ts`

Было:

```ts
import { handoffCaseErrors, parseDirectionNames, parseMealWords } from './setting-lines.js';
```

Стало:

```ts
import {
  COUNTRY_SUPPLIER_NAME_MAX,
  handoffCaseErrors,
  parseCountrySuppliers,
  parseDirectionNames,
  parseMealWords,
} from './setting-lines.js';
```

#### Правка `packages/contracts/src/settings.ts`

Было:

```ts
/**
 * The agency's notes on the seasons and the flights of the directions (stage 9, part 1): one field,
```

Стало:

```ts
/**
 * The main supplier of the AI's search of each country (stage 10, part 31 — the agency, 2026-11-25:
 * «Тайланд компас», «Кристал только по Вьетнаму больше»): `main` — of every country (a supplier's
 * name or code; empty — every supplier switched on, as before), `countries` — the exceptions, a line
 * «Страна: поставщик» (parseCountrySuppliers). The others are asked only when the main one has no
 * offer at all; a supplier switched off or unknown — every supplier, as before.
 */
export const COUNTRY_SUPPLIERS_FIELDS = ['main', 'countries'] as const;
export type CountrySuppliers = Readonly<Record<(typeof COUNTRY_SUPPLIERS_FIELDS)[number], string>>;
/** The longest text of the exceptions. */
export const COUNTRY_SUPPLIERS_TEXT_MAX = 1_000;

function countrySuppliersSetting(group: SettingGroup): SettingDefinition<CountrySuppliers> {
  return {
    group,
    schema: z.object({
      main: z.string().trim().max(COUNTRY_SUPPLIER_NAME_MAX),
      countries: z
        .string()
        .trim()
        .max(COUNTRY_SUPPLIERS_TEXT_MAX)
        .superRefine((text, context) => {
          for (const message of parseCountrySuppliers(text).errors) {
            context.addIssue({ code: 'custom', message, params: { shown: true } });
          }
        }),
    }),
    // The owner's decision of 2026-11-25: Kompas for every country, Crystal Bay for Vietnam.
    default: Object.freeze({ main: 'Kompas', countries: 'Вьетнам: Crystal Bay' }),
    input: {
      kind: 'texts',
      fields: [...COUNTRY_SUPPLIERS_FIELDS],
      maxLength: COUNTRY_SUPPLIERS_TEXT_MAX,
    },
  };
}

/**
 * The agency's notes on the seasons and the flights of the directions (stage 9, part 1): one field,
```

#### Правка `packages/contracts/src/settings.ts`

Было:

```ts
  /** Requests to one supplier at a time, per process (web and worker each). */
  'search.supplierConcurrency': integerSetting('search', { min: 1, max: 10, unit: 'count' }, 2),
```

Стало:

```ts
  /**
   * Requests to one supplier at a time, per process (web and worker each). Stage 10, part 31: 8 —
   * the AI's search asks a request a day of departure (`search.windowDays`); 31 of them at Kompas,
   * 8 at a time, took 9.9 s on 2026-11-25 (2 at a time would take about 32 s).
   */
  'search.supplierConcurrency': integerSetting('search', { min: 1, max: 10, unit: 'count' }, 8),
```

#### Правка `packages/contracts/src/settings.ts`

Было:

```ts
  /** Requests to suppliers one search may make (date windows of every supplier together). */
  'search.maxRequestsPerSearch': integerSetting('search', { min: 1, max: 30, unit: 'count' }, 6),
```

Стало:

```ts
  /**
   * Requests to suppliers one search may make (date windows of every supplier together). Stage 10,
   * part 31: 80 — a month at the main supplier a day a request (31) and its agency's hotels (5), the
   * same once more when another supplier is asked after it, the rest for the repeats and the flights.
   */
  'search.maxRequestsPerSearch': integerSetting('search', { min: 1, max: 150, unit: 'count' }, 80),
  /**
   * The days of departure one request of the AI's search asks (stage 10, part 31): a supplier
   * answers with the prices of the first days of a wider window only (Kompas, 2026-11-25: of 17–31
   * January only the 17th and the 18th); 1 — every date a request of its own, while the limit of
   * requests allows. The panel's search keeps its windows of a week.
   */
  'search.windowDays': integerSetting('search', { min: 1, max: 31, unit: 'days' }, 1),
```

#### Правка `packages/contracts/src/settings.ts`

Было:

```ts
  'search.noDirectionCountries': noDirectionCountriesSetting('search'),
```

Стало:

```ts
  'search.noDirectionCountries': noDirectionCountriesSetting('search'),
  /** The main supplier of each country of the AI's search (stage 10, part 31). */
  'search.countrySuppliers': countrySuppliersSetting('search'),
```

#### Правка `packages/contracts/src/search.ts`

Было:

```ts
 * of the request are in its catalog; `request_cap` — the limit of requests per search was smaller
 * than the number of suppliers.
 */
export const SEARCH_SKIP_REASONS = ['resorts', 'meals', 'request_cap'] as const;
```

Стало:

```ts
 * of the request are in its catalog; `request_cap` — the limit of requests per search was smaller
 * than the number of suppliers; `other_supplier` — the AI's search: the main supplier of the
 * country (`search.countrySuppliers`, stage 10, part 31) has offers, the others are not asked.
 */
export const SEARCH_SKIP_REASONS = ['resorts', 'meals', 'request_cap', 'other_supplier'] as const;
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
        maxRequestsPerSearch: {
          label: 'Запросов к поставщикам на один поиск',
          hint: 'Широкий диапазон дат делится на окна; запросов у всех поставщиков вместе — не больше этого числа.',
        },
```

Стало:

```ts
        maxRequestsPerSearch: {
          label: 'Запросов к поставщикам на один поиск',
          hint: 'Широкий диапазон дат делится на окна; запросов у всех поставщиков вместе — не больше этого числа. Поиск AI спрашивает каждую дату вылета отдельно (настройка ниже): на месяц у одного поставщика нужно около 36 запросов.',
        },
        windowDays: {
          label: 'Дней вылета в одном запросе к поставщику',
          hint: 'Сколько дат вылета поиск AI спрашивает у поставщика одним запросом. Поставщик отвечает на широкое окно ценами только первых дней (у Kompas по Таиланду — одного-двух), поэтому по умолчанию 1: каждая дата отдельно, пока хватает запросов на поиск. Поиск менеджера в админке — окнами по неделе, как раньше.',
        },
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
        noDirectionCountries: {
          label: 'Страны без вопроса о направлении',
```

Стало:

```ts
        countrySuppliers: {
          label: 'Поставщики по направлениям',
          hint: 'У какого поставщика AI ищет туры по стране. Основной — для всех стран (название, как в «Поставщиках», например Kompas); исключения — строка на страну: «Страна: поставщик», например «Вьетнам: Crystal Bay»; страна пишется, как в каталоге, по-русски («Вьетнам», не Vietnam). Другие поставщики спрашиваются, только когда у основного на запрос клиента нет ни одного варианта. Основной выключен или не продаёт направление — ищем у всех включённых. Пусто — у всех включённых, как раньше. Поиск менеджера в админке — у всех.',
        },
        noDirectionCountries: {
          label: 'Страны без вопроса о направлении',
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
      noDirectionCountries: {
        countries: 'Страны через запятую',
      },
```

Стало:

```ts
      noDirectionCountries: {
        countries: 'Страны через запятую',
      },
      countrySuppliers: {
        main: 'Основной поставщик (пусто — все включённые)',
        countries: 'Исключения, по одному в строке: «Страна: поставщик»',
      },
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
      request_cap: 'не хватило предела запросов на поиск',
```

Стало:

```ts
      request_cap: 'не хватило предела запросов на поиск',
      other_supplier: 'у основного поставщика направления есть варианты',
```

#### Правка `apps/admin/src/settings/edit-setting-dialog.tsx`

Было:

```ts
  'search.defaultMeals': 5,
```

Стало:

```ts
  'search.defaultMeals': 5,
  // Stage 10, part 31.
  'search.countrySuppliers': 4,
```

#### Правка `apps/admin/src/settings/edit-setting-dialog.tsx`

Было:

```ts
    case 'search.noDirectionCountries:countries':
      return t('settings.edit.noDirectionCountries.countries');
```

Стало:

```ts
    case 'search.noDirectionCountries:countries':
      return t('settings.edit.noDirectionCountries.countries');
    case 'search.countrySuppliers:main':
      return t('settings.edit.countrySuppliers.main');
    case 'search.countrySuppliers:countries':
      return t('settings.edit.countrySuppliers.countries');
```

#### Правка `apps/api/src/catalog/catalog-jobs.ts`

Было:

```ts
    const requestsAtATime = await this.settings.get('search.supplierConcurrency');
```

Стало:

```ts
    // Stage 10, part 31: the search takes more at a time now; the night's sync keeps its two.
    const requestsAtATime = Math.min(
      await this.settings.get('search.supplierConcurrency'),
      CATALOG_SYNC_AT_A_TIME,
    );
```

#### Правка `apps/api/src/catalog/catalog-jobs.ts`

Было:

```ts
import { CatalogSync, isRetryableSyncFailure } from './catalog-sync.js';
```

Стало:

```ts
import { CatalogSync, isRetryableSyncFailure } from './catalog-sync.js';

/**
 * The requests of a sync of the catalog at a time at most (stage 10, part 31): the default of
 * `search.supplierConcurrency` before it rose to 8 for the search — the night's sync unchanged.
 */
export const CATALOG_SYNC_AT_A_TIME = 2;
```

Применение: `node $T/apply-edits.mjs $P 2 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/contracts build >/dev/null && pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
pnpm --filter @amin/admin exec tsc --noEmit -p tsconfig.json && echo admin-types-ok
for f in packages/contracts/src/setting-lines.spec.ts packages/contracts/src/settings.spec.ts packages/contracts/src/settings-api.spec.ts packages/contracts/src/search.spec.ts apps/api/src/catalog/catalog-jobs.spec.ts apps/api/src/settings/settings.service.spec.ts apps/api/src/suppliers/suppliers.service.spec.ts apps/admin/src/settings/setting-text.spec.ts apps/admin/src/search/search-text.spec.ts apps/api/test/settings-api.int-spec.ts apps/api/test/supplier-limits.int-spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |FAIL|Expected|Received|No test files" | head -6; done
```

Expected: `types-ok`, `admin-types-ok`; все проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
git diff --name-only HEAD -- '*.ts' '*.tsx' | xargs pnpm exec eslint && echo eslint-ok
git diff --name-only HEAD -- '*.ts' '*.tsx' | xargs pnpm exec prettier --check
git add -A apps packages
git commit -m "feat(settings): the main supplier of a country, the days of a request, more requests at a time

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---
### Task 3: План запросов — день на запрос, окна праздника по дням, недели отелей турфирмы

**Files:**
- Modify: `apps/api/src/search/search-plan.ts`, `apps/api/src/search/search-plan.spec.ts`

- [ ] **Step 1: Тесты**

#### Правка `apps/api/src/search/search-plan.spec.ts`

Было:

```ts
import {
  addDays,
  canSpanNewYear,
```

Стало:

```ts
import {
  addDays,
  AGENCY_WINDOW_DAYS,
  agencyGroups,
  canSpanNewYear,
```

#### Правка `apps/api/src/search/search-plan.spec.ts`

Было:

```ts
  spansNewYear,
  splitDates,
} from './search-plan.js';
```

Стало:

```ts
  spansNewYear,
  splitDates,
  splitWindows,
  WINDOWS_PER_SLOT,
} from './search-plan.js';
```

#### Правка `apps/api/src/search/search-plan.spec.ts`

Было:

```ts
  it('asks nobody without suppliers', () => {
    expect(planRequests(week, 0, 6, 10)).toEqual({ windows: 0, suppliers: 0, spare: 6 });
  });
});
```

Стало:

```ts
  it('asks nobody without suppliers', () => {
    expect(planRequests(week, 0, 6, 10)).toEqual({ windows: 0, suppliers: 0, spare: 6 });
  });

  it('asks the AI a request a day while the limit and the slots allow (stage 10, part 31)', () => {
    const january = { from: '2027-01-01', to: '2027-01-31' };
    expect(WINDOWS_PER_SLOT).toBe(4);
    // The defaults: 80 requests, 8 at a time, a day a request — every day of the month.
    expect(planRequests(january, 1, 80, 8, 1, WINDOWS_PER_SLOT)).toEqual({
      windows: 31,
      suppliers: 1,
      spare: 49,
    });
    expect(planRequests(january, 2, 80, 8, 1, WINDOWS_PER_SLOT)).toEqual({
      windows: 31,
      suppliers: 2,
      spare: 18,
    });
    // Fewer slots or requests: longer windows, never a queue longer than four a slot.
    expect(planRequests(january, 1, 80, 2, 1, WINDOWS_PER_SLOT).windows).toBe(8);
    expect(planRequests(january, 2, 30, 8, 1, WINDOWS_PER_SLOT).windows).toBe(15);
    // Two days a request: 16 windows.
    expect(planRequests(january, 1, 80, 8, 2, WINDOWS_PER_SLOT).windows).toBe(16);
    // The panel's windows of a week, as before.
    expect(planRequests(january, 1, 80, 8)).toEqual({ windows: 5, suppliers: 1, spare: 75 });
  });
});

describe('splitWindows (stage 10, part 31)', () => {
  const eve = { from: '2026-12-24', to: '2026-12-31' };
  const before = { from: '2026-12-20', to: '2026-12-23' };

  it('splits each window into windows of the days asked while there is room', () => {
    expect(splitWindows([eve], 1, 32)).toHaveLength(8);
    expect(splitWindows([eve], 1, 32)[7]).toEqual({ from: '2026-12-31', to: '2026-12-31' });
    expect(splitWindows([before, eve], 3, 32)).toEqual([
      { from: '2026-12-20', to: '2026-12-21' },
      { from: '2026-12-22', to: '2026-12-23' },
      { from: '2026-12-24', to: '2026-12-26' },
      { from: '2026-12-27', to: '2026-12-29' },
      { from: '2026-12-30', to: '2026-12-31' },
    ]);
  });

  it('shares the room by the days of the windows when it is short, each window one at least', () => {
    expect(splitWindows([eve], 1, 4)).toEqual([
      { from: '2026-12-24', to: '2026-12-25' },
      { from: '2026-12-26', to: '2026-12-27' },
      { from: '2026-12-28', to: '2026-12-29' },
      { from: '2026-12-30', to: '2026-12-31' },
    ]);
    const shared = splitWindows([before, eve], 1, 6);
    expect(shared).toHaveLength(6);
    expect(shared.filter((one) => one.to <= before.to)).toHaveLength(2);
    expect(splitWindows([before, eve], 1, 1)).toEqual([before, eve]);
  });
});

describe('agencyGroups (stage 10, part 31)', () => {
  const day = (date: string) => ({ from: date, to: date });

  it('groups the days that follow each other into weeks', () => {
    expect(AGENCY_WINDOW_DAYS).toBe(7);
    const days = Array.from({ length: 10 }, (_, at) => day(addDays('2027-01-01', at)));
    expect(agencyGroups(days)).toEqual([days.slice(0, 7), days.slice(7)]);
  });

  it('keeps a window of a week or longer, and a window after a gap, a group of its own', () => {
    const weeks = [
      { from: '2027-01-01', to: '2027-01-08' },
      { from: '2027-01-09', to: '2027-01-15' },
    ];
    expect(agencyGroups(weeks)).toEqual([[weeks[0]], [weeks[1]]]);
    expect(agencyGroups([day('2027-01-01'), day('2027-01-03')])).toEqual([
      [day('2027-01-01')],
      [day('2027-01-03')],
    ]);
    expect(agencyGroups([])).toEqual([]);
  });
});
```

Применение: `node $T/apply-edits.mjs $P 3 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/src/search/search-plan.spec.ts 2>&1 | grep -E "Test Files |Tests " | head -2
```

Expected: файл падает (нет `splitWindows`, `agencyGroups`, `WINDOWS_PER_SLOT`, `AGENCY_WINDOW_DAYS`).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/search/search-plan.ts`

Было:

```ts
export const SEARCH_WINDOW_DAYS = 7;
```

Стало:

```ts
export const SEARCH_WINDOW_DAYS = 7;

/**
 * The windows of the AI's search a slot of a supplier serves one after another at most (stage 10,
 * part 31): a request waiting for a slot spends its own time limit (`search.supplierTimeoutSeconds`,
 * 15 s) waiting. Measured at Kompas on 2026-11-25: 31 requests of one day, 8 at a time, in 9.9 s,
 * each 1.2–5.4 s — four a slot end within the limit.
 */
export const WINDOWS_PER_SLOT = 4;

/**
 * The days of departure of one request of the agency's hotels of the AI's search at most (stage 10,
 * part 31: agencyGroups): 77 hotels of Thailand at Kompas over a month answered for 9 days (a
 * supplier answers with the first days of a window only), so a week of them fits.
 */
export const AGENCY_WINDOW_DAYS = 7;
```

#### Правка `apps/api/src/search/search-plan.ts`

Было:

```ts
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
```

Стало:

```ts
/**
 * Shares the limit of requests per search (`search.maxRequestsPerSearch`) among the suppliers: as
 * many windows of `windowDays` days (a week; the AI's search — `search.windowDays`, stage 10, part
 * 31) as the dates need, but no more than an equal share allows and no more than a supplier serves
 * in time (`concurrency`, `search.supplierConcurrency`, times `perSlot`: a window waiting for a slot
 * spends its own time limit waiting, so it would run out of time behind the others — the panel's
 * search waits for none, the AI's for WINDOWS_PER_SLOT a slot); windows then get longer. Whatever is
 * left over pays for repeats over a narrower range. A limit smaller than the number of suppliers
 * asks the first ones, one request each.
 */
export function planRequests(
  range: DateWindow,
  suppliers: number,
  limit: number,
  concurrency: number,
  windowDays = SEARCH_WINDOW_DAYS,
  perSlot = 1,
): RequestPlan {
  if (suppliers === 0) return { windows: 0, suppliers: 0, spare: limit };
  if (limit < suppliers) return { windows: 1, suppliers: limit, spare: 0 };
  const wanted = Math.ceil((daysBetween(range.from, range.to) + 1) / Math.max(1, windowDays));
  const windows = Math.max(
    1,
    Math.min(wanted, Math.floor(limit / suppliers), concurrency * Math.max(1, perSlot)),
  );
  return { windows, suppliers, spare: limit - windows * suppliers };
}

/**
 * The windows of an occasion (occasionWindows) of the AI's search split into windows of
 * `windowDays` days (stage 10, part 31: a supplier answers a wide window with its first days only),
 * `max` windows at most: when they need more, each window gets a share of `max` by its days (one at
 * least), split evenly (splitDates). In date order, as the windows given.
 */
export function splitWindows(
  windows: readonly DateWindow[],
  windowDays: number,
  max: number,
): DateWindow[] {
  const lengths = windows.map((window) => daysBetween(window.from, window.to) + 1);
  const wanted = lengths.map((days) => Math.ceil(days / Math.max(1, windowDays)));
  const total = lengths.reduce((sum, days) => sum + days, 0);
  const room = Math.max(max, windows.length);
  const pieces =
    wanted.reduce((sum, count) => sum + count, 0) <= room
      ? wanted
      : lengths.map((days, at) =>
          Math.max(1, Math.min(wanted[at]!, Math.floor((room * days) / total))),
        );
  return windows.flatMap((window, at) => splitDates(window, pieces[at]!));
}

/**
 * The windows of the dates in groups of the request of the agency's hotels (stage 10, part 31):
 * windows that follow each other, from the first day of a group to the last no longer than `days`
 * (AGENCY_WINDOW_DAYS); a window as long or longer, or after a gap, starts a group of its own. In
 * the order given.
 */
export function agencyGroups(
  windows: readonly DateWindow[],
  days = AGENCY_WINDOW_DAYS,
): DateWindow[][] {
  const groups: DateWindow[][] = [];
  for (const window of windows) {
    const group = groups.at(-1);
    const last = group?.at(-1);
    if (
      group !== undefined &&
      last !== undefined &&
      addDays(last.to, 1) === window.from &&
      daysBetween(group[0]!.from, window.to) + 1 <= days
    ) {
      group.push(window);
    } else {
      groups.push([window]);
    }
  }
  return groups;
}
```

Применение: `node $T/apply-edits.mjs $P 3 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
pnpm exec vitest run apps/api/src/search/search-plan.spec.ts 2>&1 | grep -E "Test Files |Tests |FAIL|Expected|Received" | head -6
```

Expected: `types-ok`; `search-plan.spec` проходит.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec eslint && echo eslint-ok
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec prettier --check
git add -A apps/api
git commit -m "feat(search): a request a day of the AI's search, the windows of an occasion by days, weeks of the agency's hotels

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---
### Task 4: Поиск AI — каждый день окна, сначала основной поставщик страны, чартер раньше регулярного

**Files:**
- Create: `apps/api/src/search/country-suppliers.ts`, `apps/api/src/search/country-suppliers.spec.ts`, `apps/api/test/search-days-suppliers.int-spec.ts`
- Modify: `apps/api/src/search/search.service.ts`; `apps/api/test/search.int-spec.ts`, `apps/api/test/search-agency.int-spec.ts`, `apps/api/test/search-scope.int-spec.ts`, `apps/api/test/ai-tools.int-spec.ts` — их настройки задают прежние окна по неделе и всех поставщиков (`search.windowDays` 7, `search.countrySuppliers` пусто): тесты написаны под них

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/search/country-suppliers.spec.ts`:

```ts
import { SETTINGS } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { isSupplierNamed, mainSupplierOf } from './country-suppliers.js';

describe('the main supplier of a country (stage 10, part 31)', () => {
  const rule = SETTINGS['search.countrySuppliers'].default;

  it('is Kompas for every country but Vietnam, Crystal Bay for Vietnam, by default', () => {
    expect(mainSupplierOf(rule, 'Таиланд')).toBe('Kompas');
    expect(mainSupplierOf(rule, 'Турция')).toBe('Kompas');
    expect(mainSupplierOf(rule, 'Вьетнам')).toBe('Crystal Bay');
    expect(mainSupplierOf(rule, ' вьетнам ')).toBe('Crystal Bay');
  });

  it('is none when the setting names none', () => {
    expect(mainSupplierOf({ main: '', countries: '' }, 'Таиланд')).toBeUndefined();
    expect(
      mainSupplierOf({ main: ' ', countries: 'Вьетнам: Crystal Bay' }, 'Таиланд'),
    ).toBeUndefined();
    expect(mainSupplierOf({ main: '', countries: 'Вьетнам: Crystal Bay' }, 'Вьетнам')).toBe(
      'Crystal Bay',
    );
  });

  it('knows a supplier by its name or its code, without regard to case and spaces', () => {
    const crystal = { code: 'crystalbay', name: 'Crystal Bay' };
    expect(isSupplierNamed(crystal, 'Crystal Bay')).toBe(true);
    expect(isSupplierNamed(crystal, 'crystal bay')).toBe(true);
    expect(isSupplierNamed(crystal, 'CrystalBay')).toBe(true);
    expect(isSupplierNamed(crystal, 'crystalbay')).toBe(true);
    expect(isSupplierNamed(crystal, 'Kompas')).toBe(false);
    expect(isSupplierNamed(crystal, ' ')).toBe(false);
    expect(isSupplierNamed({ code: 'kompas', name: 'Kompas' }, 'KOMPAS')).toBe(true);
  });
});
```

Создайте `apps/api/test/search-days-suppliers.int-spec.ts`:

```ts
import type { CountrySuppliers, KgsRates, SearchQuery } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { asc, eq, inArray } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import {
  offers,
  priorityHotels,
  searches,
  settings,
  supplierHotels,
  supplierResorts,
  suppliers,
} from '../src/db/schema.js';
import { HotelLinks } from '../src/hotels/hotel-links.js';
import { HotelMatches } from '../src/hotels/hotel-matches.js';
import { KompasPages } from '../src/hotels/kompas-pages.js';
import { PriorityHotels } from '../src/priority-hotels/priority-hotels.js';
import { NO_STUDY } from '../src/search/offer-study.js';
import { addDays } from '../src/search/search-plan.js';
import { SearchCatalog } from '../src/search/search-catalog.js';
import { SearchStore } from '../src/search/search-store.js';
import {
  type AiSearchResults,
  type SearchLogger,
  type SearchOptions,
  SearchService,
} from '../src/search/search.service.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { SuppliersService } from '../src/suppliers/suppliers.service.js';
import { createTestApp } from './support/create-test-app.js';
import { FakeSamoServer, type FakeSamoRequest } from './support/fake-samo-server.js';
import {
  clearSearchCatalog,
  daysFromToday,
  pricesAnswer,
  type ScriptedPrice,
  type SearchSuppliers,
  seedSearchCatalog,
} from './support/search-catalog.js';

const KOMPAS_TOKEN = 'fake-samo-token-days-kompas';
const CRYSTAL_TOKEN = 'fake-samo-token-days-crystal';

/** The settings a search reads, unless a test says otherwise; no cache; the rest — their defaults. */
interface SearchSettings {
  'search.cacheMinutes': number;
  'search.maxRequestsPerSearch': number;
  'search.supplierConcurrency': number;
  'search.priorityPlaces': number;
  'search.studyHotels': number;
  'business.kgsRates': KgsRates;
  'search.countrySuppliers'?: CountrySuppliers;
  'search.windowDays'?: number;
}
const DEFAULTS: SearchSettings = {
  'search.cacheMinutes': 0,
  'search.maxRequestsPerSearch': 80,
  'search.supplierConcurrency': 8,
  'search.priorityPlaces': 20,
  'search.studyHotels': 0,
  'business.kgsRates': { USD: 87.5 },
};

const KOMPAS_HOTELS: ScriptedPrice[] = [
  { hotelKey: '1001', hotel: 'Kompas Five', price: 900, star: '*****' },
  { hotelKey: '1002', hotel: 'Kompas Four', price: 700, star: '****' },
];
const CRYSTAL_HOTELS: ScriptedPrice[] = [
  { hotelKey: '2001', hotel: 'Crystal Four', price: 800, star: '4*' },
];
/** An agency's hotel of Kompas, dearer than its page: asked apart, by id. */
const WEEK_PALACE: ScriptedPrice = {
  hotelKey: '1070',
  hotel: 'Kompas Week Palace',
  price: 2_500,
  star: '*****',
};

/**
 * The AI's search of stage 10, part 31: a request a day of departure (`search.windowDays`), the
 * agency's hotels once a week, the main supplier of the country first (`search.countrySuppliers`),
 * a charter before a scheduled flight.
 */
describe('the AI’s search by days, by the main supplier, charters first (stage 10, part 31)', () => {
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

  const serviceWith = (settings: Partial<SearchSettings> = {}) => {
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
      5_000,
      app.get(HotelMatches),
      app.get(KompasPages),
      app.get(HotelLinks),
      app.get(PriorityHotels),
      NO_STUDY,
    );
  };
  /** A request of its own dates for each test: `days` of departure from `from` days ahead. */
  const queryOn = (from: number, days: number): SearchQuery => ({
    departure: 'Бишкек',
    country: 'Турция',
    resorts: [],
    checkIn: { from: daysFromToday(from), to: daysFromToday(from + days - 1) },
    nights: { from: 7, to: 7 },
    adults: 2,
    childrenAges: [],
    meals: [],
    stars: [],
  });
  const search = async (
    query: SearchQuery,
    settings: Partial<SearchSettings> = {},
    options: SearchOptions = { forAi: true, pageSize: 5 },
  ): Promise<AiSearchResults> => {
    const found = await serviceWith(settings).search(query, options);
    if (found.kind !== 'results') throw new Error(`expected results, got ${found.kind}`);
    searchIds.push(found.searchId);
    return found;
  };
  const priceRequests = (fake: FakeSamoServer): FakeSamoRequest[] =>
    fake.requests.filter((request) => request.action === 'SearchTour_PRICES');
  const datesOf = (requests: FakeSamoRequest[]) =>
    requests.map((request) => [request.params['CHECKIN_BEG'], request.params['CHECKIN_END']]);
  const samo = (day: string) => day.replaceAll('-', '');
  /** The offers a search stored: supplier, hotel, date, by rank. */
  const stored = async (searchId: string) =>
    (
      await db
        .select({ supplierId: offers.supplierId, hotel: offers.hotelName, checkIn: offers.checkIn })
        .from(offers)
        .where(eq(offers.searchId, searchId))
        .orderBy(asc(offers.rank))
    ).map((row) => ({
      supplier: row.supplierId === ids.kompas ? 'kompas' : 'crystalbay',
      hotel: row.hotel,
      checkIn: row.checkIn,
    }));
  const answerAll = () => {
    kompasFake.reply('SearchTour_PRICES', (params) => {
      const asked = params['HOTELS']?.split(',');
      return pricesAnswer(
        params,
        asked === undefined ? KOMPAS_HOTELS : asked.includes('1070') ? [WEEK_PALACE] : [],
      );
    });
    crystalFake.reply('SearchTour_PRICES', (params) => pricesAnswer(params, CRYSTAL_HOTELS));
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
    await db.insert(supplierHotels).values({
      supplierId: ids.kompas,
      externalId: '1070',
      countryExternalId: '6',
      resortExternalId: '50',
      name: 'Kompas Week Palace',
      stars: '*****',
      starGroupKeys: ['5'],
    });
    await db.insert(priorityHotels).values({ country: 'Турция', name: 'Kompas Week Palace' });
    answerAll();
  });

  afterEach(() => {
    kompasFake.reset();
    crystalFake.reset();
    lines.length = 0;
    answerAll();
  });

  afterAll(async () => {
    await db.delete(priorityHotels).where(eq(priorityHotels.name, 'Kompas Week Palace'));
    if (searchIds.length > 0) await db.delete(searches).where(inArray(searches.id, searchIds));
    await clearSearchCatalog(db, ids);
    await app.close();
    await kompasFake.close();
    await crystalFake.close();
  });

  it('asks a request a day of the window, the agency’s hotels once a week; the panel a week a request', async () => {
    const query = queryOn(60, 10);
    const found = await search(query);

    const days = Array.from({ length: 10 }, (_, at) => samo(addDays(query.checkIn.from, at)));
    const kompas = priceRequests(kompasFake);
    const plain = kompas.filter((request) => request.params['HOTELS'] === undefined);
    expect(datesOf(plain).sort()).toEqual(days.map((day) => [day, day]));
    // The agency's hotels: the first seven days, then the last three — once their days answered.
    const agency = kompas.filter((request) => request.params['HOTELS'] !== undefined);
    expect(datesOf(agency).sort()).toEqual([
      [days[0], days[6]],
      [days[7], days[9]],
    ]);
    // Every date of the window is in the search, the agency's hotel among the offers.
    const offersStored = await stored(found.searchId);
    expect(new Set(offersStored.map((offer) => offer.checkIn)).size).toBe(10);
    expect(offersStored.map((offer) => offer.hotel)).toContain('Kompas Week Palace');
    expect(found.suppliers[0]).toMatchObject({ supplier: 'kompas', outcome: 'ok', requests: 12 });

    kompasFake.reset();
    answerAll();
    await search(queryOn(80, 10), {}, { pageSize: 5 });
    // The panel's search: two windows of a week or so at each supplier, as before.
    expect(priceRequests(kompasFake)).toHaveLength(2);
    expect(priceRequests(crystalFake)).toHaveLength(2);
  });

  it('keeps the old bounds of the manager’s search of a month: two windows at each supplier', async () => {
    await search(queryOn(200, 30), {}, { pageSize: 5 });

    expect(priceRequests(kompasFake)).toHaveLength(2);
    expect(priceRequests(crystalFake)).toHaveLength(2);
  });

  it('asks the main supplier of the country only while it has offers, partial or not', async () => {
    const found = await search(queryOn(100, 2));

    expect(priceRequests(crystalFake)).toEqual([]);
    expect(found.partial).toBe(false);
    expect(found.suppliers).toEqual([
      expect.objectContaining({ supplier: 'kompas', outcome: 'ok', requests: 3 }),
      expect.objectContaining({
        supplier: 'crystalbay',
        outcome: 'not_searched',
        requests: 0,
        skipReason: 'other_supplier',
      }),
    ]);
    expect(new Set((await stored(found.searchId)).map((offer) => offer.supplier))).toEqual(
      new Set(['kompas']),
    );

    kompasFake.reset();
    answerAll();
    // The exception of the country: Crystal Bay for Turkey, Kompas not asked.
    const other = await search(queryOn(103, 2), {
      'search.countrySuppliers': { main: 'Kompas', countries: 'Турция: Crystal Bay' },
    });
    expect(priceRequests(kompasFake)).toEqual([]);
    expect(other.suppliers[0]).toMatchObject({ supplier: 'kompas', skipReason: 'other_supplier' });
    expect(new Set((await stored(other.searchId)).map((offer) => offer.supplier))).toEqual(
      new Set(['crystalbay']),
    );
  });

  it('asks the others when the main supplier has no offer, or fails', async () => {
    kompasFake.reply('SearchTour_PRICES', (params) => pricesAnswer(params, []));
    const none = await search(queryOn(110, 2));
    expect(priceRequests(crystalFake)).toHaveLength(2);
    expect(none.partial).toBe(false);
    expect(new Set((await stored(none.searchId)).map((offer) => offer.supplier))).toEqual(
      new Set(['crystalbay']),
    );

    kompasFake.reset();
    crystalFake.reset();
    answerAll();
    kompasFake.reply('SearchTour_PRICES', { status: 500 });
    const failed = await search(queryOn(113, 2));
    expect(priceRequests(crystalFake)).toHaveLength(2);
    expect(failed.partial).toBe(true);
    expect(failed.suppliers[0]).toMatchObject({ supplier: 'kompas', outcome: 'failed' });
    expect(new Set((await stored(failed.searchId)).map((offer) => offer.supplier))).toEqual(
      new Set(['crystalbay']),
    );
  });

  it('asks the others when the main supplier has offers only outside the direction asked', async () => {
    // Kompas answers in Antalya (`50`); the customer chose Kemer (`51`, Kompas's own).
    await search(queryOn(120, 1), {}, { forAi: true, pageSize: 5, direction: 'Кемер' });

    const plain = priceRequests(kompasFake).filter((one) => one.params['HOTELS'] === undefined);
    expect(plain).toHaveLength(1);
    expect(priceRequests(crystalFake)).toHaveLength(1);
  });

  it('asks the others when the main supplier has no town of the direction asked at all', async () => {
    // A town of Crystal Bay's catalog only: Kompas has no offer of it, whatever it answers.
    await db.insert(supplierResorts).values({
      supplierId: ids.crystalbay,
      externalId: '501',
      countryExternalId: '60',
      name: 'Белек',
    });
    const found = await search(
      queryOn(125, 1),
      {},
      { forAi: true, pageSize: 5, direction: 'Белек' },
    );

    expect(priceRequests(crystalFake)).toHaveLength(1);
    expect(new Set((await stored(found.searchId)).map((offer) => offer.supplier))).toContain(
      'crystalbay',
    );
  });

  it('keeps the queue of a supplier for one search by days at a time: the wait is no part of the limit', async () => {
    // A request of a supplier has 3 s, the wait for a free slot (8 of them in the process) included;
    // each answer takes 1.2 s: two months asked at once would eat each other's time.
    await db
      .insert(settings)
      .values({ key: 'search.supplierTimeoutSeconds', value: 3 })
      .onConflictDoUpdate({ target: settings.key, set: { value: 3 } });
    app.get(SettingsService).invalidate();
    try {
      kompasFake.reply('SearchTour_PRICES', (params) => {
        const asked = params['HOTELS']?.split(',');
        return {
          ...pricesAnswer(
            params,
            asked === undefined ? KOMPAS_HOTELS : asked.includes('1070') ? [WEEK_PALACE] : [],
          ),
          delayMs: 1_200,
        };
      });
      const service = serviceWith();
      const run = async (from: number) => {
        const found = await service.search(queryOn(from, 14), { forAi: true, pageSize: 5 });
        if (found.kind !== 'results') throw new Error(`expected results, got ${found.kind}`);
        searchIds.push(found.searchId);
        return found;
      };
      const [one, other] = await Promise.all([run(150), run(170)]);

      expect([one.partial, other.partial]).toEqual([false, false]);
      for (const found of [one, other]) {
        expect(new Set((await stored(found.searchId)).map((offer) => offer.checkIn)).size).toBe(14);
      }
    } finally {
      await db.delete(settings).where(eq(settings.key, 'search.supplierTimeoutSeconds'));
      app.get(SettingsService).invalidate();
    }
  }, 30_000);

  it('asks every supplier when the main one is switched off, unknown, or not named', async () => {
    for (const [at, main] of ['Voyager', 'Nobody', ''].entries()) {
      kompasFake.reset();
      crystalFake.reset();
      answerAll();
      await search(queryOn(130 + at * 3, 1), {
        'search.countrySuppliers': { main, countries: '' },
      });
      expect([main, priceRequests(kompasFake).length > 0]).toEqual([main, true]);
      expect([main, priceRequests(crystalFake)]).toEqual([main, [expect.anything()]]);
    }
  });

  it('keeps no scheduled flight of a hotel that has a charter; the panel keeps every one', async () => {
    kompasFake.reply('SearchTour_PRICES', (params) =>
      pricesAnswer(params, [
        {
          hotelKey: '1001',
          hotel: 'Kompas Five',
          price: 700,
          fields: {
            id: '0xgds',
            room: 'Standard',
            tour: 'TR: Анталия (GDS)',
            freightExternal: 'Y',
          },
        },
        {
          hotelKey: '1001',
          hotel: 'Kompas Five',
          price: 900,
          fields: {
            id: '0xblock',
            room: 'Standard',
            tour: 'TR: Анталия (BLOCK)',
            freightExternal: 'N',
          },
        },
        {
          hotelKey: '1002',
          hotel: 'Kompas Four',
          price: 800,
          fields: { id: '0xregular', tour: 'Antalya Regular', freightExternal: 'Y' },
        },
      ]),
    );
    const found = await search(queryOn(140, 1), { 'search.windowDays': 7 });

    // Kompas Five by its block (900), not its scheduled flight (700); Kompas Four keeps its own.
    expect((await stored(found.searchId)).map((offer) => offer.hotel)).toEqual([
      'Kompas Four',
      'Kompas Five',
    ]);
    // The same room and meal: the scheduled flight, cheaper, is no twin that drops the charter.
    const prices = await db
      .select({ hotel: offers.hotelName, price: offers.price })
      .from(offers)
      .where(eq(offers.searchId, found.searchId))
      .orderBy(asc(offers.rank));
    expect(prices.map((row) => [row.hotel, row.price])).toEqual([
      ['Kompas Four', 800],
      ['Kompas Five', 900],
    ]);
    expect(lines.find((line) => line.message === 'search done')?.fields).toMatchObject({
      regular: 1,
    });

    const panel = await search(queryOn(143, 1), {}, { pageSize: 5 });
    expect((await stored(panel.searchId)).map((offer) => offer.hotel)).toEqual([
      'Kompas Five',
      'Crystal Four',
      'Kompas Four',
    ]);
  });
});
```

#### Правка `apps/api/test/search.int-spec.ts`

Было:

```ts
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
```

Стало:

```ts
  it('splits the dates into windows, as many as the limit of requests allows, two at a time at most', async () => {
    const from = daysFromToday(40);

    // The manager's search keeps its old bounds (stage 10, part 31): a larger setting of the slots
    // is for the AI's search by days.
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
      [plain(0), plain(7)],
      [plain(8), plain(14)],
    ]);
    expect(priceRequests(crystalFake)).toHaveLength(2);
  });
```

#### Правка `apps/api/test/search.int-spec.ts`

Было:

```ts
  'search.studyHotels': number;
```

Стало:

```ts
  'search.studyHotels': number;
  /** Stage 10, part 31: these tests were written for windows of a week and every supplier. */
  'search.windowDays': number;
  'search.countrySuppliers': { main: string; countries: string };
```

#### Правка `apps/api/test/search.int-spec.ts`

Было:

```ts
  'search.studyHotels': 0,
```

Стало:

```ts
  'search.studyHotels': 0,
  'search.windowDays': 7,
  'search.countrySuppliers': { main: '', countries: '' },
```

#### Правка `apps/api/test/search-agency.int-spec.ts`

Было:

```ts
  'search.studyHotels': number;
```

Стало:

```ts
  'search.studyHotels': number;
  /** Stage 10, part 31: these tests were written for windows of a week and every supplier. */
  'search.windowDays': number;
  'search.countrySuppliers': { main: string; countries: string };
```

#### Правка `apps/api/test/search-agency.int-spec.ts`

Было:

```ts
  'search.studyHotels': 0,
```

Стало:

```ts
  'search.studyHotels': 0,
  'search.windowDays': 7,
  'search.countrySuppliers': { main: '', countries: '' },
```

#### Правка `apps/api/test/search-scope.int-spec.ts`

Было:

```ts
  'search.studyHotels': number;
```

Стало:

```ts
  'search.studyHotels': number;
  /** Stage 10, part 31: these tests were written for windows of a week and every supplier. */
  'search.windowDays': number;
  'search.countrySuppliers': { main: string; countries: string };
```

#### Правка `apps/api/test/search-scope.int-spec.ts`

Было:

```ts
  'search.studyHotels': 12,
```

Стало:

```ts
  'search.studyHotels': 12,
  'search.windowDays': 7,
  'search.countrySuppliers': { main: '', countries: '' },
```

#### Правка `apps/api/test/ai-tools.int-spec.ts`

Было:

```ts
      settings: { 'search.cacheMinutes': 0, 'business.kgsRates': { USD: 87.5 } },
```

Стало:

```ts
      // Stage 10, part 31: the search of these tests asks windows of a week, as written.
      settings: {
        'search.cacheMinutes': 0,
        'business.kgsRates': { USD: 87.5 },
        'search.windowDays': 7,
      },
```

Применение: `node $T/apply-step.mjs $P 4 1 .`, `node $T/apply-edits.mjs $P 4 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
for f in apps/api/src/search/country-suppliers.spec.ts apps/api/test/search-days-suppliers.int-spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests " | head -2; done
```

Expected: `country-suppliers.spec` не собирается (нет модуля); `search-days-suppliers.int-spec` падает (окна по неделе, оба поставщика, регулярные рейсы на месте).

- [ ] **Step 3: Код**

Создайте `apps/api/src/search/country-suppliers.ts`:

```ts
import { type CountrySuppliers, parseCountrySuppliers } from '@amin/contracts';
import { normalizeName } from './search-plan.js';

/*
 * The main supplier of a country of the AI's search (stage 10, part 31 — the agency, 2026-11-25:
 * «Тайланд компас», «Кристал только по Вьетнаму больше»; `search.countrySuppliers`). Pure functions.
 */

/**
 * The main supplier of `country` (the name of the request) by the setting: the supplier of its line
 * of the exceptions (the country compared by normalizeName), else `main`; undefined — none named:
 * every supplier is asked, as before.
 */
export function mainSupplierOf(rule: CountrySuppliers, country: string): string | undefined {
  const wanted = normalizeName(country);
  const own = parseCountrySuppliers(rule.countries).rules.find(
    (one) => normalizeName(one.country) === wanted,
  );
  const name = (own?.supplier ?? rule.main).trim();
  return name === '' ? undefined : name;
}

/** A name of a supplier compared: normalizeName without spaces, dots, dashes and underscores. */
const supplierKey = (text: string): string => normalizeName(text).replace(/[\s._-]+/gu, '');

/** Whether `named` names the supplier: by its name or its code («Crystal Bay», «crystalbay»). */
export function isSupplierNamed(supplier: { code: string; name: string }, named: string): boolean {
  const key = supplierKey(named);
  return key !== '' && (supplierKey(supplier.code) === key || supplierKey(supplier.name) === key);
}
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
  type ApiErrorIssue,
  type MealClass,
```

Стало:

```ts
  type ApiErrorIssue,
  type KgsRates,
  type MealClass,
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
import {
  addDays,
  canHoldOccasion,
  canSpanNewYear,
  dateIn,
  type DateWindow,
  narrowRange,
  newYearDays,
  occasionWindows,
  normalizeName,
  planRequests,
  queryHash,
  type RequestRange,
  SEARCH_TIME_ZONE,
  splitDates,
} from './search-plan.js';
```

Стало:

```ts
import {
  addDays,
  agencyGroups,
  canHoldOccasion,
  canSpanNewYear,
  dateIn,
  type DateWindow,
  narrowRange,
  newYearDays,
  occasionWindows,
  normalizeName,
  planRequests,
  queryHash,
  type RequestRange,
  SEARCH_TIME_ZONE,
  SEARCH_WINDOW_DAYS,
  splitDates,
  splitWindows,
  WINDOWS_PER_SLOT,
} from './search-plan.js';
import { isSupplierNamed, mainSupplierOf } from './country-suppliers.js';
import { dropRegularBesideCharter } from './flight-kind.js';
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
interface SupplierOutcome {
  plan: SupplierPlan;
  requests: RequestOutcome[];
  /** The requests of the hotels of the agency's list (stage 10, part 2), one a window at most. */
  agency: AgencyOutcome[];
}

```

Стало:

```ts
/** What one supplier gave a search. */
interface SupplierOutcome {
  plan: SupplierPlan;
  requests: RequestOutcome[];
  /** The requests of the hotels of the agency's list (stage 10, part 2), one a group at most. */
  agency: AgencyOutcome[];
}

/** What a search asks its suppliers within (stage 10, part 31: #askPlans). */
interface PlanAsks {
  limit: number;
  concurrency: number;
  /** The days of a window, and the windows a slot of a supplier serves in turn. */
  windowDays: number;
  perSlot: number;
  /** The AI's search of a country: the windows of an occasion split by days too. */
  byDays: boolean;
  agencyAsked: boolean;
  newYear: boolean;
  occasion: DateWindow | undefined;
  hotelIds: Map<SupplierPlan, string[]>;
  deadline: AbortSignal;
}

/** The bounds of a search that is not by days: requests, and requests at a time (before part 31). */
const MANAGER_MAX_REQUESTS = 6;
const MANAGER_CONCURRENCY = 2;
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
    const asked = plans.filter((plan) => plan.skipReason === undefined);
    const share = planRequests(query.checkIn, asked.length, limit, concurrency);
    // The windows of an occasion (stage 10, part 16; the New Year's — as in part 3: every stay of
    // the fewest nights, before it at most).
    const planned =
      options.hotel !== undefined
        ? undefined
        : occasion !== undefined
          ? occasionWindows(query.checkIn, query.nights, occasion, share.windows)
          : newYear
            ? occasionWindows(
                query.checkIn,
                { from: query.nights.from, to: query.nights.from },
                newYearDays(query.checkIn.from),
                Math.min(share.windows, 2),
              )
            : undefined;
    const given = options.hotel?.windows ?? planned?.windows;
    const windows = given === undefined ? splitDates(query.checkIn, share.windows) : [...given];
    // Over the occasion the agency's hotels are asked from the window of its departures only (stage
    // 10, part 3): the spare requests are not spent on the departures back before it.
    // Nor from the window after the departures that hold it: no trip of it holds the occasion.
    const agencyDates = planned === undefined ? undefined : planned.held;
    const spare = {
      left: given === undefined ? share.spare : Math.max(0, limit - given.length * asked.length),
    };
    const deadline = AbortSignal.timeout(this.deadlineMs);
    const searched = asked.slice(0, share.suppliers);
    // Read while the windows are asked: the request of the agency's hotels waits for its window.
    const agencyIds = agencyAsked ? this.#agencyIds(query, searched) : undefined;
    const outcomes = await Promise.all(
      searched.map((one) =>
        this.#askSupplier(
          one,
          query,
          windows,
          spare,
          deadline,
          hotelIds.get(one),
          agencyIds?.then((found) => found.get(one.supplier.id)),
          agencyDates,
        ),
      ),
    );

    const records: OfferRecord[] = [];
    const kept = new Map<string, number>();
    for (const outcome of outcomes) {
      // The windows' offers and those of the agency's hotels asked apart (stage 10, part 2) alike.
      for (const request of [...outcome.requests, ...outcome.agency]) {
        for (const offer of request.offers) {
          // A supplier may answer a search of one hotel with others too: they are not asked for.
          const own = hotelIds.get(outcome.plan);
          if (own !== undefined && !own.includes(offer.hotelExternalId)) continue;
          const record = toOfferRecord(offer, outcome.plan.supplier.id, query, rates);
          if (!keepsOffer(offer, record, query, rates)) continue;
          records.push(record);
          kept.set(outcome.plan.supplier.id, (kept.get(outcome.plan.supplier.id) ?? 0) + 1);
        }
      }
    }
    records.sort(compareOffers);
```

Стало:

```ts
    const asked = plans.filter((plan) => plan.skipReason === undefined);
    // The AI's search of a country (stage 10, part 31): a request a day of departure
    // (`search.windowDays`) while the limit and the slots allow — a supplier answers a wider window
    // with its first days only; the panel's search and that of one hotel — windows of a week.
    const byDays = agencyAsked;
    // The defaults of requests (80) and of those at a time (8) are for the AI's search by days; the
    // manager's search and that of one hotel keep the old bounds: 6 requests, 2 at a time.
    const limit = byDays ? limitSet : Math.min(limitSet, MANAGER_MAX_REQUESTS);
    const concurrency = byDays ? concurrencySet : Math.min(concurrencySet, MANAGER_CONCURRENCY);
    const windowDays = byDays
      ? await settingOf(this.settings, 'search.windowDays')
      : SEARCH_WINDOW_DAYS;
    // The main supplier of the country first (stage 10, part 31: `search.countrySuppliers`), the
    // others only when it has no offer at all; none named, or not among those asked — every one.
    const mainName =
      options.forAi === true
        ? mainSupplierOf(await settingOf(this.settings, 'search.countrySuppliers'), query.country)
        : undefined;
    const main =
      mainName === undefined
        ? []
        : asked.filter((plan) => isSupplierNamed(plan.supplier, mainName));
    const first = main.length > 0 ? main : asked;
    const later = asked.filter((plan) => !first.includes(plan));
    // The suppliers asked (the main one first, the others when it has no offer of the request).
    const poll = async (): Promise<{
      outcomes: SupplierOutcome[];
      found: { records: OfferRecord[]; kept: Map<string, number> };
      othersSkipped: boolean;
    }> => {
      const asks: PlanAsks = {
        limit,
        concurrency,
        windowDays,
        perSlot: byDays ? WINDOWS_PER_SLOT : 1,
        byDays,
        agencyAsked,
        newYear,
        occasion,
        hotelIds,
        deadline: AbortSignal.timeout(this.deadlineMs),
      };
      const outcomes = await this.#askPlans(first, query, options, asks);
      let found = this.#recordsOf(outcomes, hotelIds, query, rates);
      // The others: the main supplier has no offer of the request — it answered none, or failed.
      let othersSkipped = false;
      if (later.length > 0) {
        if (await this.#hasOffers(found.records, first, query, options)) {
          othersSkipped = true;
        } else {
          const left = limit - outcomes.reduce((sum, outcome) => sum + requestsOf(outcome), 0);
          if (left > 0 && !asks.deadline.aborted) {
            outcomes.push(
              ...(await this.#askPlans(later, query, options, { ...asks, limit: left })),
            );
            found = this.#recordsOf(outcomes, hotelIds, query, rates);
          }
        }
      }
      return { outcomes, found, othersSkipped };
    };
    // One search by days at a time in the process (stage 10, part 31): the queue of a supplier
    // (8 places) is shared by every search, and the wait for a place counts into the time of a
    // request — two months asked at once would lose the tails of their dates. The time of the
    // search starts when its turn comes.
    const { outcomes, found, othersSkipped } = byDays
      ? await this.#byDaysSearches.run(poll)
      : await poll();
    const { records, kept } = found;
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
    const [limit, concurrency, rates] = await Promise.all([
```

Стало:

```ts
    const [limitSet, concurrencySet, rates] = await Promise.all([
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
import { SupplierError } from '../suppliers/supplier-error.js';
```

Стало:

```ts
import { ConcurrencyLimit } from '../suppliers/concurrency-limit.js';
import { SupplierError } from '../suppliers/supplier-error.js';
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
  readonly #looks = new Map<string, { at: number; look: EmptyLook }>();
```

Стало:

```ts
  readonly #looks = new Map<string, { at: number; look: EmptyLook }>();
  /** The searches by days of the process, one at a time (the queue of a supplier is shared). */
  readonly #byDaysSearches = new ConcurrencyLimit(1);
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
    const { kept: offersKept, dropped: twins } = dropTwinOffers(records);
```

Стало:

```ts
    // A charter before a scheduled flight (stage 10, part 31): of a hotel with a charter in the
    // window, the AI's search keeps no scheduled flight (the dates of one hotel — on that date).
    // Before the twins: a cheaper scheduled twin of the same date and room would drop the
    // charter, and then go itself.
    const { kept: chartered, dropped: regular } =
      options.forAi === true
        ? dropRegularBesideCharter(records, options.hotel !== undefined)
        : { kept: records, dropped: 0 };
    const { kept: offersKept, dropped: twins } = dropTwinOffers(chartered);
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
        offers: offersKept.length,
        twins,
```

Стало:

```ts
        offers: offersKept.length,
        twins,
        ...(regular === 0 ? {} : { regular }),
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
    const statuses = plans.map((one) =>
      statusOf(
        one,
        outcomes.find((outcome) => outcome.plan === one),
        kept.get(one.supplier.id) ?? 0,
      ),
    );
```

Стало:

```ts
    const statuses = plans.map((one) =>
      statusOf(
        one,
        outcomes.find((outcome) => outcome.plan === one),
        kept.get(one.supplier.id) ?? 0,
        othersSkipped && later.includes(one),
      ),
    );
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
  /**
   * Every window of the dates at one supplier, at once (its transport keeps them in line); once a
   * window answered, the hotels of the agency's list of it apart (`agencyIds`, #askAgency).
   */
  async #askSupplier(
    plan: SupplierPlan,
    query: SearchQuery,
    windows: readonly DateWindow[],
    spare: { left: number },
    deadline: AbortSignal,
    hotelIds?: readonly string[],
    agencyIds?: Promise<readonly string[] | undefined>,
    agencyDates?: DateWindow,
  ): Promise<SupplierOutcome> {
    const asked = await Promise.all(
      windows.map(async (checkIn) => {
        const range = { checkIn, nights: query.nights };
        const window = await this.#ask(plan, query, range, spare, deadline, hotelIds);
        const agency =
          agencyIds === undefined ||
          (agencyDates !== undefined &&
            (checkIn.to < agencyDates.from || checkIn.from > agencyDates.to))
            ? undefined
            : await this.#askAgency(plan, query, range, window, spare, deadline, agencyIds);
        return { window, agency };
      }),
    );
    return {
      plan,
      requests: asked.map((one) => one.window),
      agency: asked.flatMap((one) => (one.agency === undefined ? [] : [one.agency])),
    };
  }

  /**
   * The hotels of the agency's list of one window at one supplier, asked apart (stage 10, part 2:
   * the page read has the cheapest hundred hotels, the agency's are dearer): only after the window
   * answered with offers — a window failed, narrowed or empty asks nothing more —, within the limit
   * of requests (none left: not asked — the windows and their repeats have it first) and the
   * deadline of the search, the cheapest price of each hotel; only the hotels asked are kept. A
   * failure is the request's own: the search goes on as if it was not asked.
   */
  async #askAgency(
    plan: SupplierPlan,
    query: SearchQuery,
    range: RequestRange,
    window: RequestOutcome,
    spare: { left: number },
    deadline: AbortSignal,
    agencyIds: Promise<readonly string[] | undefined>,
  ): Promise<AgencyOutcome | undefined> {
    if (window.error !== undefined || window.narrowed || window.offers.length === 0) {
      return undefined;
    }
    // The hotels the window's page has priced already need no request (their cheapest is there).
    const priced = new Set(window.offers.map((offer) => offer.hotelExternalId));
    const ids = (await agencyIds)?.filter((id) => !priced.has(id));
    if (ids === undefined || ids.length === 0 || spare.left === 0 || deadline.aborted) {
      return undefined;
    }
    spare.left -= 1;
    // The window has answered: the agency's hotels hold its list a share of the deadline at most.
    const wait = AbortSignal.any([
      deadline,
      AbortSignal.timeout(Math.round(this.deadlineMs * AGENCY_WAIT_SHARE)),
    ]);
    const got = await this.#request(plan, query, range, wait, ids, true);
    const own = new Set(ids);
    return {
      offers: got.offers.filter((offer) => own.has(offer.hotelExternalId)),
      ...(got.error === undefined ? {} : { error: got.error }),
    };
  }
```

Стало:

```ts
  /**
   * The suppliers `plans` asked at once within `asks.limit` requests (stage 10, part 31: the main
   * supplier of the country first, the others after it): the windows of the dates by planRequests
   * (of an occasion — occasionWindows, of the AI's search split by days, splitWindows), each
   * supplier as #askSupplier asks it.
   */
  async #askPlans(
    plans: readonly SupplierPlan[],
    query: SearchQuery,
    options: SearchOptions,
    asks: PlanAsks,
  ): Promise<SupplierOutcome[]> {
    const { limit, concurrency, windowDays, perSlot } = asks;
    const share = planRequests(
      query.checkIn,
      plans.length,
      limit,
      concurrency,
      windowDays,
      perSlot,
    );
    // The windows of an occasion (stage 10, part 16; the New Year's — as in part 3: every stay of
    // the fewest nights, before it at most).
    const planned =
      options.hotel !== undefined
        ? undefined
        : asks.occasion !== undefined
          ? occasionWindows(query.checkIn, query.nights, asks.occasion, share.windows)
          : asks.newYear
            ? occasionWindows(
                query.checkIn,
                { from: query.nights.from, to: query.nights.from },
                newYearDays(query.checkIn.from),
                Math.min(share.windows, 2),
              )
            : undefined;
    const given = options.hotel?.windows ?? planned?.windows;
    // The windows of an occasion of the AI's search by days too (stage 10, part 31).
    const most = Math.max(
      1,
      Math.min(Math.floor(limit / Math.max(1, plans.length)), concurrency * perSlot),
    );
    const windows =
      given === undefined
        ? splitDates(query.checkIn, share.windows)
        : planned !== undefined && asks.byDays
          ? splitWindows(given, windowDays, most)
          : [...given];
    // Over the occasion the agency's hotels are asked from the window of its departures only (stage
    // 10, part 3): the spare requests are not spent on the departures back before it.
    // Nor from the window after the departures that hold it: no trip of it holds the occasion.
    const agencyDates = planned === undefined ? undefined : planned.held;
    const spare = {
      left: given === undefined ? share.spare : Math.max(0, limit - windows.length * plans.length),
    };
    const searched = plans.slice(0, share.suppliers);
    // Read while the windows are asked: the request of the agency's hotels waits for its windows.
    const agencyIds = asks.agencyAsked ? this.#agencyIds(query, searched) : undefined;
    return Promise.all(
      searched.map((one) =>
        this.#askSupplier(
          one,
          query,
          windows,
          spare,
          asks.deadline,
          asks.hotelIds.get(one),
          agencyIds?.then((ids) => ids.get(one.supplier.id)),
          agencyDates,
        ),
      ),
    );
  }

  /**
   * The offers of the outcomes of a search it keeps (toOfferRecord, keepsOffer; of a search of one
   * hotel only its own), cheapest first, and how many of each supplier.
   */
  #recordsOf(
    outcomes: readonly SupplierOutcome[],
    hotelIds: ReadonlyMap<SupplierPlan, string[]>,
    query: SearchQuery,
    rates: KgsRates,
  ): { records: OfferRecord[]; kept: Map<string, number> } {
    const records: OfferRecord[] = [];
    const kept = new Map<string, number>();
    for (const outcome of outcomes) {
      // The windows' offers and those of the agency's hotels asked apart (stage 10, part 2) alike.
      for (const request of [...outcome.requests, ...outcome.agency]) {
        for (const offer of request.offers) {
          // A supplier may answer a search of one hotel with others too: they are not asked for.
          const own = hotelIds.get(outcome.plan);
          if (own !== undefined && !own.includes(offer.hotelExternalId)) continue;
          const record = toOfferRecord(offer, outcome.plan.supplier.id, query, rates);
          if (!keepsOffer(offer, record, query, rates)) continue;
          records.push(record);
          kept.set(outcome.plan.supplier.id, (kept.get(outcome.plan.supplier.id) ?? 0) + 1);
        }
      }
    }
    records.sort(compareOffers);
    return { records, kept };
  }

  /**
   * Whether the main supplier of the country (`plans`) has an offer of the customer's request
   * (stage 10, part 31): one of its offers kept (the stars, the budget, the seats) — of the towns of
   * the direction the AI passed, when its towns are known (#townsOf; unknown or unread — any).
   */
  async #hasOffers(
    records: readonly OfferRecord[],
    plans: readonly SupplierPlan[],
    query: SearchQuery,
    options: SearchOptions,
  ): Promise<boolean> {
    const ids = new Set(plans.map((plan) => plan.supplier.id));
    const own = records.filter((record) => ids.has(record.supplierId));
    if (own.length === 0) return false;
    const towns = await this.#townsOf(query, options, plans).catch((error: unknown) => {
      this.logger.warn({ err: error }, 'the towns of the direction were not read: any town counts');
      return undefined;
    });
    if (towns === undefined) return true;
    // A direction the main supplier has no town of: none of its offers is of the request.
    if (towns === null) return false;
    return own.some(
      (record) => towns.get(record.supplierId)?.includes(record.resortExternalId) === true,
    );
  }

  /**
   * Every window of the dates at one supplier, at once (its transport keeps them in line); once the
   * windows of a group (agencyGroups: the days of a week at most, stage 10, part 31 — a window of a
   * week is a group of its own) answered, the hotels of the agency's list of its dates apart
   * (`agencyIds`, #askAgency).
   */
  async #askSupplier(
    plan: SupplierPlan,
    query: SearchQuery,
    windows: readonly DateWindow[],
    spare: { left: number },
    deadline: AbortSignal,
    hotelIds?: readonly string[],
    agencyIds?: Promise<readonly string[] | undefined>,
    agencyDates?: DateWindow,
  ): Promise<SupplierOutcome> {
    const asked = await Promise.all(
      agencyGroups(windows).map(async (group) => {
        const answers = await Promise.all(
          group.map((checkIn) =>
            this.#ask(plan, query, { checkIn, nights: query.nights }, spare, deadline, hotelIds),
          ),
        );
        const dates = { from: group[0]!.from, to: group.at(-1)!.to };
        const agency =
          agencyIds === undefined ||
          (agencyDates !== undefined &&
            (dates.to < agencyDates.from || dates.from > agencyDates.to))
            ? undefined
            : await this.#askAgency(
                plan,
                query,
                { checkIn: dates, nights: query.nights },
                answers,
                spare,
                deadline,
                agencyIds,
              );
        return { answers, agency };
      }),
    );
    return {
      plan,
      requests: asked.flatMap((one) => one.answers),
      agency: asked.flatMap((one) => (one.agency === undefined ? [] : [one.agency])),
    };
  }

  /**
   * The hotels of the agency's list of one group of windows at one supplier, asked apart (stage 10,
   * part 2: the page read has the cheapest hundred hotels, the agency's are dearer): only after the
   * windows answered and one of them with offers — every one failed, narrowed or empty asks nothing
   * more —, within the limit of requests (none left: not asked — the windows and their repeats have
   * it first) and the deadline of the search, the cheapest price of each hotel over the dates of the
   * group (`range`); only the hotels asked are kept. A failure is the request's own: the search goes
   * on as if it was not asked.
   */
  async #askAgency(
    plan: SupplierPlan,
    query: SearchQuery,
    range: RequestRange,
    windows: readonly RequestOutcome[],
    spare: { left: number },
    deadline: AbortSignal,
    agencyIds: Promise<readonly string[] | undefined>,
  ): Promise<AgencyOutcome | undefined> {
    const answered = windows.some(
      (window) => window.error === undefined && !window.narrowed && window.offers.length > 0,
    );
    if (!answered) return undefined;
    // The hotels the windows' pages have priced already need no request (their cheapest is there).
    const priced = new Set(
      windows.flatMap((window) => window.offers.map((offer) => offer.hotelExternalId)),
    );
    const ids = (await agencyIds)?.filter((id) => !priced.has(id));
    if (ids === undefined || ids.length === 0 || spare.left === 0 || deadline.aborted) {
      return undefined;
    }
    spare.left -= 1;
    // The windows have answered: the agency's hotels hold the list a share of the deadline at most.
    const wait = AbortSignal.any([
      deadline,
      AbortSignal.timeout(Math.round(this.deadlineMs * AGENCY_WAIT_SHARE)),
    ]);
    const got = await this.#request(plan, query, range, wait, ids, true);
    const own = new Set(ids);
    return {
      offers: got.offers.filter((offer) => own.has(offer.hotelExternalId)),
      ...(got.error === undefined ? {} : { error: got.error }),
    };
  }
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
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
```

Стало:

```ts
/** The requests a supplier's outcome sent: its windows, their repeats, the agency's hotels. */
function requestsOf(outcome: SupplierOutcome): number {
  return (
    outcome.requests.reduce((sum, request) => sum + request.requests, 0) + outcome.agency.length
  );
}

/**
 * How one supplier took part, for the answer and the stored search; `other` — not asked, the main
 * supplier of the country has offers (stage 10, part 31).
 */
function statusOf(
  plan: SupplierPlan,
  outcome: SupplierOutcome | undefined,
  offers: number,
  other = false,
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
      skipReason: other ? 'other_supplier' : (plan.skipReason ?? 'request_cap'),
    };
  }
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
    // The requests of the agency's hotels were sent too (stage 10, part 2); their failures are not
    // the supplier's outcome.
    requests:
      outcome.requests.reduce((sum, request) => sum + request.requests, 0) + outcome.agency.length,
```

Стало:

```ts
    // The requests of the agency's hotels were sent too (stage 10, part 2); their failures are not
    // the supplier's outcome.
    requests: requestsOf(outcome),
```

Применение: `node $T/apply-step.mjs $P 4 3 .`, `node $T/apply-edits.mjs $P 4 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in apps/api/src/search/country-suppliers.spec.ts apps/api/test/search-days-suppliers.int-spec.ts apps/api/test/search.int-spec.ts apps/api/test/search-agency.int-spec.ts apps/api/test/search-scope.int-spec.ts apps/api/test/search-budget.int-spec.ts apps/api/src/search/search-offers-scope.spec.ts apps/api/test/search-api.int-spec.ts apps/api/test/search-conversation.int-spec.ts apps/api/test/search-options.int-spec.ts apps/api/test/search-store.int-spec.ts apps/api/test/ai-tools.int-spec.ts apps/api/test/test-chat-runner.int-spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |FAIL|Expected|Received|No test files" | head -6; done
```

Expected: `types-ok`; все проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec eslint && echo eslint-ok
git ls-files --others --exclude-standard -- '*.ts' | xargs pnpm exec eslint && echo eslint-new-ok
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec prettier --check
git ls-files --others --exclude-standard -- '*.ts' | xargs pnpm exec prettier --check
git add -A apps/api
git commit -m "feat(search): every day of the window, the main supplier of the country first, a charter before a scheduled flight

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`, `eslint-new-ok`; prettier — чисто.

---
### Task 5: Модели — `regular_flight` у варианта и правило в `system.sales` (миграция 0069)

**Files:**
- Create: `apps/api/drizzle/0069_sales_charter_first.sql`, `apps/api/drizzle/meta/0069_snapshot.json`, `apps/api/src/ai/prompt-additions-charter.spec.ts`
- Modify: `apps/api/drizzle/meta/_journal.json`, `apps/api/src/ai/prompt-additions.ts`, `apps/api/src/ai/ai-tools.ts`, `apps/api/src/ai/ai-tools.spec.ts`, `apps/api/test/migrate.int-spec.ts`, `apps/api/test/deals-transfer.int-spec.ts`, `apps/api/test/hotel-tables.int-spec.ts`, `apps/api/test/prompts-api.int-spec.ts`, `apps/api/test/prompts-store.int-spec.ts`, `apps/api/test/ai-tables.int-spec.ts`, `apps/api/test/ai-context.int-spec.ts` — счётчики миграций и версия `system.sales`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/ai/prompt-additions-charter.spec.ts`:

```ts
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SALES_CHARTER } from './prompt-additions.js';

const MIGRATION_0069 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0069_sales_charter_first.sql'),
  'utf8',
);
/** The texts of a migration between `$prompt$`, in their order. */
const quotedIn = (sql: string) =>
  [...sql.matchAll(/\$prompt\$([\s\S]*?)\$prompt\$/g)].map((one) => one[1]);

describe('the block «Чартер и регулярный рейс» of system.sales (stage 10, part 31)', () => {
  it('is the text of migration 0069, word for word, added to the active text once', () => {
    expect(quotedIn(MIGRATION_0069)).toEqual([SALES_CHARTER, SALES_CHARTER.split('\n')[0]]);
    expect(MIGRATION_0069).toContain(`WHERE "key" = 'system.sales' AND "active"`);
  });

  it('tells of regular_flight and the manager, a rule a line, with short hyphens', () => {
    expect(SALES_CHARTER).toContain('regular_flight: true');
    expect(SALES_CHARTER).toContain('точный рейс и время подтвердит менеджер');
    expect(SALES_CHARTER).not.toMatch(/[—–]/u);
    for (const line of SALES_CHARTER.split('\n').slice(1)) {
      expect([line, line.startsWith('- ')]).toEqual([line, true]);
    }
  });
});
```

#### Правка `apps/api/src/ai/ai-tools.spec.ts`

Было:

```ts
      offers: [
        { offer: '№1', block_package: false },
        { offer: '№2', block_package: true },
      ],
    });
```

Стало:

```ts
      offers: [
        // Stage 10, part 31: «GDS» in the name of the tour — a scheduled flight.
        { offer: '№1', block_package: false, regular_flight: true },
        { offer: '№2', block_package: true },
      ],
    });
    expect((result.output['offers'] as Record<string, unknown>[])[1]).not.toHaveProperty(
      'regular_flight',
    );
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      // Migration 0066 (stage 10, part 27): 2-3 cheapest other dates, not all of them.
      { key: 'system.sales', version: 10, active: true },
```

Стало:

```ts
      // Migration 0066 (stage 10, part 27): 2-3 cheapest other dates, not all of them.
      { key: 'system.sales', version: 10, active: false },
      // Migration 0069 (stage 10, part 31): a charter before a scheduled flight.
      { key: 'system.sales', version: 11, active: true },
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
  SALES_DATES_AIRLINE,
  SALES_DATES_SHORT,
```

Стало:

```ts
  SALES_CHARTER,
  SALES_DATES_AIRLINE,
  SALES_DATES_SHORT,
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    expect(await runMigrations(url)).toEqual({ applied: 15 });
```

Стало:

```ts
    // Stage 10, part 31: and 0069.
    expect(await runMigrations(url)).toEqual({ applied: 16 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    expect(await runMigrations(url)).toEqual({ applied: 14 });
```

Стало:

```ts
    // Stage 10, part 31: and 0069.
    expect(await runMigrations(url)).toEqual({ applied: 15 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    expect(await runMigrations(url)).toEqual({ applied: 9 });
```

Стало:

```ts
    // Stage 10, part 31: and 0069.
    expect(await runMigrations(url)).toEqual({ applied: 10 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    expect(await runMigrations(url)).toEqual({ applied: 7 });
```

Стало:

```ts
    // Stage 10, part 31: and 0069.
    expect(await runMigrations(url)).toEqual({ applied: 8 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    expect(await runMigrations(url)).toEqual({ applied: 18 });
```

Стало:

```ts
    // Stage 10, part 31: and 0069.
    expect(await runMigrations(url)).toEqual({ applied: 19 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    expect(await runMigrations(url)).toEqual({ applied: 1 });

    // The four keys, a version each; the others as they were.
```

Стало:

```ts
    // And 0069 (stage 10, part 31): the sales a version of their own.
    expect(await runMigrations(url)).toEqual({ applied: 2 });

    // The four keys, a version each; the sales of 0069; the others as they were.
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
        case 'service.handoff':
          return next(SERVICE_HANDOFF[1]);
        default:
          return row;
```

Стало:

```ts
        case 'service.handoff':
          return next(SERVICE_HANDOFF[1]);
        case 'system.sales':
          return next(`${row.content}\n\n${SALES_CHARTER}`);
        default:
          return row;
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
            : row,
      ),
    );
  });
});
```

Стало:

```ts
            : row,
      ),
    );
  });

  it('adds the block of the charters to the active sales once: 0069 run again changes nothing, an owner’s text gets it (stage 10, part 31)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0068_kyrgyz_handoff_time');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    const sales = () =>
      query<{ version: number; active: boolean; content: string }>(
        url,
        "SELECT version, active, content FROM prompts WHERE key = 'system.sales' ORDER BY version",
      );
    const of0068 = (await sales()).find((row) => row.active)!;
    expect(of0068.content).not.toContain('Чартер и регулярный рейс');

    expect(await runMigrations(url)).toEqual({ applied: 1 });

    const after = await sales();
    expect(after.filter((row) => row.active)).toEqual([
      {
        version: of0068.version + 1,
        active: true,
        content: `${of0068.content}\n\n${SALES_CHARTER}`,
      },
    ]);
    const sql = await readFile(join(MIGRATIONS_FOLDER, '0069_sales_charter_first.sql'), 'utf8');
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      const run0069 = async () => {
        for (const statement of sql.split('--> statement-breakpoint')) {
          await client.query(statement);
        }
      };
      await run0069();
      expect(await sales()).toEqual(after);
      // An administrator's text without the block gets it, once.
      await client.query("UPDATE prompts SET active = false WHERE key = 'system.sales'");
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.sales', 50, 'Свои правила продаж.', true)",
      );
      await run0069();
      await run0069();
    } finally {
      await client.end();
    }
    expect((await sales()).filter((row) => row.active)).toEqual([
      { version: 51, active: true, content: `Свои правила продаж.\n\n${SALES_CHARTER}` },
    ]);
  });
});
```

#### Правка `apps/api/test/deals-transfer.int-spec.ts`

Было:

```ts
    // 0067; part 30: 0068).
    expect(await runMigrations(url)).toEqual({ applied: 23 });
```

Стало:

```ts
    // 0067; part 30: 0068; part 31: 0069).
    expect(await runMigrations(url)).toEqual({ applied: 24 });
```

#### Правка `apps/api/test/hotel-tables.int-spec.ts`

Было:

```ts
    // And part 29: the account of Instagram (0067); part 30: Kyrgyz, the handoff, the time (0068).
    expect(reopened).toBe(29);

    const again = await runMigrations(url);

    expect(again).toEqual({ applied: 29 });
```

Стало:

```ts
    // And part 29: the account of Instagram (0067); part 30: Kyrgyz, the handoff, the time (0068);
    // part 31: the charters first (0069).
    expect(reopened).toBe(30);

    const again = await runMigrations(url);

    expect(again).toEqual({ applied: 30 });
```

#### Правка `apps/api/test/prompts-api.int-spec.ts`

Было:

```ts
      Array.from({ length: PROMPT_VERSIONS_PAGE_SIZE }, (_, index) => 30 - index),
```

Стало:

```ts
      Array.from({ length: PROMPT_VERSIONS_PAGE_SIZE }, (_, index) => 31 - index),
```

#### Правка `apps/api/test/prompts-api.int-spec.ts`

Было:

```ts
    expect(first.nextBefore).toBe(11);
```

Стало:

```ts
    expect(first.nextBefore).toBe(12);
```

#### Правка `apps/api/test/prompts-api.int-spec.ts`

Было:

```ts
    // ninth of 0064 (part 25), the tenth of 0066 (part 27).
    expect(second).toEqual({
      versions: [
        expect.objectContaining({ version: 10, active: false }),
```

Стало:

```ts
    // ninth of 0064 (part 25), the tenth of 0066 (part 27), the eleventh of 0069 (part 31).
    expect(second).toEqual({
      versions: [
        expect.objectContaining({ version: 11, active: false }),
        expect.objectContaining({ version: 10, active: false }),
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
      // Migration 0066 (stage 10, part 27).
      { version: 10, active: true },
      { version: 9, active: false },
      { version: 8, active: false },
      { version: 7, active: false },
      { version: 6, active: false },
      { version: 5, active: false },
      { version: 4, active: false },
      { version: 3, active: false },
      { version: 2, active: false },
      { version: 1, active: false },
    ]);
    expect(await versionsOf('system.channel.whatsapp')).toEqual([
```

Стало:

```ts
      // Migration 0069 (stage 10, part 31).
      { version: 11, active: true },
      // Migration 0066 (stage 10, part 27).
      { version: 10, active: false },
      { version: 9, active: false },
      { version: 8, active: false },
      { version: 7, active: false },
      { version: 6, active: false },
      { version: 5, active: false },
      { version: 4, active: false },
      { version: 3, active: false },
      { version: 2, active: false },
      { version: 1, active: false },
    ]);
    expect(await versionsOf('system.channel.whatsapp')).toEqual([
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
      // Migration 0066 (stage 10, part 27).
      { version: 10, active: true },
      { version: 9, active: false },
      { version: 8, active: false },
      { version: 7, active: false },
      { version: 6, active: false },
      { version: 5, active: false },
      { version: 4, active: false },
      { version: 3, active: false },
      { version: 2, active: false },
      { version: 1, active: false },
    ]);

    // Run again: nothing new.
```

Стало:

```ts
      // Migration 0069 (stage 10, part 31).
      { version: 11, active: true },
      // Migration 0066 (stage 10, part 27).
      { version: 10, active: false },
      { version: 9, active: false },
      { version: 8, active: false },
      { version: 7, active: false },
      { version: 6, active: false },
      { version: 5, active: false },
      { version: 4, active: false },
      { version: 3, active: false },
      { version: 2, active: false },
      { version: 1, active: false },
    ]);

    // Run again: nothing new.
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
          'system.sales': 10,
```

Стало:

```ts
          // Migration 0069 (stage 10, part 31): the eleventh.
          'system.sales': 11,
```

#### Правка `apps/api/test/ai-tables.int-spec.ts`

Было:

```ts
              'system.sales': 10,
```

Стало:

```ts
              'system.sales': 11,
```

#### Правка `apps/api/test/ai-context.int-spec.ts`

Было:

```ts
      'system.sales': 10,
```

Стало:

```ts
      'system.sales': 11,
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    const sales = await query<{ version: number; active: boolean; content: string }>(
      url,
      "SELECT version, active, content FROM prompts WHERE key = 'system.sales' ORDER BY version",
    );
    expect(sales.map(({ version, active }) => ({ version, active }))).toEqual([
```

Стало:

```ts
    const all = await query<{ version: number; active: boolean; content: string }>(
      url,
      "SELECT version, active, content FROM prompts WHERE key = 'system.sales' ORDER BY version",
    );
    // 0069 (stage 10, part 31): the text of 0066 and the block of the charters; before it — as was.
    expect(all.at(-1)).toMatchObject({ version: 15, active: true });
    expect(all.at(-1)!.content).toBe(`${all.at(-2)!.content}\n\n${SALES_CHARTER}`);
    const sales = all.slice(0, -1);
    expect(sales.map(({ version, active }) => ({ version, active }))).toEqual([
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      // 0066 (stage 10, part 27): that text, 2-3 cheapest other dates.
      { version: 14, active: true },
```

Стало:

```ts
      // 0066 (stage 10, part 27): that text, 2-3 cheapest other dates.
      { version: 14, active: false },
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      'system.sales 10 true',
      'system.style 1 false',
```

Стало:

```ts
      'system.sales 10 false',
      // 0069 (stage 10, part 31).
      'system.sales 11 true',
      'system.style 1 false',
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
  const versionsOf = async (key: (typeof PROMPT_KEYS)[number]) =>
```

Стало:

```ts
  // Stage 10, part 31: the block of the charters.
  const run0069 = async () => {
    const sql = (
      await readFile(new URL('../drizzle/0069_sales_charter_first.sql', import.meta.url), 'utf8')
    ).split('--> statement-breakpoint');
    for (const statement of sql) await pool.query(statement);
    store.invalidate();
  };

  const versionsOf = async (key: (typeof PROMPT_KEYS)[number]) =>
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    await run0066();
    expect((await sales()).version).toBe(10);
  });
```

Стало:

```ts
    await run0066();
    expect((await sales()).version).toBe(10);
    await run0069();
    expect((await sales()).version).toBe(11);
  });
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    await run0066();
    expect(await versionsOf('system.sales')).toHaveLength(10);
```

Стало:

```ts
    await run0066();
    await run0069();
    expect(await versionsOf('system.sales')).toHaveLength(11);
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    await store.activate('system.sales', 10);
  });
```

Стало:

```ts
    await store.activate('system.sales', 11);
  });
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    expect(active.get('system.sales')?.version).toBe(10);
```

Стало:

```ts
    expect(active.get('system.sales')?.version).toBe(11);
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    // The sales have ten versions since migration 0066 (stage 10, part 27).
    expect(await versionsOf('system.sales')).toEqual([
      { version: 12, active: true },
      { version: 11, active: false },
```

Стало:

```ts
    // The sales have eleven versions since migration 0069 (stage 10, part 31).
    expect(await versionsOf('system.sales')).toEqual([
      { version: 13, active: true },
      { version: 12, active: false },
      { version: 11, active: false },
```

Счётчики применённых миграций (69 → 70):

```bash
sed -i '' "s/{ applied: 69 }/{ applied: 70 }/g; s/{ count: '69' }/{ count: '70' }/g" apps/api/test/migrate.int-spec.ts
grep -c "applied: 70\|count: '70'" apps/api/test/migrate.int-spec.ts
```

Применение: `node $T/apply-step.mjs $P 5 1 .`, `node $T/apply-edits.mjs $P 5 . 1`, затем команда `sed`.

- [ ] **Step 2: Тесты падают**

```bash
for f in apps/api/src/ai/prompt-additions-charter.spec.ts apps/api/src/ai/ai-tools.spec.ts apps/api/test/migrate.int-spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests " | head -2; done
```

Expected: `prompt-additions-charter` — нет файла миграции; `ai-tools.spec` — 1 (нет `regular_flight`); `migrate.int-spec` — счётчики и версия.

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/prompt-additions.ts`

Было:

```ts
export const SALES_DATES_SHORT: readonly [string, string] = [
```

Стало:

```ts
/**
 * The block migration 0069 adds to the end of the active `system.sales` (stage 10, part 31 — the
 * agency, 2026-11-25: «Лучше отправлять чартерные рейсы, а не регулярные»; the owner: a scheduled
 * flight only when there is no charter): the code lists charters first, a variant on a scheduled
 * flight has `regular_flight: true`, the model says so and that the manager confirms the flight; a
 * customer asking a scheduled flight or an airline not in the list — the manager. Only when the text
 * has not its first line. The text of the migration, word for word (prompt-additions-charter.spec.ts).
 */
export const SALES_CHARTER = `Чартер и регулярный рейс (дополнение к правилам выше).
- Список уже собран так, что чартерные рейсы и готовые пакеты идут раньше регулярных: у отеля с чартером на даты клиента регулярного варианта в списке нет.
- Вариант с regular_flight: true летит регулярным рейсом: чартера у этого отеля на эти даты нет.
- О таком варианте прямо скажи клиенту, что перелёт регулярным рейсом, а точный рейс и время подтвердит менеджер.
- Клиент просит конкретную авиакомпанию или именно регулярный рейс, а в списке такого нет - скажи, что такой перелёт подберёт менеджер, и предложи передать запрос менеджеру.`;

export const SALES_DATES_SHORT: readonly [string, string] = [
```

Создайте `apps/api/drizzle/0069_sales_charter_first.sql`:

```sql
-- By hand (stage 10, part 31; the agency, 2026-11-25: «Лучше отправлять чартерные рейсы, а не
-- регулярные»; the owner: a scheduled flight only when there is no charter, the manner - by the
-- prompts): a new version of the ACTIVE `system.sales` with the block «Чартер и регулярный рейс»
-- at its end (src/ai/prompt-additions.ts, SALES_CHARTER: the same text, a test compares them),
-- only while the text has not its first line: an administrator's text gets it too, and run again
-- the migration changes nothing. The active version off first (the partial unique index of one
-- active version allows no moment with two); the version before stays in the history. No change of
-- the schema.
CREATE TEMPORARY TABLE "prompts_0069" AS
SELECT "content" || E'\n\n' || $prompt$Чартер и регулярный рейс (дополнение к правилам выше).
- Список уже собран так, что чартерные рейсы и готовые пакеты идут раньше регулярных: у отеля с чартером на даты клиента регулярного варианта в списке нет.
- Вариант с regular_flight: true летит регулярным рейсом: чартера у этого отеля на эти даты нет.
- О таком варианте прямо скажи клиенту, что перелёт регулярным рейсом, а точный рейс и время подтвердит менеджер.
- Клиент просит конкретную авиакомпанию или именно регулярный рейс, а в списке такого нет - скажи, что такой перелёт подберёт менеджер, и предложи передать запрос менеджеру.$prompt$ AS "content"
FROM "prompts"
WHERE "key" = 'system.sales' AND "active"
  AND position($prompt$Чартер и регулярный рейс (дополнение к правилам выше).$prompt$ IN "content") = 0;--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "key" = 'system.sales' AND "active" AND EXISTS (SELECT 1 FROM "prompts_0069");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT 'system.sales', (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "key" = 'system.sales'), "content", true
FROM "prompts_0069";--> statement-breakpoint
DROP TABLE "prompts_0069";
```

#### Правка `apps/api/drizzle/meta/_journal.json`

Было:

```json
      "tag": "0068_kyrgyz_handoff_time",
      "breakpoints": true
    }
  ]
```

Стало:

```json
      "tag": "0068_kyrgyz_handoff_time",
      "breakpoints": true
    },
    {
      "idx": 69,
      "version": "7",
      "when": 1795590000000,
      "tag": "0069_sales_charter_first",
      "breakpoints": true
    }
  ]
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
} from '../destinations/destination-calendar.js';
import { isStopped, type StopList, stopList } from '../destinations/stopped-destinations.js';
```

Стало:

```ts
} from '../destinations/destination-calendar.js';
import { isStopped, type StopList, stopList } from '../destinations/stopped-destinations.js';
import { isRegularOffer } from '../search/flight-kind.js';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    block_package: raw.tour === undefined ? false : isBlockTour(raw.tour),
    ...(offer.instantConfirmation === true ? { instant_confirmation: true } : {}),
```

Стало:

```ts
    block_package: raw.tour === undefined ? false : isBlockTour(raw.tour),
    // A scheduled flight: no charter of the hotel on the customer's dates (stage 10, part 31).
    ...(isRegularOffer(offer.raw) ? { regular_flight: true } : {}),
    ...(offer.instantConfirmation === true ? { instant_confirmation: true } : {}),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
          block_package: tour === undefined ? false : isBlockTour(tour),
```

Стало:

```ts
          block_package: tour === undefined ? false : isBlockTour(tour),
          // A scheduled flight: no charter of the hotel on the customer's dates (stage 10, part 31).
          ...(isRegularOffer(offer.raw) ? { regular_flight: true } : {}),
```

Снимок схемы `0069_snapshot.json` — копия `0068_snapshot.json` (схема не меняется) с новым `id` и `prevId` = `id` снимка 0068:

```bash
node -e "const fs=require('fs');const d='apps/api/drizzle/meta/';const s=JSON.parse(fs.readFileSync(d+'0068_snapshot.json','utf8'));s.prevId=s.id;s.id='6c8d3e29-4f50-4b71-8d92-0069b2c3d4e5';fs.writeFileSync(d+'0069_snapshot.json',JSON.stringify(s,null,2))"
```

Применение: `node $T/apply-edits.mjs $P 5 . 3`, `node $T/apply-step.mjs $P 5 3 .`, затем команда снимка.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in apps/api/src/ai/prompt-additions-charter.spec.ts apps/api/src/ai/prompt-additions.spec.ts apps/api/src/ai/ai-tools.spec.ts apps/api/src/ai/ai-model-picks.spec.ts apps/api/src/ai/settings-in-texts.spec.ts apps/api/test/migrate.int-spec.ts apps/api/test/ai-tables.int-spec.ts apps/api/test/prompts-store.int-spec.ts apps/api/test/prompts-api.int-spec.ts apps/api/test/prompts-edit-api.int-spec.ts apps/api/test/ai-context.int-spec.ts apps/api/test/ai-run-log.int-spec.ts apps/api/test/eval-runs-api.int-spec.ts apps/api/test/deals-transfer.int-spec.ts apps/api/test/hotel-tables.int-spec.ts apps/api/test/hotel-text-migration.int-spec.ts apps/api/test/schema.int-spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |FAIL|Expected|Received" | head -6; done
(cd apps/api && pnpm exec drizzle-kit check 2>&1 | tail -2)
```

Expected: `types-ok`; все проходят; `drizzle-kit check` — «Everything's fine».

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec eslint && echo eslint-ok
git ls-files --others --exclude-standard -- '*.ts' | xargs pnpm exec eslint && echo eslint-new-ok
git diff --name-only HEAD -- '*.ts' '*.json' | xargs pnpm exec prettier --check
git ls-files --others --exclude-standard -- '*.ts' '*.json' | xargs pnpm exec prettier --check
git add -A apps/api
git commit -m "feat(ai): a scheduled flight marked for the model; migration 0069 - a charter before a scheduled flight in system.sales

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`, `eslint-new-ok`; prettier — чисто.

---
### Task 6: Карта этапа, итоговые проверки

**Files:**
- Modify: `docs/superpowers/plans/2026-11-17-stage-10/README.md` (строка части 31 в «Частях», пять строк в «Переносах»), этот план (настоящие выводы)

- [ ] **Step 1: Итоговые проверки части**

```bash
pnpm typecheck 2>&1 | tail -2 && echo typecheck-ok
git diff --name-only main -- '*.ts' '*.tsx' | xargs pnpm exec eslint && echo eslint-ok
git diff --name-only main -- '*.ts' '*.tsx' '*.json' '*.md' | xargs pnpm exec prettier --check
(cd apps/api && pnpm exec drizzle-kit check 2>&1 | tail -2)
pnpm build 2>&1 | tail -3
bash scripts/e2e-smoke.sh 2>&1 | tail -5
node $T/check-files.mjs $P . 2>&1 | tail -3
```

Expected: `typecheck-ok`; `eslint-ok`; prettier — чисто; `drizzle-kit check` — «Everything's fine»; `pnpm build` — Done; `e2e-smoke` — проходит; `check-files.mjs` — 0 расхождений.

- [ ] **Step 2: Карта этапа и коммит**

```bash
git add -A docs
git commit -m "docs: stage 10 part 31 - the main supplier of a country, charters first, every date of the window

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Что сделать координатору на сервере (п. 5 задачи)

1. После выкладки: миграция 0069 (одна версия `system.sales`), настроек `search.countrySuppliers`, `search.windowDays` в базе нет — действуют умолчания (Kompas / «Вьетнам: Crystal Bay», 1 день); `search.maxRequestsPerSearch` и `search.supplierConcurrency` на сервере не заданы (25.11) — действуют новые 80 и 8.
2. Тестовый чат и Instagram: «2 взр на Пхукет январь» из Алматы. Смотреть в журнале `search done`: у `kompas` около 36 запросов, `crystalbay` — `not_searched`; `durationMs` (ожидание — 10–15 с); в `offers` поиска — даты по всему январю; Ramada By Wyndham Phuket Deevana от Kompas 26.01 (2 318 USD на 25.11, Sunday Airlines block), регулярных вариантов у отелей с чартером нет.
3. Вьетнам из Бишкека: Crystal Bay основной — посмотреть время поиска и `supplier_errors` Crystal Bay (под нагрузкой не проверен); при таймаутах — `search.windowDays` 2–3 или `search.supplierConcurrency` ниже в админке.

## Не проверено

- Crystal Bay при запросах по дням и 8 одновременно: в пробах 25.11 он перестал отвечать даже на одиночные запросы (таймауты были и до проб) — причина не установлена.
- Весь поиск AI новой версии живьём не запускался (на сервере старый код): число запросов и время — по замерам отдельных запросов (31 день по 8 — 9,9 с; неделя отелей турфирмы — 1,8 с), не по ходу бота.
- Предел ответа поставщика (около 600 строк) и то, что один день Таиланда в него помещается (270 из 271 отеля Пхукета), проверены на Kompas, Алматы — Таиланд, 6–8 ночей, 2 взрослых. При 3–14 ночах или большой семье один день может не поместиться — тогда видна часть отелей дня (как сейчас видны первые дни окна).
- Признак `freightExternal` у туров без «block»/«GDS» в названии («(Air Arabia)», «SCAT Airlines(Fix)», «(FlyArystan)», «Almaty Phu Quoc Scat Airline») живьём не смотрелся.
- Модель с блоком «Чартер и регулярный рейс» и полем `regular_flight` (живой `ai-eval` не запускался).
- Поведение при выбранном направлении (`direction`) и основном поставщике без вариантов в его городах проверено тестом на подставном поставщике, не живьём.

## Настоящие выводы

Применено один раз к `stage-10-part-31` от `main` `a9092248`, 2026-11-25. Коммиты: `3fcd0ca0` (задача 1), `4255ce44` (2), `68a79980` (3), `3043fdb0` (4), `dc494dd9` (5), затем документы.

**Задача 1.** Тесты падают: `flight-kind.spec` (нет модуля), `samo-prices.spec` 3, `samo-offer-contents.spec` 1. После: `types-ok`; `flight-kind` 6/6, `samo-prices` 67/67, `samo-offer-contents` 26/26, `samo-codecs` 48/48, `samo-adapter-search` 37/37, `offer-contents` 14/14, `supplier-probe` 16/16; eslint — чисто; prettier перенёс 4 места — план выровнен.

**Задача 2.** Тесты падают: `setting-lines.spec` 1, `settings.spec` 2, `catalog-jobs.spec` 1, `settings.service.spec` 3 (команда `sed` — 4 замены). При применении: упал ещё `settings-api.int-spec` (значение по умолчанию `search.maxRequestsPerSearch` 6) — правка добавлена в шаг 1; в списке шага 4 не было файла `ru.spec.ts` — убран. После: `types-ok`, `admin-types-ok`; `setting-lines` 5/5, `settings.spec` 138/138, `settings-api.spec` 6/6, `search.spec` 23/23, `catalog-jobs` 2/2, `settings.service` 14/14, `suppliers.service` 3/3, админка `setting-text` 94/94, `search-text` 3/3, `settings-api.int-spec` 35/35, `supplier-limits.int-spec` 3/3; eslint — чисто; prettier перенёс 2 места теста — план выровнен.

**Задача 3.** Тесты падают: `search-plan.spec` 5. После: `types-ok`; `search-plan` 43/43; eslint, prettier — чисто.

**Задача 4.** Тесты падают: `country-suppliers.spec` (нет модуля), `search-days-suppliers.int-spec` 4 из 6. При применении: ожидание теста чартеров с отелем турфирмы было неверным (подставной ответ теста на запрос по id отдаёт те же три строки, отель турфирмы не возвращается) — исправлено в тесте и плане; тесты `search.int-spec` (8), `search-agency.int-spec` (13), `search-scope.int-spec` (10), `ai-tools.int-spec` (3) упали от новых умолчаний (дни и основной поставщик) — в их настройки добавлены прежние окна по неделе и «все поставщики» (правки в шаге 1), после этого они проходят без других изменений, то есть прежнее поведение при недельных окнах сохранено. После: `types-ok`; `country-suppliers` 3/3, `search-days-suppliers.int-spec` 6/6, `search.int-spec` 44/44, `search-agency` 14/14, `search-scope` 21/21, `search-budget` 4/4, `search-offers-scope` 3/3, `search-api` 21/21, `search-conversation` 3/3, `search-options` 12/12, `search-store` 14/14, `ai-tools.int-spec` 19/19, `test-chat-runner` 12/12; eslint — чисто; prettier перенёс 2 места сервиса и тесты — план выровнен. `hotel-variants.int-spec.ts` в репозитории нет — убран из команды шага 4.

**Задача 5.** Тесты падают: `prompt-additions-charter.spec` (нет файла 0069), `ai-tools.spec` 1, `migrate.int-spec` 4. После кода упали ещё счётчики и версии `system.sales`, которых план сначала не учёл: `migrate.int-spec` (числа миграций от 0045/0050/0053/0054/0059/0060/0062, тест 0068 — теперь применяются две миграции, тест 0050 → 0069, тест 0058), `deals-transfer`, `hotel-tables`, `prompts-api`, `prompts-store` (и повтор миграций до 0066 в нём — теперь и 0069), `ai-tables`, `ai-context.int-spec` — правки добавлены в шаг 1; добавлен тест «0069 повторно ничего не меняет, текст администратора получает блок один раз». После: `types-ok`; `prompt-additions-charter` 2/2, `prompt-additions` 14/14, `ai-tools.spec` 45/45, `ai-model-picks` 19/19, `settings-in-texts` 7/7, `migrate` 23/23, `ai-tables` 14/14, `prompts-store` 11/11, `prompts-api` 9/9, `prompts-edit-api` 5/5, `ai-context.int-spec` 10/10, `ai-run-log` 5/5, `eval-runs-api` 7/7, `deals-transfer` 22/22, `hotel-tables` 7/7, `hotel-text-migration` 4/4, `schema` 12/12; `drizzle-kit check` — «Everything's fine»; eslint, prettier — чисто.

**Соседние тесты одним прогоном** (`apps/api/src/search`, `src/ai`, `src/suppliers`, `src/catalog`, `src/settings`, `packages/contracts`, админка `settings`, `search`): 141 файл, 1 842 из 1 843 — упал известный `samo-prices.spec.ts › a large answer` (время под нагрузкой; отдельно проходит, 67/67).

**Проверка способа живьём (25.11, чтение).** 31 запрос по дню (01–31.01, Алматы — Таиланд, 6–8 ночей, 2 взрослых), 8 одновременно — 9,9 с, 100 строк у каждой даты; запрос отелей на неделю (77 отелей Андаманского моря и Ramada, 22–28.01, `32`) — 1 запрос, 1,8 с, Ramada By Wyndham Phuket Deevana — 26.01, 7 ночей, 2 318,07 USD, «а/к Sunday Airlines block», `freightExternal=N`. Месяц по новой схеме — 36 запросов (31 + 5 недель).

**Задача 6.** `pnpm typecheck` — Done (contracts, admin, api); eslint по всем изменённым файлам части — чисто; prettier (`.ts`, `.tsx`, `.json`, `.md`) — чисто; `drizzle-kit check` — «Everything's fine»; `pnpm build` — Done (admin, api; `check-no-eval: 46 chunks`); `e2e-smoke.sh` — 4 passed, ошибок в журнале 0; `check-files.mjs` — 0 расхождений. Полный `pnpm check` не запускался (задание координатора).

**Исправления итоговой проверки.** Чартер раньше двойников (дата с чартером не пропадает); «ни одного города направления у основного» — другие поставщики спрашиваются; один поиск по дням одновременно в процессе (`ConcurrencyLimit(1)`, срок поиска считается с очереди); поиск менеджера и одного отеля — прежние пределы 6 запросов и 2 одновременно; подсказка настройки «Поставщики по направлениям» — страна по-русски, как в каталоге. Причина пропуска «срок поиска истёк» среди значений контракта отсутствует — остаётся `request_cap`.
