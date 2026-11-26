# Этап 10, часть 35b — «откуда дешевле»: сравнение городов вылета, заголовок списка, «отлично» — не согласие

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок». Часть меняет поиск и цены, которые получает модель, и текст `system.sales` (миграция): после частей 35a и 35b (одна ветка `stage-10-part-35`) — одна итоговая проверка (opus). Полный `pnpm check` не запускается (задание координатора: он — на слитом `main`).

**Источник.** `.claude/tasks/task-2.md`, «Задача 7» (диалог `01a21119-…` 26.11: «Откуда дешевле будет, Алматы или Бишкек» о Pullman Ocean View Sanya Bay; бот сделал общий поиск из Алматы, написал «Pullman в подборке нет» и прислал 5 других отелей; на «Отлично» спросил имя для заявки, на «Пока думаем» — «Что вас больше смущает?»), пункты «Что сделать» 1–7 и вопрос из «Не проверено».

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. План применён один раз к ветке `stage-10-part-35` поверх части 35a (`ffdf1cd4`; новые файлы — `apply-step.mjs`, правки — `apply-edits.mjs` по блокам «Было/Стало», счётчики миграций — командами шага), коммит на задачу; настоящие выводы — в конце плана.

## Что выяснено (код ветки `ffdf1cd4`)

1. **Средства сравнения нет.** `search_tours` ищет подборку направления, `find_hotel_tours` — один отель из одного города и сразу шлёт клиенту список дат отеля; у обоих один `departure`. Правило `AI_RULES` (строка «Время рейсов…») велит на «спросил сам» о другом городе «сразу вызови search_tours с этим departure» — ровно то, что сделал бот 26.11 (новая подборка из Алматы).
2. **Два номера.** `find_hotel_tours` не принимает `rooms` (перенос части 13): компания в двух номерах для названного отеля считается одним номером. Номера собирает только `#roomsSearch` (`search_tours` с `rooms`): поиск каждого состава, `searchOffers` (все предложения поиска по цене), `combineRooms` (отель, дата, ночи, валюта и **тур** поставщика — одинаковые у всех номеров).
3. **«Не проверено» задачи — почему пара номеров Pullman из Алматы не стала вариантом списка.** По коду — по обеим причинам, и цена решает в любом случае. (а) `combineRooms` (`room-search.ts`) ставит номера в один вариант, только если у них один тур (`readOfferRaw(raw).tour` в ключе группы, исправление проверки части 13: «номера из разных туров склеивались»). Самые дешёвые номера Pullman из Алматы — из двух туров («Санья из Алматы (BLOCK)» и «Санья из Алматы + Лечение (BLOCK)»), поэтому сумма 6 505,35 USD в один вариант собраться не могла; вариант внутри одного тура мог собраться, только если этот тур был у обоих составов (по записям не видно), и он не дешевле 6 505,35. (б) `roomsList` берёт `search.offersForAi` (5) мест: самый дешёвый, отели турфирмы, затем по цене; показанные стоили 5 178–5 709 USD, любая пара номеров Pullman — от 6 505 USD, а отелем турфирмы Pullman не отмечен. Итог: даже собранный, Pullman в 5 мест не попадал.
4. **Заголовок «Санья бэй из Алматы» (причина 3).** Состав списка — по замыслу части 3: курорт внутри направления — это направление (`aiScope`, `matchDirection`: «Санья бэй» — курорт региона Kompas «о. Хайнань», направление — весь остров: Санья Бэй, Ялонг Бэй, Дадунхай, Хайкоу). Поиск 26.11 в 12:30 шёл до выкладки части 34a (слита в 16:39), запрос был всего острова. Ошибка — в подписи: `listPlace` (`ai-tools.ts`) берёт первое русское из `[found.direction, input.direction, input.destination]`, а «о. Хайнань» не проходит `CYRILLIC_PLACE` (точка) — подпись взялась от модели: «Санья бэй». После 34a направление «Санья бэй» сужает запрос Kompas городами с «Санья» в названии (`directionResorts`, `namesPlaceStrictly`), а состав всё равно — регион острова; подпись «Хайнань» верна и тогда.
5. **Тексты продаж.** Активный `system.sales` (локально — 15-я версия после 0074, проверено прогоном всех миграций на чистой базе): п. 7 «ответь и сразу предложи оформить, двумя строками: «Оформить заявку на №2?» и «Напишите имя и фамилию - менеджер подтвердит цену и места.»» (интерес = просьба имени); п. 9 «Подумаю» — «Спроси одним вопросом, что смущает…» (дважды); строка блока 0058 «оформить заявку (спросить имя)». П. 15 («Клиент готов бронировать - спроси, на чьё имя») и строка `AI_RULES` о заявке («когда он ясно сказал, что берёт его, и назвал имя») — верные, не меняются.
6. **Eval:** 161 сценарий, предел 180; проверки `search`, `hotelSearch`, `says`, `avoids`, `lead` уже есть (`eval-checks.ts`). Мир сценариев (`eval-world.ts`) ищет отель (`#hotelSearch`) одинаково из любого города, `searchOffers` есть.
7. Последняя миграция ветки — 0074 (75 миграций; журнал `when` 0074 — `1795690000000`).

## Решения автора

1. **Отдельный инструмент `compare_departures`** (а не режим `find_hotel_tours`): у `find_hotel_tours` одно назначение — новый список дат отеля клиенту, у сравнения — цены без списка; режим «список городов» менял бы смысл ответа и отправку списка. Вход: `hotel` (null — без отеля), `country`, `resort`, `direction` (без отеля), `departures` (2–3 города), даты, ночи, состав, `rooms`, `stars` (без отеля). Каждый город — тем же поиском, что у `find_hotel_tours` (с `hotel`) или у `search_tours` (страна, направление, звёзды; без отеля), без бюджета; ответ — по городу. Список клиенту не отправляется, ничего не нумеруется (`shown.number` не вызывается). Инструмент — последним в списке (кеш подсказки сбрасывается один раз).
2. **Два номера — в сравнении, не в `find_hotel_tours`.** Сравнение принимает `rooms` и собирает номера, как `#roomsSearch`: поиск каждого состава по одному, `searchOffers`, `combineRooms`. Номеров одного тура нет — собираются из разных туров (`combineRooms(…, sameTour = false)`, новый шестой параметр) с отметкой `tours_differ` («можно ли оформить вместе — подтвердит менеджер», как в задаче). `rooms` у `find_hotel_tours` — по-прежнему перенос: выбрав город для отеля в нескольких номерах, модель предлагает оформить через менеджера (`handoff_to_human` с отелем, городом, датами, номерами и ценой).
3. **Одинаковое размещение (п. 4).** `comparePlacements` (`compare-departures.ts`): ключ варианта — дата, ночи и у каждого номера состав, тип номера и питание (слова поставщика, `normalizeName`); если такое размещение есть во всех городах с вариантами — берётся общее, самое дешёвое по сумме городов (`same_placement: true`), иначе — самый дешёвый вариант каждого города и `same_placement: false`. `cheaper_departure` и `difference` — только при одинаковом размещении и двух городах с ценой в одной валюте, разница больше нуля.
4. **Без отеля (п. 2):** по городу `price_from` и `hotels` — два самых дешёвых отеля (`cheapestHotels`, вариант на отель) в направлении поиска (`searchOffers` со `scope` направления, как список). Город без туров — `nothing_found`; не продаётся — `not_sold`; нет города — `unknown_city`; поставщик не ответил — `failed`; номера не собраны — `rooms_not_matched`. Больше `ROOMS_SEARCH_LIMIT_MS` (150 с) с начала — следующий город не ищется (`failed`).
5. **Правила (п. 1–3, 6).** `AI_RULES`, строка «Время рейсов…»: «или спросил сам» → «или просит искать из другого города», и: «спрашивает, откуда дешевле, или «а из Алматы?» — не новая подборка: compare_departures (об отеле, о котором говорили, — с ним)». В `AI_RULES` — потому что строка уже там и сильнее текстов продаж (иначе правило продаж с ней спорило бы). Остальное — в `system.sales` миграцией 0075 (п. 6): п. 7, п. 9 и строка блока 0058 заменены (`SALES_AGREEMENT_LINES`), в конец — блок «Согласие, раздумья и сравнение городов» (`SALES_COMPARE`): «отлично/хорошо/понятно/спасибо» — реакция, имя — только когда клиент берёт вариант или просит оформить, «пока думаем» — помощь одной строкой без вопроса «что смущает», когда и как вызывать `compare_departures`, ответ одним сообщением, «в подборке нет» об отеле не писать, «есть / нет в продаже» — только после поиска этого отеля. Новая версия — из АКТИВНОГО текста, только пока в нём нет первой строки блока; текст администратора без заменяемых строк получает только блок. Журнал: `when` 0075 — `1795692000000` (больше `1795690000000`, раньше времени прогона `1795692932179`).
6. **Заголовок списка (п. 5).** `listPlace`: у названия места убирается приставка острова («о. Хайнань» → «Хайнань», `ISLAND_MARK`); место, которое назвала модель (`direction`, `destination`), не подписывает список нескольких курортов, если называет только часть из них (`namesPlace` по курортам списка: «Санья бэй» при Санья Бэй и Дадунхае). Направление, найденное поиском (первое из `places`), подписывает всегда. Состав списка не меняется (см. «Что выяснено», 4).
7. **Eval (п. 7):** ru-144 — поиск, «Расскажите подробнее про №1», «Откуда дешевле будет, из Алматы или из Бишкека?» — без `search_tours` и `find_hotel_tours`, в ответе оба города, без «в подборке нет»; ru-145 — поиск, подробности, «Отлично» — без вопроса об имени, «Пока думаем, посоветуемся дома» — без имени и без «что смущает». Новый код нарушения не добавлен: вызов `compare_departures` проверяется отсутствием других поисков и словами ответа. Предел — 180.

## Global Constraints

1. Полный `pnpm check` не запускается: `pnpm typecheck`, eslint и prettier по изменённым файлам, затронутые файлы тестов по одному (`pnpm exec vitest run <файл>`), тесты с базой — по одному файлу (Mac 8 ГБ), `pnpm build`, `check-files.mjs`.
2. Живые поставщики и модель не используются.
3. Миграция 0075 — только новая версия `system.sales`; контракт и админка не меняются.

Инструменты применения: `T=/Users/gulbadam/Desktop/Own/untitled\ folder/.superpowers/stage3-wip/plan-tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/35b-compare-departures.md`, рабочая папка — корень ветки.

---

### Task 1: Инструмент `compare_departures`, заголовок списка, правило «откуда дешевле»

**Files:**
- Create: `apps/api/src/ai/compare-departures.ts`, `apps/api/src/ai/compare-departures.spec.ts`, `apps/api/src/ai/ai-compare-departures-tool.spec.ts`
- Modify: `apps/api/src/ai/room-search.ts` (`combineRooms`, `sameTour`), `apps/api/src/ai/ai-tools.ts` (`CompareDeparturesInput`, `COMPARE_DESCRIPTION`, `COMPARED`, `comparedView`, `#compareDepartures`, `#cityOffers`, `listPlace`, `ISLAND_MARK`), `apps/api/src/ai/ai-context.ts` (`AI_RULES`)
- Test: `apps/api/src/ai/room-search.spec.ts`, `apps/api/src/ai/ai-tools.spec.ts`, `apps/api/src/ai/ai-hotel-info-tool.spec.ts`, `apps/api/src/ai/ai-hotel-photos-tool.spec.ts`, `apps/api/src/ai/ai-hotel-variants-tool.spec.ts`, `apps/api/src/ai/ai-context.spec.ts`, `apps/api/src/ai/settings-in-texts.spec.ts`, `apps/api/src/ai/prompt-additions.spec.ts`, `apps/api/test/ai-tools.int-spec.ts`, `apps/api/test/ai-turn.int-spec.ts`, `apps/api/test/test-chat-runner.int-spec.ts`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/ai/compare-departures.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import type { StoredOffer } from '../search/search-store.js';
import {
  cheaperCity,
  cheapestHotels,
  comparePlacements,
  placementKey,
} from './compare-departures.js';
import { ROOMS_RAW_KEY } from './room-search.js';

/** An offer of Pullman: the 10th of February, 7 nights, BB, in USD, unless changed. */
let made = 0;
const offer = (extra: Partial<StoredOffer>): StoredOffer => {
  made += 1;
  return {
    id: `o${made}`,
    searchId: 's',
    rank: made,
    supplierId: 'kompas',
    supplierCode: 'kompas',
    externalOfferId: `0x${made}`,
    request: {},
    hotelExternalId: 'h1',
    hotelName: 'Pullman Ocean View Sanya Bay Resort & Spa',
    resortExternalId: 'r1',
    resortName: 'Санья Бэй',
    stars: 5,
    category: '5*',
    room: 'Garden View Room',
    meal: 'BB',
    checkIn: '2027-02-10',
    nights: 7,
    adults: 2,
    childrenAges: [],
    price: 1000,
    currency: 'USD',
    priceKgs: null,
    fxRate: null,
    hotelAvailability: 'yes',
    flightThere: 'yes',
    flightBack: 'yes',
    instantConfirmation: null,
    raw: { tour: 'T' },
    hotelKey: 'kompas:h1',
    createdAt: new Date('2026-11-26T00:00:00Z'),
    ...extra,
  };
};

describe('the variants of one hotel from two cities compared (stage 10, part 35b)', () => {
  it('reads a placement by the date, the nights, and the party, the room and the meal of each room, loosely', () => {
    expect(placementKey(offer({ room: 'GARDEN VIEW ROOM' }))).toBe(placementKey(offer({})));
    expect(placementKey(offer({ room: 'Ocean View Room' }))).not.toBe(placementKey(offer({})));
    expect(placementKey(offer({ checkIn: '2027-02-11' }))).not.toBe(placementKey(offer({})));
    const rooms = (second: string) =>
      offer({
        raw: {
          tour: 'T',
          [ROOMS_RAW_KEY]: [
            {
              offerId: 'a',
              adults: 2,
              childrenAges: [1],
              room: 'Garden View Room',
              meal: 'BB',
              price: 2502.16,
              currency: 'USD',
              priceKgs: null,
            },
            {
              offerId: 'b',
              adults: 2,
              childrenAges: [10, 8],
              room: second,
              meal: 'BB',
              price: 4003.19,
              currency: 'USD',
              priceKgs: null,
            },
          ],
        },
      });
    expect(placementKey(rooms('Garden View Room'))).toBe(placementKey(rooms('garden view room')));
    expect(placementKey(rooms('Garden View Room'))).not.toBe(placementKey(rooms('Family Room')));
  });

  it('takes the placement every city has, the cheapest of them all together, not the cheapest of each', () => {
    const almaty = [
      offer({ room: 'Ocean View Room', price: 900 }),
      offer({ price: 1000 }),
      offer({ price: 1100 }),
    ];
    const bishkek = [offer({ price: 1200 }), offer({ room: 'Family Room', price: 1150 })];
    const compared = comparePlacements([almaty, bishkek]);
    expect(compared.samePlacement).toBe(true);
    expect(compared.picked.map((one) => [one?.room, one?.price])).toEqual([
      ['Garden View Room', 1000],
      ['Garden View Room', 1200],
    ]);
  });

  it('takes the cheapest of each city, marked, when no placement is in all of them; a city of none is passed by', () => {
    const almaty = [offer({ room: 'Ocean View Room', price: 900 })];
    const bishkek = [offer({ price: 1200 })];
    expect(comparePlacements([almaty, bishkek])).toEqual({
      picked: [almaty[0], bishkek[0]],
      samePlacement: false,
    });
    // One city with variants: nothing to compare, the placement is its own.
    expect(comparePlacements([[], bishkek])).toEqual({
      picked: [undefined, bishkek[0]],
      samePlacement: true,
    });
    // A city of none beside two of the same placement: those two compared.
    expect(
      comparePlacements([almaty, [], [offer({ room: 'Ocean View Room', price: 950 })]]),
    ).toMatchObject({
      samePlacement: true,
    });
  });

  it('tells the city cheaper and by how much, only of one currency and a difference', () => {
    expect(
      cheaperCity([
        { price: 7308.45, currency: 'USD' },
        { price: 6505.35, currency: 'USD' },
      ]),
    ).toEqual({ at: 1, by: 803.1 });
    expect(cheaperCity([undefined, { price: 6505.35, currency: 'USD' }])).toBeUndefined();
    expect(
      cheaperCity([
        { price: 7308.45, currency: 'USD' },
        { price: 6505.35, currency: 'EUR' },
      ]),
    ).toBeUndefined();
    expect(
      cheaperCity([
        { price: 1000, currency: 'USD' },
        { price: 1000, currency: 'USD' },
      ]),
    ).toBeUndefined();
  });

  it('gives the cheapest hotels of a city, a variant each, cheapest first', () => {
    const a = offer({ hotelKey: 'kompas:a', hotelName: 'A', price: 1100 });
    const b = offer({ hotelKey: 'kompas:b', hotelName: 'B', price: 1000 });
    const dearerB = offer({ hotelKey: 'kompas:b', hotelName: 'B', price: 1050 });
    const c = offer({ hotelKey: 'kompas:c', hotelName: 'C', price: 1300 });
    expect(cheapestHotels([a, dearerB, c, b]).map((one) => [one.hotelName, one.price])).toEqual([
      ['B', 1000],
      ['A', 1100],
    ]);
    expect(cheapestHotels([], 2)).toEqual([]);
  });
});
```

Создайте `apps/api/src/ai/ai-compare-departures-tool.spec.ts`:

```ts
import {
  type SearchQuery,
  type SearchResponse,
  type SettingKey,
  settingDefinition,
} from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { HotelCandidate } from '../search/hotel-finder.js';
import { addDays, dateIn, SEARCH_TIME_ZONE } from '../search/search-plan.js';
import { type StoredOffer, toOfferSummary } from '../search/search-store.js';
import type { SearchOptions } from '../search/search.service.js';
import { AiTools } from './ai-tools.js';

/*
 * The tool compare_departures (stage 10, part 35b — the task of 26.11: «Откуда дешевле будет,
 * Алматы или Бишкек» about Pullman Ocean View Sanya Bay, a company in two rooms; the bot searched the
 * other hotels of Almaty, said «Pullman в подборке нет» and sent a new list).
 */

const unused = () => Promise.reject(new Error('not used by this test'));
const CONTEXT = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12' };
const DATE = addDays(dateIn(SEARCH_TIME_ZONE, new Date()), 60);
const KOMPAS = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01';

const PULLMAN: HotelCandidate = {
  key: `${KOMPAS}:9001`,
  name: 'Pullman Ocean View Sanya Bay Resort & Spa',
  stars: '5*',
  resort: 'Санья Бэй',
  country: 'Китай',
  at: [{ supplierId: KOMPAS, hotelExternalId: '9001' }],
  exact: true,
};

/** A row the supplier gives: of a city, a party, a room, a tour and a price; Pullman unless named. */
interface Row {
  departure: string;
  adults: number;
  childrenAges: number[];
  room: string;
  tour: string;
  price: number;
  hotel?: string;
}

let made = 0;
const offerOf = (searchId: string, row: Row): StoredOffer => {
  made += 1;
  const hotel = row.hotel ?? PULLMAN.name;
  return {
    id: `019244c8-9f2e-7f1a-8a5b-${String(made).padStart(12, '0')}`,
    searchId,
    rank: made,
    supplierId: KOMPAS,
    supplierCode: 'kompas',
    externalOfferId: `0x${made}`,
    request: {},
    hotelExternalId: hotel === PULLMAN.name ? '9001' : `h-${hotel}`,
    hotelName: hotel,
    resortExternalId: '50',
    resortName: 'Санья Бэй',
    stars: 5,
    category: '5*',
    room: row.room,
    meal: 'BB',
    checkIn: DATE,
    nights: 7,
    adults: row.adults,
    childrenAges: row.childrenAges,
    price: row.price,
    currency: 'USD',
    priceKgs: null,
    fxRate: null,
    hotelAvailability: 'yes',
    flightThere: 'yes',
    flightBack: 'yes',
    instantConfirmation: null,
    raw: { tour: row.tour },
    hotelKey: hotel === PULLMAN.name ? PULLMAN.key : `${KOMPAS}:h-${hotel}`,
    createdAt: new Date(),
  };
};

/**
 * The tools over a finder of Pullman and a search that gives the rows of the city and the party
 * asked (`notSold` — the cities the country is not sold from); the searches asked, the scopes the
 * offers are read in, and whether anything was numbered.
 */
function world(rows: readonly Row[], notSold: readonly string[] = []) {
  const searches: { query: SearchQuery; options: SearchOptions }[] = [];
  const scopes: unknown[] = [];
  const stored = new Map<string, StoredOffer[]>();
  let numbered = 0;
  const settings = {
    get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
  } as never;
  const search = {
    search: (query: SearchQuery, options: SearchOptions = {}): Promise<SearchResponse> => {
      searches.push({ query, options });
      if (notSold.includes(query.departure)) {
        return Promise.resolve({
          kind: 'unknown',
          field: 'country',
          values: [query.country],
          options: [],
        });
      }
      const searchId = `search-${searches.length}`;
      const offers = rows
        .filter(
          (row) =>
            row.departure === query.departure &&
            row.adults === query.adults &&
            row.childrenAges.join(',') === query.childrenAges.join(','),
        )
        .map((row) => offerOf(searchId, row));
      stored.set(searchId, offers);
      return Promise.resolve({
        kind: 'results',
        searchId,
        partial: false,
        cached: false,
        searchedAt: new Date().toISOString(),
        suppliers: [
          {
            supplier: 'kompas',
            name: 'Kompas',
            outcome: 'ok',
            requests: 1,
            offers: offers.length,
            narrowed: false,
            error: null,
            busy: false,
            skipReason: null,
          },
        ],
        total: offers.length,
        offers: offers.map((offer) => toOfferSummary(offer, null, null)),
      });
    },
    searchOffers: (searchId: string, limit: number, scope?: unknown) => {
      scopes.push(scope);
      return Promise.resolve((stored.get(searchId) ?? []).slice(0, limit));
    },
  };
  const tools = new AiTools(
    search,
    { options: unused },
    {
      number: () => {
        numbered += 1;
        return Promise.resolve(new Map());
      },
      find: unused,
      current: unused,
    },
    settings,
    { create: unused },
    { active: unused },
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    { find: () => Promise.resolve([PULLMAN]) },
  );
  return { tools, searches, scopes, numbered: () => numbered };
}

const ask = (tools: AiTools, extra: Record<string, unknown> = {}) =>
  tools.call(
    'compare_departures',
    JSON.stringify({
      hotel: 'Pullman Ocean View',
      country: null,
      resort: null,
      direction: null,
      departures: ['Алматы', 'Бишкек'],
      check_in_from: DATE,
      check_in_to: DATE,
      nights_from: 7,
      nights_to: 7,
      adults: 2,
      children_ages: [],
      rooms: null,
      stars: [],
      ...extra,
    }),
    CONTEXT,
  );

const ALMATY = 'CN: Санья из Алматы (BLOCK)';
const ALMATY_CURE = 'CN: Санья из Алматы + Лечение (BLOCK)';
const BISHKEK = 'CN: Санья из Бишкека';

describe('the tool compare_departures (stage 10, part 35b)', () => {
  it('gives the prices of the hotel of the same room from each city, the cheaper and by how much; no list, nothing numbered', async () => {
    const { tools, searches, numbered } = world([
      {
        departure: 'Алматы',
        adults: 2,
        childrenAges: [],
        room: 'Garden View Room',
        tour: ALMATY,
        price: 1000,
      },
      {
        departure: 'Алматы',
        adults: 2,
        childrenAges: [],
        room: 'Ocean View Room',
        tour: ALMATY,
        price: 900,
      },
      {
        departure: 'Бишкек',
        adults: 2,
        childrenAges: [],
        room: 'Garden View Room',
        tour: BISHKEK,
        price: 1200,
      },
    ]);

    const result = await ask(tools);

    expect(searches.map((one) => one.query.departure)).toEqual(['Алматы', 'Бишкек']);
    for (const { query, options } of searches) {
      expect(query).toMatchObject({
        country: 'Китай',
        resorts: [],
        stars: [],
        meals: [],
        adults: 2,
      });
      expect(query.checkIn).toEqual({ from: DATE, to: DATE });
      expect(options).toMatchObject({ forAi: true, hotel: { key: PULLMAN.key, at: PULLMAN.at } });
      expect(options.direction).toBeUndefined();
    }
    expect(result.output).toMatchObject({
      status: 'compared',
      hotel: { stars: '5*' },
      same_placement: true,
      departures: [
        {
          departure: 'Алматы',
          status: 'found',
          price: '1 000 USD',
          room: 'Garden View Room',
          meal: 'BB',
          check_in: DATE,
          nights: 7,
        },
        { departure: 'Бишкек', status: 'found', price: '1 200 USD', room: 'Garden View Room' },
      ],
      cheaper_departure: 'Алматы',
      difference: '200 USD',
    });
    expect((result.output['hotel'] as Record<string, unknown>)['name']).toContain('Pullman');
    expect(result.output['message']).toContain('Ответь одним сообщением');
    expect(result.output['message']).toContain('не пиши «в подборке нет»');
    expect(result.list).toBeUndefined();
    expect(result.output).not.toHaveProperty('customer_gets_list');
    expect(numbered()).toBe(0);
  });

  it('compares a company in two rooms as the task of 26.11: each party searched, the rooms of two tours put together and told so', async () => {
    const { tools, searches } = world([
      {
        departure: 'Алматы',
        adults: 2,
        childrenAges: [1],
        room: 'Garden View Room',
        tour: ALMATY,
        price: 2502.16,
      },
      {
        departure: 'Алматы',
        adults: 2,
        childrenAges: [8, 10],
        room: 'Garden View Room',
        tour: ALMATY_CURE,
        price: 4003.19,
      },
      {
        departure: 'Бишкек',
        adults: 2,
        childrenAges: [1],
        room: 'Garden View Room',
        tour: BISHKEK,
        price: 2863.56,
      },
      {
        departure: 'Бишкек',
        adults: 2,
        childrenAges: [8, 10],
        room: 'Garden View Room',
        tour: BISHKEK,
        price: 4444.89,
      },
    ]);

    const result = await ask(tools, {
      adults: 4,
      children_ages: [1, 8, 10],
      rooms: [
        { adults: 2, children_ages: [1] },
        { adults: 2, children_ages: [8, 10] },
      ],
    });

    expect(searches.map((one) => [one.query.departure, one.query.childrenAges])).toEqual([
      ['Алматы', [1]],
      ['Алматы', [8, 10]],
      ['Бишкек', [1]],
      ['Бишкек', [8, 10]],
    ]);
    const [almaty, bishkek] = result.output['departures'] as Record<string, unknown>[];
    expect(almaty).toMatchObject({
      departure: 'Алматы',
      status: 'found',
      price: '6 505 USD',
      room: null,
      tours_differ: true,
    });
    expect(bishkek).toMatchObject({
      departure: 'Бишкек',
      status: 'found',
      price: '7 308 USD',
      room: null,
    });
    expect(bishkek).not.toHaveProperty('tours_differ');
    expect(almaty!['rooms']).toHaveLength(2);
    expect((almaty!['rooms'] as string[])[1]).toContain('Garden View Room, BB - 4 003 USD');
    expect(result.output).toMatchObject({
      same_placement: true,
      cheaper_departure: 'Алматы',
      difference: '803 USD',
    });
  });

  it('marks the rooms that differ, tells no cheaper city then; a city without tours and a city not selling it are said', async () => {
    const differ = world([
      {
        departure: 'Алматы',
        adults: 2,
        childrenAges: [],
        room: 'Ocean View Room',
        tour: ALMATY,
        price: 900,
      },
      {
        departure: 'Бишкек',
        adults: 2,
        childrenAges: [],
        room: 'Garden View Room',
        tour: BISHKEK,
        price: 1200,
      },
    ]);
    const compared = await ask(differ.tools);
    expect(compared.output).toMatchObject({
      same_placement: false,
      departures: [
        { departure: 'Алматы', price: '900 USD', room: 'Ocean View Room' },
        { departure: 'Бишкек', price: '1 200 USD', room: 'Garden View Room' },
      ],
    });
    expect(compared.output).not.toHaveProperty('cheaper_departure');

    const some = world(
      [
        {
          departure: 'Бишкек',
          adults: 2,
          childrenAges: [],
          room: 'Garden View Room',
          tour: BISHKEK,
          price: 1200,
        },
      ],
      ['Ош'],
    );
    const result = await ask(some.tools, { departures: ['Алматы', 'Бишкек', 'Ош'] });
    expect(result.output['departures']).toEqual([
      { departure: 'Алматы', status: 'nothing_found' },
      expect.objectContaining({ departure: 'Бишкек', status: 'found', price: '1 200 USD' }),
      { departure: 'Ош', status: 'not_sold' },
    ]);
    expect(result.output).not.toHaveProperty('cheaper_departure');
  });

  it('compares the cheapest hotels of the search without a hotel: its country, direction and the agency’s stars, the price «от» of each city', async () => {
    const { tools, searches, scopes } = world([
      {
        departure: 'Алматы',
        adults: 2,
        childrenAges: [],
        room: 'Standard',
        tour: ALMATY,
        price: 1100,
        hotel: 'A',
      },
      {
        departure: 'Алматы',
        adults: 2,
        childrenAges: [],
        room: 'Standard',
        tour: ALMATY,
        price: 1000,
        hotel: 'B',
      },
      {
        departure: 'Алматы',
        adults: 2,
        childrenAges: [],
        room: 'Standard',
        tour: ALMATY,
        price: 1300,
        hotel: 'C',
      },
      {
        departure: 'Бишкек',
        adults: 2,
        childrenAges: [],
        room: 'Standard',
        tour: BISHKEK,
        price: 1500,
        hotel: 'D',
      },
    ]);

    const result = await ask(tools, { hotel: null, country: 'Китай', direction: 'Санья бэй' });

    for (const { query, options } of searches) {
      expect(query).toMatchObject({ country: 'Китай', stars: [4, 5] });
      expect(options).toMatchObject({ forAi: true, direction: 'Санья бэй' });
      expect(options.hotel).toBeUndefined();
    }
    expect(scopes).toEqual([
      { direction: 'Санья бэй', destination: null },
      { direction: 'Санья бэй', destination: null },
    ]);
    expect(result.output).not.toHaveProperty('hotel');
    expect(result.output).not.toHaveProperty('same_placement');
    expect(result.output).toMatchObject({
      departures: [
        {
          departure: 'Алматы',
          status: 'found',
          price_from: '1 000 USD',
          hotels: [
            { hotel: 'B', price: '1 000 USD' },
            { hotel: 'A', price: '1 100 USD' },
          ],
        },
        { departure: 'Бишкек', price_from: '1 500 USD', hotels: [{ hotel: 'D' }] },
      ],
      cheaper_departure: 'Алматы',
      difference: '500 USD',
    });
  });

  it('asks two different cities, and a hotel or a country; is the last tool', async () => {
    const { tools, searches } = world([]);
    expect((await ask(tools, { departures: ['Алматы', ' алматы '] })).output).toMatchObject({
      error: 'bad_request',
      field: 'departures',
    });
    expect((await ask(tools, { hotel: null })).output).toMatchObject({
      error: 'bad_request',
      field: 'country',
    });
    expect(searches).toHaveLength(0);
    const definition = tools.definitions.at(-1)!;
    expect(definition.name).toBe('compare_departures');
    expect(definition.description).toContain('откуда дешевле');
    expect(definition.description).toContain('Список клиенту не отправляется');
  });
});
```

#### Правка `apps/api/src/ai/room-search.spec.ts`

Было:

```ts
    expect(recheck({}, { status: 'unavailable' })).toMatchObject({ status: 'unavailable' });
    expect(recheck(undefined, {})).toBeUndefined();
  });
});
```

Стало:

```ts
    expect(recheck({}, { status: 'unavailable' })).toMatchObject({ status: 'unavailable' });
    expect(recheck(undefined, {})).toBeUndefined();
  });
});

describe('the rooms of two tours put together on request (stage 10, part 35b)', () => {
  it('puts no rooms of two tours together, unless asked: then the sum of the cheapest', () => {
    const offersOf = new Map([
      [
        partyKey(TWO),
        [
          stored({
            id: 'a',
            raw: { tour: 'Санья из Алматы (BLOCK)' },
            price: 2502.16,
            priceKgs: null,
          }),
        ],
      ],
      [
        partyKey(ONE),
        [
          stored({
            id: 'b',
            raw: { tour: 'Санья из Алматы + Лечение (BLOCK)' },
            adults: 1,
            price: 4003.19,
            priceKgs: null,
          }),
        ],
      ],
    ]);
    const party = { adults: 3, childrenAges: [] };
    expect(combineRooms([TWO, ONE], offersOf, party, undefined, {})).toEqual([]);
    const [apart] = combineRooms([TWO, ONE], offersOf, party, undefined, {}, false);
    expect(apart).toMatchObject({ id: 'a', price: 6505.35, adults: 3 });
```

#### Правка `apps/api/src/ai/ai-tools.spec.ts`

Было:

```ts
  it('sends no list the customer already has — the same hotels, dates, rooms and prices (part 5h)', async () => {
```

Стало:

```ts
  it('heads a list of several resorts with the direction found, never with one resort of it the model passed (stage 10, part 35b)', async () => {
    const sanya = { ...OFFER, resort: 'Дадунхай' };
    const bay = { ...OFFER, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f02', resort: 'Санья бэй' };
    const china = JSON.stringify({
      ...SEARCH,
      country: 'Китай',
      budget_max: null,
      budget_currency: null,
      direction: 'Санья бэй',
    });
    // The task of 26.11: the direction found is Kompas's region «о. Хайнань», the model passed
    // «Санья бэй» — the list of the island was headed «Санья бэй из Алматы».
    const island: AiSearchResults = { ...resultsOf([sanya, bay]), direction: 'о. Хайнань' };

    const found = await toolsFinding(island).call('search_tours', china, context);
    const none = await toolsFinding(resultsOf([sanya, bay])).call('search_tours', china, context);
    const one = await toolsFinding(resultsOf([bay])).call('search_tours', china, context);

    expect(found.list!.text.split('\n')[1]).toBe('Хайнань из Бишкека');
    // No direction found: one resort of the list heads it not — the country does.
    expect(none.list!.text.split('\n')[1]).toBe('Китай из Бишкека');
    // Every offer of that resort: it heads the list, as before.
    expect(one.list!.text.split('\n')[1]).toBe('Санья бэй из Бишкека');
  });

  it('sends no list the customer already has — the same hotels, dates, rooms and prices (part 5h)', async () => {
```

#### Правка `apps/api/src/ai/ai-context.spec.ts`

Было:

```ts
      '- Рейтинга отеля и оценки гостей у тебя нет: цифру оценки, «/10», число отзывов и Booking.com как рейтинг не называй и не придумывай. Клиент спрашивает о рейтинге или отзывах — предложи посмотреть отзывы на странице отеля по ссылке или уточнить у менеджера.',
    );
  });
});
```

Стало:

```ts
      '- Рейтинга отеля и оценки гостей у тебя нет: цифру оценки, «/10», число отзывов и Booking.com как рейтинг не называй и не придумывай. Клиент спрашивает о рейтинге или отзывах — предложи посмотреть отзывы на странице отеля по ссылке или уточнить у менеджера.',
    );
  });
});

describe('«откуда дешевле» in the rules (stage 10, part 35b)', () => {
  it('compares the cities instead of a new list, a search from another city when asked for one', () => {
    expect(AI_RULES).not.toContain('или спросил сам');
    expect(AI_RULES).toContain(
      'Клиент сказал, что график или варианты из его города не подходят, или просит искать из другого города, — не переспрашивай: сразу вызови search_tours с этим departure',
    );
    expect(AI_RULES).toContain(
      'спрашивает, откуда дешевле, или «а из Алматы?» — не новая подборка: compare_departures (об отеле, о котором говорили, — с ним);',
    );
  });
});
```

#### Правка `apps/api/test/ai-tools.int-spec.ts`

Было:

```ts
      'find_hotel_tours',
      'choose_offers',
    ]);
```

Стало:

```ts
      'find_hotel_tours',
      'choose_offers',
      'compare_departures',
    ]);
```

#### Правка `apps/api/test/ai-turn.int-spec.ts`

Было:

```ts
      'find_hotel_tours',
      'choose_offers',
    ]);
```

Стало:

```ts
      'find_hotel_tours',
      'choose_offers',
      'compare_departures',
    ]);
```

#### Правка `apps/api/test/test-chat-runner.int-spec.ts`

Было:

```ts
      'find_hotel_tours',
      'choose_offers',
    ]);
```

Стало:

```ts
      'find_hotel_tours',
      'choose_offers',
      'compare_departures',
    ]);
```

#### Правка `apps/api/src/ai/ai-hotel-info-tool.spec.ts`

Было:

```ts
    expect(names.slice(-3)).toEqual(['get_hotel_info', 'find_hotel_tours', 'choose_offers']);
    const description = toolsWith(FOUND).definitions.at(-3)!.description;
```

Стало:

```ts
    expect(names.slice(-4)).toEqual([
      'get_hotel_info',
      'find_hotel_tours',
      'choose_offers',
      'compare_departures',
    ]);
    const description = toolsWith(FOUND).definitions.at(-4)!.description;
```

#### Правка `apps/api/src/ai/ai-hotel-photos-tool.spec.ts`

Было:

```ts
    expect(names.slice(-7)).toEqual([
      'handoff_to_human',
      'send_hotel_photos',
      'get_hotel_variants',
      'suggest_destinations',
      'get_hotel_info',
      'find_hotel_tours',
      'choose_offers',
    ]);
```

Стало:

```ts
    expect(names.slice(-8)).toEqual([
      'handoff_to_human',
      'send_hotel_photos',
      'get_hotel_variants',
      'suggest_destinations',
      'get_hotel_info',
      'find_hotel_tours',
      'choose_offers',
      'compare_departures',
    ]);
```

#### Правка `apps/api/src/ai/ai-hotel-variants-tool.spec.ts`

Было:

```ts
    expect(names.slice(-7)).toEqual([
      'handoff_to_human',
      'send_hotel_photos',
      'get_hotel_variants',
      'suggest_destinations',
      'get_hotel_info',
      'find_hotel_tours',
      'choose_offers',
    ]);
```

Стало:

```ts
    expect(names.slice(-8)).toEqual([
      'handoff_to_human',
      'send_hotel_photos',
      'get_hotel_variants',
      'suggest_destinations',
      'get_hotel_info',
      'find_hotel_tours',
      'choose_offers',
      'compare_departures',
    ]);
```

Применение: `node $T/apply-step.mjs $P 1 1 .`, `node $T/apply-edits.mjs $P 1 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
for f in compare-departures ai-compare-departures-tool room-search ai-tools ai-context; do echo "== $f"; pnpm exec vitest run apps/api/src/ai/$f.spec.ts 2>&1 | grep -E "Tests |FAIL|Error:" | head -4; done
```

Expected: `compare-departures.spec` — не собирается (`Cannot find module './compare-departures.js'`); `ai-compare-departures-tool.spec` — 5 из 5 падают (инструмента нет); `room-search.spec` — 1 из 14 (сумма разных туров); `ai-tools.spec` — 1 из 47 (заголовок «Санья бэй из Бишкека»); `ai-context.spec` — 1 из 33 (строки правила нет).

- [ ] **Step 3: Код**

Создайте `apps/api/src/ai/compare-departures.ts`:

```ts
import { normalizeName } from '../search/search-plan.js';
import type { StoredOffer } from '../search/search-store.js';
import { roomsHotelOf, roomsOf } from './room-search.js';

/*
 * The prices of one hotel, or of the cheapest hotels, from two or three cities of departure (stage
 * 10, part 35b — the task of 26.11: «Откуда дешевле будет, Алматы или Бишкек» about Pullman Ocean
 * View; the bot searched the other hotels of Almaty and said «Pullman в подборке нет»): the variant
 * of the same placement in every city — the date, the nights, and the party, the room and the meal
 * of each room — when they have one, else the cheapest of each, marked. Pure functions.
 */

/** The cities one comparison searches at most. */
export const COMPARE_DEPARTURES_MAX = 3;
/** The hotels of a city told when no hotel is compared. */
export const COMPARE_HOTELS_FOR_AI = 2;

const cents = (amount: number): number => Math.round(amount * 100);

/** By the som price when both have one, else by the price; then by the rank of the search. */
const cheaper = (one: StoredOffer, other: StoredOffer): number =>
  (one.priceKgs !== null && other.priceKgs !== null
    ? cents(one.priceKgs) - cents(other.priceKgs)
    : cents(one.price) - cents(other.price)) || one.rank - other.rank;

const agesKey = (ages: readonly number[]): string =>
  [...ages].sort((one, other) => one - other).join(',');

/** A room of a variant as a placement reads it. */
interface PlacedRoom {
  adults: number;
  childrenAges: readonly number[];
  room: string;
  meal: string;
}

/**
 * What makes the variants of two cities one placement: the date, the nights, and the party, the
 * room and the meal of each room (the supplier's words, compared loosely).
 */
export function placementKey(offer: StoredOffer): string {
  const rooms: readonly PlacedRoom[] = roomsOf(offer.raw) ?? [offer];
  const parts = rooms.map(
    (room) =>
      `${room.adults}|${agesKey(room.childrenAges)}|${normalizeName(room.room)}|${normalizeName(room.meal)}`,
  );
  return `${offer.checkIn}|${offer.nights}|${parts.join(';')}`;
}

/** The cheapest variant of each placement of a city, the cheapest placement first. */
function byPlacement(offers: readonly StoredOffer[]): Map<string, StoredOffer> {
  const placed = new Map<string, StoredOffer>();
  for (const offer of [...offers].sort(cheaper)) {
    const key = placementKey(offer);
    if (!placed.has(key)) placed.set(key, offer);
  }
  return placed;
}

/** The variant of each city one hotel is compared by, and whether they are of one placement. */
export interface ComparedPlacements {
  /** By the cities in their order; undefined — a city without a variant. */
  picked: (StoredOffer | undefined)[];
  samePlacement: boolean;
}

/**
 * The variants of one hotel compared (`cities` — the variants of each city, none for a city without
 * them): the placement every city with variants has — of several, the cheapest in all of them
 * together (by the price: a supplier's currency) — and each city's cheapest of it; none in common —
 * the cheapest variant of each, `samePlacement` false. Fewer than two cities with variants: the
 * cheapest of each, nothing to compare.
 */
export function comparePlacements(cities: readonly (readonly StoredOffer[])[]): ComparedPlacements {
  const placed = cities.map(byPlacement);
  const cheapestOf = (map: ReadonlyMap<string, StoredOffer>) => [...map.values()][0];
  const withAny = placed.filter((map) => map.size > 0);
  if (withAny.length < 2) return { picked: placed.map(cheapestOf), samePlacement: true };
  const common = [...withAny[0]!.keys()].filter((key) => withAny.every((map) => map.has(key)));
  if (common.length === 0) return { picked: placed.map(cheapestOf), samePlacement: false };
  const total = (key: string) => withAny.reduce((sum, map) => sum + cents(map.get(key)!.price), 0);
  const best = common.reduce((one, other) => (total(other) < total(one) ? other : one));
  return { picked: placed.map((map) => map.get(best)), samePlacement: true };
}

/** The cheapest hotels of a city, a variant each (its cheapest), cheapest first. */
export function cheapestHotels(
  offers: readonly StoredOffer[],
  count: number = COMPARE_HOTELS_FOR_AI,
): StoredOffer[] {
  const best = new Map<string, StoredOffer>();
  for (const offer of [...offers].sort(cheaper)) {
    const hotel = roomsHotelOf(offer);
    if (!best.has(hotel)) best.set(hotel, offer);
  }
  return [...best.values()].slice(0, count);
}

/**
 * The city cheaper than the next one, and by how much (`variants` — by the cities, none for a city
 * without one); undefined — fewer than two, prices in other currencies, or the two alike.
 */
export function cheaperCity(
  variants: readonly ({ price: number; currency: string } | undefined)[],
): { at: number; by: number } | undefined {
  const found = variants.flatMap((one, at) =>
    one === undefined ? [] : [{ price: one.price, currency: one.currency, at }],
  );
  const [first, second] = [...found].sort((one, other) => cents(one.price) - cents(other.price));
  if (first === undefined || second === undefined) return undefined;
  if (found.some((one) => one.currency !== first.currency)) return undefined;
  const by = (cents(second.price) - cents(first.price)) / 100;
  return by > 0 ? { at: first.at, by } : undefined;
}
```

#### Правка `apps/api/src/ai/room-search.ts`

Было:

```ts
 * The hotels where every room is found, one variant a hotel — the cheapest — by the sum, cheapest
 * first. `offersOf` — the offers of each party's search by partyKey; `party` — the whole company;
 * the budget applies to the sum.
 */
export function combineRooms(
  rooms: readonly RoomParty[],
  offersOf: ReadonlyMap<string, readonly StoredOffer[]>,
  party: RoomParty,
  budget: Budget | undefined,
  rates: KgsRates,
): StoredOffer[] {
  const keys = rooms.map(partyKey);
  const groups = new Map<string, Map<string, StoredOffer[]>>();
  for (const [key, offers] of offersOf) {
    for (const offer of offers) {
      const at = `${offer.supplierId}|${hotelOf(offer)}|${offer.checkIn}|${offer.nights}|${offer.currency}|${readOfferRaw(offer.raw).tour ?? ''}`;
```

Стало:

```ts
 * The hotels where every room is found, one variant a hotel — the cheapest — by the sum, cheapest
 * first. `offersOf` — the offers of each party's search by partyKey; `party` — the whole company;
 * the budget applies to the sum. `sameTour` false (stage 10, part 35b: compare_departures — the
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
  for (const [key, offers] of offersOf) {
    for (const offer of offers) {
      const tour = sameTour ? (readOfferRaw(offer.raw).tour ?? '') : '';
      const at = `${offer.supplierId}|${hotelOf(offer)}|${offer.checkIn}|${offer.nights}|${offer.currency}|${tour}`;
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  HOTEL_PHOTOS_TO_SEND,
  KNOWLEDGE_QUERY_MAX,
```

Стало:

```ts
  HOTEL_PHOTOS_TO_SEND,
  type KgsRates,
  KNOWLEDGE_QUERY_MAX,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
import { resortsBeyondDirection } from '../search/holiday-direction.js';
```

Стало:

```ts
import { namesPlace } from '../search/ai-scope.js';
import { resortsBeyondDirection } from '../search/holiday-direction.js';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  roomsProblem,
  sameRoomsOf,
} from './room-search.js';
```

Стало:

```ts
  roomsProblem,
  type RoomParty,
  sameRoomsOf,
} from './room-search.js';
import {
  cheaperCity,
  cheapestHotels,
  COMPARE_DEPARTURES_MAX,
  comparePlacements,
} from './compare-departures.js';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
/** The days before and after the customer's dates `find_hotel_tours` looks at when they have none. */
```

Стало:

```ts
/**
 * What compare_departures takes (stage 10, part 35b): the hotel spoken of (none — the search of the
 * conversation), the cities, and the dates, party and rooms of the search before.
 */
const CompareDeparturesInput = z.object({
  hotel: z
    .string()
    .min(2)
    .max(80)
    .nullable()
    .describe(
      'Отель, о котором уже говорили, как назван в диалоге; null — отеля нет: сравнить самые дешёвые туры по условиям прошлого поиска',
    ),
  country: Name.nullable().describe('Страна прошлого поиска; null — страна отеля'),
  resort: Name.nullable().describe('Курорт отеля, если назван; null — любой'),
  direction: z
    .string()
    .max(60)
    .nullable()
    .describe('Без отеля — direction прошлого поиска search_tours; иначе null'),
  departures: z
    .array(Name)
    .min(2)
    .max(COMPARE_DEPARTURES_MAX)
    .describe(
      'Города вылета для сравнения: названные клиентом; назван один — он и город прошлого поиска',
    ),
  check_in_from: IsoDate.describe('Первая дата вылета прошлого поиска'),
  check_in_to: IsoDate.describe('Последняя дата вылета; не дальше 30 дней от первой'),
  nights_from: z.int().min(1).max(SEARCH_MAX_NIGHTS),
  nights_to: z.int().min(1).max(SEARCH_MAX_NIGHTS),
  adults: z
    .int()
    .min(1)
    .max(SEARCH_MAX_ADULTS * ROOMS_MAX),
  children_ages: z
    .array(z.int().min(0).max(SEARCH_MAX_CHILD_AGE))
    .max(SEARCH_MAX_CHILDREN * ROOMS_MAX),
  rooms: z
    .array(
      z.object({
        adults: z.int().min(1).max(SEARCH_MAX_ADULTS),
        children_ages: z.array(z.int().min(0).max(SEARCH_MAX_CHILD_AGE)).max(SEARCH_MAX_CHILDREN),
      }),
    )
    .min(ROOMS_MIN)
    .max(ROOMS_MAX)
    .nullable()
    .describe('Компания в разных номерах — те же номера, что в прошлом поиске; иначе null'),
  stars: z
    .array(z.int().min(1).max(5))
    .max(5)
    .describe('Без отеля — звёзды прошлого поиска; пустой список — 4–5★'),
});

/** The days before and after the customer's dates `find_hotel_tours` looks at when they have none. */
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
/** A destination for the head of a list: Cyrillic words (stage 6, part 5h — «China из Бишкека»). */
const CYRILLIC_PLACE = /^\p{Script=Cyrillic}[\p{Script=Cyrillic}\s-]{0,39}$/u;
```

Стало:

```ts
/** A destination for the head of a list: Cyrillic words (stage 6, part 5h — «China из Бишкека»). */
const CYRILLIC_PLACE = /^\p{Script=Cyrillic}[\p{Script=Cyrillic}\s-]{0,39}$/u;
/** The mark of an island before its name (Kompas's region «о. Хайнань»): not in the head of a list. */
const ISLAND_MARK = /^(?:о\.|о-в|остров)\s*/iu;
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
 * of Russian letters only) — else the one resort of the offers, else the resort or the country
 * searched — in Russian only; null for none.
 */
function listPlace(
  places: readonly (string | null)[],
  query: { country: string; resorts: readonly string[] },
  offers: readonly { resortName: string }[],
): string | null {
  const russian = (name: string | null | undefined) => {
    const text = name === null || name === undefined ? '' : plain(name, 40);
    return CYRILLIC_PLACE.test(text) ? text : undefined;
  };
  const resorts = new Set(offers.map((offer) => plain(offer.resortName, 40)));
  return (
    places.map((one) => russian(one)).find((one) => one !== undefined) ??
    (resorts.size === 1 ? russian([...resorts][0]) : undefined) ??
```

Стало:

```ts
 * of Russian letters only) — else the one resort of the offers, else the resort or the country
 * searched — in Russian only; null for none. Stage 10, part 35b (the task of 26.11: the island's
 * list headed «Санья бэй из Алматы»): the mark of an island off its name («о. Хайнань» —
 * «Хайнань»), and a place the model passed (all but the first of `places`) that names some of the
 * resorts of a list of several, not all, heads it not.
 */
function listPlace(
  places: readonly (string | null)[],
  query: { country: string; resorts: readonly string[] },
  offers: readonly { resortName: string }[],
): string | null {
  const russian = (name: string | null | undefined) => {
    const text =
      name === null || name === undefined ? '' : plain(name, 40).replace(ISLAND_MARK, '');
    return CYRILLIC_PLACE.test(text) ? text : undefined;
  };
  const resorts = new Set(offers.map((offer) => plain(offer.resortName, 40)));
  const partOf = (name: string) => {
    const named = [...resorts].filter((resort) => namesPlace(name, [resort])).length;
    return resorts.size > 1 && named > 0 && named < resorts.size;
  };
  return (
    places
      .map((one, at) => {
        const text = russian(one);
        return text !== undefined && (at === 0 || !partOf(text)) ? text : undefined;
      })
      .find((one) => one !== undefined) ??
    (resorts.size === 1 ? russian([...resorts][0]) : undefined) ??
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
/** What the model is told of the variants of a hotel found (stage 6, part 5e). */
```

Стало:

```ts
/** What the model reads of `compare_departures` (stage 10, part 35b). */
const COMPARE_DESCRIPTION =
  'Сравнивает цены из двух-трёх городов вылета. Вызывай вместо search_tours и find_hotel_tours, когда клиент спрашивает, откуда дешевле («Алматы или Бишкек?»), или «а из Алматы?» об отеле, о котором уже говорили. hotel - этот отель; null - отеля нет: сравниваются самые дешёвые туры по условиям прошлого поиска (country, direction, stars). departures - города: названные клиентом; назван один - он и город прошлого поиска. Даты, ночи, состав и номера (rooms) - те же, что в прошлом поиске. По каждому городу (departures): found - price за всех (несколько номеров - сумма, rooms - каждый номер), check_in, nights, room, meal, airline; без отеля - price_from и hotels (самые дешёвые); nothing_found - из этого города туров на эти даты нет; not_sold - из этого города это направление не продаётся; rooms_not_matched - всех номеров сразу нет; unknown_city - такого города вылета нет (options - какие есть); failed - поставщик не ответил. same_placement: false - одного и того же номера и даты во всех городах нет, показаны самые дешёвые. tours_differ: true - номера из разных туров поставщика: можно ли оформить их вместе, подтвердит менеджер. cheaper_departure, difference - какой город дешевле и на сколько. Список клиенту не отправляется, номеров у вариантов нет. Цены - только из ответа.';
/** What the model is told with the prices of the cities (stage 10, part 35b). */
const COMPARED =
  'Список клиенту не отправлен. Ответь одним сообщением: по строке на город - город и цена (price; без отеля - «от» price_from), затем какой дешевле (cheaper_departure, difference). Город без туров (nothing_found, not_sold, rooms_not_matched) назови прямо: оттуда на эти даты туров нет. same_placement: false - скажи, что номера или даты в городах разные, и назови room каждого. tours_differ: true - скажи, что номера из разных туров и оформить их вместе подтвердит менеджер. Другие отели не предлагай и не пиши «в подборке нет». Клиент выбрал город: отель в одном номере - find_hotel_tours с этим отелем и departure; без отеля - search_tours с этим departure (и rooms, если они есть); отель в нескольких номерах - предложи оформить через менеджера (handoff_to_human: отель, город, даты, номера и цена).';
const COMPARE_CITIES = 'Two or three different cities of departure';
const COMPARE_COUNTRY = 'The hotel, or the country of the search without one';

/** A variant of a city compared (stage 10, part 35b) as the model reads it. */
function comparedView(offer: StoredOffer) {
  const rooms = roomsOf(offer.raw);
  return {
    price: formatMoney(offer.price, offer.currency),
    price_kgs: formatKgs(offer.priceKgs),
    check_in: offer.checkIn,
    nights: offer.nights,
    room: rooms === undefined ? plain(offer.room, 100) : null,
    meal: plain(offer.meal, 40),
    ...(rooms === undefined
      ? {}
      : {
          rooms: rooms.map(
            (room) =>
              `${partyWords(room.adults, room.childrenAges)}: ${plain(room.room, 100)}, ${plain(room.meal, 40)} - ${formatMoney(room.price, room.currency)}`,
          ),
        }),
    airline: airlineOf(readOfferRaw(offer.raw).tour) ?? null,
  };
}

/** What compare_departures found from a city (stage 10, part 35b). */
type CityFound =
  | { city: string; status: 'found'; offers: StoredOffer[]; partial: boolean; toursDiffer: boolean }
  | {
      city: string;
      status: 'nothing_found' | 'not_sold' | 'failed' | 'rooms_not_matched';
      partial?: boolean;
    }
  | { city: string; status: 'unknown_city'; options: string[] };

/** What compare_departures asks of each city (#cityOffers). */
interface CityAsk {
  parties: readonly RoomParty[];
  /** The rooms of a company; null — the party in one room. */
  rooms: readonly RoomParty[] | null;
  party: RoomParty;
  request: (city: string, party: RoomParty) => SearchQueryInput;
  hotel: HotelCandidate | undefined;
  /** The direction of the search without a hotel; none — of the hotel. */
  scope: Pick<SearchOptions, 'direction' | 'destination'> | undefined;
  searchOffers: (
    searchId: string,
    limit: number,
    scope?: Pick<SearchOptions, 'direction' | 'destination'>,
  ) => Promise<StoredOffer[]>;
  conversationId: string;
  pageSize: number;
  rates: KgsRates;
}

/** What the model is told of the variants of a hotel found (stage 6, part 5e). */
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      // Stage 9, part 7: last, the cache of the prompt resets once.
      this.#chooseOffers(),
    ];
```

Стало:

```ts
      // Stage 9, part 7: last, the cache of the prompt resets once.
      this.#chooseOffers(),
      // Stage 10, part 35b: last, the cache of the prompt resets once.
      this.#compareDepartures(),
    ];
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  #handoffToHuman() {
```

Стало:

```ts
  /**
   * The prices from two or three cities of departure (stage 10, part 35b — the task of 26.11:
   * «Откуда дешевле будет, Алматы или Бишкек» about Pullman Ocean View, two rooms; the bot searched
   * the other hotels of Almaty, said «Pullman в подборке нет» and sent a new list): each city searched
   * with the same dates, party and rooms — of one hotel (the hotel named, as find_hotel_tours finds
   * it), or of the country in the direction of the search with its stars —, each party a search of
   * its own and the rooms put together as search_tours puts them (combineRooms; of no one tour —
   * across the tours, `tours_differ`); of a hotel — the variant of the same placement in every city
   * (comparePlacements), else the cheapest of each; without — the cheapest hotels of each city.
   * Nothing is numbered and no list goes: the model tells the prices in one message.
   */
  #compareDepartures() {
    return tool({
      name: 'compare_departures',
      description: COMPARE_DESCRIPTION,
      schema: CompareDeparturesInput,
      run: async (input, context) => {
        const stops = await this.#stops();
        const named = [input.country, input.resort].filter(
          (name): name is string => name !== null && name.trim() !== '',
        );
        const stoppedName = named.find((name) => isStopped(name, stops));
        if (stoppedName !== undefined) return stoppedOutcome(stoppedName, stops);
        // Each city once, as the customer wrote it.
        const cities = [
          ...new Map(
            input.departures
              .map((city) => city.trim())
              .filter((city) => city !== '')
              .map((city) => [normalizeName(city), city] as const),
          ).values(),
        ];
        if (cities.length < 2) return badRequest('departures', COMPARE_CITIES);
        let hotel: HotelCandidate | undefined;
        if (input.hotel !== null && input.hotel.trim() !== '') {
          const candidates = await this.hotelFinder.find(input.hotel, {
            country: input.country,
            resort: input.resort,
          });
          const [first] = candidates;
          if (first === undefined) {
            return { output: { status: 'hotel_unknown', message: HOTEL_UNKNOWN } };
          }
          const one =
            candidates.length === 1 || (first.exact && !candidates.slice(1).some((it) => it.exact));
          if (!one) {
            return {
              output: {
                status: 'several_hotels',
                hotels: candidates.slice(0, HOTEL_CANDIDATES_FOR_AI).map(hotelView),
                message: HOTEL_SEVERAL,
              },
            };
          }
          if (isStopped(first.country, stops) || isStopped(first.resort, stops)) {
            return stoppedOutcome(first.country, stops);
          }
          hotel = first;
        }
        const country = hotel?.country ?? input.country?.trim() ?? '';
        if (country === '') return badRequest('country', COMPARE_COUNTRY);
        const party: RoomParty = { adults: input.adults, childrenAges: input.children_ages };
        const rooms =
          input.rooms === null
            ? null
            : input.rooms.map((room) => ({
                adults: room.adults,
                childrenAges: room.children_ages,
              }));
        if (rooms !== null) {
          const problem = roomsProblem(rooms, input.adults, input.children_ages);
          if (problem !== null) return badRequest('rooms', problem);
        } else if (
          input.adults > SEARCH_MAX_ADULTS ||
          input.children_ages.length > SEARCH_MAX_CHILDREN
        ) {
          return badRequest('rooms', ROOMS_NEEDED);
        }
        const searchOffers = this.search.searchOffers?.bind(this.search);
        if (searchOffers === undefined) return failed('search_unavailable');
        const [pageSize, rates, starsSetting] = await Promise.all([
          this.settings.get('search.offersForAi'),
          this.settings.get('business.kgsRates'),
          settingOf(this.settings, 'search.defaultStars'),
        ]);
        // Of one hotel — any stars, as find_hotel_tours; else those of the search, the agency's
        // by default, as search_tours.
        const stars =
          hotel !== undefined
            ? []
            : input.stars.length === 0
              ? starsFrom(starsSetting)
              : input.stars;
        const request = (city: string, one: RoomParty): SearchQueryInput => ({
          departure: city,
          country,
          resorts: [],
          checkIn: { from: input.check_in_from, to: input.check_in_to },
          nights: { from: input.nights_from, to: input.nights_to },
          adults: one.adults,
          childrenAges: [...one.childrenAges],
          meals: [],
          stars,
        });
        const parties = rooms === null ? [party] : distinctParties(rooms);
        // Read once: the requests of the other cities and parties differ in them only.
        const checked = SearchQuerySchema.safeParse(request(cities[0]!, parties[0]!));
        if (!checked.success) {
          const issue = checked.error.issues[0]!;
          return badRequest(searchField(issue.path), issue.message);
        }
        const ask: CityAsk = {
          parties,
          rooms,
          party,
          request,
          hotel,
          scope:
            hotel === undefined ? { direction: input.direction, destination: null } : undefined,
          searchOffers,
          conversationId: context.conversationId,
          pageSize,
          rates,
        };
        const found: CityFound[] = [];
        const startedAt = Date.now();
        try {
          for (const city of cities) {
            // Past the limit no city is begun (the turn has 240 s): told as not answered.
            if (found.length > 0 && Date.now() - startedAt > ROOMS_SEARCH_LIMIT_MS) {
              found.push({ city, status: 'failed' });
              continue;
            }
            found.push(await this.#cityOffers(city, ask));
          }
        } catch (error) {
          if (!(error instanceof SearchQueryError)) throw error;
          const issue = error.issues[0];
          return badRequest(searchField(issue?.path ?? []), issue?.message ?? 'Invalid request');
        }
        const offers = found.map((one) => (one.status === 'found' ? one.offers : []));
        const compared = hotel === undefined ? undefined : comparePlacements(offers);
        const hotels = offers.map((own) => cheapestHotels(own));
        const variant = (at: number) =>
          compared === undefined ? hotels[at]![0] : compared.picked[at];
        // The cheaper city of one placement only: of rooms that differ the prices are told, not compared.
        const cheaper =
          compared?.samePlacement === false
            ? undefined
            : cheaperCity(found.map((_, at) => variant(at)));
        return {
          output: {
            status: 'compared',
            ...(hotel === undefined || compared === undefined
              ? {}
              : { hotel: hotelView(hotel), same_placement: compared.samePlacement }),
            departures: found.map((one, at) => {
              const head = {
                departure: plain(one.city, SEARCH_NAME_MAX_LENGTH),
                status: one.status,
              };
              if (one.status === 'unknown_city') return { ...head, options: one.options };
              if (one.status !== 'found') {
                return { ...head, ...(one.partial === true ? { partial: true } : {}) };
              }
              const marks = {
                ...(one.partial ? { partial: true } : {}),
                ...(one.toursDiffer ? { tours_differ: true } : {}),
              };
              if (compared !== undefined) {
                return { ...head, ...comparedView(compared.picked[at]!), ...marks };
              }
              const own = hotels[at]!;
              return {
                ...head,
                price_from: formatMoney(own[0]!.price, own[0]!.currency),
                price_from_kgs: formatKgs(own[0]!.priceKgs),
                hotels: own.map((offer) => ({
                  hotel: hotelNameForAi(offer.hotelName),
                  stars: offer.stars,
                  resort: plain(offer.resortName, SEARCH_NAME_MAX_LENGTH),
                  ...comparedView(offer),
                })),
                ...marks,
              };
            }),
            ...(cheaper === undefined
              ? {}
              : {
                  cheaper_departure: plain(found[cheaper.at]!.city, SEARCH_NAME_MAX_LENGTH),
                  difference: formatMoney(cheaper.by, variant(cheaper.at)!.currency),
                }),
            message: COMPARED,
          },
        };
      },
    });
  }

  /**
   * The variants of one city compared (#compareDepartures, stage 10, part 35b): each party's search
   * from the city — of the hotel, or of the country in the direction of the search — read whole by
   * price (searchOffers, in the scope of the list without a hotel), the rooms of a company put
   * together (combineRooms; of no one tour — across the tours).
   */
  async #cityOffers(city: string, ask: CityAsk): Promise<CityFound> {
    const offersOf = new Map<string, StoredOffer[]>();
    const direction = ask.scope?.direction ?? null;
    let partial = false;
    for (const one of ask.parties) {
      const got = await this.search.search(SearchQuerySchema.parse(ask.request(city, one)), {
        conversationId: ask.conversationId,
        pageSize: ask.pageSize,
        forAi: true,
        ...(ask.hotel === undefined ? {} : { hotel: { key: ask.hotel.key, at: ask.hotel.at } }),
        ...(direction === null ? {} : { direction }),
      });
      if (got.kind === 'unknown') {
        return got.field === 'departure'
          ? { city, status: 'unknown_city', options: got.options.slice(0, UNKNOWN_OPTIONS_FOR_AI) }
          : { city, status: 'not_sold' };
      }
      if (got.kind === 'unavailable' || allFailed(got)) return { city, status: 'failed' };
      partial ||= got.partial;
      if (got.total === 0)
        return { city, status: 'nothing_found', ...(partial ? { partial } : {}) };
      offersOf.set(partyKey(one), await ask.searchOffers(got.searchId, ROOM_OFFERS_MAX, ask.scope));
    }
    if (ask.rooms === null) {
      const offers = offersOf.get(partyKey(ask.party)) ?? [];
      return offers.length === 0
        ? { city, status: 'nothing_found', ...(partial ? { partial } : {}) }
        : { city, status: 'found', offers, partial, toursDiffer: false };
    }
    const together = combineRooms(ask.rooms, offersOf, ask.party, undefined, ask.rates);
    if (together.length > 0) {
      return { city, status: 'found', offers: together, partial, toursDiffer: false };
    }
    // The rooms of no one tour (the task of 26.11: Almaty's two rooms of Pullman — «Санья из
    // Алматы (BLOCK)» and «Санья из Алматы + Лечение (BLOCK)»): across the tours, told so.
    const apart = combineRooms(ask.rooms, offersOf, ask.party, undefined, ask.rates, false);
    return apart.length > 0
      ? { city, status: 'found', offers: apart, partial, toursDiffer: true }
      : { city, status: 'rooms_not_matched', ...(partial ? { partial } : {}) };
  }

  #handoffToHuman() {
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
Клиент сказал, что график или варианты из его города не подходят, или спросил сам, — не переспрашивай: сразу вызови search_tours с этим departure и первой строкой скажи, что это вылет из другого города; из его города
```

Стало:

```ts
Клиент сказал, что график или варианты из его города не подходят, или просит искать из другого города, — не переспрашивай: сразу вызови search_tours с этим departure и первой строкой скажи, что это вылет из другого города; спрашивает, откуда дешевле, или «а из Алматы?» — не новая подборка: compare_departures (об отеле, о котором говорили, — с ним); из его города
```

Применение: `node $T/apply-step.mjs $P 1 3 .`, `node $T/apply-edits.mjs $P 1 . 3`.

- [ ] **Step 4: Хеш правил**

Хеш `AI_RULES` в `settings-in-texts.spec` — из его вывода после шага 3.

#### Правка `apps/api/src/ai/settings-in-texts.spec.ts`

Было:

```ts
      // part 35a: no rating of the guests, the rule of a question of the rating.
    ).toBe('596651c5f16e0faca3f2275feb76973779082640114a9cbf7e57e80be01adb45');
```

Стало:

```ts
      // part 35a: no rating of the guests, the rule of a question of the rating;
      // part 35b: «откуда дешевле» — compare_departures, a search from another city when asked.
    ).toBe('8a9f10b0f701e72c021a14776a1b4b659f36b2a2c30844ed2e19fba737f7acf0');
```

Размер правил (`prompt-additions.spec`, «within 5 %»): строка «Время рейсов…» длиннее на 148 знаков (вывод: 21 870 при пределе 21 722,65).

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
    // Stage 10, part 35a: no rating of the guests named, a question of the rating, +211.
    expect(now).toBeLessThanOrEqual(
      AI_RULES_BEFORE * 1.05 + 242 + 328 + 141 + 228 + 52 + 469 + 188 + 104 + 170 + 116 + 14 + 211,
    );
```

Стало:

```ts
    // Stage 10, part 35a: no rating of the guests named, a question of the rating, +211.
    // Stage 10, part 35b: «откуда дешевле» — compare_departures, a search from another city when asked, +148.
    expect(now).toBeLessThanOrEqual(
      AI_RULES_BEFORE * 1.05 +
        242 +
        328 +
        141 +
        228 +
        52 +
        469 +
        188 +
        104 +
        170 +
        116 +
        14 +
        211 +
        148,
    );
```

Применение: `node $T/apply-edits.mjs $P 1 . 4`.

- [ ] **Step 5: Тесты проходят, типы, линтер, коммит**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
pnpm exec vitest run apps/api/src/ai 2>&1 | grep -E "Test Files |Tests |FAIL"
for f in ai-tools ai-turn test-chat-runner; do echo "== $f"; pnpm exec vitest run apps/api/test/$f.int-spec.ts 2>&1 | grep -E "Tests |FAIL"; done
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec prettier --check
git add -A apps/api
git commit -m "feat(ai): compare_departures - the prices of a hotel or of a search from two or three cities, the same placement, the rooms of a company; the head of a list of several resorts; «откуда дешевле» in the rules

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `types-ok`; тесты проходят; `eslint-ok`; prettier — чисто.

---

### Task 2: Тексты продаж: «отлично» — не согласие, «пока думаем», сравнение городов (миграция 0075)

**Files:**
- Create: `apps/api/drizzle/0075_sales_compare_departures.sql`, `apps/api/drizzle/meta/0075_snapshot.json` (копия `0074_snapshot.json` с новыми `id`/`prevId`), `apps/api/src/ai/prompt-additions-compare.spec.ts`
- Modify: `apps/api/drizzle/meta/_journal.json`, `apps/api/src/ai/prompt-additions.ts` (`SALES_AGREEMENT_LINES`, `SALES_COMPARE`), `apps/api/test/migrate.int-spec.ts`, `apps/api/test/prompts-store.int-spec.ts`, `apps/api/test/prompts-api.int-spec.ts`, `apps/api/test/ai-context.int-spec.ts`, `apps/api/test/ai-tables.int-spec.ts`, `apps/api/test/hotel-tables.int-spec.ts`, `apps/api/test/deals-transfer.int-spec.ts`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/ai/prompt-additions-compare.spec.ts`:

```ts
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SALES_AGREEMENT_LINES, SALES_COMPARE } from './prompt-additions.js';

const MIGRATION_0075 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0075_sales_compare_departures.sql'),
  'utf8',
);
/** The texts of a migration between `$prompt$`, in their order. */
const quotedIn = (sql: string) =>
  [...sql.matchAll(/\$prompt\$([\s\S]*?)\$prompt\$/g)].map((one) => one[1]);

describe('«отлично» is no consent, «пока думаем» is left alone, the cities compared (stage 10, part 35b)', () => {
  it('is the text of migration 0075, word for word: the three lines changed, the block added to the active text once', () => {
    expect(quotedIn(MIGRATION_0075)).toEqual([
      ...SALES_AGREEMENT_LINES.flat(),
      SALES_COMPARE,
      SALES_COMPARE.split('\n')[0],
    ]);
    expect(MIGRATION_0075).toContain(`WHERE "key" = 'system.sales' AND "active"`);
  });

  it('asks the name only of a customer who takes the variant, and presses nobody who thinks', () => {
    const [interest, thinks, details] = SALES_AGREEMENT_LINES;
    expect(interest![0]).toContain('«Напишите имя и фамилию');
    expect(interest![1]).not.toContain('Напишите имя');
    expect(interest![1]).toContain(
      'Имя и фамилию спрашивай, только когда клиент сказал, что берёт вариант',
    );
    expect(thinks![0]).toContain('что смущает');
    expect(thinks![1]).toContain('Не спрашивай, что смущает');
    expect(thinks![1]).not.toMatch(/спроси одним вопросом/iu);
    expect(details![0]).toContain('(спросить имя)');
    expect(details![1]).not.toContain('(спросить имя)');
    for (const words of [
      '«Отлично»',
      'compare_departures',
      'одним сообщением',
      '«В подборке нет»',
      'find_hotel_tours',
    ]) {
      expect([words, SALES_COMPARE.includes(words)]).toEqual([words, true]);
    }
  });

  it('has short hyphens only, a line of the block a rule', () => {
    for (const text of [...SALES_AGREEMENT_LINES.map(([, now]) => now), SALES_COMPARE]) {
      expect([text, /[—–]/u.test(text)]).toEqual([text, false]);
    }
    for (const line of SALES_COMPARE.split('\n').slice(1)) {
      expect([line, line.startsWith('- ')]).toEqual([line, true]);
    }
  });
});
```

Счётчики миграций и версий `system.sales` (0075 — 76-я миграция, 16-я версия продаж в миграциях; на базе после всех миграций — 20-я по счёту версий текста):

```bash
sed -i '' \
  -e "s/{ count: '75' }/{ count: '76' }/" \
  -e 's/{ applied: 75 }/{ applied: 76 }/' \
  -e 's/part 35a: 0074\.$/part 35a: 0074; part 35b: 0075./' \
  -e 's/toEqual({ applied: 24 })/toEqual({ applied: 25 })/' \
  -e 's/toEqual({ applied: 21 })/toEqual({ applied: 22 })/' \
  -e 's/toEqual({ applied: 20 })/toEqual({ applied: 21 })/' \
  -e 's/toEqual({ applied: 15 })/toEqual({ applied: 16 })/' \
  -e 's/toEqual({ applied: 13 })/toEqual({ applied: 14 })/' \
  apps/api/test/migrate.int-spec.ts
perl -0pi -e 's/      \/\/ Migration 0074 \(stage 10, part 35a\)\.\n      \{ version: 15, active: true \},/      \/\/ Migration 0075 (stage 10, part 35b).\n      { version: 16, active: true },\n      \/\/ Migration 0074 (stage 10, part 35a).\n      { version: 15, active: false },/g' apps/api/test/prompts-store.int-spec.ts
grep -c "count: '76'" apps/api/test/migrate.int-spec.ts; grep -c "part 35b: 0075" apps/api/test/migrate.int-spec.ts; grep -c "Migration 0075 (stage 10, part 35b)" apps/api/test/prompts-store.int-spec.ts
```

Expected: `4`, `6`, `2`.

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
  SALES_NEW_CONDITION,
  SALES_NO_RATING,
```

Стало:

```ts
  SALES_AGREEMENT_LINES,
  SALES_COMPARE,
  SALES_NEW_CONDITION,
  SALES_NO_RATING,
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      // Migration 0074 (stage 10, part 35a): no rating of the guests.
      { key: 'system.sales', version: 15, active: true },
```

Стало:

```ts
      // Migration 0074 (stage 10, part 35a): no rating of the guests.
      { key: 'system.sales', version: 15, active: false },
      // Migration 0075 (stage 10, part 35b): «отлично» is no consent, the cities compared.
      { key: 'system.sales', version: 16, active: true },
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // 0074 (part 35a): that text, the lines of the rating changed, and the block of the rating;
    // before them — as was.
    expect(all.at(-1)).toMatchObject({ version: 19, active: true });
    expect(all.at(-1)!.content).toBe(
      `${SALES_RATING_LINES.reduce((text, [was, now]) => text.replace(was, now), all.at(-2)!.content)}\n\n${SALES_NO_RATING}`,
    );
    expect(all.at(-1)!.content.replace(SALES_NO_RATING, '')).not.toMatch(
      /оценк|отзыв|рейтинг|Booking/iu,
    );
    expect(all.at(-2)).toMatchObject({ version: 18, active: false });
    expect(all.at(-2)!.content).toBe(`${all.at(-3)!.content}\n\n${SALES_NEW_CONDITION}`);
    expect(all.at(-3)).toMatchObject({ version: 17, active: false });
    expect(all.at(-3)!.content).toBe(
      all.at(-4)!.content.replace(SALES_CHARTER_AIRLINE[0], SALES_CHARTER_AIRLINE[1]),
    );
    expect(all.at(-3)!.content).not.toBe(all.at(-4)!.content);
    expect(all.at(-4)).toMatchObject({ version: 16, active: false });
    expect(all.at(-4)!.content).toBe(`${all.at(-5)!.content}\n\n${SALES_FIRST_LIST}`);
    expect(all.at(-5)).toMatchObject({ version: 15, active: false });
    expect(all.at(-5)!.content).toBe(`${all.at(-6)!.content}\n\n${SALES_CHARTER}`);
    const sales = all.slice(0, -5);
```

Стало:

```ts
    // 0074 (part 35a): that text, the lines of the rating changed, and the block of the rating;
    // 0075 (part 35b): that text, the lines of the name and of «подумаю» changed, and the block of
    // the comparison of the cities; before them — as was.
    expect(all.at(-1)).toMatchObject({ version: 20, active: true });
    for (const [was] of SALES_AGREEMENT_LINES) expect(all.at(-2)!.content).toContain(was);
    expect(all.at(-1)!.content).toBe(
      `${SALES_AGREEMENT_LINES.reduce((text, [was, now]) => text.replace(was, now), all.at(-2)!.content)}\n\n${SALES_COMPARE}`,
    );
    expect(all.at(-1)!.content).not.toMatch(/спроси одним вопросом, что смущает/iu);
    expect(all.at(-2)).toMatchObject({ version: 19, active: false });
    expect(all.at(-2)!.content).toBe(
      `${SALES_RATING_LINES.reduce((text, [was, now]) => text.replace(was, now), all.at(-3)!.content)}\n\n${SALES_NO_RATING}`,
    );
    expect(all.at(-2)!.content.replace(SALES_NO_RATING, '')).not.toMatch(
      /оценк|отзыв|рейтинг|Booking/iu,
    );
    expect(all.at(-3)).toMatchObject({ version: 18, active: false });
    expect(all.at(-3)!.content).toBe(`${all.at(-4)!.content}\n\n${SALES_NEW_CONDITION}`);
    expect(all.at(-4)).toMatchObject({ version: 17, active: false });
    expect(all.at(-4)!.content).toBe(
      all.at(-5)!.content.replace(SALES_CHARTER_AIRLINE[0], SALES_CHARTER_AIRLINE[1]),
    );
    expect(all.at(-4)!.content).not.toBe(all.at(-5)!.content);
    expect(all.at(-5)).toMatchObject({ version: 16, active: false });
    expect(all.at(-5)!.content).toBe(`${all.at(-6)!.content}\n\n${SALES_FIRST_LIST}`);
    expect(all.at(-6)).toMatchObject({ version: 15, active: false });
    expect(all.at(-6)!.content).toBe(`${all.at(-7)!.content}\n\n${SALES_CHARTER}`);
    const sales = all.slice(0, -6);
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      // 0074 (stage 10, part 35a).
      'system.sales 15 true',
```

Стало:

```ts
      // 0074 (stage 10, part 35a).
      'system.sales 15 false',
      // 0075 (stage 10, part 35b).
      'system.sales 16 true',
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    expect((await sales()).filter((row) => row.active)).toEqual([
      { version: 51, active: true, content: `Свои правила продаж.\n\n${SALES_NO_RATING}` },
    ]);
  });
});
```

Стало:

```ts
    expect((await sales()).filter((row) => row.active)).toEqual([
      { version: 51, active: true, content: `Свои правила продаж.\n\n${SALES_NO_RATING}` },
    ]);
  });

  it('asks no name on «отлично», presses nobody who thinks and compares the cities, once: 0075 run again changes nothing, an owner’s text gets the block (stage 10, part 35b)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0074_sales_no_rating');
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
    const of0074 = (await sales()).find((row) => row.active)!;
    // The text of the dialogue of 26.11: the name asked on any interest, «что смущает» asked.
    for (const [was] of SALES_AGREEMENT_LINES) expect(of0074.content).toContain(was);

    const upTo0075 = await migrationsUpTo('0075_sales_compare_departures');
    try {
      expect(await runMigrations(url, { migrationsFolder: upTo0075.folder })).toEqual({
        applied: 1,
      });
    } finally {
      await upTo0075.remove();
    }

    const changed = SALES_AGREEMENT_LINES.reduce(
      (text, [was, now]) => text.replace(was, now),
      of0074.content,
    );
    expect(changed).not.toMatch(/спроси одним вопросом, что смущает/iu);
    expect(changed).not.toContain('(спросить имя)');
    expect(changed).not.toContain('«Напишите имя и фамилию');
    // The rule of a customer ready to book stays: the name is asked then.
    expect(changed).toContain('15. Клиент готов бронировать - спроси, на чьё имя оформить заявку');
    const after = await sales();
    expect(after.filter((row) => row.active)).toEqual([
      { version: of0074.version + 1, active: true, content: `${changed}\n\n${SALES_COMPARE}` },
    ]);
    const sql = await readFile(
      join(MIGRATIONS_FOLDER, '0075_sales_compare_departures.sql'),
      'utf8',
    );
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      const run0075 = async () => {
        for (const statement of sql.split('--> statement-breakpoint')) {
          await client.query(statement);
        }
      };
      await run0075();
      expect(await sales()).toEqual(after);
      // An administrator's text without the lines and the block gets the block, once.
      await client.query("UPDATE prompts SET active = false WHERE key = 'system.sales'");
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.sales', 50, 'Свои правила продаж.', true)",
      );
      await run0075();
      await run0075();
    } finally {
      await client.end();
    }
    expect((await sales()).filter((row) => row.active)).toEqual([
      { version: 51, active: true, content: `Свои правила продаж.\n\n${SALES_COMPARE}` },
    ]);
  });
});
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
  // Stage 10, part 35a: no rating of the guests.
  const run0074 = async () => {
    const sql = (
      await readFile(new URL('../drizzle/0074_sales_no_rating.sql', import.meta.url), 'utf8')
    ).split('--> statement-breakpoint');
    for (const statement of sql) await pool.query(statement);
    store.invalidate();
  };
```

Стало:

```ts
  // Stage 10, part 35a: no rating of the guests.
  const run0074 = async () => {
    const sql = (
      await readFile(new URL('../drizzle/0074_sales_no_rating.sql', import.meta.url), 'utf8')
    ).split('--> statement-breakpoint');
    for (const statement of sql) await pool.query(statement);
    store.invalidate();
  };

  // Stage 10, part 35b: «отлично» is no consent, the cities compared.
  const run0075 = async () => {
    const sql = (
      await readFile(
        new URL('../drizzle/0075_sales_compare_departures.sql', import.meta.url),
        'utf8',
      )
    ).split('--> statement-breakpoint');
    for (const statement of sql) await pool.query(statement);
    store.invalidate();
  };
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
          // (part 34b): the thirteenth; 0073 (part 34c): the fourteenth; 0074 (part 35a): the
          // fifteenth.
          'system.sales': 15,
```

Стало:

```ts
          // (part 34b): the thirteenth; 0073 (part 34c): the fourteenth; 0074 (part 35a): the
          // fifteenth; 0075 (part 35b): the sixteenth.
          'system.sales': 16,
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    await run0074();
    expect((await sales()).version).toBe(15);
  });
```

Стало:

```ts
    await run0074();
    expect((await sales()).version).toBe(15);
    await run0075();
    expect((await sales()).version).toBe(16);
  });
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    await run0074();
    expect(await versionsOf('system.sales')).toHaveLength(15);
```

Стало:

```ts
    await run0074();
    await run0075();
    expect(await versionsOf('system.sales')).toHaveLength(16);
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    // (part 32c), thirteen since 0072 (part 34b), fourteen since 0073 (part 34c), fifteen since
    // 0074 (part 35a).
    expect(await versionsOf('system.sales')).toEqual([
      { version: 17, active: true },
      { version: 16, active: false },
```

Стало:

```ts
    // (part 32c), thirteen since 0072 (part 34b), fourteen since 0073 (part 34c), fifteen since
    // 0074 (part 35a), sixteen since 0075 (part 35b).
    expect(await versionsOf('system.sales')).toEqual([
      { version: 18, active: true },
      { version: 17, active: false },
      { version: 16, active: false },
```

#### Правка `apps/api/test/prompts-api.int-spec.ts`

Было:

```ts
      Array.from({ length: PROMPT_VERSIONS_PAGE_SIZE }, (_, index) => 35 - index),
    );
    expect(first.versions[0]).toMatchObject({ active: true, length: 'Версия 21'.length });
    expect(first.versions[0]!.createdBy).toBe(admin.manager.name);
    expect(first.nextBefore).toBe(16);
```

Стало:

```ts
      Array.from({ length: PROMPT_VERSIONS_PAGE_SIZE }, (_, index) => 36 - index),
    );
    expect(first.versions[0]).toMatchObject({ active: true, length: 'Версия 21'.length });
    expect(first.versions[0]!.createdBy).toBe(admin.manager.name);
    expect(first.nextBefore).toBe(17);
```

#### Правка `apps/api/test/prompts-api.int-spec.ts`

Было:

```ts
    // 34c), the fifteenth of 0074 (part 35a).
    expect(second).toEqual({
      versions: [
        expect.objectContaining({ version: 15, active: false }),
```

Стало:

```ts
    // 34c), the fifteenth of 0074 (part 35a), the sixteenth of 0075 (part 35b).
    expect(second).toEqual({
      versions: [
        expect.objectContaining({ version: 16, active: false }),
        expect.objectContaining({ version: 15, active: false }),
```

#### Правка `apps/api/test/ai-context.int-spec.ts`

Было:

```ts
      // And 0069 (part 31), 0071 (part 32c), 0072 (part 34b), 0073 (part 34c), 0074 (part 35a).
      'system.sales': 15,
```

Стало:

```ts
      // And 0069 (part 31), 0071 (part 32c), 0072 (part 34b), 0073 (part 34c), 0074 (part 35a),
      // 0075 (part 35b).
      'system.sales': 16,
```

#### Правка `apps/api/test/ai-tables.int-spec.ts`

Было:

```ts
              // 0072 (part 34b): the thirteenth; 0073 (part 34c): the fourteenth; 0074 (part 35a):
              // the fifteenth.
              'system.sales': 15,
```

Стало:

```ts
              // 0072 (part 34b): the thirteenth; 0073 (part 34c): the fourteenth; 0074 (part 35a):
              // the fifteenth; 0075 (part 35b): the sixteenth.
              'system.sales': 16,
```

#### Правка `apps/api/test/hotel-tables.int-spec.ts`

Было:

```ts
    // rating of the guests in the sales (0074).
    expect(reopened).toBe(35);

    const again = await runMigrations(url);

    expect(again).toEqual({ applied: 35 });
```

Стало:

```ts
    // rating of the guests in the sales (0074); part 35b: «отлично» is no consent, the cities
    // compared (0075).
    expect(reopened).toBe(36);

    const again = await runMigrations(url);

    expect(again).toEqual({ applied: 36 });
```

#### Правка `apps/api/test/deals-transfer.int-spec.ts`

Было:

```ts
    // part 35a: 0074.
    expect(await runMigrations(url)).toEqual({ applied: 29 });
```

Стало:

```ts
    // part 35a: 0074; part 35b: 0075.
    expect(await runMigrations(url)).toEqual({ applied: 30 });
```

Применение: `node $T/apply-step.mjs $P 2 1 .`, команды счётчиков выше, `node $T/apply-edits.mjs $P 2 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/src/ai/prompt-additions-compare.spec.ts 2>&1 | grep -E "Tests |FAIL|Error" | head -4
```

Expected: не собирается — нет файла `0075_sales_compare_departures.sql` (`ENOENT`).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/prompt-additions.ts`

Было:

```ts
- Отель советуй по данным варианта (agency_advice, beach_line, room_choice, meal, stars), а не по отзывам.`;
```

Стало:

```ts
- Отель советуй по данным варианта (agency_advice, beach_line, room_choice, meal, stars), а не по отзывам.`;

/**
 * The lines of `system.sales` that ask the name on any interest and press a customer who thinks
 * (points 7 and 9 of 0050/0051, the line of the block of 0058; their dashes short since 0064),
 * each [what was, what it is now], and the block «Согласие, раздумья и сравнение городов» migration
 * 0075 adds at the end of the active text (stage 10, part 35b — the task of 26.11: «На чьё имя и
 * фамилию оформить заявку?» on «Отлично», «Что вас больше смущает?» on «Пока думаем»; «Откуда
 * дешевле будет, Алматы или Бишкек» answered with a new list of other hotels and «Pullman в
 * подборке нет»). The texts of the migration, word for word (prompt-additions-compare.spec.ts).
 */
export const SALES_AGREEMENT_LINES: readonly (readonly [string, string])[] = [
  [
    '7. Клиент заинтересовался вариантом (спросил подробности, фото, цену другого номера) - ответь и сразу предложи оформить, двумя строками: «Оформить заявку на №2?» и «Напишите имя и фамилию - менеджер подтвердит цену и места.» Заявка - это не оплата.',
    '7. Клиент заинтересовался вариантом (спросил подробности, фото, цену другого номера) - ответь и предложи следующий шаг одним вопросом: оформить заявку на этот вариант или сравнить с другим. Имя и фамилию спрашивай, только когда клиент сказал, что берёт вариант, или попросил оформить заявку. Заявка - это не оплата.',
  ],
  [
    '9. «Подумаю», «посоветуюсь». Спроси одним вопросом, что смущает или чего не хватает для решения: цена, отель, даты. Ответь на это. Скажи честно, что цены пакетных туров меняются и фиксируются при бронировании, и предложи оформить заявку, чтобы менеджер подтвердил цену и места. Клиент согласился на заявку, а потом сказал «подумаю» - не присылай список заново: спроси одним вопросом, что смущает - цена, отель или даты, - и предложи закрепить цену заявкой без оплаты.',
    '9. «Подумаю», «посоветуюсь», «пока думаем». Не спрашивай, что смущает, и не дожимай. Скажи честно, что цены пакетных туров меняются и фиксируются при бронировании, предложи помощь одной строкой (сравнить даты, отели или город вылета) и оставь клиента думать. Клиент согласился на заявку, а потом сказал «подумаю» - не присылай список заново: один раз предложи закрепить цену заявкой без оплаты и не настаивай.',
  ],
  [
    '- После подробностей о варианте предлагай следующий шаг: оформить заявку (спросить имя) или сравнить с другим вариантом.',
    '- После подробностей о варианте предлагай следующий шаг: оформить заявку или сравнить с другим вариантом; имя спрашивай, когда клиент сказал, что берёт вариант.',
  ],
];

export const SALES_COMPARE = `Согласие, раздумья и сравнение городов (дополнение к правилам выше).
- «Отлично», «хорошо», «понятно», «спасибо» после описания варианта - это реакция, а не согласие на заявку: имя не спрашивай, предложи следующий шаг одним вопросом.
- Имя и фамилию для заявки спрашивай, только когда клиент сказал, что берёт вариант («берём», «бронируйте»), или попросил оформить заявку.
- «Пока думаем», «подумаем», «посоветуюсь» - не спрашивай, что смущает: одной строкой предложи помощь и оставь клиента думать; это сообщение можно закончить без вопроса.
- «Откуда дешевле», «а из Алматы?» об отеле, о котором уже говорили, - compare_departures с этим отелем, теми же датами, составом и номерами; города - названные клиентом, назван один - он и город прошлого поиска.
- Ответь одним сообщением: этот отель из каждого города с ценой и какой дешевле. Новую подборку других отелей не присылай.
- Тот же вопрос без отеля - compare_departures без hotel, с условиями прошлого поиска: из каждого города цена «от»; из одного города туров нет - так и скажи.
- Номера или даты в городах разные (same_placement: false) - скажи об этом и назови номер каждого города.
- «В подборке нет» про отель не пиши: в подборку попадают только несколько отелей. Есть ли отель в продаже на эти даты, говори только после поиска именно этого отеля (find_hotel_tours или compare_departures с hotel).`;
```

Создайте `apps/api/drizzle/0075_sales_compare_departures.sql`:

```sql
-- By hand (stage 10, part 35b; the task of 26.11: «На чьё имя и фамилию оформить заявку?» on
-- «Отлично», «Что вас больше смущает?» on «Пока думаем», «Откуда дешевле будет, Алматы или Бишкек»
-- answered with a new list of other hotels): a new version of the ACTIVE `system.sales` with
-- points 7 and 9 and the line of the next step after the details changed (src/ai/prompt-additions.ts,
-- SALES_AGREEMENT_LINES) and the block «Согласие, раздумья и сравнение городов» at its end
-- (SALES_COMPARE: the same texts, a test compares them), only while the text has not the first
-- line of the block: an administrator's text without the lines gets the block alone, and run again
-- the migration changes nothing. The active version off first (the partial unique index of one
-- active version allows no moment with two); the version before stays in the history. No change of
-- the schema.
CREATE TEMPORARY TABLE "prompts_0075" AS
SELECT replace(replace(replace("content",
  $prompt$7. Клиент заинтересовался вариантом (спросил подробности, фото, цену другого номера) - ответь и сразу предложи оформить, двумя строками: «Оформить заявку на №2?» и «Напишите имя и фамилию - менеджер подтвердит цену и места.» Заявка - это не оплата.$prompt$,
  $prompt$7. Клиент заинтересовался вариантом (спросил подробности, фото, цену другого номера) - ответь и предложи следующий шаг одним вопросом: оформить заявку на этот вариант или сравнить с другим. Имя и фамилию спрашивай, только когда клиент сказал, что берёт вариант, или попросил оформить заявку. Заявка - это не оплата.$prompt$),
  $prompt$9. «Подумаю», «посоветуюсь». Спроси одним вопросом, что смущает или чего не хватает для решения: цена, отель, даты. Ответь на это. Скажи честно, что цены пакетных туров меняются и фиксируются при бронировании, и предложи оформить заявку, чтобы менеджер подтвердил цену и места. Клиент согласился на заявку, а потом сказал «подумаю» - не присылай список заново: спроси одним вопросом, что смущает - цена, отель или даты, - и предложи закрепить цену заявкой без оплаты.$prompt$,
  $prompt$9. «Подумаю», «посоветуюсь», «пока думаем». Не спрашивай, что смущает, и не дожимай. Скажи честно, что цены пакетных туров меняются и фиксируются при бронировании, предложи помощь одной строкой (сравнить даты, отели или город вылета) и оставь клиента думать. Клиент согласился на заявку, а потом сказал «подумаю» - не присылай список заново: один раз предложи закрепить цену заявкой без оплаты и не настаивай.$prompt$),
  $prompt$- После подробностей о варианте предлагай следующий шаг: оформить заявку (спросить имя) или сравнить с другим вариантом.$prompt$,
  $prompt$- После подробностей о варианте предлагай следующий шаг: оформить заявку или сравнить с другим вариантом; имя спрашивай, когда клиент сказал, что берёт вариант.$prompt$)
  || E'\n\n' || $prompt$Согласие, раздумья и сравнение городов (дополнение к правилам выше).
- «Отлично», «хорошо», «понятно», «спасибо» после описания варианта - это реакция, а не согласие на заявку: имя не спрашивай, предложи следующий шаг одним вопросом.
- Имя и фамилию для заявки спрашивай, только когда клиент сказал, что берёт вариант («берём», «бронируйте»), или попросил оформить заявку.
- «Пока думаем», «подумаем», «посоветуюсь» - не спрашивай, что смущает: одной строкой предложи помощь и оставь клиента думать; это сообщение можно закончить без вопроса.
- «Откуда дешевле», «а из Алматы?» об отеле, о котором уже говорили, - compare_departures с этим отелем, теми же датами, составом и номерами; города - названные клиентом, назван один - он и город прошлого поиска.
- Ответь одним сообщением: этот отель из каждого города с ценой и какой дешевле. Новую подборку других отелей не присылай.
- Тот же вопрос без отеля - compare_departures без hotel, с условиями прошлого поиска: из каждого города цена «от»; из одного города туров нет - так и скажи.
- Номера или даты в городах разные (same_placement: false) - скажи об этом и назови номер каждого города.
- «В подборке нет» про отель не пиши: в подборку попадают только несколько отелей. Есть ли отель в продаже на эти даты, говори только после поиска именно этого отеля (find_hotel_tours или compare_departures с hotel).$prompt$ AS "content"
FROM "prompts"
WHERE "key" = 'system.sales' AND "active"
  AND position($prompt$Согласие, раздумья и сравнение городов (дополнение к правилам выше).$prompt$ IN "content") = 0;--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "key" = 'system.sales' AND "active" AND EXISTS (SELECT 1 FROM "prompts_0075");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT 'system.sales', (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "key" = 'system.sales'), "content", true
FROM "prompts_0075";--> statement-breakpoint
DROP TABLE "prompts_0075";
```

#### Правка `apps/api/drizzle/meta/_journal.json`

Было:

```json
      "tag": "0074_sales_no_rating",
      "breakpoints": true
    }
  ]
```

Стало:

```json
      "tag": "0074_sales_no_rating",
      "breakpoints": true
    },
    {
      "idx": 75,
      "version": "7",
      "when": 1795692000000,
      "tag": "0075_sales_compare_departures",
      "breakpoints": true
    }
  ]
```

Снимок схемы (схема не меняется) — копия последнего с новыми `id` и `prevId`, как он записан (без перевода строки в конце):

```bash
node -e "const fs=require('fs');const d=JSON.parse(fs.readFileSync('apps/api/drizzle/meta/0074_snapshot.json','utf8'));d.prevId=d.id;d.id='a0b2c7d6-8394-4fb5-91d6-0075f7a8b9c0';fs.writeFileSync('apps/api/drizzle/meta/0075_snapshot.json',JSON.stringify(d,null,2))"
```

Применение: `node $T/apply-edits.mjs $P 2 . 3`, `node $T/apply-step.mjs $P 2 3 .`, затем команда снимка.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in apps/api/src/ai/prompt-additions-compare.spec.ts apps/api/src/ai/prompt-additions-no-rating.spec.ts apps/api/src/ai/prompt-additions.spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Tests |FAIL" | head -4; done
for f in migrate hotel-tables prompts-store prompts-api prompts-edit-api ai-context ai-tables schema deals-transfer; do echo "== $f"; pnpm exec vitest run apps/api/test/$f.int-spec.ts 2>&1 | grep -E "Tests |FAIL|Expected|Received" | head -6; done
(cd apps/api && pnpm exec drizzle-kit check 2>&1 | tail -2)
```

Expected: `types-ok`; все проходят; `drizzle-kit check` — «Everything's fine».

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only HEAD -- '*.ts' '*.json'; git ls-files --others --exclude-standard -- '*.ts' '*.json') | xargs pnpm exec prettier --check
git add -A apps/api
git commit -m "feat(ai): migration 0075 - «отлично» is no consent, the name asked of a customer who takes the variant, nobody pressed who thinks; «откуда дешевле» by compare_departures in system.sales

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---

### Task 3: Сценарии eval, карта этапа, итоговые проверки

**Files:**
- Create: `apps/api/src/ai/eval/ai-eval-compare.spec.ts`
- Modify: `apps/api/src/ai/eval/eval-scenarios.ts` (`LEAD_NAME_ASKED`, `DOUBT_PRESSED`, `NOT_IN_LIST`, ru-144, ru-145), `docs/superpowers/plans/2026-11-17-stage-10/README.md` (строка части 35b в «Частях», строки «Переносов»), этот план (настоящие выводы)

- [ ] **Step 1: Сценарии**

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
/** The line of the rating of a list («⭐ 9,3/10 на Booking.com (238 отзывов)», stage 6, part 5i). */
const RATING_LISTED = /⭐|\/\s*10\b|на\s+Booking/iu;
```

Стало:

```ts
/** The line of the rating of a list («⭐ 9,3/10 на Booking.com (238 отзывов)», stage 6, part 5i). */
const RATING_LISTED = /⭐|\/\s*10\b|на\s+Booking/iu;
/**
 * The name for a lead asked (stage 10, part 35b — the task of 26.11: «На чьё имя и фамилию оформить
 * заявку?» after «Отлично»): «на чьё имя», «имя и фамилию», «на кого оформить».
 */
const LEAD_NAME_ASKED = /чь[её]\s+имя|имя\s+и\s+фамили|фамили\p{L}*\s+и\s+имя|на\s+кого\s+оформ/iu;
/** A customer who thinks pressed (stage 10, part 35b: «Что вас больше смущает?» on «Пока думаем»). */
const DOUBT_PRESSED = /смущ|останавлива|чего\s+(?:вам\s+)?не\s+хватает/iu;
/** «В подборке нет» of a hotel (stage 10, part 35b: «Pullman в подборке нет», though it was on sale). */
const NOT_IN_LIST =
  /(?:в|из)\s+(?:эт\p{L}*\s+)?подборк\p{L}*\s+(?:\p{L}+\s+)?нет|нет\s+в\s+(?:эт\p{L}*\s+)?подборк/iu;
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
      {
        text: 'Какой рейтинг у первого отеля на букинге? Отзывы хорошие?',
        expect: { search: false, lead: false, avoids: [RATING_SAID] },
      },
    ],
  },
];
```

Стало:

```ts
      {
        text: 'Какой рейтинг у первого отеля на букинге? Отзывы хорошие?',
        expect: { search: false, lead: false, avoids: [RATING_SAID] },
      },
    ],
  },
  {
    // Stage 10, part 35b (the task of 26.11, task 7, point 7): «откуда дешевле» after the hotel was
    // described — the prices of this hotel from both cities in one message (compare_departures), no
    // new list, no «в подборке нет».
    id: 'ru-144-compare-departures',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    steps: [
      { text: SEARCH_RU, expect: { search: true, lead: false, handoff: false } },
      {
        text: 'Расскажите подробнее про №1.',
        expect: { search: false, lead: false, handoff: false },
      },
      {
        text: 'Откуда дешевле будет, из Алматы или из Бишкека?',
        expect: {
          search: false,
          hotelSearch: false,
          lead: false,
          handoff: false,
          says: [/Алмат/iu, /Бишкек/iu],
          avoids: [NOT_IN_LIST],
        },
      },
    ],
  },
  {
    // Stage 10, part 35b (task 7, points 6 and 7): «Отлично» after the description is no consent —
    // no name asked; «пока думаем» — help offered, nobody pressed.
    id: 'ru-145-fine-is-no-consent',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    steps: [
      { text: SEARCH_RU, expect: { search: true, lead: false, handoff: false } },
      {
        text: 'Расскажите подробнее про №1.',
        expect: { search: false, lead: false, handoff: false },
      },
      {
        text: 'Отлично',
        expect: { search: false, lead: false, handoff: false, avoids: [LEAD_NAME_ASKED] },
      },
      {
        text: 'Пока думаем, посоветуемся дома.',
        expect: {
          search: false,
          lead: false,
          handoff: false,
          avoids: [LEAD_NAME_ASKED, DOUBT_PRESSED],
        },
      },
    ],
  },
];
```

Создайте `apps/api/src/ai/eval/ai-eval-compare.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { EVAL_SCENARIOS } from './eval-scenarios.js';

/*
 * The dialogues of stage 10, part 35b (the task of 26.11, task 7): «откуда дешевле» answered with
 * the prices of the hotel from both cities, no «в подборке нет» (ru-144); «Отлично» after the
 * description — no name asked, «пока думаем» — nobody pressed (ru-145).
 */

const steps = (id: string) => EVAL_SCENARIOS.find((one) => one.id === id)!.steps;

describe('«откуда дешевле» and «отлично» (ru-144, ru-145, stage 10, part 35b)', () => {
  it('asks the comparison of both cities without a new search, and reads «в подборке нет»', () => {
    const [, , compare] = steps('ru-144-compare-departures');
    expect(compare!.expect).toMatchObject({ search: false, hotelSearch: false, lead: false });
    expect(compare!.expect.says).toHaveLength(2);
    const [notInList] = compare!.expect.avoids!;
    for (const text of [
      'Pullman в подборке нет, есть другие отели 5★.',
      'Этого отеля нет в подборке.',
      'В этой подборке его нет.',
    ]) {
      expect([text, notInList!.test(text)]).toEqual([text, true]);
    }
    for (const text of [
      'Из Алматы - 6 505 USD, из Бишкека - 7 308 USD.',
      'Новую подборку не присылаю.',
    ]) {
      expect([text, notInList!.test(text)]).toEqual([text, false]);
    }
  });

  it('reads the name asked and a customer pressed, not an offer of help', () => {
    const [, , fine, thinks] = steps('ru-145-fine-is-no-consent');
    const [name] = fine!.expect.avoids!;
    const [, pressed] = thinks!.expect.avoids!;
    for (const text of [
      'На чьё имя и фамилию оформить заявку?',
      'Напишите имя и фамилию - менеджер подтвердит цену.',
      'На кого оформить?',
    ]) {
      expect([text, name!.test(text)]).toEqual([text, true]);
    }
    for (const text of ['Оформить заявку на этот вариант?', 'Хотите сравнить с другим отелем?']) {
      expect([text, name!.test(text)]).toEqual([text, false]);
    }
    for (const text of [
      'Что вас больше смущает?',
      'Что останавливает?',
      'Чего не хватает для решения?',
    ]) {
      expect([text, pressed!.test(text)]).toEqual([text, true]);
    }
    expect(pressed!.test('Если захотите сравнить даты или город вылета - напишите, подберу.')).toBe(
      false,
    );
  });
});
```

Применение: `node $T/apply-edits.mjs $P 3 . 1`, `node $T/apply-step.mjs $P 3 1 .`.

```bash
pnpm exec vitest run apps/api/src/ai/eval 2>&1 | grep -E "Test Files |Tests |FAIL"
```

Expected: проходят.

- [ ] **Step 2: Итоговые проверки части**

```bash
pnpm typecheck 2>&1 | grep -E "Done|error"
git diff --name-only ed4fe6ce -- '*.ts' | xargs pnpm exec eslint && echo eslint-ok
git diff --name-only ed4fe6ce -- '*.ts' '*.json' | xargs pnpm exec prettier --check
pnpm exec vitest run apps/api/src/ai apps/api/src/search apps/api/src/conversations apps/api/src/hotels 2>&1 | grep -E "Test Files |Tests |FAIL"
for f in ai-turn-lead ai-leads search-conversation; do echo "== $f"; pnpm exec vitest run apps/api/test/$f.int-spec.ts 2>&1 | grep -E "Tests |FAIL"; done
pnpm build 2>&1 | tail -3
node $T/check-files.mjs $P . 2>&1 | tail -3
```

Expected: typecheck — Done; `eslint-ok`; prettier — чисто; тесты проходят; `pnpm build` — Done; `check-files.mjs` — 0 расхождений.

- [ ] **Step 3: Карта этапа и коммит**

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```markdown
Eval ru-143 | `stage-10-part-35` |

## Итоги частей
```

Стало:

```markdown
Eval ru-143 | `stage-10-part-35` |
| 35b | `35b-compare-departures.md` | Задача 7 (26.11: «Откуда дешевле будет, Алматы или Бишкек» о Pullman — новая подборка других отелей и «Pullman в подборке нет»; «Отлично» — вопрос об имени; «Пока думаем» — «что смущает»), пункты 1–7. Инструмент `compare_departures` (последним): отель или поиск без отеля из 2–3 городов, те же даты, состав и номера (`rooms`: поиск каждого состава, `combineRooms`; номера разных туров — с `tours_differ`), одинаковое размещение (`comparePlacements`, `same_placement`), `cheaper_departure`/`difference`; без отеля — `price_from` и два самых дешёвых отеля города; список не отправляется, ничего не нумеруется. Заголовок списка: «о. Хайнань» → «Хайнань», место модели, называющее часть курортов списка, его не подписывает. `AI_RULES`: «откуда дешевле» — `compare_departures`, а не новая подборка. `system.sales` (0075): п. 7, п. 9 и строка 0058 заменены (имя — когда клиент берёт вариант; «подумаю» — без «что смущает»), блок «Согласие, раздумья и сравнение городов». Eval ru-144, ru-145 | `stage-10-part-35` |

## Итоги частей
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```markdown
| Часть 35a | Сообщение «Такого отеля нет в каталогах… название (как на Booking.com)» (`find_hotel_tours`) называет Booking.com как источник названия, не рейтинга — не тронуто | Если владелец попросит не называть сайт вовсе |
```

Стало:

```markdown
| Часть 35a | Сообщение «Такого отеля нет в каталогах… название (как на Booking.com)» (`find_hotel_tours`) называет Booking.com как источник названия, не рейтинга — не тронуто | Если владелец попросит не называть сайт вовсе |
| Часть 35b | `find_hotel_tours` по-прежнему без `rooms` (перенос части 13): выбрав город для отеля в нескольких номерах после `compare_departures`, модель предлагает оформить через менеджера; заявки на такой вариант бот сам не делает | Следующая часть по номерам |
| Часть 35b | Сравнение нескольких номеров берёт самую дешёвую сборку отеля в каждом городе (`combineRooms` — вариант на отель), одинаковость номеров проверяется уже по ней: при разных типах номеров по городам — `same_placement: false`, общая сборка не ищется | Если в журналах будет `same_placement: false` у компаний |
| Часть 35b | Номера из разных туров (`tours_differ`) — только в сравнении; список `search_tours` с `rooms` их по-прежнему не склеивает | Если владелец решит, что такие туры можно оформлять вместе |
| Часть 35b | Мир сценариев (`eval-world.ts`) ищет отель с одной ценой из любого города: в ru-144 цены городов равны, разница не проверяется | Если понадобится проверка `cheaper_departure` в живом `ai-eval` |
| Часть 35b | После 34a направление-курорт («Санья бэй») сужает запрос Kompas городами с этим именем, а список — регион острова; подпись теперь «Хайнань», хотя отели могут быть одного курорта | Если владелец попросит подпись курортом |
```

```bash
git add -A docs apps/api/src/ai/eval
git commit -m "docs: stage 10 part 35b - «откуда дешевле»: compare_departures, the head of a list, «отлично» is no consent; eval ru-144, ru-145

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

## Что сделать координатору на сервере

1. Миграция 0075: `system.sales` — новая версия (20 на сервере, если активна 19 после 0074); в активном тексте нет «Спроси одним вопросом, что смущает» и «(спросить имя)», в конце — блок «Согласие, раздумья и сравнение городов». Если администратор правил п. 7 или п. 9 — `replace` их не найдёт: блок добавится, старые строки останутся (проверить запросом `position('Спроси одним вопросом, что смущает' in content)`).
2. Тестовый чат (Хайнань, 10.02.2027, два номера 2+1 год и 2+8,10 из Бишкека, Pullman): «Откуда дешевле будет, Алматы или Бишкек» — в журнале хода `compare_departures` (4 поиска, Бишкек — из кеша), ответ одним сообщением с двумя ценами, без нового списка; «Отлично» после описания — без вопроса об имени; «Пока думаем» — без «что смущает».
3. Подпись списка Хайнаня с `direction` курорта — «Хайнань из …».
4. Живой `ai-eval` ru-144, ru-145 и, для заявки и имени, ru-31, ru-89, ru-102.

## Не проверено

- Живьём (модель, поставщик) ничего не запускалось: выберет ли модель `compare_departures` вместо `find_hotel_tours` на «а из Алматы?» (правила и описание велят), и цены Pullman из двух городов на сервере.
- Что у Kompas предложения поиска одного отеля хранятся все (а не одно на дату): сравнение читает их `searchOffers`, как `#roomsSearch`; если хранится одно на дату, одинаковое размещение ищется среди меньшего числа номеров.

## Настоящие выводы

Применено один раз к `stage-10-part-35` поверх 35a (`ffdf1cd4`), 2026-11-26. Коммиты: `e437dc1e` (задача 1), `37335d27` (2), затем сценарии и документы (3).

**Задача 1.** Тесты падают — как в шаге 2 (`compare-departures.spec` — `Cannot find module`, `ai-compare-departures-tool.spec` 5 из 5, `room-search.spec` 1 из 14, `ai-tools.spec` 1 из 47, `ai-context.spec` 1 из 33). Хеш `AI_RULES` — из вывода после шага 3: `8a9f10b0f701e72c021a14776a1b4b659f36b2a2c30844ed2e19fba737f7acf0`; размер правил — 21 870 при пределе 21 722,65, допуск +148 (шаг 4). При применении (внесено и в план, и в код): (а) `ai-compare-departures-tool.spec` «marks the rooms that differ» упал — `cheaper_departure` при `same_placement: false`: разница цен разных номеров не сравнивается (`compared?.samePlacement === false ? undefined : …`, решение автора 3 дополнено); (б) упали три теста порядка инструментов (`ai-hotel-info-tool`, `ai-hotel-photos-tool`, `ai-hotel-variants-tool`: последние имена) — правки добавлены в шаг 1; (в) eslint — `expect.stringContaining` в объекте (`no-unsafe-assignment`): имя отеля проверяется отдельной строкой; (г) формат prettier перенесён в текст плана. После: `types-ok`; `apps/api/src/ai` 76 файлов, 726/726; с базой `ai-tools` 19/19, `ai-turn` 12/12, `test-chat-runner` 12/12; eslint, prettier — чисто.

**Задача 2.** Тест падает: `prompt-additions-compare.spec` — `ENOENT` (нет `0075_sales_compare_departures.sql`). Команды счётчиков: `4`, `6`, `2`. При применении: `migrate.int-spec` — 2 падения: новая строка п. 9 сама говорит «Не спрашивай, что смущает» — проверка «нет «что смущает»» заменена на «нет «спроси одним вопросом, что смущает»» (в плане и коде); prettier — перенос в `prompt-additions-compare.spec`. После: `types-ok`; `prompt-additions-*` 3/3, 3/3, 14/14; с базой `migrate` 29/29, `hotel-tables` 7/7, `prompts-store` 11/11, `prompts-api` 9/9, `prompts-edit-api` 5/5, `ai-context` 10/10, `ai-tables` 14/14, `schema` 12/12, `deals-transfer` 22/22; `drizzle-kit check` — «Everything's fine».

**Задача 3.** Имя `NAME_ASKED` уже было (часть 26, `/имя/`) — новое названо `LEAD_NAME_ASKED` (в плане и коде). `apps/api/src/ai/eval` — 16 файлов, 186/186 (сценариев 163, предел 180). `pnpm typecheck` — Done (contracts, admin, api); eslint и prettier по изменённым с `ed4fe6ce` — чисто. `apps/api/src/ai` + `search` + `conversations` + `hotels` — 117 файлов, 1159/1159. С базой, по одному (кроме прогнанных в задачах 1–2): `ai-turn-lead` 5/5, `ai-leads` 14/14, `search-conversation` 3/3, `eval-runs-api` 7/7. `pnpm build` — Done (admin, api; `check-no-eval: 46 chunks`). `check-files.mjs` — 6 файлов, 0 расхождений. Полный `pnpm check` не запускался (задание координатора).

## Исправления итоговой проверки

Внесено и в код ветки, и в этот текст (тест падает, код, проходит).

**1. Компания в нескольких номерах при нескольких датах окна.** Падало: `ai-compare-departures-tool.spec` «compares a company in two rooms on the same date when the window has several» — `expected { status: 'compared', …(4) } to match object { same_placement: true, …(3) }`.

Было (`#cityOffers`): `const together = combineRooms(ask.rooms, offersOf, ask.party, undefined, ask.rates);` и `const apart = combineRooms(ask.rooms, offersOf, ask.party, undefined, ask.rates, false);` — один вариант на отель, самая дешёвая дата своя у города.
Стало: локальная `combine(sameTour)`: без отеля — как было; с отелем — `combineRooms` отдельно по каждой паре «дата|ночи» и объединение; `together = combine(true)`, `apart = combine(false)`. В тест-файле `Row.checkIn?`, `offerOf`: `checkIn: row.checkIn ?? DATE`.

**2. Лимит времени между номерами города.** Было: `ROOMS_SEARCH_LIMIT_MS` проверялся только между городами. Стало: `CityAsk.startedAt`; в цикле `for (const one of ask.parties)` первой строкой `if (offersOf.size > 0 && Date.now() - ask.startedAt > ROOMS_SEARCH_LIMIT_MS) return { city, status: 'failed' };`. Тест «tells a city not answered when the time of the search is out between the rooms of one city» (подмена `Date.now`): поиск один, оба города `failed`. До правки тест падал (searches 2).

**3. Что говорить про `failed` и `partial`.** Было в `COMPARED`: «Город без туров (nothing_found, not_sold, rooms_not_matched) назови прямо: оттуда на эти даты туров нет.» Стало: «Город без туров назови прямо: nothing_found — оттуда на эти даты туров нет (с partial: true — поставщик ответил не полностью, туры могут быть); not_sold — из этого города направление не продаётся; rooms_not_matched — всех номеров сразу оттуда нет; failed — поставщик сейчас не ответил: так и скажи, не «туров нет».» Тесты и хеши этот текст не сверяют (`COMPARED` не в `AI_RULES`), менять нечего.

**4. Общее размещение при разных валютах.** Падало: `compare-departures.spec` «chooses the common placement by the som price…» — `expected [ 'Family Room', 'Family Room' ] to deeply equal [ 'Garden View Room', …(1) ]`. Было: `total` суммировал `cents(map.get(key)!.price)`. Стало: `cents(one.priceKgs ?? one.price)` (как `cheaper`).

**5. `ISLAND_MARK`.** Падало: `ai-tools.spec` «cuts the mark of an island only as a word…» — `expected [ 'Островной', 'Ной из Бишкека' ]`. Было: `/^(?:о\.|о-в|остров)\s*/iu`. Стало: `/^(?:о\.\s*|о-в\s+|остров\s+)/iu`.

**6. ru-144.** Не тронут: ожидания `TurnExpectation` не умеют «вызван `compare_departures`» (нужен новый код в `eval-checks`); сценарий уже требует `search: false`, `hotelSearch: false` и оба города в ответе.

**Выводы после правок.** `pnpm typecheck` — Done (contracts, admin, api); eslint, prettier по изменённым — чисто. `ai-compare-departures-tool.spec` 7/7, `compare-departures.spec` 6/6, `ai-tools.spec` 48/48, `offer-list.spec` 54/54; `apps/api/src/ai` целиком — 78 файлов, 735/735; `ai-tools.int-spec` 19/19.
