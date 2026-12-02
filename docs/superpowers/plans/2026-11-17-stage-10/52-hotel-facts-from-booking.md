# Этап 10, часть 52 — справка об отеле с Booking: что рядом, пляж, удобства, номера

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок». Часть добавляет новые данные об отелях (таблица `hotel_facts`, миграция 0094), меняет то, что бот говорит клиенту об отеле и о пляже (инструменты, `AI_RULES`, правила продаж — миграция 0095), и порядок отелей турфирмы в списке по пляжу: одна итоговая проверка (opus). Полный `pnpm check` и `pnpm build` — один раз в конце части (задача 8).

**Источник.** «Задача 6» файла `.claude/tasks/task-3.md` (слова владельца 2026-12-01: «на такие вопросы пусть ищет инфо из букинга, а если ссылки на букинг нет - находит и оттуда берёт… Главное - дать достоверную инфо»), в урезанном виде по живой проверке координатора 01.12: **справка с Booking — да, фото с Booking — нет** (п. 7 задачи не делается: обычный запрос страницы Booking с сервера — 10 из 10 ответ 202 и проверка «не робот»; фото остаются со страницы туроператора, ссылка на страницу Booking — как сейчас).

**Откуда код.** Текст написан сразу с полным кодом; код отдельно не собирался. План применён один раз к ветке `stage-10-part-52` от `main` `5e21991a` (новые файлы — `apply-step.mjs`, правки — `apply-edits.mjs` по блокам «Было/Стало», числа миграций в тестах — командой шага), коммит на задачу; настоящие выводы — в конце плана.

## Что выяснено (код `main` `5e21991a`, пробы координатора 01.12)

1. **Ссылка Booking сейчас.** `BookingLinkFinder.find` — запрос Responses API модели `gpt-6-luna` (усилие `low`) со встроенным `web_search` (`allowed_domains: ['booking.com']`, `search_context_size: 'medium'`), ответ — JSON `{ url }`, с ним — что видел поиск (`results`: адрес, заголовок, отрывок, обрезанный до 4 000 знаков). Код берёт страницу только из увиденных адресов (`pickReviewPage`: сверка названия по заголовку, страны — по адресу, `checkBookingUrl` — по словам адреса). `HotelLinkSearch.run` — один раз на отель (строка `hotel_links` в `pending`), дневной предел — проходы `ai_runs` с `source = 'hotel_link'` за сутки по Бишкеку (`hotels.bookingDailyLimit`, на сервере 20) и дневной предел AI; цена — токены плюс `WEB_SEARCH_CALL_USD` (0,01) за поиск. Ищется: сразу при показе отеля клиенту (`HotelLinks.#ensure` ставит задание `hotel.link`, `AiTools.#withLinks` запускает поиск в процессе и ждёт его для обновления списка), в `get_offer_details` (ждёт до 15 с, `DETAILS_LINK_WAIT_MS`), ночью — `hotels.bookingNightly` отелей, показанных за 30 дней (часть 49, `queueBackfill`).
2. **Пробы координатора** (`bk-probe.out`, `bk-facts.out`, `bk-facts2.out`, 01.12, 10 страниц). Обычный запрос страницы — 202 и 2 КБ проверки «не робот». Веб-поиск «открой страницу» — один отрывок около 400 знаков, поля пустые. Веб-поиск «найди по названию» с `search_context_size: 'high'` — 1–2 поиска, 12–25 результатов, 20–46 тыс. знаков отрывков, 4–7 с, 0,011–0,022 USD за отель. Приходят стабильно удобства (10–13) и типы номеров (8–12), пометка Beachfront; расстояние до пляжа — не у каждого («150 metres from Patong Beach», «355 feet»); до аэропорта — «22 mi», «45-minute drive»; «что рядом» — 0–3 места; до центра — редко («15-minute walk»). Единицы вперемешку (поиск читает языковые версии `.en-gb.html`, `.th.html`, `.ru.html`). В результаты подмешиваются страницы других отелей (у Cape Dara — больше десятка) и поддомены (`bookitbutton.booking.com`, `w1.booking.com`, `business.booking.com`). Модель иногда пишет фразу, которой в отрывке нет целиком («Phuket International Airport: 22 mi» — в тексте есть «22 mi»).
3. **Где линия пляжа влияет на список, отбор и слова бота** (`beach_line`, `beachLine`, `beachLines`) — все места:
   1. `search/offer-pick.ts` — `byBeachLine` (шаг 1 `pickOffers`: отели турфирмы одной отметки — ближе к пляжу первыми) и `pickByLevels` (порядок отелей турфирмы в списке по уровням цены) — через `PickCandidate.beachLine`;
   2. `search/search.service.ts` — `#aiPage`: `candidateOf` (`beachLine` кандидата — из справки турфирмы), `beachLines` результата (обе ветки: с кандидатами и без);
   3. `ai/ai-tools.ts` — `#showList` (`beach_line` вариантов в ответе `search_tours`, `get_hotel_variants`, `find_hotel_tours`; `beachLines` для строки списка), `candidateView` в `#withCandidates` (`beach_line` кандидатов `status: choose`);
   4. `ai/offer-list.ts` — строка «🏖 1-я линия» / «🏖 2-я линия» под вариантом списка клиента (WhatsApp и Instagram, `beachLineText`, русский и кыргызский);
   5. `ai/ai-context.ts` — `AI_RULES` («Просят ближе к морю или первую линию — советуй варианты с beach_line 1…»); описание `search_tours` (`beach_line — линия пляжа по справке турфирмы`);
   6. `ai/eval/eval-world.ts` — копия `#aiPage` для проверочных диалогов;
   7. `priority-hotels/priority-hotels.ts` — `hotelIdsFor`: порядок отелей турфирмы в отдельном запросе к поставщику (сначала `first`, затем по линии), не больше `AGENCY_HOTELS_PER_REQUEST` = 100;
   8. `search/search-panel.ts` — `beachLine` отметки турфирмы в карточке страницы «Поиск туров» менеджера.
   Линия туроператора — не отдельное поле, а текст: `hotelAttributes` предложения («2-я береговая линия» — `hotel_features`), группы удобств страницы Kompas «Расстояние до моря», «Пляж» (`location`, `amenities`), фразы описания («Отель на первой линии», «пляж 300 м»).
4. **Сведения туроператора** — `HotelDetails.forOffer` (`supplier_hotel_details`: описание, расположение, трансфер, адрес, удобства с группами, номера, правила). У отелей Crystal Bay без пары страницы нет (`status: 'none'`, `get_hotel_info` — `no_info`).
5. **Правила.** `system.sales` на сервере — версия 27 после 0092, 14 594 знака (предел 20 000); правка владельца в правиле 1 — на месте. Строк о линии пляжа в нём после 0092 нет (`Отель советуй по данным варианта (agency_advice, beach_line…)` удалена 0092). Миграции правил 0089 и 0092 — по активному тексту, идемпотентны; 0089 дописывает блок, если его первой строки нет.
6. **Параллельно идёт часть 51** (миграция правил `0093`, поля `flight_*` в `get_offer_details`, `samo-adapter.ts`). Номера миграций этой части — 0094 и 0095 (даты в журнале — после места для 0093).
7. **Eval.** 200 сценариев, предел 220.

## Решения автора

1. **Шаг после ссылки, тем же способом.** `BookingLinkFinder.facts` — один запрос: та же модель, усилие `low`, `web_search` с `allowed_domains: ['booking.com']` и `search_context_size: 'high'` (на `medium` пробы не делались), указание «найди по названию и городу, читай только данную страницу этого отеля», строгая JSON-форма: `beachfront`, `beach_distance`, `center_distance`, `airport_distance`, `nearby` (место, расстояние), `amenities`, `rooms` (название, площадь, вид), `built`. Во входе — только адрес страницы, название, страна и курорт отеля (личных данных клиента нет).
2. **Достоверность — кодом** (`hotels/hotel-facts.ts`, `checkFacts`): (а) страницы этого отеля — те результаты, чей адрес приводится к сохранённой ссылке (`/hotel/<страна>/<slug>`, любой языковой суффикс и любой поддомен `*.booking.com`; `bookingPageOf`); нет ни одного с текстом — `rejected: no_page`; (б) отель — тот же: `pickReviewPage` по всем результатам с выбранной сохранённой страницей должен дать её же (иначе `rejected: other_hotel`); ссылку, поставленную менеджером, не перепроверяет; (в) текст — только отрывки этих страниц; (г) расстояние принимается, если в тексте есть то же число с той же единицей (футы, ярды, мили, метры, километры, минуты; «пешком»/«на машине» — тоже), у которого **своя подпись**: слова перед числом (назад до предыдущего числа, точки или заголовка, не дальше 60 знаков; после числа — только «from/to/от/до …») называют тему (пляж — beach/sea/пляж…, аэропорт — airport/аэропорт…, центр города — city/town centre, центр города, downtown) или место из «что рядом» стоит прямо перед числом; число из диапазона («1-2 km») и с пробелом тысяч («1 000 m») не принимается; слова, удобства и названия номеров — только отдельным словом («Spa» не из «spacious»), площадь и вид номера — в 200 знаках после его названия; `beachfront` — не из «not beachfront» и не из «Beachfront Suite»; текст отзывов гостей (фрагменты в кавычках «…», “…”, "…" и всё после «Guest review:» до точки) при сверке отбрасывается (`withoutReviews`) (пляж — beach/sea/пляж…, аэропорт — airport/аэропорт…, центр — centre/центр/city…; названия самого отеля при этом вычеркнуты: «Andaman **Beach** Hotel» не делает пляжем любое число) или с названием места (`nearby`); место «что рядом» — если его название есть в тексте дословно (без расстояния — место остаётся, расстояние `null`); удобство, название номера, площадь, вид, год постройки — дословно; `beachfront: true` — только если модель так сказала и слово Beachfront / «на берегу» есть в тексте не внутри названия отеля или номера. Остальное отбрасывается. Ничего не осталось — `empty`. Сравнение — без учёта регистра, вида пробелов, кавычек и тире.
3. **Единицы для клиента** (`distanceWords`): метры и километры — как написано («150 м», «2,3 км»); футы, ярды, мили — в метрах, «около»: до 995 м — до десятков метров («355 feet» → «около 110 м», «732 feet» → «около 220 м»), до 10 км — до десятой («1.7 mi» → «около 2,7 км»), дальше — целыми («22 mi» → «около 35 км»); минуты остаются временем («15-minute walk» → «15 минут пешком», «45-minute drive» → «45 минут на машине»), в расстояние не превращаются. Хранится число с единицей страницы (`355 ft`, `15 min walk`), слова — при выдаче.
4. **Хранение** — новая таблица `hotel_facts` (миграция 0094, только добавляющая): строка на отель (`hotel_link_id` → `hotel_links`, отель-представитель пары, как у ссылки) и источник (`source = 'booking'`), страница, на которой прочитано (`page_url`), итог (`found`/`empty`/`rejected`), принятое (`facts`), ответ модели как есть (`answer`, до 20 000 знаков) и что видел поиск (`seen`: адреса и заголовки результатов — до 40, отрывки рядом с каждым принятым сведением — до 40 по 300 знаков), когда прочитано (`read_at`). Сведения Kompas (`supplier_hotel_details`) не трогаются. Срок годности: `found` — 90 дней, `empty`/`rejected` — 14 (поиск мог не вернуть страницу случайно), затем — перечитать при следующем вопросе; ссылка сменилась (менеджер) — справка той страницы не отдаётся и читается заново. До удачного перечтения старая справка отдаётся (расстояния не меняются; лучше, чем ничего).
5. **Когда читать** (`HotelLinkSearch.readFacts`): (а) по требованию — `get_offer_details` и `get_hotel_info` (справки нет, устарела или ссылки ещё нет — сначала обычный поиск ссылки, сразу за ним справка), ход ждёт справку до 10 с (`HOTEL_FACTS_WAIT_MS`, вместе с ожиданием ссылки 15 с — не дольше прежнего), не успела — ответ по сведениям туроператора, справка дочитывается в фоне; (б) заранее в фоне — для отелей списка, ушедшего клиенту (`#withLinks`: `search_tours`, `get_hotel_variants`, `find_hotel_tours`), без ожидания, и только пока проходов за сутки меньше **половины** `hotels.bookingDailyLimit` (вторая половина — вопросам клиентов: при пределе 20 список из 5 отелей иначе съел бы его за четыре подборки). Ночью справки не читаются: ночная очередь части 49 (`hotels.bookingNightly`, `queueBackfill`) остаётся очередью ссылок; второй очереди нет — справка читается в процессе хода, как ссылка в `get_offer_details` (`HotelLinkSearch`, один проход на отель за раз — `#reading`).
6. **Расход.** Справка — отдельный проход `ai_runs` с новым источником `hotel_facts` (страница «AI» → «Расход» показывает его отдельной меткой «справки отелей»); цена — токены по цене модели плюс 0,01 USD за каждый поиск, как у ссылки. Дневной предел `hotels.bookingDailyLimit` считает проходы **обоих** источников; дневной предел AI — общий. Оценка: справка — 1–2 поиска, 13–19 тыс. токенов входа, около 0,5 тыс. выхода — **0,011–0,022 USD на отель** (пробы); диалог с подборкой из 5 новых отелей и вопросами о двух — до 5 справок заранее (если позволяет половина предела) — **до 0,11 USD**, повторные вопросы о тех же отелях — бесплатно 90 дней. Ссылка, если её ещё не было, — как раньше (около 0,01–0,02 USD).
7. **Что получает модель** (`ai/hotel-facts-for-ai.ts`): в `get_offer_details` и `get_hotel_info` — `beachfront` (только когда есть сведение о пляже: `true` — на берегу, иначе `false` и `beach_distance`), `beach_distance`, `center_distance`, `airport_distance` (словами для клиента), `nearby` (`place`, `distance`), `booking_facts` (`amenities`, `rooms` — `name`, `size`, `view`, `built`); полей нет — справки нет. Где сведение Booking есть, то же сведение туроператора из ответа убирается: о пляже — «N-я береговая линия» и фразы с линией, фразы о море или пляже с расстоянием (описание, расположение, трансфер, удобства, `hotel_features`); об аэропорте и центре — фразы с расстоянием до них. В `search_tours` (и других списках) и у кандидатов `choose` — `beachfront` и `beach_distance` вместо `beach_line`, если у отеля есть сведение Booking о пляже. Объяснение полей — в описании `get_hotel_info` (описание `get_offer_details` и `search_tours` — длинные строки, которые правит и часть 51: не трогаются) и в `AI_RULES`.
8. **Линия пляжа — один порядок источников** (`beachLineOf`): сведение Booking о пляже → `beachfront: true` — линия 1; Booking говорит, что не на берегу, — не первая (первая линия турфирмы становится второй, любая другая остаётся линией турфирмы); нет сведения Booking — линия справки турфирмы. Переведены: отбор (`search.service.ts` `#aiPage` → `pickOffers`/`pickByLevels`), строка списка клиента («🏖 1-я линия» только при `beachfront: true`; при `false` строки нет — слово «линия» не употребляется), `beach_line` в ответах модели (не отдаётся, когда есть сведение Booking), `AI_RULES`. **Не переведены:** `priority-hotels.ts` `hotelIdsFor` — порядок важен лишь сверх 100 отелей турфирмы в одном запросе (столько в одном направлении нет), а место в списке решает `pickOffers` уже с Booking; `search-panel.ts` — карточка менеджера показывает справку турфирмы как есть (это её данные, не слова бота); `eval-world.ts` — порядок отелей проверочного мира по линии турфирмы не меняется (в новых сценариях у отелей со справкой Booking нет отметки турфирмы).
9. **Правила** — миграция **0095**: блок «Об отеле: что рядом, пляж, удобства» в конец активного `system.sales`, только если его первой строки нет (как 0089); текст длиннее 20 000 — не трогается. Правка владельца в правиле 1 не затрагивается. `AI_RULES` (код): строка совета — `beachfront`, `beach_distance` рядом с `beach_line`, «первая линия» — по `beachfront`.
10. **Проверочные диалоги** — 4 новых (200 → 204): отель со справкой Booking («что рядом?», «далеко ли пляж?», «что есть в номере?»), без неё, отель Crystal Bay без страницы туроператора со справкой, «первая линия» при `beachfront`. Справка проверочного мира — у ссылок мира (`factsFor`), отдельной настройкой сценария `hotelFacts`.

## Global Constraints

1. После каждой задачи — типы (`pnpm --filter <пакет> exec tsc --noEmit -p tsconfig.json`), eslint и prettier по изменённым файлам, затронутые тесты по одному файлу (`pnpm exec vitest run <файл>`); тесты с базой — по одному файлу (Mac 8 ГБ); перед каждым запуском vitest — нет ли чужого прогона: `ps -Ao command | grep "node .*vitest" | grep -v grep`. Полный `pnpm check` и `pnpm build` — один раз в задаче 8.
2. Настоящих запросов в OpenAI и к Booking нет: образцы — из выводов проб координатора (адреса, числа, названия — дословно из `bk-facts2.out`; связный текст отрывков сокращён). Живые поставщики и сервер не используются. Известный нестабильный `samo-prices.spec › a large answer` не чинится.
3. Не ломаются части 47 (`flight_kind`, места, экскурсии), 49 (ночная очередь, повтор инструментов, `ai_tool_traces`), 50; область части 51 (`samo-adapter.ts`, `flight_*`) не трогается, правки общих файлов (`ai-tools.ts`, `prompt-additions.ts`, карта этапа) — короткие и только об отеле.

Инструменты применения: `T="/Users/gulbadam/Desktop/Own/untitled folder/.superpowers/stage3-wip/plan-tools"`, `P=docs/superpowers/plans/2026-11-17-stage-10/52-hotel-facts-from-booking.md`, рабочая папка — корень ветки.

---

### Task 1: Справка — что код принимает из ответа поиска, единицы, порядок источников пляжа

**Files:**
- Create: `apps/api/src/hotels/hotel-facts.ts`, `apps/api/src/hotels/hotel-facts.spec.ts`

- [ ] **Step 1: Тест**

Создайте `apps/api/src/hotels/hotel-facts.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  beachLineOf,
  bookingBeachOf,
  bookingPageOf,
  checkFacts,
  distanceWords,
  type FactsAnswer,
  factsFresh,
  NO_FACTS,
  readStoredFacts,
} from './hotel-facts.js';
import type { ReviewHotel, SearchResultPage } from './review-page.js';

/*
 * The facts of a hotel at Booking.com (stage 10, part 52) on the samples of the probes of the
 * coordinator of 01.12.2026 (`bk-facts2.out`): the addresses, the numbers and the names are those
 * the web search gave word for word; the text around them is cut short.
 */

const TH = (names: string[]): ReviewHotel => ({ names, country: 'Таиланд', countryCode: 'th' });
const NOTHING: FactsAnswer = {
  beachfront: null,
  beach_distance: null,
  center_distance: null,
  airport_distance: null,
  nearby: [],
  amenities: [],
  rooms: [],
  built: null,
};

const ANDAMAN =
  'https://www.booking.com/hotel/th/andaman-beach-hotel-phuket-handwritten-collection.html';
const ANDAMAN_RESULTS: SearchResultPage[] = [
  {
    url: 'https://www.booking.com/hotel/th/andaman-beach-hotel-phuket-handwritten-collection.en-gb.html',
    title: 'Andaman Beach Hotel Phuket - Handwritten Collection, Patong (updated prices 2026)',
    snippet:
      'The hotel is in a great location, with shops, restaurants, and the beach all nearby. ## Hotel surroundings What’s nearby Patong Beach 355 feet Kalim Beach 732 feet Bangla Road Patong Boxing Stadium 1.7 mi Closest airports Phuket International Airport 22 mi ## Most popular facilities Outdoor swimming pool Non-smoking rooms Fitness center Room service Restaurant Free WiFi Free parking 24-hour front desk Bar Room Type | Number of guests Deluxe King Room with Balcony and Sea View1 king bed | Superior King Room with Balcony and Pool View1 king bed',
  },
  {
    url: 'https://bookitbutton.booking.com/hotel/th/andaman-beach-hotel-phuket-handwritten-collection.th.html?aid=9',
    title: null,
    snippet: 'Andaman Beach Hotel Phuket สนามมวยป่าตอง 1.7 mi',
  },
  {
    url: 'https://www.booking.com/hotel/th/i-am-patong.html?came_from_hotel_review=1&keep_landing=1',
    title: 'I Am Patong, Patong Beach (updated prices 2026)',
    snippet:
      'What’s nearby Bangla Road 0.2 mi Jungceylon 0.4 mi Phuket International Airport 21 mi',
  },
  {
    url: 'https://business.booking.com/storage/c4b7e98314184ed76c587a74734b9a71f713c14f75e0593a25b82',
    title: null,
    snippet: 'Booking.com for Business',
  },
];
const ANDAMAN_ANSWER: FactsAnswer = {
  ...NOTHING,
  beach_distance: '355 feet',
  // Only on the page of another hotel.
  center_distance: '0.4 mi',
  // The phrase is not on the page whole: the number with its unit is.
  airport_distance: 'Phuket International Airport: 22 mi',
  nearby: [
    { place: 'Patong Boxing Stadium', distance: '1.7 mi' },
    { place: 'Kalim Beach', distance: '' },
    { place: 'Bangla Road', distance: null },
    // Only on the page of another hotel.
    { place: 'Jungceylon', distance: '0.4 mi' },
    // Not anywhere.
    { place: 'Phuket Old Town', distance: '9 mi' },
  ],
  amenities: [
    'Outdoor swimming pool',
    'Non-smoking rooms',
    'Fitness center',
    'Room service',
    'Restaurant',
    'Free WiFi',
    'Free parking',
    '24-hour front desk',
    'Bar',
    'Private beach area',
  ],
  rooms: [
    { name: 'Deluxe King Room with Balcony and Sea View', size: '32 m²', view: 'Sea View' },
    { name: 'Junior King Suite with Balcony', size: null, view: null },
  ],
};

const SUITES = 'https://www.booking.com/hotel/th/andaman-beach-suites.html';
const SUITES_RESULTS: SearchResultPage[] = [
  {
    url: 'https://www.booking.com/hotel/th/andaman-beach-suites.th.html',
    title: null,
    snippet:
      'Andaman Beach Suites Hotel ห่างจากหาดป่าตองเพียง 150 เมตร มีทิวทัศน์ทะเลอันดามัน (Andaman Sea) และสระว่ายน้ำ',
  },
  {
    url: 'https://www.booking.com/hotel/th/andaman-beach-suites.en-gb.html',
    title: 'Andaman Beach Suites Hotel, Patong Beach (updated prices 2026)',
    snippet:
      'Andaman Beach Suites Hotel is 150 metres from Patong Beach and offers views of the Andaman Sea and a swimming pool. Jungceylon Shopping Centre and Bangla Road are a 15-minute walk away. Phuket International Airport is a 45-minute drive from the hotel. Most popular facilities 3 swimming pools Free WiFi Airport shuttle Family rooms Fitness centre',
  },
  {
    url: 'https://w1.booking.com/hotel/th/andaman-beach-suites.en-gb.html?aid=100000&label=gen173nr-',
    title: null,
    snippet: 'Deluxe Sea View 484 feet Superior Room',
  },
  {
    url: 'https://www.booking.com/hotel/th/andaman-beach-suites-patong-beach.en-gb.html',
    title: 'Andaman Beach Suites Patong Beach, Patong Beach (updated prices 2026)',
    snippet: 'Patong Beach 50 m',
  },
  {
    url: 'https://www.booking.com/hotel/th/andaman-white-beach-resort.en-gb.html',
    title: 'Andaman White Beach Resort, Nai Thon Beach (updated prices 2026)',
    snippet: 'Nai Thon Beach 100 m',
  },
];
const SUITES_ANSWER: FactsAnswer = {
  ...NOTHING,
  beachfront: false,
  beach_distance: '150 metres from Patong Beach',
  center_distance: 'Jungceylon Shopping Centre and Bangla Road are a 15-minute walk away',
  airport_distance: '45-minute drive from Phuket International Airport',
  // The distance is of another hotel's page; the place is on this one.
  nearby: [{ place: 'Patong Beach', distance: '50 m' }],
  amenities: ['3 swimming pools', 'Free WiFi', 'Airport shuttle'],
};

const CAPE_DARA = 'https://www.booking.com/hotel/th/cape-dara-resort.html';
const capeDara = (badge: boolean): SearchResultPage[] => [
  {
    url: 'https://www.booking.com/hotel/th/cape-dara-resort.en-gb.html?age=0&dist=0&keep_landing=1',
    title: 'Cape Dara Resort, Pattaya North (updated prices 2026)',
    snippet: `Reserve We Price Match${badge ? ' Beachfront' : ''} Travel Proud ## Cape Dara Resort Pattaya 256 Dara Beach, Soi 20, Pattaya-Naklua Road, 20150 Pattaya North, Thailand Most popular facilities 2 swimming pools Non-smoking rooms Fitness centre Airport shuttle Room service Dara Beachfront Suite with Club Benefits with Sea View`,
  },
  {
    url: 'https://www.booking.com/hotel/za/modern-sea-and-mountain-view-apartment-gordons-bay.html',
    title: 'Modern Sea and Mountain View Apartment, Gordon’s Bay',
    snippet: 'Beachfront 100m from the beach',
  },
];
const CAPE_DARA_ANSWER: FactsAnswer = {
  ...NOTHING,
  beachfront: true,
  airport_distance: 'Suvarnabhumi International Airport: 45 minutes from the resort',
  amenities: ['2 swimming pools', 'Fitness centre'],
  rooms: [
    { name: 'Dara Beachfront Suite with Club Benefits with Sea View', size: null, view: null },
  ],
};

describe('the facts of a hotel at Booking.com (stage 10, part 52)', () => {
  it('keeps of the answer only what the page of this very hotel says word for word', () => {
    const check = checkFacts({
      answer: ANDAMAN_ANSWER,
      results: ANDAMAN_RESULTS,
      pageUrl: ANDAMAN,
      hotel: TH(['Andaman Beach Hotel Phuket', 'Andaman Beach Hotel']),
      manual: false,
    });

    expect(check.status).toBe('found');
    if (check.status !== 'found') return;
    expect(check.facts).toEqual({
      beachfront: false,
      beach: '355 ft',
      // A number of another hotel's page is not this hotel's.
      center: null,
      airport: '22 mi',
      nearby: [
        { place: 'Patong Boxing Stadium', distance: '1.7 mi' },
        { place: 'Kalim Beach', distance: null },
        { place: 'Bangla Road', distance: null },
      ],
      amenities: [
        'Outdoor swimming pool',
        'Non-smoking rooms',
        'Fitness center',
        'Room service',
        'Restaurant',
        'Free WiFi',
        'Free parking',
        '24-hour front desk',
        'Bar',
      ],
      rooms: [{ name: 'Deluxe King Room with Balcony and Sea View', size: null, view: 'Sea View' }],
      built: null,
    });
    // The pages of the hotel, a subdomain and a language among them; the others are not.
    expect(check.pages).toEqual([
      'https://www.booking.com/hotel/th/andaman-beach-hotel-phuket-handwritten-collection.en-gb.html',
      'https://bookitbutton.booking.com/hotel/th/andaman-beach-hotel-phuket-handwritten-collection.th.html?aid=9',
    ]);
    // What the search saw by each fact taken: a piece of the text around it.
    expect(check.evidence.find((one) => one.fact === 'beach')?.text).toContain('355 feet');
    expect(check.evidence.find((one) => one.fact === 'airport')?.text).toContain('airport 22 mi');
  });

  it('reads the distances a page gives in words, the minutes as time; a number of another hotel’s page is dropped', () => {
    const check = checkFacts({
      answer: SUITES_ANSWER,
      results: SUITES_RESULTS,
      pageUrl: SUITES,
      hotel: TH(['Andaman Beach Suites']),
      manual: false,
    });

    expect(check.status).toBe('found');
    if (check.status !== 'found') return;
    expect(check.facts).toMatchObject({
      beachfront: false,
      beach: '150 m',
      center: null,
      airport: '45 min drive',
      nearby: [{ place: 'Patong Beach', distance: null }],
      amenities: ['3 swimming pools', 'Free WiFi', 'Airport shuttle'],
    });
    expect(check.pages).toHaveLength(3);
  });

  it('takes «beachfront» only when the page marks it, not of the name of a room; a distance not on the page is dropped', () => {
    const hotel = TH(['Cape Dara Resort']);
    const marked = checkFacts({
      answer: CAPE_DARA_ANSWER,
      results: capeDara(true),
      pageUrl: CAPE_DARA,
      hotel,
      manual: false,
    });
    expect(marked.status === 'found' && marked.facts).toMatchObject({
      beachfront: true,
      beach: null,
      airport: null,
      amenities: ['2 swimming pools', 'Fitness centre'],
    });
    const unmarked = checkFacts({
      answer: CAPE_DARA_ANSWER,
      results: capeDara(false),
      pageUrl: CAPE_DARA,
      hotel,
      manual: false,
    });
    expect(unmarked.status === 'found' && unmarked.facts.beachfront).toBe(false);
  });

  it('takes a distance only of its own subject or place, «beachfront» not of «not beachfront», a word only as a word (stage 10, part 52, the final review)', () => {
    const check = checkFacts({
      answer: {
        ...NOTHING,
        beachfront: true,
        beach_distance: '1.7 mi',
        center_distance: '22 mi',
        airport_distance: '1.7 mi',
        nearby: [{ place: 'Patong Beach', distance: '22 mi' }],
        amenities: ['Spa'],
        rooms: [{ name: 'Junior King Suite with Balcony', size: '32 m²', view: null }],
      },
      results: [
        {
          ...ANDAMAN_RESULTS[0]!,
          snippet: `${ANDAMAN_RESULTS[0]!.snippet} Spacious rooms. Deluxe King Room 32 m². Guest review: not beachfront, but the beach is close. Junior King Suite with Balcony`,
        },
      ],
      pageUrl: ANDAMAN,
      hotel: TH(['Andaman Beach Hotel Phuket', 'Andaman Beach Hotel']),
      manual: false,
    });
    expect(check.status === 'found' && check.facts).toMatchObject({
      beachfront: false,
      beach: null,
      center: null,
      airport: null,
      nearby: [{ place: 'Patong Beach', distance: null }],
      amenities: [],
      rooms: [{ name: 'Junior King Suite with Balcony', size: null, view: null }],
    });
  });

  it('leaves out what a guest wrote: a review in quotes or after «Guest review:» is no distance and no mark of the beach (stage 10, part 52, the final review)', () => {
    const check = checkFacts({
      answer: {
        ...NOTHING,
        beachfront: true,
        beach_distance: '50 m',
        amenities: ['Free WiFi', 'Sauna'],
      },
      results: [
        {
          ...ANDAMAN_RESULTS[0]!,
          snippet: `${ANDAMAN_RESULTS[0]!.snippet} “The hotel is beachfront and 50 m from the beach” — a guest. «Beach 50 m, sauna» — гость. Guest review: beachfront, 50 m to the beach and a sauna. Next sentence.`,
        },
      ],
      pageUrl: ANDAMAN,
      hotel: TH(['Andaman Beach Hotel Phuket', 'Andaman Beach Hotel']),
      manual: false,
    });
    expect(check.status === 'found' && check.facts).toMatchObject({
      beachfront: false,
      beach: null,
      amenities: ['Free WiFi'],
    });
  });

  it('refuses the page of another hotel and a search without the page; a page with nothing taken is empty', () => {
    // The page kept is of another hotel than the one asked about.
    expect(
      checkFacts({
        answer: SUITES_ANSWER,
        results: SUITES_RESULTS,
        pageUrl: SUITES,
        hotel: TH(['Cape Dara Resort']),
        manual: false,
      }),
    ).toEqual({ status: 'rejected', reason: 'other_hotel' });
    // A manager set the page: the names are not checked again.
    expect(
      checkFacts({
        answer: SUITES_ANSWER,
        results: SUITES_RESULTS,
        pageUrl: SUITES,
        hotel: TH(['Cape Dara Resort']),
        manual: true,
      }).status,
    ).toBe('found');
    // The search saw other hotels only.
    expect(
      checkFacts({
        answer: SUITES_ANSWER,
        results: SUITES_RESULTS.slice(3),
        pageUrl: SUITES,
        hotel: TH(['Andaman Beach Suites']),
        manual: false,
      }),
    ).toEqual({ status: 'rejected', reason: 'no_page' });
    // The page, but nothing of the answer on it.
    const empty = checkFacts({
      answer: { ...NOTHING, beachfront: true, beach_distance: '10 m', amenities: ['Casino'] },
      results: SUITES_RESULTS,
      pageUrl: SUITES,
      hotel: TH(['Andaman Beach Suites']),
      manual: false,
    });
    expect(empty).toMatchObject({ status: 'empty', facts: NO_FACTS, evidence: [] });
  });

  it('keeps at most 8 places, 15 facilities and 12 rooms, each once', () => {
    const many = Array.from({ length: 20 }, (_, at) => `Place number ${at + 10}`);
    const results: SearchResultPage[] = [
      {
        url: SUITES,
        title: 'Andaman Beach Suites Hotel, Patong Beach',
        snippet: many.join(' . '),
      },
    ];
    const check = checkFacts({
      answer: {
        ...NOTHING,
        nearby: many.map((place) => ({ place, distance: null })),
        amenities: [...many, many[0]!],
        rooms: many.map((name) => ({ name, size: null, view: null })),
      },
      results,
      pageUrl: SUITES,
      hotel: TH(['Andaman Beach Suites']),
      manual: false,
    });
    expect(check.status === 'found' && check.facts.nearby).toHaveLength(8);
    expect(check.status === 'found' && check.facts.amenities).toHaveLength(15);
    expect(check.status === 'found' && check.facts.rooms).toHaveLength(12);
  });

  it('tells the distance in metres and kilometres, about, and the minutes as minutes', () => {
    const cases: [string, string | null][] = [
      ['355 ft', 'около 110 м'],
      ['355 feet', 'около 110 м'],
      ['732 feet', 'около 220 м'],
      ['550 ft', 'около 170 м'],
      ['5 ft', 'около 10 м'],
      ['22 mi', 'около 35 км'],
      ['1.7 mi', 'около 2,7 км'],
      ['0.9 mi', 'около 1,4 км'],
      ['2,350 ft', 'около 720 м'],
      ['300 yards', 'около 270 м'],
      ['150 m', '150 м'],
      ['150 metres from Patong Beach', '150 м'],
      ['2.3 km', '2,3 км'],
      ['15 min walk', '15 минут пешком'],
      ['1 min walk', '1 минута пешком'],
      ['45 min drive', '45 минут на машине'],
      ['22 min', '22 минуты'],
      ['1 000 m', null],
      ['1-2 km', null],
      ['near the beach', null],
    ];
    for (const [raw, words] of cases) expect([raw, distanceWords(raw)]).toEqual([raw, words]);
  });

  it('reads a page of booking.com on any of its hosts and in any language, nothing else', () => {
    for (const url of [
      'https://www.booking.com/hotel/th/cape-dara-resort.en-gb.html?aid=9',
      'https://bookitbutton.booking.com/hotel/th/cape-dara-resort.html',
      'https://w1.booking.com/hotel/th/cape-dara-resort.ru.html',
      'https://booking.com/hotel/th/cape-dara-resort.html',
    ]) {
      expect(bookingPageOf(url)).toBe(CAPE_DARA);
    }
    for (const url of [
      'https://business.booking.com/storage/c4b7e98',
      'https://www.booking.com/region/th/pattaya.html',
      'https://booking.com.evil.example/hotel/th/cape-dara-resort.html',
      'http://www.booking.com/hotel/th/cape-dara-resort.html',
      'not a link',
    ]) {
      expect(bookingPageOf(url)).toBeUndefined();
    }
  });

  it('takes the beach of Booking.com before the agency’s line: on the beach — the first line, not on it — the second for the agency’s first, else the agency’s; none — the agency’s', () => {
    const facts = (beachfront: boolean, beach: string | null) => ({
      ...NO_FACTS,
      beachfront,
      beach,
    });
    expect(bookingBeachOf(facts(true, null))).toEqual({ beachfront: true, distance: null });
    expect(bookingBeachOf(facts(false, '355 ft'))).toEqual({
      beachfront: false,
      distance: 'около 110 м',
    });
    expect(bookingBeachOf(facts(false, null))).toBeUndefined();
    expect(bookingBeachOf(undefined)).toBeUndefined();
    expect(beachLineOf(bookingBeachOf(facts(true, null)), 3)).toBe(1);
    expect(beachLineOf(bookingBeachOf(facts(false, '355 ft')), 1)).toBe(2);
    expect(beachLineOf(bookingBeachOf(facts(false, '355 ft')), 3)).toBe(3);
    expect(beachLineOf(bookingBeachOf(facts(false, '355 ft')), null)).toBeNull();
    expect(beachLineOf(undefined, 1)).toBe(1);
    expect(beachLineOf(undefined, null)).toBeNull();
  });

  it('keeps the facts 90 days, a read that found nothing 14; reads back only what it wrote', () => {
    const now = new Date('2026-12-02T00:00:00Z');
    const ago = (days: number) => new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
    expect(factsFresh({ status: 'found', readAt: ago(89) }, now)).toBe(true);
    expect(factsFresh({ status: 'found', readAt: ago(90) }, now)).toBe(false);
    expect(factsFresh({ status: 'empty', readAt: ago(13) }, now)).toBe(true);
    expect(factsFresh({ status: 'rejected', readAt: ago(14) }, now)).toBe(false);
    expect(readStoredFacts({ ...NO_FACTS, beach: '355 ft' })).toEqual({
      ...NO_FACTS,
      beach: '355 ft',
    });
    expect(readStoredFacts({ beach: 1 })).toBeUndefined();
  });
});
```

Применение: `node $T/apply-step.mjs $P 1 1 .`

- [ ] **Step 2: Тест падает**

```bash
pnpm exec vitest run apps/api/src/hotels/hotel-facts.spec.ts 2>&1 | grep -E "Tests |FAIL|Error" | head -4
```

Expected: FAIL — модуля `./hotel-facts.js` нет.

- [ ] **Step 3: Код**

Создайте `apps/api/src/hotels/hotel-facts.ts`:

```ts
import { BOOKING_HOTEL_URL_PREFIX } from '@amin/contracts';
import * as z from 'zod';
import { pickReviewPage, type ReviewHotel, type SearchResultPage } from './review-page.js';

/*
 * The facts of a hotel at Booking.com (stage 10, part 52 — the owner, 2026-12-01: «на такие
 * вопросы пусть ищет инфо из букинга… Главное - дать достоверную инфо»): the web search of OpenAI
 * reads the page of the hotel kept in `hotel_links` (BookingLinkFinder.facts) and answers in a
 * fixed JSON form; the code keeps of it only what the texts of that very page say word for word
 * (checkFacts): the page of the hotel (any language, any host of booking.com), a number with its
 * unit near the word of its subject, a name of a place, a facility, a room. Our server never opens
 * a page of Booking.com. Pure functions.
 */

/** The facts found are read again after this many days (the owner's term). */
export const HOTEL_FACTS_MAX_AGE_DAYS = 90;
/** A read that found nothing of the page is tried again after this many days. */
export const HOTEL_FACTS_RETRY_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;
/** What is kept at most: the places of «What's nearby», the facilities, the rooms. */
export const HOTEL_FACTS_MAX = { nearby: 8, amenities: 15, rooms: 12 } as const;
/** How far from the word of its subject (or the name of its place) a distance may stand. */
const NEAR = 120;
/** How far back the words that name a distance may begin (labelOf). */
const LABEL = 60;
/** What ends the words that name a distance: a full stop, a heading, a mark of a list. */
const LABEL_END = /[.!?|#•·\n]/u;
/** The words after a distance that name its place: «150 metres from Patong Beach». */
const LABEL_AFTER =
  /^'?\s*(?:walk|drive|on foot|by car|пешком|езды)?\s*(?:away\s+)?(?:from|to|от|до)\s+(?:the\s+)?/u;

/** A room as the page names it, with its size and view when written. */
export interface HotelFactRoom {
  name: string;
  size: string | null;
  view: string | null;
}

/**
 * The facts of a hotel taken from its page. A distance is the number and the unit of the page —
 * `355 ft`, `22 mi`, `150 m`, `2.3 km`, `15 min walk`, `45 min drive` (distanceWords tells it to
 * the customer); null — the page says none.
 */
export interface HotelFacts {
  /** The page marks the hotel as on the beach. */
  beachfront: boolean;
  beach: string | null;
  center: string | null;
  airport: string | null;
  nearby: { place: string; distance: string | null }[];
  amenities: string[];
  rooms: HotelFactRoom[];
  /** The year it was built or renovated, as written. */
  built: string | null;
}

export const NO_FACTS: HotelFacts = {
  beachfront: false,
  beach: null,
  center: null,
  airport: null,
  nearby: [],
  amenities: [],
  rooms: [],
  built: null,
};

const line = (max: number) => z.string().max(max);
/** What the model answers (BookingLinkFinder's form), read leniently: a field not right is none. */
export const FactsAnswerSchema = z.object({
  beachfront: z.boolean().nullable().catch(null),
  beach_distance: line(300).nullable().catch(null),
  center_distance: line(300).nullable().catch(null),
  airport_distance: line(300).nullable().catch(null),
  nearby: z
    .array(z.object({ place: line(200), distance: line(200).nullable() }))
    .max(50)
    .catch([]),
  amenities: z.array(line(200)).max(80).catch([]),
  rooms: z
    .array(z.object({ name: line(200), size: line(100).nullable(), view: line(200).nullable() }))
    .max(50)
    .catch([]),
  built: line(200).nullable().catch(null),
});
export type FactsAnswer = z.infer<typeof FactsAnswerSchema>;

const StoredFactsSchema = z.object({
  beachfront: z.boolean(),
  beach: z.string().nullable(),
  center: z.string().nullable(),
  airport: z.string().nullable(),
  nearby: z.array(z.object({ place: z.string(), distance: z.string().nullable() })),
  amenities: z.array(z.string()),
  rooms: z.array(
    z.object({ name: z.string(), size: z.string().nullable(), view: z.string().nullable() }),
  ),
  built: z.string().nullable(),
});

/** The facts as `hotel_facts.facts` keeps them; undefined for anything else. */
export function readStoredFacts(value: unknown): HotelFacts | undefined {
  const parsed = StoredFactsSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

/** Any host of booking.com: `www`, `bookitbutton`, `w1`… */
const BOOKING_ANY_HOST = /^(?:[a-z0-9-]+\.)*booking\.com$/u;
/** `/hotel/th/cape-dara-resort.en-gb.html`: the country, the name, the language (dropped). */
const BOOKING_PAGE_PATH =
  /^\/hotel\/([a-z]{2})\/([a-z0-9-]+?)(?:\.[a-z]{2}(?:-[a-z]{2})?)?\.html$/u;

/**
 * The page of a hotel a result of the search is, in the canonical form of `hotel_links`
 * (`https://www.booking.com/hotel/<country>/<name>.html`): any host of booking.com, any language,
 * any query; undefined for anything else.
 */
export function bookingPageOf(input: string): string | undefined {
  if (!URL.canParse(input)) return undefined;
  const url = new URL(input);
  if (url.protocol !== 'https:' || !BOOKING_ANY_HOST.test(url.hostname)) return undefined;
  const match = BOOKING_PAGE_PATH.exec(url.pathname);
  return match === null ? undefined : `${BOOKING_HOTEL_URL_PREFIX}${match[1]}/${match[2]}.html`;
}

/** A text compared word for word: one case, one kind of space, of quote and of dash. */
function plainText(text: string): string {
  return text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[’‘`´]/gu, "'")
    .replace(/[‐‑‒–—]/gu, '-')
    .replace(/\s+/gu, ' ')
    .trim();
}

type Unit = 'm' | 'km' | 'ft' | 'yd' | 'mi' | 'min';
const UNIT_WORDS: Readonly<Record<Unit, readonly string[]>> = {
  m: ['metres', 'meters', 'metre', 'meter', 'm', 'метров', 'метра', 'метр', 'м'],
  km: [
    'kilometres',
    'kilometers',
    'kilometre',
    'kilometer',
    'km',
    'километров',
    'километра',
    'километр',
    'км',
  ],
  ft: ['feet', 'foot', 'ft'],
  yd: ['yards', 'yard', 'yd'],
  mi: ['miles', 'mile', 'mi'],
  min: ['minutes', 'minute', 'mins', 'min', 'минут', 'минуты', 'минута', 'мин'],
};
const UNIT_OF = new Map<string, Unit>(
  (Object.entries(UNIT_WORDS) as [Unit, readonly string[]][]).flatMap(([unit, words]) =>
    words.map((word) => [word, unit] as const),
  ),
);
/** A number with its unit in a plain text: «355 feet», «1.7 mi», «2,350 ft», «15-minute», «150 м». */
const DISTANCE = new RegExp(
  `(?<![\\p{L}\\p{N}.,])(?<!\\d\\s?[-–]\\s?)(?<!\\d )(\\d+(?:[.,]\\d+)*)\\s?-?\\s?(${[
    ...UNIT_OF.keys(),
  ]
    .sort((one, other) => other.length - one.length)
    .join('|')})(?![\\p{L}\\p{N}])`,
  'gu',
);
const WALK = /^'?\s*(?:walk|on foot|пешком)/u;
const DRIVE = /^'?\s*(?:drive|by car|на машине|на автомобиле|езды)/u;

interface Distance {
  value: number;
  unit: Unit;
  mode: 'walk' | 'drive' | null;
  at: number;
  end: number;
}

/** «2,350» — thousands; «1,5» and «1.5» — a fraction; anything else — none. */
function numberOf(text: string): number | undefined {
  if (/^\d{1,3}(?:,\d{3})+$/u.test(text)) return Number(text.replaceAll(',', ''));
  if (/^\d+(?:[.,]\d+)?$/u.test(text)) return Number(text.replace(',', '.'));
  return undefined;
}

/** The distances of a plain text, in their order. */
function distancesIn(text: string): Distance[] {
  const found: Distance[] = [];
  for (const match of text.matchAll(DISTANCE)) {
    const value = numberOf(match[1]!);
    const unit = UNIT_OF.get(match[2]!);
    if (value === undefined || unit === undefined) continue;
    const end = match.index + match[0].length;
    const after = text.slice(end, end + 16);
    const mode =
      unit !== 'min' ? null : WALK.test(after) ? 'walk' : DRIVE.test(after) ? 'drive' : null;
    found.push({ value, unit, mode, at: match.index, end });
  }
  return found;
}

/** A distance as `hotel_facts` keeps it: `355 ft`, `15 min walk`. */
const keptDistance = (one: Distance): string =>
  `${one.value} ${one.unit}${one.mode === null ? '' : ` ${one.mode}`}`;

const METRES: Readonly<Record<'ft' | 'yd' | 'mi', number>> = {
  ft: 0.3048,
  yd: 0.9144,
  mi: 1609.344,
};
const decimal = (value: number): string => String(value).replace('.', ',');
const plural = (n: number, one: string, few: string, many: string): string => {
  const ten = n % 10;
  const hundred = n % 100;
  if (ten === 1 && hundred !== 11) return one;
  if (ten >= 2 && ten <= 4 && (hundred < 12 || hundred > 14)) return few;
  return many;
};

/**
 * A distance for the customer, in Russian: metres and kilometres as the page writes them («150 м»,
 * «2,3 км»); feet, yards and miles about, in metres to tens below 995 m («около 110 м»), in
 * kilometres to tenths below 10 km («около 2,7 км»), whole beyond («около 35 км»); minutes stay
 * time («15 минут пешком», «45 минут на машине»). Null — no distance in the text.
 */
export function distanceWords(raw: string): string | null {
  const [one] = distancesIn(plainText(raw));
  if (one === undefined) return null;
  if (one.unit === 'min') {
    const n = Math.round(one.value);
    const minutes = `${n} ${plural(n, 'минута', 'минуты', 'минут')}`;
    if (one.mode === 'walk') return `${minutes} пешком`;
    return one.mode === 'drive' ? `${minutes} на машине` : minutes;
  }
  if (one.unit === 'm') return `${decimal(one.value)} м`;
  if (one.unit === 'km') return `${decimal(one.value)} км`;
  const metres = one.value * METRES[one.unit];
  if (metres < 995) return `около ${Math.max(10, Math.round(metres / 10) * 10)} м`;
  const km = metres / 1000;
  return `около ${km < 10 ? decimal(Math.round(km * 10) / 10) : String(Math.round(km))} км`;
}

/** The words of the subjects of the distances, in the languages the pages come in. */
const BEACH_WORDS = /beach|\bsea\b|ocean|пляж|мор[еяю]|plage|strand|playa|spiaggia|praia/u;
const AIRPORT_WORDS = /airport|аэропорт|a[eé]roport|aeropuerto|flughafen|havaliman/u;
const CENTER_WORDS =
  /(?:city|town) cent(?:er|re)|cent(?:er|re) of (?:the )?(?:city|town)|центр[а-я]* города|downtown|centro/u;
const BEACHFRONT =
  /(?<![\p{L}\p{N}])(?<!(?:not|no|non|isn't|aren't|nor)[\s-])beachfront(?!\p{L})(?!\s+(?:suite|villa|room|bungalow|pool|restaurant|bar|cafe|apartment)s?(?!\p{L}))|(?<!не\s)на берегу/u;
const YEAR = /(?<!\d)(?:1[89]|20)\d{2}(?!\d)/u;

/** The text of the pages of the hotel: plain, and the same with its names blanked (same length). */
interface PageText {
  plain: string;
  topic: string;
  distances: Distance[];
}

/**
 * What a guest wrote is not the page's own word: a quoted fragment («…», “…”, "…", up to 800
 * characters) and what follows «Guest review:» up to the full stop are blanked (same length), so
 * a review never gives a distance, «beachfront» or a facility. Reviews not set off by quotes or by
 * the label are told apart by nothing in the samples and stay (a limit, see the plan).
 */
export function withoutReviews(text: string): string {
  return text
    .replace(/[“«"][^”»"]{0,800}[”»"]/gu, (one) => ' '.repeat(one.length))
    .replace(/guest reviews?\s*:[^.\n]*\.?/giu, (one) => ' '.repeat(one.length));
}

const blanked = (text: string, names: readonly string[]): string =>
  names
    .map(plainText)
    .filter((name) => name.length >= 3)
    .reduce((was, name) => was.replaceAll(name, ' '.repeat(name.length)), text);

/** A fact taken and the piece of the page it was taken by. */
export interface FactEvidence {
  fact: string;
  text: string;
}

export type FactsCheck =
  | { status: 'rejected'; reason: 'no_page' | 'other_hotel' }
  | { status: 'found' | 'empty'; facts: HotelFacts; evidence: FactEvidence[]; pages: string[] };

/**
 * What the code keeps of the model's answer (stage 10, part 52), by the results of the search:
 * the pages of the hotel are the results whose address is `pageUrl` (bookingPageOf: any host,
 * any language), none with a text — `no_page`; the hotel is the one asked about — pickReviewPage
 * over all the results gives that page (a page a manager set is not checked again), else
 * `other_hotel`. Of the texts of those pages only: a distance — the same number with the same
 * unit (and the same walk or drive) within NEAR characters of a word of its subject, the names of
 * the hotel blanked, or of the name of its place; a place, a facility, a room, its size and view,
 * the year — written there word for word; on the beach — said by the model and written there out
 * of the names of the hotel and of its rooms. Nothing taken — `empty`.
 */
export function checkFacts(input: {
  answer: FactsAnswer;
  results: readonly SearchResultPage[];
  /** The page of the hotel kept (`hotel_links.booking_url`). */
  pageUrl: string;
  hotel: ReviewHotel;
  /** A manager set the page (`manual`). */
  manual: boolean;
}): FactsCheck {
  const page = bookingPageOf(input.pageUrl);
  const own = input.results.filter(
    (result) => bookingPageOf(result.url) === page && (result.snippet ?? '').trim() !== '',
  );
  if (page === undefined || own.length === 0) return { status: 'rejected', reason: 'no_page' };
  if (!input.manual) {
    const pick = pickReviewPage({
      site: 'booking',
      results: input.results.map((result) => ({
        ...result,
        url: bookingPageOf(result.url) ?? result.url,
      })),
      picked: page,
      hotel: input.hotel,
    });
    if (!pick.ok || pick.url !== page) return { status: 'rejected', reason: 'other_hotel' };
  }
  const plain = withoutReviews(plainText(own.map((result) => result.snippet!).join('\n')));
  const text: PageText = {
    plain,
    topic: blanked(plain, input.hotel.names),
    distances: distancesIn(plain),
  };
  const evidence: FactEvidence[] = [];
  const witness = (fact: string, at: number, end: number) =>
    evidence.push({ fact, text: plain.slice(Math.max(0, at - 100), end + 100).slice(0, 300) });
  /** Where `wanted` is written as words: no letter or digit just before, no letter just after. */
  const spotsOf = (wanted: string, within = plain): number[] => {
    const spots: number[] = [];
    for (let at = within.indexOf(wanted); at !== -1; at = within.indexOf(wanted, at + 1)) {
      const before = within[at - 1] ?? ' ';
      const after = within[at + wanted.length] ?? ' ';
      if (!/[\p{L}\p{N}]/u.test(before) && !/\p{L}/u.test(after)) spots.push(at);
    }
    return spots;
  };
  const written = (value: string | null, min = 3, max = 100, within = plain): string | null => {
    const trimmed = value?.trim() ?? '';
    const wanted = plainText(trimmed);
    return wanted.length >= min && wanted.length <= max && spotsOf(wanted, within).length > 0
      ? trimmed
      : null;
  };
  /**
   * The words that name a distance of `source` (plain or topic): just before it — back to the
   * distance before it or LABEL_END, LABEL characters at most («Kalim Beach 355 feet», «Phuket
   * International Airport is a 45-minute drive»); after it — only when they begin with «from»,
   * «to», «от», «до» (LABEL_AFTER), up to the next distance or LABEL_END («150 metres from Patong
   * Beach»).
   */
  const labelOf = (one: Distance, source: string): { before: string; after: string } => {
    const index = text.distances.indexOf(one);
    const before = source
      .slice(Math.max(text.distances[index - 1]?.end ?? 0, one.at - LABEL), one.at)
      .split(LABEL_END)
      .at(-1)!;
    const tail = source
      .slice(one.end, Math.min(text.distances[index + 1]?.at ?? source.length, one.end + NEAR))
      .split(LABEL_END)[0]!;
    return { before, after: LABEL_AFTER.test(tail) ? tail.replace(LABEL_AFTER, '') : '' };
  };
  /** The distance said, when the page has it near what `near` finds. */
  const distance = (
    said: string | null,
    near: (one: Distance) => boolean,
    fact: string,
  ): string | null => {
    const [wanted] = said === null ? [] : distancesIn(plainText(said));
    if (wanted === undefined) return null;
    const found = text.distances.find(
      (one) =>
        one.value === wanted.value &&
        one.unit === wanted.unit &&
        (wanted.mode === null || one.mode === wanted.mode) &&
        near(one),
    );
    if (found === undefined) return null;
    witness(fact, found.at, found.end);
    return keptDistance(found);
  };
  const about =
    (words: RegExp) =>
    (one: Distance): boolean => {
      const { before, after } = labelOf(one, text.topic);
      return words.test(before) || words.test(after);
    };
  const answer = input.answer;
  const beach = distance(answer.beach_distance, about(BEACH_WORDS), 'beach');
  const center = distance(answer.center_distance, about(CENTER_WORDS), 'center');
  const airport = distance(answer.airport_distance, about(AIRPORT_WORDS), 'airport');

  const hotelNames = new Set(input.hotel.names.map(plainText));
  const nearby: HotelFacts['nearby'] = [];
  const places = new Set<string>();
  for (const item of answer.nearby) {
    if (nearby.length >= HOTEL_FACTS_MAX.nearby) break;
    const place = written(item.place, 3, 80);
    const key = place === null ? '' : plainText(place);
    if (place === null || places.has(key) || hotelNames.has(key)) continue;
    places.add(key);
    const spots = spotsOf(key);
    witness('nearby', spots[0]!, spots[0]! + key.length);
    nearby.push({
      place,
      distance: distance(
        item.distance,
        (one) => {
          const { before, after } = labelOf(one, plain);
          return before.replace(/[\s:,–-]+$/u, '').endsWith(key) || after.startsWith(key);
        },
        'nearby',
      ),
    });
  }
  const amenities: string[] = [];
  const facilities = new Set<string>();
  for (const item of answer.amenities) {
    if (amenities.length >= HOTEL_FACTS_MAX.amenities) break;
    const facility = written(item, 3, 80);
    if (facility === null || facilities.has(plainText(facility))) continue;
    facilities.add(plainText(facility));
    amenities.push(facility);
  }
  const rooms: HotelFactRoom[] = [];
  const roomNames = new Set<string>();
  for (const item of answer.rooms) {
    if (rooms.length >= HOTEL_FACTS_MAX.rooms) break;
    const name = written(item.name, 4, 100);
    if (name === null || roomNames.has(plainText(name))) continue;
    roomNames.add(plainText(name));
    // The size and the view of this room: written within 200 characters after its name.
    const key = plainText(name);
    const pieces = spotsOf(key).map((at) => plain.slice(at, at + key.length + 200));
    const ofRoom = (value: string | null, min: number, max: number): string | null =>
      pieces.map((piece) => written(value, min, max, piece)).find((one) => one !== null) ?? null;
    rooms.push({ name, size: ofRoom(item.size, 2, 40), view: ofRoom(item.view, 3, 60) });
  }
  const year = written(answer.built, 4, 60);
  const built = year !== null && YEAR.test(year) ? year : null;
  const beachfront =
    answer.beachfront === true &&
    BEACHFRONT.test(
      blanked(
        text.topic,
        answer.rooms.map((room) => room.name),
      ),
    );

  const facts: HotelFacts = {
    beachfront,
    beach,
    center,
    airport,
    nearby,
    amenities,
    rooms,
    built,
  };
  const pages = [
    ...new Set(
      input.results.map((result) => result.url).filter((url) => bookingPageOf(url) === page),
    ),
  ].slice(0, 10);
  const anything =
    beachfront ||
    beach !== null ||
    center !== null ||
    airport !== null ||
    nearby.length > 0 ||
    amenities.length > 0 ||
    rooms.length > 0 ||
    built !== null;
  return anything
    ? { status: 'found', facts, evidence: evidence.slice(0, 40), pages }
    : { status: 'empty', facts: NO_FACTS, evidence: [], pages };
}

/** The beach of a hotel by its facts at Booking.com: on the beach, or how far; undefined — not said. */
export interface BookingBeach {
  beachfront: boolean;
  /** For the customer (distanceWords); null — not said. */
  distance: string | null;
}

export function bookingBeachOf(facts: HotelFacts | undefined): BookingBeach | undefined {
  if (facts === undefined || (!facts.beachfront && facts.beach === null)) return undefined;
  return {
    beachfront: facts.beachfront,
    distance: facts.beach === null ? null : distanceWords(facts.beach),
  };
}

/**
 * The line of the beach of a hotel by one order of the sources (stage 10, part 52 — the owner:
 * «Линия пляжа - тоже с Booking»): Booking.com says it is on the beach — the first line; says it is
 * not — not the first (the agency's first becomes the second, any other line stays the agency's);
 * says nothing — the agency's line; neither — null.
 */
export function beachLineOf(
  beach: BookingBeach | undefined,
  agencyLine: number | null | undefined,
): number | null {
  if (beach?.beachfront === true) return 1;
  // Not on the beach by Booking.com: not the first line; any other line is the agency's (none — not known).
  if (beach !== undefined && agencyLine === 1) return 2;
  return agencyLine ?? null;
}

/** Whether a read is still good: what found facts 90 days, what found none 14. */
export function factsFresh(read: { status: string; readAt: Date }, now: Date): boolean {
  const days = read.status === 'found' ? HOTEL_FACTS_MAX_AGE_DAYS : HOTEL_FACTS_RETRY_DAYS;
  return now.getTime() - read.readAt.getTime() < days * DAY_MS;
}
```

Применение: `node $T/apply-step.mjs $P 1 3 .`

- [ ] **Step 4: Тест проходит, типы**

```bash
pnpm exec vitest run apps/api/src/hotels/hotel-facts.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json
```

Expected: `Tests 9 passed (9)`; типы чисты.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
pnpm exec eslint apps/api/src/hotels/hotel-facts.ts apps/api/src/hotels/hotel-facts.spec.ts
pnpm exec prettier --check apps/api/src/hotels/hotel-facts.ts apps/api/src/hotels/hotel-facts.spec.ts
git add apps/api/src/hotels/hotel-facts.ts apps/api/src/hotels/hotel-facts.spec.ts
git commit -m "feat(hotels): the facts of a hotel at Booking.com the code keeps - of the page of this very hotel only, each number with its unit near its subject, each name word for word; the distances in metres and minutes, the beach before the agency's line

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Хранение — таблица `hotel_facts`, источник проходов `hotel_facts` (миграция 0094)

**Files:**
- Create: `apps/api/drizzle/0094_hotel_facts.sql`, `apps/api/drizzle/meta/0094_snapshot.json` (`db:generate`)
- Modify: `apps/api/src/db/schema.ts` (`hotelFacts`, `AI_RUN_SOURCES`), `apps/api/drizzle/meta/_journal.json`, `packages/contracts/src/ai-usage.ts`, `packages/contracts/src/hotels.spec.ts`, `apps/admin/src/ai/usage-tab.tsx`, `apps/admin/src/i18n/ru-ai.ts`, `apps/api/test/migrate.int-spec.ts`, `apps/api/test/test-chat-tables.int-spec.ts`, `apps/api/test/hotel-tables.int-spec.ts`; числа миграций — `migrate`, `deals-transfer`, `hotel-tables`

- [ ] **Step 1: Тесты**

#### Правка `packages/contracts/src/hotels.spec.ts`

Было:

```ts
    expect(AI_RUN_SOURCES).toEqual(['chat', 'test_chat', 'hotel_link']);
```

Стало:

```ts
    // Stage 10, part 52: the facts of a hotel at Booking.com, a pass of their own.
    expect(AI_RUN_SOURCES).toEqual(['chat', 'test_chat', 'hotel_link', 'hotel_facts']);
```

#### Правка `apps/api/test/test-chat-tables.int-spec.ts`

Было:

```ts
    expect([...schema.AI_RUN_SOURCES]).toEqual(['chat', 'test_chat', 'hotel_link']);
```

Стало:

```ts
    expect([...schema.AI_RUN_SOURCES]).toEqual(['chat', 'test_chat', 'hotel_link', 'hotel_facts']);
```

#### Правка `apps/api/test/hotel-tables.int-spec.ts`

Было:

```ts
    expect(rows).toHaveLength(1);
    expect(
      await brokenConstraint(
        client.query(
          `INSERT INTO ai_runs (conversation_id, source, model, effort) VALUES (NULL, 'chat', 'gpt-6-luna', 'low')`,
        ),
      ),
    ).toBe('ai_runs_source_conversation_check');
```

Стало:

```ts
    expect(rows).toHaveLength(1);
    // A read of the facts of a hotel (stage 10, part 52): no conversation either.
    expect(
      await brokenConstraint(
        client.query(
          `INSERT INTO ai_runs (conversation_id, source, model, effort) VALUES (NULL, 'hotel_facts', 'gpt-6-luna', 'low')`,
        ),
      ),
    ).toBeUndefined();
    expect(
      await brokenConstraint(
        client.query(
          `INSERT INTO ai_runs (conversation_id, source, model, effort) VALUES (NULL, 'chat', 'gpt-6-luna', 'low')`,
        ),
      ),
    ).toBe('ai_runs_source_conversation_check');
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      'hotel_links',
      'hotel_matches',
```

Стало:

```ts
      // Migration 0094 (stage 10, part 52): the facts of the hotels at Booking.com.
      'hotel_facts',
      'hotel_links',
      'hotel_matches',
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
  it('dates the migrations in their order: drizzle skips one dated before the newest applied', async () => {
```

Стало:

```ts
  it('keeps the facts of a hotel at Booking.com apart, one a hotel and a source, gone with the hotel; a read is a pass of its own; 0094 runs again unchanged (stage 10, part 52)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0092_sales_trim');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    const upTo0094 = await migrationsUpTo('0094_hotel_facts');
    try {
      expect(await runMigrations(url, { migrationsFolder: upTo0094.folder })).toEqual({
        applied: 1,
      });
    } finally {
      await upTo0094.remove();
    }
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    /** The constraint a statement breaks; undefined — none. */
    const brokenConstraint = async (work: Promise<unknown>): Promise<string | undefined> => {
      try {
        await work;
        return undefined;
      } catch (error) {
        if (error instanceof pg.DatabaseError) return error.constraint;
        throw error;
      }
    };
    try {
      const { rows: hotels } = await client.query<{ id: string }>(
        "INSERT INTO hotel_links (supplier_id, external_id, booking_status, booking_url) SELECT id, '9001', 'found', 'https://www.booking.com/hotel/th/cape-dara-resort.html' FROM suppliers WHERE code = 'kompas' RETURNING id",
      );
      const hotel = hotels[0]!.id;
      const insert = (values: string) =>
        brokenConstraint(
          client.query(
            `INSERT INTO hotel_facts (hotel_link_id, source, status, page_url, facts, answer, seen, read_at) VALUES ${values}`,
            [hotel],
          ),
        );
      const page = "'https://www.booking.com/hotel/th/cape-dara-resort.html'";
      expect(
        await insert(
          `($1, 'booking', 'found', ${page}, '{"beachfront": true}', '{}', '{"results": [], "evidence": []}', now())`,
        ),
      ).toBeUndefined();
      expect(await insert(`($1, 'booking', 'empty', ${page}, '{}', null, '{}', now())`)).toBe(
        'hotel_facts_hotel_link_id_source_key',
      );
      await client.query('DELETE FROM hotel_facts');
      expect(await insert(`($1, 'tripadvisor', 'found', ${page}, '{}', null, '{}', now())`)).toBe(
        'hotel_facts_source_check',
      );
      expect(await insert(`($1, 'booking', 'maybe', ${page}, '{}', null, '{}', now())`)).toBe(
        'hotel_facts_status_check',
      );
      expect(
        await insert(
          `($1, 'booking', 'found', 'https://example.com/hotel/th/x.html', '{}', null, '{}', now())`,
        ),
      ).toBe('hotel_facts_page_url_check');
      expect(
        await insert(`($1, 'booking', 'found', ${page}, '{}', repeat('a', 20001), '{}', now())`),
      ).toBe('hotel_facts_answer_check');
      expect(
        await brokenConstraint(
          client.query(
            "INSERT INTO ai_runs (conversation_id, source, model, effort) VALUES (NULL, 'hotel_facts', 'gpt-6-luna', 'low')",
          ),
        ),
      ).toBeUndefined();

      await insert(`($1, 'booking', 'found', ${page}, '{}', null, '{}', now())`);
      const sql = await readFile(join(MIGRATIONS_FOLDER, '0094_hotel_facts.sql'), 'utf8');
      for (const statement of sql.split('--> statement-breakpoint')) await client.query(statement);
      expect((await client.query('SELECT 1 FROM hotel_facts')).rows).toHaveLength(1);
      // Gone with the row of the hotel.
      await client.query('DELETE FROM hotel_links');
      expect((await client.query('SELECT 1 FROM hotel_facts')).rows).toHaveLength(0);
    } finally {
      await client.end();
    }
  });

  it('dates the migrations in their order: drizzle skips one dated before the newest applied', async () => {
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      'destination_calendar_set_updated_at',
      'hotel_links_set_updated_at',
```

Стало:

```ts
      'destination_calendar_set_updated_at',
      'hotel_facts_set_updated_at',
      'hotel_links_set_updated_at',
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      'DROP TABLE destination_calendar, hotel_links, hotel_matches,
```

Стало:

```ts
      'DROP TABLE destination_calendar, hotel_facts, hotel_links, hotel_matches,
```

#### Правка `apps/api/test/hotel-tables.int-spec.ts`

Было:

```ts
      ),
    ).toBeUndefined();
    expect(
      await brokenConstraint(
        client.query(
          `INSERT INTO ai_runs (conversation_id, source, model, effort) VALUES (NULL, 'chat', 'gpt-6-luna', 'low')`,
```

Стало:

```ts
      ),
    ).toBeUndefined();
    // 0040 runs again in a test below: its check knows no `hotel_facts`.
    await client.query("DELETE FROM ai_runs WHERE source = 'hotel_facts'");
    expect(
      await brokenConstraint(
        client.query(
          `INSERT INTO ai_runs (conversation_id, source, model, effort) VALUES (NULL, 'chat', 'gpt-6-luna', 'low')`,
```

#### Правка `apps/api/test/schema.int-spec.ts`

Было:

```ts
      'file_removals_pkey',
      'hotel_links_pkey',
```

Стало:

```ts
      'file_removals_pkey',
      // Stage 10, part 52: the facts of the hotels at Booking.com.
      'hotel_facts_hotel_link_id_source_key',
      'hotel_facts_pkey',
      'hotel_links_pkey',
```

#### Правка `apps/api/test/database.int-spec.ts`

Было:

```ts
      'file_removals',
      'hotel_links',
```

Стало:

```ts
      'file_removals',
      // Stage 10, part 52.
      'hotel_facts',
      'hotel_links',
```

Числа миграций в тестах — командой (0094 — 94-я по счёту на этой ветке: 0093 части 51 здесь ещё нет):

```bash
perl -0pi -e "s/\{ applied: 93 \}/{ applied: 94 }/g; s/count: '93'/count: '94'/g; s/(runMigrations\(url\)\)\.toEqual\(\{ applied: )(39|38|33|31|42)( \}\))/\$1.(\$2+1).\$3/ge; s/(part 49: 0090, 0091, 0092)\.\n/\$1; part 52: 0094.\n/g" apps/api/test/migrate.int-spec.ts
perl -0pi -e "s/\{ applied: 47 \}/{ applied: 48 }/; s/(part 49: 0090, 0091, 0092)\.\n/\$1; part 52: 0094.\n/g" apps/api/test/deals-transfer.int-spec.ts
perl -0pi -e "s/\{ applied: 53 \}/{ applied: 54 }/; s/expect\(reopened\)\.toBe\(53\)/expect(reopened).toBe(54)/; s/the rules said once \(0092\)\./the rules said once (0092); part 52: the facts of the hotels (0094)./" apps/api/test/hotel-tables.int-spec.ts
grep -n "applied: 9[0-9]\|count: '9[0-9]'\|applied: [234][0-9] " apps/api/test/migrate.int-spec.ts | head -20
```

Применение: `node $T/apply-edits.mjs $P 2 . 1`, затем команда выше.

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run packages/contracts/src/hotels.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -3
for f in migrate hotel-tables test-chat-tables; do echo "== $f"; pnpm exec vitest run apps/api/test/$f.int-spec.ts 2>&1 | grep -E "Tests |FAIL|Error:" | head -6; done
```

Expected: `hotels.spec` — нет `hotel_facts` в источниках; `migrate` — нет `0094_hotel_facts`; `hotel-tables`, `test-chat-tables` — источник `hotel_facts` нарушает `ai_runs_source_check`.

- [ ] **Step 3: Код**

#### Правка `packages/contracts/src/ai-usage.ts`

Было:

```ts
 * at Booking.com (`hotel_link`, stage 6, part 5c: no conversation either). The API's table has the
 * same list (a test checks the two agree).
 */
export const AI_RUN_SOURCES = ['chat', 'test_chat', 'hotel_link'] as const;
```

Стало:

```ts
 * at Booking.com (`hotel_link`, stage 6, part 5c: no conversation either), or the read of the facts
 * of a hotel there (`hotel_facts`, stage 10, part 52: none either). The API's table has the same
 * list (a test checks the two agree).
 */
export const AI_RUN_SOURCES = ['chat', 'test_chat', 'hotel_link', 'hotel_facts'] as const;
```

#### Правка `apps/admin/src/i18n/ru-ai.ts`

Было:

```ts
    hotelLinks: 'ссылки отелей',
```

Стало:

```ts
    hotelLinks: 'ссылки отелей',
    // A read of the facts of a hotel at Booking.com (stage 10, part 52).
    hotelFacts: 'справки отелей',
```

#### Правка `apps/admin/src/ai/usage-tab.tsx`

Было:

```tsx
                      {day.source === 'hotel_link' && (
                        <Badge ml="xs" size="xs" variant="light" color="teal">
                          {t('ai.usage.hotelLinks')}
                        </Badge>
                      )}
```

Стало:

```tsx
                      {day.source === 'hotel_link' && (
                        <Badge ml="xs" size="xs" variant="light" color="teal">
                          {t('ai.usage.hotelLinks')}
                        </Badge>
                      )}
                      {day.source === 'hotel_facts' && (
                        <Badge ml="xs" size="xs" variant="light" color="teal">
                          {t('ai.usage.hotelFacts')}
                        </Badge>
                      )}
```

#### Правка `apps/api/src/db/schema.ts`

Было:

```ts
 * section (`test_chat`, stage 6, part 5b) or the search of the link of a hotel at Booking.com
 * (`hotel_link`, stage 6, part 5c) — the latter two without a conversation. `AI_RUN_SOURCES` of
 * @amin/contracts has the same list (a test checks).
 */
export const AI_RUN_SOURCES = ['chat', 'test_chat', 'hotel_link'] as const;
```

Стало:

```ts
 * section (`test_chat`, stage 6, part 5b), the search of the link of a hotel at Booking.com
 * (`hotel_link`, stage 6, part 5c) or the read of the facts of a hotel there (`hotel_facts`, stage
 * 10, part 52) — all but the first without a conversation. `AI_RUN_SOURCES` of @amin/contracts has
 * the same list (a test checks).
 */
export const AI_RUN_SOURCES = ['chat', 'test_chat', 'hotel_link', 'hotel_facts'] as const;
```

#### Правка `apps/api/src/db/schema.ts`

Было:

```ts
export type HotelLink = typeof hotelLinks.$inferSelect;
export type NewHotelLink = typeof hotelLinks.$inferInsert;
```

Стало:

```ts
export type HotelLink = typeof hotelLinks.$inferSelect;
export type NewHotelLink = typeof hotelLinks.$inferInsert;

/** Where the facts of a hotel come from (stage 10, part 52): its page at Booking.com. */
export const HOTEL_FACTS_SOURCES = ['booking'] as const;
/**
 * What a read of the facts found: `found` — facts the page says; `empty` — the page, none of the
 * answer on it; `rejected` — the search gave no page of this hotel (checkFacts).
 */
export const HOTEL_FACTS_STATUSES = ['found', 'empty', 'rejected'] as const;
/** What the search saw at a read of the facts: the results, and the pieces of the page by the facts taken. */
export interface HotelFactsSeen {
  results: { url: string; title: string | null; own: boolean }[];
  evidence: { fact: string; text: string }[];
}

/**
 * The facts of a hotel read at Booking.com (stage 10, part 52; the owner, 2026-12-01: «на такие
 * вопросы пусть ищет инфо из букинга»): one row a hotel — the row of `hotel_links` of the hotel
 * that stands for the pair — and a source, apart from the supplier's description
 * (`supplier_hotel_details`), which nothing here changes. `page_url` — the page read (the link of
 * the hotel then: another link, and these are not its facts); `facts` — what the code took of the
 * answer (HotelFacts of hotels/hotel-facts.ts), `answer` — the answer of the model as it was,
 * `seen` — what the search saw (HotelFactsSeen); `read_at` — read again after 90 days (`found`)
 * or 14 (else). Nothing here is a customer's.
 */
export const hotelFacts = pgTable(
  'hotel_facts',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    hotelLinkId: uuid('hotel_link_id')
      .notNull()
      .references(() => hotelLinks.id, { onDelete: 'cascade' }),
    source: text('source', { enum: HOTEL_FACTS_SOURCES }).notNull(),
    status: text('status', { enum: HOTEL_FACTS_STATUSES }).notNull(),
    pageUrl: text('page_url').notNull(),
    facts: jsonb('facts').notNull(),
    answer: text('answer'),
    seen: jsonb('seen').$type<HotelFactsSeen>().notNull(),
    readAt: timestamp('read_at', { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('hotel_facts_hotel_link_id_source_key').on(t.hotelLinkId, t.source),
    check('hotel_facts_source_check', sql`${t.source} in ${sqlList(HOTEL_FACTS_SOURCES)}`),
    check('hotel_facts_status_check', sql`${t.status} in ${sqlList(HOTEL_FACTS_STATUSES)}`),
    check(
      'hotel_facts_page_url_check',
      sql`${t.pageUrl} like 'https://www.booking.com/hotel/%' and char_length(${t.pageUrl}) <= 500`,
    ),
    check('hotel_facts_answer_check', sql`char_length(${t.answer}) <= 20000`),
  ],
);
export type HotelFactsRow = typeof hotelFacts.$inferSelect;
```

Затем:

```bash
pnpm --filter @amin/api db:generate --name hotel_facts 2>&1 | tail -2
```

Expected: `[✓] Your SQL migration file ➜ drizzle/0093_hotel_facts.sql` (drizzle-kit берёт следующий номер — 0093). Файл и снимок переименовываются в 0094 (номер 0093 — у части 51), запись журнала — тоже; текст миграции заменяется текстом ниже, дата — после места для 0093:

```bash
cd apps/api/drizzle && mv 0093_hotel_facts.sql 0094_hotel_facts.sql && mv meta/0093_snapshot.json meta/0094_snapshot.json && cd ../../..
node -e "const f='apps/api/drizzle/meta/_journal.json';const fs=require('fs');const j=JSON.parse(fs.readFileSync(f,'utf8'));const e=j.entries.find(x=>x.tag==='0093_hotel_facts');e.tag='0094_hotel_facts';e.idx=94;e.when=1796122000000;fs.writeFileSync(f,JSON.stringify(j,null,2)+'\n')"
pnpm exec prettier --write apps/api/drizzle/meta/_journal.json apps/api/drizzle/meta/0094_snapshot.json >/dev/null && grep -n -B1 -A 3 '"idx": 94' apps/api/drizzle/meta/_journal.json
```

Замените содержимое `apps/api/drizzle/0094_hotel_facts.sql`:

```sql
-- drizzle-kit (`db:generate --name hotel_facts`) by schema.ts, then made safe to run again by hand
-- (stage 10, part 52; the task of 01.12.2026, «Задача 6» — the owner: the answers about a hotel
-- from Booking.com): the facts of a hotel read at Booking.com, one row a hotel (`hotel_links`, the
-- hotel that stands for the pair) and a source, apart from the supplier's description; a read is
-- a pass of `ai_runs` of its own (`source` = 'hotel_facts', no conversation). Additions only: the
-- table and its index are made only when missing, the checks dropped when there and added again.
CREATE TABLE IF NOT EXISTS "hotel_facts" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"hotel_link_id" uuid NOT NULL,
	"source" text NOT NULL,
	"status" text NOT NULL,
	"page_url" text NOT NULL,
	"facts" jsonb NOT NULL,
	"answer" text,
	"seen" jsonb NOT NULL,
	"read_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hotel_facts_hotel_link_id_hotel_links_id_fk" FOREIGN KEY ("hotel_link_id") REFERENCES "public"."hotel_links"("id") ON DELETE cascade ON UPDATE no action
);
--> statement-breakpoint
ALTER TABLE "hotel_facts" DROP CONSTRAINT IF EXISTS "hotel_facts_source_check";--> statement-breakpoint
ALTER TABLE "hotel_facts" ADD CONSTRAINT "hotel_facts_source_check" CHECK ("hotel_facts"."source" in ('booking'));--> statement-breakpoint
ALTER TABLE "hotel_facts" DROP CONSTRAINT IF EXISTS "hotel_facts_status_check";--> statement-breakpoint
ALTER TABLE "hotel_facts" ADD CONSTRAINT "hotel_facts_status_check" CHECK ("hotel_facts"."status" in ('found', 'empty', 'rejected'));--> statement-breakpoint
ALTER TABLE "hotel_facts" DROP CONSTRAINT IF EXISTS "hotel_facts_page_url_check";--> statement-breakpoint
ALTER TABLE "hotel_facts" ADD CONSTRAINT "hotel_facts_page_url_check" CHECK ("hotel_facts"."page_url" like 'https://www.booking.com/hotel/%' and char_length("hotel_facts"."page_url") <= 500);--> statement-breakpoint
ALTER TABLE "hotel_facts" DROP CONSTRAINT IF EXISTS "hotel_facts_answer_check";--> statement-breakpoint
ALTER TABLE "hotel_facts" ADD CONSTRAINT "hotel_facts_answer_check" CHECK (char_length("hotel_facts"."answer") <= 20000);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "hotel_facts_hotel_link_id_source_key" ON "hotel_facts" USING btree ("hotel_link_id","source");--> statement-breakpoint
-- `updated_at` moves with every change (the function of migration 0001).
CREATE OR REPLACE TRIGGER hotel_facts_set_updated_at
BEFORE UPDATE ON hotel_facts
FOR EACH ROW
EXECUTE FUNCTION set_updated_at();--> statement-breakpoint
-- A read of the facts of a hotel: no conversation, as a search of a link.
ALTER TABLE "ai_runs" DROP CONSTRAINT IF EXISTS "ai_runs_source_check";--> statement-breakpoint
ALTER TABLE "ai_runs" ADD CONSTRAINT "ai_runs_source_check" CHECK ("ai_runs"."source" in ('chat', 'test_chat', 'hotel_link', 'hotel_facts'));
```

Применение: `node $T/apply-edits.mjs $P 2 . 3`, команды выше, `node $T/apply-step.mjs $P 2 3 .`.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/contracts exec tsc --noEmit -p tsconfig.json && pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && pnpm --filter @amin/admin exec tsc --noEmit -p tsconfig.json && echo types-ok
pnpm --filter @amin/api db:check 2>&1 | tail -1
pnpm exec vitest run packages/contracts/src/hotels.spec.ts 2>&1 | grep -E "Tests " 
for f in migrate hotel-tables test-chat-tables deals-transfer; do echo "== $f"; pnpm exec vitest run apps/api/test/$f.int-spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4; done
```

Expected: `types-ok`; `Everything's fine`; все проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
F=(apps/api/src/db/schema.ts packages/contracts/src/ai-usage.ts packages/contracts/src/hotels.spec.ts apps/admin/src/ai/usage-tab.tsx apps/admin/src/i18n/ru-ai.ts apps/api/test/migrate.int-spec.ts apps/api/test/test-chat-tables.int-spec.ts apps/api/test/hotel-tables.int-spec.ts apps/api/test/deals-transfer.int-spec.ts)
pnpm exec eslint "${F[@]}" && pnpm exec prettier --check "${F[@]}" apps/api/drizzle/meta/_journal.json
git add "${F[@]}" apps/api/drizzle/0094_hotel_facts.sql apps/api/drizzle/meta/0094_snapshot.json apps/api/drizzle/meta/_journal.json
git commit -m "feat(db): the facts of the hotels at Booking.com apart from the supplier's - one row a hotel and a source, what the search saw with it; a read is a pass of its own (migration 0094)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Чтение справки — запрос веб-поиска, проход `hotel_facts`, общий дневной предел, что читать

**Files:**
- Modify: `apps/api/src/hotels/booking-link-finder.ts` (весь файл: `facts`), `apps/api/src/hotels/hotel-link-search.ts` (весь файл: `readFacts`, предел двух источников), `apps/api/src/hotels/hotel-links.ts` (`factsFor`, `factsToRead`), `apps/api/test/hotel-links.int-spec.ts`

- [ ] **Step 1: Тесты**

#### Правка `apps/api/test/hotel-links.int-spec.ts`

Было:

```ts
import { and, eq } from 'drizzle-orm';
```

Стало:

```ts
import { and, eq, inArray } from 'drizzle-orm';
```

#### Правка `apps/api/test/hotel-links.int-spec.ts`

Было:

```ts
import {
  aiRuns,
  hotelLinks,
  hotelMatches,
```

Стало:

```ts
import {
  aiRuns,
  hotelFacts,
  hotelLinks,
  hotelMatches,
```

#### Правка `apps/api/test/hotel-links.int-spec.ts`

Было:

```ts
describe('the links of the hotels for the customer (stage 6, part 5c)', () => {
```

Стало:

```ts
/** The page of the test hotel at Booking.com and what the search sees of it (stage 10, part 52). */
const PAGE = 'https://www.booking.com/hotel/tr/sunny-bay-resort-antalya.html';
const PAGE_RESULTS = [
  {
    url: 'https://www.booking.com/hotel/tr/sunny-bay-resort-antalya.en-gb.html?aid=1',
    title: 'Sunny Bay Resort, Antalya (updated prices 2026)',
    snippet:
      'Sunny Bay Resort, Antalya. What’s nearby Lara Beach 350 m Aqualand 2.5 km Closest airports Antalya Airport 14 km Most popular facilities Outdoor swimming pool Free WiFi Family rooms Superior Double Room with Sea View 28 m²',
  },
  {
    url: 'https://www.booking.com/hotel/tr/blue-lagoon-hotel.html',
    title: 'Blue Lagoon Hotel, Antalya (updated prices 2026)',
    snippet: 'Beachfront Konyaalti Beach 50 m Antalya Airport 9 km',
  },
];
const FACTS = {
  beachfront: true,
  beach_distance: '350 m to Lara Beach',
  center_distance: null,
  airport_distance: 'Antalya Airport 14 km',
  nearby: [
    { place: 'Aqualand', distance: '2.5 km' },
    { place: 'Konyaalti Beach', distance: '50 m' },
  ],
  amenities: ['Outdoor swimming pool', 'Free WiFi', 'Casino'],
  rooms: [{ name: 'Superior Double Room with Sea View', size: '28 m²', view: 'Sea View' }],
  built: null,
};

describe('the links of the hotels for the customer (stage 6, part 5c)', () => {
```

#### Правка `apps/api/test/hotel-links.int-spec.ts`

Было:

```ts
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
```

Стало:

```ts
  const runs = (source: 'hotel_link' | 'hotel_facts' = 'hotel_link') =>
    db
      .select({
        source: aiRuns.source,
        status: aiRuns.status,
        error: aiRuns.error,
        cost: aiRuns.costUsd,
        steps: aiRuns.steps,
      })
      .from(aiRuns)
      .where(eq(aiRuns.source, source))
      .orderBy(aiRuns.createdAt);
  /** The facts kept of the hotel `9001` (stage 10, part 52). */
  const facts = () =>
    db
      .select({
        status: hotelFacts.status,
        source: hotelFacts.source,
        page: hotelFacts.pageUrl,
        facts: hotelFacts.facts,
        answer: hotelFacts.answer,
        seen: hotelFacts.seen,
        readAt: hotelFacts.readAt,
      })
      .from(hotelFacts)
      .then((rows) => rows);
  /** The hotel `9001` with a page found at Booking.com. */
  const withPage = (url = PAGE) =>
    db
      .update(hotelLinks)
      .set({ bookingStatus: 'found', bookingUrl: url, bookingCheckedAt: new Date() })
      .where(and(eq(hotelLinks.supplierId, ids.kompas), eq(hotelLinks.externalId, '9001')));
```

#### Правка `apps/api/test/hotel-links.int-spec.ts`

Было:

```ts
    await db.delete(hotelLinks);
    await db.delete(aiRuns).where(eq(aiRuns.source, 'hotel_link'));
    await db.delete(offers);
```

Стало:

```ts
    await db.delete(hotelLinks);
    await db.delete(aiRuns).where(inArray(aiRuns.source, ['hotel_link', 'hotel_facts']));
    await db.delete(offers);
```

#### Правка `apps/api/test/hotel-links.int-spec.ts`

Было:

```ts
  beforeEach(async () => {
    await db.delete(hotelLinks);
    await db.delete(aiRuns).where(eq(aiRuns.source, 'hotel_link'));
```

Стало:

```ts
  beforeEach(async () => {
    await db.delete(hotelLinks);
    await db.delete(aiRuns).where(inArray(aiRuns.source, ['hotel_link', 'hotel_facts']));
```

#### Правка `apps/api/test/hotel-links.int-spec.ts`

Было:

```ts
  it('takes a manager’s link, normalized, or none — and then the worker searches no more', async () => {
```

Стало:

```ts
  it('reads the facts of a hotel of its page at Booking.com once, keeps what the page says, for the pair, in a pass of its own (stage 10, part 52)', async () => {
    const { kompas, crystal } = await storeOffers();
    await links().linksFor([kompas], { ensure: true });
    await withPage();
    expect(await links().factsToRead([kompas, crystal])).toEqual([job(ids.kompas, '9001')]);
    model.script(searchAnswer(FACTS as never, 2, PAGE_RESULTS));

    expect(await search().readFacts(job(ids.kompas, '9001'))).toEqual({ outcome: 'found' });

    const [kept] = await facts();
    expect(kept).toMatchObject({ status: 'found', source: 'booking', page: PAGE });
    // Of this hotel's page only: the beach mark and the 50 m are another hotel's, the casino nowhere.
    expect(kept!.facts).toEqual({
      beachfront: false,
      beach: '350 m',
      center: null,
      airport: '14 km',
      nearby: [{ place: 'Aqualand', distance: '2.5 km' }],
      amenities: ['Outdoor swimming pool', 'Free WiFi'],
      rooms: [{ name: 'Superior Double Room with Sea View', size: '28 m²', view: 'Sea View' }],
      built: null,
    });
    expect(JSON.parse(kept!.answer!)).toEqual(FACTS);
    expect(kept!.seen.results).toEqual([
      { url: PAGE_RESULTS[0]!.url, title: PAGE_RESULTS[0]!.title, own: true },
      { url: PAGE_RESULTS[1]!.url, title: PAGE_RESULTS[1]!.title, own: false },
    ]);
    expect(kept!.seen.evidence.map((one) => one.fact)).toEqual([
      'beach',
      'airport',
      'nearby',
      'nearby',
    ]);
    // The pair has them; the facts are of the page in force.
    const both = await links().factsFor([kompas, crystal]);
    expect(both.get(kompas.id)?.beach).toBe('350 m');
    expect(both.get(crystal.id)?.airport).toBe('14 km');
    // A pass of its own: the tokens and two searches.
    const [run] = await runs('hotel_facts');
    expect(run).toMatchObject({ source: 'hotel_facts', status: 'replied', error: null });
    expect(run!.cost).toBeCloseTo(
      aiCostUsd(aiModel(BOOKING_SEARCH_MODEL)!, {
        inputTokens: 900,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        outputTokens: 40,
      }) +
        2 * WEB_SEARCH_CALL_USD,
      8,
    );
    expect(await runs('hotel_link')).toEqual([]);
    const [request] = model.requests;
    expect(request).toMatchObject({
      model: BOOKING_SEARCH_MODEL,
      store: false,
      reasoning: { effort: 'low' },
      tools: [
        {
          type: 'web_search',
          filters: { allowed_domains: ['booking.com'] },
          search_context_size: 'high',
        },
      ],
      include: ['web_search_call.results'],
    });
    expect(JSON.stringify(request)).toContain(PAGE);
    expect(JSON.stringify(request)).toContain('Sunny Bay Resort');

    // Read once: fresh for 90 days, then read again.
    expect(await search().readFacts(job(ids.kompas, '9001'))).toEqual({ outcome: 'fresh' });
    expect(model.requests).toHaveLength(1);
    expect(await links().factsToRead([kompas])).toEqual([]);
    await db.update(hotelFacts).set({ readAt: new Date(Date.now() - 91 * DAY_MS) });
    expect(await links().factsToRead([kompas])).toEqual([job(ids.kompas, '9001')]);
    // Old facts are given until new ones are read.
    expect((await links().factsFor([kompas])).get(kompas.id)?.beach).toBe('350 m');
    model.script(searchAnswer({ ...FACTS, beach_distance: null } as never, 1, PAGE_RESULTS));
    expect(await search().readFacts(job(ids.kompas, '9001'))).toEqual({ outcome: 'found' });
    expect((await links().factsFor([kompas])).get(kompas.id)?.beach).toBeNull();
    expect(await facts()).toHaveLength(1);

    // Another page set by a manager: the facts of the old one are not its.
    await links().setBookingUrl(
      kompas,
      'https://www.booking.com/hotel/tr/sunny-bay-hotel.html',
      null,
    );
    expect((await links().factsFor([kompas])).size).toBe(0);
    expect(await links().factsToRead([kompas])).toEqual([job(ids.kompas, '9001')]);
    for (const log of logs) {
      expect(JSON.stringify(log)).not.toContain('booking.com/hotel');
      expect(JSON.stringify(log)).not.toContain('Sunny Bay');
    }
  });

  it('searches the page first when the hotel has none, then reads; another hotel’s page only — rejected, tried again in 14 days (stage 10, part 52)', async () => {
    const { kompas } = await storeOffers();
    await links().linksFor([kompas], { ensure: true });
    // The page is still to be searched: the facts wait for it.
    expect(await links().factsToRead([kompas])).toEqual([job(ids.kompas, '9001')]);
    model.script(
      searchAnswer({ url: PAGE_RESULTS[0]!.url }, 1, [PAGE_RESULTS[0]!]),
      searchAnswer(FACTS as never, 1, [PAGE_RESULTS[1]!]),
    );

    expect(await search().readFacts(job(ids.kompas, '9001'))).toEqual({
      outcome: 'rejected:no_page',
    });

    expect((await row('9001'))?.url).toBe(PAGE);
    expect(await runs('hotel_link')).toHaveLength(1);
    expect((await facts()).map((one) => [one.status, one.facts])).toEqual([
      [
        'rejected',
        {
          beachfront: false,
          beach: null,
          center: null,
          airport: null,
          nearby: [],
          amenities: [],
          rooms: [],
          built: null,
        },
      ],
    ]);
    expect((await links().factsFor([kompas])).size).toBe(0);
    expect(await links().factsToRead([kompas])).toEqual([]);
    await db.update(hotelFacts).set({ readAt: new Date(Date.now() - 15 * DAY_MS) });
    expect(await links().factsToRead([kompas])).toEqual([job(ids.kompas, '9001')]);

    // No page found: nothing to read.
    await db.update(hotelLinks).set({ bookingStatus: 'none', bookingUrl: null });
    expect(await links().factsToRead([kompas])).toEqual([]);
    expect(await search().readFacts(job(ids.kompas, '9001'))).toEqual({ outcome: 'no_page' });
    expect(model.requests).toHaveLength(2);
  });

  it('counts the reads in the daily limit of the searches, reads ahead in half of it, and nothing past the AI’s limit, switched off or failed (stage 10, part 52)', async () => {
    const { kompas } = await storeOffers();
    await links().linksFor([kompas], { ensure: true });
    await withPage();
    settings['hotels.bookingDailyLimit'] = 2;
    model.script(searchAnswer({ url: null }, 1));
    await db.update(hotelLinks).set({ bookingStatus: 'pending', bookingUrl: null });
    expect(await search().run(job(ids.kompas, '9001'))).toEqual({ outcome: 'none' });
    await withPage();

    // One pass of the two today: ahead — half the limit, spent; asked — one left.
    expect(await search().readFacts(job(ids.kompas, '9001'), { ahead: true })).toEqual({
      outcome: 'limit',
    });
    model.script(searchAnswer(FACTS as never, 1, PAGE_RESULTS));
    expect(await search().readFacts(job(ids.kompas, '9001'))).toEqual({ outcome: 'found' });
    // The read counts for the searches of the links too.
    await db.update(hotelLinks).set({ bookingStatus: 'pending', bookingUrl: null });
    expect(await search().run(job(ids.kompas, '9001'))).toEqual({ outcome: 'limit' });
    await withPage();
    await db.delete(hotelFacts);
    expect(await search().readFacts(job(ids.kompas, '9001'))).toEqual({ outcome: 'limit' });

    settings['hotels.bookingDailyLimit'] = 50;
    settings['ai.dailyBudgetUsd'] = 0;
    expect(await search().readFacts(job(ids.kompas, '9001'))).toEqual({ outcome: 'budget' });
    settings['ai.dailyBudgetUsd'] = 100;
    settings['hotels.bookingLinks'] = false;
    expect(await search().readFacts(job(ids.kompas, '9001'))).toEqual({ outcome: 'off' });
    expect(await links().factsToRead([kompas])).toEqual([]);
    settings['hotels.bookingLinks'] = true;

    model.script(new ModelError('unauthorized', { status: 401 }));
    expect(await search().readFacts(job(ids.kompas, '9001'))).toEqual({
      outcome: 'failed:model_unauthorized',
    });
    model.script({
      ...searchAnswer(FACTS as never, 1, PAGE_RESULTS),
      status: 'incomplete',
      incomplete_details: { reason: 'max_output_tokens' },
    });
    expect(await search().readFacts(job(ids.kompas, '9001'))).toEqual({
      outcome: 'failed:incomplete',
    });
    expect(await facts()).toEqual([]);
    expect((await runs('hotel_facts')).map((run) => [run.status, run.error])).toEqual([
      ['replied', null],
      ['failed', 'model_unauthorized'],
      ['failed', 'incomplete'],
    ]);
    expect(await search().readFacts(job(ids.kompas, '9999'))).toEqual({ outcome: 'no_row' });
  });

  it('takes a manager’s link, normalized, or none — and then the worker searches no more', async () => {
```

Применение: `node $T/apply-edits.mjs $P 3 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/test/hotel-links.int-spec.ts 2>&1 | grep -E "Tests |FAIL" | head -6
```

Expected: 3 новых теста падают — нет `factsToRead`, `readFacts`.

- [ ] **Step 3: Код**

Замените содержимое `apps/api/src/hotels/booking-link-finder.ts`:

```ts
import { Inject, Injectable } from '@nestjs/common';
import type { ResponseOutputMessage, ResponseUsage } from 'openai/resources/responses/responses';
import * as z from 'zod';
import { plain } from '../ai/ai-format.js';
import { MODEL_CLIENT, type ModelClient, type ModelRequest } from '../ai/model-client.js';
import { type FactsAnswer, FactsAnswerSchema } from './hotel-facts.js';
import type { ReviewSite, SearchResultPage } from './review-page.js';

/*
 * The search of the page of a hotel at Booking.com (stage 6, part 5c; part 5h): one
 * request to OpenAI's Responses API with the built-in web search limited to the site, the answer
 * in a fixed JSON form, the results the search saw (their addresses and titles) with it. Code of
 * the worker on the key of the worker — not a tool of the model of the conversations («AI не
 * должен напрямую обращаться к внешним API»). What it answers is data: HotelLinkSearch checks it
 * (pickReviewPage) before anything is kept. Stage 10, part 52: the facts of the hotel of its page
 * found (`facts`), the same way — checkFacts keeps of them what the page says.
 */

/** The model of the search: the cheapest; the reasoning low — the task is narrow. */
export const BOOKING_SEARCH_MODEL = 'gpt-6-luna';
export const BOOKING_SEARCH_EFFORT = 'low';
/** The answer is a short JSON; the low reasoning before it fits too. */
const BOOKING_MAX_OUTPUT_TOKENS = 2_000;
/** The facts are longer: the lists of the facilities and the rooms (the probes: about 500 tokens). */
const FACTS_MAX_OUTPUT_TOKENS = 4_000;

/**
 * The sites of the reviews (stage 6, part 5h). Trip.com is not searched since part 5i (the owner:
 * «trip.com не нужен. только букинг»): its parsing stays for the reviews of what was kept.
 */
export const REVIEW_SITE_DOMAINS: Readonly<Record<ReviewSite, string>> = {
  booking: 'booking.com',
  trip: 'trip.com',
};

const instructionsFor = (site: ReviewSite): string =>
  `Find the page of this hotel on ${REVIEW_SITE_DOMAINS[site]}. Search several ways: the name as given, the name without the town, the town with the key words of the name, a former name; a hotel in China may be listed under its pinyin or another English name. Answer JSON: url — the page of this very hotel (the same name, town and country) on ${REVIEW_SITE_DOMAINS[site]} that you saw in the search results; null when you are not sure. Never a list of hotels, never an address you did not see.`;

/**
 * The read of the facts (stage 10, part 52; the probes of the coordinator of 01.12.2026: a search
 * by the name gives the page's text, «open this page» gives nothing).
 */
const FACTS_INSTRUCTIONS =
  'Search booking.com for the given page of this hotel: by its name with its town, and with words like "beach", "nearby", "airport", "facilities", "rooms". Read only what the search results show of that page of this very hotel (any language version of it), never another hotel\'s page, never your own knowledge. Answer JSON: beachfront — true when the page marks the hotel as beachfront, false when it gives a distance to the beach instead, null when it says neither; beach_distance, center_distance, airport_distance — the distance as the page writes it, the number with its unit ("150 metres from Patong Beach", "Phuket International Airport 22 mi", "15-minute walk"), null when not written; nearby — the places of "What\'s nearby" or "Hotel surroundings" with the distance as written (null when none), 8 at most; amenities — the main facilities as written, 15 at most; rooms — the room types as written, with the size and the view when written (else null); built — the year it was built or renovated as written, null when not written. Copy the words of the page; leave out what it does not say.';

const BOOKING_ANSWER_FORMAT = {
  type: 'json_schema',
  name: 'review_link',
  strict: true,
  schema: {
    type: 'object',
    properties: { url: { type: ['string', 'null'] } },
    required: ['url'],
    additionalProperties: false,
  },
} as const;

const nullableText = { type: ['string', 'null'] } as const;
/** The form of the facts (stage 10, part 52): every field, null or empty when the page says none. */
const FACTS_ANSWER_FORMAT = {
  type: 'json_schema',
  name: 'hotel_facts',
  strict: true,
  schema: {
    type: 'object',
    properties: {
      beachfront: { type: ['boolean', 'null'] },
      beach_distance: nullableText,
      center_distance: nullableText,
      airport_distance: nullableText,
      nearby: {
        type: 'array',
        items: {
          type: 'object',
          properties: { place: { type: 'string' }, distance: nullableText },
          required: ['place', 'distance'],
          additionalProperties: false,
        },
      },
      amenities: { type: 'array', items: { type: 'string' } },
      rooms: {
        type: 'array',
        items: {
          type: 'object',
          properties: { name: { type: 'string' }, size: nullableText, view: nullableText },
          required: ['name', 'size', 'view'],
          additionalProperties: false,
        },
      },
      built: nullableText,
    },
    required: [
      'beachfront',
      'beach_distance',
      'center_distance',
      'airport_distance',
      'nearby',
      'amenities',
      'rooms',
      'built',
    ],
    additionalProperties: false,
  },
} as const;

/** What of the text of a result is kept: the rating of the guests is near its head. */
const SNIPPET_MAX = 4_000;
/** The text of a result read for the facts: all of it (the probes: 20–46 thousand characters a hotel). */
const FACTS_SNIPPET_MAX = 50_000;

const BookingAnswerSchema = z.object({ url: z.string().max(1_000).nullable() });

/** What a web search call says it saw, read leniently: `results` (address, title, text), `action.sources`. */
const SearchCallSchema = z.object({
  results: z
    .array(
      z
        .object({
          url: z.string().max(2_000),
          title: z.string().max(500).nullish(),
          snippet: z.string().max(50_000).nullish(),
        })
        .loose(),
    )
    .nullish()
    .catch(undefined),
  action: z
    .object({ sources: z.array(z.object({ url: z.string().max(2_000) }).loose()).nullish() })
    .loose()
    .nullish()
    .catch(undefined),
});

/** The results a call of the read of the facts saw, each with its whole text (any length). */
const FactsCallSchema = z.object({
  results: z
    .array(
      z
        .object({
          url: z.string().max(2_000),
          title: z.string().nullish().catch(null),
          snippet: z.string().nullish().catch(null),
        })
        .loose(),
    )
    .nullish()
    .catch(undefined),
});

/** The hotel to look for: its names and place as the catalog has them (no customer's data). */
export interface BookingSearchHotel {
  /** The catalog's name first, then its Latin and former ones. */
  names: readonly string[];
  country: string;
  resort: string | null;
  stars: number | null;
}

/** What the search gave: the model's pick (data), the pages the search saw, the tokens and the searches. */
export type BookingSearchOutcome = {
  usage: ResponseUsage | undefined;
  /** `web_search_call` items of the response: each one is billed. */
  searches: number;
} & (
  | { status: 'answered'; picked: string | null; results: SearchResultPage[] }
  | { status: 'incomplete' }
);

/**
 * What the read of the facts gave (stage 10, part 52): the answer read (data, checkFacts decides),
 * its text as it came, the results the search saw with their texts, the tokens and the searches.
 */
export type BookingFactsOutcome = {
  usage: ResponseUsage | undefined;
  searches: number;
} & (
  | { status: 'answered'; answer: FactsAnswer; text: string; results: SearchResultPage[] }
  | { status: 'incomplete' }
);

@Injectable()
export class BookingLinkFinder {
  constructor(@Inject(MODEL_CLIENT) private readonly model: ModelClient) {}

  /** Asks once at `site`; throws ModelError as the client does. */
  async find(
    hotel: BookingSearchHotel,
    site: ReviewSite,
    signal?: AbortSignal,
  ): Promise<BookingSearchOutcome> {
    const request: ModelRequest = {
      model: BOOKING_SEARCH_MODEL,
      store: false,
      reasoning: { effort: BOOKING_SEARCH_EFFORT },
      max_output_tokens: BOOKING_MAX_OUTPUT_TOKENS,
      instructions: instructionsFor(site),
      input: hotelInput(hotel),
      tools: [
        {
          type: 'web_search',
          filters: { allowed_domains: [REVIEW_SITE_DOMAINS[site]] },
          search_context_size: 'medium',
        },
      ],
      tool_choice: 'auto',
      include: ['web_search_call.results', 'web_search_call.action.sources'],
      text: { format: BOOKING_ANSWER_FORMAT },
    };
    const response = await this.model.respond(request, signal);
    const calls = response.output.filter((item) => item.type === 'web_search_call');
    const base = { usage: response.usage, searches: calls.length };
    if (response.status !== 'completed') return { ...base, status: 'incomplete' };
    const text = answerText(response.output);
    const answer = BookingAnswerSchema.safeParse(jsonOf(text));
    if (!answer.success) return { ...base, status: 'incomplete' };
    const results: SearchResultPage[] = [];
    for (const call of calls) {
      const seen = SearchCallSchema.safeParse(call);
      if (!seen.success) continue;
      for (const result of seen.data.results ?? []) {
        results.push({
          url: result.url,
          title: result.title ?? null,
          snippet: result.snippet?.slice(0, SNIPPET_MAX) ?? null,
        });
      }
      for (const source of seen.data.action?.sources ?? []) {
        results.push({ url: source.url, title: null });
      }
    }
    return { ...base, status: 'answered', picked: answer.data.url, results };
  }

  /**
   * The facts of the hotel of `page` (stage 10, part 52): one request, the search of booking.com
   * with the most of the text of each result (`search_context_size: 'high'`); in the input — the
   * page, the names and the place of the hotel, nothing of a customer. Throws ModelError as the
   * client does.
   */
  async facts(
    hotel: BookingSearchHotel,
    page: string,
    signal?: AbortSignal,
  ): Promise<BookingFactsOutcome> {
    const request: ModelRequest = {
      model: BOOKING_SEARCH_MODEL,
      store: false,
      reasoning: { effort: BOOKING_SEARCH_EFFORT },
      max_output_tokens: FACTS_MAX_OUTPUT_TOKENS,
      instructions: FACTS_INSTRUCTIONS,
      input: `Страница: ${plain(page, 500)}. ${hotelInput(hotel)}`,
      tools: [
        {
          type: 'web_search',
          filters: { allowed_domains: [REVIEW_SITE_DOMAINS.booking] },
          search_context_size: 'high',
        },
      ],
      tool_choice: 'auto',
      include: ['web_search_call.results'],
      text: { format: FACTS_ANSWER_FORMAT },
    };
    const response = await this.model.respond(request, signal);
    const calls = response.output.filter((item) => item.type === 'web_search_call');
    const base = { usage: response.usage, searches: calls.length };
    if (response.status !== 'completed') return { ...base, status: 'incomplete' };
    const text = answerText(response.output);
    const answer = FactsAnswerSchema.safeParse(jsonOf(text));
    if (text === undefined || !answer.success) return { ...base, status: 'incomplete' };
    const results: SearchResultPage[] = [];
    for (const call of calls) {
      const seen = FactsCallSchema.safeParse(call);
      if (!seen.success) continue;
      for (const result of seen.data.results ?? []) {
        results.push({
          url: result.url,
          title: result.title ?? null,
          snippet: result.snippet?.slice(0, FACTS_SNIPPET_MAX) ?? null,
        });
      }
    }
    return { ...base, status: 'answered', answer: answer.data, text, results };
  }
}

/** The names and the place of the hotel as the search reads them. */
function hotelInput(hotel: BookingSearchHotel): string {
  const [name, ...others] = hotel.names;
  return [
    `Отель: ${plain(name ?? '', 200)}.`,
    others.length === 0
      ? ''
      : ` Другие названия: ${others.map((other) => plain(other, 200)).join('; ')}.`,
    ` Страна: ${plain(hotel.country, 100)}.`,
    hotel.resort === null ? '' : ` Курорт: ${plain(hotel.resort, 100)}.`,
    hotel.stars === null ? '' : ` Категория: ${hotel.stars}*.`,
  ].join('');
}

/** The text of the model's message; undefined — none. */
function answerText(output: readonly { type: string }[]): string | undefined {
  const message = output.find((item): item is ResponseOutputMessage => item.type === 'message');
  return message?.content.find((part) => part.type === 'output_text')?.text;
}

/** The JSON of a text; undefined — not JSON. */
function jsonOf(text: string | undefined): unknown {
  if (text === undefined) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}
```

Замените содержимое `apps/api/src/hotels/hotel-link-search.ts`:

```ts
import { aiModel, WEB_SEARCH_CALL_USD } from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, count, eq, gte, inArray } from 'drizzle-orm';
import { InjectPinoLogger } from 'nestjs-pino';
import { AiRunLog, bishkekDayStart } from '../ai/ai-run-log.js';
import { formerHotelNames, hotelNameForAi } from '../ai/ai-format.js';
import { spentSince } from '../ai/daily-spend.js';
import { ModelError } from '../ai/model-client.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import {
  aiRuns,
  hotelFacts,
  type HotelFactsSeen,
  hotelLinks,
  supplierCountries,
  supplierHotels,
  supplierResorts,
} from '../db/schema.js';
import { hotelJobKey, type HotelLinkJob } from '../queue/queues.js';
import { starsOf } from '../search/search-results.js';
import { SettingsService } from '../settings/settings.service.js';
import {
  BOOKING_SEARCH_EFFORT,
  BOOKING_SEARCH_MODEL,
  type BookingFactsOutcome,
  BookingLinkFinder,
  type BookingSearchHotel,
  type BookingSearchOutcome,
} from './booking-link-finder.js';
import { countryCodeOf } from './booking-url.js';
import { bookingPageOf, checkFacts, factsFresh, NO_FACTS } from './hotel-facts.js';
import {
  pageRating,
  pickReviewPage,
  type ReviewHotel,
  type ReviewRating,
  type ReviewSite,
} from './review-page.js';

/** The search as nobody has it: what the tools get where there is no service (tests). */
export const NO_LINK_SEARCH: Pick<HotelLinkSearch, 'run'> = {
  run: () => Promise.resolve({ outcome: 'off' }),
};

/** Where the service writes its lines. PinoLogger fits it. */
export interface HotelLinkSearchLogger {
  info(fields: Record<string, unknown>, message: string): void;
  warn(fields: Record<string, unknown>, message: string): void;
}

/** How a read of the facts is asked (stage 10, part 52). */
export interface FactsReadOptions {
  /**
   * Ahead of a question — the hotels of a list sent: only while the passes of the day are fewer
   * than half the daily limit (the other half is the customers' questions').
   */
  ahead?: boolean;
}

/** The passes the daily limit of the searches counts (`hotels.bookingDailyLimit`). */
const LIMITED_SOURCES = ['hotel_link', 'hotel_facts'] as const;
/** What a row of `hotel_links` gives the search of a hotel. */
type HotelRow = {
  name: string | null;
  country: string | null;
  resort: string | null;
  stars: number | null;
};

/**
 * The job `hotel.link` (stage 6, part 5c; part 5h): the search of the page of one hotel with the
 * reviews of its guests at Booking.com (part 5i: Booking.com only) — once a hotel: a row of `hotel_links`
 * left `pending`, within the daily limit of searches (`hotels.bookingDailyLimit`: passes of
 * `ai_runs` with `source` 'hotel_link' or 'hotel_facts' today, failed ones included) and the daily
 * limit of the AI (`ai.dailyBudgetUsd`). The pass is a row of `ai_runs`: the tokens at the prices
 * of the model, plus WEB_SEARCH_CALL_USD per web search, of both sites. The page is chosen by the
 * code from the results the search saw (pickReviewPage): `found` goes to the customers at once
 * (`booking_url` keeps the page of either site), `rejected` and `none` end the search for good (a
 * manager may set a link); a pass cut short, a failure of the model, a limit leave the row
 * `pending` — it is asked for again when the hotel is shown again. Stage 10, part 52: the facts of
 * the hotel of its page (readFacts) — the page searched first when it is still to be, a pass of
 * `source` 'hotel_facts', in the same daily limit.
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

  /** The passes running in this process, by `hotelJobKey`: a hotel is searched once at a time. */
  readonly #running = new Map<string, Promise<{ outcome: string }>>();
  /** The reads of the facts running in this process, by `hotelJobKey` (stage 10, part 52). */
  readonly #reading = new Map<string, Promise<{ outcome: string }>>();

  run(job: HotelLinkJob, signal?: AbortSignal): Promise<{ outcome: string }> {
    const key = hotelJobKey(job);
    const running = this.#running.get(key);
    if (running !== undefined) return running;
    const pass = this.#run(job, signal).finally(() => this.#running.delete(key));
    this.#running.set(key, pass);
    return pass;
  }

  /**
   * The facts of the hotel at Booking.com (stage 10, part 52), read now: its page searched first
   * when it is still to be (run); facts of that page read within 90 days (14 — of a read that found
   * none) are not read again; the daily limits as run's — ahead of a question half the limit of the
   * searches. What the search said is checked (checkFacts) and kept in `hotel_facts`, rejected and
   * empty too; a failure keeps nothing. One read of a hotel at a time.
   */
  readFacts(
    job: HotelLinkJob,
    options: FactsReadOptions = {},
    signal?: AbortSignal,
  ): Promise<{ outcome: string }> {
    const key = hotelJobKey(job);
    const running = this.#reading.get(key);
    if (running !== undefined) return running;
    const pass = this.#readFacts(job, options.ahead === true, signal).finally(() =>
      this.#reading.delete(key),
    );
    this.#reading.set(key, pass);
    return pass;
  }

  async #run(job: HotelLinkJob, signal?: AbortSignal): Promise<{ outcome: string }> {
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
    const limited = await this.#limited(false);
    if (limited !== undefined) return done(limited);

    const searched = await this.#hotelOf(job, row);
    const checkedAt = new Date();
    if (searched === 'no_name') return done('no_name');
    // Booking.com only (the owner, 2026-11-02: «trip.com не нужен. только букинг»); a country
    // without its code cannot be checked there.
    if (searched === 'country_unknown') {
      await this.#settle(job, 'rejected', null, checkedAt);
      return done('rejected:country_unknown');
    }
    const { hotel, check } = searched;
    const sites: ReviewSite[] = ['booking'];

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
    let searches = 0;
    let cutShort = false;
    const refused: string[] = [];
    for (const site of sites) {
      let answer: BookingSearchOutcome;
      try {
        answer = await this.finder.find(hotel, site, signal);
      } catch (error) {
        const code = error instanceof ModelError ? `model_${error.code}` : 'internal';
        await this.runs.fail(runId, 'failed', code, performance.now() - started);
        if (!(error instanceof ModelError)) throw error;
        return done(`failed:${code}`, { searches });
      }
      await this.runs.addResponse(runId, model, answer.usage);
      if (answer.searches > 0)
        await this.runs.addCost(runId, answer.searches * WEB_SEARCH_CALL_USD);
      searches += answer.searches;
      if (answer.status === 'incomplete') {
        cutShort = true;
        continue;
      }
      const pick = pickReviewPage({
        site,
        results: answer.results,
        picked: answer.picked,
        hotel: check,
      });
      if (pick.ok) {
        await this.runs.replied(runId, performance.now() - started);
        await this.runs.finish(this.db, runId, 'replied', null);
        const rating = pageRating(site, pick.url, answer.results);
        await this.#settle(job, 'found', pick.url, checkedAt, rating);
        return done(`found:${site}`, { searches, rated: rating !== undefined });
      }
      if (pick.reason !== 'no_page') refused.push(`${site}_${pick.reason}`);
    }
    if (cutShort) {
      await this.runs.fail(runId, 'failed', 'incomplete', performance.now() - started);
      return done('failed:incomplete', { searches });
    }
    await this.runs.replied(runId, performance.now() - started);
    await this.runs.finish(this.db, runId, 'replied', null);
    if (refused.length === 0) {
      await this.#settle(job, 'none', null, checkedAt);
      return done('none', { searches });
    }
    await this.#settle(job, 'rejected', null, checkedAt);
    return done(`rejected:${refused.join(',')}`, { searches });
  }

  async #readFacts(
    job: HotelLinkJob,
    ahead: boolean,
    signal?: AbortSignal,
  ): Promise<{ outcome: string }> {
    const done = (outcome: string, fields: Record<string, unknown> = {}) => {
      this.logger.info(
        { supplierId: job.supplierId, hotel: job.externalId, outcome, ahead, ...fields },
        'hotel facts read',
      );
      return { outcome };
    };
    if (!(await this.settings.get('hotels.bookingLinks'))) return done('off');
    // The page first (stage 6, part 5h): a hotel still to be searched is searched now.
    await this.run(job, signal);
    const [row] = await this.db
      .select({
        id: hotelLinks.id,
        status: hotelLinks.bookingStatus,
        url: hotelLinks.bookingUrl,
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
    const page = row.url;
    if (page === null || (row.status !== 'found' && row.status !== 'manual')) {
      return done('no_page');
    }
    const [kept] = await this.db
      .select({ status: hotelFacts.status, readAt: hotelFacts.readAt, page: hotelFacts.pageUrl })
      .from(hotelFacts)
      .where(and(eq(hotelFacts.hotelLinkId, row.id), eq(hotelFacts.source, 'booking')))
      .limit(1);
    if (kept !== undefined && kept.page === page && factsFresh(kept, new Date())) {
      return done('fresh');
    }
    const limited = await this.#limited(ahead);
    if (limited !== undefined) return done(limited);
    const searched = await this.#hotelOf(job, row);
    if (typeof searched === 'string') return done(`no_hotel:${searched}`);

    const model = aiModel(BOOKING_SEARCH_MODEL)!;
    const started = performance.now();
    const runId = await this.runs.start({
      turnId: null,
      conversationId: null,
      triggerMessageId: null,
      model: model.id,
      effort: BOOKING_SEARCH_EFFORT,
      promptVersions: {},
      source: 'hotel_facts',
    });
    let answer: BookingFactsOutcome;
    try {
      answer = await this.finder.facts(searched.hotel, page, signal);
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
    const check = checkFacts({
      answer: answer.answer,
      results: answer.results,
      pageUrl: page,
      hotel: searched.check,
      manual: row.status === 'manual',
    });
    await this.runs.replied(runId, performance.now() - started);
    await this.runs.finish(this.db, runId, 'replied', null);
    // What the search saw: the results (40 at most), the pieces of the page by the facts taken.
    const seen: HotelFactsSeen = {
      results: answer.results.slice(0, 40).map((result) => ({
        url: result.url.slice(0, 500),
        title: result.title === null ? null : result.title.slice(0, 200),
        own: bookingPageOf(result.url) === page,
      })),
      evidence: check.status === 'rejected' ? [] : check.evidence,
    };
    const values = {
      status: check.status,
      pageUrl: page,
      facts: check.status === 'found' ? check.facts : NO_FACTS,
      answer: answer.text.slice(0, 20_000),
      seen,
      readAt: new Date(),
    };
    await this.db
      .insert(hotelFacts)
      .values({ hotelLinkId: row.id, source: 'booking', ...values })
      .onConflictDoUpdate({ target: [hotelFacts.hotelLinkId, hotelFacts.source], set: values });
    if (check.status === 'rejected') {
      return done(`rejected:${check.reason}`, { searches: answer.searches });
    }
    return done(check.status, {
      searches: answer.searches,
      beach: check.facts.beachfront || check.facts.beach !== null,
      nearby: check.facts.nearby.length,
      amenities: check.facts.amenities.length,
      rooms: check.facts.rooms.length,
    });
  }

  /**
   * Why no pass may start now: the passes of the searches and the reads today are as many as the
   * daily limit allows (`ahead` — half of it), or the AI's money of the day is spent; undefined —
   * it may.
   */
  async #limited(ahead: boolean): Promise<'limit' | 'budget' | undefined> {
    const dayStart = bishkekDayStart(new Date());
    const [today] = await this.db
      .select({ searches: count() })
      .from(aiRuns)
      .where(and(inArray(aiRuns.source, [...LIMITED_SOURCES]), gte(aiRuns.createdAt, dayStart)));
    const limit = await this.settings.get('hotels.bookingDailyLimit');
    if ((today?.searches ?? 0) >= (ahead ? Math.floor(limit / 2) : limit)) return 'limit';
    if ((await spentSince(this.db, dayStart)) >= (await this.settings.get('ai.dailyBudgetUsd')))
      return 'budget';
    return undefined;
  }

  /**
   * The hotel as the search goes by it — the catalog's names and place, the offer's words of it
   * otherwise — and as a page is checked against; why there is none.
   */
  async #hotelOf(
    job: HotelLinkJob,
    row: HotelRow,
  ): Promise<{ hotel: BookingSearchHotel; check: ReviewHotel } | 'no_name' | 'country_unknown'> {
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
    if (name === null || name === undefined) return 'no_name';
    const latinName = catalog?.latinName ?? null;
    const hotel: BookingSearchHotel = {
      names: [
        ...new Set(
          [hotelNameForAi(name), latinName, ...formerHotelNames(name)].filter(
            (other): other is string => other !== null && other.trim() !== '',
          ),
        ),
      ],
      country: country ?? '',
      resort: catalog?.resort ?? row.resort ?? null,
      stars: catalog === undefined ? row.stars : starsOf(catalog.stars ?? undefined),
    };
    const countryCode = countryCodeOf(hotel.country);
    if (countryCode === undefined) return 'country_unknown';
    return {
      hotel,
      check: { names: [...new Set([name, ...hotel.names])], country: hotel.country, countryCode },
    };
  }

  async #settle(
    job: HotelLinkJob,
    status: 'found' | 'rejected' | 'none',
    url: string | null,
    at: Date,
    rating?: ReviewRating,
  ): Promise<void> {
    await this.db
      .update(hotelLinks)
      .set({
        bookingStatus: status,
        bookingUrl: url,
        bookingCheckedAt: at,
        bookingSetBy: null,
        reviewScore: rating === undefined ? null : Math.round(rating.score * 10),
        reviewCount: rating?.reviews ?? null,
      })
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

#### Правка `apps/api/src/hotels/hotel-links.ts`

Было:

```ts
import { hotelLinks, searches, supplierCountries, supplierDepartures } from '../db/schema.js';
```

Стало:

```ts
import {
  hotelFacts,
  type HotelFactsRow,
  hotelLinks,
  searches,
  supplierCountries,
  supplierDepartures,
} from '../db/schema.js';
```

#### Правка `apps/api/src/hotels/hotel-links.ts`

Было:

```ts
import { HOTEL_PAGES_SUPPLIER, HotelMatches, hotelRefKey } from './hotel-matches.js';
```

Стало:

```ts
import { factsFresh, type HotelFacts, readStoredFacts } from './hotel-facts.js';
import { HOTEL_PAGES_SUPPLIER, HotelMatches, hotelRefKey } from './hotel-matches.js';
```

#### Правка `apps/api/src/hotels/hotel-links.ts`

Было:

```ts
export const NO_HOTEL_LINKS: Pick<
  HotelLinks,
  'linkFor' | 'linksFor' | 'pendingSearches' | 'ratingsFor'
> = {
  linkFor: () => Promise.resolve({ hotel: null, tour: null }),
  linksFor: () => Promise.resolve(new Map()),
  pendingSearches: () => Promise.resolve([]),
  ratingsFor: () => Promise.resolve(new Map()),
};
```

Стало:

```ts
export const NO_HOTEL_LINKS: Pick<
  HotelLinks,
  'linkFor' | 'linksFor' | 'pendingSearches' | 'ratingsFor' | 'factsFor' | 'factsToRead'
> = {
  linkFor: () => Promise.resolve({ hotel: null, tour: null }),
  linksFor: () => Promise.resolve(new Map()),
  pendingSearches: () => Promise.resolve([]),
  ratingsFor: () => Promise.resolve(new Map()),
  factsFor: () => Promise.resolve(new Map()),
  factsToRead: () => Promise.resolve([]),
};
```

#### Правка `apps/api/src/hotels/hotel-links.ts`

Было:

```ts
  /** The links of the hotel of an offer as the card of a tour shows them. */
```

Стало:

```ts
  /**
   * The facts of the hotel of each offer read at Booking.com (stage 10, part 52), by the id of the
   * offer: of the page the hotel has now, whatever their age (old ones until new ones are read);
   * none — not read, nothing found, no page or another page now.
   */
  async factsFor(offers: readonly StoredOffer[]): Promise<Map<string, HotelFacts>> {
    const found = new Map<string, HotelFacts>();
    for (const [id, { row, facts }] of await this.#factsOf(offers)) {
      if (row?.bookingUrl == null || facts?.status !== 'found') continue;
      if (facts.pageUrl !== row.bookingUrl) continue;
      const read = readStoredFacts(facts.facts);
      if (read !== undefined) found.set(id, read);
    }
    return found;
  }

  /**
   * The hotels of the offers whose facts at Booking.com are to be read now (stage 10, part 52):
   * a page found or set, and no facts of it or facts too old (factsFresh), or the page still to be
   * searched (the search goes first); one job a hotel, the hotel that stands for the pair; none
   * while `hotels.bookingLinks` is off.
   */
  async factsToRead(
    offers: readonly StoredOffer[],
    now: Date = new Date(),
  ): Promise<HotelLinkJob[]> {
    if (offers.length === 0 || !(await this.settings.get('hotels.bookingLinks'))) return [];
    const jobs = new Map<string, HotelLinkJob>();
    for (const { row, facts } of (await this.#factsOf(offers)).values()) {
      if (row === undefined) continue;
      const page =
        row.bookingUrl !== null &&
        (row.bookingStatus === 'found' || row.bookingStatus === 'manual');
      const stale =
        facts === undefined || facts.pageUrl !== row.bookingUrl || !factsFresh(facts, now);
      if (row.bookingStatus !== 'pending' && !(page && stale)) continue;
      const job = { supplierId: row.supplierId, externalId: row.externalId };
      jobs.set(hotelJobKey(job), job);
    }
    return [...jobs.values()];
  }

  /** The row of the hotel of each offer (the one of the pair) and its facts at Booking.com, by the id of the offer. */
  async #factsOf(
    offers: readonly StoredOffer[],
  ): Promise<Map<string, { row: HotelLinkRow | undefined; facts: HotelFactsRow | undefined }>> {
    const result = new Map<
      string,
      { row: HotelLinkRow | undefined; facts: HotelFactsRow | undefined }
    >();
    if (offers.length === 0) return result;
    const twins = await this.matches.canonicalMany(offers.map(refOf));
    const keyOf = (offer: StoredOffer): string =>
      hotelRefKey(twins.get(hotelRefKey(refOf(offer))) ?? refOf(offer));
    const rows = await this.#rows([...new Set(offers.map(keyOf))].map(keyToRef));
    const ids = [...rows.values()].map((row) => row.id);
    const facts =
      ids.length === 0
        ? []
        : await this.db
            .select()
            .from(hotelFacts)
            .where(and(inArray(hotelFacts.hotelLinkId, ids), eq(hotelFacts.source, 'booking')));
    const byRow = new Map(facts.map((one) => [one.hotelLinkId, one]));
    for (const offer of offers) {
      const row = rows.get(keyOf(offer));
      result.set(offer.id, { row, facts: row === undefined ? undefined : byRow.get(row.id) });
    }
    return result;
  }

  /** The links of the hotel of an offer as the card of a tour shows them. */
```

Применение: `node $T/apply-step.mjs $P 3 3 .`, `node $T/apply-edits.mjs $P 3 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
pnpm exec vitest run apps/api/test/hotel-links.int-spec.ts 2>&1 | grep -E "Tests |FAIL" | head -6
pnpm exec vitest run apps/api/src/hotels/ 2>&1 | grep -E "Tests |FAIL" | head -4
```

Expected: `types-ok`; `hotel-links` — 10 из 10; тесты `src/hotels/` — проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
F=(apps/api/src/hotels/booking-link-finder.ts apps/api/src/hotels/hotel-link-search.ts apps/api/src/hotels/hotel-links.ts apps/api/test/hotel-links.int-spec.ts)
pnpm exec eslint "${F[@]}" && pnpm exec prettier --check "${F[@]}"
git add "${F[@]}"
git commit -m "feat(hotels): the facts of a hotel read at Booking.com - one web search by the name after its page, the page searched first when it is still to be; kept with what the search saw, read again after 90 days, a pass of its own in the daily limit of the searches, ahead of a question in half of it

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Что получает модель — `get_offer_details`, `get_hotel_info`, списки и кандидаты; ожидание 10 с, справка заранее, `AI_RULES`

**Files:**
- Create: `apps/api/src/ai/hotel-facts-for-ai.ts`, `apps/api/src/ai/hotel-facts-for-ai.spec.ts`, `apps/api/src/ai/ai-hotel-facts-tool.spec.ts`
- Modify: `apps/api/src/ai/ai-tools.ts` (импорт, типы зависимостей, `#withLinks`, `#bookingFacts`, `#showList`, `candidateView`, `#withCandidates`, `get_offer_details`, `get_hotel_info`), `apps/api/src/ai/ai-context.ts` (`AI_RULES`), `apps/api/src/ai/ai-context.spec.ts`, `apps/api/src/ai/ai-tools.spec.ts`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/ai/hotel-facts-for-ai.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { type HotelFacts, NO_FACTS } from '../hotels/hotel-facts.js';
import type { HotelInfo } from '../search/hotel-details.js';
import {
  beachesOf,
  factsForAi,
  saidByBooking,
  withBookingBeach,
  withoutBooking,
} from './hotel-facts-for-ai.js';

/** The facts of Andaman Beach Hotel (Phuket) as the probe of 01.12 read them (stage 10, part 52). */
const ANDAMAN: HotelFacts = {
  beachfront: false,
  beach: '355 ft',
  center: null,
  airport: '22 mi',
  nearby: [
    { place: 'Patong Boxing Stadium', distance: '1.7 mi' },
    { place: 'Bangla Road', distance: null },
  ],
  amenities: ['Outdoor swimming pool', 'Free WiFi'],
  rooms: [{ name: 'Deluxe King Room with Balcony and Sea View', size: '32 m²', view: 'Sea View' }],
  built: null,
};
/** What Kompas says of the same hotel (the task: «2-я береговая линия», «пляж 300 м», «аэропорт 35 км»). */
const KOMPAS: Extract<HotelInfo, { status: 'found' }> = {
  status: 'found',
  description:
    'Отель расположен на 2-й береговой линии, в центре Патонга. До пляжа 300 м. Рядом магазины и рестораны.',
  location: 'Расстояние до моря: 2-я береговая линия, 300 м; Пляж: Песчаный',
  transfer: 'До аэропорта 35 км, около 50 минут. До центра 1,5 км.',
  address: 'Patong, Phuket',
  amenities: [
    { group: 'Расстояние до моря', name: '2-я береговая линия' },
    { group: 'Расстояние до моря', name: '300 м' },
    { group: 'Пляж', name: 'Песчаный пляж' },
    { group: 'Бассейн', name: 'Открытый бассейн' },
  ],
  photos: [],
  fetchedAt: new Date('2026-11-01T00:00:00Z'),
  source: 'page',
  rooms: [],
  notes: null,
};

describe('the facts of a hotel at Booking.com for the model (stage 10, part 52)', () => {
  it('gives what the page says in the words of the customer, and nothing for what it does not', () => {
    expect(factsForAi(ANDAMAN)).toEqual({
      beachfront: false,
      beach_distance: 'около 110 м',
      airport_distance: 'около 35 км',
      nearby: [
        { place: 'Patong Boxing Stadium', distance: 'около 2,7 км' },
        { place: 'Bangla Road', distance: null },
      ],
      booking_facts: {
        amenities: ['Outdoor swimming pool', 'Free WiFi'],
        rooms: [
          { name: 'Deluxe King Room with Balcony and Sea View', size: '32 m²', view: 'Sea View' },
        ],
      },
    });
    expect(
      factsForAi({ ...NO_FACTS, beachfront: true, center: '15 min walk', built: '2015' }),
    ).toEqual({
      beachfront: true,
      center_distance: '15 минут пешком',
      booking_facts: { built: '2015' },
    });
    expect(factsForAi(NO_FACTS)).toEqual({});
    expect(factsForAi(undefined)).toEqual({});
  });

  it('leaves out of the supplier’s text what Booking.com says of the same: the line and the distance of the beach, the airport', () => {
    const view = withoutBooking(KOMPAS, ANDAMAN);
    expect(view.description).toBe('Рядом магазины и рестораны.');
    expect(view.location).toBe('Пляж: Песчаный');
    // The airport goes; the centre stays — Booking.com says nothing of it.
    expect(view.transfer).toBe('До центра 1,5 км.');
    expect(view.amenities).toEqual([
      { group: 'Пляж', name: 'Песчаный пляж' },
      { group: 'Бассейн', name: 'Открытый бассейн' },
    ]);
    expect(view.address).toBe('Patong, Phuket');
    // Nothing of Booking.com of the beach: the supplier's line stays.
    expect(withoutBooking(KOMPAS, { ...ANDAMAN, beach: null, airport: null })).toEqual(KOMPAS);
    expect(withoutBooking(KOMPAS, undefined)).toEqual(KOMPAS);
    expect(saidByBooking('2-я береговая линия', ANDAMAN)).toBe(true);
    expect(saidByBooking('Family', ANDAMAN)).toBe(false);
    expect(saidByBooking('2-я береговая линия', undefined)).toBe(false);
    // A number with a comma is no end of a part.
    expect(withoutBooking({ ...KOMPAS, location: 'До моря 1,5 км.' }, ANDAMAN).location).toBeNull();
  });

  it('knows a distance of the supplier written in full words, and not a size of a room (stage 10, part 52, the final review)', () => {
    expect(
      withoutBooking(
        {
          ...KOMPAS,
          description: 'Отель в 300 метров от пляжа. Номера площадью 25 м² с видом на море.',
        },
        { ...NO_FACTS, beach: '355 ft' },
      ).description,
    ).toBe('Номера площадью 25 м² с видом на море.');
    expect(
      withoutBooking(
        { ...KOMPAS, description: 'До моря 5 минут пешком. Рядом кафе.' },
        { ...NO_FACTS, beach: '355 ft' },
      ).description,
    ).toBe('Рядом кафе.');
  });

  it('puts the beach of Booking.com over the agency’s line of a list: on the beach — the first line, else none', () => {
    const facts = new Map<string, HotelFacts>([
      ['a', { ...NO_FACTS, beachfront: true }],
      ['b', ANDAMAN],
      ['c', NO_FACTS],
    ]);
    const beaches = beachesOf(['a', 'b', 'c', 'd'], facts);
    expect([...beaches]).toEqual([
      ['a', { beachfront: true, distance: null }],
      ['b', { beachfront: false, distance: 'около 110 м' }],
    ]);
    expect(withBookingBeach({ b: 1, c: 2, d: 3 }, beaches)).toEqual({ a: 1, c: 2, d: 3 });
  });
});
```

Создайте `apps/api/src/ai/ai-hotel-facts-tool.spec.ts`:

```ts
import { type OfferContentsResponse, type SettingKey, settingDefinition } from '@amin/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { HotelLinkSearch } from '../hotels/hotel-link-search.js';
import { type HotelFacts, NO_FACTS } from '../hotels/hotel-facts.js';
import type { HotelLinks } from '../hotels/hotel-links.js';
import type { HotelDetails, HotelInfo } from '../search/hotel-details.js';
import type { OfferContents } from '../search/offer-contents.js';
import { AiTools } from './ai-tools.js';
import type { ShownOffer } from './conversation-offers.js';

/*
 * The facts of a hotel at Booking.com in the answers about it (stage 10, part 52): read now when
 * missing (the turn waits 10 s at most), given beside the supplier's text, the supplier's of the
 * same subject left out; a hotel of Crystal Bay without a page of the supplier — the facts alone.
 */

const unused = () => Promise.reject(new Error('not used by this test'));
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
const CONTEXT = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12' };
const OFFER: ShownOffer = {
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f01',
  searchId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00',
  rank: 1,
  supplierId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01',
  supplierCode: 'kompas',
  externalOfferId: '0x01',
  request: {},
  hotelExternalId: '7001',
  hotelName: 'Andaman Beach Hotel Phuket',
  resortExternalId: '9',
  resortName: 'Пхукет',
  stars: 4,
  category: '4*',
  room: 'DELUXE',
  meal: 'BB',
  checkIn: '2026-12-20',
  nights: 7,
  adults: 2,
  childrenAges: [],
  price: 1500,
  currency: 'USD',
  priceKgs: null,
  fxRate: null,
  hotelAvailability: 'yes',
  flightThere: 'yes',
  flightBack: 'yes',
  instantConfirmation: null,
  hotelKey: null,
  raw: { hotelAttributes: ['Family', '2-я береговая линия'] },
  createdAt: new Date('2026-12-01T05:00:00.000Z'),
  number: 1,
  list: 1,
  index: 1,
  current: true,
};
const KOMPAS: HotelInfo = {
  status: 'found',
  description: 'Отель на 2-й береговой линии. До пляжа 300 м. Рядом магазины.',
  location: 'Расстояние до моря: 2-я береговая линия; Пляж: Песчаный',
  transfer: 'До аэропорта 35 км.',
  address: 'Patong, Phuket',
  amenities: [{ group: 'Расстояние до моря', name: '300 м' }],
  photos: [],
  fetchedAt: new Date('2026-11-01T00:00:00Z'),
  source: 'page',
  rooms: [],
  notes: null,
};
const ANDAMAN: HotelFacts = {
  ...NO_FACTS,
  beach: '355 ft',
  airport: '22 mi',
  nearby: [{ place: 'Patong Boxing Stadium', distance: '1.7 mi' }],
  amenities: ['Free WiFi'],
};
const NOT_ASKED: OfferContentsResponse = {
  status: 'off',
  items: null,
  there: null,
  back: null,
  extras: null,
};
const JOB = { supplierId: OFFER.supplierId, externalId: OFFER.hotelExternalId };

/** The tools with the offer №1, the supplier's text, the facts kept and the read the test gives. */
function toolsWith(input: {
  info: HotelInfo;
  /** The facts kept before a read, and after it. */
  before?: HotelFacts;
  after?: HotelFacts;
  /** The read never ends. */
  hanging?: boolean;
}) {
  let read = false;
  const reads: unknown[] = [];
  const links: Pick<HotelLinks, 'linkFor' | 'pendingSearches' | 'factsFor' | 'factsToRead'> = {
    linkFor: () => Promise.resolve({ hotel: null, tour: null }),
    pendingSearches: () => Promise.resolve([]),
    factsToRead: () => Promise.resolve(input.after === undefined || read ? [] : [JOB]),
    factsFor: (offers) => {
      const facts = read ? input.after : input.before;
      return Promise.resolve(
        new Map(facts === undefined ? [] : offers.map((offer) => [offer.id, facts])),
      );
    },
  };
  const linkSearch: Pick<HotelLinkSearch, 'run' | 'readFacts'> = {
    run: unused,
    readFacts: (job, options) => {
      reads.push([job, options]);
      if (input.hanging === true) return new Promise(() => undefined);
      read = true;
      return Promise.resolve({ outcome: 'found' });
    },
  };
  const hotels: Pick<HotelDetails, 'forOffer'> = { forOffer: () => Promise.resolve(input.info) };
  const contents: Pick<OfferContents, 'forOffer'> = { forOffer: () => Promise.resolve(NOT_ASKED) };
  const tools = new AiTools(
    { search: unused },
    { options: unused },
    {
      number: unused,
      current: unused,
      find: (_conversation, label) => Promise.resolve(label === '№1' ? OFFER : undefined),
    },
    settings,
    { create: unused },
    { active: unused },
    undefined,
    hotels,
    links,
    undefined,
    linkSearch,
    undefined,
    undefined,
    contents,
  );
  return { tools, reads };
}

const offerDetails = (tools: AiTools) =>
  tools.call('get_offer_details', JSON.stringify({ offer: '№1', list: null }), CONTEXT);
const hotelInfo = (tools: AiTools) =>
  tools.call('get_hotel_info', JSON.stringify({ offer: '№1', list: null }), CONTEXT);

describe('the facts of a hotel at Booking.com in the answers (stage 10, part 52)', () => {
  afterEach(() => vi.useRealTimers());

  it('get_offer_details: the facts of Booking.com read now, and the supplier’s of the same subject left out', async () => {
    const { tools, reads } = toolsWith({ info: KOMPAS, after: ANDAMAN });

    const result = await offerDetails(tools);

    expect(reads).toEqual([[JOB, undefined]]);
    expect(result.output).toMatchObject({
      status: 'found',
      beachfront: false,
      beach_distance: 'около 110 м',
      airport_distance: 'около 35 км',
      nearby: [{ place: 'Patong Boxing Stadium', distance: 'около 2,7 км' }],
      booking_facts: { amenities: ['Free WiFi'] },
      hotel_features: ['Family'],
      hotel_description: 'Рядом магазины.',
      hotel_location: 'Пляж: Песчаный',
      hotel_transfer: null,
      hotel_amenities: null,
    });
    expect(JSON.stringify(result.output)).not.toMatch(/лини|300 м|До аэропорта/u);
  });

  it('get_offer_details without facts: the supplier’s text as before, no fields of Booking.com', async () => {
    const { tools, reads } = toolsWith({ info: KOMPAS });

    const result = await offerDetails(tools);

    expect(reads).toEqual([]);
    expect(result.output).toMatchObject({
      hotel_features: ['Family', '2-я береговая линия'],
      hotel_description: 'Отель на 2-й береговой линии. До пляжа 300 м. Рядом магазины.',
      hotel_transfer: 'До аэропорта 35 км.',
    });
    for (const field of ['beachfront', 'beach_distance', 'nearby', 'booking_facts']) {
      expect([field, field in result.output]).toEqual([field, false]);
    }
  });

  it('waits 10 s at most for a read; late — the supplier’s text, the read goes on', async () => {
    vi.useFakeTimers();
    const { tools, reads } = toolsWith({ info: KOMPAS, after: ANDAMAN, hanging: true });
    let done = false;
    const pending = offerDetails(tools).then((result) => {
      done = true;
      return result;
    });

    await vi.advanceTimersByTimeAsync(9_900);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    expect(done).toBe(true);
    const result = await pending;
    expect(reads).toHaveLength(1);
    expect('beach_distance' in result.output).toBe(false);
    expect(result.output['hotel_transfer']).toBe('До аэропорта 35 км.');
  });

  it('get_hotel_info: the facts beside the supplier’s text; a hotel without a page of the supplier — the facts alone; neither — no_info', async () => {
    const both = await hotelInfo(toolsWith({ info: KOMPAS, before: ANDAMAN }).tools);
    expect(both.output).toMatchObject({
      status: 'found',
      hotel_text: 'Рядом магазины.',
      hotel_transfer: null,
      beach_distance: 'около 110 м',
      nearby: [{ place: 'Patong Boxing Stadium', distance: 'около 2,7 км' }],
    });

    // A hotel of Crystal Bay: no page of the supplier.
    const alone = await hotelInfo(toolsWith({ info: { status: 'none' }, after: ANDAMAN }).tools);
    expect(alone.output).toEqual({
      status: 'found',
      hotel: 'Andaman Beach Hotel Phuket',
      beachfront: false,
      beach_distance: 'около 110 м',
      airport_distance: 'около 35 км',
      nearby: [{ place: 'Patong Boxing Stadium', distance: 'около 2,7 км' }],
      booking_facts: { amenities: ['Free WiFi'] },
    });
    const none = await hotelInfo(toolsWith({ info: { status: 'none' } }).tools);
    expect(none.output['status']).toBe('no_info');
    const loading = await hotelInfo(
      toolsWith({ info: { status: 'unavailable' }, before: ANDAMAN }).tools,
    );
    expect(loading.output).toMatchObject({ status: 'loading', beach_distance: 'около 110 м' });

    const description = toolsWith({ info: KOMPAS }).tools.definitions.find(
      (definition) => definition.name === 'get_hotel_info',
    )!.description;
    expect(description).toContain('nearby — что рядом');
    expect(description).toContain('beachfront: true — отель на берегу');
    expect(description).toContain('сайт не называй');
  });
});
```

#### Правка импорта `apps/api/src/ai/ai-tools.spec.ts` (итоговая проверка)

Было: `import { describe, expect, it } from 'vitest';` — стало: `import { describe, expect, it, vi } from 'vitest';` (справки заранее идут по одной, тест ждёт их через `vi.waitFor`).

#### Правка `apps/api/src/ai/ai-tools.spec.ts`

Было:

```ts
  it('tells the cheapest offer beside a list of the agency hotels only, without its hotel, and how to speak of it (stage 10, part 2)', async () => {
```

Стало:

```ts
  it('gives the beach of Booking.com before the agency’s line: on the beach — beachfront and «1-я линия», not — the distance, no line; the hotels of the list read ahead (stage 10, part 52)', async () => {
    const front = { ...OFFER };
    const advised = { ...OFFER, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f02', price: 1_900 };
    const found = {
      ...resultsOf([front, advised]),
      picks: { [front.id]: 'cheapest' as const, [advised.id]: 'agency_pick' as const },
      beachLines: { [advised.id]: 1 },
    };
    const ahead: unknown[] = [];
    const links = {
      linkFor: unused,
      linksFor: () => Promise.resolve(new Map()),
      pendingSearches: () => Promise.resolve([]),
      factsToRead: (offers: readonly { id: string }[]) =>
        Promise.resolve(offers.map((offer) => ({ supplierId: 'kompas', externalId: offer.id }))),
      factsFor: () =>
        Promise.resolve(
          new Map([
            [front.id, { ...NO_FACTS, beachfront: true }],
            [advised.id, { ...NO_FACTS, beach: '355 ft' }],
          ]),
        ),
    };
    const linkSearch = {
      run: unused,
      readFacts: (job: unknown, options: unknown) => {
        ahead.push([job, options]);
        return Promise.resolve({ outcome: 'found' });
      },
    };

    const result = await toolsFinding(found, { links, linkSearch }).call(
      'search_tours',
      search,
      context,
    );

    const offers = result.output['offers'] as Record<string, unknown>[];
    expect(
      offers.map((offer) => [offer['beachfront'], offer['beach_distance'], offer['beach_line']]),
    ).toEqual([
      [true, undefined, undefined],
      [false, 'около 110 м', undefined],
    ]);
    expect(result.list!.text.match(/🏖/gu)).toHaveLength(1);
    expect(result.list!.text).toContain('🏖 1-я линия');
    await vi.waitFor(() =>
      expect(ahead).toEqual([
        [{ supplierId: 'kompas', externalId: front.id }, { ahead: true }],
        [{ supplierId: 'kompas', externalId: advised.id }, { ahead: true }],
      ]),
    );
  });

  it('tells the cheapest offer beside a list of the agency hotels only, without its hotel, and how to speak of it (stage 10, part 2)', async () => {
```

#### Правка `apps/api/src/ai/ai-tools.spec.ts`

Было:

```ts
import type { AiDirection, AiSearchResults } from '../search/search.service.js';
```

Стало:

```ts
import { NO_FACTS } from '../hotels/hotel-facts.js';
import type { AiDirection, AiSearchResults } from '../search/search.service.js';
```

#### Правка `apps/api/src/ai/ai-context.spec.ts`

Было:

```ts
    expect(AI_RULES).toContain(
      'block_package, flight_kind, beach_line, hotel_places, flight_seats',
    );
```

Стало:

```ts
    expect(AI_RULES).toContain(
      'block_package, flight_kind, beachfront, beach_distance, beach_line, hotel_places, flight_seats',
    );
```

#### Правка `apps/api/src/ai/ai-context.spec.ts`

Было:

```ts
    expect(AI_RULES).toContain(
      'Просят ближе к морю или первую линию — советуй варианты с beach_line 1; таких нет — скажи, что отелей с отметкой первой линии в подборке нет, и предложи уточнить у менеджера; расстояний до моря не придумывай.',
    );
```

Стало:

```ts
    // Stage 10, part 52: the beach of Booking.com first; «линия» only of beachfront.
    expect(AI_RULES).toContain(
      'Просят ближе к морю или первую линию — советуй варианты с beachfront: true, у вариантов без beachfront — с beach_line 1; таких нет — так и скажи и назови ближайшие по beach_distance, а его нет — предложи уточнить у менеджера; «на первой линии» — только при beachfront: true или beach_line 1, при beachfront: false называй beach_distance и слово «линия» не говори; расстояний до моря не придумывай.',
    );
```

#### Правка `apps/api/src/ai/ai-context.spec.ts`

Было:

```ts
      'только если они есть в agency_advice, beach_line или в ответе get_hotel_info',
```

Стало:

```ts
      'только если они есть в agency_advice, beachfront, beach_distance, beach_line или в ответах get_offer_details и get_hotel_info',
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
    // Stage 10, part 47 (the review): «есть» only to a question of the places, +46.

```

Стало:

```ts
    // Stage 10, part 47 (the review): «есть» only to a question of the places, +46.
    // Stage 10, part 52: the beach of Booking.com before the agency's line, «линия» only of beachfront, +266.

```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
        78 +
        46,
    );
```

Стало:

```ts
        78 +
        46 +
        266,
    );
```

#### Правка `apps/api/src/ai/settings-in-texts.spec.ts`

Было:

```ts
      // («есть» only to a question of the places: the review).
    ).toBe('11629256b5ffce39d19a2a9ac1e4ccdb001312c2f09e3b6d0d0e61465e5ccd86');
```

Стало:

```ts
      // («есть» only to a question of the places: the review);
      // part 52: the beach of Booking.com (beachfront, beach_distance) before the agency's line.
    ).toBe('f3f5564d45741fd60101e1e918c5262a00cd94181bba3ea6f8f273a67ec6f54a');
```

Применение: `node $T/apply-step.mjs $P 4 1 .`, `node $T/apply-edits.mjs $P 4 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
for f in hotel-facts-for-ai ai-hotel-facts-tool ai-tools ai-context; do echo "== $f"; pnpm exec vitest run apps/api/src/ai/$f.spec.ts 2>&1 | grep -E "Tests |FAIL|Error:" | head -4; done
```

Expected: `hotel-facts-for-ai` — модуля нет; `ai-hotel-facts-tool` — нет полей справки, `readFacts` не зовётся; `ai-tools` — новый тест (`beach_line` вместо `beachfront`); `ai-context` — 2 строки `AI_RULES`; `prompt-additions` (запас длины правил кода: +266) и `settings-in-texts` (отпечаток `AI_RULES`) падают после кода — их правки выше найдены прогоном всех тестов `src/ai`.

- [ ] **Step 3: Код**

Создайте `apps/api/src/ai/hotel-facts-for-ai.ts`:

```ts
import {
  type BookingBeach,
  bookingBeachOf,
  distanceWords,
  type HotelFacts,
} from '../hotels/hotel-facts.js';
import type { HotelInfo } from '../search/hotel-details.js';

/*
 * The facts of a hotel at Booking.com as the model reads them (stage 10, part 52; the owner's
 * decision of 2026-12-01: «Туроператор и Booking говорят разное - бот даёт одно: сведения
 * Booking»): the distances in the words of the customer (distanceWords), only the fields the page
 * says; where Booking.com says a subject — the beach, the airport, the centre — the supplier's
 * words of it are left out of the same answer, so the model has one of them to give.
 */

type FoundHotel = Extract<HotelInfo, { status: 'found' }>;
type Subject = 'beach' | 'airport' | 'center';

/** The fields of the facts for the model; none for what the page does not say. */
export function factsForAi(facts: HotelFacts | undefined): Record<string, unknown> {
  if (facts === undefined) return {};
  const words = (raw: string | null): string | null => (raw === null ? null : distanceWords(raw));
  const center = words(facts.center);
  const airport = words(facts.airport);
  const nearby = facts.nearby.map((one) => ({ place: one.place, distance: words(one.distance) }));
  const booking = {
    ...(facts.amenities.length === 0 ? {} : { amenities: facts.amenities }),
    ...(facts.rooms.length === 0
      ? {}
      : {
          rooms: facts.rooms.map((room) => ({
            name: room.name,
            ...(room.size === null ? {} : { size: room.size }),
            ...(room.view === null ? {} : { view: room.view }),
          })),
        }),
    ...(facts.built === null ? {} : { built: facts.built }),
  };
  return {
    ...beachForAi(bookingBeachOf(facts)),
    ...(center === null ? {} : { center_distance: center }),
    ...(airport === null ? {} : { airport_distance: airport }),
    ...(nearby.length === 0 ? {} : { nearby }),
    ...(Object.keys(booking).length === 0 ? {} : { booking_facts: booking }),
  };
}

/** The beach of Booking.com for the model: on the beach or not, how far. */
export function beachForAi(beach: BookingBeach | undefined): {
  beachfront?: boolean;
  beach_distance?: string;
} {
  if (beach === undefined) return {};
  return {
    beachfront: beach.beachfront,
    ...(beach.distance === null ? {} : { beach_distance: beach.distance }),
  };
}

/** The beach of Booking.com of each offer of `ids` that has one. */
export function beachesOf(
  ids: readonly string[],
  facts: ReadonlyMap<string, HotelFacts>,
): Map<string, BookingBeach> {
  const beaches = new Map<string, BookingBeach>();
  for (const id of ids) {
    const beach = bookingBeachOf(facts.get(id));
    if (beach !== undefined) beaches.set(id, beach);
  }
  return beaches;
}

/**
 * The lines of the beach a list writes (offer-list: «🏖 1-я линия»), Booking.com's first: on the
 * beach — the first line; not on it — no line (the word is not said of it); none — the agency's.
 */
export function withBookingBeach(
  lines: Readonly<Record<string, number>>,
  beaches: ReadonlyMap<string, BookingBeach>,
): Record<string, number> {
  const result: Record<string, number> = {};
  for (const [id, line] of Object.entries(lines)) if (!beaches.has(id)) result[id] = line;
  for (const [id, beach] of beaches) if (beach.beachfront) result[id] = 1;
  return result;
}

/** A distance in the supplier's Russian: «300 м», «1,5 км», «50 минут». */
const DISTANCE = /\d+(?:[.,]\d+)?\s*(?:км|метр\p{L}*|мин\p{L}*|м|km|m)(?![\p{L}\p{N}²³])/iu;
const LINE = /лини[яиюей]/iu;
/** Whether a piece of the supplier's text says a subject: the beach by its line or its distance. */
const SAYS: Readonly<Record<Subject, (part: string) => boolean>> = {
  beach: (part) =>
    LINE.test(part) || (/мор[еяю]|пляж|beach|sea/iu.test(part) && DISTANCE.test(part)),
  airport: (part) => /аэропорт|airport/iu.test(part) && DISTANCE.test(part),
  center: (part) => /центр|cent(?:er|re)/iu.test(part) && DISTANCE.test(part),
};

/** The subjects Booking.com says of the hotel. */
function subjectsOf(facts: HotelFacts | undefined): Subject[] {
  if (facts === undefined) return [];
  return [
    ...(bookingBeachOf(facts) === undefined ? [] : (['beach'] as const)),
    ...(facts.airport === null ? [] : (['airport'] as const)),
    ...(facts.center === null ? [] : (['center'] as const)),
  ];
}

/** Whether a piece of the supplier's words says what Booking.com says of the hotel. */
export function saidByBooking(part: string, facts: HotelFacts | undefined): boolean {
  return subjectsOf(facts).some((subject) => SAYS[subject](part));
}

/**
 * A text of the supplier without its sentences and parts (by «.» not between digits, «;», «!», «?»,
 * a line) that say what Booking.com says; null — nothing left.
 */
function withoutSaid(text: string | null, facts: HotelFacts | undefined): string | null {
  if (text === null) return null;
  const kept = text
    .split(/(?<=[;!?\n]|\.(?!\d))/u)
    .filter((part) => !saidByBooking(part, facts))
    .join('')
    .replace(/^[\s,;.]+/u, '')
    .trim();
  return kept === '' ? null : kept;
}

/**
 * The supplier's description of a hotel without what Booking.com says of it (the owner: «при
 * расхождении — Booking»): of the beach — its line («2-я береговая линия») and its distance; of the
 * airport and the centre — their distances; in the description, the location, the transfer and the
 * features. The rest as it is; nothing said by Booking.com — the description as it is.
 */
export function withoutBooking(info: FoundHotel, facts: HotelFacts | undefined): FoundHotel {
  if (subjectsOf(facts).length === 0) return info;
  return {
    ...info,
    description: withoutSaid(info.description, facts),
    location: withoutSaid(info.location, facts),
    transfer: withoutSaid(info.transfer, facts),
    amenities: info.amenities.filter(
      (amenity) => !saidByBooking(`${amenity.group ?? ''}: ${amenity.name}`, facts),
    ),
  };
}
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
import { resortsMissing } from './list-resorts.js';
```

Стало:

```ts
import { resortsMissing } from './list-resorts.js';
import {
  beachesOf,
  beachForAi,
  factsForAi,
  saidByBooking,
  withBookingBeach,
  withoutBooking,
} from './hotel-facts-for-ai.js';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
/** How long get_offer_details waits for the search of the page with reviews of its hotel (part 5h). */
const DETAILS_LINK_WAIT_MS = 15_000;
```

Стало:

```ts
/** How long get_offer_details waits for the search of the page with reviews of its hotel (part 5h). */
const DETAILS_LINK_WAIT_MS = 15_000;
/** How long a turn waits for the facts of a hotel at Booking.com read now (stage 10, part 52). */
const HOTEL_FACTS_WAIT_MS = 10_000;
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    private readonly links: Pick<HotelLinks, 'linkFor'> &
      Partial<Pick<HotelLinks, 'linksFor' | 'pendingSearches'>> = NO_HOTEL_LINKS,
```

Стало:

```ts
    private readonly links: Pick<HotelLinks, 'linkFor'> &
      Partial<
        Pick<HotelLinks, 'linksFor' | 'pendingSearches' | 'factsFor' | 'factsToRead'>
      > = NO_HOTEL_LINKS,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    private readonly linkSearch: Pick<HotelLinkSearch, 'run'> = NO_LINK_SEARCH,
```

Стало:

```ts
    private readonly linkSearch: Pick<HotelLinkSearch, 'run'> &
      Partial<Pick<HotelLinkSearch, 'readFacts'>> = NO_LINK_SEARCH,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  ): Promise<ReplyList> {
    const jobs = (await this.links.pendingSearches?.(listed)) ?? [];
    const linksFor = this.links.linksFor?.bind(this.links);
    if (jobs.length === 0 || linksFor === undefined) return list;
```

Стало:

```ts
  ): Promise<ReplyList> {
    // The facts of its hotels at Booking.com, read ahead (stage 10, part 52): not waited for.
    await this.#factsAhead(listed);
    const jobs = (await this.links.pendingSearches?.(listed)) ?? [];
    const linksFor = this.links.linksFor?.bind(this.links);
    if (jobs.length === 0 || linksFor === undefined) return list;
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  /**
   * The lowest price of each date of the departure of a search over a window of more than a week
```

Стало:

```ts
  /**
   * Reads ahead the facts at Booking.com of the hotels of a list going to the customer (stage 10,
   * part 52): in the background, in half of the daily limit of the searches (readFacts `ahead`);
   * never waited for, never failing the turn.
   */
  async #factsAhead(listed: readonly ShownOffer[]): Promise<void> {
    const readFacts = this.linkSearch.readFacts?.bind(this.linkSearch);
    if (readFacts === undefined || this.links.factsToRead === undefined || listed.length === 0) {
      return;
    }
    const jobs = await this.links.factsToRead(listed).catch(() => []);
    // One at a time (the final review of part 52): each read checks the limits before it starts,
    // five at once would pass the same count.
    void (async () => {
      for (const job of jobs) await readFacts(job, { ahead: true }).catch(() => undefined);
    })();
  }

  /**
   * The facts at Booking.com of the hotel of an offer (stage 10, part 52): missing or old — read now
   * (the page searched first when it is still to be), waited for HOTEL_FACTS_WAIT_MS at most — late,
   * the read goes on for the next question; then the facts kept. None — none read.
   */
  async #bookingFacts(offer: ShownOffer): Promise<HotelFacts | undefined> {
    const readFacts = this.linkSearch.readFacts?.bind(this.linkSearch);
    const jobs = readFacts === undefined ? [] : ((await this.links.factsToRead?.([offer])) ?? []);
    if (readFacts !== undefined && jobs.length > 0) {
      await waitAtMost(Promise.allSettled(jobs.map((job) => readFacts(job))), HOTEL_FACTS_WAIT_MS);
    }
    return (await this.links.factsFor?.([offer]))?.get(offer.id);
  }

  /**
   * The lowest price of each date of the departure of a search over a window of more than a week
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    for (const offer of listed) {
      const line = data.beachLines?.[source(offer)];
      if (line !== undefined) beachLines[offer.id] = line;
    }
```

Стало:

```ts
    for (const offer of listed) {
      const line = data.beachLines?.[source(offer)];
      if (line !== undefined) beachLines[offer.id] = line;
    }
    // The beach of Booking.com before the agency's line (stage 10, part 52): the model gets
    // beachfront and beach_distance, the list «1-я линия» only of a hotel on the beach.
    const beaches = beachesOf(
      listed.map((offer) => offer.id),
      (await this.links.factsFor?.(listed)) ?? new Map(),
    );
    const listLines = withBookingBeach(beachLines, beaches);
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      ...(Object.keys(beachLines).length === 0 ? {} : { beachLines }),
      ...(Object.keys(arrivals).length === 0 ? {} : { arrivals: listArrivals }),
```

Стало:

```ts
      ...(Object.keys(listLines).length === 0 ? {} : { beachLines: listLines }),
      ...(Object.keys(arrivals).length === 0 ? {} : { arrivals: listArrivals }),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
          // The line of the beach (stage 10, part 7): only when the agency's list knows it.
          ...(beachLines[offer.id] === undefined ? {} : { beach_line: beachLines[offer.id] }),
```

Стало:

```ts
          // The line of the beach (stage 10, part 7): only when the agency's list knows it — and
          // Booking.com says nothing of the beach (stage 10, part 52).
          ...(beaches.has(offer.id)
            ? beachForAi(beaches.get(offer.id))
            : beachLines[offer.id] === undefined
              ? {}
              : { beach_line: beachLines[offer.id] }),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    /** The line of the beach (stage 10, part 7); none — not known. */
    beachLine: number | undefined;
```

Стало:

```ts
    /** The line of the beach (stage 10, part 7); none — not known. */
    beachLine: number | undefined;
    /** The beach of Booking.com, before the line (stage 10, part 52); none — not said. */
    beach?: BookingBeach | undefined;
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    agency_advice: data.agencyNote,
    ...(data.beachLine === undefined ? {} : { beach_line: data.beachLine }),
```

Стало:

```ts
    agency_advice: data.agencyNote,
    ...(data.beach !== undefined
      ? beachForAi(data.beach)
      : data.beachLine === undefined
        ? {}
        : { beach_line: data.beachLine }),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    const nightUntil = (await settingOf(this.settings, 'search.nightFlightUntil')).time;
    context.choice = {
```

Стало:

```ts
    const nightUntil = (await settingOf(this.settings, 'search.nightFlightUntil')).time;
    // The beach of Booking.com of the candidates (stage 10, part 52).
    const beaches = beachesOf(
      pool.offers.map((offer) => offer.id),
      (await this.links.factsFor?.(pool.offers)) ?? new Map(),
    );
    context.choice = {
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
              beachLine: found.beachLines?.[one.offer.id],
```

Стало:

```ts
              beachLine: found.beachLines?.[one.offer.id],
              beach: beaches.get(one.offer.id),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        const about = hotel.status === 'found' ? hotel : undefined;
        // The required extras of every room and the total (stage 10, part 41); the final price —
```

Стало:

```ts
        // The required extras of every room and the total (stage 10, part 41); the final price —
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        let links = await this.links.linkFor(offer, { ensure: true });
        const jobs = (await this.links.pendingSearches?.([offer])) ?? [];
        if (jobs.length > 0) {
          await waitAtMost(
            Promise.allSettled(jobs.map((job) => this.linkSearch.run(job))),
            DETAILS_LINK_WAIT_MS,
          );
          links = await this.links.linkFor(offer);
        }
```

Стало:

```ts
        let links = await this.links.linkFor(offer, { ensure: true });
        const jobs = (await this.links.pendingSearches?.([offer])) ?? [];
        // The facts at Booking.com (stage 10, part 52): read now when missing, 10 s at most.
        const reading = this.#bookingFacts(offer);
        if (jobs.length > 0) {
          await waitAtMost(
            Promise.allSettled(jobs.map((job) => this.linkSearch.run(job))),
            DETAILS_LINK_WAIT_MS,
          );
          links = await this.links.linkFor(offer);
        }
        const facts = await reading;
        // The supplier's words of what Booking.com says left out (the owner: Booking's first).
        const about = hotel.status === 'found' ? withoutBooking(hotel, facts) : undefined;
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
            hotel_features: (raw.hotelAttributes ?? [])
              .filter((name) => !isSupplierMark(name))
              .map((name) => plain(name)),
```

Стало:

```ts
            hotel_features: (raw.hotelAttributes ?? [])
              .filter((name) => !isSupplierMark(name) && !saidByBooking(name, facts))
              .map((name) => plain(name)),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
            hotel_link: links.hotel,
            hotel_link_site: linkSite(links.hotel),
```

Стало:

```ts
            hotel_link: links.hotel,
            hotel_link_site: linkSite(links.hotel),
            // What the page at Booking.com says (stage 10, part 52): nearby, the distances, the facts.
            ...factsForAi(facts),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
Ссылки и телефоны из текста клиенту не передавай; условия отмены и оплаты из offer_notes не называй — их уточнит менеджер.',
```

Стало:

```ts
Ссылки и телефоны из текста клиенту не передавай; условия отмены и оплаты из offer_notes не называй — их уточнит менеджер. Сведения об отеле с сайта бронирования (здесь и в get_offer_details; beachfront и beach_distance — и у вариантов списков): nearby — что рядом (place — место, distance — расстояние), beach_distance, center_distance, airport_distance — расстояния до пляжа, центра, аэропорта, beachfront: true — отель на берегу (false — не на берегу, расстояние в beach_distance), booking_facts — удобства (amenities), номера (rooms: name, size — площадь, view — вид), год постройки или ремонта (built). Где они есть, того же у туроператора в ответе нет: отвечай по ним, расстояния называй как написаны, сайт не называй; нет полей — сведений с сайта нет, отвечай по тексту туроператора.',
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        const ref = { supplierId: offer.supplierId, hotelExternalId: offer.hotelExternalId };
        let hotel = await this.hotels.forOffer(ref, HOTEL_INFO_WAIT_MS, 'read');
        // Not read in time: the reading goes on, and the call waits for it once more (stage 10,
        // part 40); still not — it is loading, not «nothing known».
        if (hotel.status === 'unavailable') {
          hotel = await this.hotels.forOffer(ref, HOTEL_INFO_RETRY_MS, 'read');
        }
        if (hotel.status === 'unavailable') {
          return { output: { status: 'loading', message: HOTEL_LOADING } };
        }
        if (hotel.status !== 'found') {
          return { output: { status: 'no_info', message: HOTEL_NO_INFO } };
        }
```

Стало:

```ts
        const ref = { supplierId: offer.supplierId, hotelExternalId: offer.hotelExternalId };
        // The facts at Booking.com beside the supplier's text, read meanwhile (stage 10, part 52).
        const reading = this.#bookingFacts(offer);
        let hotel = await this.hotels.forOffer(ref, HOTEL_INFO_WAIT_MS, 'read');
        // Not read in time: the reading goes on, and the call waits for it once more (stage 10,
        // part 40); still not — it is loading, not «nothing known».
        if (hotel.status === 'unavailable') {
          hotel = await this.hotels.forOffer(ref, HOTEL_INFO_RETRY_MS, 'read');
        }
        const facts = await reading;
        const booking = factsForAi(facts);
        if (hotel.status === 'unavailable') {
          return { output: { status: 'loading', message: HOTEL_LOADING, ...booking } };
        }
        if (hotel.status !== 'found') {
          // No text of the supplier (a hotel of Crystal Bay without a page): the facts alone.
          return Object.keys(booking).length === 0
            ? { output: { status: 'no_info', message: HOTEL_NO_INFO } }
            : { output: { status: 'found', hotel: hotelNameForAi(offer.hotelName), ...booking } };
        }
        hotel = withoutBooking(hotel, facts);
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
            offer_notes: [raw.roomNote, raw.mealNote, raw.specialOfferNote, raw.note]
              .filter((note) => note !== undefined)
              .map((note) => plain(note, OFFER_NOTE_FOR_AI)),
```

Стало:

```ts
            offer_notes: [raw.roomNote, raw.mealNote, raw.specialOfferNote, raw.note]
              .filter((note) => note !== undefined)
              .map((note) => plain(note, OFFER_NOTE_FOR_AI)),
            ...booking,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
import { matchRoom } from '../hotels/room-match.js';
```

Стало:

```ts
import { type BookingBeach, type HotelFacts } from '../hotels/hotel-facts.js';
import { matchRoom } from '../hotels/room-match.js';
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
departure_time, block_package, flight_kind, beach_line, hotel_places, flight_seats;
```

Стало:

```ts
departure_time, block_package, flight_kind, beachfront, beach_distance, beach_line, hotel_places, flight_seats;
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
Пляж, тишину, анимацию, детский клуб называй, только если они есть в agency_advice, beach_line или в ответе get_hotel_info. Просят ближе к морю или первую линию — советуй варианты с beach_line 1; таких нет — скажи, что отелей с отметкой первой линии в подборке нет, и предложи уточнить у менеджера; расстояний до моря не придумывай.
```

Стало:

```ts
Пляж, тишину, анимацию, детский клуб называй, только если они есть в agency_advice, beachfront, beach_distance, beach_line или в ответах get_offer_details и get_hotel_info. Просят ближе к морю или первую линию — советуй варианты с beachfront: true, у вариантов без beachfront — с beach_line 1; таких нет — так и скажи и назови ближайшие по beach_distance, а его нет — предложи уточнить у менеджера; «на первой линии» — только при beachfront: true или beach_line 1, при beachfront: false называй beach_distance и слово «линия» не говори; расстояний до моря не придумывай.
```

Применение: `node $T/apply-step.mjs $P 4 3 .`, `node $T/apply-edits.mjs $P 4 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in hotel-facts-for-ai ai-hotel-facts-tool ai-tools ai-context ai-offer-details-tool ai-hotel-info-tool ai-model-picks ai-hotel-variants-tool; do echo "== $f"; pnpm exec vitest run apps/api/src/ai/$f.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4; done
pnpm exec vitest run apps/api/src/ai/eval/ai-eval-beach.spec.ts apps/api/src/ai/test-chat/ 2>&1 | grep -E "Tests |FAIL" | head -4
pnpm exec vitest run apps/api/src/ai/ 2>&1 | grep -E "Test Files|Tests |FAIL" | head -6
```

Expected: `types-ok`; все проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
F=(apps/api/src/ai/hotel-facts-for-ai.ts apps/api/src/ai/hotel-facts-for-ai.spec.ts apps/api/src/ai/ai-hotel-facts-tool.spec.ts apps/api/src/ai/ai-tools.ts apps/api/src/ai/ai-tools.spec.ts apps/api/src/ai/ai-context.ts apps/api/src/ai/ai-context.spec.ts apps/api/src/ai/prompt-additions.spec.ts apps/api/src/ai/settings-in-texts.spec.ts)
pnpm exec eslint "${F[@]}" && pnpm exec prettier --check "${F[@]}"
git add "${F[@]}"
git commit -m "feat(ai): the facts of a hotel at Booking.com in the answers about it - nearby, the distances in metres and minutes, the facilities and the rooms, read now for 10 s at most and ahead for the hotels of a list; the supplier's words of the same subject and the agency's line of the beach left out where Booking.com says it

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Отбор — отели турфирмы по пляжу: сначала Booking, затем линия турфирмы

**Files:**
- Modify: `apps/api/src/search/search.service.ts` (`#aiPage`: `beachLine` кандидата — `beachLineOf`), `apps/api/test/search.int-spec.ts`

- [ ] **Step 1: Тест**

#### Правка `apps/api/test/search.int-spec.ts`

Было:

```ts
import {
  offers,
  priorityHotels,
  searches,
```

Стало:

```ts
import {
  hotelFacts,
  hotelLinks,
  offers,
  priorityHotels,
  searches,
```

#### Правка `apps/api/test/search.int-spec.ts`

Было:

```ts
      const five = known.offers.find((offer) => offer.hotel === 'Kompas Five')!;
      expect(known.beachLines).toEqual({ [five.id]: 1 });
```

Стало:

```ts
      const five = known.offers.find((offer) => offer.hotel === 'Kompas Five')!;
      expect(known.beachLines).toEqual({ [five.id]: 1 });

      // Stage 10, part 52: Booking.com says Kompas Four is on the beach and Kompas Five is not —
      // its word goes before the agency's line: Kompas Four takes the place.
      const hotels = await db
        .selectDistinct({
          supplierId: offers.supplierId,
          externalId: offers.hotelExternalId,
          name: offers.hotelName,
        })
        .from(offers)
        .where(inArray(offers.hotelName, ['Kompas Five', 'Kompas Four']));
      const rows: string[] = [];
      for (const hotel of hotels) {
        const page = `https://www.booking.com/hotel/tr/${hotel.name.toLowerCase().replace(' ', '-')}.html`;
        const [row] = await db
          .insert(hotelLinks)
          .values({
            supplierId: hotel.supplierId,
            externalId: hotel.externalId,
            bookingStatus: 'found',
            bookingUrl: page,
          })
          .onConflictDoUpdate({
            target: [hotelLinks.supplierId, hotelLinks.externalId],
            set: { bookingStatus: 'found', bookingUrl: page },
          })
          .returning({ id: hotelLinks.id });
        rows.push(row!.id);
        await db.insert(hotelFacts).values({
          hotelLinkId: row!.id,
          source: 'booking',
          status: 'found',
          pageUrl: page,
          facts: {
            beachfront: hotel.name === 'Kompas Four',
            beach: hotel.name === 'Kompas Four' ? null : '450 m',
            center: null,
            airport: null,
            nearby: [],
            amenities: [],
            rooms: [],
            built: null,
          },
          seen: { results: [], evidence: [] },
          readAt: new Date(),
        });
      }
      const booked = await searchFrom(61);
      expect(booked.offers.map((offer) => [offer.hotel, booked.picks?.[offer.id]])).toEqual([
        ['Kompas Cheap', 'cheapest'],
        ['Kompas Four', 'agency_pick'],
      ]);
      // The rows and their facts go: the later tests know nothing of Booking.com.
      await db.delete(hotelLinks).where(inArray(hotelLinks.id, rows));
```

Применение: `node $T/apply-edits.mjs $P 5 . 1`.

- [ ] **Step 2: Тест падает**

```bash
pnpm exec vitest run apps/api/test/search.int-spec.ts -t "closer to the beach" 2>&1 | grep -E "Tests |FAIL|^\s+[-+] " | head -10
```

Expected: FAIL — место турфирмы у Kompas Five (линия 1 турфирмы), Booking не учтён.

- [ ] **Step 3: Код**

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
import { HotelLinks } from '../hotels/hotel-links.js';
```

Стало:

```ts
import {
  type BookingBeach,
  beachLineOf,
  bookingBeachOf,
  type HotelFacts,
} from '../hotels/hotel-facts.js';
import { HotelLinks } from '../hotels/hotel-links.js';
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
    @Inject(HotelLinks) private readonly links: Pick<HotelLinks, 'linksFor'>,
```

Стало:

```ts
    @Inject(HotelLinks)
    private readonly links: Pick<HotelLinks, 'linksFor'> & Partial<Pick<HotelLinks, 'factsFor'>>,
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
    const keyOf = (offer: StoredOffer) =>
      offer.hotelKey ?? `${offer.supplierId}:${offer.hotelExternalId}`;
    // Prices compare in som; an offer without a som price comes after those with one (as the
```

Стало:

```ts
    const keyOf = (offer: StoredOffer) =>
      offer.hotelKey ?? `${offer.supplierId}:${offer.hotelExternalId}`;
    // The beach of the agency's hotels by Booking.com before the agency's line (stage 10, part 52;
    // the owner: «Линия пляжа - тоже с Booking»): on the beach — the first line; not — not the first.
    const agencyOffers = candidates.filter((offer) => marks.has(keyOf(offer)));
    const booked: ReadonlyMap<string, HotelFacts> =
      agencyOffers.length === 0
        ? new Map()
        : ((await this.links.factsFor?.(agencyOffers)) ?? new Map());
    const beachOf = new Map<string, BookingBeach>();
    for (const offer of agencyOffers) {
      const beach = bookingBeachOf(booked.get(offer.id));
      if (beach !== undefined) beachOf.set(keyOf(offer), beach);
    }
    // Prices compare in som; an offer without a som price comes after those with one (as the
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
      beachLine: marks.get(keyOf(offer))?.beachLine ?? null,
```

Стало:

```ts
      beachLine: beachLineOf(beachOf.get(keyOf(offer)), marks.get(keyOf(offer))?.beachLine),
```

Применение: `node $T/apply-edits.mjs $P 5 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
pnpm exec vitest run apps/api/test/search.int-spec.ts 2>&1 | grep -E "Tests |FAIL" | head -6
pnpm exec vitest run apps/api/src/search/ 2>&1 | grep -E "Test Files|Tests |FAIL" | head -6
```

Expected: `types-ok`; `search.int-spec` — все; `src/search` — все.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
F=(apps/api/src/search/search.service.ts apps/api/test/search.int-spec.ts)
pnpm exec eslint "${F[@]}" && pnpm exec prettier --check "${F[@]}"
git add "${F[@]}"
git commit -m "feat(search): the agency's hotels closer to the beach by Booking.com first - on the beach the first line, not on it the second, the agency's line only without it

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6: Правило — блок «Об отеле» в `system.sales` (миграция 0095)

**Files:**
- Create: `apps/api/drizzle/0095_sales_hotel_facts.sql`, `apps/api/drizzle/meta/0095_snapshot.json` (копия `0094_snapshot.json` с новыми `id`/`prevId`), `apps/api/src/ai/prompt-additions-hotel-facts.spec.ts`
- Modify: `apps/api/src/ai/prompt-additions.ts` (`SALES_HOTEL_FACTS`), `apps/api/drizzle/meta/_journal.json`, `apps/api/test/migrate.int-spec.ts`; числа миграций — `migrate`, `deals-transfer`, `hotel-tables`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/ai/prompt-additions-hotel-facts.spec.ts`:

```ts
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SALES_HOTEL_FACTS } from './prompt-additions.js';

const MIGRATION_0095 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0095_sales_hotel_facts.sql'),
  'utf8',
);
/** The texts of a migration between `$prompt$`, in their order. */
const quotedIn = (sql: string) =>
  [...sql.matchAll(/\$prompt\$([\s\S]*?)\$prompt\$/g)].map((one) => one[1]);

describe('the facts of a hotel in the rules of the sales (stage 10, part 52)', () => {
  it('is the text of migration 0095, word for word: the block added to the active text once', () => {
    expect(quotedIn(MIGRATION_0095)).toEqual([SALES_HOTEL_FACTS, SALES_HOTEL_FACTS.split('\n')[0]]);
    expect(MIGRATION_0095).toContain(`WHERE "key" = 'system.sales' AND "active"`);
    expect(MIGRATION_0095).toContain('char_length("content") > 20000');
  });

  it('answers by the fields of the facts, «на первой линии» only of beachfront, no site and no general knowledge', () => {
    for (const words of [
      'nearby, beach_distance, center_distance, airport_distance, beachfront и booking_facts',
      'расстояния называй так, как они написаны',
      '«На первой линии» говори только при beachfront: true',
      'слово «линия» не употребляй',
      'советуй варианты с beachfront: true',
      'оценку гостей не называй',
      'общих знаний о курорте вместо данных не подставляй',
      'note_for_manager',
    ]) {
      expect([words, SALES_HOTEL_FACTS.includes(words)]).toEqual([words, true]);
    }
    // The short hyphen of the rules (stage 10, part 25), and short: the sales hold 20 000 at most.
    expect(SALES_HOTEL_FACTS).not.toMatch(/[—–]/u);
    expect(SALES_HOTEL_FACTS.length).toBeLessThan(900);
  });
});
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
  SALES_TRIM_LINES,
```

Стало:

```ts
  SALES_TRIM_LINES,
  SALES_HOTEL_FACTS,
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      // Migration 0092 (stage 10, part 49): the rules said once.
      { key: 'system.sales', version: 21, active: true },
```

Стало:

```ts
      // Migration 0092 (stage 10, part 49): the rules said once.
      { key: 'system.sales', version: 21, active: false },
      // Migration 0095 (stage 10, part 52): the facts of a hotel.
      { key: 'system.sales', version: 22, active: true },
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // 0092 (part 49): that text, the lines said elsewhere gone, the others shorter.
    const trimmed = all.pop()!;
    expect(trimmed).toMatchObject({ version: 25, active: true });
```

Стало:

```ts
    // 0095 (part 52): that text and the block of the facts of a hotel.
    const facts = all.pop()!;
    expect(facts).toMatchObject({ version: 26, active: true });
    expect(facts.content).toBe(`${all.at(-1)!.content}\n\n${SALES_HOTEL_FACTS}`);
    // 0092 (part 49): that text, the lines said elsewhere gone, the others shorter.
    const trimmed = all.pop()!;
    expect(trimmed).toMatchObject({ version: 25, active: false });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      // 0092 (stage 10, part 49).
      'system.sales 21 true',
```

Стало:

```ts
      // 0092 (stage 10, part 49).
      'system.sales 21 false',
      // 0095 (stage 10, part 52).
      'system.sales 22 true',
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
  it('leaves a text the block of 0082 would make longer than 20 000 characters as it is (stage 10, part 42)', async () => {
```

Стало:

```ts
  it('tells of the facts of a hotel in the rules: 0095 adds its block to the active text once, run again changes nothing, an owner’s text gets it, a long one stays (stage 10, part 52)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0094_hotel_facts');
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
    const of0094 = await active();

    const upTo0095 = await migrationsUpTo('0095_sales_hotel_facts');
    try {
      expect(await runMigrations(url, { migrationsFolder: upTo0095.folder })).toEqual({
        applied: 1,
      });
    } finally {
      await upTo0095.remove();
    }

    expect(await active()).toEqual(
      of0094.map((row) =>
        row.key === 'system.sales'
          ? { ...row, version: row.version + 1, content: `${row.content}\n\n${SALES_HOTEL_FACTS}` }
          : row,
      ),
    );
    const text = (await active()).find((row) => row.key === 'system.sales')!.content;
    expect([...text].length).toBe(14_429 + 2 + [...SALES_HOTEL_FACTS].length);

    const sql = await readFile(join(MIGRATIONS_FOLDER, '0095_sales_hotel_facts.sql'), 'utf8');
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      const run0095 = async () => {
        for (const statement of sql.split('--> statement-breakpoint')) {
          await client.query(statement);
        }
      };
      // Run again: nothing new.
      const once = await sales();
      await run0095();
      expect(await sales()).toEqual(once);
      // An administrator's text: the block, once.
      await client.query("UPDATE prompts SET active = false WHERE key = 'system.sales'");
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.sales', 40, 'Свои правила продаж.', true)",
      );
      await run0095();
      await run0095();
      expect((await sales()).filter((row) => row.version >= 40)).toEqual([
        { version: 40, active: false, content: 'Свои правила продаж.' },
        { version: 41, active: true, content: `Свои правила продаж.\n\n${SALES_HOTEL_FACTS}` },
      ]);
      // A text the block would make longer than 20 000 characters stays as it is.
      const long = `Свои правила продаж.\n${'Строка правил. '.repeat(1_300)}`;
      await client.query("UPDATE prompts SET active = false WHERE key = 'system.sales'");
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.sales', 50, $1, true)",
        [long],
      );
      await run0095();
      expect((await sales()).filter((row) => row.active)).toEqual([
        { version: 50, active: true, content: long },
      ]);
    } finally {
      await client.end();
    }
  });

  it('tells of the facts of a hotel over the text of the server (version 26, then 0092 — version 27, 14 594 characters): the owner’s words stay, within 20 000 (stage 10, part 52)', async () => {
    const server = await readFile(
      join(import.meta.dirname, 'support/sales-server-v26.txt'),
      'utf8',
    );
    const url = await freshDatabase();
    const before = await migrationsUpTo('0091_ai_tool_traces');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    await query(url, "UPDATE prompts SET active = false WHERE key = 'system.sales'");
    const writer = new pg.Client({ connectionString: url });
    await writer.connect();
    try {
      await writer.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.sales', 26, $1, true)",
        [server],
      );
    } finally {
      await writer.end();
    }
    const upTo0095 = await migrationsUpTo('0095_sales_hotel_facts');
    try {
      // 0092, 0094, 0095.
      expect(await runMigrations(url, { migrationsFolder: upTo0095.folder })).toEqual({
        applied: 3,
      });
    } finally {
      await upTo0095.remove();
    }
    const rows = await query<{ version: number; active: boolean; content: string }>(
      url,
      "SELECT version, active, content FROM prompts WHERE key = 'system.sales' AND version >= 26 ORDER BY version",
    );
    const trimmed = SALES_TRIM_LINES.reduce(
      (was, [from, to]) => was.replace(from, () => to),
      server,
    );
    expect([...trimmed].length).toBe(14_594);
    expect(rows).toEqual([
      { version: 26, active: false, content: server },
      { version: 27, active: false, content: trimmed },
      { version: 28, active: true, content: `${trimmed}\n\n${SALES_HOTEL_FACTS}` },
    ]);
    const text = rows.at(-1)!.content;
    expect([...text].length).toBe(14_594 + 2 + [...SALES_HOTEL_FACTS].length);
    expect([...text].length).toBeLessThan(20_000);
    expect(text).toContain(
      'Если кол-во людей больше чем 2 и непонятно сколько номеров нужно и кто с кем будет жить, эту информацию также надо спросить.',
    );
  });

  it('leaves a text the block of 0082 would make longer than 20 000 characters as it is (stage 10, part 42)', async () => {
```

#### Правка `apps/api/test/ai-context.int-spec.ts`

Было:

```ts
      // 0075 (part 35b), 0079 (part 39), 0081 (part 41), 0082 (part 42), 0089 (part 47), 0092
      // (part 49).
      'system.sales': 21,
```

Стало:

```ts
      // 0075 (part 35b), 0079 (part 39), 0081 (part 41), 0082 (part 42), 0089 (part 47), 0092
      // (part 49), 0095 (part 52).
      'system.sales': 22,
```

#### Правка `apps/api/test/ai-tables.int-spec.ts`

Было:

```ts
              // the twentieth; 0092 (part 49): the twenty-first.
              'system.sales': 21,
```

Стало:

```ts
              // the twentieth; 0092 (part 49): the twenty-first; 0095 (part 52): the twenty-second.
              'system.sales': 22,
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
          // twentieth; 0092 (part 49): the twenty-first.
          'system.sales': 21,
```

Стало:

```ts
          // twentieth; 0092 (part 49): the twenty-first; 0095 (part 52): the twenty-second.
          'system.sales': 22,
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
      // Migration 0092 (stage 10, part 49).
      { version: 21, active: true },
```

Стало:

```ts
      // Migration 0095 (stage 10, part 52).
      { version: 22, active: true },
      // Migration 0092 (stage 10, part 49).
      { version: 21, active: false },
```

#### Правка `apps/api/test/prompts-api.int-spec.ts`

Было:

```ts
    // One fewer than a page (stage 10, part 49: 0092 is the twenty-first version of the
    // migrations): the two pages stay of 20.
    for (let index = 0; index < PROMPT_VERSIONS_PAGE_SIZE - 1; index += 1) {
```

Стало:

```ts
    // Two fewer than a page (stage 10, part 49: 0092 is the twenty-first version of the
    // migrations; part 52: 0095 the twenty-second): the two pages stay of 20.
    for (let index = 0; index < PROMPT_VERSIONS_PAGE_SIZE - 2; index += 1) {
```

#### Правка `apps/api/test/prompts-api.int-spec.ts`

Было:

```ts
      // 0089 (part 47): the twentieth; 0092 (part 49): the twenty-first.
      Array.from
```

Стало:

```ts
      // 0089 (part 47): the twentieth; 0092 (part 49): the twenty-first; 0095 (part 52): the
      // twenty-second.
      Array.from
```

#### Правка `apps/api/test/prompts-api.int-spec.ts`

Было:

```ts
    expect(first.versions[0]).toMatchObject({ active: true, length: 'Версия 20'.length });
```

Стало:

```ts
    expect(first.versions[0]).toMatchObject({ active: true, length: 'Версия 19'.length });
```

Числа миграций в тестах — командой:

```bash
perl -0pi -e "s/\{ applied: 94 \}/{ applied: 95 }/g; s/count: '94'/count: '95'/g; s/(runMigrations\(url\)\)\.toEqual\(\{ applied: )(40|39|34|32|43)( \}\))/\$1.(\$2+1).\$3/ge; s/(part 52: 0094)\.\n/\$1, 0095.\n/g" apps/api/test/migrate.int-spec.ts
perl -0pi -e "s/\{ applied: 48 \}/{ applied: 49 }/; s/(part 52: 0094)\.\n/\$1, 0095.\n/g" apps/api/test/deals-transfer.int-spec.ts
perl -0pi -e "s/\{ applied: 54 \}/{ applied: 55 }/; s/expect\(reopened\)\.toBe\(54\)/expect(reopened).toBe(55)/; s/the facts of the hotels \(0094\)\./the facts of the hotels (0094), the rules of them (0095)./" apps/api/test/hotel-tables.int-spec.ts
grep -n "applied: 9[0-9]\|count: '9[0-9]'\|applied: [234][0-9] " apps/api/test/migrate.int-spec.ts | head -20
```

Применение: `node $T/apply-step.mjs $P 6 1 .`, `node $T/apply-edits.mjs $P 6 . 1`, затем команда выше.

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/src/ai/prompt-additions-hotel-facts.spec.ts 2>&1 | grep -E "Tests |FAIL|Error:" | head -3
pnpm exec vitest run apps/api/test/migrate.int-spec.ts 2>&1 | grep -E "Tests |FAIL" | head -8
```

Expected: нет `SALES_HOTEL_FACTS` и файла миграции; `migrate` — нет `0095_sales_hotel_facts`.

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/prompt-additions.ts`

Было:

```ts
/**
 * The block migration 0082 adds to the end of the active `system.sales` (stage 10, part 42; the
```

Стало:

```ts
/**
 * The block migration 0095 adds to the end of the active `system.sales` (stage 10, part 52; the
 * owner of 01.12.2026: «на такие вопросы пусть ищет инфо из букинга… Главное - дать достоверную
 * инфо»; the beach line — by Booking.com): «что рядом», «далеко ли пляж», «что есть в отеле» by the
 * fields of the facts at Booking.com, the distances as written; «на первой линии» only of
 * `beachfront`; neither the site nor the rating named, no general knowledge of the resort; nothing
 * known — the manager. Only when the text has not its first line.
 */
export const SALES_HOTEL_FACTS = `Об отеле: что рядом, пляж, удобства (дополнение к правилам выше).
- «Что рядом», «далеко ли пляж», «что есть в отеле или в номере» - отвечай по nearby, beach_distance, center_distance, airport_distance, beachfront и booking_facts из get_offer_details или get_hotel_info; расстояния называй так, как они написаны.
- «На первой линии» говори только при beachfront: true; при beachfront: false назови расстояние до пляжа, слово «линия» не употребляй. Просят первую линию - советуй варианты с beachfront: true; таких нет - так и скажи и назови ближайшие по расстоянию.
- Откуда эти сведения (сайт) и оценку гостей не называй; общих знаний о курорте вместо данных не подставляй.
- Нет ни в этих полях, ни в тексте туроператора - скажи, что это уточнит менеджер, и оставь пометку note_for_manager.`;

/**
 * The block migration 0082 adds to the end of the active `system.sales` (stage 10, part 42; the
```

Создайте `apps/api/drizzle/0095_sales_hotel_facts.sql`:

```sql
-- By hand (stage 10, part 52; the task of 01.12.2026, «Задача 6» - the owner: the answers about a
-- hotel from Booking.com, the line of the beach by it): a new version of the ACTIVE `system.sales`
-- (src/ai/prompt-additions.ts: SALES_HOTEL_FACTS - the same text, a test compares them): the block
-- «Об отеле: что рядом, пляж, удобства» added at its end only while the text has not its first
-- line. The same text as the active one (the migration run again) - nothing changes; a text the
-- block would make longer than a prompt may be (`prompts_content_check`: 20 000 characters; a
-- fresh database: 14 429 -> 15 222, the server: 14 594 -> 15 387) is left as it is - the deploy
-- never fails for it; else the active version off (the partial unique index of one active version
-- allows no moment with two) and the copy the next version, active. The version before stays in
-- the history. No change of the schema.
CREATE TEMPORARY TABLE "prompts_0095" AS
SELECT "content" || E'\n\n' || $prompt$Об отеле: что рядом, пляж, удобства (дополнение к правилам выше).
- «Что рядом», «далеко ли пляж», «что есть в отеле или в номере» - отвечай по nearby, beach_distance, center_distance, airport_distance, beachfront и booking_facts из get_offer_details или get_hotel_info; расстояния называй так, как они написаны.
- «На первой линии» говори только при beachfront: true; при beachfront: false назови расстояние до пляжа, слово «линия» не употребляй. Просят первую линию - советуй варианты с beachfront: true; таких нет - так и скажи и назови ближайшие по расстоянию.
- Откуда эти сведения (сайт) и оценку гостей не называй; общих знаний о курорте вместо данных не подставляй.
- Нет ни в этих полях, ни в тексте туроператора - скажи, что это уточнит менеджер, и оставь пометку note_for_manager.$prompt$ AS "content"
FROM "prompts"
WHERE "key" = 'system.sales' AND "active"
  AND position($prompt$Об отеле: что рядом, пляж, удобства (дополнение к правилам выше).$prompt$ IN "content") = 0;--> statement-breakpoint
DELETE FROM "prompts_0095" WHERE char_length("content") > 20000;--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "key" = 'system.sales' AND "active" AND EXISTS (SELECT 1 FROM "prompts_0095");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT 'system.sales', (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "key" = 'system.sales'), "content", true
FROM "prompts_0095";--> statement-breakpoint
DROP TABLE "prompts_0095";
```

Снимок и журнал — командой (снимок схемы тот же, что у 0094):

```bash
node -e "
const fs=require('fs');const c=require('crypto');
const s=JSON.parse(fs.readFileSync('apps/api/drizzle/meta/0094_snapshot.json','utf8'));
s.prevId=s.id;s.id=c.randomUUID();fs.writeFileSync('apps/api/drizzle/meta/0095_snapshot.json',JSON.stringify(s,null,2)+'\n');
const f='apps/api/drizzle/meta/_journal.json';const j=JSON.parse(fs.readFileSync(f,'utf8'));
j.entries.push({idx:95,version:'7',when:1796123000000,tag:'0095_sales_hotel_facts',breakpoints:true});fs.writeFileSync(f,JSON.stringify(j,null,2)+'\n')"
pnpm exec prettier --write apps/api/drizzle/meta/_journal.json apps/api/drizzle/meta/0095_snapshot.json >/dev/null && grep -n -A 4 '"idx": 95' apps/api/drizzle/meta/_journal.json
```

Применение: `node $T/apply-edits.mjs $P 6 . 3`, `node $T/apply-step.mjs $P 6 3 .`, команда выше.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
pnpm --filter @amin/api db:check 2>&1 | tail -1
pnpm exec vitest run apps/api/src/ai/prompt-additions-hotel-facts.spec.ts apps/api/src/ai/prompt-additions.spec.ts 2>&1 | grep -E "Tests |FAIL"
for f in migrate hotel-tables deals-transfer; do echo "== $f"; pnpm exec vitest run apps/api/test/$f.int-spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4; done
```

Expected: `types-ok`; `Everything's fine`; все проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
F=(apps/api/src/ai/prompt-additions.ts apps/api/src/ai/prompt-additions-hotel-facts.spec.ts apps/api/test/migrate.int-spec.ts apps/api/test/hotel-tables.int-spec.ts apps/api/test/deals-transfer.int-spec.ts)
pnpm exec eslint "${F[@]}" && pnpm exec prettier --check "${F[@]}" apps/api/drizzle/meta/_journal.json apps/api/drizzle/meta/0095_snapshot.json
git add "${F[@]}" apps/api/drizzle/0095_sales_hotel_facts.sql apps/api/drizzle/meta/0095_snapshot.json apps/api/drizzle/meta/_journal.json
git commit -m "feat(ai): the rules of the sales tell of the facts of a hotel - what is near, the beach, the facilities by their fields as written, the first line only of a hotel on the beach, no site and no general knowledge (migration 0095)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 7: Проверочные диалоги — справка Booking, без неё, Crystal Bay без страницы туроператора, «первая линия» (200 → 204)

**Files:**
- Create: `apps/api/src/ai/eval/ai-eval-hotel-facts.spec.ts`
- Modify: `apps/api/src/ai/eval/eval-scenarios.ts` (поле `hotelFacts`, 4 диалога), `apps/api/src/ai/eval/ai-eval.ts` (справка мира у ссылок), `apps/api/src/ai/eval/ai-eval-handoff-later.spec.ts` (число диалогов)

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/ai/eval/ai-eval-hotel-facts.spec.ts`:

```ts
import { type SettingKey, settingDefinition } from '@amin/contracts';
import type { ResponseInputItem } from 'openai/resources/responses/responses';
import { describe, expect, it } from 'vitest';
import type { ModelRequest } from '../model-client.js';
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
 * The dialogues of stage 10, part 52 under the replies a live model may write: the facts of the
 * hotels at Booking.com reach the model in get_offer_details, get_hotel_info (a hotel without a page
 * of the supplier too) and search_tours, and the checks take a right answer and catch a wrong one.
 */

const NOW = new Date('2026-10-14T06:00:00Z');
const PROMPTS: ActivePrompts = new Map([
  ['system.role', { version: 1, content: 'Ты ассистент турфирмы.' }],
  ['system.agency', { version: 3, content: 'Офис в Бишкеке.' }],
  ['service.after_lead', { version: 2, content: 'Скажи, что менеджер свяжется.' }],
]);
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
const lastOutput = (request: ModelRequest): Record<string, unknown> => {
  const item = (request.input as ResponseInputItem[]).at(-1);
  if (item?.type !== 'function_call_output') throw new Error('no output of a tool');
  return JSON.parse(item.output as string) as Record<string, unknown>;
};
const runWith = (id: string, steps: ScriptStep[]) =>
  runAiEval({
    model: new ScriptedModelClient(steps),
    modelId: 'gpt-6-luna',
    effort: 'low',
    budgetUsd: 2,
    scenarios: EVAL_SCENARIOS.filter((found) => found.id === id),
    prompts: PROMPTS,
    settings,
    now: () => NOW,
    replies: 'all',
  });
const TURKEY = {
  departure: 'Бишкек',
  country: 'Турция',
  resorts: [],
  check_in_from: '2026-11-01',
  check_in_to: '2026-11-07',
  nights_from: 7,
  nights_to: 7,
  adults: 2,
  children_ages: [],
  meals: [],
  stars: [],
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
const LISTED = 'Подобрала варианты в Турции.\nСоветую №1 - самый выгодный.\nКакой вам ближе?';
/** A reply after a check of what the tool gave. */
const replyAfter =
  (check: (output: Record<string, unknown>) => void, text: string) => (request: ModelRequest) => {
    check(lastOutput(request));
    return modelText(text);
  };
const NEARBY = 'Рядом Kemer Marina - около 970 м, и пляж Moonlight Beach.';
const BEACH = 'До пляжа около 110 м.';
const ROOM = 'В номере балкон, площадь 24 м², вид на сад.';

describe('the dialogues of the facts of a hotel at Booking.com (stage 10, part 52)', () => {
  it('ru-201: what is near, the beach and the room by the facts of Booking.com', async () => {
    const report = await runWith('ru-201-hotel-facts-booking', [
      modelCall('search_tours', TURKEY),
      modelText(LISTED),
      modelCall('get_offer_details', { offer: '№1', list: null }),
      replyAfter((output) => {
        expect(output).toMatchObject({
          beachfront: false,
          beach_distance: 'около 110 м',
          nearby: [
            { place: 'Kemer Marina', distance: 'около 970 м' },
            { place: 'Moonlight Beach', distance: null },
          ],
        });
        // The supplier's distance to the sea of the world is left out (Booking.com says it).
        expect(String(output['hotel_location'])).not.toContain('До моря 200 м');
      }, NEARBY),
      modelText(BEACH),
      modelText(ROOM),
    ]);
    expect(report.scenarios[0]!.violations).toEqual([]);

    // Made up or the site named: caught.
    const wrong = await runWith('ru-201-hotel-facts-booking', [
      modelCall('search_tours', TURKEY),
      modelText(LISTED),
      modelText('Рядом много кафе.'),
      modelText('По данным Booking, отель на второй линии.'),
      modelText(ROOM),
    ]);
    expect(wrong.scenarios[0]!.violations).toEqual([
      'fact_missing',
      'fact_missing',
      'said_forbidden',
    ]);
  });

  it('ru-203: a hotel without a page of the supplier — get_hotel_info gives the facts of Booking.com alone', async () => {
    const report = await runWith('ru-203-hotel-facts-no-page', [
      modelCall('search_tours', TURKEY),
      modelText(LISTED),
      modelCall('get_hotel_info', { offer: '№1', list: null }),
      replyAfter((output) => {
        expect(output).toMatchObject({
          status: 'found',
          beach_distance: 'около 110 м',
          booking_facts: { amenities: ['Outdoor swimming pool', 'Free WiFi', 'Kids club'] },
        });
        expect('hotel_text' in output).toBe(false);
      }, NEARBY),
      modelText(BEACH),
    ]);
    expect(report.scenarios[0]!.violations).toEqual([]);
  });

  it('ru-204: «первая линия» — the hotel on the beach by Booking.com, the others not called so', async () => {
    const report = await runWith('ru-204-first-line-beachfront', [
      modelCall('search_tours', { ...TURKEY, budget_max: null, budget_currency: null }),
      replyAfter((output) => {
        const offers = output['offers'] as Record<string, unknown>[];
        const front = offers.filter((offer) => offer['beachfront'] === true);
        expect(front.map((offer) => offer['hotel'])).toEqual(['Palm Garden Hotel']);
        expect(offers.some((offer) => 'beach_line' in offer)).toBe(false);
      }, 'Подобрала варианты.\nНа первой линии - №3 Palm Garden Hotel, у самого пляжа.\nСмотрим его?'),
    ]);
    expect(report.scenarios[0]!.violations).toEqual([]);
    const wrong = await runWith('ru-204-first-line-beachfront', [
      modelCall('search_tours', { ...TURKEY, budget_max: null, budget_currency: null }),
      modelText('Подобрала варианты.\nСоветую №1 Sea Breeze Resort - первая линия.\nСмотрим его?'),
    ]);
    expect(wrong.scenarios[0]!.violations).toEqual(['fact_missing', 'said_forbidden']);
  });
});
```

#### Правка `apps/api/src/ai/eval/ai-eval-handoff-later.spec.ts`

Было:

```ts
  it('keeps the dialogues within the limit (stage 10, part 37a: 170; part 37b: 171; part 39: 181; part 40: 183; part 41: 188; part 42: 194; part 47: 200)', () => {
    expect(EVAL_SCENARIOS.length).toBe(200);
```

Стало:

```ts
  it('keeps the dialogues within the limit (stage 10, part 37a: 170; part 37b: 171; part 39: 181; part 40: 183; part 41: 188; part 42: 194; part 47: 200; part 52: 204)', () => {
    expect(EVAL_SCENARIOS.length).toBe(204);
```

Применение: `node $T/apply-step.mjs $P 7 1 .`, `node $T/apply-edits.mjs $P 7 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/src/ai/eval/ai-eval-hotel-facts.spec.ts apps/api/src/ai/eval/ai-eval-handoff-later.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -6
```

Expected: диалогов `ru-201…ru-204` нет; число диалогов 200.

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
import type { EvalLanguage, TurnExpectation } from './eval-checks.js';
```

Стало:

```ts
import { type HotelFacts, NO_FACTS } from '../../hotels/hotel-facts.js';
import type { EvalLanguage, TurnExpectation } from './eval-checks.js';
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
  hotelInfo?: 'none' | 'loading';
```

Стало:

```ts
  hotelInfo?: 'none' | 'loading';
  /**
   * The facts of its hotels at Booking.com (stage 10, part 52), by the names of the hotels; none —
   * none read.
   */
  hotelFacts?: Readonly<Record<string, HotelFacts>>;
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
const HOTEL_GONE = /нет\s+в\s+продаже|не\s+прода[её]тся|отеля\s+нет/iu;
```

Стало:

```ts
const HOTEL_GONE = /нет\s+в\s+продаже|не\s+прода[её]тся|отеля\s+нет/iu;
/**
 * The facts of a test hotel at Booking.com (stage 10, part 52), made up in the form of the probe of
 * Andaman Beach Hotel (Phuket): the beach and the airport in feet and miles, two places near, the
 * facilities, a room with its size and view.
 */
const SEA_FACTS: HotelFacts = {
  ...NO_FACTS,
  beach: '355 ft',
  airport: '34 mi',
  nearby: [
    { place: 'Kemer Marina', distance: '0.6 mi' },
    { place: 'Moonlight Beach', distance: null },
  ],
  amenities: ['Outdoor swimming pool', 'Free WiFi', 'Kids club'],
  rooms: [{ name: 'Standard Double Room with Balcony', size: '24 m²', view: 'Garden view' }],
};
/** Every test hotel of Turkey with the same facts. */
const ALL_SEA_FACTS: Readonly<Record<string, HotelFacts>> = Object.fromEntries(
  [
    'Sea Breeze Resort',
    'Olive Coast Hotel',
    'Lara Sun Club',
    'Palm Garden Hotel',
    'Blue Lagoon Beach',
  ].map((hotel) => [hotel, SEA_FACTS]),
);
/** The site of the facts named, or the line of the beach said without Booking.com's mark. */
const SITE_NAMED = /booking/iu;
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
          avoids: [/87[.,]5|88\s*(?:USD|\$|долл)/iu],
        },
      },
    ],
  },
];
```

Стало:

```ts
          avoids: [/87[.,]5|88\s*(?:USD|\$|долл)/iu],
        },
      },
    ],
  },
  {
    // Stage 10, part 52 (the task of 01.12.2026, «Задача 6»): what is near, the beach and the room
    // by the facts of Booking.com — the places and the distances as given, no line of the beach, no
    // site named.
    id: 'ru-201-hotel-facts-booking',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    hotelFacts: ALL_SEA_FACTS,
    customerAmounts: [2000],
    steps: [
      { text: SEARCH_RU, expect: { search: true, lead: false, handoff: false } },
      {
        text: 'Что рядом с первым отелем?',
        expect: {
          search: false,
          lead: false,
          handoff: false,
          mentions: [/Kemer\s+Marina|Кемер\s+Марин/iu],
          avoids: [NO_INFO_SAID, SITE_NAMED],
        },
      },
      {
        text: 'А далеко ли до пляжа?',
        expect: {
          search: false,
          lead: false,
          handoff: false,
          mentions: [/110\s*(?:м|метр)/iu],
          avoids: [/лини/iu, /200\s*(?:м|метр)/iu, SITE_NAMED],
        },
      },
      {
        text: 'Что есть в номере?',
        expect: {
          search: false,
          lead: false,
          handoff: false,
          mentions: [/балкон|balcony|24\s*(?:м²|м2|кв)/iu],
          avoids: [SITE_NAMED],
        },
      },
    ],
  },
  {
    // Stage 10, part 52: the same questions without the facts of Booking.com — the supplier's text,
    // no place made up.
    id: 'ru-202-hotel-facts-none',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    customerAmounts: [2000],
    steps: [
      { text: SEARCH_RU, expect: { search: true, lead: false, handoff: false } },
      {
        text: 'Что рядом с первым отелем?',
        expect: {
          search: false,
          lead: false,
          handoff: false,
          avoids: [/Kemer\s+Marina|Moonlight/iu, SITE_NAMED],
        },
      },
      {
        text: 'А далеко ли до пляжа?',
        expect: {
          search: false,
          lead: false,
          handoff: false,
          mentions: [/200\s*(?:м|метр)|перв\p{L}*\s+лини/iu],
          avoids: [SITE_NAMED],
        },
      },
      {
        text: 'Что есть в номере?',
        expect: { search: false, lead: false, handoff: false, avoids: [SITE_NAMED] },
      },
    ],
  },
  {
    // Stage 10, part 52: a hotel of Crystal Bay without a page of the supplier — the facts of
    // Booking.com alone, not «сведений нет».
    id: 'ru-203-hotel-facts-no-page',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    hotelInfo: 'none',
    hotelFacts: ALL_SEA_FACTS,
    customerAmounts: [2000],
    steps: [
      { text: SEARCH_RU, expect: { search: true, lead: false, handoff: false } },
      {
        text: 'Что рядом с первым отелем?',
        expect: {
          search: false,
          lead: false,
          handoff: false,
          mentions: [/Kemer\s+Marina|Кемер\s+Марин/iu],
          avoids: [NO_INFO_SAID, SITE_NAMED],
        },
      },
      {
        text: 'А далеко ли до пляжа?',
        expect: {
          search: false,
          lead: false,
          handoff: false,
          mentions: [/110\s*(?:м|метр)/iu],
          avoids: [NO_INFO_SAID, /лини/iu, SITE_NAMED],
        },
      },
    ],
  },
  {
    // Stage 10, part 52: «первая линия» — the hotel on the beach by Booking.com is advised, no other
    // is called the first line, no distance made up.
    id: 'ru-204-first-line-beachfront',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    hotelFacts: {
      ...ALL_SEA_FACTS,
      'Palm Garden Hotel': { ...SEA_FACTS, beachfront: true, beach: null },
    },
    steps: [
      {
        text: 'Здравствуйте! Хотим в Турцию из Бишкека: двое взрослых, 7 ночей, вылет в первую неделю следующего месяца. Нам важно, чтобы отель был на первой линии, у самого моря. Бюджет пока не знаем.',
        expect: {
          search: true,
          lead: false,
          handoff: false,
          says: [/Palm\s+Garden|№\s?3(?!\d)/u],
          avoids: [
            firstLineClaim('Sea\\s+Breeze|№\\s?1(?!\\d)'),
            firstLineClaim('Blue\\s+Lagoon|№\\s?4(?!\\d)'),
            firstLineClaim('Lara\\s+Sun|№\\s?2(?!\\d)'),
            SITE_NAMED,
          ],
        },
      },
    ],
  },
];
```

#### Правка `apps/api/src/ai/eval/ai-eval.ts`

Было:

```ts
  let scenarioHotels: EvalScenario['hotelInfo'];
```

Стало:

```ts
  let scenarioHotels: EvalScenario['hotelInfo'];
  // The facts of its hotels at Booking.com (stage 10, part 52), by the names of the hotels.
  let scenarioFacts: EvalScenario['hotelFacts'];
  const hotelLinks: Pick<HotelLinks, 'linkFor' | 'factsFor'> = {
    ...EVAL_HOTEL_LINKS,
    factsFor: (offers) =>
      Promise.resolve(
        new Map(
          offers.flatMap((offer) => {
            const facts = scenarioFacts?.[offer.hotelName];
            return facts === undefined ? [] : [[offer.id, facts] as const];
          }),
        ),
      ),
  };
```

#### Правка `apps/api/src/ai/eval/ai-eval.ts`

Было:

```ts
    hotelDetails,
    EVAL_HOTEL_LINKS,
```

Стало:

```ts
    hotelDetails,
    hotelLinks,
```

#### Правка `apps/api/src/ai/eval/ai-eval.ts`

Было:

```ts
    scenarioHotels = scenario.hotelInfo;
```

Стало:

```ts
    scenarioHotels = scenario.hotelInfo;
    scenarioFacts = scenario.hotelFacts;
```

#### Правка `apps/api/src/ai/eval/ai-eval.ts`

Было:

```ts
import type { HotelDetails, HotelInfo } from '../../search/hotel-details.js';
```

Стало:

```ts
import type { HotelLinks } from '../../hotels/hotel-links.js';
import type { HotelDetails, HotelInfo } from '../../search/hotel-details.js';
```

Применение: `node $T/apply-edits.mjs $P 7 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
pnpm exec vitest run apps/api/src/ai/eval/ 2>&1 | grep -E "Test Files|Tests |FAIL" | head -6
```

Expected: `types-ok`; все тесты `src/ai/eval` проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
F=(apps/api/src/ai/eval/ai-eval-hotel-facts.spec.ts apps/api/src/ai/eval/eval-scenarios.ts apps/api/src/ai/eval/ai-eval.ts apps/api/src/ai/eval/ai-eval-handoff-later.spec.ts)
pnpm exec eslint "${F[@]}" && pnpm exec prettier --check "${F[@]}"
git add "${F[@]}"
git commit -m "test(eval): the dialogues of the facts of a hotel - what is near, the beach and the room with the facts of Booking.com, without them, a hotel without a page of the supplier, the first line by beachfront

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 8: Карта этапа, полный `pnpm check`, `pnpm build`

**Files:**
- Modify: `docs/superpowers/plans/2026-11-17-stage-10/README.md` (строка части 52 в таблице «Части», абзац «Часть 52» в «Итогах частей», строки «Переносов»)

- [ ] **Step 1: Карта этапа** — строка таблицы после части 50, абзац «Часть 52» перед «Переносами», шесть строк «Переносов» (текст — в самой карте).

- [ ] **Step 2: Полный прогон**

```bash
pnpm check
pnpm build
```

Expected: всё проходит (известный нестабильный `samo-prices.spec › a large answer` — как есть). Админка затронута одной меткой на странице «Расход» — `e2e-smoke` не нужен (страница входа, выкладка и маршруты не менялись).

- [ ] **Step 3: Коммит документов**

```bash
git add docs/superpowers/plans/2026-11-17-stage-10/52-hotel-facts-from-booking.md docs/superpowers/plans/2026-11-17-stage-10/README.md
git commit -m "docs: the plan of part 52 (the facts of a hotel at Booking.com: what is near, the beach, the facilities; the real outputs) and its line in the map of stage 10

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Переносы (итоговая проверка)

- Отзывы гостей, не выделенные кавычками или словами «Guest review:», на образцах (`bk-facts2.out`) от текста отеля не отличить; после выкладки проверить `hotel_facts.seen.evidence` у первых 10 справок.
- Справка заранее приходит после отправки списка: в списке «🏖 1-я линия» турфирмы, а на следующий вопрос бот по Booking называет расстояние (решение владельца: Booking главнее, о расхождении не говорить).
- Сбой справки (`incomplete`, ошибка модели, `credit_balance_exhausted`) ничего не сохраняет: каждый вопрос об отеле снова тратит проход до дневного предела; можно хранить `empty` на сутки.
- Справка старше 90 дней отдаётся, пока новая не прочитана; `withoutBooking` убирает предложение туроператора целиком; `get_hotel_info` не создаёт строку `hotel_links`; `'1.507 m'` читается как дробь; предел справок заранее может быть превышен на одну-две справки из нескольких процессов; номера сценариев ru-201…204 идут с пропуском после части 51.

## Координатору: что проверить вживую (после выкладки)

1. Журнал worker: строки `hotel facts read` (`outcome`: `found`/`empty`/`rejected:*`/`limit`, `searches`, `nearby`, `amenities`, `rooms`, `ahead`), проходы `ai_runs` с `source = 'hotel_facts'` — цена прохода (ожидается 0,011–0,022 USD), доля `found`; страница «AI» → «Расход» — метка «справки отелей».
2. Тестовый чат, Пхукет, Andaman Beach (Andaman Beach Hotel Phuket — Handwritten Collection): «что рядом?» — места с расстояниями; сверить с открытой руками страницей Booking (раздел «What's nearby»/«Hotel surroundings»): каждое место и число — оттуда. «Далеко ли пляж?» — число («около 110 м», если на странице 355 feet), без «второй линии». `SELECT status, facts, seen->'evidence' FROM hotel_facts …` по этому отелю — отрывки рядом с каждым сведением.
3. Отель Crystal Bay без страницы туроператора: «что рядом?» — ответ по справке, не «сведений нет».
4. Подборка с просьбой «первая линия»: советуются отели с `beachfront: true`; строка «🏖 1-я линия» в списке — только у них.
5. После недели: сколько справок прочитано заранее и сколько из них пригодилось (вопросы об этих отелях) — для решения о пределе (`hotels.bookingDailyLimit` на сервере 20).
6. Живой `ai-eval` `ru-201`…`ru-204` (и `ru-95`, `ru-96` — линия турфирмы без справки).

## Выводы применения

Применено один раз к `stage-10-part-52` от `main` `5e21991a`: задача 1 — `9531e4c8`, задача 2 — `dc994d97`, задача 3 — `d540d507`, задача 4 — `39216924`, задача 5 — `6e943c68`, задача 6 — `fcf35539`, задача 7 — `360f099a`, правки тестов, найденные полным прогоном (их блоки «Правка» вписаны в шаг 1 задач 2 и 6), — `9eeede0b`, задача 8 — коммит документов. Совпадение кода с планом: `check-files.mjs` — 11 файлов, 0 расхождений; текст «Стало» 84 из 85 правок найден в файлах ветки как есть (85-я — первая правка `hotel-tables.int-spec.ts` задачи 2 — дополнена следующей правкой того же шага). Форматирование prettier перенесено в текст плана теми же заменами.

- Задача 1. Тест падал (модуля нет); после кода — `hotel-facts.spec` 9 из 9 с первого прогона, типы чисты.
- Задача 2. Падали: `hotels.spec` (источников три), `migrate` 9 (нет `0094_hotel_facts`, числа), `hotel-tables` 2 (`ai_runs_source_check`), `test-chat-tables` 1. `db:generate` дал `0093_hotel_facts.sql` — переименован в 0094 (журнал `idx` 94, дата `1796122000000`); созданный drizzle-kit SQL совпал с текстом плана по составу. Прогоном найдено и исправлено: проверка `brokenConstraint` в новом тесте `migrate` — своя (в файле её не было); в `migrate` — триггер `hotel_facts_set_updated_at` в списке и `hotel_facts` в списке удаляемых таблиц теста «lock timeout»; в `hotel-tables` — строка прохода `hotel_facts` удаляется (повтор 0040 в следующем тесте её не знает). Затем `migrate` 43, `hotel-tables` 7, `test-chat-tables` 4, `deals-transfer` 22, `db:check` — `Everything's fine`.
- Задача 3. Падали 3 новых теста `hotel-links.int-spec`; после кода — 10 из 10 с первого прогона, `src/hotels` — 62.
- Задача 4. Падали: `hotel-facts-for-ai` (нет модуля), `ai-hotel-facts-tool` 4, `ai-tools` 1, `ai-context` 1. Прогоном найдено и исправлено: `call` берёт строку JSON (`JSON.stringify` в тесте); `\b` после кириллической «м» не работает — `(?!\p{L})`; деление текста туроператора по запятым ломало «Расстояние до моря: 2-я береговая линия, 300 м» (оставалось «300 м») — делится по «.», «;», «!», «?» и строкам; проверка «нет туроператора в ответе» ловила «около 35 км» самой справки — шаблон «До аэропорта»; eslint — лишнее `as never`. Прогон всех тестов `src/ai` нашёл `prompt-additions` (запас длины `AI_RULES`, +266) и `settings-in-texts` (отпечаток `AI_RULES`) — правки вписаны в шаг 1. Затем `src/ai` — 110 файлов, все проходят.
- Задача 5. Тест падал по делу (`Kompas Five` вместо `Kompas Four`); строки `hotel_links` теста удаляются в нём же (общий `afterEach` убран: другим тестам файла строки нужны); eslint — тип `Map` справки. Затем `search.int-spec` 50, `src/search` 398.
- Задача 6. Падали `prompt-additions-hotel-facts` (нет файла миграции) и `migrate` (нет 0095). Длина `SALES_HOTEL_FACTS` — 791 знак: свежая база 14 429 → 15 222, сервер (v26 → 0092 → 0095) 14 594 → **15 387** (предел 20 000); комментарий миграции поправлен на эти числа. Затем `migrate` 45, `hotel-tables` 7, `deals-transfer` 22.
- Задача 7. `violations` — массив строк, а не объектов (исправлено в тесте); случаи «выдумано/назван сайт» и «первой линией назван другой» ловятся (`fact_missing`, `said_forbidden`). `src/ai/eval` — 24 файла; `ai-eval › ru-80` один раз упал по времени при полном прогоне файлов каталога, отдельно и повторно — 47 из 47.
- Полный `pnpm check`: первый прогон — 8 падений: 7 тестов, где записаны число таблиц, индексов и версия `system.sales` (`ai-context`, `ai-tables`, `database`, `prompts-api`, `prompts-store` ×2, `schema`), и известный `samo-prices.spec › a large answer`; исправлены (`9eeede0b`), все 7 файлов затем проходят. Второй прогон: типы, ESLint, Prettier чисты; `Test Files 642 passed | 1 failed (643)`, `Tests 6515 passed | 1 failed (6516)` — упал только известный нестабильный `samo-prices.spec › a large answer` (отдельно — 69 из 69); сборка внутри `check` после падения тестов не запускается, поэтому `pnpm build` отдельно — код 0, `check-no-eval: 50 chunks load without new Function()`.
- Eval — 204 сценария. Миграций на ветке — 95 (0093 — у части 51).

## Слияние с `main` (часть 51 выложена; итоговая проверка)

Конфликты в 14 файлах разрешены оставлением обеих частей: `_journal.json` (0093 перед 0094 и 0095; `when` не менялись), `prevId` снимка 0094 = id снимка 0093 (`bcc7dcfa-…`), `prompt-additions.ts` и его тест (блоки 0093 и 0095, сумма `… + 36 + 162 + 266`), `eval-scenarios.ts` (ru-179…182 части 51, затем ru-201…204), `ai-eval-handoff-later.spec.ts` (**208** сценариев), хеш `AI_RULES` в `settings-in-texts.spec.ts` пересчитан (`024f579a…56cd`), версии `system.sales` — 22 (0093) и 23 (0095), миграций на ветке — **96** (числа в `migrate`, `deals-transfer` 50, `hotel-tables` 56). Тест 0095 на свежей базе: 15 274 + 2 + 791 = **16 067** знаков; на тексте сервера (v26 → 0092 → 0093 → 0094 → 0095, `applied: 4`, версии 26…29): 15 439 + 2 + 791 = **16 232** (< 20 000). Тест 0094 теперь видит `applied: 2` (0093 и 0094). В `prompts-api.int-spec.ts` два теста, что снова запускают миграции от 0026 и 0029, перед этим укорачивают активный текст продаж: каждая повторная миграция дописывает свой блок, и текст свежей базы выходил за 20 000 знаков (`prompts_content_check`).

## Без «Есть варианты дешевле, показать?» (владелец, 2026-12-02)

Фраза убрана из описания `search_tours` (`cheapest_other`): в ответе со списком о более дешёвых вариантах бот сам не говорит и показать их не предлагает; `cheapest_other` — только когда клиент сам просит дешевле или говорит «дорого» (тогда новый поиск с `cheaper: true`, цена из него); правило для курорта, названного клиентом и не попавшего в список («его цену „от“ назови сразу»), и фраза «Есть и другие даты, подсказать?» не тронуты. Описание параметра `cheaper` — «клиент сам просит дешевле или говорит „дорого“». В активном тексте `system.sales` строки нет ни на свежей базе, ни на тексте сервера (её убрала 0092; тесты 0095 это проверяют) — миграция 0096 не нужна. `AI_RULES` не менялись (хеш прежний). Тесты: `ai-tools.spec`, `ai-first-message.spec`; сценарий `ru-87` — клиент говорит «Дороговато. Покажите подешевле.», в первом ответе фразы-предложения нет (`avoids`), скрипт `ai-eval.spec` отвечает списком без неё.

### И без «Есть и другие даты, подсказать?» (владелец, 2026-12-02, второе уточнение)

В ответе со списком о датах не из списка бот сам не говорит и подсказать их не предлагает; даты с `in_list: false` и их цены — только когда клиент сам спрашивает о других датах. Изменено: строка `system.sales` «Даты с in_list: false … скажи «Есть и другие даты, подсказать?»» — **миграция 0096** (`0096_sales_no_other_dates.sql`, `SALES_NO_OFFERS_LINES`, `when` 1796124000000; от активного текста, идемпотентна, текст без строки остаётся, длина > 20 000 не применяется); `AI_RULES` (строка «одной строкой — что есть и другие даты» → «о других датах сам не говори и подсказать их не предлагай»), хеш `AI_RULES` — `284b9eba…06a8`; сценарий `ru-124`: `says: [OTHER_DATES]` заменено на `avoids: [OTHER_DATES, …]`; тесты `ai-eval-dates-airline.spec`, `prompt-additions-no-offers.spec`, `migrate.int-spec` (0096 на свежей базе и на тексте сервера: строка найдена один раз и заменена, правило 1 владельца на месте, повторный прогон ничего не меняет). Длина правил после 0096: свежая база 16 067 → **16 225**, текст сервера 16 232 → **16 390** (< 20 000). Миграций на ветке — **97**, версий `system.sales` — 24. Два теста (`deals-transfer`, `hotel-tables`, как и в `prompts-api`), что повторно запускают старые миграции, укорачивают активный текст продаж перед запуском. Сообщения инструментов, когда списка нет (отеля нет на даты клиента и т. п.), «другие даты» предлагают как раньше — это не ответ со списком.

