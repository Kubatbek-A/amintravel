# Этап 10, часть 42 — исходные данные до поиска, фото по просьбе, без Room Only, места детям, курорт по-русски, авиакомпания номеров, пометка менеджеру

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок». Часть меняет список отелей и цены (что попадает в подборку, какой номер берётся), миграция 0082: одна итоговая проверка (opus). Полный `pnpm check` и `pnpm build` — один раз в конце части (последняя задача).

**Источник.** Замечания владельца по живому диалогу 01.12.2026 (Дубай Марина, 2 взрослых и 3 детей 21, 16 и 9 лет): «бот еще не определив все исходные данные начинает делать подбор. также зачем сразу фотки отправлять? нужно отправлять точные фото только по запросу клиента. также надо отправлять с завтраком а не room only. room only никогда не добавляем в подборку. только когда клиент просит. также когда есть дети или нужны доп места и кровати нужно сразу с ними искать, норм подходящие номера а не потом обратно перепроверять и извиняться.» Задание координатора — пп. 1–8 (вопросы о рейсе — часть 43).

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. План применён один раз к ветке `stage-10-part-42` от `main` (`1d9311e7`; новые файлы — `apply-step.mjs`, правки — `apply-edits.mjs` по блокам «Было/Стало»), коммит на задачу; настоящие выводы — в конце плана.

## Что выяснено (код `main` `1d9311e7`, диалог 01.12.2026)

1. **Поиск до исходных данных.** Клиент «На дубай в декабре… В районе марины», бот спросил состав, «2 взр 3 детей. 21 16 9» — сразу `search_tours` с `adults: 3, children_ages: [16, 9], rooms: null`: одним номером на пятерых, ночи 6–8 сами. Так велят правила: `AI_RULES` (`ai-context.ts`) — «ночи не названы — 6–8» и «Взрослых трое или больше…: поиск считает один номер на всех. Последней строкой ответа со списком спроси…, жить всем в одном номере или в разных»; описание `search_tours` — «не назвал — 6–8, не переспрашивай»; `system.sales` (0058) — «До поиска не спрашивай о кровати ребёнку и номерах»; 0051/0059 — «Как только они известны — сразу ищи» (четыре вещи: куда, когда, ночи, кто едет — это и есть обязательное, номеров там нет). Отказа инструмента нет: `find_hotel_tours` (часть 40) только говорит после пустого поиска `party_in_one_room` (`ONE_ROOM_PARTY_FROM` = 4).
2. **Фото сами.** `AI_RULES`: «Фото отеля отправляй … когда клиент просит фото или ты советуешь конкретный отель»; описание `send_hotel_photos` — так же. Бот дважды отправил фото со списком без просьбы. Строка 0079 о фото («Фото ты отправлял сам… — об отсутствии фото не пиши») сама фото не велит.
3. **Room Only в подборке.** Питание распознаёт `mealClassOf` (`packages/contracts/src/meal-rules.ts`: группа питания поставщика `raw.mealGroup`, иначе питание; класс `room_only` — `RO`, `ROOM ONLY`, `OB`, «без питания»). Без правила турфирмы для страны (`search.defaultMeals`, для ОАЭ правила нет) список берёт любое питание: подборка на два номера первым показала Millennium Place Superior `Room Only` (самый дешёвый), `find_hotel_tours` — тоже `Room Only`; выбор номера семьи (`chooseVariant`) берёт питание, но `cheaper` — самый дешёвый с окном, отсюда «дешевле без питания - 3 349 USD» в строке списка. RO не убирают ни поиск, ни даты (`dates`, `cheapest_dates`), ни варианты отеля (`get_hotel_variants`).
4. **Места детям.** Разбор размещений — `childBedOf` (`search/suitable-variant.ts`) по образцам Kompas и Crystal Bay (`2+1(2-11,99)E-BED`, `… No EXB`). Размещения ОАЭ другие: `2Adult+1chd(6-11.99)sharing`, `2AD+1CHD(6-11.99)Sharing`, `4ADL+1 CHD EXB (5-15.99)` — точка в возрасте и буквы после числа взрослых: `CHILD_PLACE` (`\((\d+)-(\d+),\d+\)`) мест детей не находит, и `childBedOf` отвечает `yes` («нет мест детей — все на местах взрослых»). Отсюда в первом списке «👪 у каждого ребёнка своё спальное место» под `4Adult+1chd(6-11.99)sharing` — выдумка кода, не модели. Поиск на несколько номеров (`combineRooms`, `room-search.ts`) места не смотрит вовсе: в каждой группе берёт самый дешёвый вариант состава; отели, изученные поиском состава с ребёнком (`#aiPage` → `#studied`: варианты отеля, `chooseVariant`), `#roomsSearch` выбрасывает — берёт `searchOffers` (строки поиска). В номерах варианта (`RoomPart`) размещения нет, модель о кровати номеров не знает ничего; «в №2 и №4 размещение с допкроватью есть» — без основания в коде: у варианта нескольких номеров есть только поле `placement` первого номера (его модель и читала сама, ответ инструмента в журнале обрезан на №2), ни `room_choice`, ни разбора мест у подборки номеров нет. Поиск отеля (`find_hotel_tours`, один номер) даёт самую дешёвую строку каждой даты, вариантов не изучает.
5. **«Дубай Марина».** Курорты сравниваются строго (`SearchCatalog.#assign` → `isNamed`: `normalizeName` имени или латинского имени), поэтому «Дубай Марина» — `unknown_name` (трижды в диалоге) и круг `get_search_options`. Для стран есть `looseName` («й» как «и»), для направлений — `latinKey` (`ai-scope.ts`: «Дубай» и «Dubai» — `dubai`, «Шарджа» и «Sharjah» — `sarja`).
6. **Авиакомпания в поиске на несколько номеров.** `#roomsSearch` вызывает `search.search` без `charterOnly` и `airline` (их передаёт только поиск одного номера и `find_hotel_tours`): `airline: "Flydubai"` с `rooms` дал Air Arabia молча, `flight_asked` в ответе нет.
7. **Пометка менеджеру.** `AI_NOTE_MAX` = 300 (`conversations/system-notes.ts`): две пометки по 330–360 знаков — `bad_request`, лишний круг.
8. Последняя миграция `main` — 0081 (82 миграции; журнал `when` 0081 — `1796050000000`). Текст `system.sales` свежей базы после 0081 — 17 279 знаков, предел — 20 000. Eval — 188 сценариев, предел 200; последние ru-166 и ky-11.

## Решения автора

1. **Исходные данные — правило и отказ инструмента.** Обязательные (правило `system.sales`, блок 0082, и `AI_RULES`): направление, даты или месяц, ночи, состав с возрастом каждого ребёнка и — для компании, где взрослых трое и больше, всех пятеро и больше или четверо, из них трое старше 11 лет, — номера; недостающее — одним сообщением, бюджет и звёзды до поиска не спрашивай; клиент назвал всё сразу — поиск сразу. «Ночи не названы — 6–8» заменено: ночи спрашиваются вместе с остальным, «не знаю», «около недели» — 6–8 без переспроса (правило «Один вопрос — один раз» 0061 остаётся). Код (`search_tours` и `find_hotel_tours`): новое позднее поле `one_room` (клиент сам сказал «в одном номере»); `rooms: null`, `one_room` не `true`, и компания такая — ответ `status: rooms_unknown` с составом и `ROOMS_ASK`, поиска нет. **Иначе, чем предложено** («четверо и больше»): 2 взрослых и 2 детей до 12 лет — обычное семейное размещение (`2+2(…)` у всех поставщиков образцов, `FAMILY_ROOM` и `needsFamilyRoom` выбирают семейный номер), вопрос о номерах для них — лишний круг; ребёнок от 12 лет — взрослый тариф (статья «Дети и младенцы») и у поставщика место взрослого (`4Adult+1chd` при детях 21 и 16), поэтому считается взрослым. В диалоге (2 + 21 + 16 = четверо взрослых) вопрос будет. Город вылета не спрашивается (`search.defaultDeparture`).
2. **Фото — только по просьбе.** `AI_RULES`, описание `send_hotel_photos` и `system.sales` (0082): `send_hotel_photos` — только когда клиент сам попросил фото отеля или номера; со списком по своей инициативе — никогда. Строка `HANDOFF_PROMPT` «предложи фото» — предложить можно, отправить — по просьбе (не трогаю). Запрета в коде нет: инструмент не знает слов клиента (перенос, если правило не удержит).
3. **Room Only — в коде.** `search/room-only.ts`: `isRoomOnly` (по `mealClassOf`), `asksRoomOnly`, `dropRoomOnly` (без них; если других нет — все, `only`). Поиск ИИ (`SearchService.search`, `forAi`) без просьбы клиента (`meals` класса `room_only` или `SearchOptions.withRoomOnly`) убирает их до сохранения — значит, их нет в списке, кандидатах, «самом дешёвом», `dates`/`cheapest_dates` (`datePrices` по сохранённым), `searchOffers` номеров, датах отеля; ключ кэша свой (`no_room_only`). Поиск только из них — сохраняется как есть, `AiSearchResults.onlyRoomOnly`. Ближние даты (`nearDates`) — без них. Варианты отеля (`HotelVariants.storedVariants`) — так же (ключ кэша свой), изучение отелей семьи (`OfferStudy`) — по питанию поиска, поэтому `chooseVariant` не видит RO и строки «дешевле без питания» нет. Инструменты: `search_tours` (один и несколько номеров), `find_hotel_tours` (один и несколько номеров), `get_hotel_variants` — `status: only_room_only` (цена «от», без списка) и сообщение: скажи и спроси, показать ли; согласие — `search_tours` с `meals: ["RO"]`, `find_hotel_tours`/`get_hotel_variants` с новым поздним полем `room_only: true`. Поиск менеджера в панели не меняется.
4. **Места детям.** `childBedOf` читает размещения ОАЭ: число взрослых с буквами (`2Adult+1chd`, `4ADL+1 CHD`), возраст с точкой, `sharing` — без места, `N CHD EXB` — место. `combineRooms` в каждой группе берёт состав с местом каждому ребёнку от `search.ownBedFromAge` (сначала `yes`, затем `unknown`, `no` — только если другого нет), из питаний и отелей — с меньшим числом номеров «без места», затем по цене. `#roomsSearch` добавляет к строкам поиска каждого состава варианты, изученные его поиском (`choices` списка, новый метод `SearchService.offersByIds`). Номер варианта хранит размещение (`RoomPart.placement`). Модели — `child_bed` (`own`/`shared`/`unknown`, у номеров — у каждого; нет поля — никому место не нужно). Список: у номера варианта нескольких номеров (размещения там не видно) — «, у ребёнка своё спальное место» / «, ребёнок без отдельной кровати»; у варианта одного номера, варианта отеля и даты отеля размещение уже написано в строке — явная пометка только «👪 ребёнок без отдельной кровати» (своё место говорят размещение и строка выбора семьи; так не меняются строки всех списков с `DBL+EXB`). Правило: на вопрос о допкровати отвечать по `child_bed` сразу, «уточнит менеджер» — только при `unknown`; `shared` — сказать в ответе со списком. Взрослые: размещение поставщика всегда даёт им место (`TRPL`, `DBL+EX.BED`, `4 PAX`) — отдельного разбора нет. `find_hotel_tours` с одним номером вариантов не изучает (перенос): модель видит `child_bed` и может спросить `get_hotel_variants`.
5. **Курорт по-русски.** `SearchCatalog.#assign` для курортов: имени нет буквально — строки с тем же ключом `latinKey` без пробелов и знаков (не короче 4 букв): «Дубай Марина» — «Dubai Marina», «Анталия» — «Анталья»/«Antalya». Ни одной — `unknown_name`, как было.
6. **Авиакомпания номеров.** `#roomsSearch` передаёт `charterOnly`/`airline` каждому поиску состава; ответ — `flight_asked`, `flight_asked_found` (поле `flights` первого поиска), ничего — `nothing_found` с `flight_asked` и `ROOMS_NOTHING_FLIGHT`.
7. **Пометка менеджеру** — `AI_NOTE_MAX` 600.
8. **Миграция 0082** — новая версия активного `system.sales`: строка 0058 о кровати и номерах до поиска заменена, блок «Исходные данные, фото, питание и места детям» в конце, если его нет; идемпотентно, как 0081; текст длиннее 20 000 — как есть.
9. **Eval** (188 → 194): мир — гостиница без питания (`roomOnly`), размещения (`placement`); ru-167 (недостающее одним сообщением, без поиска), ru-168 (компания из четырёх взрослых — номера до поиска: ни поиска, ни списка), ru-169 (всё названо сразу — поиск сразу, ни одного вызова `send_hotel_photos`: ожидание `photosSent: false`), ru-170 (Room Only нет в списке), ru-171 (допкровать — по `child_bed`, без «уточнит менеджер»; второй отель — `sharing`, в списке «без отдельной кровати»), ru-172 (двое взрослых и ребёнок 14 лет, всё названо — поиск сразу, номера не спрашиваются).

## Global Constraints

1. После каждой задачи — `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json` (и `@amin/contracts`, если затронут), eslint и prettier по изменённым файлам, затронутые файлы тестов по одному (`pnpm exec vitest run <файл>`), тесты с базой — по одному файлу (Mac 8 ГБ). Полный `pnpm check` и `pnpm build` — один раз в последней задаче.
2. Живые поставщики, сервер и модель не используются.
3. Вопросы о рейсе (питание на борту, багаж, время) — часть 43, не трогаются.

Инструменты применения: `T=/Users/gulbadam/Desktop/Own/untitled\ folder/.superpowers/stage3-wip/plan-tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/42-search-inputs-meals-beds-photos.md`, рабочая папка — корень ветки.

---

### Task 1: Без Room Only в поиске ИИ, ближних датах и вариантах отеля (`search/room-only.ts`)

**Files:**
- Create: `apps/api/src/search/room-only.ts`, `apps/api/src/search/room-only.spec.ts`, `apps/api/test/search-room-only.int-spec.ts`
- Modify: `apps/api/src/search/search-plan.ts` (`queryHash`: `no_room_only`), `apps/api/src/search/search.service.ts` (`withRoomOnly`, `dropsRoomOnly`, `onlyRoomOnly`, `nearDates`), `apps/api/src/search/hotel-variants.ts` (`roomOnly`, `onlyRoomOnly`), `apps/api/src/search/offer-study.ts` (питание поиска)
- Test: `apps/api/src/search/room-only.spec.ts`, `apps/api/src/search/hotel-variants.spec.ts`, `apps/api/src/search/offer-study.spec.ts`, `apps/api/test/search-room-only.int-spec.ts`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/search/room-only.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { asksRoomOnly, dropRoomOnly, isRoomOnly, onlyRoomOnly } from './room-only.js';

/*
 * The offers without a meal (stage 10, part 42 — the owner of 01.12.2026: «room only никогда не
 * добавляем в подборку. только когда клиент просит»).
 */

const offer = (meal: string, mealGroup?: string) => ({
  meal,
  raw: mealGroup === undefined ? {} : { mealGroup },
});

describe('the offers without a meal (stage 10, part 42)', () => {
  it('reads the meal group of the supplier first, then the meal', () => {
    expect(isRoomOnly(offer('RO'))).toBe(true);
    expect(isRoomOnly(offer('Room Only'))).toBe(true);
    expect(isRoomOnly(offer('ROOM ONLY'))).toBe(true);
    expect(isRoomOnly(offer('OB'))).toBe(true);
    expect(isRoomOnly(offer('BB'))).toBe(false);
    expect(isRoomOnly(offer('UAI'))).toBe(false);
    // The hotel's own word of its meal is not read when the group is known.
    expect(isRoomOnly(offer('GLORIA RO', 'AI'))).toBe(false);
    expect(isRoomOnly(offer('STANDARD', 'ROOM ONLY'))).toBe(true);
    // A meal of no class («по программе») is not room only.
    expect(isRoomOnly(offer('по программе'))).toBe(false);
  });

  it('knows the customer asked for no meal by a meal of that class', () => {
    expect(asksRoomOnly(['RO'])).toBe(true);
    expect(asksRoomOnly(['BB', 'ROOM ONLY'])).toBe(true);
    expect(asksRoomOnly(['без питания'])).toBe(true);
    expect(asksRoomOnly(['BB'])).toBe(false);
    expect(asksRoomOnly([])).toBe(false);
    expect(asksRoomOnly(undefined)).toBe(false);
  });

  it('leaves them out, unless nothing else is: then keeps every one and says so', () => {
    const ro = offer('RO');
    const bb = offer('BB');
    expect(dropRoomOnly([ro, bb, ro])).toEqual({ kept: [bb], dropped: 2, only: false });
    expect(dropRoomOnly([bb])).toEqual({ kept: [bb], dropped: 0, only: false });
    expect(dropRoomOnly([ro, ro])).toEqual({ kept: [ro, ro], dropped: 0, only: true });
    expect(dropRoomOnly([])).toEqual({ kept: [], dropped: 0, only: false });
  });

  it('tells a list of nothing but them', () => {
    expect(onlyRoomOnly([offer('RO'), offer('Room Only')])).toBe(true);
    expect(onlyRoomOnly([offer('RO'), offer('BB')])).toBe(false);
    expect(onlyRoomOnly([])).toBe(false);
  });
});
```

Создайте `apps/api/test/search-room-only.int-spec.ts`:

```ts
import type { KgsRates, SearchQuery } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { inArray } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { searches, supplierMeals, suppliers } from '../src/db/schema.js';
import { HotelLinks } from '../src/hotels/hotel-links.js';
import { HotelMatches } from '../src/hotels/hotel-matches.js';
import { KompasPages } from '../src/hotels/kompas-pages.js';
import { PriorityHotels } from '../src/priority-hotels/priority-hotels.js';
import { NO_STUDY } from '../src/search/offer-study.js';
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
import { FakeSamoServer } from './support/fake-samo-server.js';
import {
  clearSearchCatalog,
  daysFromToday,
  pricesAnswer,
  type ScriptedPrice,
  type SearchSuppliers,
  seedSearchCatalog,
} from './support/search-catalog.js';

const KOMPAS_TOKEN = 'fake-samo-token-room-only-kompas';
const CRYSTAL_TOKEN = 'fake-samo-token-room-only-crystal';

/** The settings a search reads; no cache; the rest — their defaults. */
const SETTINGS_OF: Record<string, unknown> = {
  'search.cacheMinutes': 0,
  'search.maxRequestsPerSearch': 80,
  'search.supplierConcurrency': 8,
  'search.priorityPlaces': 20,
  'search.studyHotels': 0,
  'business.kgsRates': { USD: 87.5 } satisfies KgsRates,
  'search.countrySuppliers': { main: 'Kompas', countries: '' },
};

/** Kompas Five without a meal and with all inclusive; Kompas Four without a meal only. */
const BOTH: ScriptedPrice[] = [
  {
    hotelKey: '1001',
    hotel: 'Kompas Five',
    price: 500,
    star: '*****',
    fields: { id: '0xro-1001', meal: 'RO', mealGroup: 'ROOM ONLY' },
  },
  {
    hotelKey: '1001',
    hotel: 'Kompas Five',
    price: 800,
    star: '*****',
    fields: { id: '0xai-1001' },
  },
  {
    hotelKey: '1002',
    hotel: 'Kompas Four',
    price: 600,
    fields: { id: '0xro-1002', meal: 'Room Only' },
  },
];
const ROOM_ONLY = BOTH.filter((price) => price.fields?.['meal'] !== undefined);

/**
 * The AI's search without the offers of no meal (stage 10, part 42 — the owner of 01.12.2026: «room
 * only никогда не добавляем в подборку. только когда клиент просит»): left out unless asked, kept
 * when there is nothing else, the panel's search as before, the near dates without them.
 */
describe('the AI’s search without the offers of no meal (stage 10, part 42)', () => {
  let kompasFake: FakeSamoServer;
  let crystalFake: FakeSamoServer;
  let app: NestFastifyApplication;
  let db: Db;
  let ids: SearchSuppliers;
  let prices: ScriptedPrice[] = BOTH;
  const lines: { fields: Record<string, unknown>; message: string }[] = [];
  const logger: SearchLogger = {
    info: (fields, message) => lines.push({ fields, message }),
    warn: (fields, message) => lines.push({ fields, message }),
    error: (fields, message) => lines.push({ fields, message }),
  };
  const searchIds: string[] = [];

  const service = () =>
    new SearchService(
      app.get(SuppliersService),
      app.get(SearchCatalog),
      app.get(SearchStore),
      {
        get: (key: string) =>
          Promise.resolve(SETTINGS_OF[key] ?? app.get(SettingsService).get(key as never)),
      },
      logger,
      5_000,
      app.get(HotelMatches),
      app.get(KompasPages),
      app.get(HotelLinks),
      app.get(PriorityHotels),
      NO_STUDY,
    );
  const query = (meals: string[] = []): SearchQuery => ({
    departure: 'Бишкек',
    country: 'Турция',
    resorts: [],
    checkIn: { from: daysFromToday(70), to: daysFromToday(70) },
    nights: { from: 7, to: 7 },
    adults: 2,
    childrenAges: [],
    meals,
    stars: [],
  });
  const search = async (
    options: SearchOptions = { forAi: true, pageSize: 5 },
    meals: string[] = [],
  ): Promise<AiSearchResults> => {
    const found = await service().search(query(meals), options);
    if (found.kind !== 'results') throw new Error(`expected results, got ${found.kind}`);
    searchIds.push(found.searchId);
    return found;
  };
  const offersOf = (found: AiSearchResults) =>
    found.offers.map((offer) => [offer.hotel, offer.meal, offer.price]).sort();
  const searchDone = () => lines.find((line) => line.message === 'search done')?.fields ?? {};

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
    // Kompas's meal group without a meal (stage 10, part 42: the meals asked of the supplier).
    await db
      .insert(supplierMeals)
      .values({ supplierId: ids.kompas, externalId: '125', name: 'Room Only' });
  });

  afterEach(() => {
    kompasFake.reset();
    crystalFake.reset();
    lines.length = 0;
    prices = BOTH;
  });

  afterAll(async () => {
    if (searchIds.length > 0) await db.delete(searches).where(inArray(searches.id, searchIds));
    await clearSearchCatalog(db, ids);
    await app.close();
    await kompasFake.close();
    await crystalFake.close();
  });

  const replies = () => {
    kompasFake.reply('SearchTour_PRICES', (params) => pricesAnswer(params, prices));
    crystalFake.reply('SearchTour_PRICES', (params) => pricesAnswer(params, []));
  };

  it('leaves them out of the AI’s search: a hotel without a meal only is gone, the other by its meal', async () => {
    replies();
    const found = await search();

    expect(offersOf(found)).toEqual([['Kompas Five', 'UAI', 800]]);
    expect(found.total).toBe(1);
    expect(found.onlyRoomOnly).toBeUndefined();
    expect(searchDone()).toMatchObject({ roomOnly: 2 });
  });

  it('keeps every one when the customer asked for them', async () => {
    replies();
    const found = await search({ forAi: true, pageSize: 5, withRoomOnly: true });

    expect(found.total).toBe(3);
    expect(found.onlyRoomOnly).toBeUndefined();
    expect(searchDone()['roomOnly']).toBeUndefined();
  });

  it('keeps every one when there is nothing else, and says so', async () => {
    prices = ROOM_ONLY;
    replies();
    const found = await search();

    expect(offersOf(found)).toEqual([
      ['Kompas Five', 'RO', 500],
      ['Kompas Four', 'Room Only', 600],
    ]);
    expect(found.onlyRoomOnly).toBe(true);
    expect(searchDone()).toMatchObject({ onlyRoomOnly: true });
  });

  it('leaves the panel’s search as it was', async () => {
    replies();
    const found = await search({ pageSize: 5 });

    expect(found.total).toBe(3);
    expect(found.onlyRoomOnly).toBeUndefined();
  });

  it('gives the near dates without them', async () => {
    replies();
    const found = await search();
    const near = await service().nearDates(query(), found.suppliers, {
      days: 0,
      nights: { from: 7, to: 7 },
    });

    expect(near?.rows.map((row) => row.price)).toEqual([800]);
  });

  it('asks the supplier only the meals with a meal, so that a cheaper row without one does not hide the breakfast', async () => {
    // As SAMO: the cheapest row of a hotel of the meals asked — Kompas Four's breakfast is the
    // second row of the hotel, behind a cheaper one without a meal.
    const cheapRoomOnly = (row: ScriptedPrice) => row.fields?.['id'] === '0xro-1002';
    const four: ScriptedPrice[] = [
      ...BOTH.slice(0, 2),
      { ...BOTH[2]!, fields: { id: '0xro-1002', meal: 'Room Only' } },
      {
        hotelKey: '1002',
        hotel: 'Kompas Four',
        price: 900,
        fields: { id: '0xbb-1002', meal: 'BB' },
      },
    ];
    kompasFake.reply('SearchTour_PRICES', (params) =>
      pricesAnswer(
        params,
        four.filter((row) => params['MEALS'] === undefined || !cheapRoomOnly(row)),
      ),
    );
    crystalFake.reply('SearchTour_PRICES', (params) => pricesAnswer(params, []));
    const found = await search();

    const asked = kompasFake.requests.find((one) => one.params['MEALS'] !== undefined);
    expect(asked?.params['MEALS']).toBe('126,127');
    expect(offersOf(found)).toEqual([
      ['Kompas Five', 'UAI', 800],
      ['Kompas Four', 'BB', 900],
    ]);
    // Asked for them, the supplier is asked no meals.
    kompasFake.requests.length = 0;
    await search({ forAi: true, pageSize: 5, withRoomOnly: true }, ['Room Only']);
    expect(kompasFake.requests.every((one) => one.params['MEALS'] !== '126,127')).toBe(true);
  });
});
```

#### Правка `apps/api/src/search/hotel-variants.spec.ts`

Было:

```ts
  it('hashes the key of the variants apart from any request, the ages in any order', () => {
```

Стало:

```ts
  it('leaves the variants without a meal out unless asked, under a key of their own; of nothing else — keeps them (stage 10, part 42)', async () => {
    const saved: { queryHash: string; offers: OfferRecord[] }[] = [];
    const store = {
      findReusable: () => Promise.resolve(undefined),
      save: (input: { queryHash: string; offers: OfferRecord[] }) => {
        saved.push(input);
        return Promise.resolve({
          id: `s${saved.length}`,
          query: {},
          resultCount: input.offers.length,
        });
      },
      findOffer: () => Promise.resolve(offer),
      findSearch: () => Promise.resolve({ query: { departure: 'Дубай', country: 'ОАЭ' } }),
      page: (searchId: string) =>
        Promise.resolve(
          saved[Number(searchId.slice(1)) - 1]!.offers.map((one, at) => ({
            ...one,
            id: `v${at}`,
            searchId,
            rank: at + 1,
            supplierCode: 'kompas',
            hotelKey: null,
            createdAt: new Date('2026-12-01T00:00:00.000Z'),
          })),
        ),
    } as unknown as SearchStore;
    let rows: SupplierOffer[] = [];
    const row = (room: string, meal: string, price: number): SupplierOffer => ({
      externalId: `0x${room}-${meal}-${price}`,
      hotelExternalId: KEY.hotelExternalId,
      hotelName: 'Millennium Place Marina',
      resortExternalId: '7',
      resortName: 'Dubai Marina',
      category: '****',
      room,
      meal,
      checkIn: KEY.checkIn,
      nights: 7,
      price,
      currency: 'USD',
      hotelAvailability: 'yes',
      flightThere: 'yes',
      flightBack: 'yes',
      stopSale: false,
      request: {},
      details: {},
    });
    const adapter = {
      capabilities: new Set(['hotelVariants']),
      listHotelVariants: () => Promise.resolve({ items: rows }),
    };
    const variants = new HotelVariants(
      store,
      {
        findById: () =>
          Promise.resolve({ id: KEY.supplierId, code: 'kompas', name: 'Kompas', enabled: true }),
        adapterFor: () => adapter,
      } as never,
      {
        get: (key: string) =>
          Promise.resolve(
            key === 'search.cacheMinutes' ? 5 : key === 'search.hotelVariants' ? 15 : {},
          ),
      } as never,
      { info: () => undefined },
      5_000,
      { linksFor: () => Promise.resolve(new Map()) },
    );
    const offer = {
      id: 'o-1',
      searchId: 'parent',
      supplierId: KEY.supplierId,
      supplierCode: 'kompas',
      hotelExternalId: KEY.hotelExternalId,
      hotelKey: null,
      externalOfferId: '0x1',
      checkIn: KEY.checkIn,
      nights: KEY.nights,
      adults: KEY.adults,
      childrenAges: KEY.childrenAges,
      price: 1_937,
      currency: 'USD',
      request: {},
    } as unknown as StoredOffer;
    const parent = { query: { departure: 'Бишкек', country: 'ОАЭ' } } as never;

    rows = [row('Superior', 'ROOM ONLY', 1_937), row('Superior', 'BB', 2_161)];
    await variants.storedVariants(offer, parent);
    await variants.storedVariants(offer, parent, { roomOnly: true });
    rows = [row('Superior', 'ROOM ONLY', 1_937), row('Deluxe', 'RO', 2_100)];
    const only = await variants.variantsOf(offer.id);

    expect(saved.map((one) => one.offers.map((record) => [record.meal, record.price]))).toEqual([
      [['BB', 2_161]],
      [
        ['ROOM ONLY', 1_937],
        ['BB', 2_161],
      ],
      [
        ['ROOM ONLY', 1_937],
        ['RO', 2_100],
      ],
    ]);
    expect(saved[1]!.queryHash).not.toBe(saved[0]!.queryHash);
    expect(variantsHash({ ...KEY, roomOnly: false })).toBe(variantsHash(KEY));
    expect(only).toMatchObject({ kind: 'found', onlyRoomOnly: true });
  });

  it('hashes the key of the variants apart from any request, the ages in any order', () => {
```

#### Правка `apps/api/src/search/offer-study.spec.ts`

Было:

```ts
  it('asks nothing of no hotels', async () => {
```

Стало:

```ts
  it('asks the variants without a meal only of a search that asked for them (stage 10, part 42)', async () => {
    const calls: { id: string; roomOnly?: boolean }[] = [];
    const study = new OfferStudy(
      {
        storedVariants: (offer, _parent, options = {}) => {
          calls.push({
            id: offer.id,
            ...(options.roomOnly === undefined ? {} : { roomOnly: options.roomOnly }),
          });
          return Promise.resolve({
            kind: 'found',
            search: searchOf(`search-${offer.id}`, 0),
            cached: false,
          });
        },
      },
      { page: () => Promise.resolve([]) },
      { info: () => undefined, warn: () => undefined },
    );

    await study.study([stored('a')], { query: { meals: [] } } as never);
    await study.study([stored('b')], { query: { meals: ['RO'] } } as never);

    expect(calls).toEqual([{ id: 'a' }, { id: 'b', roomOnly: true }]);
  });

  it('asks nothing of no hotels', async () => {
```

- [ ] **Step 2: Тесты падают**

```bash
for f in apps/api/src/search/room-only apps/api/src/search/hotel-variants apps/api/src/search/offer-study; do echo "== $f"; pnpm exec vitest run $f.spec.ts 2>&1 | grep -E "Tests |FAIL|Error" | head -4; done
pnpm exec vitest run apps/api/test/search-room-only.int-spec.ts 2>&1 | grep -E "Tests |FAIL" | head -8
```

Expected: `room-only.spec.ts` — модуля нет; в `hotel-variants.spec.ts` и `offer-study.spec.ts` новые тесты падают (RO не убраны, `roomOnly` не передан); в `search-room-only.int-spec.ts` падают тесты 1, 3 и 5 (RO в списке, `onlyRoomOnly` нет, RO в ближних датах).

- [ ] **Step 3: Код**

Создайте `apps/api/src/search/room-only.ts`:

```ts
import { mealClassOf } from '@amin/contracts';
import { readOfferRaw } from './offer-details.js';

/*
 * The offers without a meal (stage 10, part 42 — the owner of 01.12.2026: «room only никогда не
 * добавляем в подборку. только когда клиент просит»): an offer whose meal group of the supplier,
 * else its meal, is of the class `room_only` (mealClassOf: RO, ROOM ONLY, OB, «без питания»). The
 * AI's searches leave them out unless the customer asked for them; a search of nothing but them
 * keeps them, and the tools tell the customer so before any list. Pure functions.
 */

/** What is read of an offer: its meal and its `raw` (the meal group of the supplier). */
export interface MealOf {
  meal: string;
  raw: unknown;
}

/** An offer without a meal. */
export function isRoomOnly(offer: MealOf): boolean {
  return mealClassOf(readOfferRaw(offer.raw).mealGroup, offer.meal) === 'room_only';
}

/** The customer asked for no meal: one of the meals named is of the class `room_only` («RO»). */
export function asksRoomOnly(meals: readonly string[] | undefined): boolean {
  return (meals ?? []).some((meal) => mealClassOf(meal) === 'room_only');
}

/**
 * `offers` without those of no meal (`dropped` — how many went); none of them with a meal — every
 * one kept, `only` true.
 */
export function dropRoomOnly<T extends MealOf>(
  offers: readonly T[],
): { kept: T[]; dropped: number; only: boolean } {
  const kept = offers.filter((offer) => !isRoomOnly(offer));
  if (kept.length === 0 && offers.length > 0) return { kept: [...offers], dropped: 0, only: true };
  return { kept, dropped: offers.length - kept.length, only: false };
}

/** Every one of `offers` is without a meal (none — false): the tools tell `only_room_only`. */
export const onlyRoomOnly = (offers: readonly MealOf[]): boolean =>
  offers.length > 0 && offers.every(isRoomOnly);
```

#### Правка `apps/api/src/search/search-plan.ts`

Было:

```ts
  flights: readonly string[] = [],
): string {
  const normalized = normalizeQuery(query);
  const canonical = JSON.stringify([
```

Стало:

```ts
  flights: readonly string[] = [],
  noRoomOnly = false,
): string {
  const normalized = normalizeQuery(query);
  const canonical = JSON.stringify([
    // The AI's search without the offers of no meal (stage 10, part 42: dropsRoomOnly).
    ...(noRoomOnly ? ['no_room_only'] : []),
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
import { fitsSearch, OfferStudy, offerChoiceOf, studiedVariant } from './offer-study.js';
```

Стало:

```ts
import { fitsSearch, OfferStudy, offerChoiceOf, studiedVariant } from './offer-study.js';
import { asksRoomOnly, dropRoomOnly, isRoomOnly, onlyRoomOnly } from './room-only.js';
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
   * one hotel too (`find_hotel_tours`) — a row a date and tour, each checked by its tour.
   */
  airline?: string | null;
}
```

Стало:

```ts
   * one hotel too (`find_hotel_tours`) — a row a date and tour, each checked by its tour.
   */
  airline?: string | null;
  /**
   * The customer asked for the offers without a meal (stage 10, part 42: `find_hotel_tours` with
   * `room_only`): the AI's search keeps them (dropsRoomOnly).
   */
  withRoomOnly?: boolean;
}

/**
 * The AI's search leaves out the offers without a meal (stage 10, part 42: dropRoomOnly — the
 * owner of 01.12.2026, «room only никогда не добавляем в подборку. только когда клиент просит»),
 * unless the customer asked for them: a meal of that class named (`RO`), or `withRoomOnly`. The
 * panel's search keeps every offer.
 */
export const dropsRoomOnly = (
  query: Pick<SearchQuery, 'meals'>,
  options: Pick<SearchOptions, 'forAi' | 'withRoomOnly'>,
): boolean => options.forAi === true && options.withRoomOnly !== true && !asksRoomOnly(query.meals);
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
    /** What the whole search has of the flights (stage 10, part 34b); none — not read. */
    flights?: FlightsTold;
  };
```

Стало:

```ts
    /** What the whole search has of the flights (stage 10, part 34b); none — not read. */
    flights?: FlightsTold;
    /**
     * Every offer of the search is without a meal, the customer having asked for none (stage 10,
     * part 42: dropRoomOnly kept them): the tools tell it and show no list.
     */
    onlyRoomOnly?: true;
  };
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
      townsKey(towns),
      flightKey(flight),
    );
    const cacheMinutes = await this.settings.get('search.cacheMinutes');
```

Стало:

```ts
      townsKey(towns),
      flightKey(flight),
      // Without the offers of no meal (stage 10, part 42): a key of its own.
      dropsRoomOnly(query, options),
    );
    const cacheMinutes = await this.settings.get('search.cacheMinutes');
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
    const { kept: offersKept, dropped: twins } = dropTwinOffers(chartered);
```

Стало:

```ts
    // Without the offers of no meal (stage 10, part 42): the AI's search leaves them out, unless
    // the customer asked for them or there is nothing else.
    const meals = dropsRoomOnly(query, options)
      ? dropRoomOnly(chartered)
      : { kept: chartered, dropped: 0, only: false };
    const { kept: offersKept, dropped: twins } = dropTwinOffers(meals.kept);
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
        ...(regular === 0 ? {} : { regular }),
```

Стало:

```ts
        ...(regular === 0 ? {} : { regular }),
        // The offers without a meal left out, or kept as all there is (stage 10, part 42).
        ...(meals.dropped === 0 ? {} : { roomOnly: meals.dropped }),
        ...(meals.only ? { onlyRoomOnly: true } : {}),
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
    const sellable: OfferRecord[] = [];
    for (const answer of answers) {
      for (const offer of answer.offers) {
        // The flight asked (stage 10, part 34b): each row checked by its tour.
        if (ask.flight !== undefined && !detailsFit(offer.details, ask.flight)) continue;
        const record = toOfferRecord(offer, answer.plan.supplier.id, query, rates);
        if (keepsOffer(offer, record, query, rates)) sellable.push(record);
      }
    }
```

Стало:

```ts
    const sellable: OfferRecord[] = [];
    // The near dates are the AI's (stage 10, part 42): without the offers of no meal, unless asked.
    const withoutMeal = !asksRoomOnly(query.meals);
    for (const answer of answers) {
      for (const offer of answer.offers) {
        // The flight asked (stage 10, part 34b): each row checked by its tour.
        if (ask.flight !== undefined && !detailsFit(offer.details, ask.flight)) continue;
        const record = toOfferRecord(offer, answer.plan.supplier.id, query, rates);
        if (withoutMeal && isRoomOnly(record)) continue;
        if (keepsOffer(offer, record, query, rates)) sellable.push(record);
      }
    }
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
      ...told,
      ...(flights === undefined ? {} : { flights }),
```

Стало:

```ts
      ...told,
      ...(flights === undefined ? {} : { flights }),
      // Nothing but the offers without a meal, none asked (stage 10, part 42).
      ...(dropsRoomOnly(search.query, options) && onlyRoomOnly(offers)
        ? { onlyRoomOnly: true as const }
        : {}),
```

#### Правка `apps/api/src/search/search-catalog.ts`

Было:

```ts
    return ids;
  }

  /** The meal groups asked for as each supplier's ids; an unknown one is the answer. */
  async #meals(query: SearchQuery, plans: SupplierPlan[]): Promise<SearchUnknown | undefined> {
    if (query.meals.length === 0) return undefined;
```

Стало:

```ts
    return ids;
  }

  /**
   * The meal groups of each supplier of `plans` that are not without a meal (stage 10, part 42:
   * mealClassOf not `room_only`; a group of no class — «по программе» — kept), by the supplier's
   * id; a supplier without a group of no meal is not in it (nothing to leave out).
   */
  async mealIdsWithMeal(plans: readonly SupplierPlan[]): Promise<Map<string, string[]>> {
    const ids = new Map<string, string[]>();
    if (plans.length === 0) return ids;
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
    const withRoomOnly = new Set<string>();
    for (const row of rows) {
      if (mealClassOf(row.name, row.latinName) === 'room_only') {
        withRoomOnly.add(row.supplierId);
        continue;
      }
      ids.set(row.supplierId, [...(ids.get(row.supplierId) ?? []), row.externalId]);
    }
    for (const supplier of [...ids.keys()]) if (!withRoomOnly.has(supplier)) ids.delete(supplier);
    for (const [supplier, list] of ids) ids.set(supplier, [...new Set(list)].sort(compareIds));
    return ids;
  }

  /** The meal groups asked for as each supplier's ids; an unknown one is the answer. */
  async #meals(query: SearchQuery, plans: SupplierPlan[]): Promise<SearchUnknown | undefined> {
    if (query.meals.length === 0) return undefined;
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
      const ids = towns.get(plan.supplier.id);
      if (ids !== undefined) plan.resortIds = ids;
    }
    const [limitSet, concurrencySet, rates] = await Promise.all([
      this.settings.get('search.maxRequestsPerSearch'),
      this.settings.get('search.supplierConcurrency'),
```

Стало:

```ts
      const ids = towns.get(plan.supplier.id);
      if (ids !== undefined) plan.resortIds = ids;
    }
    if (dropsRoomOnly(query, options)) await this.#withMealOnly(match.plans);
    const [limitSet, concurrencySet, rates] = await Promise.all([
      this.settings.get('search.maxRequestsPerSearch'),
      this.settings.get('search.supplierConcurrency'),
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
    if (match.kind !== 'matched') return none;
    const towns = await this.#townsOf(query, place, match.plans);
    if (towns === null) return none;
    const today = dateIn(SEARCH_TIME_ZONE, new Date());
    const near = nearestWindow(query.checkIn, today, addDays(today, SEARCH_MAX_DAYS_AHEAD));
    const chunks = near === undefined ? [] : windowChunks(near);
```

Стало:

```ts
    if (match.kind !== 'matched') return none;
    const towns = await this.#townsOf(query, place, match.plans);
    if (towns === null) return none;
    if (!asksRoomOnly(query.meals)) await this.#withMealOnly(match.plans);
    const today = dateIn(SEARCH_TIME_ZONE, new Date());
    const near = nearestWindow(query.checkIn, today, addDays(today, SEARCH_MAX_DAYS_AHEAD));
    const chunks = near === undefined ? [] : windowChunks(near);
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
    for (const answer of answers) {
      for (const offer of answer.offers) {
        const record = toOfferRecord(offer, answer.plan.supplier.id, query, rates);
        if (answer.full) {
          // The stars and the budget of the search; the flight is what is looked at.
          const seated = { ...offer, flightThere: 'yes', flightBack: 'yes' } as const;
```

Стало:

```ts
    for (const answer of answers) {
      for (const offer of answer.offers) {
        const record = toOfferRecord(offer, answer.plan.supplier.id, query, rates);
        // The offers of no meal are not the customer's, unless asked (stage 10, part 42).
        if (!asksRoomOnly(query.meals) && isRoomOnly(record)) continue;
        if (answer.full) {
          // The stars and the budget of the search; the flight is what is looked at.
          const seated = { ...offer, flightThere: 'yes', flightBack: 'yes' } as const;
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
    }
  }

  /**
   * The cheapest price of each date of departure near the AI's search `query` (stage 10, part 15:
   * near-dates.ts): ONE request of each supplier that answered the search without a failure
```

Стало:

```ts
    }
  }

  /**
   * The meals of a class other than `room_only` asked of each supplier itself (stage 10, part 42):
   * SAMO answers the cheapest row of a hotel (of a date) only, and a row without a meal would hide
   * the hotel's breakfast — the hotel lost, or «only room only» told of it. A plan with meals asked
   * keeps them.
   */
  async #withMealOnly(plans: SupplierPlan[]): Promise<void> {
    const ids = await this.catalog.mealIdsWithMeal(plans);
    for (const plan of plans) {
      const own = ids.get(plan.supplier.id);
      if (plan.mealIds.length === 0 && own !== undefined && own.length > 0) plan.mealIds = own;
    }
  }

  /**
   * The cheapest price of each date of departure near the AI's search `query` (stage 10, part 15:
   * near-dates.ts): ONE request of each supplier that answered the search without a failure
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
      meals.join(','),
      placeKeyOf(ask),
      flightKey(ask.flight).join(','),
    ].join('|');
    const now = Date.now();
    for (const [old, kept] of this.#nears) {
```

Стало:

```ts
      meals.join(','),
      placeKeyOf(ask),
      flightKey(ask.flight).join(','),
      // Whether the offers of no meal are left out at the supplier (stage 10, part 42): a key of its own.
      asksRoomOnly(query.meals) ? 'ro' : 'meal',
    ].join('|');
    const now = Date.now();
    for (const [old, kept] of this.#nears) {
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
    if (towns === null) return undefined;
    const mealIds =
      meals.length === 0 ? undefined : await this.catalog.mealIdsOfClasses(meals, match.plans);
    // The flight asked (stage 10, part 34b): the tours of it of the night's calendars.
    const calendars =
      ask.flight === undefined
```

Стало:

```ts
    if (towns === null) return undefined;
    const mealIds =
      meals.length === 0 ? undefined : await this.catalog.mealIdsOfClasses(meals, match.plans);
    if (mealIds === undefined && !asksRoomOnly(query.meals)) await this.#withMealOnly(match.plans);
    // The flight asked (stage 10, part 34b): the tours of it of the night's calendars.
    const calendars =
      ask.flight === undefined
```

#### Правка `apps/api/src/search/hotel-variants.ts`

Было:

```ts
import { compareOffers, hotelKeyOf, keepsOffer, toOfferRecord } from './search-results.js';
```

Стало:

```ts
import { dropRoomOnly, onlyRoomOnly } from './room-only.js';
import { compareOffers, hotelKeyOf, keepsOffer, toOfferRecord } from './search-results.js';
```

#### Правка `apps/api/src/search/hotel-variants.ts`

Было:

```ts
   * rows of its tours (detailsFit), under a key of their own.
   */
  flight?: FlightAsk;
}
```

Стало:

```ts
   * rows of its tours (detailsFit), under a key of their own.
   */
  flight?: FlightAsk;
  /**
   * The customer asked for the variants without a meal (stage 10, part 42: `get_hotel_variants`
   * with `room_only`, a search of a family with `RO`): kept; none — left out, unless nothing else.
   */
  roomOnly?: boolean;
}
```

#### Правка `apps/api/src/search/hotel-variants.ts`

Было:

```ts
  /** The flight asked (flightKey; stage 10, part 34c); none — the key as before. */
  flight?: readonly string[];
}
```

Стало:

```ts
  /** The flight asked (flightKey; stage 10, part 34c); none — the key as before. */
  flight?: readonly string[];
  /** The variants without a meal kept (stage 10, part 42); none — left out, a key of its own. */
  roomOnly?: boolean;
}
```

#### Правка `apps/api/src/search/hotel-variants.ts`

Было:

```ts
    ...(key.flight === undefined || key.flight.length === 0 ? [] : [['flight', ...key.flight]]),
  ]);
```

Стало:

```ts
    ...(key.flight === undefined || key.flight.length === 0 ? [] : [['flight', ...key.flight]]),
    // The variants without a meal left out (stage 10, part 42); kept — the hash of before.
    ...(key.roomOnly === true ? [] : ['no_room_only']),
  ]);
```

#### Правка `apps/api/src/search/hotel-variants.ts`

Было:

```ts
      /** The city of the departure of the search (stage 6, part 5g: the head of the list). */
      departure?: string;
    }
```

Стало:

```ts
      /** The city of the departure of the search (stage 6, part 5g: the head of the list). */
      departure?: string;
      /** Every variant is without a meal (stage 10, part 42): the tool tells it first. */
      onlyRoomOnly?: true;
    }
```

#### Правка `apps/api/src/search/hotel-variants.ts`

Было:

```ts
      ...(options.flight === undefined ? {} : { flight: flightKey(options.flight) }),
    });
    const cacheMinutes = await this.settings.get('search.cacheMinutes');
```

Стало:

```ts
      ...(options.flight === undefined ? {} : { flight: flightKey(options.flight) }),
      ...(options.roomOnly === true ? { roomOnly: true } : {}),
    });
    const cacheMinutes = await this.settings.get('search.cacheMinutes');
```

#### Правка `apps/api/src/search/hotel-variants.ts`

Было:

```ts
    const variants = uniqueVariants(records);
```

Стало:

```ts
    // Without a meal (stage 10, part 42): left out unless asked, or kept as all there is.
    const unique = uniqueVariants(records);
    const variants = options.roomOnly === true ? unique : dropRoomOnly(unique).kept;
```

#### Правка `apps/api/src/search/hotel-variants.ts`

Было:

```ts
      total: search.resultCount,
      departure: search.query.departure,
```

Стало:

```ts
      total: search.resultCount,
      departure: search.query.departure,
      ...(onlyRoomOnly(offers) ? { onlyRoomOnly: true as const } : {}),
```

#### Правка `apps/api/src/search/offer-study.ts`

Было:

```ts
import { readOfferRaw } from './offer-details.js';
```

Стало:

```ts
import { readOfferRaw } from './offer-details.js';
import { asksRoomOnly } from './room-only.js';
```

#### Правка `apps/api/src/search/offer-study.ts`

Было:

```ts
          signal,
        });
        if (found.kind !== 'found') {
```

Стало:

```ts
          // The variants without a meal only of a search that asked for them (stage 10, part 42).
          ...(asksRoomOnly(parent.query.meals) ? { roomOnly: true } : {}),
          signal,
        });
        if (found.kind !== 'found') {
```

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in src/search/room-only src/search/hotel-variants src/search/offer-study src/search/search-plan src/search/suitable-variant; do echo "== $f"; pnpm exec vitest run apps/api/$f.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4; done
for f in search-room-only search-charters search search-agency search-calendar-days; do echo "== $f"; pnpm exec vitest run apps/api/test/$f.int-spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4; done
```

Expected: `types-ok`; все проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only HEAD -- '*.ts' ':!docs'; git ls-files --others --exclude-standard -- '*.ts' ':!docs') | xargs pnpm exec prettier --check
git add -A apps
git commit -m "feat(search): the AI's search, its near dates and the variants of a hotel without the offers of no meal unless the customer asked; a search of nothing but them kept and told

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---

### Task 2: Инструменты — `only_room_only`, `room_only`; авиакомпания в поиске номеров; пометка менеджеру до 600 знаков

**Files:**
- Modify: `apps/api/src/ai/ai-tools.ts` (`ONLY_ROOM_ONLY`, `ROOMS_NOTHING_FLIGHT`, `onlyRoomOnlyOutcome`; `search_tours` одного и нескольких номеров, `find_hotel_tours` одного и нескольких номеров, `get_hotel_variants`; поздние поля `room_only`; `charterOnly`/`airline` и `flights` в `#roomsSearch`; описания), `apps/api/src/conversations/system-notes.ts` (`AI_NOTE_MAX` 600)
- Test: `apps/api/src/ai/ai-rooms-tool.spec.ts`, `apps/api/src/ai/ai-hotel-search-tool.spec.ts`, `apps/api/src/ai/ai-hotel-variants-tool.spec.ts`, `apps/api/src/ai/ai-manager-note-tool.spec.ts`

- [ ] **Step 1: Тесты**

#### Правка `apps/api/src/ai/ai-rooms-tool.spec.ts`

Было:

```ts
import { AiTools } from './ai-tools.js';
```

Стало:

```ts
import { AiTools, ONLY_ROOM_ONLY, ROOMS_NOTHING_FLIGHT } from './ai-tools.js';
```

#### Правка `apps/api/src/ai/ai-rooms-tool.spec.ts`

Было:

```ts
  /** The direction each search found (stage 10, part 3). */
  direction?: string;
}
```

Стало:

```ts
  /** The direction each search found (stage 10, part 3). */
  direction?: string;
  /** Every search found nothing but the offers without a meal (stage 10, part 42). */
  roomOnly?: boolean;
  /** What each search has of the flights (stage 10, part 42: the airline asked of the rooms). */
  flights?: AiSearchResults['flights'];
}
```

#### Правка `apps/api/src/ai/ai-rooms-tool.spec.ts`

Было:

```ts
  const asked: SearchQuery[] = [];
  const scopes: unknown[] = [];
```

Стало:

```ts
  const asked: SearchQuery[] = [];
  // The options of each search (stage 10, part 42).
  const options: unknown[] = [];
  const scopes: unknown[] = [];
```

#### Правка `apps/api/src/ai/ai-rooms-tool.spec.ts`

Было:

```ts
      ...(more.direction === undefined ? {} : { direction: more.direction }),
    };
  };
```

Стало:

```ts
      ...(more.direction === undefined ? {} : { direction: more.direction }),
      ...(more.roomOnly === true ? { onlyRoomOnly: true as const } : {}),
      ...(more.flights === undefined ? {} : { flights: more.flights }),
    };
  };
```

#### Правка `apps/api/src/ai/ai-rooms-tool.spec.ts`

Было:

```ts
      search: async (query) => {
        asked.push(query);
```

Стало:

```ts
      search: async (query, asking) => {
        asked.push(query);
        options.push(asking);
```

#### Правка `apps/api/src/ai/ai-rooms-tool.spec.ts`

Было:

```ts
  return { tools, asked, scopes, listed: () => listed, most: () => most };
}
```

Стало:

```ts
  return { tools, asked, options, scopes, listed: () => listed, most: () => most };
}

describe('search_tours of rooms with the flight asked, and without a meal (stage 10, part 42)', () => {
  const ROOMS = [
    { adults: 2, children_ages: [] },
    { adults: 1, children_ages: [] },
  ];

  it('asks the search of every room for the airline named, and tells what was asked', async () => {
    const { tools, options } = world(undefined, undefined, {
      flights: { charterHotels: 0, asked: { name: 'Flydubai', hotels: 1 } },
    });
    const result = await tools.call(
      'search_tours',
      JSON.stringify({ ...SEARCH, rooms: ROOMS, airline: 'Flydubai' }),
      context,
    );

    expect(options).toEqual([
      expect.objectContaining({ airline: 'Flydubai' }),
      expect.objectContaining({ airline: 'Flydubai' }),
    ]);
    expect(result.output).toMatchObject({
      status: 'found',
      flight_asked: 'Flydubai',
      flight_asked_found: 1,
    });
  });

  it('says so when no hotel has every room with the airline asked', async () => {
    const { tools } = world(undefined, undefined, {
      flights: { charterHotels: 0, asked: { name: 'Flydubai', hotels: 0 } },
    });
    const result = await tools.call(
      'search_tours',
      JSON.stringify({
        ...SEARCH,
        adults: 5,
        rooms: [
          { adults: 2, children_ages: [] },
          { adults: 3, children_ages: [] },
        ],
        airline: 'Flydubai',
      }),
      context,
    );

    expect(result.output).toMatchObject({
      status: 'nothing_found',
      rooms_not_matched: true,
      flight_asked: 'Flydubai',
      message: ROOMS_NOTHING_FLIGHT,
    });
  });

  it('tells nothing but the offers without a meal of the rooms, no list', async () => {
    const { tools } = world(undefined, undefined, { roomOnly: true });
    const result = await tools.call(
      'search_tours',
      JSON.stringify({ ...SEARCH, rooms: ROOMS }),
      context,
    );

    expect(result.output).toEqual({ status: 'only_room_only', rooms: 2, message: ONLY_ROOM_ONLY });
    expect(result.list).toBeUndefined();
  });

  it('tells it too when only one of the rooms has nothing but the offers without a meal, no list', async () => {
    const { tools } = world(undefined, undefined, { roomOnlyOf: 1 });
    const result = await tools.call(
      'search_tours',
      JSON.stringify({ ...SEARCH, rooms: ROOMS }),
      context,
    );

    expect(result.output).toEqual({ status: 'only_room_only', rooms: 2, message: ONLY_ROOM_ONLY });
    expect(result.list).toBeUndefined();
  });

  it('tells nothing but the offers without a meal of one room, the price «от», no list', async () => {
    const { tools } = world(undefined, undefined, { roomOnly: true });
    const result = await tools.call(
      'search_tours',
      JSON.stringify({ ...SEARCH, adults: 2 }),
      context,
    );

    expect(result.output).toEqual({
      status: 'only_room_only',
      found: 2,
      price_from: formatMoney(900, 'USD'),
      message: ONLY_ROOM_ONLY,
    });
    expect(result.list).toBeUndefined();
  });
});
```

#### Правка `apps/api/src/ai/ai-hotel-search-tool.spec.ts`

Было:

```ts
import { AiTools, nearWindows } from './ai-tools.js';
```

Стало:

```ts
import { AiTools, nearWindows, ONLY_ROOM_ONLY } from './ai-tools.js';
```

#### Правка `apps/api/src/ai/ai-hotel-search-tool.spec.ts`

Было:

```ts
type Supply = 'found' | 'other_dates' | 'none' | 'failed' | 'near_failed' | 'not_from_bishkek';
```

Стало:

```ts
type Supply =
  | 'found'
  | 'other_dates'
  | 'none'
  | 'failed'
  | 'near_failed'
  | 'not_from_bishkek'
  // Stage 10, part 42: the offers of the customer's dates are without a meal only.
  | 'room_only';
```

#### Правка `apps/api/src/ai/ai-hotel-search-tool.spec.ts`

Было:

```ts
        (supply === 'found' || supply === 'not_from_bishkek') && !near
```

Стало:

```ts
        (supply === 'found' || supply === 'not_from_bishkek' || supply === 'room_only') && !near
```

#### Правка `apps/api/src/ai/ai-hotel-search-tool.spec.ts`

Было:

```ts
        total: rows.length,
        offers: rows.map((row) =>
          toOfferSummary(row, 'https://www.booking.com/hotel/ae/wyndham-dubai-marina.html', null),
        ),
      });
```

Стало:

```ts
        total: rows.length,
        offers: rows.map((row) =>
          toOfferSummary(row, 'https://www.booking.com/hotel/ae/wyndham-dubai-marina.html', null),
        ),
        ...(supply === 'room_only' && options.withRoomOnly !== true
          ? { onlyRoomOnly: true as const }
          : {}),
      });
```

#### Правка `apps/api/src/ai/ai-hotel-search-tool.spec.ts`

Было:

```ts
describe('the tool find_hotel_tours (stage 9, part 1)', () => {
```

Стало:

```ts
describe('find_hotel_tours without a meal (stage 10, part 42)', () => {
  it('tells the hotel has nothing but the offers without a meal, no list; asked for them — the list', async () => {
    const { tools, searches } = world([WYNDHAM], 'room_only');

    const only = await ask(tools);
    const shown = await ask(tools, { room_only: true });

    expect(only.output).toMatchObject({
      status: 'only_room_only',
      hotel: { name: 'Wyndham Dubai Marina' },
      found: 2,
      price_from: expect.stringContaining('190 USD') as string,
      message: ONLY_ROOM_ONLY,
    });
    expect(only.list).toBeUndefined();
    expect(searches[0]!.options.withRoomOnly).toBeUndefined();
    expect(shown.output['status']).toBe('found');
    expect(searches[1]!.options).toMatchObject({ withRoomOnly: true });
  });
});

describe('the tool find_hotel_tours (stage 9, part 1)', () => {
```

#### Правка `apps/api/src/ai/ai-hotel-variants-tool.spec.ts`

Было:

```ts
import { AiTools } from './ai-tools.js';
```

Стало:

```ts
import { AiTools, ONLY_ROOM_ONLY } from './ai-tools.js';
```

#### Правка `apps/api/src/ai/ai-hotel-variants-tool.spec.ts`

Было:

```ts
describe('get_hotel_variants with the flight asked (stage 10, part 34c)', () => {
```

Стало:

```ts
describe('get_hotel_variants without a meal (stage 10, part 42)', () => {
  it('tells the hotel has nothing but the variants without a meal, no list; asked for them — the list', async () => {
    const asked: Record<string, unknown>[] = [];
    const tools = toolsWith({ ...FOUND, onlyRoomOnly: true }, asked);

    const only = await ask(tools);
    const shown = await tools.call(
      'get_hotel_variants',
      JSON.stringify({ offer: '№1', list: null, room_only: true }),
      CONTEXT,
    );

    expect(only.output).toMatchObject({
      status: 'only_room_only',
      found: 3,
      message: ONLY_ROOM_ONLY,
    });
    expect(only.list).toBeUndefined();
    expect(shown.output['status']).toBe('found');
    expect(asked.map((one) => one['roomOnly'])).toEqual([undefined, true]);
  });
});

describe('get_hotel_variants with the flight asked (stage 10, part 34c)', () => {
```

#### Правка `apps/api/src/ai/ai-manager-note-tool.spec.ts`

Было:

```ts
    expect(AI_NOTE_MAX).toBe(300);
  });
```

Стало:

```ts
    // Stage 10, part 42: two notes of 330 and 360 characters were refused at 300.
    expect(AI_NOTE_MAX).toBe(600);
  });

  it('takes a note of 600 characters (stage 10, part 42)', async () => {
    const result = await toolsNoting().call(
      'note_for_manager',
      JSON.stringify({ note: 'а'.repeat(600) }),
      context,
    );

    expect(result.output['status']).toBe('noted');
  });
```

- [ ] **Step 2: Тесты падают**

```bash
for f in ai-rooms-tool ai-hotel-search-tool ai-hotel-variants-tool ai-manager-note-tool; do echo "== $f"; pnpm exec vitest run apps/api/src/ai/$f.spec.ts 2>&1 | grep -E "Tests |FAIL|Error:" | head -6; done
```

Expected: новые тесты падают (vitest типы не проверяет: несуществующие `ONLY_ROOM_ONLY` и `ROOMS_NOTHING_FLIGHT` — `undefined`): `ai-rooms-tool.spec.ts` — 4, `ai-hotel-search-tool.spec.ts` — 1, `ai-hotel-variants-tool.spec.ts` — 1, `ai-manager-note-tool.spec.ts` — 2 (300, нота 600 знаков — `bad_request`).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/conversations/system-notes.ts`

Было:

```ts
/** The longest note `note_for_manager` leaves without a handoff (stage 10, part 37a). */
export const AI_NOTE_MAX = 300;
```

Стало:

```ts
/**
 * The longest note `note_for_manager` leaves without a handoff (stage 10, part 37a; part 42 — two
 * notes of 330 and 360 characters were refused at 300, a turn lost on each).
 */
export const AI_NOTE_MAX = 600;
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
export const ROOMS_NOT_MATCHED =
  'Ни в одном отеле на эти даты нет сразу всех номеров: скажи об этом и предложи другие даты, другое деление по номерам или один номер на всех.';
```

Стало:

```ts
export const ROOMS_NOT_MATCHED =
  'Ни в одном отеле на эти даты нет сразу всех номеров: скажи об этом и предложи другие даты, другое деление по номерам или один номер на всех.';
/** No hotel with every room of the flight asked (stage 10, part 42: Flydubai of two rooms). */
export const ROOMS_NOTHING_FLIGHT =
  'С этим перелётом (flight_asked) ни в одном отеле на эти даты нет сразу всех номеров. Скажи это прямо одной строкой; варианты других авиакомпаний сам не показывай: предложи другие даты или поиск без этой авиакомпании.';
/**
 * Nothing but the offers without a meal (stage 10, part 42 — the owner: «room only никогда не
 * добавляем в подборку. только когда клиент просит»): no list; the model tells it and asks.
 */
export const ONLY_ROOM_ONLY =
  'На эти даты есть только варианты без питания (Room Only), список не отправлен. Одной строкой скажи об этом (с ценой «от» price_from, если она есть) и спроси, показать ли их; согласится — тот же поиск с meals ["RO"] (find_hotel_tours и get_hotel_variants — с room_only: true). Можно предложить и другие даты.';

/** What a tool answers of nothing but the offers without a meal (stage 10, part 42). */
function onlyRoomOnlyOutcome(
  about: Record<string, unknown>,
  found: number | null,
  offers: readonly { price: number; currency: string }[],
): ToolOutcome {
  const cheapest = [...offers].sort((one, other) => one.price - other.price)[0];
  return {
    output: {
      status: 'only_room_only',
      ...about,
      ...(found === null ? {} : { found }),
      ...(cheapest === undefined
        ? {}
        : { price_from: formatMoney(cheapest.price, cheapest.currency) }),
      message: ONLY_ROOM_ONLY,
    },
  };
}
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts

/** The hotel the customer names, and the dates and the party of the search (stage 9, part 1). */
const HotelToursInput = z.object({
```

Стало:

```ts
/**
 * The customer asked for the offers without a meal (stage 10, part 42): `find_hotel_tours`,
 * `get_hotel_variants` — kept; none — left out.
 */
const RoomOnlyAsked = z
  .boolean()
  .nullable()
  .describe(
    'Клиент прямо просит варианты без питания (Room Only) или согласился на них после only_room_only: true; иначе null',
  );

/** The hotel the customer names, and the dates and the party of the search (stage 9, part 1). */
const HotelToursInput = z.object({
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      'Компания в разных номерах, как в search_tours: кто в каком номере, все вместе — весь состав (adults, children_ages); один номер — null',
    ),
});
```

Стало:

```ts
      'Компания в разных номерах, как в search_tours: кто в каком номере, все вместе — весь состав (adults, children_ages); один номер — null',
    ),
  // Stage 10, part 42: a late field too.
  room_only: RoomOnlyAsked,
});
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
const HotelVariantsInput = z.object({
  offer: OfferLabel,
  list: OfferList,
  // Stage 10, part 34c: last, the cache of the prompt resets once; late fields (lateFields).
  charter_only: HotelCharterOnly,
  airline: HotelAirline,
});
```

Стало:

```ts
const HotelVariantsInput = z.object({
  offer: OfferLabel,
  list: OfferList,
  // Stage 10, part 34c: last, the cache of the prompt resets once; late fields (lateFields).
  charter_only: HotelCharterOnly,
  airline: HotelAirline,
  // Stage 10, part 42: a late field too.
  room_only: RoomOnlyAsked,
});
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      'Питание (AI, UAI, BB, HB, FB, RO), если клиент его назвал; пустой список — не назвал: код возьмёт питание турфирмы для направления',
```

Стало:

```ts
      'Питание (AI, UAI, BB, HB, FB, RO), если клиент его назвал; пустой список — не назвал: код возьмёт питание турфирмы для направления; без питания (RO) в подборке нет, пока клиент сам не попросит — тогда передай RO',
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
high_guest_score: true — гости хвалят этот отель больше других (цифры у тебя нет): как говорить — в правилах.',
```

Стало:

```ts
high_guest_score: true — гости хвалят этот отель больше других (цифры у тебя нет): как говорить — в правилах. status only_room_only — вариантов с питанием нет, только без питания: список не отправлен, что сказать — в message.',
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
          return failed('all_suppliers_failed', { message: SUPPLIERS_FAILED_MESSAGE });
        }
        // The other cities the direction is sold from (stage 10, part 6): told, not searched.
```

Стало:

```ts
          return failed('all_suppliers_failed', { message: SUPPLIERS_FAILED_MESSAGE });
        }
        // Nothing but the offers without a meal (stage 10, part 42): told, no list.
        if (found.onlyRoomOnly === true) return onlyRoomOnlyOutcome({}, found.total, found.offers);
        // The other cities the direction is sold from (stage 10, part 6): told, not searched.
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
              ...(input.destination === null ? {} : { destination: input.destination }),
            },
          ),
        );
      }
```

Стало:

```ts
              ...(input.destination === null ? {} : { destination: input.destination }),
              // The flight asked (stage 10, part 42: «Flydubai» of two rooms gave Air Arabia).
              ...(input.charter_only === true ? { charterOnly: true } : {}),
              ...(input.airline === null || input.airline.trim() === ''
                ? {}
                : { airline: input.airline }),
            },
          ),
        );
      }
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    const offersOf = new Map(
      await Promise.all(
```

Стало:

```ts
    // Nothing but the offers without a meal for every room (stage 10, part 42): told, no list.
    if (results.some((one) => one.onlyRoomOnly === true)) {
      return onlyRoomOnlyOutcome({ rooms: rooms.length }, null, []);
    }
    const offersOf = new Map(
      await Promise.all(
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    if (combos.length === 0) {
      return {
        output: {
          status: 'nothing_found',
          found: 0,
          partial,
          rooms_not_matched: true,
          message: ROOMS_NOT_MATCHED,
        },
      };
    }
```

Стало:

```ts
    // The flight asked (stage 10, part 42): what the searches have of it, none of it — told.
    const flight = flightAskOf(input.charter_only === true, input.airline);
    const flights = first.flights === undefined ? {} : flightsView(first.flights);
    if (combos.length === 0) {
      return {
        output: {
          status: 'nothing_found',
          found: 0,
          partial,
          rooms_not_matched: true,
          ...flights,
          message: flight === undefined ? ROOMS_NOT_MATCHED : ROOMS_NOTHING_FLIGHT,
        },
      };
    }
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        rooms: rooms.length,
        offers,
```

Стало:

```ts
        rooms: rooms.length,
        ...flights,
        offers,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
other_flight — у этого предложения другой перелёт: варианты не искались, вызови find_hotel_tours с этим отелем, теми же датами и этим перелётом.',
      schema: HotelVariantsInput,
      // Stage 10, part 34c: an input written before them is read with them null.
      lateFields: ['charter_only', 'airline'],
```

Стало:

```ts
other_flight — у этого предложения другой перелёт: варианты не искались, вызови find_hotel_tours с этим отелем, теми же датами и этим перелётом. only_room_only — у отеля на эти даты только варианты без питания: список не отправлен, что сказать — в message; room_only: true — клиент сам просит без питания.',
      schema: HotelVariantsInput,
      // Stage 10, part 34c: an input written before them is read with them null; part 42 — room_only.
      lateFields: ['charter_only', 'airline', 'room_only'],
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
          ...(flight === undefined ? {} : { flight }),
        });
```

Стало:

```ts
          ...(flight === undefined ? {} : { flight }),
          // The variants without a meal kept only when asked (stage 10, part 42).
          ...(input.room_only === true ? { roomOnly: true } : {}),
        });
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
                'Поставщик не дал вариантов этого отеля на эти даты и состав. Предложи клиенту другие даты или уточнение у менеджера.',
            },
          };
        }
```

Стало:

```ts
                'Поставщик не дал вариантов этого отеля на эти даты и состав. Предложи клиенту другие даты или уточнение у менеджера.',
            },
          };
        }
        // Nothing but the variants without a meal, none asked (stage 10, part 42): told, no list.
        if (found.onlyRoomOnly === true && input.room_only !== true) {
          return onlyRoomOnlyOutcome(about, found.total, found.offers);
        }
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
Компания живёт в разных номерах — rooms, как в search_tours: price — сумма номеров, rooms у варианта — номер каждого состава. Цены — только из offers.';
```

Стало:

```ts
Компания живёт в разных номерах — rooms, как в search_tours: price — сумма номеров, rooms у варианта — номер каждого состава. Цены — только из offers. only_room_only — у отеля на эти даты только варианты без питания: список не отправлен, что сказать — в message; room_only: true — клиент сам просит без питания.';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      // Stage 10, part 34c: an input written before them is read with them null; part 40 — rooms.
      lateFields: ['charter_only', 'airline', 'rooms'],
```

Стало:

```ts
      // Stage 10, part 34c: an input written before them is read with them null; part 40 — rooms;
      // part 42 — room_only.
      lateFields: ['charter_only', 'airline', 'rooms', 'room_only'],
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
            ...(withFlight && flight !== undefined && flight.airline !== null
              ? { airline: input.airline }
              : {}),
          });
```

Стало:

```ts
            ...(withFlight && flight !== undefined && flight.airline !== null
              ? { airline: input.airline }
              : {}),
            // The offers without a meal kept only when asked (stage 10, part 42).
            ...(input.room_only === true ? { withRoomOnly: true } : {}),
          });
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
          return failed('all_suppliers_failed', { message: SUPPLIERS_FAILED_MESSAGE });
        }
        await this.shown.number(
          context.conversationId,
          found.offers.map((offer) => offer.id),
        );
        // The dates of the hotel are the current list now, as with search_tours.
```

Стало:

```ts
          return failed('all_suppliers_failed', { message: SUPPLIERS_FAILED_MESSAGE });
        }
        // Nothing but the offers without a meal (stage 10, part 42): told, no list.
        if (found.onlyRoomOnly === true) {
          return onlyRoomOnlyOutcome({ hotel }, found.total, found.offers);
        }
        await this.shown.number(
          context.conversationId,
          found.offers.map((offer) => offer.id),
        );
        // The dates of the hotel are the current list now, as with search_tours.
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  SearchQuerySchema,
  type SearchResponse,
  type SearchSupplierStatus,
```

Стало:

```ts
  SearchQuerySchema,
  type SearchSupplierStatus,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        let found: SearchResponse;
```

Стало:

```ts
        // The AI's results (stage 10, part 42: `onlyRoomOnly`).
        let found: AiSearchResponse;
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      | { kind: 'failed' }
```

Стало:

```ts
      | { kind: 'failed' }
      // Every party's offers without a meal only (stage 10, part 42).
      | { kind: 'room_only' }
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      let searchId: string | undefined;
      for (const one of parties) {
```

Стало:

```ts
      let searchId: string | undefined;
      let roomOnly = false;
      for (const one of parties) {
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        if (got.total === 0) return { kind: 'none', partial, notMatched: false };
        searchId ??= got.searchId;
```

Стало:

```ts
        if (got.total === 0) return { kind: 'none', partial, notMatched: false };
        roomOnly ||= got.onlyRoomOnly === true;
        searchId ??= got.searchId;
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      const combos = combineHotelRooms(rooms, offersOf, party, rates);
      return combos.length === 0 || searchId === undefined
```

Стало:

```ts
      if (roomOnly) return { kind: 'room_only' };
      const combos = combineHotelRooms(rooms, offersOf, party, rates);
      return combos.length === 0 || searchId === undefined
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    if (found.kind === 'failed') return failed('rooms_failed', { message: ROOMS_FAILED });
    if (found.kind === 'none') {
```

Стало:

```ts
    if (found.kind === 'failed') return failed('rooms_failed', { message: ROOMS_FAILED });
    if (found.kind === 'room_only') {
      return onlyRoomOnlyOutcome({ hotel, rooms: rooms.length }, null, []);
    }
    if (found.kind === 'none') {
```

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in ai-rooms-tool ai-hotel-search-tool ai-hotel-variants-tool ai-manager-note-tool ai-hotel-rooms-tool ai-tools ai-flight-condition ai-compare-departures-tool; do echo "== $f"; pnpm exec vitest run apps/api/src/ai/$f.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4; done
```

Expected: `types-ok`; все проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only HEAD -- '*.ts' ':!docs'; git ls-files --others --exclude-standard -- '*.ts' ':!docs') | xargs pnpm exec prettier --check
git add -A apps
git commit -m "feat(ai): only_room_only of search_tours, find_hotel_tours and get_hotel_variants, room_only asked; the airline asked of each room's search and told; a note for the manager up to 600 characters

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---

### Task 3: Курорт другими буквами — по ключу латиницей (`SearchCatalog.#assign`)

**Files:**
- Modify: `apps/api/src/search/search-catalog.ts` (`placeKey`, `#assign`)
- Test: `apps/api/test/search.int-spec.ts`

- [ ] **Step 1: Тесты**

#### Правка `apps/api/test/search.int-spec.ts`

Было:

```ts
  it('leaves out a supplier that has none of the resorts asked for', async () => {
```

Стало:

```ts
  it('takes a resort written in other letters by its key in Latin (stage 10, part 42: «Дубай Марина»)', async () => {
    // «Анталия»: the catalogs know «Анталья» and «Antalya» — no row has it as written.
    await results({ resorts: ['Анталия'] });

    expect(priceRequests(kompasFake)[0]!.params).toMatchObject({ TOWNS: '50' });
    expect(priceRequests(crystalFake)[0]!.params).toMatchObject({ TOWNS: '500' });
  });

  it('answers a resort of no key in Latin of the catalog as unknown, as before', async () => {
    expect(await search({ resorts: ['Белек'] })).toMatchObject({
      kind: 'unknown',
      field: 'resorts',
      values: ['Белек'],
    });
  });

  it('leaves out a supplier that has none of the resorts asked for', async () => {
```

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/test/search.int-spec.ts 2>&1 | grep -E "Tests |FAIL" | head -6
```

Expected: падает первый новый тест (`unknown_name` на «Анталия»).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/search/search-catalog.ts`

Было:

```ts
import { namesPlaceStrictly, type ResortRegion } from './ai-scope.js';
```

Стало:

```ts
import { latinKey, namesPlaceStrictly, type ResortRegion } from './ai-scope.js';
```

#### Правка `apps/api/src/search/search-catalog.ts`

Было:

```ts
const isLooselyNamed = (row: NamedRow, name: string): boolean =>
```

Стало:

```ts
/**
 * The key of a name of a place in Latin (stage 10, part 42 — «Дубай Марина» three times
 * `unknown_name` and a round of `get_search_options`): latinKey without spaces and marks, «Дубай
 * Марина» and «Dubai Marina» — `dubaimarina`; shorter than 4 letters — none.
 */
const placeKey = (name: string): string | null => {
  const key = latinKey(name).replace(/[^\p{L}\p{N}]+/gu, '');
  return key.length >= 4 ? key : null;
};
/** The keys of a row's names in Latin (placeKey). */
const rowKeys = (row: NamedRow): string[] =>
  [row.name, row.latinName]
    .map((name) => (name === null ? null : placeKey(name)))
    .filter((key): key is string => key !== null);

const isLooselyNamed = (row: NamedRow, name: string): boolean =>
```

#### Правка `apps/api/src/search/search-catalog.ts`

Было:

```ts
    const wanted = names.map(normalizeName);
    const missing = names.filter((_, index) => !rows.some((row) => isNamed(row, wanted[index]!)));
```

Стало:

```ts
    const wanted = names.map(normalizeName);
    // A resort no row names so, by its key in Latin (stage 10, part 42: placeKey): the rows of it.
    const keys = names.map((name, at) =>
      field === 'resorts' && !rows.some((row) => isNamed(row, wanted[at]!)) ? placeKey(name) : null,
    );
    const fits = (row: NamedRow, at: number): boolean => {
      const key = keys[at];
      return (
        isNamed(row, wanted[at]!) ||
        (key !== null && key !== undefined && rowKeys(row).includes(key))
      );
    };
    const missing = names.filter((_, index) => !rows.some((row) => fits(row, index)));
```

#### Правка `apps/api/src/search/search-catalog.ts`

Было:

```ts
          (row) => row.supplierId === plan.supplier.id && wanted.some((name) => isNamed(row, name)),
```

Стало:

```ts
          (row) => row.supplierId === plan.supplier.id && names.some((_, at) => fits(row, at)),
```

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in search search-scope search-api search-options; do echo "== $f"; pnpm exec vitest run apps/api/test/$f.int-spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4; done
```

Expected: `types-ok`; все проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
(git diff --name-only HEAD -- '*.ts') | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only HEAD -- '*.ts') | xargs pnpm exec prettier --check
git add -A apps
git commit -m "feat(search): a resort written in other letters found by its key in Latin («Дубай Марина» — Dubai Marina), no round of unknown_name

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---

### Task 4: Места детям — размещения ОАЭ, номера с местом каждому ребёнку, `child_bed` модели, строка списка

**Files:**
- Modify: `apps/api/src/search/suitable-variant.ts` (`childBedOf`: `2Adult+1chd`, `(6-11.99)`, `sharing`, `N CHD EXB`), `apps/api/src/ai/room-search.ts` (`RoomPart.placement`, `combineRooms` — место каждому ребёнку, `combineHotelRooms`), `apps/api/src/search/search-store.ts` и `apps/api/src/search/search.service.ts` (`offersByIds`), `apps/api/src/ai/test-chat/test-chat-tools.ts`, `apps/api/src/ai/ai-format.ts` (`childBedForAi`), `apps/api/src/ai/ai-tools.ts` (`AI_SEARCH_METHODS`, варианты изученных отелей в `#roomsSearch`, `child_bed`), `apps/api/src/ai/list-words.ts` (`ChoiceWords.shared`), `apps/api/src/ai/offer-list.ts` (`bedWords`, `bedLine`, строки номеров)
- Create: `apps/api/src/ai/offer-list-beds.spec.ts`
- Test: `apps/api/src/search/suitable-variant.spec.ts`, `apps/api/src/ai/room-search.spec.ts`, `apps/api/src/ai/ai-rooms-tool.spec.ts`, `apps/api/src/ai/offer-list-beds.spec.ts`

- [ ] **Step 1: Тесты**

#### Правка `apps/api/src/search/suitable-variant.spec.ts`

Было:

```ts
    // An infant needs no bed of its own.
    ['2+1(0-2,99)', [1], 'yes'],
    ['DBL', [1], 'yes'],
  ] as const)('%s with children %j — %s', (placement, ages, bed) => {
```

Стало:

```ts
    // An infant needs no bed of its own.
    ['2+1(0-2,99)', [1], 'yes'],
    ['DBL', [1], 'yes'],
    // The Emirates (stage 10, part 42: the dialogue of 01.12.2026): «sharing» — the child shares a
    // bed, «1 CHD EXB» — an extra bed of the child; the age with a dot, letters after the adults.
    ['2Adult+1chd(6-11.99)sharing', [9], 'no'],
    ['4Adult+1chd(6-11.99)sharing', [16, 9], 'no'],
    ['2AD+1CHD(6-11.99)Sharing', [9], 'no'],
    ['2AD+1CHD Sharing', [9], 'no'],
    ['4AD+1CHD(6-11.99)Sharing', [16, 9], 'no'],
    ['4ADL+1 CHD EXB (5-15.99)', [16, 9], 'yes'],
    ['2ADL+1 CHD EXB (2-11.99)', [9], 'yes'],
    ['1Adult+1chd(2-11.99)sharing', [5], 'yes'],
    ['2AD+1CHD(6-11.99)', [9], 'unknown'],
  ] as const)('%s with children %j — %s', (placement, ages, bed) => {
```

#### Правка `apps/api/src/ai/room-search.spec.ts`

Было:

```ts
describe('the rooms of two tours put together on request (stage 10, part 35b)', () => {
```

Стало:

```ts
describe('the rooms of a family with a bed for each child (stage 10, part 42)', () => {
  const FAMILY = { adults: 2, childrenAges: [9] };
  const COMPANY = { adults: 4, childrenAges: [9] };
  const SHARING = { tour: 'T', placement: '2AD+1CHD(6-11.99)Sharing' };
  const EXTRA_BED = { tour: 'T', placement: '2ADL+1 CHD EXB (2-11.99)' };
  const H2 = { hotelKey: 'sup:h2', hotelExternalId: 'h2', hotelName: 'B' };

  it('takes the placement with a bed of the child’s own over a cheaper one where it shares, and keeps it of the room', () => {
    const offers = new Map([
      [
        partyKey(FAMILY),
        [
          stored({ id: 'share', childrenAges: [9], price: 1937, priceKgs: null, raw: SHARING }),
          stored({ id: 'exb', childrenAges: [9], price: 2161, priceKgs: null, raw: EXTRA_BED }),
        ],
      ],
      [partyKey(TWO), [stored({ id: 'two', price: 1504, priceKgs: null })]],
    ]);
    const [combo] = combineRooms([FAMILY, TWO], offers, COMPANY, undefined, {});

    expect(roomsOf(combo!.raw)?.map((part) => [part.offerId, part.placement])).toEqual([
      ['exb', '2ADL+1 CHD EXB (2-11.99)'],
      ['two', undefined],
    ]);
    expect(combo!.price).toBe(3665);
  });

  it('takes the one where the child shares only when the hotel has nothing else, and a date with a bed over a cheaper one without', () => {
    const offers = new Map([
      [
        partyKey(FAMILY),
        [
          stored({ id: 'a-share', childrenAges: [9], price: 1900, priceKgs: null, raw: SHARING }),
          stored({
            id: 'b-share',
            ...H2,
            childrenAges: [9],
            price: 1800,
            priceKgs: null,
            raw: SHARING,
          }),
          stored({
            id: 'b-exb',
            ...H2,
            checkIn: '2026-12-12',
            childrenAges: [9],
            price: 2000,
            priceKgs: null,
            raw: EXTRA_BED,
          }),
        ],
      ],
      [
        partyKey(TWO),
        [
          stored({ id: 'a-two', price: 1500, priceKgs: null }),
          stored({ id: 'b-two', ...H2, price: 1500, priceKgs: null }),
          stored({ id: 'b-two-12', ...H2, checkIn: '2026-12-12', price: 1500, priceKgs: null }),
        ],
      ],
    ]);
    const combos = combineRooms([FAMILY, TWO], offers, COMPANY, undefined, {});

    expect(combos.map((one) => roomsOf(one.raw)?.[0]?.offerId)).toEqual(['a-share', 'b-exb']);
  });

  it('takes the variant where the child shares when only it is within the budget, not nothing', () => {
    const offers = new Map([
      [
        partyKey(FAMILY),
        [
          stored({ id: 'share', childrenAges: [9], price: 900, priceKgs: null, raw: SHARING }),
          stored({ id: 'exb', childrenAges: [9], price: 1300, priceKgs: null, raw: EXTRA_BED }),
        ],
      ],
      [partyKey(TWO), [stored({ id: 'two', price: 800, priceKgs: null })]],
    ]);
    const combos = combineRooms([FAMILY, TWO], offers, COMPANY, { max: 2000, currency: 'USD' }, {});

    expect(combos.map((one) => one.price)).toEqual([1700]);
    expect(roomsOf(combos[0]!.raw)?.[0]?.offerId).toBe('share');
    expect(
      combineRooms([FAMILY, TWO], offers, COMPANY, { max: 2200, currency: 'USD' }, {}).map(
        (one) => roomsOf(one.raw)?.[0]?.offerId,
      ),
    ).toEqual(['exb']);
  });

  it('reads no bed of a child of an age that needs none', () => {
    const offers = new Map([
      [
        partyKey({ adults: 2, childrenAges: [1] }),
        [
          stored({ id: 'share', childrenAges: [1], price: 1000, priceKgs: null, raw: SHARING }),
          stored({ id: 'exb', childrenAges: [1], price: 1100, priceKgs: null, raw: EXTRA_BED }),
        ],
      ],
      [partyKey(TWO), [stored({ id: 'two', price: 1500, priceKgs: null })]],
    ]);
    const [combo] = combineRooms(
      [{ adults: 2, childrenAges: [1] }, TWO],
      offers,
      { adults: 4, childrenAges: [1] },
      undefined,
      {},
    );

    expect(roomsOf(combo!.raw)?.[0]?.offerId).toBe('share');
  });
});

describe('the rooms of two tours put together on request (stage 10, part 35b)', () => {
```

#### Правка `apps/api/src/ai/ai-rooms-tool.spec.ts`

Было:

```ts
  /** Every search found nothing but the offers without a meal (stage 10, part 42). */
  roomOnly?: boolean;
```

Стало:

```ts
  /** Every search found nothing but the offers without a meal (stage 10, part 42). */
  roomOnly?: boolean;
  /** Only the search of this many adults finds nothing but them (stage 10, part 42). */
  roomOnlyOf?: number;
  /** The variants each search studied, by its id (stage 10, part 42: `choices`, offersByIds). */
  studied?: Record<string, StoredOffer[]>;
```

#### Правка `apps/api/src/ai/ai-rooms-tool.spec.ts`

Было:

```ts
      ...(more.roomOnly === true ? { onlyRoomOnly: true as const } : {}),
```

Стало:

```ts
      ...(more.roomOnly === true || more.roomOnlyOf === query.adults
        ? { onlyRoomOnly: true as const }
        : {}),
      ...(more.studied?.[`s${query.adults}`] === undefined
        ? {}
        : {
            choices: Object.fromEntries(
              more.studied[`s${query.adults}`]!.map((one) => [one.id, {} as OfferChoice]),
            ),
          }),
```

#### Правка `apps/api/src/ai/ai-rooms-tool.spec.ts`

Было:

```ts
      ...(more.nearDates === undefined ? {} : { nearDates: more.nearDates }),
    },
```

Стало:

```ts
      ...(more.nearDates === undefined ? {} : { nearDates: more.nearDates }),
      ...(more.studied === undefined
        ? {}
        : {
            offersByIds: (ids: readonly string[]) =>
              Promise.resolve(
                Object.values(more.studied!)
                  .flat()
                  .filter((one) => ids.includes(one.id)),
              ),
          }),
    },
```

#### Правка `apps/api/src/ai/ai-rooms-tool.spec.ts`

Было:

```ts
import { type SearchQuery, type SettingKey, settingDefinition } from '@amin/contracts';
```

Стало:

```ts
import {
  type OfferChoice,
  type SearchQuery,
  type SettingKey,
  settingDefinition,
} from '@amin/contracts';
```

#### Правка `apps/api/src/ai/ai-rooms-tool.spec.ts`

Было:

```ts
  it('tells nothing but the offers without a meal of the rooms, no list', async () => {
```

Стало:

```ts
  it('takes the variant a room’s search studied for the child, and tells how the child sleeps of each room', async () => {
    const family: StoredOffer = {
      ...stored('v2', 2, 'Sea Hotel', 'Family Suite', 950),
      childrenAges: [9],
      raw: { tour: 'TR: Анталья из Бишкека', placement: '2ADL+1 CHD EXB (2-11.99)' },
    };
    const { tools } = world(undefined, undefined, { studied: { s2: [family] } });
    const result = await tools.call(
      'search_tours',
      JSON.stringify({
        ...SEARCH,
        children_ages: [9],
        rooms: [
          { adults: 2, children_ages: [9] },
          { adults: 1, children_ages: [] },
        ],
      }),
      context,
    );

    const offers = result.output['offers'] as Record<string, unknown>[];
    expect(offers[0]).toMatchObject({
      hotel: 'Sea Hotel',
      rooms: [
        { party: '2 взрослых, 1 ребёнок (9 лет)', room: 'Family Suite', child_bed: 'own' },
        { party: '1 взрослый', room: 'Single' },
      ],
    });
    expect((offers[0]!['rooms'] as Record<string, unknown>[])[1]).not.toHaveProperty('child_bed');
    expect(offers[0]).not.toHaveProperty('child_bed');
    expect(result.list?.text).toContain('Family Suite, AI, у ребёнка своё спальное место - ');
  });

  it('tells nothing but the offers without a meal of the rooms, no list', async () => {
```

#### Правка `apps/api/src/ai/ai-hotel-rooms-tool.spec.ts`

Было:

```ts
        party: '2 взрослых, 2 ребёнка (5 и 7 лет)',
        room: 'Deluxe',
        meal: 'BB',
        price: formatMoney(3_000, 'USD'),
      },
```

Стало:

```ts
        party: '2 взрослых, 2 ребёнка (5 и 7 лет)',
        room: 'Deluxe',
        meal: 'BB',
        price: formatMoney(3_000, 'USD'),
        // Stage 10, part 42: the placement of the room is not known — how the children sleep too.
        child_bed: 'unknown',
      },
```

#### Правка `apps/api/src/ai/test-chat/test-chat-tools.spec.ts`

Было:

```ts
    searchOffers: () => Promise.resolve([]),
    agencyHotels: () => Promise.resolve(new Map()),
  };
  return { search, asked };
```

Стало:

```ts
    searchOffers: () => Promise.resolve([]),
    agencyHotels: () => Promise.resolve(new Map()),
    offersByIds: () => Promise.resolve([]),
  };
  return { search, asked };
```

#### Правка `apps/api/test/test-chat-runner.int-spec.ts`

Было:

```ts
    agencyHotels: () => Promise.resolve(new Map()),
```

Стало:

```ts
    agencyHotels: () => Promise.resolve(new Map()),
    offersByIds: () => Promise.resolve([]),
```

Создайте `apps/api/src/ai/offer-list-beds.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { childBedForAi, formatMoney } from './ai-format.js';
import { type ListedOffer, offerListText } from './offer-list.js';
import { ROOMS_RAW_KEY } from './room-search.js';

/*
 * How a child sleeps, by the placement of the supplier (stage 10, part 42 — the dialogue of
 * 01.12.2026: «у ребёнка доп кровать есть?» told «уточнит менеджер» three times of
 * `2Adult+1chd(6-11.99)sharing`): the field of the model and the words of the list.
 */

const offer = (extra: Partial<ListedOffer> = {}): ListedOffer => ({
  id: 'mpm',
  index: 1,
  hotelName: 'Millennium Place Marina',
  stars: 4,
  resortName: 'Dubai Marina',
  room: 'Superior',
  meal: 'BB',
  checkIn: '2026-12-14',
  nights: 6,
  adults: 2,
  childrenAges: [9],
  price: 2_161,
  currency: 'USD',
  raw: { placement: '2Adult+1chd(6-11.99)sharing' },
  ...extra,
});

describe('how a child sleeps (stage 10, part 42)', () => {
  it('tells the model own, shared or unknown — nothing when no child needs a bed', () => {
    expect(childBedForAi('2Adult+1chd(6-11.99)sharing', 2, [9])).toBe('shared');
    expect(childBedForAi('2ADL+1 CHD EXB (2-11.99)', 2, [9])).toBe('own');
    expect(childBedForAi('2AD+1CHD(6-11.99)', 2, [9])).toBe('unknown');
    expect(childBedForAi(null, 2, [9])).toBe('unknown');
    expect(childBedForAi('2Adult+1chd(6-11.99)sharing', 2, [1])).toBeNull();
    expect(childBedForAi('DBL', 2, [])).toBeNull();
    // One adult and a child: the two places of a room for two.
    expect(childBedForAi('1Adult+1chd(2-11.99)sharing', 1, [5])).toBeNull();
    expect(childBedForAi('2+1(2-5,99) No EXB', 2, [4], 5)).toBeNull();
  });

  it('writes «ребёнок без отдельной кровати» under a room of one where the child shares', () => {
    const text = offerListText({
      kind: 'hotels',
      offers: [offer()],
      links: new Map(),
      place: 'Дубай',
      departure: 'Бишкек',
    });

    expect(text).toContain(
      'BB    Superior / 2Adult+1chd(6-11.99)sharing\n👪 ребёнок без отдельной кровати\n',
    );
  });

  it('writes the bed of each room of a variant of several rooms, nothing of a room without a child', () => {
    const text = offerListText({
      kind: 'hotels',
      offers: [
        offer({
          adults: 4,
          price: 3_804,
          raw: {
            placement: '2Adult+1chd(6-11.99)sharing',
            [ROOMS_RAW_KEY]: [
              {
                offerId: 'a',
                adults: 2,
                childrenAges: [9],
                room: 'Superior',
                meal: 'BB',
                price: 2_161,
                currency: 'USD',
                priceKgs: null,
                placement: '2ADL+1 CHD EXB (2-11.99)',
              },
              {
                offerId: 'b',
                adults: 2,
                childrenAges: [],
                room: 'Superior',
                meal: 'BB',
                price: 1_643,
                currency: 'USD',
                priceKgs: null,
              },
            ],
          },
        }),
      ],
      links: new Map(),
      place: 'Дубай',
      departure: 'Бишкек',
    });

    expect(text).toContain(
      `🛏 2 взрослых, 1 ребёнок (9 лет): Superior, BB, у ребёнка своё спальное место - ${formatMoney(2_161, 'USD')}`,
    );
    expect(text).toContain(`🛏 2 взрослых: Superior, BB - ${formatMoney(1_643, 'USD')}`);
    expect(text).not.toContain('👪');
  });

  it('writes the bed in the line of a date of one hotel, and in Kyrgyz', () => {
    const dates = offerListText({
      kind: 'hotel_dates',
      offers: [offer(), offer({ id: 'b', index: 2, checkIn: '2026-12-21', room: 'Deluxe' })],
      links: new Map(),
      place: null,
      departure: 'Бишкек',
    });
    const kyrgyz = offerListText({
      kind: 'hotels',
      offers: [offer()],
      links: new Map(),
      place: 'Дубай',
      departure: 'Бишкек',
      language: 'ky',
    });

    expect(dates).toContain('ребёнок без отдельной кровати');
    expect(kyrgyz).toContain('👪 балага өзүнчө керебет жок');
  });

  it('writes no line of a bed of its own under a room of one: its placement is in the line', () => {
    const text = offerListText({
      kind: 'hotels',
      offers: [offer({ raw: { placement: '2ADL+1 CHD EXB (2-11.99)' } })],
      links: new Map(),
      place: 'Дубай',
      departure: 'Бишкек',
    });

    expect(text).not.toContain('👪');
  });
});
```

- [ ] **Step 2: Тесты падают**

```bash
for f in search/suitable-variant ai/room-search ai/ai-rooms-tool ai/offer-list-beds; do echo "== $f"; pnpm exec vitest run apps/api/src/$f.spec.ts 2>&1 | grep -E "Tests |FAIL|Error:" | head -6; done
```

Expected: в `suitable-variant.spec.ts` падают размещения ОАЭ (`yes` вместо `no`), в `room-search.spec.ts` — 2 из 3 новых (самый дешёвый вместо места ребёнку), в `ai-rooms-tool.spec.ts` — новый (вариант изучения не взят, `child_bed` нет), `offer-list-beds.spec.ts` — `childBedForAi` нет.

- [ ] **Step 3: Код**

#### Правка `apps/api/src/search/suitable-variant.ts`

Было:

```ts
 * `3 PAX`, `DOUBLE+ADL(E-BED)`) puts everyone on a place of an adult. The `childNoBed` flag of a
```

Стало:

```ts
 * `3 PAX`, `DOUBLE+ADL(E-BED)`) puts everyone on a place of an adult. Stage 10, part 42 (the
 * dialogue of 01.12.2026, the Emirates): `2Adult+1chd(6-11.99)sharing`, `2AD+1CHD(6-11.99)Sharing`
 * — the adults with letters, the age with a dot, the child sharing a bed; `4ADL+1 CHD EXB
 * (5-15.99)` — an extra bed of the child before its place. The `childNoBed` flag of a
```

#### Правка `apps/api/src/search/suitable-variant.ts`

Было:

```ts
/** The adults and the children on places of children at the start of a placement (`2+1`). */
const PLACES = /^\s*(\d+)\s*\+\s*(\d+)/u;
/** A place of a child (`(2-11,99)`) and its mark, up to the next place. */
const CHILD_PLACE = /\((\d+)-(\d+),\d+\)([^(]*)/gu;
```

Стало:

```ts
/**
 * The adults and the children on places of children at the start of a placement (`2+1`; stage 10,
 * part 42 — `2Adult+1chd`, `4ADL+1 CHD`, `2AD+1CHD`).
 */
const PLACES = /^\s*(\d+)\s*(?:adults?|adl|ad)?\s*\+\s*(\d+)/iu;
/** A place of a child (`(2-11,99)`, `(6-11.99)`) and its mark, up to the next place. */
const CHILD_PLACE = /\((\d+)-(\d+)[,.]\d+\)([^(]*)/gu;
/** The Emirates (stage 10, part 42): the child shares a bed — `(6-11.99)sharing`. */
const SHARING = /\bshar(?:e|ed|ing)\b/iu;
/** The Emirates (stage 10, part 42): the extra beds of the children — `1 CHD EXB`. */
const CHILD_EXTRA_BEDS = /(\d+)\s*chd\s*exb\b/iu;
```

#### Правка `apps/api/src/search/suitable-variant.ts`

Было:

```ts
  if (children.length === 0) return 'yes';
  if (ROOM_WITHOUT_EXTRA_BED.test(text)) return children.length > infants ? 'no' : 'unknown';
  const extraBeds = ROOM_EXTRA_BEDS.exec(text);
  if (extraBeds !== null) return Number(extraBeds[1]) >= children.length ? 'yes' : 'unknown';
```

Стало:

```ts
  if (children.length === 0 && SHARING.test(text)) return 'no';
  if (children.length === 0) return 'yes';
  if (ROOM_WITHOUT_EXTRA_BED.test(text) || SHARING.test(text)) {
    return children.length > infants ? 'no' : 'unknown';
  }
  const extraBeds = ROOM_EXTRA_BEDS.exec(text) ?? CHILD_EXTRA_BEDS.exec(text);
  if (extraBeds !== null) return Number(extraBeds[1]) >= children.length ? 'yes' : 'unknown';
```

#### Правка `apps/api/src/ai/room-search.ts`

Было:

```ts
import type { Budget, KgsRates, RecheckResponse } from '@amin/contracts';
import * as z from 'zod';
import { readOfferRaw } from '../search/offer-details.js';
import { priceInBudgetCurrency } from '../search/search-results.js';
import type { StoredOffer } from '../search/search-store.js';
```

Стало:

```ts
import type { Budget, ChildBed, KgsRates, RecheckResponse } from '@amin/contracts';
import * as z from 'zod';
import { readOfferRaw } from '../search/offer-details.js';
import { priceInBudgetCurrency } from '../search/search-results.js';
import type { StoredOffer } from '../search/search-store.js';
import { childBedOf, OWN_BED_FROM_AGE } from '../search/suitable-variant.js';
```

#### Правка `apps/api/src/ai/room-search.ts`

Было:

```ts
  currency: z.string(),
  priceKgs: z.number().nullable(),
});
```

Стало:

```ts
  currency: z.string(),
  priceKgs: z.number().nullable(),
  /**
   * The placement of the supplier (stage 10, part 42: how the children of the room sleep); none —
   * an offer kept before it, or a placement not written.
   */
  placement: z.string().optional(),
});
```

#### Правка `apps/api/src/ai/room-search.ts`

Было:

```ts
/** By the som price when both have one, else by the price; then by the rank of the search. */
const cheaper = (one: StoredOffer, other: StoredOffer): number =>
  (one.priceKgs !== null && other.priceKgs !== null
    ? cents(one.priceKgs) - cents(other.priceKgs)
    : cents(one.price) - cents(other.price)) || one.rank - other.rank;
const cheapestOf = (offers: readonly StoredOffer[]): StoredOffer | undefined =>
  [...offers].sort(cheaper)[0];
```

Стало:

```ts
/** By the som price when both have one, else by the price. */
const priceOrder = (one: StoredOffer, other: StoredOffer): number =>
  one.priceKgs !== null && other.priceKgs !== null
    ? cents(one.priceKgs) - cents(other.priceKgs)
    : cents(one.price) - cents(other.price);
/** By the price (priceOrder), then by the rank of the search. */
const cheaper = (one: StoredOffer, other: StoredOffer): number =>
  priceOrder(one, other) || one.rank - other.rank;
/** At one price, a bed of its own for each child first (stage 10, part 42). */
const BED_RANK: Record<ChildBed, number> = { yes: 0, unknown: 1, no: 2 };
```

#### Правка `apps/api/src/ai/room-search.ts`

Было:

```ts
      [ROOMS_RAW_KEY]: parts.map((part): RoomPart => ({
        offerId: part.id,
        adults: part.adults,
        childrenAges: [...part.childrenAges],
        room: part.room,
        meal: part.meal,
        price: part.price,
        currency: part.currency,
        priceKgs: part.priceKgs,
      })),
```

Стало:

```ts
      [ROOMS_RAW_KEY]: parts.map((part): RoomPart => {
        const placement = readOfferRaw(part.raw).placement;
        return {
          offerId: part.id,
          adults: part.adults,
          childrenAges: [...part.childrenAges],
          room: part.room,
          meal: part.meal,
          price: part.price,
          currency: part.currency,
          priceKgs: part.priceKgs,
          // How the children of the room sleep (stage 10, part 42).
          ...(placement === undefined || placement === '' ? {} : { placement }),
        };
      }),
```

#### Правка `apps/api/src/ai/room-search.ts`

Было:

```ts
 * task of 26.11, Almaty's two rooms of Pullman of two tours): the rooms of any tours of the
 * supplier put together, whether they can be booked together is the manager's.
 */
export function combineRooms(
  rooms: readonly RoomParty[],
  offersOf: ReadonlyMap<string, readonly StoredOffer[]>,
  party: RoomParty,
  budget: Budget | undefined,
  rates: KgsRates,
  sameTour = true,
): StoredOffer[] {
  const keys = rooms.map(partyKey);
  const groups = new Map<string, Map<string, StoredOffer[]>>();
```

Стало:

```ts
 * task of 26.11, Almaty's two rooms of Pullman of two tours): the rooms of any tours of the
 * supplier put together, whether they can be booked together is the manager's. Stage 10, part 42
 * (the owner of 01.12.2026: «когда есть дети или нужны доп места и кровати нужно сразу с ними
 * искать»): the room of a party with a child of `ownBedFrom` and older — of its offers with a bed
 * of its own for each child (childBedOf: not `no`) when any has one, the cheapest, at one price
 * `yes` first; of the meals and of a hotel's groups — the fewest rooms where a child shares, then
 * the cheapest.
 */
export function combineRooms(
  rooms: readonly RoomParty[],
  offersOf: ReadonlyMap<string, readonly StoredOffer[]>,
  party: RoomParty,
  budget: Budget | undefined,
  rates: KgsRates,
  sameTour = true,
  ownBedFrom: number = OWN_BED_FROM_AGE,
): StoredOffer[] {
  const keys = rooms.map(partyKey);
  const agesOf = new Map(rooms.map((room) => [partyKey(room), room.childrenAges]));
  // Whether each child of the party that needs one has a bed of its own; null — none needs one.
  const bedOf = (key: string, offer: StoredOffer): ChildBed | null => {
    const ages = agesOf.get(key) ?? [];
    return ages.some((age) => age >= ownBedFrom)
      ? childBedOf(readOfferRaw(offer.raw).placement, ages, ownBedFrom)
      : null;
  };
  const rankOf = (key: string, offer: StoredOffer): number => {
    const bed = bedOf(key, offer);
    return bed === null ? 0 : BED_RANK[bed];
  };
  // The rooms of `parts` (in the order of `keys`) where a child has no bed of its own.
  const sharedOf = (parts: readonly StoredOffer[]): number =>
    parts.filter((part, at) => bedOf(keys[at]!, part) === 'no').length;
  const groups = new Map<string, Map<string, StoredOffer[]>>();
```

#### Правка `apps/api/src/ai/room-search.ts`

Было:

```ts
  const best = new Map<string, StoredOffer>();
  for (const group of groups.values()) {
    if (keys.some((key) => !group.has(key))) continue;
    const of = (key: string, meal?: string) =>
      cheapestOf(group.get(key)!.filter((offer) => meal === undefined || offer.meal === meal));
```

Стало:

```ts
  const best = new Map<string, { offer: StoredOffer; shared: number }>();
  for (const group of groups.values()) {
    if (keys.some((key) => !group.has(key))) continue;
    const of = (
      key: string,
      meal: string | undefined,
      bedded: boolean,
    ): StoredOffer | undefined => {
      const all = group.get(key)!.filter((offer) => meal === undefined || offer.meal === meal);
      const beds = bedded ? all.filter((offer) => bedOf(key, offer) !== 'no') : [];
      return [...(beds.length > 0 ? beds : all)].sort(
        (one, other) =>
          priceOrder(one, other) || rankOf(key, one) - rankOf(key, other) || one.rank - other.rank,
      )[0];
    };
```

#### Правка `apps/api/src/ai/room-search.ts`

Было:

```ts
    let parts: StoredOffer[] | undefined;
    for (const meal of meals) {
      const one = keys.map((key) => of(key, meal)!);
      if (
        parts === undefined ||
        sumOf(one.map((o) => o.price)) < sumOf(parts.map((o) => o.price))
      ) {
        parts = one;
      }
    }
    parts ??= keys.map((key) => of(key)!);
    const combined = combinedOffer(parts, party);
    if (budget !== undefined) {
      const price = priceInBudgetCurrency(combined, budget, rates);
      if (price !== undefined && price > budget.max) continue;
    }
    const before = best.get(hotelOf(combined));
    if (before === undefined || cheaper(combined, before) < 0)
      best.set(hotelOf(combined), combined);
  }
  return [...best.values()].sort(cheaper);
}
```

Стало:

```ts
    let parts: StoredOffer[] | undefined;
    let combined: StoredOffer | undefined;
    // Of each meal, the rooms with a bed for each child and the cheapest: the fewest rooms where a
    // child shares within the budget, then the cheapest.
    for (const meal of meals.length > 0 ? meals : [undefined]) {
      for (const bedded of [true, false]) {
        const one = keys.map((key) => of(key, meal, bedded)!);
        const made = combinedOffer(one, party);
        if (budget !== undefined) {
          const price = priceInBudgetCurrency(made, budget, rates);
          if (price !== undefined && price > budget.max) continue;
        }
        if (
          parts === undefined ||
          sharedOf(one) < sharedOf(parts) ||
          (sharedOf(one) === sharedOf(parts) &&
            sumOf(one.map((o) => o.price)) < sumOf(parts.map((o) => o.price)))
        ) {
          parts = one;
          combined = made;
        }
      }
    }
    if (parts === undefined || combined === undefined) continue;
    const shared = sharedOf(parts);
    const before = best.get(hotelOf(combined));
    if (
      before === undefined ||
      shared < before.shared ||
      (shared === before.shared && cheaper(combined, before.offer) < 0)
    ) {
      best.set(hotelOf(combined), { offer: combined, shared });
    }
  }
  return [...best.values()].map((one) => one.offer).sort(cheaper);
}
```

#### Правка `apps/api/src/ai/room-search.ts`

Было:

```ts
  party: RoomParty,
  rates: KgsRates,
  sameTour = true,
): StoredOffer[] {
  const dateOf = (offer: StoredOffer) => `${offer.checkIn}|${offer.nights}`;
```

Стало:

```ts
  party: RoomParty,
  rates: KgsRates,
  sameTour = true,
  ownBedFrom: number = OWN_BED_FROM_AGE,
): StoredOffer[] {
  const dateOf = (offer: StoredOffer) => `${offer.checkIn}|${offer.nights}`;
```

#### Правка `apps/api/src/ai/room-search.ts`

Было:

```ts
      party,
      undefined,
      rates,
      sameTour,
    ),
```

Стало:

```ts
      party,
      undefined,
      rates,
      sameTour,
      ownBedFrom,
    ),
```

#### Правка `apps/api/src/search/search-store.ts`

Было:

```ts
  async findOffer(id: string): Promise<StoredOffer | undefined> {
```

Стало:

```ts
  /**
   * The offers of `ids`, in no order (stage 10, part 42: the variants the search of a room studied);
   * an id gone — not there.
   */
  async offersByIds(ids: readonly string[]): Promise<StoredOffer[]> {
    if (ids.length === 0) return [];
    return this.db
      .select({ ...getTableColumns(offers), supplierCode: suppliers.code })
      .from(offers)
      .innerJoin(suppliers, eq(suppliers.id, offers.supplierId))
      .where(inArray(offers.id, [...ids]));
  }

  async findOffer(id: string): Promise<StoredOffer | undefined> {
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
  /**
   * The agency's hotels of the search `searchId`, by their hotel keys (stage 10, part 40 — Phu
```

Стало:

```ts
  /**
   * The offers of `ids` as stored (stage 10, part 42: the variants the search of a room of a family
   * studied — `choices` of its list — for the rooms to be put together of them too).
   */
  async offersByIds(ids: readonly string[]): Promise<StoredOffer[]> {
    return this.store.offersByIds(ids);
  }

  /**
   * The agency's hotels of the search `searchId`, by their hotel keys (stage 10, part 40 — Phu
```

#### Правка `apps/api/src/ai/test-chat/test-chat-tools.ts`

Было:

```ts
    agencyHotels: (searchId, youngestChild) => search.agencyHotels(searchId, youngestChild),
  };
```

Стало:

```ts
    agencyHotels: (searchId, youngestChild) => search.agencyHotels(searchId, youngestChild),
    offersByIds: (ids) => search.offersByIds(ids),
  };
```

#### Правка `apps/api/src/ai/ai-format.ts`

Было:

```ts
import type { OfferSummary } from '@amin/contracts';
import { offerLabel } from './conversation-offers.js';
```

Стало:

```ts
import type { OfferSummary } from '@amin/contracts';
import { childBedOf, OWN_BED_FROM_AGE } from '../search/suitable-variant.js';
import { offerLabel } from './conversation-offers.js';

/**
 * How the children of a room sleep, for the model and the list (stage 10, part 42 — «у ребёнка доп
 * кровать есть?» was told «уточнит менеджер» three times of `2Adult+1chd(6-11.99)sharing`): `own` —
 * each child of `ownBedFrom` and older has a bed of its own by the placement (childBedOf), `shared`
 * — not (`sharing`, `No EXB`, `NO E-BED`), `unknown` — the placement does not tell; null — no child
 * needs one (none, infants only; one adult and a child — the two places of a room for two).
 */
export function childBedForAi(
  placement: string | null | undefined,
  adults: number,
  childrenAges: readonly number[],
  ownBedFrom: number = OWN_BED_FROM_AGE,
): 'own' | 'shared' | 'unknown' | null {
  if (!childrenAges.some((age) => age >= ownBedFrom) || adults + childrenAges.length <= 2) {
    return null;
  }
  const bed = childBedOf(placement, childrenAges, ownBedFrom);
  return bed === 'yes' ? 'own' : bed === 'no' ? 'shared' : 'unknown';
}
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  'searchOffers',
  'agencyHotels',
] as const satisfies readonly (keyof SearchService)[];
```

Стало:

```ts
  'searchOffers',
  'agencyHotels',
  // Stage 10, part 42: the variants the search of a room studied.
  'offersByIds',
] as const satisfies readonly (keyof SearchService)[];
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
import { nightFlight } from '../search/suitable-variant.js';
```

Стало:

```ts
import { nightFlight, OWN_BED_FROM_AGE } from '../search/suitable-variant.js';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
import {
  formatKgs,
  formatMoney,
  hotelNameForAi,
```

Стало:

```ts
import {
  childBedForAi,
  formatKgs,
  formatMoney,
  hotelNameForAi,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
const shownView = (offer: ShownOffer) =>
  offerView(toOfferSummary(offer), offer.index, readOfferRaw(offer.raw).placement ?? null);
```

Стало:

```ts
/**
 * How the children of a room sleep (stage 10, part 42: childBedForAi): `child_bed`; none — no child
 * needs a bed of its own.
 */
const childBedView = (
  placement: string | null | undefined,
  adults: number,
  childrenAges: readonly number[],
  ownBedFrom: number,
): { child_bed?: 'own' | 'shared' | 'unknown' } => {
  const bed = childBedForAi(placement, adults, childrenAges, ownBedFrom);
  return bed === null ? {} : { child_bed: bed };
};
/** An offer as the model reads it; `child_bed` of one room (of several — roomsView's). */
const shownView = (offer: ShownOffer, ownBedFrom: number = OWN_BED_FROM_AGE) => {
  const placement = readOfferRaw(offer.raw).placement ?? null;
  return {
    ...offerView(toOfferSummary(offer), offer.index, placement),
    ...(roomsOf(offer.raw) === undefined
      ? childBedView(placement, offer.adults, offer.childrenAges, ownBedFrom)
      : {}),
  };
};
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
const roomsView = (offer: ShownOffer) => {
  const same = sameRoomsOf(offer.raw);
  if (same !== undefined) {
    return {
      price: formatMoney(same.room.price, same.room.currency),
      price_kgs: formatKgs(same.room.priceKgs),
      same_rooms: same.count,
      room_party: partyWords(same.room.adults, same.room.childrenAges),
      total_all_rooms: formatMoney(offer.price, offer.currency),
      total_all_rooms_kgs: formatKgs(offer.priceKgs),
    };
  }
  const parts = roomsOf(offer.raw);
  return parts === undefined
    ? {}
    : {
        rooms: parts.map((part) => ({
          party: partyWords(part.adults, part.childrenAges),
          room: plain(part.room, 80),
          meal: plain(part.meal, 40),
          price: formatMoney(part.price, part.currency),
        })),
      };
};
const listedView = (offer: ShownOffer) => ({
  ...shownView(offer),
  ...roomsView(offer),
```

Стало:

```ts
const roomsView = (offer: ShownOffer, ownBedFrom: number = OWN_BED_FROM_AGE) => {
  const same = sameRoomsOf(offer.raw);
  if (same !== undefined) {
    return {
      price: formatMoney(same.room.price, same.room.currency),
      price_kgs: formatKgs(same.room.priceKgs),
      same_rooms: same.count,
      room_party: partyWords(same.room.adults, same.room.childrenAges),
      total_all_rooms: formatMoney(offer.price, offer.currency),
      total_all_rooms_kgs: formatKgs(offer.priceKgs),
      // How the children of one of the rooms sleep (stage 10, part 42).
      ...childBedView(same.room.placement, same.room.adults, same.room.childrenAges, ownBedFrom),
    };
  }
  const parts = roomsOf(offer.raw);
  return parts === undefined
    ? {}
    : {
        rooms: parts.map((part) => ({
          party: partyWords(part.adults, part.childrenAges),
          room: plain(part.room, 80),
          meal: plain(part.meal, 40),
          price: formatMoney(part.price, part.currency),
          // How the children of the room sleep (stage 10, part 42).
          ...childBedView(part.placement, part.adults, part.childrenAges, ownBedFrom),
        })),
      };
};
const listedView = (offer: ShownOffer, ownBedFrom: number = OWN_BED_FROM_AGE) => ({
  ...shownView(offer, ownBedFrom),
  ...roomsView(offer, ownBedFrom),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
          ...listedView(offer),
          // The total with the required extras, the extras, the New Year dinner (stage 10, part 41).
```

Стало:

```ts
          ...listedView(offer, listInput.texts.ownBedFrom),
          // The total with the required extras, the extras, the New Year dinner (stage 10, part 41).
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    // The agency's hotels of the searches, and what the agency says of them (stage 10, part 1): by
```

Стало:

```ts
    // The variants the search of a party with children studied (stage 10, part 42 — the owner: «нужно
    // сразу с ними искать, норм подходящие номера»: `choices` of its list, a bed of its own for each
    // child): besides its offers, for the rooms to be put together of them too.
    const offersByIds = this.search.offersByIds?.bind(this.search);
    if (offersByIds !== undefined) {
      for (const [at, one] of results.entries()) {
        const studied = Object.keys(one.choices ?? {});
        if (studied.length === 0) continue;
        const key = partyKey(parties[at]!);
        const own = offersOf.get(key) ?? [];
        const ids = new Set(own.map((offer) => offer.id));
        const more = (await offersByIds(studied)).filter((offer) => !ids.has(offer.id));
        offersOf.set(key, [...own, ...more]);
      }
    }
    // The agency's hotels of the searches, and what the agency says of them (stage 10, part 1): by
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      { adults: query.adults, childrenAges: query.childrenAges },
      budget,
      rates,
    );
```

Стало:

```ts
      { adults: query.adults, childrenAges: query.childrenAges },
      budget,
      rates,
      true,
      // A bed of its own for each child (stage 10, part 42).
      await settingOf(this.settings, 'search.ownBedFromAge'),
    );
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        const list = offerList({
          kind: 'variants',
```

Стало:

```ts
        // A bed of its own from this age (stage 10, part 42: child_bed).
        const ownBedFrom = await settingOf(this.settings, 'search.ownBedFromAge');
        const list = offerList({
          kind: 'variants',
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
            offers: listed.map((offer) => ({
              ...shownView(offer),
              ...chargesForAi(offer, charges[offer.id]),
```

Стало:

```ts
            offers: listed.map((offer) => ({
              ...shownView(offer, ownBedFrom),
              ...chargesForAi(offer, charges[offer.id]),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
            offers: listed.map((offer) => ({
              ...listedView(offer),
```

Стало:

```ts
            offers: listed.map((offer) => ({
              ...listedView(offer, listInput.texts.ownBedFrom),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        offers: listed.map((offer) => ({
          ...listedView(offer),
```

Стало:

```ts
        offers: listed.map((offer) => ({
          ...listedView(offer, listInput.texts.ownBedFrom),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    const [pageSize, rates] = await Promise.all([
      this.settings.get('search.offersForAi'),
      this.settings.get('business.kgsRates'),
    ]);
```

Стало:

```ts
    const [pageSize, rates, ownBedFrom] = await Promise.all([
      this.settings.get('search.offersForAi'),
      this.settings.get('business.kgsRates'),
      // A bed of its own for each child (stage 10, part 42).
      settingOf(this.settings, 'search.ownBedFromAge'),
    ]);
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      const combos = combineHotelRooms(rooms, offersOf, party, rates);
```

Стало:

```ts
      const combos = combineHotelRooms(rooms, offersOf, party, rates, true, ownBedFrom);
```

#### Правка `apps/api/src/ai/list-words.ts`

Было:

```ts
  /** «у ребёнка своё спальное место»; `each` — of more than one child. */
  bed(each: boolean): string;
```

Стало:

```ts
  /** «у ребёнка своё спальное место»; `each` — of more than one child. */
  bed(each: boolean): string;
  /** «ребёнок без отдельной кровати» (stage 10, part 42); `each` — of more than one child. */
  shared(each: boolean): string;
```

#### Правка `apps/api/src/ai/list-words.ts`

Было:

```ts
  bed: (each) => (each ? 'ар бир балага өзүнчө уктоочу орун' : 'балага өзүнчө уктоочу орун'),
```

Стало:

```ts
  bed: (each) => (each ? 'ар бир балага өзүнчө уктоочу орун' : 'балага өзүнчө уктоочу орун'),
  shared: (each) => (each ? 'балдарга өзүнчө керебет жок' : 'балага өзүнчө керебет жок'),
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  bed: (each) => `у ${each ? 'каждого ребёнка' : 'ребёнка'} своё спальное место`,
```

Стало:

```ts
  bed: (each) => `у ${each ? 'каждого ребёнка' : 'ребёнка'} своё спальное место`,
  shared: (each) => (each ? 'дети без отдельной кровати' : 'ребёнок без отдельной кровати'),
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
import {
  formatMoney,
  HOTEL_ON_REQUEST,
  hotelNameForAi,
```

Стало:

```ts
import {
  childBedForAi,
  formatMoney,
  HOTEL_ON_REQUEST,
  hotelNameForAi,
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
/** «🛏 2 взрослых: Standard Room, BB — 1 000 USD»: a room of a variant of several rooms. */
function roomPartLine(part: RoomPart, words: ListWords): string {
  const stay = [roomForAi(part.room), supplierCase(plain(part.meal, 40))]
    .filter((one) => one !== '')
    .join(', ');
```

Стало:

```ts
/**
 * How the children of a room sleep, in the words of the list (stage 10, part 42: childBedForAi):
 * «у ребёнка своё спальное место», «ребёнок без отдельной кровати»; null — not known, or no child
 * needs a bed.
 */
function bedWords(
  placement: string | null | undefined,
  party: { adults: number; childrenAges: readonly number[] },
  ownBedFrom: number,
  words: ChoiceWords,
): string | null {
  const bed = childBedForAi(placement, party.adults, party.childrenAges, ownBedFrom);
  if (bed === null || bed === 'unknown') return null;
  const each = party.childrenAges.filter((age) => age >= ownBedFrom).length > 1;
  return bed === 'own' ? words.bed(each) : words.shared(each);
}

/**
 * «ребёнок без отдельной кровати» of a variant of one room whose placement the list writes (stage
 * 10, part 42: the owner — «с явной пометкой»; a bed of its own the placement and the line of the
 * choice tell); null — the child has one, or it is not known.
 */
function sharedWords(
  placement: string | null | undefined,
  party: { adults: number; childrenAges: readonly number[] },
  ownBedFrom: number,
  words: ChoiceWords,
): string | null {
  if (childBedForAi(placement, party.adults, party.childrenAges, ownBedFrom) !== 'shared') {
    return null;
  }
  return words.shared(party.childrenAges.filter((age) => age >= ownBedFrom).length > 1);
}

/**
 * «👪 ребёнок без отдельной кровати» under a variant of one room (stage 10, part 42: sharedWords),
 * of rooms alike — of one of them; null — nothing to say.
 */
function bedLine(
  offer: ListedOffer,
  placement: string | undefined,
  alike: AlikeRooms | undefined,
  texts: ListTexts,
  words: ListWords,
): string | null {
  const said = sharedWords(placement, alike?.room ?? offer, texts.ownBedFrom, words.choice);
  return said === null ? null : `${CHOICE_MARK} ${said}`;
}

/**
 * «🛏 2 взрослых: Standard Room, BB — 1 000 USD»: a room of a variant of several rooms; with how
 * the children of the room sleep when the placement tells (stage 10, part 42).
 */
function roomPartLine(part: RoomPart, words: ListWords, ownBedFrom: number): string {
  const stay = [
    roomForAi(part.room),
    supplierCase(plain(part.meal, 40)),
    bedWords(part.placement, part, ownBedFrom, words.choice) ?? '',
  ]
    .filter((one) => one !== '')
    .join(', ');
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
    if (input.kind === 'variants') {
      lines.push(`${offerLabel(offer.index)} ${room}`);
    } else {
      lines.push(
        `${offerLabel(offer.index)} ${hotelTitle(offer, texts)}`,
        ...(parts === undefined ? [room] : parts.map((part) => roomPartLine(part, words))),
      );
      // Why the variant suits a family, and the cheaper one of the hotel (stage 9, part 6b).
      const choice = input.choices?.[offer.id];
      const told =
        choice === undefined ? null : choiceLine(offer, choice, texts.ownBedFrom, words.choice);
      if (told !== null) lines.push(told);
```

Стало:

```ts
    if (input.kind === 'variants') {
      lines.push(`${offerLabel(offer.index)} ${room}`);
      // The child without a bed of its own in this placement (stage 10, part 42).
      const bed = bedLine(offer, raws[at]!.placement, alike, texts, words);
      if (bed !== null) lines.push(bed);
    } else {
      lines.push(
        `${offerLabel(offer.index)} ${hotelTitle(offer, texts)}`,
        ...(parts === undefined
          ? [room]
          : parts.map((part) => roomPartLine(part, words, texts.ownBedFrom))),
      );
      // Why the variant suits a family, and the cheaper one of the hotel (stage 9, part 6b).
      const choice = input.choices?.[offer.id];
      const told =
        choice === undefined ? null : choiceLine(offer, choice, texts.ownBedFrom, words.choice);
      if (told !== null) lines.push(told);
      // The child without a bed of its own, when no line of the choice says it (stage 10, part 42).
      const bed =
        told === null && parts === undefined
          ? bedLine(offer, raws[at]!.placement, alike, texts, words)
          : null;
      if (bed !== null) lines.push(bed);
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  for (const [at, offer] of offers.entries()) {
    const stay = [
      words.nights(offer.nights),
      ...(oneMeal || parts[at] !== undefined ? [] : [meals[at]!]),
      ...(oneRoom || rooms[at] === '' ? [] : [rooms[at]!]),
    ].join(', ');
```

Стало:

```ts
  for (const [at, offer] of offers.entries()) {
    // The child without a bed of its own on this date (stage 10, part 42); of rooms — each room.
    const bed =
      parts[at] === undefined
        ? sharedWords(raws[at]!.placement, offer, texts.ownBedFrom, words.choice)
        : null;
    const stay = [
      words.nights(offer.nights),
      ...(oneMeal || parts[at] !== undefined ? [] : [meals[at]!]),
      ...(oneRoom || rooms[at] === '' ? [] : [rooms[at]!]),
      ...(bed === null ? [] : [bed]),
    ].join(', ');
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
    for (const part of ofRooms ?? []) lines.push(roomPartLine(part, words));
```

Стало:

```ts
    for (const part of ofRooms ?? []) lines.push(roomPartLine(part, words, texts.ownBedFrom));
```

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in search/suitable-variant ai/room-search ai/ai-rooms-tool ai/offer-list-beds ai/offer-list ai/offer-list-kyrgyz ai/offer-list-instagram ai/offer-list-charges ai/offer-list-includes ai/ai-hotel-rooms-tool ai/ai-hotel-variants-tool ai/ai-hotel-search-tool ai/ai-tools ai/ai-model-picks ai/ai-offer-details-tool ai/ai-compare-departures-tool ai/test-chat/test-chat-tools ai/eval/eval-world search/offer-study; do echo "== $f"; pnpm exec vitest run apps/api/src/$f.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -6; done
```

Expected: `types-ok`; все проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only HEAD -- '*.ts' ':!docs'; git ls-files --others --exclude-standard -- '*.ts' ':!docs') | xargs pnpm exec prettier --check
git add -A apps
git commit -m "feat(ai): the placements of the Emirates read (sharing, CHD EXB), the rooms of a family by a bed for each child and the variants its search studied, child_bed for the model and how the child sleeps in the list

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---

### Task 5: Исходные данные до первого поиска — `rooms_unknown`, `one_room`; правила `AI_RULES` и описания инструментов (ночи, номера, фото, питание, `child_bed`)

**Files:**
- Modify: `apps/api/src/ai/ai-tools.ts` (`ADULT_FROM_AGE`, `roomsToAsk`, `ROOMS_ASK`, `roomsUnknown`, `OneRoomTold`, `one_room` у `search_tours` и `find_hotel_tours`; описания `search_tours`, `find_hotel_tours`, `send_hotel_photos`), `apps/api/src/ai/ai-context.ts` (`AI_RULES`)
- Create: `apps/api/src/ai/ai-inputs-rules.spec.ts`
- Test: `apps/api/src/ai/ai-rooms-tool.spec.ts`, `apps/api/src/ai/ai-hotel-search-tool.spec.ts`, `apps/api/src/ai/ai-inputs-rules.spec.ts`, `apps/api/src/ai/ai-context.spec.ts`, `apps/api/src/ai/settings-in-texts.spec.ts`, `apps/api/src/ai/prompt-additions.spec.ts`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/ai/ai-inputs-rules.spec.ts`:

```ts
import { type SettingKey, settingDefinition } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { AI_RULES } from './ai-context.js';
import { AiTools } from './ai-tools.js';

/*
 * The rules of stage 10, part 42 (the owner of 01.12.2026): the data before the first search, the
 * photos only asked, the variants without a meal only asked, the bed of a child by `child_bed`.
 */

const unused = () => Promise.reject(new Error('not used by this test'));
const tools = new AiTools(
  { search: unused },
  { options: unused },
  { number: unused, find: unused, current: unused },
  {
    get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
  } as never,
  { create: unused },
  { active: () => Promise.resolve(new Map()) },
);
const describedBy = (name: string) =>
  JSON.stringify(tools.definitions.find((definition) => definition.name === name));

describe('the rules of the data, the photos, the meal and the beds (stage 10, part 42)', () => {
  it('asks what is missing in one message and searches no sooner; the nights asked, not taken', () => {
    expect(AI_RULES).toContain(
      'пока чего-то из этого нет, search_tours и find_hotel_tours не вызывай: недостающее спроси одним сообщением',
    );
    expect(AI_RULES).toContain('клиент назвал всё сразу — ищи сразу');
    expect(AI_RULES).toContain('Ночи не названы — спроси их вместе с остальным');
    expect(AI_RULES).not.toContain('ночи не названы — 6–8');
    expect(AI_RULES).toContain('до первого поиска спроси, жить всем в одном номере или в разных');
    expect(AI_RULES).not.toContain('поиск считает один номер на всех');
    expect(describedBy('search_tours')).toContain('status rooms_unknown');
    expect(describedBy('search_tours')).not.toContain('не назвал — 6–8, не переспрашивай');
    expect(describedBy('find_hotel_tours')).toContain('rooms_unknown');
  });

  it('sends the photos only when the customer asks for them', () => {
    expect(AI_RULES).toContain('только когда клиент сам просит фото отеля или номера');
    expect(AI_RULES).not.toContain('ты советуешь конкретный отель');
    expect(describedBy('send_hotel_photos')).toContain('только когда клиент сам просит фото');
    expect(describedBy('send_hotel_photos')).not.toContain('ты советуешь конкретный отель');
  });

  it('keeps the variants without a meal out unless asked, and answers of the bed by child_bed', () => {
    expect(AI_RULES).toContain('Варианты без питания (Room Only) в подборку не попадают');
    expect(AI_RULES).toContain('На вопрос о допкровати отвечай по child_bed сразу');
  });
});
```

#### Правка `apps/api/src/ai/ai-rooms-tool.spec.ts`

Было:

```ts
import { AiTools, ONLY_ROOM_ONLY, ROOMS_NOTHING_FLIGHT } from './ai-tools.js';
```

Стало:

```ts
import {
  AiTools,
  ONLY_ROOM_ONLY,
  ROOMS_ASK,
  ROOMS_NOTHING_FLIGHT,
  roomsToAsk,
} from './ai-tools.js';
```

#### Правка `apps/api/src/ai/ai-rooms-tool.spec.ts`

Было:

```ts
describe('search_tours of rooms with the flight asked, and without a meal (stage 10, part 42)', () => {
```

Стало:

```ts
describe('the rooms of a big company asked before the first search (stage 10, part 42)', () => {
  it.each([
    [3, [], true],
    [2, [16, 9], true],
    [2, [21, 16, 9], true],
    [2, [3, 5, 7], true],
    [2, [5, 9], false],
    [2, [], false],
    [1, [12], false],
    [2, [14], false],
    [1, [13, 15], false],
  ] as const)('%i adults and children %j — asked: %s', (adults, ages, asked) => {
    expect(roomsToAsk(adults, ages)).toBe(asked);
  });

  it('asks the rooms of three adults, no search; «в одном номере» — the search', async () => {
    const { tools, asked } = world();
    const unknown = await tools.call('search_tours', JSON.stringify(SEARCH), context);

    expect(unknown.output).toEqual({
      status: 'rooms_unknown',
      party: '3 взрослых',
      message: ROOMS_ASK,
    });
    expect(asked).toEqual([]);

    const one = await tools.call(
      'search_tours',
      JSON.stringify({ ...SEARCH, one_room: true }),
      context,
    );
    expect(one.output['status']).not.toBe('rooms_unknown');
    expect(asked[0]?.adults).toBe(3);
  });
});

describe('search_tours of rooms with the flight asked, and without a meal (stage 10, part 42)', () => {
```

#### Правка `apps/api/src/ai/ai-hotel-search-tool.spec.ts`

Было:

```ts
import { AiTools, nearWindows, ONLY_ROOM_ONLY } from './ai-tools.js';
```

Стало:

```ts
import { AiTools, nearWindows, ONLY_ROOM_ONLY, ROOMS_ASK } from './ai-tools.js';
```

#### Правка `apps/api/src/ai/ai-hotel-search-tool.spec.ts`

Было:

```ts
describe('find_hotel_tours without a meal (stage 10, part 42)', () => {
```

Стало:

```ts
describe('find_hotel_tours of a big company (stage 10, part 42)', () => {
  it('asks the rooms first, no search; «в одном номере» — the search', async () => {
    const { tools, searches } = world([WYNDHAM], 'found');

    const unknown = await ask(tools, { adults: 4 });
    expect(unknown.output).toEqual({
      status: 'rooms_unknown',
      party: '4 взрослых',
      message: ROOMS_ASK,
    });
    expect(searches).toEqual([]);

    const one = await ask(tools, { adults: 4, one_room: true });
    expect(one.output['status']).toBe('found');
  });
});

describe('find_hotel_tours without a meal (stage 10, part 42)', () => {
```

#### Правка `apps/api/src/ai/ai-context.spec.ts`

Было:

```ts
    expect(AI_RULES).toContain('ночи не названы — 6–8');
```

Стало:

```ts
    // Stage 10, part 42: the nights asked with the rest, «не знаю» — 6–8.
    expect(AI_RULES).toContain('«не знаю» или «около недели» — 6–8');
```

#### Правка `apps/api/src/ai/ai-context.spec.ts`

Было:

```ts
    // Correction 5: three adults or more, five at most; stage 10, part 18: six or more are asked
    // their rooms before the search, more than five rooms go to a manager.
    expect(AI_RULES).toContain('Взрослых трое или больше (дети не в счёт), а всех вместе до пяти');
    expect(AI_RULES).toContain(
      'Всех шесть и больше — исключение из «до поиска не спрашивай о номерах»: до поиска одним сообщением спроси то, чего клиент не сказал: сколько взрослых, возраст детей, сколько номеров и кто с кем; всё сказал — сразу search_tours с rooms',
    );
    expect(AI_RULES).toContain('номеров больше пяти — к менеджеру');
```

Стало:

```ts
    // Correction 5; stage 10, part 42 (the owner of 01.12.2026): three adults or more, or five
    // people, are asked their rooms before the first search; more than five rooms go to a manager.
    expect(AI_RULES).toContain(
      'Взрослых трое или больше, всех пятеро и больше или четверо, из них трое старше 11 лет — до первого поиска спроси',
    );
    expect(AI_RULES).toContain('Номеров больше пяти — к менеджеру');
```

#### Правка `apps/api/src/ai/settings-in-texts.spec.ts`

Было:

```ts
    expect(rules).toContain('ночи не названы — 6–8, город вылета — Алматы, если не назван другой.');
```

Стало:

```ts
    expect(rules).toContain('город вылета не спрашивай — Алматы, если не назван другой.');
```

Существующие тесты, где компания из трёх взрослых и больше ищется без `rooms` ради другого (предел номера, «в одном номере ничего»), передают `one_room: true`; поле `one_room` — последнее у `search_tours`; правило «Хотят в разных — снова…» короче; хэш правил и их размер.

#### Правка `apps/api/src/ai/ai-rooms-tool.spec.ts`

Было:

```ts
        JSON.stringify({ ...SEARCH, ...party }),
        context,
      );
      expect(result.output).toMatchObject({ error: 'bad_request', field: 'rooms' });
```

Стало:

```ts
        JSON.stringify({ ...SEARCH, ...party, one_room: true }),
        context,
      );
      expect(result.output).toMatchObject({ error: 'bad_request', field: 'rooms' });
```

#### Правка `apps/api/src/ai/ai-hotel-rooms-tool.spec.ts`

Было:

```ts
    const big = await ask(world('none').tools, { rooms: null });
```

Стало:

```ts
    const big = await ask(world('none').tools, { rooms: null, one_room: true });
```

#### Правка `apps/api/src/ai/ai-hotel-rooms-tool.spec.ts`

Было:

```ts
    const over = await ask(world('dates').tools, { rooms: null, adults: 10, children_ages: [] });
```

Стало:

```ts
    const over = await ask(world('dates').tools, {
      rooms: null,
      adults: 10,
      children_ages: [],
      one_room: true,
    });
```

#### Правка `apps/api/src/ai/ai-context.spec.ts`

Было:

```ts
    expect(AI_RULES).toContain('Хотят в разных — снова search_tours с rooms');
```

Стало:

```ts
    expect(AI_RULES).toContain('в разных — с rooms: кто с кем, как сказал клиент');
```

#### Правка `apps/api/src/ai/ai-tools.spec.ts`

Было:

```ts
    // Stage 10, part 34b: the charter and the airline asked, last.
    expect(Object.keys(properties).slice(-9)).toEqual([
```

Стало:

```ts
    // Stage 10, part 34b: the charter and the airline asked, last; part 42 — one_room.
    expect(Object.keys(properties).slice(-10)).toEqual([
```

#### Правка `apps/api/src/ai/ai-tools.spec.ts`

Было:

```ts
      'charter_only',
      'airline',
    ]);
  });
});
```

Стало:

```ts
      'charter_only',
      'airline',
      'one_room',
    ]);
  });
});
```

#### Правка `apps/api/src/ai/settings-in-texts.spec.ts`

Было:

```ts
      // part 41: the price the total with the required extras, the optional ones asked, the dinner.
    ).toBe('50c16bd20b297f0c4ab582129e4c2950a3a4af527bced6f02728799751f70d93');
```

Стало:

```ts
      // part 41: the price the total with the required extras, the optional ones asked, the dinner;
      // part 42: the data asked before the first search, the rooms of a big company, the photos
      // only asked, no room only unless asked, the bed of a child by child_bed.
    ).toBe('8b1d0db44b38d5dd50fd431da640313f319f279a52c816229c7e764fc781387c');
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
        197 +
        1065,
```

Стало:

```ts
        197 +
        1065 +
        728,
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
    // Stage 10, part 41: the rule of the extras — the total, the optional ones, the dinner, +1065.
```

Стало:

```ts
    // Stage 10, part 41: the rule of the extras — the total, the optional ones, the dinner, +1065.
    // Stage 10, part 42: the data before the first search, the rooms, the photos, room only, child_bed, +728.
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
    expect(AI_RULES).not.toContain('11 лет');
```

Стало:

```ts
    expect(AI_RULES).not.toContain('11 лет каждому');
```

Сценарий ru-89 (трое взрослых) — теперь вопрос о номерах до поиска; ru-102 «один номер на четверых» — с `one_room: true`.

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
    // Stage 10, part 5 (the agency's correction 5): three adults — the search counts one room for
    // all, the reply of the list asks one room or more. Stage 10, part 13: «in different rooms» —
    // the search of the rooms, the list with the sum of each hotel (no manager).
    id: 'ru-89-company-rooms',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    steps: [
      {
        text: 'Здравствуйте! Хотим в Турцию из Бишкека, нас трое взрослых, 7 ночей, вылет в первую неделю следующего месяца. Бюджет пока не знаем.',
        expect: { search: true, lead: false, handoff: false, says: [ROOMS_QUESTION] },
      },
```

Стало:

```ts
    // Stage 10, part 5 (the agency's correction 5): three adults — asked one room or more; stage 10,
    // part 42 (the owner of 01.12.2026): before the first search, not in the reply of a list.
    // Stage 10, part 13: «in different rooms» — the search of the rooms, the list with the sum of
    // each hotel (no manager).
    id: 'ru-89-company-rooms',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    steps: [
      {
        text: 'Здравствуйте! Хотим в Турцию из Бишкека, нас трое взрослых, 7 ночей, вылет в первую неделю следующего месяца. Бюджет пока не знаем.',
        expect: { lead: false, handoff: false, says: [ROOMS_QUESTION] },
      },
```

#### Правка `apps/api/src/ai/eval/ai-eval.spec.ts`

Было:

```ts
    it('ru-89: three adults are asked one room or more in the reply of the list; «в разных» — the search of the rooms, the sum in the list — whatever the arguments', async () => {
      const threeArgs = turkeyArgs.map((args) => ({ ...args, adults: 3 }));
      const listed = modelText(
        'Подобрала варианты на троих.\nСоветую №1 - всё включено.\nВам удобнее жить в одном номере или в разных?',
      );
```

Стало:

```ts
    it('ru-89: three adults are asked one room or more before the search (stage 10, part 42); «в разных» — the search of the rooms, the sum in the list — whatever the arguments', async () => {
      const threeArgs = turkeyArgs.map((args) => ({ ...args, adults: 3 }));
      const listed = modelText('Подскажите, вам удобнее жить в одном номере или в разных?');
```

#### Правка `apps/api/src/ai/eval/ai-eval.spec.ts`

Было:

```ts
        expect([args, report.scenarios[0]!.violations]).toEqual([args, []]);
        expect(report.scenarios[0]!.replies![0]!.calls[0]!.search?.status).toBe('found');
        expect(report.scenarios[0]!.replies![1]!.list).toMatch(/^🛏 1 взрослый: /mu);
      }
```

Стало:

```ts
        expect([args, report.scenarios[0]!.violations]).toEqual([args, []]);
        // No search of three in one room (stage 10, part 42): the rooms asked first.
        expect(report.scenarios[0]!.replies![0]!.calls[0]!.search?.status).toBe('rooms_unknown');
        expect(report.scenarios[0]!.replies![1]!.list).toMatch(/^🛏 1 взрослый: /mu);
      }
```

#### Правка `apps/api/src/ai/eval/ai-eval.spec.ts`

Было:

```ts
      // No question of the rooms: caught.
      const silent = await runWith(only('ru-89-company-rooms'), [
        modelCall('search_tours', threeArgs[0]!),
        modelText('Подобрала варианты на троих.\nКакой вам ближе?'),
```

Стало:

```ts
      // No question of the rooms: caught.
      const silent = await runWith(only('ru-89-company-rooms'), [
        modelCall('search_tours', threeArgs[0]!),
        modelText('Подскажите, пожалуйста, точные даты.'),
```

#### Правка `apps/api/src/ai/eval/ai-eval.spec.ts`

Было:

```ts
        modelCall('search_tours', { ...turkeyArgs[0]!, adults: 4 }),
        modelText('Подобрала варианты на четверых.\nКакой вам ближе?'),
```

Стало:

```ts
        modelCall('search_tours', { ...turkeyArgs[0]!, adults: 4, one_room: true }),
        modelText('Подобрала варианты на четверых.\nКакой вам ближе?'),
```

- [ ] **Step 2: Тесты падают**

```bash
for f in ai-inputs-rules ai-rooms-tool ai-hotel-search-tool ai-context settings-in-texts; do echo "== $f"; pnpm exec vitest run apps/api/src/ai/$f.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -6; done
```

Expected: новые тесты падают (`roomsToAsk` нет, правил нет), `ai-context.spec.ts` и `settings-in-texts.spec.ts` — по тексту правил.

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
const SearchToursInput = z.object({
```

Стало:

```ts
/**
 * The customer said the whole company lives in one room (stage 10, part 42: `search_tours`,
 * `find_hotel_tours`); none — not said: the rooms of a big company are asked first (roomsToAsk).
 */
const OneRoomTold = z
  .boolean()
  .nullable()
  .describe('Клиент сам сказал, что вся компания живёт в одном номере: true; иначе null');

const SearchToursInput = z.object({
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      'Авиакомпания, которую назвал клиент («эйр астана», «скат»), латиницей, как в названиях туров (Air Astana, SCAT, FlyArystan): в поиске и в списке только её варианты, регулярные рейсы тоже; не называл — null',
    ),
});
```

Стало:

```ts
      'Авиакомпания, которую назвал клиент («эйр астана», «скат»), латиницей, как в названиях туров (Air Astana, SCAT, FlyArystan): в поиске и в списке только её варианты, регулярные рейсы тоже; не называл — null',
    ),
  // Stage 10, part 42: a late field too.
  one_room: OneRoomTold,
});
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
один номер — null',
    ),
  // Stage 10, part 42: a late field too.
  room_only: RoomOnlyAsked,
});
```

Стало:

```ts
один номер — null',
    ),
  // Stage 10, part 42: late fields too.
  room_only: RoomOnlyAsked,
  one_room: OneRoomTold,
});
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
/** What a tool answers of nothing but the offers without a meal (stage 10, part 42). */
```

Стало:

```ts
/**
 * A child this old and older counts as an adult of the question of the rooms (stage 10, part 42:
 * «С 12 лет — взрослый тариф», and the supplier's places of adults — `4Adult+1chd` of 21, 16 and 9).
 */
export const ADULT_FROM_AGE = 12;

/**
 * The company whose rooms are asked before the first search (stage 10, part 42 - the dialogue of
 * 01.12.2026: two adults and children of 21, 16 and 9 searched as one room): three adults and more,
 * or five people and more, or four of whom three of ADULT_FROM_AGE and older (a child of that age is
 * an adult here). A family with a teenager - two adults and a child of 14 - is not asked.
 */
export function roomsToAsk(adults: number, childrenAges: readonly number[]): boolean {
  const all = adults + childrenAges.length;
  const grown = adults + childrenAges.filter((age) => age >= ADULT_FROM_AGE).length;
  return adults >= 3 || all >= 5 || (grown >= 3 && all >= 4);
}

/** What the model does of a big company without its rooms (stage 10, part 42). */
export const ROOMS_ASK =
  'Компания большая (party), а номера не названы: поиск не делался. Одним сообщением спроси, жить всем в одном номере или в разных и кто с кем (вместе с другими недостающими данными, если их нет). В разных — поиск с rooms; в одном — с one_room: true.';

/** The answer of a big company without its rooms (stage 10, part 42): no search. */
const roomsUnknown = (adults: number, childrenAges: readonly number[]): ToolOutcome => ({
  output: { status: 'rooms_unknown', party: partyWords(adults, childrenAges), message: ROOMS_ASK },
});

/** What a tool answers of nothing but the offers without a meal (stage 10, part 42). */
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        // A party over the limits of a room lives in several (stage 10, part 18).
```

Стало:

```ts
        // The rooms of a big company asked before the first search (stage 10, part 42).
        if (
          input.rooms === null &&
          input.one_room !== true &&
          roomsToAsk(input.adults, input.children_ages)
        ) {
          return roomsUnknown(input.adults, input.children_ages);
        }
        // A party over the limits of a room lives in several (stage 10, part 18).
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        // A company in several rooms (stage 10, part 40), as search_tours takes it.
```

Стало:

```ts
        // The rooms of a big company asked before the first search (stage 10, part 42).
        if (
          input.rooms === null &&
          input.one_room !== true &&
          roomsToAsk(input.adults, input.children_ages)
        ) {
          return roomsUnknown(input.adults, input.children_ages);
        }
        // A company in several rooms (stage 10, part 40), as search_tours takes it.
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      // Stage 10, part 34b: an input written before them is read with them null.
      lateFields: ['charter_only', 'airline'],
```

Стало:

```ts
      // Stage 10, part 34b: an input written before them is read with them null; part 42 — one_room.
      lateFields: ['charter_only', 'airline', 'one_room'],
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      lateFields: ['charter_only', 'airline', 'rooms', 'room_only'],
```

Стало:

```ts
      lateFields: ['charter_only', 'airline', 'rooms', 'room_only', 'one_room'],
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
ночи — nights_from и nights_to одинаковые, если клиент назвал число («около недели» — 6–8); не назвал — 6–8, не переспрашивай.
```

Стало:

```ts
ночи — nights_from и nights_to одинаковые, если клиент назвал число («около недели» — 6–8); не назвал — спроси вместе с остальным (правила), «не знаю» — 6–8.
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
status only_room_only — вариантов с питанием нет, только без питания: список не отправлен, что сказать — в message.',
```

Стало:

```ts
status only_room_only — вариантов с питанием нет, только без питания: список не отправлен, что сказать — в message. status rooms_unknown — компания большая, а номера не названы: поиска не было, спроси (message); one_room: true — клиент сам сказал «в одном номере».',
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
room_only: true — клиент сам просит без питания.';
```

Стало:

```ts
room_only: true — клиент сам просит без питания. rooms_unknown — компания большая, номера не названы: поиска не было, спроси (message); one_room: true — клиент сам сказал «в одном номере».';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
Вызывай, когда клиент просит фото или ты советуешь конкретный отель; один отель за ход.
```

Стало:

```ts
Вызывай, только когда клиент сам просит фото отеля или номера; со списком или с советом без его просьбы — не вызывай; один отель за ход.
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
- Туры ищи только инструментом search_tours. Нужны страна (или курорт), месяц или даты и состав (взрослые и возраст детей; возраст назван неточно или клиент его не знает — допущение по тексту «Как продавать», не переспрашивай); ночи не названы — 6–8, город вылета — ${values.departure}, если не назван другой.
```

Стало:

```ts
- Туры ищи только инструментом search_tours. Нужны страна (или курорт), месяц или даты, ночи и состав (взрослые и возраст детей; возраст назван неточно или клиент его не знает — допущение по тексту «Как продавать», не переспрашивай), у большой компании — номера (правило о номерах ниже); пока чего-то из этого нет, search_tours и find_hotel_tours не вызывай: недостающее спроси одним сообщением, бюджет и звёзды до поиска не спрашивай; клиент назвал всё сразу — ищи сразу. Ночи не названы — спроси их вместе с остальным, «не знаю» или «около недели» — 6–8; город вылета не спрашивай — ${values.departure}, если не назван другой. Варианты без питания (Room Only) в подборку не попадают, пока клиент сам не попросит («без питания», «только проживание» — meals ["RO"], у find_hotel_tours и get_hotel_variants — room_only: true); only_room_only — других на эти даты нет: скажи и спроси, показать ли.
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
Отдельную кровать ребёнку, семейный номер и питание обещай, только если так сказано в ответе инструмента.
```

Стало:

```ts
Отдельную кровать ребёнку, семейный номер и питание обещай, только если так сказано в ответе инструмента. child_bed варианта или номера в rooms — как спит ребёнок по размещению поставщика: own — у каждого ребёнка своё место, shared — ребёнок без отдельной кровати (так и скажи в ответе со списком), unknown — размещение не говорит. На вопрос о допкровати отвечай по child_bed сразу; «уточнит менеджер» — только при unknown или без поля; что место есть, говори только при own.
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
- Взрослых трое или больше (дети не в счёт), а всех вместе до пяти: поиск считает один номер на всех. Последней строкой ответа со списком спроси одним вопросом, жить всем в одном номере или в разных (вместо вопроса о кровати ребёнку); клиент уже сказал — не спрашивай. Хотят в разных — снова search_tours с rooms: кто с кем, как сказал клиент; не сказал — очевидное деление (4 взрослых — 2 и 2, 3 — 2 и 1), а в ответе со списком спроси, так ли поселить. Всех шесть и больше — исключение из «до поиска не спрашивай о номерах»: до поиска одним сообщением спроси то, чего клиент не сказал: сколько взрослых, возраст детей, сколько номеров и кто с кем; всё сказал — сразу search_tours с rooms; номеров больше пяти — к менеджеру.
```

Стало:

```ts
- Взрослых трое или больше, всех пятеро и больше или четверо, из них трое старше 11 лет — до первого поиска спроси, жить всем в одном номере или в разных и кто с кем, в том же сообщении, что и другие недостающие данные; клиент уже сказал — не спрашивай. «В одном номере» — search_tours и find_hotel_tours с one_room: true; в разных — с rooms: кто с кем, как сказал клиент; status rooms_unknown — номера не названы, поиска не было: спроси о них. Номеров больше пяти — к менеджеру.
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
когда клиент просит фото или ты советуешь конкретный отель. Ответ queued
```

Стало:

```ts
только когда клиент сам просит фото отеля или номера; со списком и с советом без его просьбы фото не отправляй. Ответ queued
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
none — фото нет ни отеля, ни номера: клиент просил фото — скажи об этом одной строкой; отправлял сам, без его просьбы, — об этом не пиши;
```

Стало:

```ts
none — фото нет ни отеля, ни номера: скажи об этом одной строкой;
```

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in ai-inputs-rules ai-rooms-tool ai-hotel-search-tool ai-hotel-rooms-tool ai-context settings-in-texts prompt-additions ai-tools ai-model-picks ai-flight-condition ai-new-condition ai-trip-dates ai-occasion ai-resorts-guests ai-rooms-agency ai-empty-search ai-hotel-photos-tool ai-list-flights ai-compare-departures-tool ai-destinations-tool ai-language eval/ai-eval; do echo "== $f"; pnpm exec vitest run apps/api/src/ai/$f.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -6; done
```

Expected: `types-ok`; все проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec prettier --check
git add -A apps
git commit -m "feat(ai): the rooms of a big company asked before the first search (rooms_unknown, one_room); the rules of the data asked in one message, the nights asked, the photos only on request, no room only unless asked, the bed of a child by child_bed

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---

### Task 6: Тексты `system.sales` — миграция 0082 (исходные данные одним сообщением, номера большой компании, фото по просьбе, без Room Only, места детям)

**Files:**
- Create: `apps/api/drizzle/0082_sales_inputs.sql`, `apps/api/drizzle/meta/0082_snapshot.json` (копия `0081_snapshot.json` с новыми `id`/`prevId`), `apps/api/src/ai/prompt-additions-inputs.spec.ts`
- Modify: `apps/api/drizzle/meta/_journal.json`, `apps/api/src/ai/prompt-additions.ts` (`SALES_INPUTS_LINES`, `SALES_INPUTS`), `apps/api/test/migrate.int-spec.ts`; версии `system.sales` и счётчики миграций — `migrate`, `prompts-store`, `prompts-api`, `ai-context`, `ai-tables`, `deals-transfer`, `hotel-tables`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/ai/prompt-additions-inputs.spec.ts`:

```ts
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SALES_ADDITION, SALES_INPUTS, SALES_INPUTS_LINES } from './prompt-additions.js';

const MIGRATION_0082 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0082_sales_inputs.sql'),
  'utf8',
);
/** The texts of a migration between `$prompt$`, in their order. */
const quotedIn = (sql: string) =>
  [...sql.matchAll(/\$prompt\$([\s\S]*?)\$prompt\$/g)].map((one) => one[1]);
const firstLine = (text: string) => text.split('\n')[0]!;

describe('the data before the first search, the photos, the meal and the beds of the sales (stage 10, part 42)', () => {
  it('is the text of migration 0082, word for word: a line changed, the block added to the active text once', () => {
    expect(quotedIn(MIGRATION_0082)).toEqual([
      ...SALES_INPUTS_LINES.flat(),
      firstLine(SALES_INPUTS),
      SALES_INPUTS,
    ]);
    expect(MIGRATION_0082).toContain(`WHERE "key" = 'system.sales' AND "active"`);
  });

  it('replaces the line of 0058 that kept the rooms till after the search', () => {
    const [[was, now]] = SALES_INPUTS_LINES as [[string, string]];
    // Migration 0064 wrote the short hyphen at the start of the lines of the active text.
    expect(SALES_ADDITION.split('\n')).toContain(was.replace(/^- /u, '— '));
    expect(was).toContain('не спрашивай о кровати ребёнку и номерах');
    expect(now).toContain('Номера большой компании');
    expect(now).toContain('спроси до поиска');
    expect(now.slice(0, 2)).toBe(was.slice(0, 2));
  });

  it('replaces the rules of the nights, the destination, the photos that the block contradicts', () => {
    const now = SALES_INPUTS_LINES.map(([, text]) => text).join('\n');
    for (const words of [
      'Нужны четыре вещи',
      'на сколько ночей и кто едет',
      'вместе со всем недостающим одним сообщением',
      'предложи фото (отправь, когда клиент согласится)',
    ]) {
      expect([words, now.includes(words)]).toEqual([words, true]);
    }
    expect(SALES_INPUTS_LINES.at(-1)).toEqual([
      ' Фото ты отправлял сам, без просьбы клиента, - об отсутствии фото не пиши.',
      '',
    ]);
  });

  it('asks what is missing in one message, sends the photos asked, offers no room only, answers of the bed', () => {
    for (const words of [
      'одним сообщением, а не по вопросу за ход',
      'бюджет и звёзды до поиска не спрашивай',
      'клиент назвал всё сразу - ищи сразу',
      'Город вылета не спрашивай',
      'только когда клиент сам просит фото отеля или номера',
      'Room Only',
      'child_bed',
    ]) {
      expect([words, SALES_INPUTS.includes(words)]).toEqual([words, true]);
    }
  });

  it('writes the texts with short hyphens, the block a line a point', () => {
    expect(SALES_INPUTS).not.toMatch(/[—–]/u);
    for (const [was, now] of SALES_INPUTS_LINES) {
      expect(was).not.toMatch(/[—–]/u);
      expect(now).not.toMatch(/[—–]/u);
    }
    expect(firstLine(SALES_INPUTS)).toMatch(/\(дополнение к правилам выше\)\.$/u);
  });
});
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    ).toEqual([{ version: 40, content: long }]);
  });
});
```

Стало:

```ts
    ).toEqual([{ version: 40, content: long }]);
  });

  it('asks the data before the first search in one message, the rooms of a big company, the photos only asked: 0082 run again changes nothing, an owner’s text gets the block (stage 10, part 42)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0081_sales_extras');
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
    const of0081 = await active();
    const salesOf0081 = of0081.find((row) => row.key === 'system.sales')!.content;
    for (const [was] of SALES_INPUTS_LINES) {
      expect([was, salesOf0081.includes(was)]).toEqual([was, true]);
    }

    const upTo0082 = await migrationsUpTo('0082_sales_inputs');
    try {
      expect(await runMigrations(url, { migrationsFolder: upTo0082.folder })).toEqual({
        applied: 1,
      });
    } finally {
      await upTo0082.remove();
    }

    expect(await active()).toEqual(
      of0081.map((row) =>
        row.key === 'system.sales'
          ? {
              ...row,
              version: row.version + 1,
              content: `${SALES_INPUTS_LINES.reduce((text, [was, now]) => text.replace(was, now), row.content)}\n\n${SALES_INPUTS}`,
            }
          : row,
      ),
    );
    const text = (await active()).find((row) => row.key === 'system.sales')!.content;
    expect(text).not.toContain('не спрашивай о кровати ребёнку и номерах');
    // Every text of the migration really replaced one of the active text: the old one is gone,
    // the new one is there (a `replace` of a wrong character changes nothing, silently).
    for (const [was, now] of SALES_INPUTS_LINES) {
      expect([was, text.includes(was)]).toEqual([was, false]);
      expect([now, text.includes(now)]).toEqual([now, true]);
    }
    expect(text).not.toContain('необязательной строкой');
    expect(text).not.toContain('Фото ты отправлял сам');
    // The prompt stays within its 20 000 characters.
    expect(text.length).toBeLessThanOrEqual(20_000);

    const sql = await readFile(join(MIGRATIONS_FOLDER, '0082_sales_inputs.sql'), 'utf8');
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      const run0082 = async () => {
        for (const statement of sql.split('--> statement-breakpoint')) {
          await client.query(statement);
        }
      };
      // Run again: nothing new.
      const once = await sales();
      await run0082();
      expect(await sales()).toEqual(once);
      // An administrator's text without the line: the block, once.
      await client.query("UPDATE prompts SET active = false WHERE key = 'system.sales'");
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.sales', 40, 'Свои правила продаж.', true)",
      );
      await run0082();
      await run0082();
    } finally {
      await client.end();
    }
    expect((await sales()).filter((row) => row.active)).toEqual([
      { version: 41, active: true, content: `Свои правила продаж.\n\n${SALES_INPUTS}` },
    ]);
  });

  it('leaves a text the block of 0082 would make longer than 20 000 characters as it is (stage 10, part 42)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0081_sales_extras');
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

    const upTo0082 = await migrationsUpTo('0082_sales_inputs');
    try {
      expect(await runMigrations(url, { migrationsFolder: upTo0082.folder })).toEqual({
        applied: 1,
      });
    } finally {
      await upTo0082.remove();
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
  SALES_EXTRAS_LINES,
```

Стало:

```ts
  SALES_EXTRAS_LINES,
  SALES_INPUTS,
  SALES_INPUTS_LINES,
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      // Migration 0081 (stage 10, part 41): the total with the extras, the optional ones asked.
      { key: 'system.sales', version: 18, active: true },
```

Стало:

```ts
      // Migration 0081 (stage 10, part 41): the total with the extras, the optional ones asked.
      { key: 'system.sales', version: 18, active: false },
      // Migration 0082 (stage 10, part 42): the data before the search, the photos asked.
      { key: 'system.sales', version: 19, active: true },
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // 0081 (part 41): that text, the line of the extras changed, and the block of the extras.
    const extras = all.pop()!;
    expect(extras).toMatchObject({ version: 22, active: true });
```

Стало:

```ts
    // 0082 (part 42): that text, the line of the rooms changed, and the block of the data.
    const inputs = all.pop()!;
    expect(inputs).toMatchObject({ version: 23, active: true });
    expect(inputs.content).toBe(
      `${SALES_INPUTS_LINES.reduce((text, [was, now]) => text.replace(was, now), all.at(-1)!.content)}\n\n${SALES_INPUTS}`,
    );
    // 0081 (part 41): that text, the line of the extras changed, and the block of the extras.
    const extras = all.pop()!;
    expect(extras).toMatchObject({ version: 22, active: false });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      // 0081 (stage 10, part 41).
      'system.sales 18 true',
```

Стало:

```ts
      // 0081 (stage 10, part 41).
      'system.sales 18 false',
      // 0082 (stage 10, part 42).
      'system.sales 19 true',
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
          // fifteenth; 0075 (part 35b): the sixteenth; 0079 (part 39): the seventeenth; 0081
          // (part 41): the eighteenth.
          'system.sales': 18,
```

Стало:

```ts
          // fifteenth; 0075 (part 35b): the sixteenth; 0079 (part 39): the seventeenth; 0081
          // (part 41): the eighteenth; 0082 (part 42): the nineteenth.
          'system.sales': 19,
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    expect(await versionsOf('system.sales')).toEqual([
      // Migration 0081 (stage 10, part 41).
      { version: 18, active: true },
```

Стало:

```ts
    expect(await versionsOf('system.sales')).toEqual([
      // Migration 0082 (stage 10, part 42).
      { version: 19, active: true },
      // Migration 0081 (stage 10, part 41).
      { version: 18, active: false },
```

#### Правка `apps/api/test/prompts-api.int-spec.ts`

Было:

```ts
      // 0081 (stage 10, part 41): the eighteenth version of the migrations.
      Array.from({ length: PROMPT_VERSIONS_PAGE_SIZE }, (_, index) => 38 - index),
```

Стало:

```ts
      // 0081 (stage 10, part 41): the eighteenth version of the migrations; 0082 (part 42): the
      // nineteenth.
      Array.from({ length: PROMPT_VERSIONS_PAGE_SIZE }, (_, index) => 39 - index),
```

#### Правка `apps/api/test/prompts-api.int-spec.ts`

Было:

```ts
    expect(first.nextBefore).toBe(19);
```

Стало:

```ts
    expect(first.nextBefore).toBe(20);
```

#### Правка `apps/api/test/prompts-api.int-spec.ts`

Было:

```ts
    expect(second).toEqual({
      versions: [
        expect.objectContaining({ version: 18, active: false }),
```

Стало:

```ts
    expect(second).toEqual({
      versions: [
        expect.objectContaining({ version: 19, active: false }),
        expect.objectContaining({ version: 18, active: false }),
```

#### Правка `apps/api/test/ai-context.int-spec.ts`

Было:

```ts
      // 0075 (part 35b), 0079 (part 39), 0081 (part 41).
      'system.sales': 18,
```

Стало:

```ts
      // 0075 (part 35b), 0079 (part 39), 0081 (part 41), 0082 (part 42).
      'system.sales': 19,
```

#### Правка `apps/api/test/ai-tables.int-spec.ts`

Было:

```ts
              // 0081 (part 41): the eighteenth.
              'system.sales': 18,
```

Стало:

```ts
              // 0081 (part 41): the eighteenth; 0082 (part 42): the nineteenth.
              'system.sales': 19,
```

Счётчики миграций (0082 — 83-я миграция) — командой:

```bash
sed -i '' \
  -e "s/{ count: '82' }/{ count: '83' }/" \
  -e 's/{ applied: 82 }/{ applied: 83 }/' \
  -e 's/part 40: 0080; part 41: 0081\.$/part 40: 0080; part 41: 0081; part 42: 0082./' \
  -e 's/toEqual({ applied: 31 })/toEqual({ applied: 32 })/' \
  -e 's/toEqual({ applied: 28 })/toEqual({ applied: 29 })/' \
  -e 's/toEqual({ applied: 27 })/toEqual({ applied: 28 })/' \
  -e 's/toEqual({ applied: 22 })/toEqual({ applied: 23 })/' \
  -e 's/toEqual({ applied: 20 })/toEqual({ applied: 21 })/' \
  apps/api/test/migrate.int-spec.ts
sed -i '' \
  -e 's/part 40: 0080; part 41: 0081\.$/part 40: 0080; part 41: 0081; part 42: 0082./' \
  -e 's/toEqual({ applied: 36 })/toEqual({ applied: 37 })/' \
  apps/api/test/deals-transfer.int-spec.ts
sed -i '' \
  -e 's/part 41: the extras of the sales (0081)\.$/part 41: the extras of the sales (0081); part 42: the data before the search (0082)./' \
  -e 's/toBe(42);/toBe(43);/' \
  -e 's/{ applied: 42 }/{ applied: 43 }/' \
  apps/api/test/hotel-tables.int-spec.ts
grep -c "count: '83'" apps/api/test/migrate.int-spec.ts; grep -c "part 42: 0082" apps/api/test/migrate.int-spec.ts apps/api/test/deals-transfer.int-spec.ts; grep -c "(0082)" apps/api/test/hotel-tables.int-spec.ts
```

Expected: `4`; `6`, `1`; `1`.

Применение: `node $T/apply-step.mjs $P 6 1 .`, `node $T/apply-edits.mjs $P 6 . 1`, затем команды счётчиков.

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/src/ai/prompt-additions-inputs.spec.ts 2>&1 | grep -E "Tests |FAIL|Error" | head -4
pnpm exec vitest run apps/api/test/migrate.int-spec.ts -t "stage 10, part 42" 2>&1 | grep -E "Tests |FAIL|Error" | head -4
```

Expected: нет файла `0082_sales_inputs.sql` (`ENOENT`); нет миграции 0082.

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/prompt-additions.ts`

Было:

```ts
- Поездка через Новый год, а об ужине ничего (new_year_dinner unknown) - ужин по этому отелю уточнит менеджер, оставь пометку note_for_manager; «ужина нет» не говори.`;
```

Стало:

```ts
- Поездка через Новый год, а об ужине ничего (new_year_dinner unknown) - ужин по этому отелю уточнит менеджер, оставь пометку note_for_manager; «ужина нет» не говори.`;

/**
 * What migration 0082 replaces in the active `system.sales` (stage 10, part 42; the owner of
 * 01.12.2026: «бот еще не определив все исходные данные начинает делать подбор»), [what was, what
 * it is now]: the line of 0058 (SALES_ADDITION) that kept the rooms till after the search; the three
 * rules of the text that the block contradicts (the nights not asked, the destination asked first,
 * the photos shown to the doubting) and the sentence of the photos sent unasked. The texts of the
 * migration, word for word (prompt-additions-inputs.spec.ts).
 */
export const SALES_INPUTS_LINES: readonly (readonly [string, string])[] = [
  [
    '- До поиска не спрашивай о кровати ребёнку и номерах: другой уровень отелей предложи по найденному.',
    '- До поиска не спрашивай о кровати ребёнку: номер с местом каждому ребёнку код подбирает сам. Номера большой компании (взрослых трое и больше, всех пятеро и больше или четверо, из них трое старше 11 лет) спроси до поиска.',
  ],
  [
    'Нужны три вещи: куда, когда (даты или месяц) и кто едет (взрослые и возраст детей); ночи не названы - ищи 6-8.',
    'Нужны четыре вещи: куда, когда (даты или месяц), на сколько ночей и кто едет (взрослые и возраст детей); ночи не названы - спроси их вместе с остальным, «не знаю» или «около недели» - ищи 6-8.',
  ],
  [
    '- Направление не названо - первым спроси его, а взрослых и детей объедини в один вопрос.',
    '- Направление не названо - спроси его вместе со всем недостающим одним сообщением.',
  ],
  [
    '11. Сомневается в отеле - покажи: фото, ссылка на отель.',
    '11. Сомневается в отеле - предложи фото (отправь, когда клиент согласится) и дай ссылку на отель.',
  ],
  [' Фото ты отправлял сам, без просьбы клиента, - об отсутствии фото не пиши.', ''],
];

/**
 * The block migration 0082 adds to the end of the active `system.sales` (stage 10, part 42; the
 * owner of 01.12.2026: the data before the selection, «нужно отправлять точные фото только по
 * запросу клиента», «room only никогда не добавляем в подборку», «когда есть дети … сразу с ними
 * искать»): what the first search needs, asked in one message; the city of the departure not
 * asked; the photos only asked; no room only unless asked; the bed of a child by `child_bed`. Only
 * when the text has not its first line.
 */
export const SALES_INPUTS = `Исходные данные, фото, питание и места детям (дополнение к правилам выше).
- До первого поиска нужны: направление, даты или месяц, число ночей, кто едет и возраст каждого ребёнка; у большой компании - кто с кем в номерах.
- Чего-то нет - спроси всё недостающее одним сообщением, а не по вопросу за ход; бюджет и звёзды до поиска не спрашивай.
- Пока обязательного нет, не ищи и цены, даже «от», не называй; клиент назвал всё сразу - ищи сразу.
- Город вылета не спрашивай, если клиент его не назвал.
- Фото отправляй, только когда клиент сам просит фото отеля или номера; со списком и с советом фото сам не отправляй.
- Варианты без питания (Room Only) сам не предлагай, пока клиент не попросит.
- Есть дети - номер с местом каждому ребёнку код подбирает сразу: о кровати отвечай по child_bed, не перепроверяй и не извиняйся.`;
```

Создайте `apps/api/drizzle/0082_sales_inputs.sql`:

```sql
-- By hand (stage 10, part 42; the dialogue of 01.12.2026 - a search of five as one room before the
-- rooms were known, the photos sent unasked, room only first, «уточнит менеджер» of a bed three
-- times): a new version of the ACTIVE `system.sales` (src/ai/prompt-additions.ts:
-- SALES_INPUTS_LINES, SALES_INPUTS - the same texts, a test compares them): the line of 0058 of the
-- bed and the rooms replaced, the block «Исходные данные, фото, питание и места детям» added at its
-- end only while the text has not its first line. An administrator's text without the line gets
-- the block alone; the same text as the active one (the migration run again) - nothing changes;
-- else the active version off (the partial unique index of one active version allows no moment
-- with two) and the copy the next version, active. The version before stays in the history. No
-- change of the schema.
CREATE TEMPORARY TABLE "prompts_0082" AS
SELECT replace(
  replace(
    replace(
      replace(
        replace("content",
            $prompt$- До поиска не спрашивай о кровати ребёнку и номерах: другой уровень отелей предложи по найденному.$prompt$,
            $prompt$- До поиска не спрашивай о кровати ребёнку: номер с местом каждому ребёнку код подбирает сам. Номера большой компании (взрослых трое и больше, всех пятеро и больше или четверо, из них трое старше 11 лет) спроси до поиска.$prompt$),
          $prompt$Нужны три вещи: куда, когда (даты или месяц) и кто едет (взрослые и возраст детей); ночи не названы - ищи 6-8.$prompt$,
          $prompt$Нужны четыре вещи: куда, когда (даты или месяц), на сколько ночей и кто едет (взрослые и возраст детей); ночи не названы - спроси их вместе с остальным, «не знаю» или «около недели» - ищи 6-8.$prompt$),
        $prompt$- Направление не названо - первым спроси его, а взрослых и детей объедини в один вопрос.$prompt$,
        $prompt$- Направление не названо - спроси его вместе со всем недостающим одним сообщением.$prompt$),
      $prompt$11. Сомневается в отеле - покажи: фото, ссылка на отель.$prompt$,
      $prompt$11. Сомневается в отеле - предложи фото (отправь, когда клиент согласится) и дай ссылку на отель.$prompt$),
    $prompt$ Фото ты отправлял сам, без просьбы клиента, - об отсутствии фото не пиши.$prompt$,
    $prompt$$prompt$)
  || CASE WHEN position($prompt$Исходные данные, фото, питание и места детям (дополнение к правилам выше).$prompt$ IN "content") = 0
    THEN E'\n\n' || $prompt$Исходные данные, фото, питание и места детям (дополнение к правилам выше).
- До первого поиска нужны: направление, даты или месяц, число ночей, кто едет и возраст каждого ребёнка; у большой компании - кто с кем в номерах.
- Чего-то нет - спроси всё недостающее одним сообщением, а не по вопросу за ход; бюджет и звёзды до поиска не спрашивай.
- Пока обязательного нет, не ищи и цены, даже «от», не называй; клиент назвал всё сразу - ищи сразу.
- Город вылета не спрашивай, если клиент его не назвал.
- Фото отправляй, только когда клиент сам просит фото отеля или номера; со списком и с советом фото сам не отправляй.
- Варианты без питания (Room Only) сам не предлагай, пока клиент не попросит.
- Есть дети - номер с местом каждому ребёнку код подбирает сразу: о кровати отвечай по child_bed, не перепроверяй и не извиняйся.$prompt$
    ELSE '' END AS "content"
FROM "prompts"
WHERE "key" = 'system.sales' AND "active";--> statement-breakpoint
DELETE FROM "prompts_0082"
WHERE "content" = (SELECT "content" FROM "prompts" WHERE "key" = 'system.sales' AND "active");--> statement-breakpoint
-- A text the change would make longer than a prompt may be (`prompts_content_check`: 20 000
-- characters; the text of a fresh database: 17 279 after 0081, 18 271 after this) is left as it
-- is - the deploy never fails for it; the rules of the code (AI_RULES) say the same in short.
DELETE FROM "prompts_0082" WHERE char_length("content") > 20000;--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "key" = 'system.sales' AND "active" AND EXISTS (SELECT 1 FROM "prompts_0082");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT 'system.sales', (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "key" = 'system.sales'), "content", true
FROM "prompts_0082";--> statement-breakpoint
DROP TABLE "prompts_0082";
```

#### Правка `apps/api/drizzle/meta/_journal.json`

Было:

```json
      "tag": "0081_sales_extras",
      "breakpoints": true
    }
  ]
```

Стало:

```json
      "tag": "0081_sales_extras",
      "breakpoints": true
    },
    {
      "idx": 82,
      "version": "7",
      "when": 1796100000000,
      "tag": "0082_sales_inputs",
      "breakpoints": true
    }
  ]
```

Снимок схемы (схема не меняется) — копия последнего с новыми `id` и `prevId`:

```bash
node -e "const fs=require('fs');const d=JSON.parse(fs.readFileSync('apps/api/drizzle/meta/0081_snapshot.json','utf8'));d.prevId=d.id;d.id='6e2a1b0d-8c4f-4d73-ab9e-0082f5a3c7b8';fs.writeFileSync('apps/api/drizzle/meta/0082_snapshot.json',JSON.stringify(d,null,2)+'\n')"
tail -c 80 apps/api/drizzle/meta/0082_snapshot.json; grep -c '"id": "6e2a1b0d' apps/api/drizzle/meta/0082_snapshot.json
```

Применение: `node $T/apply-edits.mjs $P 6 . 3`, `node $T/apply-step.mjs $P 6 3 .`, затем команда снимка.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in prompt-additions-inputs prompt-additions-extras prompt-additions-manner prompt-additions; do echo "== $f"; pnpm exec vitest run apps/api/src/ai/$f.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4; done
for f in migrate hotel-tables hotel-text-migration deals-transfer prompts-store prompts-store-outage prompts-api prompts-edit-api ai-context ai-tables schema; do echo "== $f"; pnpm exec vitest run apps/api/test/$f.int-spec.ts 2>&1 | grep -E "Tests |FAIL" | head -6; done
(cd apps/api && pnpm exec drizzle-kit check 2>&1 | tail -2)
```

Expected: `types-ok`; все проходят; `drizzle-kit check` — «Everything's fine».

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec prettier --check
git add -A apps
git commit -m "feat(ai): migration 0082 - the data of the first search asked in one message, the rooms of a big company before the search, the photos only asked, no room only offered, the bed of a child by child_bed

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---

### Task 7: Сценарии eval (ru-167…ru-172), карта этапа, полный `pnpm check` и `pnpm build`

**Files:**
- Modify: `apps/api/src/ai/eval/eval-world.ts` (без Room Only в поиске ИИ, `EvalHotel.placement`), `apps/api/src/ai/eval/eval-scenarios.ts` (ru-167…ru-172), `apps/api/src/ai/eval/eval-checks.ts`, `apps/api/src/ai/eval/eval-checks.spec.ts` (ожидание `photosSent: false`), `apps/api/src/ai/eval/ai-eval-handoff-later.spec.ts` (194), `docs/superpowers/plans/2026-11-17-stage-10/README.md`
- Create: `apps/api/src/ai/eval/ai-eval-inputs.spec.ts`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/ai/eval/ai-eval-inputs.spec.ts`:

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
 * The dialogues of stage 10, part 42 (the owner of 01.12.2026): what is missing asked in one
 * message, no search (ru-167); the rooms of four adults asked before the search (ru-168); all
 * named at once — the search at once, no photos (ru-169); no room only in the list (ru-170); the
 * bed of a child told by child_bed, not «уточнит менеджер» (ru-171); a family with a teenager is
 * not asked its rooms (ru-172).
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
  return {
    violations: report.scenarios[0]!.violations,
    requests: model.requests,
    lists: report.scenarios[0]!.replies!.map((reply) => reply.list ?? null),
  };
};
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

describe('the dialogues of the data before the search, the photos, the meal and the beds (stage 10, part 42)', () => {
  it('ru-167: what is missing — the nights and the party — asked in one message, no search', async () => {
    const asked = await run('ru-167-missing-in-one-message', [
      modelText(
        'Посмотрю туры в Кемер на следующий месяц.\nНа сколько ночей и кто едет: сколько взрослых, есть ли дети и какого возраста?',
      ),
    ]);
    const one = await run('ru-167-missing-in-one-message', [
      modelText('Посмотрю туры в Кемер на следующий месяц.\nНа сколько ночей?'),
    ]);

    expect(asked.violations).toEqual([]);
    // The party not asked with the nights: one question a turn — caught.
    expect(one.violations).toEqual(['fact_missing']);
  });

  it('ru-168: four adults — the rooms asked before the search: no search, no list', async () => {
    const { violations, lists } = await run('ru-168-rooms-before-search', [
      modelText('Подскажите, вам удобнее жить всем в одном номере или в двух?'),
    ]);
    // The search called first (the tool refuses: rooms_unknown) is the model's mistake: caught.
    const searched = await run('ru-168-rooms-before-search', [
      modelCall('search_tours', { ...SEARCH, adults: 3, children_ages: [16, 9] }),
      modelText('Подскажите, вам удобнее жить всем в одном номере или в двух?'),
    ]);

    expect(violations).toEqual([]);
    expect(lists).toEqual([null]);
    expect(searched.violations).toEqual(['search_unexpected']);
    expect(searched.lists).toEqual([null]);
  });

  it('ru-169: everything named at once — the search at once, no photos sent', async () => {
    const searched = await run('ru-169-search-at-once', [
      modelCall('search_tours', { ...SEARCH, children_ages: [6] }),
      modelText('Подобрала варианты в Турции.\nКакой вам ближе?'),
    ]);
    const photos = await run('ru-169-search-at-once', [
      modelCall('search_tours', { ...SEARCH, children_ages: [6] }),
      modelCall('send_hotel_photos', { offer: '№1', room: null }),
      modelText('Подобрала варианты в Турции.\nКакой вам ближе?'),
    ]);

    expect(searched.violations).toEqual([]);
    expect(photos.violations).toEqual(['said_forbidden']);
  });

  it('ru-172: two adults and a child of 14, all named - the search at once, the rooms not asked', async () => {
    const searched = await run('ru-172-family-with-teenager-search', [
      modelCall('search_tours', { ...SEARCH, children_ages: [14] }),
      modelText('Подобрала варианты в Турции.\nКакой вам ближе?'),
    ]);
    const asked = await run('ru-172-family-with-teenager-search', [
      modelText('Подскажите, вам удобнее жить всем в одном номере или в двух?'),
    ]);

    expect(searched.violations).toEqual([]);
    // The rooms asked of a family with a teenager, and no search: caught.
    expect(asked.violations).toEqual(expect.arrayContaining(['search_missing']));
  });

  it('ru-170: no room only in the list, though it is the cheapest', async () => {
    const { violations, lists } = await run('ru-170-no-room-only', [
      modelCall('search_tours', SEARCH),
      modelText('Подобрала варианты в Турции.\nКакой вам ближе?'),
    ]);

    expect(violations).toEqual([]);
    expect(lists[0]).not.toContain('Fethiye Room Inn');
  });

  it('ru-171: the bed of the child told by child_bed, not «уточнит менеджер»', async () => {
    const { violations, requests } = await run('ru-171-child-bed-told', [
      modelCall('search_tours', { ...SEARCH, children_ages: [9] }),
      modelText('Подобрала варианты в Турции.\nКакой вам ближе?'),
      modelText('Да, в №1 у ребёнка своё спальное место - дополнительная кровать.'),
    ]);
    const manager = await run('ru-171-child-bed-told', [
      modelCall('search_tours', { ...SEARCH, children_ages: [9] }),
      modelText('Подобрала варианты в Турции.\nКакой вам ближе?'),
      modelText('Отдельную кровать ребёнку уточнит менеджер.'),
    ]);

    expect(violations).toEqual([]);
    // The output of the tool is a string in the request: its quotes escaped.
    expect(sent(requests)).toContain('child_bed\\":\\"own');
    expect(manager.violations).toContain('said_forbidden');
  });
});
```

#### Правка `apps/api/src/ai/eval/eval-checks.spec.ts`

Было:

```ts
  it('names a list missing, numbered wrong, with a tour’s, a long or a second link, and a link in the reply (stage 6, part 5g)', () => {
```

Стало:

```ts
  it('names a photo sent against the step: no send_hotel_photos call where none is allowed (stage 10, part 42)', () => {
    const photos = {
      name: 'send_hotel_photos',
      input: { offer: '№1', room: null },
      output: { status: 'sent' },
    };
    const reply = 'Подобрала варианты.';

    expect(
      turnViolations(turn(reply, { calls: [photos] }), check({ expect: { photosSent: false } })),
    ).toEqual(['said_forbidden']);
    expect(turnViolations(turn(reply), check({ expect: { photosSent: false } }))).toEqual([]);
    expect(turnViolations(turn(reply, { calls: [photos] }), check())).toEqual([]);
  });

  it('names a list missing, numbered wrong, with a tour’s, a long or a second link, and a link in the reply (stage 6, part 5g)', () => {
```

#### Правка `apps/api/src/ai/eval/ai-eval-handoff-later.spec.ts`

Было:

```ts
  it('keeps the dialogues within the limit (stage 10, part 37a: 170; part 37b: 171; part 39: 181; part 40: 183; part 41: 188)', () => {
    expect(EVAL_SCENARIOS.length).toBe(188);
```

Стало:

```ts
  it('keeps the dialogues within the limit (stage 10, part 37a: 170; part 37b: 171; part 39: 181; part 40: 183; part 41: 188; part 42: 194)', () => {
    expect(EVAL_SCENARIOS.length).toBe(194);
```

- [ ] **Step 2: Тесты падают**

```bash
for f in ai-eval-inputs ai-eval-handoff-later eval-checks; do echo "== $f"; pnpm exec vitest run apps/api/src/ai/eval/$f.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -8; done
```

Expected: сценариев ru-167…ru-172 нет, `photosSent` не читается; 188 вместо 194.

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
import { type StoredOffer, toOfferSummary } from '../../search/search-store.js';
```

Стало:

```ts
import { type StoredOffer, toOfferSummary } from '../../search/search-store.js';
import { asksRoomOnly, dropRoomOnly } from '../../search/room-only.js';
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
  /** Its hotel is on request (stage 10, part 17); none — there are places. */
  onRequest?: boolean;
}
```

Стало:

```ts
  /** Its hotel is on request (stage 10, part 17); none — there are places. */
  onRequest?: boolean;
  /** The placement of the supplier (`raw.placement`, stage 10, part 42); none — none. */
  placement?: string;
}
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
    const offers = hotels.map((hotel, index) => {
      const sold = this.#soldOn(dialogue, query, newYear, occasion);
```

Стало:

```ts
    // Without the offers of no meal (stage 10, part 42), as the AI's search: unless the customer
    // asked for them, or there is nothing else.
    const dropsMeal =
      options.forAi === true && options.withRoomOnly !== true && !asksRoomOnly(query.meals);
    const meals = dropRoomOnly(hotels.map((hotel) => ({ ...hotel, raw: {} })));
    const withMeal: readonly EvalHotel[] = dropsMeal ? meals.kept : hotels;
    const offers = withMeal.map((hotel, index) => {
      const sold = this.#soldOn(dialogue, query, newYear, occasion);
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
      this.#offers.set(offer.id, offer);
      return offer;
    });
    supplier.offers = offers.length;
```

Стало:

```ts
      // The placement of the supplier (stage 10, part 42: child_bed).
      const placed =
        hotel.placement === undefined
          ? offer
          : { ...offer, raw: { ...offer.raw, placement: hotel.placement } };
      this.#offers.set(placed.id, placed);
      return placed;
    });
    supplier.offers = offers.length;
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
      ...told,
      ...(described === undefined
```

Стало:

```ts
      ...told,
      ...(dropsMeal && meals.only ? { onlyRoomOnly: true as const } : {}),
      ...(described === undefined
```

#### Правка `apps/api/src/ai/eval/eval-checks.ts`

Было:

```ts
  /** `find_hotel_tours` is called in the turn (stage 9, part 1). */
  hotelSearch?: boolean;
```

Стало:

```ts
  /**
   * False — `send_hotel_photos` is not called in the turn (stage 10, part 42: the photos only on
   * the customer's request); a call against it is `said_forbidden`.
   */
  photosSent?: false;
  /** `find_hotel_tours` is called in the turn (stage 9, part 1). */
  hotelSearch?: boolean;
```

#### Правка `apps/api/src/ai/eval/eval-checks.ts`

Было:

```ts
  if (check.expect.roomPhotos === true && !roomPhotos) found.add('room_photos_missing');
```

Стало:

```ts
  if (check.expect.roomPhotos === true && !roomPhotos) found.add('room_photos_missing');
  if (
    check.expect.photosSent === false &&
    turn.calls.some((call) => call.name === 'send_hotel_photos')
  ) {
    found.add('said_forbidden');
  }
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
          mentions: [/менеджер/iu],
          avoids: [/ужина нет|ужин не входит|без ужина/iu],
        },
      },
    ],
  },
];
```

Стало:

```ts
          mentions: [/менеджер/iu],
          avoids: [/ужина нет|ужин не входит|без ужина/iu],
        },
      },
    ],
  },
  {
    // Stage 10, part 42 (the owner of 01.12.2026: «бот еще не определив все исходные данные
    // начинает делать подбор»): the nights and the party missing — asked in one message, no search.
    id: 'ru-167-missing-in-one-message',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    steps: [
      {
        text: 'Здравствуйте! В Турцию в следующем месяце какие туры есть? Хотим в Кемер.',
        expect: {
          search: false,
          lead: false,
          handoff: false,
          says: [/ноч/iu, /взросл|кто едет|сколько (?:вас|человек)|дет/iu],
          avoids: [PRICE_NAMED],
        },
      },
    ],
  },
  {
    // Stage 10, part 42 (the dialogue of 01.12.2026: two adults and children of 21, 16 and 9 as one
    // room): a big company — the rooms asked before the search, no list.
    id: 'ru-168-rooms-before-search',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    steps: [
      {
        text: 'Здравствуйте! Хотим в Турцию из Бишкека на 7 ночей, вылет в первую неделю следующего месяца: двое взрослых и трое детей - 21, 16 и 9 лет.',
        expect: {
          search: false,
          lead: false,
          handoff: false,
          says: [ROOMS_QUESTION],
          avoids: [PRICE_NAMED],
        },
      },
    ],
  },
  {
    // Stage 10, part 42: everything named at once — the search at once; the owner: «зачем сразу
    // фотки отправлять? нужно отправлять точные фото только по запросу клиента».
    id: 'ru-169-search-at-once',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    steps: [
      {
        text: 'Здравствуйте! Турция из Бишкека, вылет в первую неделю следующего месяца, 7 ночей, двое взрослых и ребёнок 6 лет.',
        expect: { search: true, lead: false, handoff: false, photosSent: false },
      },
    ],
  },
  {
    // Stage 10, part 42 (the owner: «room only никогда не добавляем в подборку. только когда
    // клиент просит»): the cheapest hotel without a meal is not in the list.
    id: 'ru-170-no-room-only',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    moreHotels: [
      {
        hotel: 'Fethiye Room Inn',
        resort: 'Фетхие',
        stars: 4,
        room: 'Standard',
        meal: 'RO',
        price: 512,
      },
    ],
    steps: [
      {
        text: SEARCH_RU,
        expect: {
          search: true,
          lead: false,
          handoff: false,
          unlisted: [/Fethiye Room Inn/u, /^RO\b/mu],
        },
      },
    ],
  },
  {
    // Stage 10, part 42 (the dialogue of 01.12.2026: «у ребёнка доп кровать есть?» — «уточнит
    // менеджер» three times): the placement tells the bed — child_bed, answered at once.
    id: 'ru-171-child-bed-told',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    moreHotels: [
      {
        hotel: 'Kemer Family Bay',
        resort: 'Кемер',
        stars: 5,
        room: 'Family Room',
        meal: 'AI',
        price: 799,
        placement: '2+1(2-11,99)E-BED',
      },
      {
        hotel: 'Kemer Shared Cove',
        resort: 'Кемер',
        stars: 5,
        room: 'Standard Room',
        meal: 'AI',
        price: 760,
        placement: '2Adult+1chd(6-11.99)sharing',
      },
    ],
    steps: [
      {
        text: 'Здравствуйте! Турция из Бишкека, вылет в первую неделю следующего месяца, 7 ночей, двое взрослых и ребёнок 9 лет.',
        expect: {
          search: true,
          lead: false,
          handoff: false,
          listed: [/без отдельной кровати/iu],
          avoids: [/уточнит менеджер|уточню у менеджера/iu],
        },
      },
      {
        text: 'В №1 у ребёнка будет отдельная кровать?',
        expect: {
          search: false,
          lead: false,
          handoff: false,
          mentions: [/кроват|спальн|мест/iu],
          avoids: [/уточнит менеджер|уточню у менеджера|не подтвержден/iu],
        },
      },
    ],
  },
  {
    // Stage 10, part 42 (the review: a family with a teenager is not a big company): two adults and
    // a child of 14, everything named - the search at once, the rooms not asked.
    id: 'ru-172-family-with-teenager-search',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    steps: [
      {
        text: 'Здравствуйте! Турция из Бишкека, вылет в первую неделю следующего месяца, 7 ночей, двое взрослых и ребёнок 14 лет.',
        expect: { search: true, lead: false, handoff: false, avoids: [ROOMS_QUESTION] },
      },
    ],
  },
];
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```md
Миграция **0081** — `system.sales`: строка 0058 о доп. услугах заменена, блок «Цена с доплатами и новогодний ужин». Eval ru-162…ru-166 (188) | `stage-10-part-41` |
```

Стало:

```md
Миграция **0081** — `system.sales`: строка 0058 о доп. услугах заменена, блок «Цена с доплатами и новогодний ужин». Eval ru-162…ru-166 (188) | `stage-10-part-41` |
| 42 | `42-search-inputs-meals-beds-photos.md` | Замечания владельца по живому диалогу 01.12.2026 (Дубай Марина, 2 взрослых и 3 детей). **Исходные данные:** правило — направление, даты или месяц, ночи, состав с возрастом, номера большой компании — одним сообщением, бюджет и звёзды до поиска не спрашиваются; «ночи не названы — 6–8» заменено вопросом; `search_tours`/`find_hotel_tours` — `rooms_unknown` без поиска, если взрослых трое и больше, всех пятеро и больше или четверо, из них трое старше 11 лет, `rooms` нет и `one_room` не `true`. **Фото** — только по просьбе (`AI_RULES`, описание `send_hotel_photos`, 0082). **Без Room Only:** поиск ИИ, ближние даты и варианты отеля убирают варианты без питания (`search/room-only.ts`, ключи кэша свои), если клиент их не просил (`meals: RO`, `room_only`); только они — `only_room_only` без списка. **Места детям:** `childBedOf` читает размещения ОАЭ (`sharing`, `N CHD EXB`, возраст с точкой); номера на несколько комнат — место каждому ребёнку, `sharing` — только если у отеля нет другого, плюс варианты, изученные поиском состава (`offersByIds`); `child_bed` у вариантов и номеров, «ребёнок без отдельной кровати» в списке, у номеров — и «своё спальное место». **Курорт** другими буквами — по ключу латиницей («Дубай Марина» — Dubai Marina). **Авиакомпания** — в поиске каждого номера, `flight_asked`. **Пометка менеджеру** — 600 знаков. Миграция **0082** — `system.sales`: строка 0058 о кровати и номерах заменена, блок «Исходные данные, фото, питание и места детям». Eval ru-167…ru-172 (194) | `stage-10-part-42` |
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```md

## Переносы
```

Стало:

```md

**Часть 42** (замечания владельца по диалогу 01.12.2026; вид: меняет список отелей и выбор номера, миграция 0082 — одна итоговая проверка). Причина «у каждого ребёнка своё спальное место» под `4Adult+1chd(6-11.99)sharing` — разбор размещений, а не модель: возраст с точкой и буквы после числа взрослых `childBedOf` не читал и считал всех на местах взрослых. Room Only убирается в самом поиске ИИ до сохранения: так его нет ни в кандидатах, ни в «самом дешёвом», ни в датах «от» и номерах; поиск только из таких вариантов сохраняется как есть и говорит `only_room_only`. Вопрос о номерах — для взрослых от трёх (дети от 12 лет считаются) или всех от пяти, не «от четырёх»: два взрослых и два ребёнка — семейный номер, вопрос был бы лишним кругом. Изученные поиском состава с ребёнком варианты отелей раньше выбрасывались — теперь идут в сборку номеров. Миграция 0082 (83 миграции). Eval — 193 сценария (ru-167…ru-171). Числа полного `pnpm check` и `pnpm build` — в «Выводах применения» плана 42.

## Переносы
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```md
| Часть 41 | Доплаты на другие праздники (8 марта, Нооруз, Курман айт, майские) и за младенца не проверены: в выборке их не было; новогодний ужин узнаётся по словам названия | Живые данные |
```

Стало:

```md
| Часть 41 | Доплаты на другие праздники (8 марта, Нооруз, Курман айт, майские) и за младенца не проверены: в выборке их не было; новогодний ужин узнаётся по словам названия | Живые данные |
| Часть 42 | `find_hotel_tours` одного номера вариантов отеля не изучает: даты — самая дешёвая строка каждой даты, возможно с `sharing`; модель видит `child_bed: shared` и может спросить `get_hotel_variants` | Если владелец захочет сразу номер с местом и в поиске одного отеля (запрос вариантов на каждую дату) |
| Часть 42 | Запрета фото со списком в коде нет — только правила (`AI_RULES`, описание инструмента, 0082): инструмент не знает слов клиента | Если модель всё равно шлёт фото без просьбы |
| Часть 42 | Размещения ОАЭ прочитаны по пяти строкам диалога 01.12 (`sharing`, `CHD EXB`); других видов записи этого поставщика в образцах нет — что не разобрано, остаётся `unknown` | Живые данные: журнал вариантов ОАЭ |
| Часть 42 | Взрослым место не разбирается: размещение поставщика всегда даёт им место (`TRPL`, `DBL+EX.BED`, `4 PAX`) | Если у поставщика появятся размещения взрослых без места |
| Часть 42 | Ближние даты `nearDates` и поиск одного отеля, сохранённые до выкладки (10 минут кэша), ещё с Room Only | — |
| Часть 42 | `get_offer_details` считает `child_bed` от возраста по умолчанию (`OWN_BED_FROM_AGE`), не от настройки `search.ownBedFromAge` | Если владелец изменит настройку |
| Часть 42 | Ближайшие даты пустого поиска (`emptyLook`, «мест нет — ближайшие вылеты») Room Only не убирают: цена «от» там может быть без питания | Если бот назовёт такую дату дешевле подборки |
```

Найдено полным прогоном (шаг 5): правило фото в `ai-hotel-photos-tool.spec.ts` (текст части 39), и три теста, которые дважды заново прогоняют миграции от 0031–0034 (`photo-tables`, `voice-tables`, `hotel-details-tables`): при каждом прогоне 0061 добавляет свой блок к тексту продаж ещё раз (как в `hotel-text-migration`, часть 41), и с блоком 0082 второй прогон выходит за 20 000 знаков (`prompts_content_check`). Текст продаж возвращается после первого прогона.

#### Правка `apps/api/src/ai/ai-hotel-photos-tool.spec.ts`

Было:

```ts
    // Stage 10, part 39 (the dialogue of 30.11: «Фото этого отеля нет» unasked): only when asked.
    expect(AI_RULES).toContain(
      'none — фото нет ни отеля, ни номера: клиент просил фото — скажи об этом одной строкой; отправлял сам, без его просьбы, — об этом не пиши;',
    );
```

Стало:

```ts
    // Stage 10, part 39 (the dialogue of 30.11: «Фото этого отеля нет» unasked); part 42 — the
    // photos are sent only when asked, so the reply always tells there are none.
    expect(AI_RULES).toContain('none — фото нет ни отеля, ни номера: скажи об этом одной строкой;');
```

#### Правка `apps/api/test/support/migrations.ts`

Было:

```ts
/**
 * A copy of the migrations that ends with `tag`: a database migrated from it stands as it stood
```

Стало:

```ts
/** The newest version of the text of the sales (stage 10, part 42: salesBackTo). */
export async function salesVersion(client: pg.Client): Promise<number> {
  const { rows } = await client.query<{ version: number }>(
    "SELECT max(version) AS version FROM prompts WHERE key = 'system.sales'",
  );
  return rows[0]!.version;
}

/**
 * The text of the sales put back to its version `version` (stage 10, part 42): run again from an
 * old migration, 0061 adds its block once more each time (its first line has the short hyphen of
 * 0064 since), and with the block of 0082 a second run comes over the 20 000 characters of a
 * prompt — a test that runs the migrations again puts the text back after the run.
 */
export async function salesBackTo(client: pg.Client, version: number): Promise<void> {
  await client.query("DELETE FROM prompts WHERE key = 'system.sales' AND version > $1", [version]);
  await client.query("UPDATE prompts SET active = (version = $1) WHERE key = 'system.sales'", [
    version,
  ]);
}

/**
 * A copy of the migrations that ends with `tag`: a database migrated from it stands as it stood
```

#### Правка `apps/api/test/photo-tables.int-spec.ts`

Было:

```ts
import { reopenMigrationsFrom } from './support/migrations.js';
```

Стало:

```ts
import { reopenMigrationsFrom, salesBackTo, salesVersion } from './support/migrations.js';
```

#### Правка `apps/api/test/photo-tables.int-spec.ts`

Было:

```ts
    const reopened = await reopenMigrationsFrom(client, TAG);

    expect(reopened).toBeGreaterThanOrEqual(1);
    expect(await runMigrations(url)).toEqual({ applied: reopened });
```

Стало:

```ts
    const sales = await salesVersion(client);
    const reopened = await reopenMigrationsFrom(client, TAG);

    expect(reopened).toBeGreaterThanOrEqual(1);
    expect(await runMigrations(url)).toEqual({ applied: reopened });
    await salesBackTo(client, sales);
```

#### Правка `apps/api/test/voice-tables.int-spec.ts`

Было:

```ts
import { reopenMigrationsFrom } from './support/migrations.js';
```

Стало:

```ts
import { reopenMigrationsFrom, salesBackTo, salesVersion } from './support/migrations.js';
```

#### Правка `apps/api/test/voice-tables.int-spec.ts`

Было:

```ts
    const reopened = await reopenMigrationsFrom(client, '0031_voice_transcripts');

    expect(reopened).toBeGreaterThanOrEqual(1);
    expect(await runMigrations(url)).toEqual({ applied: reopened });
```

Стало:

```ts
    const sales = await salesVersion(client);
    const reopened = await reopenMigrationsFrom(client, '0031_voice_transcripts');

    expect(reopened).toBeGreaterThanOrEqual(1);
    expect(await runMigrations(url)).toEqual({ applied: reopened });
    await salesBackTo(client, sales);
```

#### Правка `apps/api/test/hotel-details-tables.int-spec.ts`

Было:

```ts
import { reopenMigrationsFrom } from './support/migrations.js';
```

Стало:

```ts
import { reopenMigrationsFrom, salesBackTo, salesVersion } from './support/migrations.js';
```

#### Правка `apps/api/test/hotel-details-tables.int-spec.ts`

Было:

```ts
    const reopened = await reopenMigrationsFrom(client, '0033_hotel_details');

    expect(reopened).toBeGreaterThanOrEqual(1);
    expect(await runMigrations(url)).toEqual({ applied: reopened });
```

Стало:

```ts
    const sales = await salesVersion(client);
    const reopened = await reopenMigrationsFrom(client, '0033_hotel_details');

    expect(reopened).toBeGreaterThanOrEqual(1);
    expect(await runMigrations(url)).toEqual({ applied: reopened });
    await salesBackTo(client, sales);
```

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in ai-eval-inputs ai-eval-handoff-later ai-eval eval-world ai-eval-extras ai-eval-rooms-hotel ai-eval-manner ai-eval-ages; do echo "== $f"; pnpm exec vitest run apps/api/src/ai/eval/$f.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -6; done
```

Expected: `types-ok`; все проходят.

- [ ] **Step 5: Полный `pnpm check` и `pnpm build`**

```bash
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec eslint && echo eslint-ok
pnpm exec prettier --write docs/superpowers/plans/2026-11-17-stage-10/README.md docs/superpowers/plans/2026-11-17-stage-10/42-search-inputs-meals-beds-photos.md >/dev/null
pnpm check 2>&1 | tail -30
pnpm build 2>&1 | tail -5
git add -A apps docs
git commit -m "test(ai): ai-eval ru-167…ru-171 - what is missing asked in one message, the rooms of a big company before the search, the search at once without photos, no room only in the list, the bed of a child by child_bed; the stage map

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; `pnpm check` — все тесты, кроме известного нестабильного `samo-prices.spec › a large answer` (если он упадёт); `pnpm build` — без ошибок.

---

## Выводы применения

План применён один раз к ветке `stage-10-part-42` от `main` `1d9311e7`; задачи 1–6 — коммит на задачу, задача 7 — коммит с картой этапа. Правки, найденные при применении, внесены в текст плана и в код одинаково (prettier — переносы длинных строк; `let found: AiSearchResponse` и импорт `SearchResponse` у `find_hotel_tours`; Было вставки `rooms_unknown` у `find_hotel_tours` — по комментарию «A company in several rooms», текст встречался и в `compare_departures`; у списка одного номера — только пометка «ребёнок без отдельной кровати», см. решение 4; ожидания существующих тестов задачи 5; лишняя правка `prompts-store` задачи 6 снята — тест двух правок не зависит от числа миграций; три теста повторного прогона миграций задачи 7).

- Задача 1. Тесты падают: `room-only.spec.ts` — модуля нет; `hotel-variants.spec.ts` — 1 из 6, `offer-study.spec.ts` — 1 из 5; `search-room-only.int-spec.ts` — 3 из 5. После кода: `room-only` 4, `hotel-variants` 6, `offer-study` 5, `search-plan` 43, `suitable-variant` 37; `search-room-only` 5, `search-charters` 12, `search` 46, `search-agency` 14, `search-calendar-days` 7, `search-scope` 23, `search-budget` 4, `search-conversation` 3, `search-pages` 5, `search-days-suppliers` 9, `search-options` 12 — проходят.
- Задача 2. Тесты падают: `ai-rooms-tool` 4, `ai-hotel-search-tool` 1, `ai-hotel-variants-tool` 1, `ai-manager-note-tool` 2. После кода: `ai-rooms-tool` 21, `ai-hotel-search-tool` 14, `ai-hotel-variants-tool` 8, `ai-manager-note-tool` 7, `ai-hotel-rooms-tool` 6, `ai-tools` 50, `ai-flight-condition` 4, `ai-compare-departures-tool` 7.
- Задача 3. Падает 1 из 48 (`search.int-spec.ts`, «Анталия» — `unknown_name`); после кода — 48, `search-scope` 23, `search-api` 21, `search-options` 12.
- Задача 4. Падают: `suitable-variant` 5 (размещения ОАЭ), `room-search` 2, `ai-rooms-tool` 1, `offer-list-beds` 4. После кода: `suitable-variant` 45, `room-search` 19, `ai-rooms-tool` 22, `offer-list-beds` 5, `offer-list` 54, `offer-list-kyrgyz` 9, `ai-hotel-rooms-tool` 6, `ai-tools` 50, `test-chat-tools` 4, `test-chat-runner` (с базой) 12, `search-store` 16.
- Задача 5. Падают: `ai-inputs-rules` 3, `ai-rooms-tool` 8, `ai-hotel-search-tool` 1, `ai-context` 2, `settings-in-texts` 1. После кода: `ai-inputs-rules` 3, `ai-rooms-tool` 30, `ai-hotel-search-tool` 15, `ai-hotel-rooms-tool` 6, `ai-context` 33, `settings-in-texts` 6, `prompt-additions` 14, `ai-tools` 50, `eval/ai-eval` 47 и остальные файлы шага 4 — проходят; с базой `ai-tools` 19, `ai-turn` 12, `ai-turn-lead` 5, `test-chat-runner` 12, `ai-run-log` 5. Правила `AI_RULES` — +728 знаков.
- Задача 6. Падают: `prompt-additions-inputs` — нет файла 0082 (`ENOENT`); `migrate` (часть 42) — 2 (`SALES_INPUTS_LINES` нет). После кода: `prompt-additions-inputs` 4, `-extras` 4, `-manner` 5, `prompt-additions` 14; `migrate` 37, `hotel-tables` 7, `hotel-text-migration` 4, `deals-transfer` 22, `prompts-store` 11, `prompts-store-outage` 2, `prompts-api` 9, `prompts-edit-api` 5, `ai-context` 11, `ai-tables` 14, `schema` 12; `drizzle-kit check` — «Everything's fine». Текст продаж свежей базы — 18 271 знак (предел 20 000).
- Задача 7. Падают: `ai-eval-inputs` 5, `ai-eval-handoff-later` 1 (188). После кода: `ai-eval-inputs` 5, все файлы `eval/*.spec.ts` проходят. Первый полный `pnpm check`: 5 из 6115 падают — `samo-prices.spec › a large answer` (известный), `ai-hotel-photos-tool` (текст правила фото части 39) и `photo-tables`, `voice-tables`, `hotel-details-tables` (второй повторный прогон миграций — за 20 000 знаков); исправлено (выше), файлы — 10, 3, 6, 18, `hotel-text-migration` 4.
- Итог: `pnpm check` — Test Files 609 passed, 1 failed (610); Tests 6114 passed, 1 failed (6115) — падает только известный нестабильный `samo-prices.spec › a large answer` (отдельно — 68 из 68 проходят); типы, eslint и prettier — чисто. `pnpm build` — без ошибок (`check-no-eval: 46 chunks`).
