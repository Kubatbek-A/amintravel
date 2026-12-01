# Этап 10, часть 47 — вид рейса (`flight_kind`), места на рейсе и в отеле раздельно, название экскурсии и новогодний ужин

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок». Часть меняет список клиенту и то, что бот говорит о перелёте, наличии и составе тура, миграция правил 0089: одна итоговая проверка (opus). Полный `pnpm check` и `pnpm build` — один раз в конце части (последняя задача).

**Источник.** Задачи 3, 4 и 5 файла `.claude/tasks/task-3.md` (записаны 01.12.2026 по тестовому чату: Таиланд, 2 взрослых, Новый год, 7 ночей, Пхукет из Алматы, Air Astana): «а это чартерные рейсы?» — «чартерный он или регулярный, в данных не уточнено» о туре «… а/к Air Astana block Ст 2»; «По этому отелю мест мало» — когда мало мест на рейсе туда у всех пяти вариантов; «почему про экскурсию бот ничего не сказал?», «если спросят детали про экскурсии - надо раскрывать чуть больше инфо», «есть ли данные про гала-ужин?». Решения владельца 01.12.2026: вид рейса — одним словом в строке перелёта списка; «Soft Block» — чартер; места — раздельно строкой о рейсе и строкой об отеле, мало мест на рейсе у всех — одной строкой в шапке; экскурсию в списке — коротко; страницы экскурсий Kompas читать, только если связь строки пакета со страницей надёжная.

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. План применён один раз к ветке `stage-10-part-47` от локального `main` (`d311f97c`: части 42, 44, 45, 46; новые файлы — `apply-step.mjs`, правки — `apply-edits.mjs` по блокам «Было/Стало»), коммит на задачу; настоящие выводы — в конце плана.

**Не входит (координатор, сервер).** Живая выгрузка названий туров за 30 дней (задача 3 п. 4) — готовый скрипт только чтения `docs/superpowers/plans/2026-11-17-stage-10/47-tour-flight-kinds.mjs` (задача 5); чтение страниц экскурсий Kompas (задача 5 п. 4) и поиск подробностей ужина у поставщика (п. 5) — в коде вариант «остаться на названии», правило «программу и меню уточнит менеджер»; что проверить вживую — раздел «Координатору» в конце плана.

## Что выяснено (код `main` `d311f97c`)

1. **Вид рейса.** `flightKindOf` (`search/flight-kind.ts`): в названии тура `block`/`charter` (`\b…\b`, «Soft Block» тоже) — чартер, иначе `GDS`/`Regular` — регулярный, иначе пометка поставщика (`raw.regularFlight`: `freightExternal` `Y`/`N` у SAMO — его ставят и Kompas, и Crystal Bay в каждой цене) — иначе чартер. Модель видит только `regular_flight: true` у регулярного варианта (`candidateView`, `#showList`), у чартера — ничего; `block_package` — про «блок», не про чартер. Все шесть инструментов собирают вариант через `offerView` (`ai-format.ts`): `shownView` → `listedView` (`search_tours`, `choose_offers`, `find_hotel_tours`, `get_hotel_variants`, `get_offer_details`), `candidateView` (кандидаты `status: choose`); `compare_departures` — свой `comparedView`. Номер («Guest Room - Block») в `flightKindOf` не входит: он читает только `raw.tour`. Названия туров Crystal Bay в образцах — «Bishkek Phu Quoc», «Almaty Phu Quoc Scat Airline», «Almaty Phuket Regular»: слов block/charter нет, вид — по `freightExternal` (`N` в образцах).
2. **Места.** `availabilityNote` складывает отель, рейс туда и обратно в одну строку `availability`: «мало» у любого — одна фраза «мест мало — …» без указания где. `hotelAvailabilityOf` (`samo-prices.ts`) берёт самую неуверенную четверть срока: `YYYR`/`YFRY` — `request` (есть тест `YFRY`). Коды Crystal Bay те же (`hotelAvailability` `NNNN` в образце, `freights.econom.in/out`). `get_offer_details` не перечитывает наличие: поля цены те же (`flightForAi` — «места клиенту — из цены»); перепроверка у поставщика — в `create_lead`, она о цене. В мире `ai-eval` у каждого варианта `flightBack: 'few'` (`EvalWorld.#offer`).
3. **Конфликт имени.** У `get_offer_details` уже есть поле `hotel_rooms` — типы номеров отеля (`roomsForAi`). Поле наличия номеров названо **`hotel_places`**, а не `hotel_rooms` (решено иначе, чем в задаче).
4. **Экскурсия.** `includesWords` даёт слово «экскурсия» по строке пакета вида `excursion` (`samo-offer-contents.ts`: имя услуги начинается с «Экскурси»/«Excursion»); в списке — «🗺️ экскурсия» (`includedPoints`). Название модель видит только в `package_items` у `get_offer_details` («экскурсия (входит в тур): Group Exc Sharjah City Tour (free, 4 ч)»). Живые строки (образцы `kompas.block-almaty-phuket` и `kompas.gds-almaty-bangkok` `SearchTour_PACKET`): «Экскурсии: TH: Group Exc Discovery Tour Phuket: Храм Ват Чалонг+змеиная ферма+королевская аптека+ювелирный и латексный центр (free, 5 ч)», «Экскурсии: TH: TK Group Exc City Tour Pattaya (free, 4 ч)»; у Crystal Bay в образцах экскурсий нет вовсе. У строки пакета есть `url` (`PackageItem.url`), в образцах экскурсий он пустой — связи строки со страницей `kompastour.com/…/excurs/…` в данных нет (задача 5 п. 4: остаёмся на названии).
5. **Ужин.** `required_extras` (`chargesForAi`): `name`, `date`, `price` за всех, `new_year_dinner`; источник — `SearchTour_ADDITIONAL_SERVICES` (`offer-charges.ts`). Цены за человека и программы в ответе поставщика (образцы `*.SearchTour_ADDITIONAL_SERVICES.json`) нет.
6. **Правила.** `system.sales` свежей базы после 0088 — 18 271 знак (сервер — версия 25, 18 436: там 0082 в первой форме и 0083); предел 20 000. Блок «Чартер и регулярный рейс» (0069) ссылается на `regular_flight: true` двумя строками и строкой 0072. `AI_RULES` (`ai-context.ts`) — `availability` в трёх местах. Последняя миграция — 0088 (89 миграций).
7. **Eval.** 194 сценария; предел — число в тесте `ai-eval.spec.ts` («the limit is 200»), его поднимали шесть раз; схема запуска (`EvalRunRequest.scenarios`) допускает 500. Последние — ru-172, ky-11.

## Решения автора

1. **`flight_kind`** (`charter` | `regular`) — новая `offerFlightKind(raw)` (`flight-kind.ts`) поверх `flightKindOf`, без нового разбора: поля нет у пакета без перелёта (`packetType` 2) и у тура, о котором не сказано ничего (ни слова в названии, ни пометки поставщика) — тогда вид не говорится (в работе такого нет: SAMO ставит пометку в каждой цене; в тестах и мире eval без названия тура — так, и их списки не меняются). Порядок списков по-прежнему по `isRegularOffer`. `offerView` получает вид четвёртым параметром: поле у всех шести инструментов и у кандидатов; `comparedView` — тоже. В шапке ответа со списком (`search_tours`, `choose_offers`, кандидаты, `find_hotel_tours`, `get_hotel_variants`) — **`flight_kinds`**: `charter`, `regular` или `mixed` (у всех вариантов есть вид; два вида — `mixed`, даже если у одного вида нет). `regular_flight: true` оставлен (на него ссылается текст правил сервера, пока 0089 не применена; убрать — перенос).
2. **Места раздельно**: `hotel_places` (`есть`, «в отеле номеров мало», «отель под запрос - менеджер подтвердит», «в отеле номеров нет - этот вариант не предлагай», `null` — не известно) и `flight_seats` с указанием рейса («на рейсе туда мест мало - если вариант нравится, стоит бронировать быстрее», «на рейсах туда и обратно …», «на рейсе обратно мест нет - этот вариант не предлагай», `есть` — оба рейса с местами, `null` — под запрос или не известно: молчим, как было). `availability` убран отовсюду. «Есть» — короткое слово, чтобы модель отвечала на «а места есть?» по полю, а не по догадке; правило: сам не говори. **`flight_seats_all`** в шапке — у всех вариантов (двух и больше) одна и та же фраза «мало» о рейсе: тогда у вариантов `flight_seats` нет (сказать один раз про список). Отель под запрос на часть ночей — «под запрос», как есть (тест `YYYR`).
3. **Экскурсия** — `ai/excursions.ts`: `excursionOf` (чистит «Экскурсии:», коды страны «TH:», служебные «TK», «Group», «Exc», «SIC», «Ind» (но не «Individual» — это содержательное слово); двоеточие времени «10:00» не делит название; пометка «paid» — `paid: true`; «(free, 5 ч)» — длительность и `free`; после двоеточия — что входит, «+» — запятые), `excursionsForAi` (модели: `name`, `program`, `duration`, `in_price: true` (у платной — `paid: true` вместо него), `stopped`), `excursionTitle` («Discovery Tour Phuket (5 ч)»). Модели — `excursions` у варианта, когда пакет прочитан и экскурсия в нём есть (все инструменты со списком через `offerFacts`, `get_offer_details` — из `contents.items`).
4. **Список клиенту** (`offer-list.ts`, `list-includes.ts`, `list-words.ts`, по-русски и по-кыргызски, WhatsApp и Instagram): вид рейса одинаков у всех вариантов — «✈️ авиаперелёт Air Astana, чартер» (без авиакомпании — «авиаперелёт, чартер»; без пункта перелёта — «✈️ Air Astana, чартер»); вид разный — строка «✈️ регулярный рейс» под вариантом с регулярным (в списке дат отеля — в строке даты). Мало мест на рейсе у всех вариантов списка (двух и больше) одного вида — строка в шапке после строки цен («✈️ на рейс туда мест осталось мало»), иначе под вариантом; мало номеров — «🏨 в отеле номеров мало» под вариантом (список отелей). Экскурсия: у всех одна — «🗺️ экскурсия: Discovery Tour Phuket (5 ч)» в блоке «В стоимость входит»; разные — «🗺️ экскурсия» в шапке и название строкой под вариантом; блока нет (входит разное) — название строкой под вариантом; экскурсии нет — строки нет.
5. **Ужин** — без нового кода: данных, кроме названия, дня и суммы за всех, у поставщика нет (выяснено п. 5); правило 0089: назвать известное, сумму на людей не делить, программу и меню — менеджер с пометкой `note_for_manager`.
6. **Миграция 0089** — новая версия активного `system.sales` (как 0082/0083): четыре строки заменены (две строки блока «Чартер и регулярный рейс» и слова строки 0072: `regular_flight` → `flight_kind`, ответ на «это чартер?» сразу по всем вариантам, без «уточнит менеджер»; четвёртая — «просит чартер» 0072: «чартером» там просьба вместо показанного, вопрос «а первый чартером?» — не просьба, ответ по `flight_kind` без поиска), блок «Места, вид рейса, экскурсия и ужин» в конце, если его нет; длиннее 20 000 — как есть.
7. **Eval** (194 → 200, предел 200 → 220: число в тесте, не ограничение запуска): ru-173…ru-178 (чартеры; смешанный; регулярные; мало номеров в одном отеле; экскурсия; ужин), мир — `tour` всем отелям диалога, `fewRooms`, содержимое `excursions` (у отелей разные экскурсии).
8. **По дороге:** авиакомпания «а/к Air Astana block Ст 2» (тур диалога) читалась с хвостом «block Ст 2» — `airlineAfterMark` отрезает вид рейса и всё после него; 0061 при повторном прогоне миграций в тестах добавляла блок ещё раз и выходила за 20 000 — проверка длины, как у 0081–0089. Список без экскурсий и список с разными экскурсиями — детерминированный код, проверены тестами списка, а не диалогами.

## Global Constraints

1. После каждой задачи — `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`, eslint и prettier по изменённым файлам, затронутые файлы тестов по одному (`pnpm exec vitest run <файл>`), тесты с базой — по одному файлу (Mac 8 ГБ; перед запуском — нет ли чужого `node …vitest`). Полный `pnpm check` и `pnpm build` — один раз в последней задаче.
2. Живые поставщики, сервер и модель не используются.
3. `ai-models.ts` и страница «AI» — не трогаются (часть 48).

Инструменты применения: `T=/Users/gulbadam/Desktop/Own/untitled\ folder/.superpowers/stage3-wip/plan-tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/47-flight-kind-seats-excursion.md`, рабочая папка — корень ветки.

---

### Task 1: Модели — `flight_kind` и `flight_kinds`, `hotel_places` и `flight_seats` вместо `availability`, `flight_seats_all`

**Files:**
- Create: `apps/api/src/ai/ai-flight-kind-tool.spec.ts`
- Modify: `apps/api/src/search/flight-kind.ts` (`offerFlightKind`), `apps/api/src/search/flight-kind.spec.ts`, `apps/api/src/ai/ai-format.ts` (`hotelPlacesNote`, `flightSeatsNote`, `SEATS_FEW`, `OfferView`, `offerView`), `apps/api/src/ai/ai-format.spec.ts`, `apps/api/src/ai/ai-tools.ts` (`shownView`, `candidateView`, `comparedView`, `listWide`, `wideOffers`, `widened`; описания `search_tours`, `get_offer_details`, `find_hotel_tours`, `get_hotel_variants`, `compare_departures`), `apps/api/src/ai/ai-context.ts` (`AI_RULES`), `apps/api/src/ai/ai-context.spec.ts`, `apps/api/src/ai/ai-list-flights.spec.ts`, `apps/api/src/ai/ai-offer-details-tool.spec.ts`, `apps/api/src/ai/offer-contents-for-ai.ts` (комментарий), `apps/api/src/suppliers/samo/samo-prices.spec.ts` (`YYYR`)

- [ ] **Step 1: Тесты**

#### Правка `apps/api/src/search/flight-kind.spec.ts`

Было:

```ts
import { dropRegularBesideCharter, flightKindOf, isRegularOffer } from './flight-kind.js';
```

Стало:

```ts
import {
  dropRegularBesideCharter,
  flightKindOf,
  isRegularOffer,
  offerFlightKind,
} from './flight-kind.js';
```

#### Правка `apps/api/src/search/flight-kind.spec.ts`

Было:

```ts
  it('reads the offer as stored', () => {
    expect(isRegularOffer({ tour: 'Almaty Phuket Regular' })).toBe(true);
    expect(isRegularOffer({ tour: 'Bishkek Phu Quoc', regularFlight: false })).toBe(false);
    expect(isRegularOffer({ regularFlight: true })).toBe(true);
    expect(isRegularOffer(null)).toBe(false);
  });
});
```

Стало:

```ts
  it('reads the offer as stored', () => {
    expect(isRegularOffer({ tour: 'Almaty Phuket Regular' })).toBe(true);
    expect(isRegularOffer({ tour: 'Bishkek Phu Quoc', regularFlight: false })).toBe(false);
    expect(isRegularOffer({ regularFlight: true })).toBe(true);
    expect(isRegularOffer(null)).toBe(false);
  });
});

describe('the kind of the flight told of an offer (stage 10, part 47)', () => {
  it('tells the kind by the name of the tour, then by the mark of the supplier', () => {
    // The tour of the dialogue of 01.12.2026, and the soft block the owner confirmed a charter.
    expect(
      offerFlightKind({
        tour: 'TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Air Astana block Ст 2',
        regularFlight: true,
      }),
    ).toBe('charter');
    expect(offerFlightKind({ tour: 'UZB: Ташкент из Алматы (Soft Block: AirAstana)' })).toBe(
      'charter',
    );
    expect(offerFlightKind({ tour: 'AE: Дубай из Бишкека (GDS: Flydubai)' })).toBe('regular');
    // Crystal Bay's names say neither: its mark tells.
    expect(offerFlightKind({ tour: 'Bishkek Phu Quoc', regularFlight: false })).toBe('charter');
    expect(offerFlightKind({ tour: 'Almaty Phu Quoc Scat Airline', regularFlight: true })).toBe(
      'regular',
    );
  });

  it('tells none of a package without a flight, or of a tour nothing is said of', () => {
    expect(offerFlightKind({ tour: 'TH: Пхукет (BLOCK)', packetType: 2 })).toBeNull();
    expect(offerFlightKind({ tour: 'Bishkek Phu Quoc' })).toBeNull();
    expect(offerFlightKind({})).toBeNull();
    expect(offerFlightKind(null)).toBeNull();
  });

  it('reads the tour only: «Block» in the name of a room is no kind of a flight', () => {
    // «Guest Room - Block» of Courtyard by Marriott in the list of the dialogue: the room is not in
    // `raw`, and a room named so in it is not read either.
    expect(offerFlightKind({ room: 'Guest Room - Block', regularFlight: true })).toBe('regular');
    expect(
      offerFlightKind({
        room: 'Guest Room - Block',
        tour: 'TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Air Astana GDS',
      }),
    ).toBe('regular');
  });
});
```

#### Правка `apps/api/src/suppliers/samo/samo-prices.spec.ts`

Было:

```ts
    ['YFRY', 'request'],
```

Стало:

```ts
    ['YFRY', 'request'],
    // Stage 10, part 47: a part of the stay on request is the whole on request, not «few».
    ['YYYR', 'request'],
```

#### Правка `apps/api/src/ai/ai-format.spec.ts`

Было:

```ts
import {
  availabilityNote,
  formatKgs,
```

Стало:

```ts
import {
  flightSeatsNote,
  formatKgs,
```

#### Правка `apps/api/src/ai/ai-format.spec.ts`

Было:

```ts
  hotelNameForAi,
  offerLine,
```

Стало:

```ts
  hotelNameForAi,
  hotelPlacesNote,
  offerLine,
```

#### Правка `apps/api/src/ai/ai-format.spec.ts`

Было:

```ts
describe('the words of the places and the rooms (stage 6, part 5d)', () => {
  it('says few or no places in words, and nothing of «по запросу»', () => {
    expect(availabilityNote(OFFER)).toBe(
      'мест мало — если вариант нравится, стоит бронировать быстрее',
    );
    expect(availabilityNote({ ...OFFER, hotelAvailability: 'no' })).toBe(
      'мест нет — этот вариант не предлагай',
    );
    for (const flag of ['yes', 'unknown'] as const) {
      expect(
        availabilityNote({
          ...OFFER,
          hotelAvailability: flag,
          flightThere: flag,
          flightBack: flag,
        }),
      ).toBeNull();
    }
    // Stage 10, part 17: the hotel on request is said apart from the seats of the flights.
    const onRequest = { ...OFFER, hotelAvailability: 'request' as const };
    expect(availabilityNote({ ...onRequest, flightThere: 'yes', flightBack: 'yes' })).toBe(
      'отель под запрос - менеджер подтвердит',
    );
    expect(availabilityNote({ ...onRequest, flightThere: 'request', flightBack: 'request' })).toBe(
      'отель под запрос - менеджер подтвердит',
    );
    expect(availabilityNote({ ...onRequest, flightThere: 'few', flightBack: 'yes' })).toBe(
      'мест мало — если вариант нравится, стоит бронировать быстрее; отель под запрос - менеджер подтвердит',
    );
    expect(availabilityNote({ ...onRequest, flightThere: 'no', flightBack: 'yes' })).toBe(
      'мест нет — этот вариант не предлагай',
    );
  });
```

Стало:

```ts
describe('the words of the places and the rooms (stage 6, part 5d)', () => {
  // Stage 10, part 47: the rooms of the hotel and the seats of each flight apart — «по этому
  // отелю мест мало» was said of few seats on the flight there.
  it('says the rooms of the hotel in words: there are, few, on request, none, not known', () => {
    expect(hotelPlacesNote('yes')).toBe('есть');
    expect(hotelPlacesNote('few')).toBe('в отеле номеров мало');
    expect(hotelPlacesNote('request')).toBe('отель под запрос - менеджер подтвердит');
    expect(hotelPlacesNote('no')).toBe('в отеле номеров нет - этот вариант не предлагай');
    expect(hotelPlacesNote('unknown')).toBeNull();
  });

  it('says the seats of the flights with the flight they are of, nothing of one on request', () => {
    const few = 'мест мало - если вариант нравится, стоит бронировать быстрее';
    expect(flightSeatsNote('few', 'yes')).toBe(`на рейсе туда ${few}`);
    expect(flightSeatsNote('yes', 'few')).toBe(`на рейсе обратно ${few}`);
    expect(flightSeatsNote('few', 'few')).toBe(`на рейсах туда и обратно ${few}`);
    expect(flightSeatsNote('few', 'request')).toBe(`на рейсе туда ${few}`);
    expect(flightSeatsNote('yes', 'yes')).toBe('есть');
    expect(flightSeatsNote('no', 'few')).toBe('на рейсе туда мест нет - этот вариант не предлагай');
    expect(flightSeatsNote('yes', 'no')).toBe(
      'на рейсе обратно мест нет - этот вариант не предлагай',
    );
    expect(flightSeatsNote('no', 'no')).toBe(
      'на рейсах туда и обратно мест нет - этот вариант не предлагай',
    );
    for (const [there, back] of [
      ['yes', 'request'],
      ['request', 'request'],
      ['unknown', 'yes'],
      ['unknown', 'unknown'],
    ] as const) {
      expect(flightSeatsNote(there, back)).toBeNull();
    }
  });

  it('tells the model the hotel and the flights apart, in every combination of the task', () => {
    const view = (
      flags: Pick<OfferSummary, 'hotelAvailability' | 'flightThere' | 'flightBack'>,
    ) => {
      const { hotel_places, flight_seats } = offerView({ ...OFFER, ...flags }, 1);
      return [hotel_places, flight_seats];
    };
    // Few rooms in the hotel; few seats there; few seats back; on request and few seats; all
    // there; none somewhere.
    expect(view({ hotelAvailability: 'few', flightThere: 'yes', flightBack: 'yes' })).toEqual([
      'в отеле номеров мало',
      'есть',
    ]);
    expect(view({ hotelAvailability: 'yes', flightThere: 'few', flightBack: 'yes' })).toEqual([
      'есть',
      'на рейсе туда мест мало - если вариант нравится, стоит бронировать быстрее',
    ]);
    expect(view({ hotelAvailability: 'yes', flightThere: 'yes', flightBack: 'few' })).toEqual([
      'есть',
      'на рейсе обратно мест мало - если вариант нравится, стоит бронировать быстрее',
    ]);
    expect(view({ hotelAvailability: 'request', flightThere: 'few', flightBack: 'yes' })).toEqual([
      'отель под запрос - менеджер подтвердит',
      'на рейсе туда мест мало - если вариант нравится, стоит бронировать быстрее',
    ]);
    expect(view({ hotelAvailability: 'yes', flightThere: 'yes', flightBack: 'yes' })).toEqual([
      'есть',
      'есть',
    ]);
    expect(view({ hotelAvailability: 'no', flightThere: 'yes', flightBack: 'no' })).toEqual([
      'в отеле номеров нет - этот вариант не предлагай',
      'на рейсе обратно мест нет - этот вариант не предлагай',
    ]);
  });
```

#### Правка `apps/api/src/ai/ai-format.spec.ts`

Было:

```ts
      price_kgs: '≈ 108 019 сом',
      availability: 'мест мало — если вариант нравится, стоит бронировать быстрее',
      placement: null,
    });
```

Стало:

```ts
      price_kgs: '≈ 108 019 сом',
      // Stage 10, part 47: the hotel and the flights apart; the flight back on request — nothing.
      hotel_places: 'в отеле номеров мало',
      flight_seats: null,
      placement: null,
    });
    // The kind of the flight, when told (stage 10, part 47).
    expect(offerView(OFFER, 3, null, 'charter')).toMatchObject({ flight_kind: 'charter' });
    expect(view).not.toHaveProperty('flight_kind');
```

#### Правка `apps/api/src/ai/ai-context.spec.ts`

Было:

```ts
    expect(AI_RULES).toContain('block_package, beach_line, availability');
```

Стало:

```ts
    expect(AI_RULES).toContain(
      'block_package, flight_kind, beach_line, hotel_places, flight_seats',
    );
    // Stage 10, part 47: no field `availability` any more.
    expect(AI_RULES).not.toMatch(/\bavailability\b/u);
```

#### Правка `apps/api/src/ai/ai-context.spec.ts` (итоговая проверка: «есть» только на вопрос о местах)

В конец последнего `describe` добавить:

```ts
  it('lets «есть» of hotel_places and flight_seats be told only to a question of the places (stage 10, part 47, the review)', () => {
    expect(AI_RULES).toContain(
      'и только если поле не null («есть» — только на вопрос клиента о местах);',
    );
  });
```

#### Правка `apps/api/src/ai/ai-list-flights.spec.ts`

Было:

```ts
    expect(offers.map((offer) => offer['availability'])).toEqual([
      'отель под запрос - менеджер подтвердит',
      null,
      null,
    ]);
```

Стало:

```ts
    // Stage 10, part 47: the rooms of the hotel apart from the seats of the flights.
    expect(offers.map((offer) => offer['hotel_places'])).toEqual([
      'отель под запрос - менеджер подтвердит',
      'есть',
      'есть',
    ]);
    expect(offers.some((offer) => 'availability' in offer)).toBe(false);
```

#### Правка `apps/api/src/ai/ai-offer-details-tool.spec.ts`

Было:

```ts
    expect(charter.output['airline']).toBe('Sunday Airlines');
    expect(regular.output['airline']).toBe('Flydubai');
  });
});
```

Стало:

```ts
    expect(charter.output['airline']).toBe('Sunday Airlines');
    expect(regular.output['airline']).toBe('Flydubai');
  });
});

describe('the kind of the flight and the places of the offer (stage 10, part 47)', () => {
  it('tells the kind of the flight and the places of the hotel and of each flight apart, as the list', async () => {
    const scheduled = await details(toolsWith({ status: 'none' }).tools);
    const block = {
      ...OFFER,
      hotelAvailability: 'request' as const,
      flightThere: 'yes' as const,
      flightBack: 'few' as const,
      raw: { ...OFFER.raw, tour: 'VN: Фукуок из Алматы (BLOCK: Scat)' },
    };
    const charter = await details(toolsWith({ status: 'none' }, block).tools);

    expect(scheduled.output).toMatchObject({
      flight_kind: 'regular',
      hotel_places: 'есть',
      flight_seats: 'на рейсе туда мест мало - если вариант нравится, стоит бронировать быстрее',
    });
    expect(charter.output).toMatchObject({
      flight_kind: 'charter',
      hotel_places: 'отель под запрос - менеджер подтвердит',
      flight_seats: 'на рейсе обратно мест мало - если вариант нравится, стоит бронировать быстрее',
    });
    expect(scheduled.output).not.toHaveProperty('availability');
  });
});
```

Создайте `apps/api/src/ai/ai-flight-kind-tool.spec.ts`:

```ts
import {
  type OfferSummary,
  type SearchResults,
  type SettingKey,
  settingDefinition,
} from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { ListFacts, OfferContents } from '../search/offer-contents.js';
import { AiTools } from './ai-tools.js';
import type { ShownOffer } from './conversation-offers.js';

/*
 * The kind of the flight and the places of the variants of a list as the model reads them (stage
 * 10, part 47 — the dialogue of 01.12.2026, Phuket from Almaty over the New Year: «а это
 * чартерные рейсы?» was told «в данных не уточнено» of the tour «а/к Air Astana block», and «по
 * этому отелю мест мало» of few seats on the flight there of the whole list).
 */

const unused = () => Promise.reject(new Error('not used by this test'));
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
const CONTEXT = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12' };
const SEARCH_ID = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00';
const BLOCK = 'TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Air Astana block Ст 2';
const GDS = 'TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Air Astana GDS';
const FEW = 'мест мало - если вариант нравится, стоит бронировать быстрее';

/** A variant of the list: its tour and room, the places the supplier says. */
interface Variant {
  tour?: string;
  room?: string;
  hotel?: OfferSummary['hotelAvailability'];
  there?: OfferSummary['flightThere'];
  back?: OfferSummary['flightBack'];
  checkIn?: string;
}

const summaryOf = (at: number, variant: Variant): OfferSummary => ({
  id: `019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f0${at + 1}`,
  supplier: 'kompas',
  hotel: ['Andaman Beach Hotel Phuket', 'Courtyard By Marriott Phuket', 'Kata Sea Breeze'][at]!,
  resort: 'Пхукет',
  stars: 4,
  category: '4*',
  room: variant.room ?? 'Deluxe',
  meal: 'BB',
  checkIn: variant.checkIn ?? '2026-12-25',
  nights: 7,
  adults: 2,
  childrenAges: [],
  price: 3_000 + at * 100,
  currency: 'USD',
  priceKgs: null,
  kgsRate: null,
  hotelAvailability: variant.hotel ?? 'yes',
  flightThere: variant.there ?? 'yes',
  flightBack: variant.back ?? 'yes',
  instantConfirmation: null,
  hotelLink: null,
  tourLink: null,
});

const shownOf = (offer: OfferSummary, at: number, variant: Variant): ShownOffer => ({
  id: offer.id,
  searchId: SEARCH_ID,
  rank: at + 1,
  supplierId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01',
  supplierCode: offer.supplier,
  externalOfferId: `0x${at}`,
  request: { departureId: '9', tourKey: '8534' },
  hotelExternalId: String(at + 1),
  hotelName: offer.hotel,
  resortExternalId: '67',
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
  raw: {
    ...(variant.tour === undefined ? {} : { tour: variant.tour }),
    checkOut: '2027-01-01',
  },
  hotelKey: null,
  createdAt: new Date('2026-12-01T05:00:00.000Z'),
  number: at + 1,
  list: 1,
  index: at + 1,
  current: true,
});

/** search_tours over these variants, its list read with `facts`. */
function toolsOf(
  variants: readonly Variant[],
  facts: ListFacts = { groups: [], items: new Map() },
) {
  const offers = variants.map((variant, at) => summaryOf(at, variant));
  const results: SearchResults = {
    kind: 'results',
    searchId: SEARCH_ID,
    partial: false,
    cached: false,
    searchedAt: '2026-12-01T05:00:00.000Z',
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
    offers,
  };
  const contents: Pick<OfferContents, 'forOffer' | 'listFacts'> = {
    forOffer: unused,
    listFacts: () => Promise.resolve(facts),
  };
  let numbered = false;
  return new AiTools(
    { search: () => Promise.resolve(results) },
    { options: unused },
    {
      number: (_id, ids) => {
        numbered = true;
        return Promise.resolve(new Map(ids.map((id, index) => [id, index + 1])));
      },
      find: unused,
      current: () =>
        Promise.resolve(
          numbered ? offers.map((offer, at) => shownOf(offer, at, variants[at]!)) : [],
        ),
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
    undefined,
    contents,
  );
}

const PHUKET = JSON.stringify({
  departure: null,
  country: 'Китай',
  resorts: [],
  check_in_from: '2026-12-25',
  check_in_to: '2026-12-25',
  nights_from: 7,
  nights_to: 7,
  adults: 2,
  children_ages: [],
  meals: [],
  stars: [],
  budget_max: null,
  budget_currency: null,
  destination: 'Хайнань',
  new_year: false,
  direction: null,
  cheaper: false,
  rooms: null,
  return_date: null,
  must_include: null,
  occasion: null,
});

const search = async (variants: readonly Variant[], facts?: ListFacts) =>
  (await toolsOf(variants, facts).call('search_tours', PHUKET, CONTEXT)).output;
const offersOf = (output: Record<string, unknown>) => output['offers'] as Record<string, unknown>[];

describe('the kind of the flight of each variant and of the list (stage 10, part 47)', () => {
  it('tells a list of block tours a charter, each variant and the whole list', async () => {
    const output = await search([{ tour: BLOCK }, { tour: BLOCK }, { tour: BLOCK }]);

    expect(offersOf(output).map((offer) => offer['flight_kind'])).toEqual([
      'charter',
      'charter',
      'charter',
    ]);
    expect(output['flight_kinds']).toBe('charter');
    expect(offersOf(output).some((offer) => 'regular_flight' in offer)).toBe(false);
  });

  it('tells a mixed list mixed, the scheduled flight marked as before', async () => {
    const output = await search([{ tour: BLOCK }, { tour: BLOCK }, { tour: GDS }]);

    expect(offersOf(output).map((offer) => offer['flight_kind'])).toEqual([
      'charter',
      'charter',
      'regular',
    ]);
    expect(output['flight_kinds']).toBe('mixed');
    expect(offersOf(output)[2]).toMatchObject({ regular_flight: true });
  });

  it('tells a list of scheduled flights regular', async () => {
    const output = await search([{ tour: GDS }, { tour: GDS }]);

    expect(output['flight_kinds']).toBe('regular');
  });

  it('reads the kind of the tour, never of the room: «Guest Room - Block» on a GDS tour is a scheduled flight', async () => {
    const output = await search([
      { tour: GDS, room: 'Guest Room - Block' },
      { room: 'Superior - Block' },
      { tour: GDS },
    ]);

    const kinds = offersOf(output).map((offer) => offer['flight_kind'] ?? null);
    expect(kinds).toEqual(['regular', null, 'regular']);
    // A variant whose kind is not known: the list is not said to be all of one kind.
    expect(output).not.toHaveProperty('flight_kinds');
  });
});

describe('the places of the hotel and of the flights apart (stage 10, part 47)', () => {
  it('says few seats on the flight there of every variant once, of the list, and the rooms of each hotel', async () => {
    // The five hotels of the dialogue of 01.12.2026: on request, Courtyard with rooms, the flight
    // there with few seats for all.
    const output = await search([
      { tour: BLOCK, hotel: 'request', there: 'few' },
      { tour: BLOCK, hotel: 'yes', there: 'few' },
      { tour: BLOCK, hotel: 'few', there: 'few' },
    ]);

    expect(output['flight_seats_all']).toBe(`на рейсе туда ${FEW}`);
    const offers = offersOf(output);
    expect(offers.some((offer) => 'flight_seats' in offer)).toBe(false);
    expect(offers.map((offer) => offer['hotel_places'])).toEqual([
      'отель под запрос - менеджер подтвердит',
      'есть',
      'в отеле номеров мало',
    ]);
    expect(offers.some((offer) => 'availability' in offer)).toBe(false);
  });

  it('does not say one flight of variants that fly on different days: the seats of each variant, none of the list', async () => {
    // The review of part 47: few seats on each one's own flight are not «this flight».
    const output = await search([
      { tour: BLOCK, there: 'few' },
      { tour: BLOCK, there: 'few', checkIn: '2026-12-27' },
    ]);

    expect(output).not.toHaveProperty('flight_seats_all');
    expect(offersOf(output).map((offer) => offer['flight_seats'])).toEqual([
      `на рейсе туда ${FEW}`,
      `на рейсе туда ${FEW}`,
    ]);
  });

  it('says the seats of each variant when they differ, with the flight', async () => {
    const output = await search([
      { tour: BLOCK, there: 'few' },
      { tour: BLOCK, back: 'few' },
      { tour: BLOCK },
    ]);

    expect(output).not.toHaveProperty('flight_seats_all');
    expect(offersOf(output).map((offer) => offer['flight_seats'])).toEqual([
      `на рейсе туда ${FEW}`,
      `на рейсе обратно ${FEW}`,
      'есть',
    ]);
  });

  it('tells the model the fields in the description of search_tours', () => {
    const description = JSON.stringify(
      toolsOf([{ tour: BLOCK }]).definitions.find((one) => one.name === 'search_tours'),
    );

    for (const words of [
      'flight_kind — вид рейса варианта: charter — чартерный рейс',
      'flight_kinds — весь список',
      'hotel_places — номера в отеле',
      'flight_seats — места на рейсе',
      'flight_seats_all — у всех вариантов списка мало мест на одном рейсе',
    ]) {
      expect([words, description.includes(words)]).toEqual([words, true]);
    }
    expect(description).not.toMatch(/\bavailability\b/u);
  });
});
```

Применение: `node $T/apply-step.mjs $P 1 1 .`, `node $T/apply-edits.mjs $P 1 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
for f in search/flight-kind ai/ai-format ai/ai-flight-kind-tool ai/ai-offer-details-tool ai/ai-list-flights ai/ai-context suppliers/samo/samo-prices; do echo "== $f"; pnpm exec vitest run apps/api/src/$f.spec.ts 2>&1 | grep -E "Tests |FAIL|Error:" | head -4; done
```

Expected: `flight-kind.spec.ts`, `ai-format.spec.ts` — нет `offerFlightKind`, `hotelPlacesNote`, `flightSeatsNote` (`is not a function`); `ai-flight-kind-tool.spec.ts`, `ai-offer-details-tool.spec.ts`, `ai-list-flights.spec.ts`, `ai-context.spec.ts` — новые проверки падают (полей нет, есть `availability`); `samo-prices.spec.ts` проходит (`YYYR` уже `request`).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/search/flight-kind.ts`

Было:

```ts
/** Whether a stored offer (its `raw`) flies a scheduled flight. */
export function isRegularOffer(raw: unknown): boolean {
  const { tour, regularFlight } = readOfferRaw(raw);
  return flightKindOf(tour, regularFlight) === 'regular';
}
```

Стало:

```ts
/** Whether a stored offer (its `raw`) flies a scheduled flight. */
export function isRegularOffer(raw: unknown): boolean {
  const { tour, regularFlight } = readOfferRaw(raw);
  return flightKindOf(tour, regularFlight) === 'regular';
}

/**
 * The kind of the flight of a stored offer as the model and the customer's list are told it (stage
 * 10, part 47 — the dialogue of 01.12.2026: «а это чартерные рейсы?» was answered «в данных не
 * уточнено» of the tour «а/к Air Astana block»): flightKindOf of its tour and the supplier's mark;
 * null — a package without a flight (`packetType` 2), or a tour whose name says neither and no
 * mark of the supplier (SAMO marks every price: `freightExternal`) — nothing read, nothing told.
 * The order of a list still takes such a tour for a charter (isRegularOffer).
 */
export function offerFlightKind(raw: unknown): FlightKind | null {
  const { tour, regularFlight, packetType } = readOfferRaw(raw);
  if (packetType === 2) return null;
  const named = tour !== undefined && (CHARTER_TOUR.test(tour) || REGULAR_TOUR.test(tour));
  if (!named && regularFlight === undefined) return null;
  return flightKindOf(tour, regularFlight);
}
```

#### Правка `apps/api/src/ai/ai-format.ts`

Было:

```ts
import type { OfferSummary } from '@amin/contracts';
import { childBedOf, OWN_BED_FROM_AGE } from '../search/suitable-variant.js';
```

Стало:

```ts
import type { OfferSummary } from '@amin/contracts';
import type { FlightKind } from '../search/flight-kind.js';
import { childBedOf, OWN_BED_FROM_AGE } from '../search/suitable-variant.js';
```

#### Правка `apps/api/src/ai/ai-format.ts`

Было:

```ts
/**
 * What the model may tell of the places of an offer, in words (stage 6, part 5d): the supplier's
 * flags («наличие по запросу») are not for a customer. `few` of the hotel or a flight — few places;
 * `no` — none; `yes`, `unknown` and a flight on request — nothing to say (a manager checks at the
 * booking). The hotel on request (stage 10, part 17: the agency's task 8) — said apart from the
 * seats of the flights: HOTEL_ON_REQUEST.
 */
export function availabilityNote(offer: OfferSummary): string | null {
  const flags = [offer.hotelAvailability, offer.flightThere, offer.flightBack];
  if (flags.includes('no')) return 'мест нет — этот вариант не предлагай';
  const said: string[] = [];
  if (flags.includes('few')) {
    said.push('мест мало — если вариант нравится, стоит бронировать быстрее');
  }
  if (offer.hotelAvailability === 'request') said.push(HOTEL_ON_REQUEST);
  return said.length === 0 ? null : said.join('; ');
}
```

Стало:

```ts
/** What the model is told of few seats on a flight, after the flight (flightSeatsNote). */
export const SEATS_FEW = 'мест мало - если вариант нравится, стоит бронировать быстрее';

/**
 * The rooms of the hotel of an offer in words for the model (stage 6, part 5d: the supplier's
 * flags are not for a customer; stage 10, part 47 — the dialogue of 01.12.2026: «по этому отелю
 * мест мало» was said of few seats on the flight there, the one line `availability` had the hotel
 * and both flights): `yes` — «есть» (the model says it when asked), few, on request
 * (HOTEL_ON_REQUEST, stage 10, part 17: a part of the stay on request is the whole — hotelAvailabilityOf),
 * none; null — not known.
 */
export function hotelPlacesNote(hotel: OfferSummary['hotelAvailability']): string | null {
  switch (hotel) {
    case 'yes':
      return 'есть';
    case 'few':
      return 'в отеле номеров мало';
    case 'request':
      return HOTEL_ON_REQUEST;
    case 'no':
      return 'в отеле номеров нет - этот вариант не предлагай';
    default:
      return null;
  }
}

/**
 * The seats of the flights of an offer in words for the model (stage 10, part 47), with the flight
 * they are of: none on one — «на рейсе обратно мест нет - …»; few — «на рейсе туда мест мало - …»
 * (both — «на рейсах туда и обратно»); seats on both — «есть»; a flight on request or not known says
 * nothing (a manager checks at the booking), as before.
 */
export function flightSeatsNote(
  there: OfferSummary['flightThere'],
  back: OfferSummary['flightBack'],
): string | null {
  const on = (flag: OfferSummary['flightThere']): string | null => {
    const legs = [there === flag ? 'туда' : null, back === flag ? 'обратно' : null].filter(
      (leg) => leg !== null,
    );
    if (legs.length === 0) return null;
    return legs.length === 2 ? 'на рейсах туда и обратно' : `на рейсе ${legs[0]!}`;
  };
  const none = on('no');
  if (none !== null) return `${none} мест нет - этот вариант не предлагай`;
  const few = on('few');
  if (few !== null) return `${few} ${SEATS_FEW}`;
  return there === 'yes' && back === 'yes' ? 'есть' : null;
}
```

#### Правка `apps/api/src/ai/ai-format.ts`

Было:

```ts
  price_kgs: string | null;
  /** The places, in words (availabilityNote); null — nothing to say. */
  availability: string | null;
}
```

Стало:

```ts
  price_kgs: string | null;
  /** The rooms of the hotel, in words (hotelPlacesNote, stage 10, part 47); null — not known. */
  hotel_places: string | null;
  /** The seats of the flights, in words (flightSeatsNote); null — nothing to say. */
  flight_seats: string | null;
  /** The kind of the flight (offerFlightKind, stage 10, part 47); none — not known. */
  flight_kind?: FlightKind;
}
```

#### Правка `apps/api/src/ai/ai-format.ts`

Было:

```ts
export function offerView(
  offer: OfferSummary,
  index: number,
  placement: string | null = null,
): OfferView {
```

Стало:

```ts
export function offerView(
  offer: OfferSummary,
  index: number,
  placement: string | null = null,
  flightKind: FlightKind | null = null,
): OfferView {
```

#### Правка `apps/api/src/ai/ai-format.ts`

Было:

```ts
    price_kgs: formatKgs(offer.priceKgs),
    availability: availabilityNote(offer),
  };
}
```

Стало:

```ts
    price_kgs: formatKgs(offer.priceKgs),
    hotel_places: hotelPlacesNote(offer.hotelAvailability),
    flight_seats: flightSeatsNote(offer.flightThere, offer.flightBack),
    ...(flightKind === null ? {} : { flight_kind: flightKind }),
  };
}
```

#### Правка `apps/api/src/ai/offer-contents-for-ai.ts`

Было:

```ts
 * 2026-11-17); the seats a customer is told are those of the price (`availability`).
```

Стало:

```ts
 * 2026-11-17); the seats a customer is told are those of the price (`flight_seats`, stage 10,
 * part 47).
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
import { isRegularOffer } from '../search/flight-kind.js';
```

Стало:

```ts
import { isRegularOffer, offerFlightKind } from '../search/flight-kind.js';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  childBedForAi,
  formatKgs,
  formatMoney,
  hotelNameForAi,
  offerView,
```

Стало:

```ts
  childBedForAi,
  flightSeatsNote,
  formatKgs,
  formatMoney,
  hotelNameForAi,
  hotelPlacesNote,
  offerView,
  SEATS_FEW,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    airline: airlineOf(readOfferRaw(offer.raw).tour) ?? null,
  };
}

/** What compare_departures found from a city (stage 10, part 35b). */
```

Стало:

```ts
    airline: airlineOf(readOfferRaw(offer.raw).tour) ?? null,
    // The kind of the flight and the places, as of a variant of a list (stage 10, part 47).
    ...flightKindView(offer.raw),
    hotel_places: hotelPlacesNote(offer.hotelAvailability),
    flight_seats: flightSeatsNote(offer.flightThere, offer.flightBack),
  };
}

/** `flight_kind` of an offer (stage 10, part 47: offerFlightKind); none — not known. */
function flightKindView(raw: unknown): { flight_kind?: 'charter' | 'regular' } {
  const kind = offerFlightKind(raw);
  return kind === null ? {} : { flight_kind: kind };
}

/** What compare_departures found from a city (stage 10, part 35b). */
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
const shownView = (offer: ShownOffer, ownBedFrom: number = OWN_BED_FROM_AGE) => {
  const placement = readOfferRaw(offer.raw).placement ?? null;
  return {
    ...offerView(toOfferSummary(offer), offer.index, placement),
```

Стало:

```ts
const shownView = (offer: ShownOffer, ownBedFrom: number = OWN_BED_FROM_AGE) => {
  const placement = readOfferRaw(offer.raw).placement ?? null;
  return {
    // With the kind of the flight (stage 10, part 47).
    ...offerView(toOfferSummary(offer), offer.index, placement, offerFlightKind(offer.raw)),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    ...offerView(toOfferSummary(offer), 1, raw.placement ?? null),
  };
  delete view['offer'];
```

Стало:

```ts
    ...offerView(toOfferSummary(offer), 1, raw.placement ?? null, offerFlightKind(offer.raw)),
  };
  delete view['offer'];
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
/** The longest name of a tour the model reads (stage 10, part 32a). */
const TOUR_FOR_AI = 200;
```

Стало:

```ts
/** The longest name of a tour the model reads (stage 10, part 32a). */
const TOUR_FOR_AI = 200;

/**
 * What the model is told of every variant of a list at once (stage 10, part 47 — «а это
 * чартерные рейсы?» of the whole list; «по этому отелю мест мало» of few seats on the one flight
 * of all five): `flight_kinds` — charter or regular when every variant has that flight_kind, mixed
 * when there are both; `flight_seats_all` — every variant (two and more) has the same few seats
 * on a flight: said once of the list, and the variants then have no flight_seats of their own.
 */
function listWide(views: readonly Record<string, unknown>[]): {
  head: Record<string, unknown>;
  offers: Record<string, unknown>[];
} {
  const kinds = views.map((view) => view['flight_kind']);
  const known = new Set(kinds.filter((kind) => kind !== undefined));
  const flightKinds =
    known.size > 1
      ? 'mixed'
      : known.size === 1 && !kinds.includes(undefined)
        ? kinds[0]
        : undefined;
  const seats = views[0]?.['flight_seats'];
  // One flight of all (stage 10, part 47, the review): the same day, nights and airline.
  const same = (key: string) => views.every((view) => view[key] === views[0]?.[key]);
  const all =
    views.length > 1 &&
    typeof seats === 'string' &&
    seats.endsWith(SEATS_FEW) &&
    views.every((view) => view['flight_seats'] === seats) &&
    same('check_in') &&
    same('nights') &&
    same('airline')
      ? seats
      : undefined;
  return {
    head: {
      ...(flightKinds === undefined ? {} : { flight_kinds: flightKinds }),
      ...(all === undefined ? {} : { flight_seats_all: all }),
    },
    offers:
      all === undefined
        ? [...views]
        : views.map((view) =>
            Object.fromEntries(Object.entries(view).filter(([key]) => key !== 'flight_seats')),
          ),
  };
}

/** The variants of a list under `key`, after what is told of them all (listWide). */
function wideOffers(
  views: readonly Record<string, unknown>[],
  key: 'offers' | 'candidates' = 'offers',
): Record<string, unknown> {
  const wide = listWide(views);
  return { ...wide.head, [key]: wide.offers };
}

/** A list shown, what is told of all its variants (listWide) before the rest of its tail. */
function widened(shown: ShownList): ShownList {
  const wide = listWide(shown.offers);
  return { ...shown, offers: wide.offers, tail: { ...wide.head, ...shown.tail } };
}
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    return {
      offers: inList.map((offer) => {
        const tour = readOfferRaw(offer.raw).tour;
```

Стало:

```ts
    // The kind of the flights and the seats of the whole list (stage 10, part 47).
    return widened({
      offers: inList.map((offer) => {
        const tour = readOfferRaw(offer.raw).tour;
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      listed: inList,
      ...(list === null ? {} : { list: await this.#withLinks(list, listed, listInput) }),
    };
  }
```

Стало:

```ts
      listed: inList,
      ...(list === null ? {} : { list: await this.#withLinks(list, listed, listInput) }),
    });
  }
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        ...(levels === undefined ? {} : { price_levels: levels }),
        candidates: candidates.map((one, at) =>
          candidateView(one.offer, CANDIDATE_LABELS[at]!, {
            why: found.picks?.[one.offer.id] ?? 'more',
            required: one.required,
            putBack: one.putBack,
            agencyNote: found.agencyNotes?.[one.offer.id] ?? null,
            beachLine: found.beachLines?.[one.offer.id],
            priceLevel: one.level,
            choice: found.choices?.[one.offer.id],
            nightUntil,
          }),
        ),
        message: CHOOSE_MESSAGE,
```

Стало:

```ts
        ...(levels === undefined ? {} : { price_levels: levels }),
        // The kind of the flights and the seats of all the candidates (stage 10, part 47).
        ...wideOffers(
          candidates.map((one, at) =>
            candidateView(one.offer, CANDIDATE_LABELS[at]!, {
              why: found.picks?.[one.offer.id] ?? 'more',
              required: one.required,
              putBack: one.putBack,
              agencyNote: found.agencyNotes?.[one.offer.id] ?? null,
              beachLine: found.beachLines?.[one.offer.id],
              priceLevel: one.level,
              choice: found.choices?.[one.offer.id],
              nightUntil,
            }),
          ),
          'candidates',
        ),
        message: CHOOSE_MESSAGE,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
            offers: listed.map((offer) => ({
              ...shownView(offer, ownBedFrom),
              ...chargesForAi(offer, charges[offer.id]),
              includes: includes[offer.id] ?? null,
            })),
```

Стало:

```ts
            // The kind of the flights and the seats of all the variants (stage 10, part 47).
            ...wideOffers(
              listed.map((offer) => ({
                ...shownView(offer, ownBedFrom),
                ...chargesForAi(offer, charges[offer.id]),
                includes: includes[offer.id] ?? null,
              })),
            ),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
            offers: listed.map((offer) => ({
              ...listedView(offer, listInput.texts.ownBedFrom),
              ...chargesForAi(offer, charges[offer.id]),
              // The airline of the list (stage 10, part 34c): the model names it as the customer reads it.
              airline: airlines[offer.id] ?? airlineOf(readOfferRaw(offer.raw).tour) ?? null,
              includes: includes[offer.id] ?? null,
            })),
```

Стало:

```ts
            // The kind of the flights and the seats of all the dates (stage 10, part 47).
            ...wideOffers(
              listed.map((offer) => ({
                ...listedView(offer, listInput.texts.ownBedFrom),
                ...chargesForAi(offer, charges[offer.id]),
                // The airline of the list (stage 10, part 34c): the model names it as the customer reads it.
                airline: airlines[offer.id] ?? airlineOf(readOfferRaw(offer.raw).tour) ?? null,
                includes: includes[offer.id] ?? null,
              })),
            ),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        offers: listed.map((offer) => ({
          ...listedView(offer, listInput.texts.ownBedFrom),
          ...chargesForAi(offer, charges[offer.id]),
          airline: airlines[offer.id] ?? airlineOf(readOfferRaw(offer.raw).tour) ?? null,
          includes: includes[offer.id] ?? null,
        })),
```

Стало:

```ts
        // The kind of the flights and the seats of all the dates (stage 10, part 47).
        ...wideOffers(
          listed.map((offer) => ({
            ...listedView(offer, listInput.texts.ownBedFrom),
            ...chargesForAi(offer, charges[offer.id]),
            airline: airlines[offer.id] ?? airlineOf(readOfferRaw(offer.raw).tour) ?? null,
            includes: includes[offer.id] ?? null,
          })),
        ),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
availability — «мест мало», «мест нет» или «отель под запрос» своими словами; null — ничего об этом не говори.
```

Стало:

```ts
hotel_places — номера в отеле: есть, мало, под запрос или нет; flight_seats — места на рейсе (туда, обратно или оба): есть, мало или нет; каждое о своём: мало мест на рейсе — не об отеле; «есть» сам не называй, только на вопрос о местах; null — ничего об этом не говори. flight_seats_all — у всех вариантов списка мало мест на одном рейсе: скажи один раз про список (у вариантов тогда flight_seats нет). flight_kind — вид рейса варианта: charter — чартерный рейс (места туроператора на рейсе), regular — регулярный; flight_kinds — весь список: charter, regular или mixed; поля нет — вид рейса не известен.
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
что входит в тур (includes), особенности отеля,
```

Стало:

```ts
что входит в тур (includes), вид рейса и места (flight_kind, hotel_places, flight_seats — как в search_tours), особенности отеля,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
Цены — только из offers.
```

Стало:

```ts
Цены — только из offers. flight_kind, flight_kinds, hotel_places, flight_seats, flight_seats_all — как в search_tours.
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
заново (как у search_tours)
```

Стало:

```ts
заново (как у search_tours, с flight_kind, flight_kinds, hotel_places, flight_seats и flight_seats_all)
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
room, meal, airline;
```

Стало:

```ts
room, meal, airline, flight_kind, hotel_places, flight_seats (как в search_tours);
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
block_package, beach_line, availability; у кандидатов
```

Стало:

```ts
block_package, flight_kind, beach_line, hotel_places, flight_seats; у кандидатов
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
availability («мест мало»/«мест нет») — своими словами и только если поле не null;
```

Стало:

```ts
hotel_places (номера отеля) и flight_seats (места на рейсе) — своими словами, каждое о своём, и только если поле не null («есть» — только на вопрос клиента о местах);
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
В availability «отель под запрос» — скажи
```

Стало:

```ts
В hotel_places «отель под запрос» — скажи
```

Применение: `node $T/apply-edits.mjs $P 1 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in search/flight-kind ai/ai-format ai/ai-flight-kind-tool ai/ai-offer-details-tool ai/ai-list-flights ai/ai-context suppliers/samo/samo-prices ai/ai-tools ai/ai-compare-departures-tool ai/ai-hotel-variants-tool ai/ai-hotel-search-tool ai/ai-rooms-tool ai/ai-model-picks ai/ai-turn-choice ai/ai-charges-tool ai/ai-hotel-rooms-tool ai/offer-contents-for-ai; do echo "== $f"; pnpm exec vitest run apps/api/src/$f.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4; done
```

Expected: `types-ok`; все проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec prettier --check
git add -A apps
git commit -m "feat(ai): the kind of the flight of every variant and of the list for the model, the rooms of the hotel and the seats of each flight apart, few seats of the whole list said once

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---

### Task 2: Экскурсия модели — `excursions` по названию из пакета (`ai/excursions.ts`)

**Files:**
- Create: `apps/api/src/ai/excursions.ts`, `apps/api/src/ai/excursions.spec.ts`
- Modify: `apps/api/src/ai/ai-tools.ts` (`offerFacts`, `excursionsView`; `search_tours`, `choose_offers`, `get_hotel_variants`, `find_hotel_tours` одного и нескольких номеров, `get_offer_details`; описания), `apps/api/src/ai/ai-context.ts` (`AI_RULES`: поля состава тура), `apps/api/src/ai/ai-flight-kind-tool.spec.ts`, `apps/api/src/ai/ai-offer-details-tool.spec.ts`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/ai/excursions.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { excursionOf, excursionsForAi, excursionsOf, excursionTitle } from './excursions.js';

/*
 * The excursions of a package by their names (stage 10, part 47): the live lines of Kompas
 * (`SearchTour_PACKET` of the samples kompas.block-almaty-phuket and kompas.gds-almaty-bangkok, the
 * dialogue of 01.12.2026), the line of the tests of the list and the made-up one of ai-eval.
 */

const PHUKET =
  'Экскурсии: TH: Group Exc Discovery Tour Phuket: Храм Ват Чалонг+змеиная ферма+королевская аптека+ювелирный и латексный центр (free, 5 ч)';
const PATTAYA = 'Экскурсии: TH: TK Group Exc City Tour Pattaya (free, 4 ч)';
const SHARJAH = 'Экскурсии: AE: Group Exc Sharjah City Tour (free, 4 ч)';

describe('the name of an excursion of a package (stage 10, part 47)', () => {
  it('reads the live names: the service words, the code of the country and the marks of the supplier left out', () => {
    expect(excursionOf(PHUKET)).toEqual({
      name: 'Discovery Tour Phuket',
      program: 'Храм Ват Чалонг, змеиная ферма, королевская аптека, ювелирный и латексный центр',
      hours: '5',
      stopped: false,
    });
    expect(excursionOf(PATTAYA)).toEqual({
      name: 'City Tour Pattaya',
      program: null,
      hours: '4',
      stopped: false,
    });
    expect(excursionOf(SHARJAH)).toMatchObject({ name: 'Sharjah City Tour', hours: '4' });
    expect(excursionOf('Экскурсии: TH: Discovery Tour')).toEqual({
      name: 'Discovery Tour',
      program: null,
      hours: null,
      stopped: false,
    });
    expect(excursionOf('Экскурсии: TR: Group Exc Old Town Kemer (free, 4 ч)')).toMatchObject({
      name: 'Old Town Kemer',
      hours: '4',
    });
  });

  it('keeps a bracket that is not of the supplier’s marks, reads hours in other words, and the stop', () => {
    expect(
      excursionOf('Экскурсии: VN: Ind Exc Grand World (Phu Quoc) (paid, 3.5 h)', true),
    ).toEqual({
      name: 'Grand World (Phu Quoc)',
      program: null,
      hours: '3.5',
      stopped: true,
      paid: true,
    });
    expect(excursionOf('Excursion: SIC Phi Phi Islands (6 часов)')).toMatchObject({
      name: 'Phi Phi Islands',
      hours: '6',
    });
    // Nothing but the service words: no excursion to tell.
    expect(excursionOf('Экскурсии: TH: Group Exc')).toBeNull();
  });

  it('keeps «Individual» (it tells an individual from a group one), and a time of day does not split the name', () => {
    expect(excursionOf('Экскурсии: TH: Individual Desert Safari (free, 5 ч)')).toMatchObject({
      name: 'Individual Desert Safari',
      program: null,
    });
    expect(excursionOf('Экскурсии: TH: Ind Exc Desert Safari')).toMatchObject({
      name: 'Desert Safari',
    });
    expect(excursionOf('Экскурсии: TH: Sightseeing 10:00 Old Town')).toMatchObject({
      name: 'Sightseeing 10:00 Old Town',
      program: null,
    });
    expect(excursionOf('Экскурсии: TH: Sightseeing 10:00: Храм+рынок')).toMatchObject({
      name: 'Sightseeing 10:00',
      program: 'Храм, рынок',
    });
  });

  it('gives the model a paid excursion as it is: «paid», not «in the price»', () => {
    const paid = excursionOf('Экскурсии: VN: Ind Exc Grand World (paid, 3 ч)')!;
    expect(paid.paid).toBe(true);
    expect(excursionsForAi([paid])).toEqual([
      { name: 'Grand World', program: null, duration: '3 ч', paid: true },
    ]);
    expect(excursionOf(PATTAYA)!.paid).toBeUndefined();
  });

  it('reads the excursions of a package, the other lines left out', () => {
    const line = (kind: 'flight' | 'excursion', name: string, stopped = false) => ({
      kind,
      name,
      stopped,
    });

    expect(
      excursionsOf([line('flight', 'Алматы -> Пхукет'), line('excursion', PHUKET, true)]),
    ).toEqual([{ ...excursionOf(PHUKET)!, stopped: true }]);
    expect(excursionsOf(null)).toEqual([]);
  });

  it('tells the model the name, what it is made of, its hours and that it is in the price', () => {
    expect(excursionsForAi([excursionOf(PHUKET)!, excursionOf(PATTAYA, true)!])).toEqual([
      {
        name: 'Discovery Tour Phuket',
        program: 'Храм Ват Чалонг, змеиная ферма, королевская аптека, ювелирный и латексный центр',
        duration: '5 ч',
        in_price: true,
      },
      { name: 'City Tour Pattaya', program: null, duration: '4 ч', in_price: true, stopped: true },
    ]);
  });

  it('writes the short title of the list, its hours in the words of the language', () => {
    expect(excursionTitle(excursionOf(PHUKET)!)).toBe('Discovery Tour Phuket (5 ч)');
    expect(excursionTitle(excursionOf(PATTAYA)!, 'саат')).toBe('City Tour Pattaya (4 саат)');
    expect(excursionTitle(excursionOf('Экскурсии: TH: Discovery Tour')!)).toBe('Discovery Tour');
  });
});
```

#### Правка `apps/api/src/ai/ai-flight-kind-tool.spec.ts`

Было:

```ts
    expect(description).not.toMatch(/\bavailability\b/u);
  });
});
```

Стало:

```ts
    expect(description).not.toMatch(/\bavailability\b/u);
  });
});

describe('the excursions of the variants for the model (stage 10, part 47)', () => {
  const line = (kind: 'flight' | 'hotel' | 'excursion', name: string) => ({
    kind,
    name,
    dateFrom: null,
    dateTo: null,
    url: null,
    stopped: false,
  });
  const PHUKET =
    'Экскурсии: TH: Group Exc Discovery Tour Phuket: Храм Ват Чалонг+змеиная ферма+королевская аптека+ювелирный и латексный центр (free, 5 ч)';

  it('names the excursion of each variant whose package has one, and none of the others', async () => {
    const withTour = [
      line('flight', 'Алматы -> Пхукет'),
      line('hotel', 'X'),
      line('excursion', PHUKET),
    ];
    const output = await search([{ tour: BLOCK }, { tour: BLOCK }, { tour: BLOCK }], {
      groups: [],
      items: new Map([
        ['019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f01', withTour],
        ['019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f02', [line('flight', 'Алматы -> Пхукет')]],
      ]),
    });

    const offers = offersOf(output);
    expect(offers[0]!['excursions']).toEqual([
      {
        name: 'Discovery Tour Phuket',
        program: 'Храм Ват Чалонг, змеиная ферма, королевская аптека, ювелирный и латексный центр',
        duration: '5 ч',
        in_price: true,
      },
    ]);
    expect(offers[0]!['includes']).toEqual(['перелёт', 'экскурсия', 'проживание']);
    expect(offers[1]).not.toHaveProperty('excursions');
    expect(offers[2]).not.toHaveProperty('excursions');
    const description = JSON.stringify(
      toolsOf([{ tour: BLOCK }]).definitions.find((one) => one.name === 'search_tours'),
    );
    expect(description).toContain('excursions — экскурсии, включённые в тур');
  });
});
```

#### Правка `apps/api/src/ai/ai-offer-details-tool.spec.ts`

Было:

```ts
    expect(scheduled.output).not.toHaveProperty('availability');
  });
});
```

Стало:

```ts
    expect(scheduled.output).not.toHaveProperty('availability');
  });

  it('names the excursion of the package by its name, and none without a package read', async () => {
    const read = await details(toolsWith({ status: 'none' }, OFFER, undefined, BLOCK).tools);
    const none = await details(toolsWith({ status: 'none' }).tools);

    expect(read.output['excursions']).toEqual([
      { name: 'Sharjah City Tour', program: null, duration: '4 ч', in_price: true },
    ]);
    expect(none.output).not.toHaveProperty('excursions');
  });
});
```

Применение: `node $T/apply-step.mjs $P 2 1 .`, `node $T/apply-edits.mjs $P 2 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
for f in excursions ai-flight-kind-tool ai-offer-details-tool; do echo "== $f"; pnpm exec vitest run apps/api/src/ai/$f.spec.ts 2>&1 | grep -E "Tests |FAIL|Error:" | head -4; done
```

Expected: `excursions.spec.ts` — модуля нет; в `ai-flight-kind-tool.spec.ts` и `ai-offer-details-tool.spec.ts` новые тесты падают (поля `excursions` нет).

- [ ] **Step 3: Код**

Создайте `apps/api/src/ai/excursions.ts`:

```ts
import type { PackageItem } from '@amin/contracts';
import { plain } from './ai-format.js';

/*
 * The excursions of a package by their names (stage 10, part 47 — the owner, 01.12.2026: «почему
 * про экскурсию бот ничего не сказал?», «если спросят детали про экскурсии - надо раскрывать чуть
 * больше инфо»). The supplier gives a name only (`SearchTour_PACKET`: no description; the link of
 * a line, `url`, is empty in every sample of an excursion), so the name is what is told — without
 * the supplier's service words. The live names of Kompas: «Экскурсии: TH: Group Exc Discovery
 * Tour Phuket: Храм Ват Чалонг+змеиная ферма+королевская аптека+ювелирный и латексный центр (free,
 * 5 ч)», «Экскурсии: TH: TK Group Exc City Tour Pattaya (free, 4 ч)»; Crystal Bay's samples have
 * none. Pure functions.
 */

/** An excursion of a package as its name tells it. */
export interface Excursion {
  /** «Discovery Tour Phuket». */
  name: string;
  /** What it is made of by its name: «Храм Ват Чалонг, змеиная ферма, …»; null — not said. */
  program: string | null;
  /** How many hours, «5»; null — not said. */
  hours: string | null;
  /** The supplier marks it «paid»: it is not in the price (only set when so). */
  paid?: true;
  /** The supplier stopped its sale. */
  stopped: boolean;
}

/** The kind before the name: «Экскурсии: », «Excursion: ». */
const KIND = /^\s*(?:экскурси\p{L}*|excursions?)\s*:\s*/iu;
/** The codes of the countries before the name: «TH: », «AE: ». */
const COUNTRY = /^(?:[A-Za-z]{2}\s*:\s*)+/u;
/** The supplier's words of the kind of a service before the name: «TK Group Exc», «SIC», «Ind». */
const SERVICE_WORDS = /^(?:(?:TK|SIC|Group|Grp|Exc|Excursion|Ind)\b\.?\s*)+/iu;
/** The last brackets of the name. */
const TAIL = /\s*\(([^()]*)\)\s*$/u;
/** Brackets of the supplier's marks: «(free, 5 ч)», «(paid, 3.5 h)», «(6 часов)». */
const MARKS =
  /(?:^|[\s,])(?:free|paid|бесплатн\p{L}*|платн\p{L}*)(?!\p{L})|\d\s*(?:ч|час\p{L}*|h|hours?)(?!\p{L})/iu;
/** The mark «paid» in the brackets. */
const PAID = /(?:^|[\s,])(?:paid|платн\p{L}*)(?!\p{L})/iu;
/** The colon before what it is made of: not the one of a time of day, «10:00». */
const PROGRAM_COLON = /(?<!\d):|:(?!\d)/u;
/** The hours in the marks. */
const HOURS = /(\d+(?:[.,]\d+)?)\s*(?:ч|час\p{L}*|h|hours?)(?!\p{L})/iu;

/**
 * An excursion by the name of its line of the package: without the kind, the codes of the
 * countries, the service words and the brackets of the marks (their hours kept); what follows the
 * first colon is what it is made of, «+» between its parts; null — nothing but service words.
 */
export function excursionOf(name: string, stopped = false): Excursion | null {
  let text = plain(name, 300).replace(KIND, '').replace(COUNTRY, '');
  let hours: string | null = null;
  let paid = false;
  const tail = TAIL.exec(text);
  if (tail !== null && MARKS.test(tail[1]!)) {
    hours = HOURS.exec(tail[1]!)?.[1]?.replace(',', '.') ?? null;
    paid = PAID.test(tail[1]!);
    text = text.slice(0, tail.index);
  }
  text = text.replace(SERVICE_WORDS, '').trim();
  const colon = text.search(PROGRAM_COLON);
  const title = (colon === -1 ? text : text.slice(0, colon)).trim();
  const parts = (colon === -1 ? '' : text.slice(colon + 1))
    .split('+')
    .map((part) => part.trim())
    .filter((part) => part !== '');
  const program = parts.length === 0 ? null : plain(parts.join(', '), 200);
  if (title === '') {
    return program === null
      ? null
      : {
          name: plain(program, 80),
          program: null,
          hours,
          ...(paid ? { paid: true as const } : {}),
          stopped,
        };
  }
  return {
    name: plain(title, 80),
    program,
    hours,
    ...(paid ? { paid: true as const } : {}),
    stopped,
  };
}

/** The excursions of a package (`PackageItem` of the kind `excursion`); none read — none. */
export function excursionsOf(
  items: readonly Pick<PackageItem, 'kind' | 'name' | 'stopped'>[] | null | undefined,
): Excursion[] {
  return (items ?? [])
    .filter((item) => item.kind === 'excursion')
    .map((item) => excursionOf(item.name, item.stopped))
    .filter((excursion) => excursion !== null);
}

/** An excursion as the model reads it: in the package, so in the price. */
export interface ExcursionForAi {
  name: string;
  program: string | null;
  /** «5 ч»; null — not said. */
  duration: string | null;
  /** In the package, so in the price; not set of an excursion the supplier marks «paid». */
  in_price?: true;
  /** The supplier marks it «paid»: not in the price. */
  paid?: true;
  /** The supplier stopped its sale: the manager tells. */
  stopped?: true;
}

/** The excursions for the model (`excursions` of a variant). */
export function excursionsForAi(excursions: readonly Excursion[]): ExcursionForAi[] {
  return excursions.map((excursion) => ({
    name: excursion.name,
    program: excursion.program,
    duration: excursion.hours === null ? null : `${excursion.hours} ч`,
    ...(excursion.paid === true ? { paid: true as const } : { in_price: true as const }),
    ...(excursion.stopped ? { stopped: true as const } : {}),
  }));
}

/** The short title of the list: «Discovery Tour Phuket (5 ч)», the hours in `hoursWord`. */
export function excursionTitle(excursion: Excursion, hoursWord = 'ч'): string {
  return excursion.hours === null
    ? excursion.name
    : `${excursion.name} (${excursion.hours} ${hoursWord})`;
}
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
import { ConversationOffers, type ShownOffer } from './conversation-offers.js';
```

Стало:

```ts
import { ConversationOffers, type ShownOffer } from './conversation-offers.js';
import { type Excursion, excursionsForAi, excursionsOf } from './excursions.js';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
function offerFacts(facts: ListFacts): {
  flightsOf: Map<string, ListFlights>;
  includes: Record<string, string[]>;
  charges: Record<string, OfferCharges>;
} {
```

Стало:

```ts
function offerFacts(facts: ListFacts): {
  flightsOf: Map<string, ListFlights>;
  includes: Record<string, string[]>;
  charges: Record<string, OfferCharges>;
  excursions: Record<string, Excursion[]>;
} {
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  const includes: Record<string, string[]> = {};
  for (const [id, items] of facts.items) {
    const words = includesWords(items);
    if (words !== null) includes[id] = words;
  }
```

Стало:

```ts
  const includes: Record<string, string[]> = {};
  // The excursions of each package by their names (stage 10, part 47).
  const excursions: Record<string, Excursion[]> = {};
  for (const [id, items] of facts.items) {
    const words = includesWords(items);
    if (words !== null) includes[id] = words;
    const found = excursionsOf(items);
    if (found.length > 0) excursions[id] = found;
  }
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  return { flightsOf, includes, charges };
}
```

Стало:

```ts
  return { flightsOf, includes, charges, excursions };
}

/** `excursions` of a variant whose package has one (stage 10, part 47); none — none, or not read. */
const excursionsView = (found: readonly Excursion[] | undefined) =>
  found === undefined || found.length === 0 ? {} : { excursions: excursionsForAi(found) };
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    const { flightsOf, includes, charges } = offerFacts(facts);
```

Стало:

```ts
    const { flightsOf, includes, charges, excursions } = offerFacts(facts);
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
          includes: includes[offer.id] ?? null,
          // A package on a block of seats of the operator (stage 9, part 1): advised first.
```

Стало:

```ts
          includes: includes[offer.id] ?? null,
          // The excursions of its package by their names (stage 10, part 47).
          ...excursionsView(excursions[offer.id]),
          // A package on a block of seats of the operator (stage 9, part 1): advised first.
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        // The flights and what each variant includes, read before the list (stage 10, part 32a).
        const { flightsOf, includes, charges } = offerFacts(await this.#listFacts(listed, true));
```

Стало:

```ts
        // The flights and what each variant includes, read before the list (stage 10, part 32a).
        const { flightsOf, includes, charges, excursions } = offerFacts(
          await this.#listFacts(listed, true),
        );
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
                ...chargesForAi(offer, charges[offer.id]),
                includes: includes[offer.id] ?? null,
```

Стало:

```ts
                ...chargesForAi(offer, charges[offer.id]),
                includes: includes[offer.id] ?? null,
                ...excursionsView(excursions[offer.id]),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        // The flights and what each date includes, read before the list (stage 10, part 32a).
        const { flightsOf, includes, charges } = offerFacts(await this.#listFacts(listed, true));
```

Стало:

```ts
        // The flights and what each date includes, read before the list (stage 10, part 32a).
        const { flightsOf, includes, charges, excursions } = offerFacts(
          await this.#listFacts(listed, true),
        );
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
                airline: airlines[offer.id] ?? airlineOf(readOfferRaw(offer.raw).tour) ?? null,
                includes: includes[offer.id] ?? null,
```

Стало:

```ts
                airline: airlines[offer.id] ?? airlineOf(readOfferRaw(offer.raw).tour) ?? null,
                includes: includes[offer.id] ?? null,
                ...excursionsView(excursions[offer.id]),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    const listed = await this.shown.current(context.conversationId);
    const { flightsOf, includes, charges } = offerFacts(await this.#listFacts(listed, true));
```

Стало:

```ts
    const listed = await this.shown.current(context.conversationId);
    const { flightsOf, includes, charges, excursions } = offerFacts(
      await this.#listFacts(listed, true),
    );
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
            airline: airlines[offer.id] ?? airlineOf(readOfferRaw(offer.raw).tour) ?? null,
            includes: includes[offer.id] ?? null,
```

Стало:

```ts
            airline: airlines[offer.id] ?? airlineOf(readOfferRaw(offer.raw).tour) ?? null,
            includes: includes[offer.id] ?? null,
            ...excursionsView(excursions[offer.id]),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
                : packageItemsForAi(contents.items),
            flight_there: flightsForAi(contents.there),
```

Стало:

```ts
                : packageItemsForAi(contents.items),
            // The excursions of the package by their names (stage 10, part 47).
            ...excursionsView(excursionsOf(contents.items)),
            flight_there: flightsForAi(contents.there),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
price_level — уровень цены подборки без бюджета (budget, middle, upper): для совета.
```

Стало:

```ts
price_level — уровень цены подборки без бюджета (budget, middle, upper): для совета. excursions — экскурсии, включённые в тур, по названию у туроператора: name, program — что входит по названию, duration, in_price (входит в цену); как называть — в правилах; нет поля — экскурсии в составе нет или состав не прочитан.
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
includes — то же одной строкой с питанием.
```

Стало:

```ts
includes — то же одной строкой с питанием; excursions — включённые экскурсии, как в search_tours.
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
flight_kind, flight_kinds, hotel_places, flight_seats, flight_seats_all — как в search_tours.
```

Стало:

```ts
flight_kind, flight_kinds, hotel_places, flight_seats, flight_seats_all, excursions — как в search_tours.
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
с flight_kind, flight_kinds, hotel_places, flight_seats и flight_seats_all)
```

Стало:

```ts
с flight_kind, flight_kinds, hotel_places, flight_seats, flight_seats_all и excursions)
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
называй только по полям инструментов (includes, package_items,
```

Стало:

```ts
называй только по полям инструментов (includes, excursions, package_items,
```

Применение: `node $T/apply-step.mjs $P 2 3 .`, `node $T/apply-edits.mjs $P 2 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in excursions ai-flight-kind-tool ai-offer-details-tool ai-list-flights ai-hotel-variants-tool ai-hotel-search-tool ai-rooms-tool ai-tools ai-context list-facts; do echo "== $f"; pnpm exec vitest run apps/api/src/ai/$f.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4; done
```

Expected: `types-ok`; все проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec prettier --check
git add -A apps
git commit -m "feat(ai): the excursions of a package by their names for the model - the name, what it is made of, the hours, in the price - in every tool of a list and in the details

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---

### Task 3: Список клиенту — вид рейса в строке перелёта, места на рейсе и в отеле, название экскурсии

**Files:**
- Create: `apps/api/src/ai/offer-list-flight.spec.ts`
- Modify: `apps/api/src/ai/offer-list.ts` (`ListedOffer`, `OfferListInput.excursions`, `flightsSaid`, `fewSeatsOf`, `ownFlight`, `placesLines`, `excursionsSaid`, `excursionLines`; списки отелей WhatsApp и Instagram, вариантов, дат отеля; `RU_LIST_WORDS`), `apps/api/src/ai/list-words.ts` (`ListWords`: `flightKind`, `seatsFew`, `hotelFew`, `excursion`, `hours`; `KY_LIST_WORDS`), `apps/api/src/ai/list-includes.ts` (`includedPoints`: `IncludedMore`), `apps/api/src/ai/ai-tools.ts` (`excursions` во вход списка: `search_tours`, `get_hotel_variants`, `find_hotel_tours` одного и нескольких номеров); тесты списка, чьи образцы с названием тура block/GDS теперь пишут вид рейса

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/ai/offer-list-flight.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { excursionOf } from './excursions.js';
import { airlineOf, type ListedOffer, offerList, offerListText } from './offer-list.js';

/*
 * The kind of the flight, the seats and the rooms, the excursion in the customer's list (stage 10,
 * part 47 — the owner, 01.12.2026: the kind «одним словом в строке перелёта»; the seats of the
 * flight and the rooms of the hotel each a line of its own, few seats of every variant one line
 * of the head; the excursion named shortly).
 */

const BLOCK = 'TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Air Astana block Ст 2';
const GDS = 'TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Air Astana GDS';
const PHUKET = excursionOf(
  'Экскурсии: TH: Group Exc Discovery Tour Phuket: Храм Ват Чалонг+змеиная ферма+королевская аптека+ювелирный и латексный центр (free, 5 ч)',
)!;
const PATTAYA = excursionOf('Экскурсии: TH: TK Group Exc City Tour Pattaya (free, 4 ч)')!;
const WORDS = ['перелёт', 'групповой трансфер', 'страховка', 'экскурсия', 'проживание'];

/** A variant of Phuket from Almaty (the dialogue of 01.12.2026), at `index`, unless changed. */
const offer = (index: number, extra: Partial<ListedOffer> = {}): ListedOffer => ({
  id: `o${index}`,
  index,
  hotelName: ['Andaman Beach Hotel Phuket', 'Courtyard By Marriott Phuket', 'Kata Sea Breeze'][
    index - 1
  ]!,
  stars: 4,
  resortName: 'Пхукет',
  room: 'Deluxe',
  meal: 'BB',
  checkIn: '2026-12-25',
  nights: 7,
  adults: 2,
  childrenAges: [],
  price: 3_000 + index * 100,
  currency: 'USD',
  hotelAvailability: 'yes',
  flightThere: 'yes',
  flightBack: 'yes',
  raw: { tour: BLOCK, checkOut: '2027-01-01' },
  ...extra,
});
const base = {
  kind: 'hotels' as const,
  links: new Map<string, string | null>(),
  place: 'Пхукет',
  departure: 'Алматы',
};
const all = (ids: readonly string[]) => Object.fromEntries(ids.map((id) => [id, WORDS]));
const lines = (text: string) => text.split('\n');

describe('the kind of the flight in the list (stage 10, part 47)', () => {
  it('reads the airline of the tour of the dialogue: the note after the kind of the flight left out', () => {
    // «а/к Air Astana block Ст 2» was «Air Astana block Ст 2»: no airline common to the list.
    expect(airlineOf(BLOCK)).toBe('Air Astana');
    expect(airlineOf(`${GDS} +1 (my seat)`)).toBe('Air Astana');
    expect(airlineOf('UZB: Ташкент из Алматы а/к Air Astana Soft Block Ст 3')).toBe('Air Astana');
    // The kind in the brackets as a tag, the note of the seats without a kind (the review of part 47).
    expect(airlineOf('UZB: Ташкент из Алматы (Soft Block: AirAstana)')).toBe('Air Astana');
    expect(airlineOf('UZB: Ташкент из Алматы (Block: Air Astana)')).toBe('Air Astana');
    expect(airlineOf('UZB: Ташкент из Алматы а/к Air Astana Ст 2')).toBe('Air Astana');
    // Nothing reliable — no airline, never a heap of words.
    expect(airlineOf('UZB: Ташкент из Алматы (Soft Block: Ст 2)')).toBeUndefined();
  });

  it('writes the kind of every variant once, in the line of the flight', () => {
    const offers = [offer(1), offer(2), offer(3)];

    const block = lines(offerListText({ ...base, offers, includes: all(['o1', 'o2', 'o3']) }));
    const bare = lines(offerListText({ ...base, offers }));

    expect(block).toContain('✈️ авиаперелёт Air Astana, чартер');
    expect(bare).toContain('✈️ Air Astana, чартер');
    expect(bare.filter((line) => /чартер|регулярн/u.test(line))).toHaveLength(1);
    // Scheduled flights all — «регулярный рейс» of the head.
    const regular = offers.map((one) => ({ ...one, raw: { ...one.raw, tour: GDS } }));
    expect(lines(offerListText({ ...base, offers: regular }))).toContain(
      '✈️ Air Astana, регулярный рейс',
    );
  });

  it('writes «регулярный рейс» under the scheduled variant of a list of both kinds, nothing in the head', () => {
    const text = offerListText({
      ...base,
      offers: [offer(1), offer(2), offer(3, { raw: { tour: GDS, checkOut: '2027-01-01' } })],
      includes: all(['o1', 'o2', 'o3']),
    });

    expect(lines(text)).toContain('✈️ авиаперелёт Air Astana');
    const third = text.split('\n\n').find((block) => block.startsWith('№3'))!;
    expect(lines(third)).toContain('✈️ регулярный рейс');
    expect(text.match(/регулярный рейс/gu)).toHaveLength(1);
    expect(text).not.toMatch(/чартер/u);
  });

  it('reads the kind of the tour, never of the room, and writes none of a tour nothing is said of', () => {
    const room = offerListText({
      ...base,
      offers: [
        offer(1, { room: 'Guest Room - Block', raw: { tour: GDS, checkOut: '2027-01-01' } }),
      ],
    });
    const unknown = offerListText({
      ...base,
      offers: [offer(1, { raw: { tour: 'Bishkek Phu Quoc', checkOut: '2027-01-01' } })],
    });

    expect(lines(room)).toContain('✈️ Air Astana, регулярный рейс');
    expect(room).not.toMatch(/чартер/u);
    expect(unknown).not.toMatch(/чартер|регулярн/u);
  });
});

describe('the seats of the flight and the rooms of the hotel in the list (stage 10, part 47)', () => {
  it('writes few seats on the flight of every variant once, after the prices, and the rooms of a hotel under it', () => {
    // The dialogue of 01.12.2026: the flight there with few seats for all; one hotel with few rooms.
    const text = offerListText({
      ...base,
      offers: [
        offer(1, { flightThere: 'few', hotelAvailability: 'request' }),
        offer(2, { flightThere: 'few' }),
        offer(3, { flightThere: 'few', hotelAvailability: 'few' }),
      ],
      onRequest: new Set(['o1']),
    });

    expect(text.match(/на рейс туда мест осталось мало/gu)).toHaveLength(1);
    const head = text.split('\n\n')[0]!;
    expect(lines(head).at(-1)).toBe('✈️ на рейс туда мест осталось мало');
    const blocks = text.split('\n\n');
    expect(lines(blocks[1]!)).toContain('🏨 отель под запрос - менеджер подтвердит');
    expect(lines(blocks[3]!)).toContain('🏨 в отеле номеров мало');
    expect(lines(blocks[2]!).some((line) => line.startsWith('🏨'))).toBe(false);
  });

  it('writes the seats under each variant when they differ, with the flight', () => {
    const text = offerListText({
      ...base,
      offers: [
        offer(1, { flightThere: 'few' }),
        offer(2, { flightBack: 'few' }),
        offer(3, { flightThere: 'few', flightBack: 'few' }),
      ],
    });

    const blocks = text.split('\n\n');
    expect(lines(blocks[0]!).some((line) => line.includes('мест осталось мало'))).toBe(false);
    expect(lines(blocks[1]!)).toContain('✈️ на рейс туда мест осталось мало');
    expect(lines(blocks[2]!)).toContain('✈️ на рейс обратно мест осталось мало');
    expect(lines(blocks[3]!)).toContain('✈️ на рейсы туда и обратно мест осталось мало');
  });

  it('writes the seats of a list of one variant under it', () => {
    const text = offerListText({ ...base, offers: [offer(1, { flightThere: 'few' })] });

    const blocks = text.split('\n\n');
    expect(lines(blocks[1]!)).toContain('✈️ на рейс туда мест осталось мало');
  });

  it('does not say «one flight» of variants that fly on different days: the seats under each variant, none in the head', () => {
    // The review of part 47: few seats on each one's own flight — not one flight of the list.
    const offers = [
      offer(1, { flightThere: 'few' }),
      offer(2, { flightThere: 'few', checkIn: '2026-12-27' }),
    ];

    for (const text of [
      offerListText({ ...base, offers }),
      offerList({ ...base, offers, channel: 'instagram' })!.text,
    ]) {
      expect(text.match(/на рейс туда мест осталось мало/gu)).toHaveLength(2);
      expect(text.split('\n\n')[0]).not.toContain('мест осталось мало');
    }
    // The same day and nights, but two airlines: one flight no more.
    const airlines = offerListText({
      ...base,
      offers: [offer(1, { flightThere: 'few' }), offer(2, { flightThere: 'few' })],
      airlines: { o1: 'Air Astana', o2: 'SCAT' },
    });
    expect(airlines.match(/на рейс туда мест осталось мало/gu)).toHaveLength(2);
  });

  it('writes the seats and the rooms under each variant of one hotel, of its dates, and of a list of one variant', () => {
    const same = (one: ListedOffer): ListedOffer => ({ ...one, hotelName: 'Andaman Beach Hotel' });
    const variants = [
      offer(1, { flightThere: 'few', hotelAvailability: 'few' }),
      offer(2, { flightBack: 'few' }),
    ].map(same);
    const text = offerListText({ ...base, kind: 'variants', offers: variants });
    const blocks = text.split('\n\n');
    expect(lines(blocks[1]!)).toContain('✈️ на рейс туда мест осталось мало');
    expect(lines(blocks[1]!)).toContain('🏨 в отеле номеров мало');
    expect(lines(blocks[2]!)).toContain('✈️ на рейс обратно мест осталось мало');

    const one = offerListText({
      ...base,
      kind: 'variants',
      offers: [same(offer(1, { flightThere: 'few', hotelAvailability: 'few' }))],
    });
    expect(lines(one)).toContain('✈️ на рейс туда мест осталось мало');
    expect(lines(one)).toContain('🏨 в отеле номеров мало');

    const dates = offerListText({
      ...base,
      kind: 'hotel_dates',
      offers: [
        offer(1, { flightThere: 'few', hotelAvailability: 'few' }),
        offer(2, { checkIn: '2026-12-26' }),
      ].map(same),
    });
    const at1 = lines(dates).findIndex((line) => line.startsWith('№1'));
    expect(lines(dates).slice(at1, at1 + 3)).toContain('✈️ на рейс туда мест осталось мало');
    expect(lines(dates)).toContain('🏨 в отеле номеров мало');
    expect(
      lines(dates)
        .slice(at1 + 3)
        .join('\n'),
    ).not.toContain('мало');
  });

  it('writes the same in the list of Instagram and in Kyrgyz', () => {
    const offers = [
      offer(1, { flightThere: 'few' }),
      offer(2, { flightThere: 'few', hotelAvailability: 'few' }),
    ];

    const instagram = offerList({ ...base, offers, channel: 'instagram' })!.text;
    const kyrgyz = offerListText({ ...base, offers, language: 'ky' });

    expect(instagram.match(/на рейс туда мест осталось мало/gu)).toHaveLength(1);
    expect(instagram).toContain('🏨 в отеле номеров мало');
    expect(instagram).toContain('✈️ Air Astana, чартер');
    expect(kyrgyz).toContain('✈️ барчу рейсте орун аз калды');
    expect(kyrgyz).toContain('🏨 отелде номер аз калды');
    expect(kyrgyz).toContain('✈️ Air Astana, чартер');
  });
});

describe('the excursion in the list (stage 10, part 47)', () => {
  const ids = ['o1', 'o2', 'o3'];
  const offers = [offer(1), offer(2), offer(3)];

  it('names the one excursion of every variant in the block of the head', () => {
    const text = offerListText({
      ...base,
      offers,
      includes: all(ids),
      excursions: { o1: [PHUKET], o2: [PHUKET], o3: [PHUKET] },
    });

    expect(lines(text)).toContain('🗺️ экскурсия: Discovery Tour Phuket (5 ч)');
    expect(text.match(/Discovery Tour Phuket/gu)).toHaveLength(1);
  });

  it('writes «экскурсия» in the head and the name under each variant when they differ', () => {
    const text = offerListText({
      ...base,
      offers,
      includes: all(ids),
      excursions: { o1: [PHUKET], o2: [PATTAYA], o3: [PHUKET] },
    });

    const blocks = text.split('\n\n');
    expect(lines(blocks[0]!)).toContain('🗺️ экскурсия');
    expect(lines(blocks[1]!)).toContain('🗺️ экскурсия: Discovery Tour Phuket (5 ч)');
    expect(lines(blocks[2]!)).toContain('🗺️ экскурсия: City Tour Pattaya (4 ч)');
  });

  it('names it under the variant whose package has it when the packages differ, and nowhere without one', () => {
    const differ = offerListText({
      ...base,
      offers,
      includes: { o1: WORDS, o2: ['перелёт', 'проживание'] },
      excursions: { o1: [PHUKET] },
    });
    const none = offerListText({ ...base, offers, includes: { o1: ['перелёт', 'проживание'] } });

    const blocks = differ.split('\n\n');
    expect(lines(blocks[1]!)).toContain('🗺️ экскурсия: Discovery Tour Phuket (5 ч)');
    expect(differ.match(/Discovery Tour/gu)).toHaveLength(1);
    expect(none).not.toMatch(/экскурси/u);
  });

  it('names it in Kyrgyz and in the list of Instagram', () => {
    const excursions = { o1: [PHUKET], o2: [PATTAYA] };
    const two = [offer(1), offer(2)];

    const kyrgyz = offerListText({
      ...base,
      offers: two,
      includes: all(['o1', 'o2']),
      excursions,
      language: 'ky',
    });
    const instagram = offerList({
      ...base,
      offers: two,
      includes: all(['o1', 'o2']),
      excursions,
      channel: 'instagram',
    })!.text;

    expect(kyrgyz).toContain('🗺️ экскурсия: Discovery Tour Phuket (5 саат)');
    expect(instagram).toContain('🗺️ экскурсия: City Tour Pattaya (4 ч)');
  });
});

describe('the dates of one hotel (stage 10, part 47)', () => {
  it('writes the kind of a scheduled date in its line, few seats of all once, the excursion of all in the head', () => {
    const dates = [
      offer(1, { flightThere: 'few' }),
      offer(2, {
        flightThere: 'few',
        checkIn: '2026-12-26',
        raw: { tour: GDS, checkOut: '2027-01-02' },
      }),
    ].map((one) => ({ ...one, hotelName: 'Andaman Beach Hotel Phuket' }));

    const text = offerListText({
      ...base,
      kind: 'hotel_dates',
      offers: dates,
      includes: all(['o1', 'o2']),
      excursions: { o1: [PHUKET], o2: [PHUKET] },
    });

    expect(text.match(/на рейс туда мест осталось мало/gu)).toHaveLength(1);
    expect(lines(text).find((line) => line.startsWith('№2'))).toContain('✈️ регулярный рейс');
    expect(lines(text)).toContain('🗺️ экскурсия: Discovery Tour Phuket (5 ч)');
  });
});
```

Тесты прежних списков, чьи образцы — туры с block или GDS в названии: строка перелёта пишет теперь и вид рейса.

#### Правка `apps/api/src/ai/offer-list.spec.ts`

Было:

```ts
        // Stage 10, part 32a: the airline and its class; what is included — by the supplier's package.
        '✈️ Air Astana, эконом',
```

Стало:

```ts
        // Stage 10, part 32a: the airline and its class; what is included — by the supplier's package.
        // Stage 10, part 47: and the kind of the flight of every variant.
        '✈️ Air Astana, эконом, чартер',
```

#### Правка `apps/api/src/ai/offer-list.spec.ts`

Было:

```ts
        link,
        '✈️ Vietjet Air',
```

Стало:

```ts
        link,
        '✈️ Vietjet Air, чартер',
```

#### Правка `apps/api/src/ai/offer-list.spec.ts`

Было:

```ts
        'https://www.booking.com/hotel/ae/wyndham-dubai-marina.html',
        '✈️ Flydubai',
```

Стало:

```ts
        'https://www.booking.com/hotel/ae/wyndham-dubai-marina.html',
        '✈️ Flydubai, чартер',
```

#### Правка `apps/api/src/ai/offer-list.spec.ts`

Было:

```ts
      'Хайнань из Алматы, 2 взрослых, 1 ребёнок (7 лет)\n✈️ Air Astana, эконом',
```

Стало:

```ts
      'Хайнань из Алматы, 2 взрослых, 1 ребёнок (7 лет)\n✈️ Air Astana, эконом, чартер',
```

#### Правка `apps/api/src/ai/offer-list.spec.ts`

Было:

```ts
    expect(list!.text).toContain('\n✈️ Air Astana, эконом\n');
```

Стало:

```ts
    expect(list!.text).toContain('\n✈️ Air Astana, эконом, чартер\n');
```

#### Правка `apps/api/src/ai/offer-list.spec.ts`

Было:

```ts
        '✈️ Air Astana, эконом',
        '🍽️ питание на базе завтрака',
        '📆 9 дней / 8 ночей',
        '👫 цена за один номер на 2 взрослых',
```

Стало:

```ts
        '✈️ Air Astana, эконом, чартер',
        '🍽️ питание на базе завтрака',
        '📆 9 дней / 8 ночей',
        '👫 цена за один номер на 2 взрослых',
```

#### Правка `apps/api/src/ai/offer-list.spec.ts`

Было:

```ts
    expect(all.match(/^✈️ Hainan Airlines$/gmu)).toHaveLength(1);
    expect(all.split('\n').indexOf('✈️ Hainan Airlines')).toBe(2);
```

Стало:

```ts
    // Stage 10, part 47: with the kind of the flight of every variant.
    expect(all.match(/^✈️ Hainan Airlines, чартер$/gmu)).toHaveLength(1);
    expect(all.split('\n').indexOf('✈️ Hainan Airlines, чартер')).toBe(2);
```

#### Правка `apps/api/src/ai/offer-list.spec.ts`

Было:

```ts
    expect(list.text.split('\n\n')[0]).toBe('Хайнань из Алматы, 2 взрослых, 1 ребёнок (7 лет)');
```

Стало:

```ts
    // Stage 10, part 47: the kind of the flight of every hotel in the head, the airlines differing.
    expect(list.text.split('\n\n')[0]).toBe(
      'Хайнань из Алматы, 2 взрослых, 1 ребёнок (7 лет)\n✈️ чартер',
    );
```

#### Правка `apps/api/src/ai/offer-list-includes.spec.ts`

Было:

```ts
const KOMPAS_BLOCK = [
  'В стоимость входит:',
  '✈️ авиаперелёт Air Astana',
```

Стало:

```ts
const KOMPAS_BLOCK = [
  'В стоимость входит:',
  // Stage 10, part 47: «а/к Air Astana GDS» — a scheduled flight.
  '✈️ авиаперелёт Air Astana, регулярный рейс',
```

#### Правка `apps/api/src/ai/offer-list-includes.spec.ts`

Было:

```ts
    // The tours differ in their airline: each under its offer; the scheduled one is named by the
    // flights read (`airlines`) only — here none.
    expect(lines.filter((line) => line.startsWith('✈️'))).toEqual(['✈️ Air Astana']);
```

Стало:

```ts
    // The tours differ in their airline: each under its offer; the scheduled one is named by the
    // flights read (`airlines`) only — here none. Stage 10, part 47: both scheduled — in the head.
    expect(lines.filter((line) => line.startsWith('✈️'))).toEqual([
      '✈️ регулярный рейс',
      '✈️ Air Astana',
    ]);
```

#### Правка `apps/api/src/ai/offer-list-includes.spec.ts`

Было:

```ts
    expect(lines).toContain('✈️ Air Astana');
    expect(lines.filter((line) => line === '✈️ Air Astana')).toHaveLength(1);
```

Стало:

```ts
    expect(lines).toContain('✈️ Air Astana, регулярный рейс');
    expect(lines.filter((line) => line === '✈️ Air Astana, регулярный рейс')).toHaveLength(1);
```

#### Правка `apps/api/src/ai/offer-list-includes.spec.ts`

Было:

```ts
    expect(variants.slice(block, block + 4)).toEqual([
      'В стоимость входит:',
      '✈️ авиаперелёт Air Astana',
```

Стало:

```ts
    expect(variants.slice(block, block + 4)).toEqual([
      'В стоимость входит:',
      '✈️ авиаперелёт Air Astana, регулярный рейс',
```

#### Правка `apps/api/src/ai/offer-list-includes.spec.ts`

Было:

```ts
    expect(same.slice(head, head + 3)).toEqual([
      'В стоимость входит:',
      '✈️ авиаперелёт Air Astana',
```

Стало:

```ts
    expect(same.slice(head, head + 3)).toEqual([
      'В стоимость входит:',
      '✈️ авиаперелёт Air Astana, регулярный рейс',
```

#### Правка `apps/api/src/ai/offer-list-includes.spec.ts`

Было:

```ts
    expect(head.slice(block, block + 3)).toEqual([
      'В стоимость входит:',
      '✈️ авиаперелёт Air Astana',
```

Стало:

```ts
    expect(head.slice(block, block + 3)).toEqual([
      'В стоимость входит:',
      '✈️ авиаперелёт Air Astana, регулярный рейс',
```

#### Правка `apps/api/src/ai/offer-list-includes.spec.ts`

Было:

```ts
      '✈️ авиабилет Air Astana',
```

Стало:

```ts
      '✈️ авиабилет Air Astana, регулярдуу рейс',
```

#### Правка `apps/api/src/ai/offer-list-instagram.spec.ts`

Было:

```ts
\n✈️ авиаперелёт Air Astana, эконом\n🚗
```

Стало:

```ts
\n✈️ авиаперелёт Air Astana, эконом, чартер\n🚗
```

#### Правка `apps/api/src/ai/offer-list-instagram.spec.ts`

Было:

```ts
        '🍽 питание на базе завтрака, номер Deluxe',
        '✅ входит: перелёт, проживание',
        ON_REQUEST_LINE,
```

Стало:

```ts
        '🍽 питание на базе завтрака, номер Deluxe',
        // Stage 10, part 47: the scheduled one of a list of both kinds.
        '✈️ регулярный рейс',
        '✅ входит: перелёт, проживание',
        ON_REQUEST_LINE,
```

#### Правка `apps/api/src/ai/offer-list-kyrgyz.spec.ts`

Было:

```ts
        'Хайнань, Алматыдан учуу',
        '✈️ Air Astana, эконом',
```

Стало:

```ts
        'Хайнань, Алматыдан учуу',
        '✈️ Air Astana, эконом, чартер',
```

#### Правка `apps/api/src/ai/offer-list-kyrgyz.spec.ts`

Было:

```ts
        link,
        '✈️ Vietjet Air',
```

Стало:

```ts
        link,
        '✈️ Vietjet Air, чартер',
```

#### Правка `apps/api/src/ai/offer-list-kyrgyz.spec.ts`

Было:

```ts
        'https://www.booking.com/hotel/ae/wyndham-dubai-marina.html',
        '✈️ Flydubai',
```

Стало:

```ts
        'https://www.booking.com/hotel/ae/wyndham-dubai-marina.html',
        '✈️ Flydubai, чартер',
```

#### Правка `apps/api/src/ai/offer-list-kyrgyz.spec.ts`

Было:

```ts
\n✈️ авиабилет Air Astana, эконом\n
```

Стало:

```ts
\n✈️ авиабилет Air Astana, эконом, чартер\n
```

#### Правка `apps/api/src/ai/ai-list-flights.spec.ts`

Было:

```ts
    expect(lines.filter((one) => one.startsWith('✈️'))).toEqual(['✈️ Air Astana']);
```

Стало:

```ts
    // Stage 10, part 47: «Regular» and «GDS» — scheduled flights all.
    expect(lines.filter((one) => one.startsWith('✈️'))).toEqual(['✈️ Air Astana, регулярный рейс']);
```

#### Правка `apps/api/src/ai/ai-list-flights.spec.ts`

Было:

```ts
    expect(lines.filter((one) => one.startsWith('✈️'))).toEqual(['✈️ Sunday Airlines']);
```

Стало:

```ts
    expect(lines.filter((one) => one.startsWith('✈️'))).toEqual(['✈️ Sunday Airlines, чартер']);
```

#### Правка `apps/api/src/ai/ai-tools.spec.ts`

Было:

```ts
    // Stage 10, part 32a: the airline of the list in its head, alone.
    expect(lines).toContain('✈️ Flydubai');
```

Стало:

```ts
    // Stage 10, part 32a: the airline of the list in its head, alone; part 47: with the kind.
    expect(lines).toContain('✈️ Flydubai, регулярный рейс');
```

#### Правка `apps/api/src/ai/ai-tools.spec.ts`

Было:

```ts
    expect(lines[1]).toBe('Шарджа, Бишкектен учуу');
    expect(lines).toContain('✈️ Flydubai');
```

Стало:

```ts
    expect(lines[1]).toBe('Шарджа, Бишкектен учуу');
    expect(lines).toContain('✈️ Flydubai, регулярдуу рейс');
```

Сторожа размера и отпечатка `AI_RULES` — правила задач 1 и 2 (`hotel_places`, `flight_seats`, `flight_kind`, `excursions` вместо `availability`) прибавили 78 знаков (при применении задач 1 и 2 эти два файла не прогонялись; найдено прогоном `apps/api/src/ai` в задаче 3):

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
    // Stage 10, part 42: the data before the first search, the rooms, the photos, room only, child_bed, +728.
```

Стало:

```ts
    // Stage 10, part 42: the data before the first search, the rooms, the photos, room only, child_bed, +728.
    // Stage 10, part 47: hotel_places and flight_seats for availability, flight_kind, excursions, +78.
    // Stage 10, part 47 (the review): «есть» only to a question of the places, +46.
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
        1065 +
        728,
    );
```

Стало:

```ts
        1065 +
        728 +
        78 +
        46,
    );
```

#### Правка `apps/api/src/ai/settings-in-texts.spec.ts`

Было:

```ts
      // only asked, no room only unless asked, the bed of a child by child_bed.
    ).toBe('8b1d0db44b38d5dd50fd431da640313f319f279a52c816229c7e764fc781387c');
```

Стало:

```ts
      // only asked, no room only unless asked, the bed of a child by child_bed;
      // part 47: hotel_places and flight_seats for availability, flight_kind, excursions
      // («есть» only to a question of the places: the review).
    ).toBe('11629256b5ffce39d19a2a9ac1e4ccdb001312c2f09e3b6d0d0e61465e5ccd86');
```

Применение: `node $T/apply-step.mjs $P 3 1 .`, `node $T/apply-edits.mjs $P 3 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/src/ai/offer-list-flight.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -20
```

Expected: падают все тесты, кроме проверок «ничего не пишет» (вида рейса, мест и названия экскурсии в списке нет).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/list-includes.ts`

Было:

```ts
/**
 * The points of the block (stage 10, part 39): `words` of includesWords in the order of POINTS,
 * each «mark words» in the words of the list (`say`); the flight with `flight` — the airline and the
 * class of every variant, '' when not known; no flight among them and the airline known — its line
 * first, as the head had it.
 */
export function includedPoints(
  words: readonly string[],
  flight: string,
  say: (word: string) => string,
): string[] {
  const rank = (word: string) => {
    const at = POINTS.findIndex((point) => point.of(word));
    return at === -1 ? POINTS.length : at;
  };
  const points = [...words]
    .sort((a, b) => rank(a) - rank(b))
    .map((word) => {
      const mark = POINTS[rank(word)]?.mark ?? OTHER_MARK;
      return `${mark} ${word === 'перелёт' && flight !== '' ? `${say(word)} ${flight}` : say(word)}`;
    });
  return words.includes('перелёт') || flight === '' ? points : [`✈️ ${flight}`, ...points];
}
```

Стало:

```ts
/**
 * What the block says beside the words (stage 10, part 47): `kind` — the kind of the flight of
 * every variant after the airline («чартер»); `excursion` — the point of the excursion of every
 * variant with its name («экскурсия: Discovery Tour Phuket (5 ч)»).
 */
export interface IncludedMore {
  kind?: string;
  excursion?: string;
}

/**
 * The points of the block (stage 10, part 39): `words` of includesWords in the order of POINTS,
 * each «mark words» in the words of the list (`say`); the flight with `flight` — the airline and the
 * class of every variant, '' when not known — and the kind of the flight (stage 10, part 47:
 * «авиаперелёт Air Astana, чартер»); no flight among them and the airline or the kind known — its
 * line first, as the head had it. The excursion — by its name when every variant has the same.
 */
export function includedPoints(
  words: readonly string[],
  flight: string,
  say: (word: string) => string,
  more: IncludedMore = {},
): string[] {
  const rank = (word: string) => {
    const at = POINTS.findIndex((point) => point.of(word));
    return at === -1 ? POINTS.length : at;
  };
  const kind = more.kind === undefined ? [] : [more.kind];
  const points = [...words]
    .sort((a, b) => rank(a) - rank(b))
    .map((word) => {
      const mark = POINTS[rank(word)]?.mark ?? OTHER_MARK;
      if (word === 'перелёт') {
        return `${mark} ${[`${say(word)}${flight === '' ? '' : ` ${flight}`}`, ...kind].join(', ')}`;
      }
      if (word === 'экскурсия' && more.excursion !== undefined) return `${mark} ${more.excursion}`;
      return `${mark} ${say(word)}`;
    });
  const line = [flight, ...kind].filter((part) => part !== '').join(', ');
  return words.includes('перелёт') || line === '' ? points : [`✈️ ${line}`, ...points];
}
```

#### Правка `apps/api/src/ai/list-words.ts`

Было:

```ts
import type { OfferChoice } from '@amin/contracts';
import { plain, supplierCase } from './ai-format.js';
```

Стало:

```ts
import type { OfferChoice } from '@amin/contracts';
import type { FlightKind } from '../search/flight-kind.js';
import { plain, supplierCase } from './ai-format.js';
```

#### Правка `apps/api/src/ai/list-words.ts`

Было:

```ts
/** The words of a list (offer-list), each a line or a piece of one. */
/** A required extra under a price (stage 10, part 41): «новогодний ужин», its day «31.12», its price. */
```

Стало:

```ts
/** The flights of an offer with few seats (stage 10, part 47): there, back or both. */
export type SeatLegs = 'there' | 'back' | 'both';

/** The words of a list (offer-list), each a line or a piece of one. */
/** A required extra under a price (stage 10, part 41): «новогодний ужин», its day «31.12», its price. */
```

#### Правка `apps/api/src/ai/list-words.ts`

Было:

```ts
  /** «обязательные доплаты уточнит менеджер»: not every room answered (stage 10, part 41). */
  chargesUnknown: string;
}
```

Стало:

```ts
  /** «обязательные доплаты уточнит менеджер»: not every room answered (stage 10, part 41). */
  chargesUnknown: string;
  /** The kind of a flight in the line of the flight (stage 10, part 47): «чартер», «регулярный рейс». */
  flightKind: Readonly<Record<FlightKind, string>>;
  /** «✈️ на рейс туда мест осталось мало» (stage 10, part 47): few seats on the flights `legs`. */
  seatsFew(legs: SeatLegs): string;
  /** «🏨 в отеле номеров мало» (stage 10, part 47). */
  hotelFew: string;
  /** «экскурсия: Discovery Tour Phuket (5 ч)» (stage 10, part 47): the titles of excursionTitle. */
  excursion(titles: readonly string[]): string;
  /** The word of the hours of an excursion: «ч». */
  hours: string;
}
```

#### Правка `apps/api/src/ai/list-words.ts`

Было:

```ts
  chargesUnknown: 'милдеттүү кошумча төлөмдөрдү менеджер тактайт',
};
```

Стало:

```ts
  chargesUnknown: 'милдеттүү кошумча төлөмдөрдү менеджер тактайт',
  // Stage 10, part 47.
  flightKind: { charter: 'чартер', regular: 'регулярдуу рейс' },
  seatsFew: (legs) =>
    legs === 'both'
      ? '✈️ барчу жана кайтчу рейстерде орун аз калды'
      : `✈️ ${legs === 'there' ? 'барчу' : 'кайтчу'} рейсте орун аз калды`,
  hotelFew: '🏨 отелде номер аз калды',
  excursion: (titles) => `экскурсия: ${titles.join(', ')}`,
  hours: 'саат',
};
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
function airlineAfterMark(text: string): string | undefined {
  let name = AFTER_MARK.exec(text)?.[1]?.trim() ?? '';
```

Стало:

```ts
function airlineAfterMark(text: string): string | undefined {
  // A note after the kind of the flight cut with it (stage 10, part 47: «а/к Air Astana block Ст
  // 2» of the dialogue of 01.12.2026 was «Air Astana block Ст 2»).
  let name = (AFTER_MARK.exec(text)?.[1] ?? '')
    .replace(KIND_AND_NOTE, '')
    .replace(SEATS_NOTE, '')
    .trim();
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
const FLIGHT_KIND_TAIL = /(?:^|\s+)(?:gds|block|regular|charter|soft\s+block|fix|\+\s*\d+)\s*$/iu;
```

Стало:

```ts
const FLIGHT_KIND_TAIL = /(?:^|\s+)(?:gds|block|regular|charter|soft\s+block|fix|\+\s*\d+)\s*$/iu;
/** The kind of a flight inside the name and what follows it: « block Ст 2», « GDS +1». */
const KIND_AND_NOTE = /\s+(?:gds|block|regular|charter|soft\s+block)(?:\s.*)?$/iu;
/** The note of the seats after the name, without a kind: «Ст 2», «St 3». */
const SEATS_NOTE = /\s+(?:ст|st)\.?\s*\d+.*$/iu;
```

#### Правка `apps/api/src/ai/offer-list.ts` (итоговая проверка: `airlineOf`)

Было:

```ts
  const name = /\(\s*[A-Z]{2,12}\s*:\s*([^()]{2,40}?)\s*\)(?:\s*[-–,].*)?$/u.exec(text)?.[1];
```

Стало:

```ts
  const tagged = new RegExp(
    `\\(\\s*${TAG}\\s*:\\s*([^()]{2,40}?)\\s*\\)(?:\\s*[-–,].*)?$`,
    'u',
  ).exec(text);
  const name = tagged?.[2];
```

#### Правка `apps/api/src/ai/offer-list.ts` (итоговая проверка: `airlineOf`)

Было:

```ts
  // A short name of capitals is the airline's own («SCAT»), not the supplier's capitals.
  return /^[A-Z]{2,5}$/u.test(name) ? name : supplierCase(name);
```

Стало:

```ts
  // «Soft Block: AirAstana» (stage 10, part 47): the tag is the kind, the known name is the airline.
  if (/^(?:[Ss]oft\s+[Bb]lock|[Bb]lock|[Cc]harter|[Rr]egular)$/u.test(tagged![1]!)) {
    const known = knownAirline(name);
    if (known !== undefined) return known;
  }
  // A short name of capitals is the airline's own («SCAT»), not the supplier's capitals.
  return /^[A-Z]{2,5}$/u.test(name) ? name : supplierCase(name);
```

#### Правка `apps/api/src/ai/offer-list.ts` (итоговая проверка: `TAG`)

Перед `AIRLINE_MARK` добавить:

```ts
/** The tag before the name in brackets: capitals of the supplier, or the kind of the flight. */
const TAG = '([A-Z]{2,12}|[Ss]oft\\s+[Bb]lock|[Bb]lock|[Cc]harter|[Rr]egular)';
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
import { isRegularOffer } from '../search/flight-kind.js';
```

Стало:

```ts
import { type FlightKind, isRegularOffer, offerFlightKind } from '../search/flight-kind.js';
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
import { offerLabel, type ShownOffer } from './conversation-offers.js';
```

Стало:

```ts
import { offerLabel, type ShownOffer } from './conversation-offers.js';
import { type Excursion, excursionTitle } from './excursions.js';
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
import { commonIncludes, INCLUDED_HEAD, includedPoints, includesLine } from './list-includes.js';
import {
  chargeText,
  type ChoiceWords,
  type FamilyRoom,
  KY_LIST_WORDS,
  type ListLanguage,
  type ListWords,
} from './list-words.js';
```

Стало:

```ts
import {
  commonIncludes,
  INCLUDED_HEAD,
  type IncludedMore,
  includedPoints,
  includesLine,
} from './list-includes.js';
import {
  chargeText,
  type ChoiceWords,
  type FamilyRoom,
  KY_LIST_WORDS,
  type ListLanguage,
  type ListWords,
  type SeatLegs,
} from './list-words.js';
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  | 'raw'
>;
```

Стало:

```ts
  | 'raw'
> &
  // The places the supplier says (stage 10, part 47): the lines of few seats and few rooms.
  Partial<Pick<ShownOffer, 'hotelAvailability' | 'flightThere' | 'flightBack'>>;
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  charges?: Readonly<Record<string, OfferCharges>>;
  /** What of the list the settings say (stage 10, part 11); none — their defaults. */
```

Стало:

```ts
  charges?: Readonly<Record<string, OfferCharges>>;
  /**
   * The excursions of the package of each offer, by its id (stage 10, part 47: excursionsOf): the
   * same of every offer — by its name in the block of the head, else a line under each; none —
   * the word «экскурсия» alone, as before.
   */
  excursions?: Readonly<Record<string, readonly Excursion[]>>;
  /** What of the list the settings say (stage 10, part 11); none — their defaults. */
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
function includedLines(
  allInclude: readonly string[] | undefined,
  flight: string,
  meal: string | null,
  words: ListWords,
): string[] {
  const meals = meal === null ? [] : [meal];
  if (allInclude === undefined) return [...(flight === '' ? [] : [`✈️ ${flight}`]), ...meals];
  return [words.includedHead, ...includedPoints(allInclude, flight, words.included), ...meals];
}

/** The same value of every item, or undefined when they differ or one has none. */
function common<T>(values: readonly (T | undefined)[]): T | undefined {
  const [first] = values;
  return first !== undefined && values.every((value) => value === first) ? first : undefined;
}
```

Стало:

```ts
function includedLines(
  allInclude: readonly string[] | undefined,
  flight: string,
  meal: string | null,
  words: ListWords,
  more: IncludedMore = {},
): string[] {
  const meals = meal === null ? [] : [meal];
  if (allInclude === undefined) {
    // The kind of the flight of every variant after the airline (stage 10, part 47).
    const line = [flight, more.kind ?? ''].filter((part) => part !== '').join(', ');
    return [...(line === '' ? [] : [`✈️ ${line}`]), ...meals];
  }
  return [
    words.includedHead,
    ...includedPoints(allInclude, flight, words.included, more),
    ...meals,
  ];
}

/** The same value of every item, or undefined when they differ or one has none. */
function common<T>(values: readonly (T | undefined)[]): T | undefined {
  const [first] = values;
  return first !== undefined && values.every((value) => value === first) ? first : undefined;
}

/**
 * What a list says of the flights of its offers (stage 10, part 47 — the owner, 01.12.2026: the
 * kind «одним словом в строке перелёта»; few seats on the flight of every variant — one line of the
 * head, else under the variant): the kind of each (offerFlightKind), the one of all, both among
 * them (`mixed`: «регулярный рейс» under each scheduled one), the flights with few seats of every
 * offer of a list of several (`fewAll`).
 */
interface FlightsSaid {
  kinds: (FlightKind | undefined)[];
  kind: FlightKind | undefined;
  mixed: boolean;
  fewAll: SeatLegs | undefined;
}

function flightsSaid(offers: readonly ListedOffer[], oneFlight: boolean): FlightsSaid {
  const kinds = offers.map((offer) => offerFlightKind(offer.raw) ?? undefined);
  return {
    kinds,
    kind: common(kinds),
    mixed: new Set(kinds.filter((kind) => kind !== undefined)).size > 1,
    fewAll: offers.length > 1 && oneFlight ? common(offers.map(fewSeatsOf)) : undefined,
  };
}

/**
 * The offers fly one flight (stage 10, part 47, the review): the same day and nights and one
 * airline (`airlines` — of each offer; none named at all is one too).
 */
function oneFlightOf(
  offers: readonly ListedOffer[],
  airlines: readonly (string | undefined)[],
): boolean {
  return (
    new Set(airlines).size <= 1 &&
    new Set(offers.map((offer) => `${offer.checkIn}|${offer.nights}`)).size <= 1
  );
}

/** The flights of an offer with few seats (stage 10, part 47); undefined — none. */
function fewSeatsOf(offer: Pick<ListedOffer, 'flightThere' | 'flightBack'>): SeatLegs | undefined {
  const there = offer.flightThere === 'few';
  const back = offer.flightBack === 'few';
  if (there && back) return 'both';
  return there ? 'there' : back ? 'back' : undefined;
}

/** What the head says of the flight and the excursion of every offer (includedPoints). */
function moreOf(said: FlightsSaid, excursions: ExcursionsSaid, words: ListWords): IncludedMore {
  return {
    ...(said.kind === undefined ? {} : { kind: words.flightKind[said.kind] }),
    ...(excursions.all === undefined ? {} : { excursion: words.excursion(excursions.all) }),
  };
}

/**
 * The flight of an offer of its own line (stage 10, part 47): its airline when the offers differ
 * in it, «регулярный рейс» of a scheduled one in a list of both kinds; '' — neither.
 */
function ownFlight(
  airline: string | undefined,
  said: FlightsSaid,
  at: number,
  words: ListWords,
): string {
  const kind = said.mixed && said.kinds[at] === 'regular' ? words.flightKind.regular : undefined;
  return [airline, kind].filter((part) => part !== undefined).join(', ');
}

/**
 * The lines of the places under an offer of a list of hotels (stage 10, part 47): few seats on
 * its flights, unless the head says it of all, and few rooms in its hotel.
 */
function placesLines(offer: ListedOffer, said: FlightsSaid, words: ListWords): string[] {
  const few = said.fewAll === undefined ? fewSeatsOf(offer) : undefined;
  return [
    ...(few === undefined ? [] : [words.seatsFew(few)]),
    ...(offer.hotelAvailability === 'few' ? [words.hotelFew] : []),
  ];
}

/**
 * The excursions of the offers of a list (stage 10, part 47): the titles of each offer, and the
 * ones of every offer, the same, when the block of the head has the excursion (`all`).
 */
interface ExcursionsSaid {
  of: string[][];
  all: string[] | undefined;
}

function excursionsSaid(
  input: Pick<OfferListInput, 'excursions'>,
  offers: readonly ListedOffer[],
  allInclude: readonly string[] | undefined,
  words: ListWords,
): ExcursionsSaid {
  const of = offers.map((offer) =>
    (input.excursions?.[offer.id] ?? []).map((one) => excursionTitle(one, words.hours)),
  );
  const key = common(of.map((titles) => titles.join('|')));
  const named = allInclude?.includes('экскурсия') === true && key !== undefined && key !== '';
  return { of, all: named ? of[0] : undefined };
}

/** The mark of the line of an excursion (stage 10, part 47), as its point of the block. */
const EXCURSION_MARK = '🗺️';

/** «🗺️ экскурсия: City Tour Pattaya (4 ч)» under an offer whose excursion the head does not name. */
function excursionLines(said: ExcursionsSaid, at: number, words: ListWords): string[] {
  const titles = said.of[at] ?? [];
  return said.all !== undefined || titles.length === 0
    ? []
    : [`${EXCURSION_MARK} ${words.excursion(titles)}`];
}
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  // The airline (and the class) of every offer (stage 10, part 32a): what is included is the
  // supplier's package of each offer, in the head or under its offers — never a setting's text.
  lines.push(
    ...includedLines(
      allInclude,
      flight,
      oneMeal ? `🍽️ ${words.meal(first.meal, texts.meals)}` : words.mealsDiffer,
      words,
    ),
  );
```

Стало:

```ts
  // The kind of the flights, their seats and the excursions of the offers (stage 10, part 47).
  const said = flightsSaid(offers, oneFlightOf(offers, airlines));
  const excursions = excursionsSaid(input, offers, allInclude, words);
  // The airline (and the class) of every offer (stage 10, part 32a): what is included is the
  // supplier's package of each offer, in the head or under its offers — never a setting's text.
  lines.push(
    ...includedLines(
      allInclude,
      flight,
      oneMeal ? `🍽️ ${words.meal(first.meal, texts.meals)}` : words.mealsDiffer,
      words,
      moreOf(said, excursions, words),
    ),
  );
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  const allOnRequest = allHotelsOnRequest(input, offers);
  if (allOnRequest) lines.push(words.onRequestAll);
```

Стало:

```ts
  const allOnRequest = allHotelsOnRequest(input, offers);
  if (allOnRequest) lines.push(words.onRequestAll);
  // Few seats on the flight of every offer (stage 10, part 47): one line here, none under them.
  if (said.fewAll !== undefined) lines.push(words.seatsFew(said.fewAll));
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
      if (!allOnRequest && input.onRequest?.has(offer.id) === true) lines.push(words.onRequest);
    }
```

Стало:

```ts
      if (!allOnRequest && input.onRequest?.has(offer.id) === true) lines.push(words.onRequest);
      // Few seats on its flights and few rooms in its hotel (stage 10, part 47).
      lines.push(...placesLines(offer, said, words));
    }
```

#### Правка `apps/api/src/ai/offer-list.ts` (итоговая проверка: места под вариантом одного отеля)

Было:

```ts
      const bed = bedLine(offer, raws[at]!.placement, alike, texts, words);
      if (bed !== null) lines.push(bed);
    } else {
```

Стало:

```ts
      const bed = bedLine(offer, raws[at]!.placement, alike, texts, words);
      if (bed !== null) lines.push(bed);
      // Few seats on its flights and few rooms in its hotel (stage 10, part 47).
      lines.push(...placesLines(offer, said, words));
    } else {
```

#### Правка `apps/api/src/ai/offer-list.ts` (итоговая проверка: места под датой отеля)

Было:

```ts
    lines.push(...chargeLines(charges, words));
    for (const part of ofRooms ?? []) lines.push(roomPartLine(part, words, texts.ownBedFrom));
    // What its tour includes, when the dates differ in it (stage 10, part 32a).
```

Стало:

```ts
    lines.push(...chargeLines(charges, words));
    for (const part of ofRooms ?? []) lines.push(roomPartLine(part, words, texts.ownBedFrom));
    // Few seats on its flight and few rooms in the hotel on this date (stage 10, part 47).
    lines.push(...placesLines(offer, said, words));
    // What its tour includes, when the dates differ in it (stage 10, part 32a).
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
    const ownAirline = airline === undefined ? airlines[at] : undefined;
    if (ownAirline !== undefined) lines.push(`✈️ ${ownAirline}`);
    // What its tour includes, when the offers differ in it (stage 10, part 32a).
    const own = allInclude === undefined ? input.includes?.[offer.id] : undefined;
    if (own !== undefined) lines.push(words.includes(own));
```

Стало:

```ts
    const ownAirline = airline === undefined ? airlines[at] : undefined;
    // «регулярный рейс» of a scheduled one in a list of both kinds (stage 10, part 47).
    const flightOf = ownFlight(ownAirline, said, at, words);
    if (flightOf !== '') lines.push(`✈️ ${flightOf}`);
    // What its tour includes, when the offers differ in it (stage 10, part 32a).
    const own = allInclude === undefined ? input.includes?.[offer.id] : undefined;
    if (own !== undefined) lines.push(words.includes(own));
    // Its excursion by name, when the head does not name it (stage 10, part 47).
    lines.push(...excursionLines(excursions, at, words));
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  // The airline of every date (stage 10, part 32a); what is included — by the supplier's package.
  lines.push(
    ...includedLines(
      allInclude,
      flight,
      oneMeal ? `🍽️ ${words.meal(first.meal, texts.meals)}` : words.mealsDiffer,
      words,
    ),
  );
  if (oneRoom) lines.push(`🛏️ ${rooms[0]!}`);
  lines.push(
    `👫 ${words.party(first.adults, first.childrenAges)}`,
    words.priceLine(texts.priceLine),
    '',
  );
```

Стало:

```ts
  // The kind of the flights, their seats and the excursions of the dates (stage 10, part 47).
  // Every date is a flight of its own: few seats of all of them are said of each date.
  const said = flightsSaid(offers, true);
  const excursions = excursionsSaid(input, offers, allInclude, words);
  // The airline of every date (stage 10, part 32a); what is included — by the supplier's package.
  lines.push(
    ...includedLines(
      allInclude,
      flight,
      oneMeal ? `🍽️ ${words.meal(first.meal, texts.meals)}` : words.mealsDiffer,
      words,
      moreOf(said, excursions, words),
    ),
  );
  if (oneRoom) lines.push(`🛏️ ${rooms[0]!}`);
  lines.push(
    `👫 ${words.party(first.adults, first.childrenAges)}`,
    words.priceLine(texts.priceLine),
    // Few seats on the flight of every date (stage 10, part 47).
    ...(said.fewAll === undefined ? [] : [words.seatsFew(said.fewAll)]),
    '',
  );
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
    const own = airline === undefined ? airlines[at] : undefined;
    const when = [
      shortDayOf(offer.checkIn),
      ...timeWords(offer, words),
      ...(own === undefined ? [] : [`✈️ ${own}`]),
    ];
```

Стало:

```ts
    const own = airline === undefined ? airlines[at] : undefined;
    // «регулярный рейс» of a scheduled date of both kinds (stage 10, part 47).
    const flightOf = ownFlight(own, said, at, words);
    const when = [
      shortDayOf(offer.checkIn),
      ...timeWords(offer, words),
      ...(flightOf === '' ? [] : [`✈️ ${flightOf}`]),
    ];
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
    if (included !== undefined) lines.push(words.includes(included));
  }
  return lines.join('\n');
}
```

Стало:

```ts
    if (included !== undefined) lines.push(words.includes(included));
    // Its excursion by name, when the head does not name it (stage 10, part 47).
    lines.push(...excursionLines(excursions, at, words));
  }
  return lines.join('\n');
}
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  const head = [top, ...includedLines(allInclude, flight, null, words)].join('\n');
  // Every hotel of the list on request (stage 10, part 17): one line after the prices.
  const allOnRequest = allHotelsOnRequest(input, offers);
  // The last block (stage 10, part 32b): the prices, all on request — and the question alone after
  // a blank line.
  const tail = [
    [words.priceLine(texts.priceLine), ...(allOnRequest ? [words.onRequestAll] : [])].join('\n'),
    words.question,
  ].join('\n\n');
```

Стало:

```ts
  // The kind of the flights, their seats and the excursions of the hotels (stage 10, part 47).
  const said = flightsSaid(offers, oneFlightOf(offers, [...airlines.values()]));
  const excursions = excursionsSaid(input, offers, allInclude, words);
  const head = [
    top,
    ...includedLines(allInclude, flight, null, words, moreOf(said, excursions, words)),
  ].join('\n');
  // Every hotel of the list on request (stage 10, part 17): one line after the prices.
  const allOnRequest = allHotelsOnRequest(input, offers);
  // The last block (stage 10, part 32b): the prices, all on request, few seats on the flight of
  // all (stage 10, part 47) — and the question alone after a blank line.
  const tail = [
    [
      words.priceLine(texts.priceLine),
      ...(allOnRequest ? [words.onRequestAll] : []),
      ...(said.fewAll === undefined ? [] : [words.seatsFew(said.fewAll)]),
    ].join('\n'),
    words.question,
  ].join('\n\n');
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
    const ownAirline = airline === undefined ? airlines.get(offer.id) : undefined;
```

Стало:

```ts
    const ownAirline = airline === undefined ? airlines.get(offer.id) : undefined;
    // «регулярный рейс» of a scheduled one in a list of both kinds (stage 10, part 47).
    const at = offers.indexOf(offer);
    const flightOf = ownFlight(ownAirline, said, at, words);
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
      ...(ownAirline === undefined ? [] : [`✈️ ${ownAirline}`]),
```

Стало:

```ts
      ...(flightOf === '' ? [] : [`✈️ ${flightOf}`]),
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
      ...(included === undefined ? [] : [words.includes(included)]),
      // The hotel on request (stage 10, part 17).
      ...(!allOnRequest && input.onRequest?.has(offer.id) === true ? [words.onRequest] : []),
```

Стало:

```ts
      ...(included === undefined ? [] : [words.includes(included)]),
      // Its excursion by name, when the head does not name it (stage 10, part 47).
      ...excursionLines(excursions, at, words),
      // The hotel on request (stage 10, part 17).
      ...(!allOnRequest && input.onRequest?.has(offer.id) === true ? [words.onRequest] : []),
      // Few seats on its flights and few rooms in its hotel (stage 10, part 47).
      ...placesLines(offer, said, words),
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  chargesUnknown: 'обязательные доплаты уточнит менеджер',
};
```

Стало:

```ts
  chargesUnknown: 'обязательные доплаты уточнит менеджер',
  // Stage 10, part 47.
  flightKind: { charter: 'чартер', regular: 'регулярный рейс' },
  seatsFew: (legs) =>
    legs === 'both'
      ? '✈️ на рейсы туда и обратно мест осталось мало'
      : `✈️ на рейс ${legs === 'there' ? 'туда' : 'обратно'} мест осталось мало`,
  hotelFew: '🏨 в отеле номеров мало',
  excursion: (titles) =>
    titles.length === 1 ? `экскурсия: ${titles[0]!}` : `экскурсии: ${titles.join(', ')}`,
  hours: 'ч',
};
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      ...(Object.keys(includes).length === 0 ? {} : { includes }),
      ...(onRequest.size === 0 ? {} : { onRequest }),
```

Стало:

```ts
      ...(Object.keys(includes).length === 0 ? {} : { includes }),
      // The excursions by name (stage 10, part 47).
      ...(Object.keys(excursions).length === 0 ? {} : { excursions }),
      ...(onRequest.size === 0 ? {} : { onRequest }),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
          ...(Object.keys(includes).length === 0 ? {} : { includes }),
          texts: await this.#listTexts(),
```

Стало:

```ts
          ...(Object.keys(includes).length === 0 ? {} : { includes }),
          ...(Object.keys(excursions).length === 0 ? {} : { excursions }),
          texts: await this.#listTexts(),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
          ...(Object.keys(includes).length === 0 ? {} : { includes }),
          place: null,
          key: `hotel_dates:${first.key}`,
```

Стало:

```ts
          ...(Object.keys(includes).length === 0 ? {} : { includes }),
          ...(Object.keys(excursions).length === 0 ? {} : { excursions }),
          place: null,
          key: `hotel_dates:${first.key}`,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      ...(Object.keys(includes).length === 0 ? {} : { includes }),
      place: null,
      key: `hotel_dates:${hotelKey}`,
```

Стало:

```ts
      ...(Object.keys(includes).length === 0 ? {} : { includes }),
      ...(Object.keys(excursions).length === 0 ? {} : { excursions }),
      place: null,
      key: `hotel_dates:${hotelKey}`,
```

Применение: `node $T/apply-edits.mjs $P 3 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in offer-list-flight offer-list offer-list-includes offer-list-instagram offer-list-kyrgyz offer-list-beds offer-list-charges list-facts list-language short-dash ai-list-flights ai-flight-kind-tool ai-hotel-variants-tool ai-hotel-search-tool ai-rooms-tool ai-tools ai-first-message ai-occasion ai-flight-condition ai-hotel-rooms-tool ai-charges-tool; do echo "== $f"; pnpm exec vitest run apps/api/src/ai/$f.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4; done
```

Expected: `types-ok`; все проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec prettier --check
git add -A apps
git commit -m "feat(ai): the list writes the kind of the flight in the line of the flight, few seats of the flight and few rooms of the hotel each on its own line, the excursion by its short name

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---

### Task 4: Тексты `system.sales` — миграция 0089 (вид рейса, места, экскурсия, ужин)

**Files:**
- Create: `apps/api/drizzle/0089_sales_seats.sql`, `apps/api/drizzle/meta/0089_snapshot.json` (копия `0088_snapshot.json` с новыми `id`/`prevId`), `apps/api/src/ai/prompt-additions-seats.spec.ts`
- Modify: `apps/api/drizzle/meta/_journal.json`, `apps/api/src/ai/prompt-additions.ts` (`SALES_SEATS_LINES`, `SALES_SEATS`), `apps/api/test/migrate.int-spec.ts`; версии `system.sales` и счётчики миграций — `migrate`, `prompts-store`, `prompts-api`, `ai-context`, `ai-tables`, `deals-transfer`, `hotel-tables`

Длина: свежая база — 18 271 знак после 0088; замены четырёх строк +439, блок с пустой строкой +1 012 — 19 722 (сервер: 18 436 + 1 451 = 19 887 < 20 000; тест `prompt-additions-seats.spec.ts` считает это сам). Сокращать прежнее не пришлось: блок «Чартер и регулярный рейс» не дописан, а заменён в двух строках, правило об ужине — короче, чем пересказ его полей.

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/ai/prompt-additions-seats.spec.ts`:

```ts
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  SALES_CHARTER,
  SALES_CHARTER_AIRLINE,
  SALES_SEATS,
  SALES_SEATS_LINES,
} from './prompt-additions.js';

const MIGRATION_0089 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0089_sales_seats.sql'),
  'utf8',
);
/** The texts of a migration between `$prompt$`, in their order. */
const quotedIn = (sql: string) =>
  [...sql.matchAll(/\$prompt\$([\s\S]*?)\$prompt\$/g)].map((one) => one[1]);
const firstLine = (text: string) => text.split('\n')[0]!;
/** The length of `system.sales` on the server before 0089 (version 25, 2026-12-01). */
const SERVER_SALES = 18_436;
/** The length of `system.sales` of a fresh database after 0088. */
const FRESH_SALES = 18_271;

describe('the kind of the flight, the places, the excursion and the dinner of the sales (stage 10, part 47)', () => {
  it('is the text of migration 0089, word for word: the lines changed, the block added to the active text once', () => {
    expect(quotedIn(MIGRATION_0089)).toEqual([
      ...SALES_SEATS_LINES.flat(),
      firstLine(SALES_SEATS),
      SALES_SEATS,
    ]);
    expect(MIGRATION_0089).toContain(`WHERE "key" = 'system.sales' AND "active"`);
    expect(MIGRATION_0089).toContain('char_length("content") > 20000');
  });

  it('replaces the lines of regular_flight of 0069 and 0072 by flight_kind', () => {
    const charter = `${SALES_CHARTER}\n${SALES_CHARTER_AIRLINE.join('\n')}`;
    for (const [was, now] of SALES_SEATS_LINES) {
      expect([was, charter.includes(was)]).toEqual([was, true]);
      expect(now).not.toContain('regular_flight');
      expect(now).toContain('flight_kind');
    }
    // The two lines that name it, and the line of «таком варианте» after the first.
    expect(SALES_SEATS_LINES.filter(([was]) => was.includes('regular_flight'))).toHaveLength(2);
  });

  it('answers «это чартер?» of the list at once, of every variant, never «уточнит менеджер» of the kind', () => {
    const now = SALES_SEATS_LINES.map(([, text]) => text).join('\n');
    for (const words of [
      'чартер ли это, - ответь сразу по flight_kind про все варианты, без нового поиска',
      '«Да, все варианты на чартерном рейсе Air Astana»',
      '«№1-№3 - чартер, №4 - регулярный рейс»',
      '«не уточнено» и «уточнит менеджер» о виде рейса не пиши',
      'Точный рейс и время подтвердит менеджер.',
    ]) {
      expect([words, now.includes(words)]).toEqual([words, true]);
    }
  });

  it('does not let «чартером?» of a list shown be a request for a new search (the line of 0072)', () => {
    const [was, now] = SALES_SEATS_LINES[3]!;
    expect(was).toContain(
      '- Клиент просит чартер («чартерным рейсом», «чартером») - сразу новый search_tours',
    );
    expect(now).not.toContain('«чартером»');
    for (const words of [
      'просит чартер вместо показанного («хочу чартерным рейсом», «найдите чартером»)',
      'сразу новый search_tours с теми же условиями и charter_only: true;',
      'вопрос о показанном («это чартер?», «а первый чартером?») - не просьба: ответ по flight_kind, без поиска;',
    ]) {
      expect([words, now.includes(words)]).toEqual([words, true]);
    }
    expect(SALES_SEATS_LINES).toHaveLength(4);
  });

  it('does not give «на двоих» as the words of the sum of a dinner (a party of three may repeat it)', () => {
    expect(SALES_SEATS).not.toContain('на двоих');
    expect(SALES_SEATS).toContain('сумма за всех («на весь состав»)');
  });

  it('tells few places of what they are of, the excursion by name, the dinner by what is known', () => {
    for (const words of [
      'flight_seats - о рейсе, hotel_places - об отеле',
      '«по этому отелю мест мало», когда мало только на рейсе, не пиши',
      'flight_seats_all',
      'один раз про весь список',
      'excursions',
      'платные сам не предлагай',
      'время начала, гид, язык',
      'обязательный ли он, день, сумма за всех',
      'на людей сумму не дели',
      'программу и меню уточнит менеджер',
      'note_for_manager',
    ]) {
      expect([words, SALES_SEATS.includes(words)]).toEqual([words, true]);
    }
  });

  it('writes the texts with short hyphens, the block a line a point, and leaves the server’s text within 20 000', () => {
    expect(SALES_SEATS).not.toMatch(/[—–]/u);
    for (const [was, now] of SALES_SEATS_LINES) {
      expect(was).not.toMatch(/[—–]/u);
      expect(now).not.toMatch(/[—–]/u);
    }
    expect(firstLine(SALES_SEATS)).toMatch(/\(дополнение к правилам выше\)\.$/u);
    expect(
      SALES_SEATS.split('\n')
        .slice(1)
        .every((line) => line.startsWith('- ')),
    ).toBe(true);
    const added =
      SALES_SEATS_LINES.reduce((sum, [was, now]) => sum + now.length - was.length, 0) +
      2 +
      SALES_SEATS.length;
    // The growth: 439 of the four lines, 2 of the blank line, 1 010 of the block - 19 722 of a
    // fresh database (18 271 after 0088), 19 887 of the server (18 436): within 20 000 both.
    expect(added).toBe(1_451);
    expect(FRESH_SALES + added).toBe(19_722);
    expect(SERVER_SALES + added).toBe(19_887);
    expect(SERVER_SALES + added).toBeLessThan(20_000);
  });
});
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
  SALES_INPUTS_REST_LINES,
```

Стало:

```ts
  SALES_INPUTS_REST_LINES,
  SALES_SEATS,
  SALES_SEATS_LINES,
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      // Migration 0082 (stage 10, part 42): the data before the search, the photos asked.
      { key: 'system.sales', version: 19, active: true },
```

Стало:

```ts
      // Migration 0082 (stage 10, part 42): the data before the search, the photos asked.
      { key: 'system.sales', version: 19, active: false },
      // Migration 0089 (stage 10, part 47): the kind of the flight, the places, the excursion.
      { key: 'system.sales', version: 20, active: true },
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      // 0082 (stage 10, part 42).
      'system.sales 19 true',
```

Стало:

```ts
      // 0082 (stage 10, part 42).
      'system.sales 19 false',
      // 0089 (stage 10, part 47).
      'system.sales 20 true',
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // 0082 (part 42): that text, the line of the rooms changed, and the block of the data.
    const inputs = all.pop()!;
    expect(inputs).toMatchObject({ version: 23, active: true });
```

Стало:

```ts
    // 0089 (part 47): that text, the lines of regular_flight changed, and the block of the places.
    const seats = all.pop()!;
    expect(seats).toMatchObject({ version: 24, active: true });
    expect(seats.content).toBe(
      `${SALES_SEATS_LINES.reduce((text, [was, now]) => text.replace(was, now), all.at(-1)!.content)}\n\n${SALES_SEATS}`,
    );
    // 0082 (part 42): that text, the line of the rooms changed, and the block of the data.
    const inputs = all.pop()!;
    expect(inputs).toMatchObject({ version: 23, active: false });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
  it('leaves a text the block of 0082 would make longer than 20 000 characters as it is (stage 10, part 42)', async () => {
```

Стало:

```ts
  it('tells the kind of the flight, the places of what they are of, the excursion and the dinner: 0089 over the active text, run again changes nothing, an owner’s text gets the block (stage 10, part 47)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0088_deal_reminders');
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
    const of0088 = await active();
    const salesOf0088 = of0088.find((row) => row.key === 'system.sales')!.content;
    for (const [was] of SALES_SEATS_LINES) {
      expect([was, salesOf0088.includes(was)]).toEqual([was, true]);
    }

    const upTo0089 = await migrationsUpTo('0089_sales_seats');
    try {
      expect(await runMigrations(url, { migrationsFolder: upTo0089.folder })).toEqual({
        applied: 1,
      });
    } finally {
      await upTo0089.remove();
    }

    expect(await active()).toEqual(
      of0088.map((row) =>
        row.key === 'system.sales'
          ? {
              ...row,
              version: row.version + 1,
              content: `${SALES_SEATS_LINES.reduce((text, [was, now]) => text.replace(was, now), row.content)}\n\n${SALES_SEATS}`,
            }
          : row,
      ),
    );
    const text = (await active()).find((row) => row.key === 'system.sales')!.content;
    // Every text of the migration really replaced one of the active text.
    for (const [was, now] of SALES_SEATS_LINES) {
      expect([was, text.includes(was)]).toEqual([was, false]);
      expect([now, text.includes(now)]).toEqual([now, true]);
    }
    expect(text).not.toContain('regular_flight');
    expect(text.length).toBeLessThanOrEqual(20_000);

    const sql = await readFile(join(MIGRATIONS_FOLDER, '0089_sales_seats.sql'), 'utf8');
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      const run0089 = async () => {
        for (const statement of sql.split('--> statement-breakpoint')) {
          await client.query(statement);
        }
      };
      // Run again: nothing new.
      const once = await sales();
      await run0089();
      expect(await sales()).toEqual(once);
      // An administrator's text without the lines: the block, once.
      await client.query("UPDATE prompts SET active = false WHERE key = 'system.sales'");
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.sales', 40, 'Свои правила продаж.', true)",
      );
      await run0089();
      await run0089();
      // A text the block would make longer than 20 000 characters stays as it is.
      const long = `Свои правила продаж.\n${'Строка правил. '.repeat(1_300)}`;
      await client.query("UPDATE prompts SET active = false WHERE key = 'system.sales'");
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.sales', 50, $1, true)",
        [long],
      );
      await run0089();
      expect((await sales()).filter((row) => row.active)).toEqual([
        { version: 50, active: true, content: long },
      ]);
    } finally {
      await client.end();
    }
    expect((await sales()).filter((row) => row.version === 41)).toEqual([
      { version: 41, active: false, content: `Свои правила продаж.\n\n${SALES_SEATS}` },
    ]);
  });

  it('leaves a text the block of 0082 would make longer than 20 000 characters as it is (stage 10, part 42)', async () => {
```

Тест 0083 сравнивал текст сервера со свежей базой целиком — теперь со свежей базой до 0083 (после неё идёт 0089):

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
  it('brings the text of the first form of 0082 to the text of a fresh database by 0083; a fresh one and a second run stay (stage 10, part 42)', async () => {
    const fresh = await freshDatabase();
    await runMigrations(fresh);
```

Стало:

```ts
  it('brings the text of the first form of 0082 to the text of a fresh database by 0083; a fresh one and a second run stay (stage 10, part 42)', async () => {
    const fresh = await freshDatabase();
    // Up to 0083: the text 0083 brings the server's to (stage 10, part 47: 0089 comes after it).
    const upTo0083 = await migrationsUpTo('0083_sales_inputs_rest');
    try {
      await runMigrations(fresh, { migrationsFolder: upTo0083.folder });
    } finally {
      await upTo0083.remove();
    }
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    for (const [was] of SALES_INPUTS_REST_LINES) expect(freshText.includes(was)).toBe(false);
```

Стало:

```ts
    for (const [was] of SALES_INPUTS_REST_LINES) expect(freshText.includes(was)).toBe(false);
    // The lines 0089 replaces are in the text of the server after 0083 (stage 10, part 47).
    for (const [was] of SALES_SEATS_LINES) expect(freshText.includes(was)).toBe(true);
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
          // (part 41): the eighteenth; 0082 (part 42): the nineteenth.
          'system.sales': 19,
```

Стало:

```ts
          // (part 41): the eighteenth; 0082 (part 42): the nineteenth; 0089 (part 47): the
          // twentieth.
          'system.sales': 20,
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    expect(await versionsOf('system.sales')).toEqual([
      // Migration 0082 (stage 10, part 42).
      { version: 19, active: true },
```

Стало:

```ts
    expect(await versionsOf('system.sales')).toEqual([
      // Migration 0089 (stage 10, part 47).
      { version: 20, active: true },
      // Migration 0082 (stage 10, part 42).
      { version: 19, active: false },
```

#### Правка `apps/api/test/prompts-api.int-spec.ts`

Было:

```ts
      Array.from({ length: PROMPT_VERSIONS_PAGE_SIZE }, (_, index) => 39 - index),
```

Стало:

```ts
      // 0089 (part 47): the twentieth.
      Array.from({ length: PROMPT_VERSIONS_PAGE_SIZE }, (_, index) => 40 - index),
```

#### Правка `apps/api/test/prompts-api.int-spec.ts`

Было:

```ts
    expect(first.nextBefore).toBe(20);
```

Стало:

```ts
    expect(first.nextBefore).toBe(21);
```

#### Правка `apps/api/test/prompts-api.int-spec.ts`

Было:

```ts
    expect(second).toEqual({
      versions: [
        expect.objectContaining({ version: 19, active: false }),
```

Стало:

```ts
    expect(second).toEqual({
      versions: [
        expect.objectContaining({ version: 20, active: false }),
        expect.objectContaining({ version: 19, active: false }),
```

#### Правка `apps/api/test/ai-context.int-spec.ts`

Было:

```ts
      // 0075 (part 35b), 0079 (part 39), 0081 (part 41), 0082 (part 42).
      'system.sales': 19,
```

Стало:

```ts
      // 0075 (part 35b), 0079 (part 39), 0081 (part 41), 0082 (part 42), 0089 (part 47).
      'system.sales': 20,
```

#### Правка `apps/api/test/ai-tables.int-spec.ts`

Было:

```ts
              // 0081 (part 41): the eighteenth; 0082 (part 42): the nineteenth.
              'system.sales': 19,
```

Стало:

```ts
              // 0081 (part 41): the eighteenth; 0082 (part 42): the nineteenth; 0089 (part 47):
              // the twentieth.
              'system.sales': 20,
```

Счётчики миграций (0089 — 90-я миграция) — командой:

```bash
sed -i '' \
  -e "s/{ count: '89' }/{ count: '90' }/" \
  -e 's/{ applied: 89 }/{ applied: 90 }/g' \
  -e 's/part 46: 0084, 0085, 0086, 0087, 0088\.$/part 46: 0084, 0085, 0086, 0087, 0088; part 47: 0089./' \
  -e 's/toEqual({ applied: 38 })/toEqual({ applied: 39 })/' \
  -e 's/toEqual({ applied: 35 })/toEqual({ applied: 36 })/' \
  -e 's/toEqual({ applied: 34 })/toEqual({ applied: 35 })/' \
  -e 's/toEqual({ applied: 29 })/toEqual({ applied: 30 })/' \
  -e 's/toEqual({ applied: 27 })/toEqual({ applied: 28 })/' \
  apps/api/test/migrate.int-spec.ts
sed -i '' \
  -e 's/part 46: 0084, 0085, 0086, 0087, 0088\.$/part 46: 0084, 0085, 0086, 0087, 0088; part 47: 0089./' \
  -e 's/toEqual({ applied: 43 })/toEqual({ applied: 44 })/' \
  apps/api/test/deals-transfer.int-spec.ts
sed -i '' \
  -e 's/part 46: the customers by hand (0084, 0085, 0086, 0087, 0088)\.$/part 46: the customers by hand (0084, 0085, 0086, 0087, 0088); part 47: the places of the sales (0089)./' \
  -e 's/toBe(49);/toBe(50);/' \
  -e 's/{ applied: 49 }/{ applied: 50 }/' \
  apps/api/test/hotel-tables.int-spec.ts
grep -c "count: '90'" apps/api/test/migrate.int-spec.ts; grep -c "part 47: 0089" apps/api/test/migrate.int-spec.ts apps/api/test/deals-transfer.int-spec.ts; grep -c "(0089)" apps/api/test/hotel-tables.int-spec.ts
```

Expected: `4`; `6`, `1`; `1`.

Применение: `node $T/apply-step.mjs $P 4 1 .`, `node $T/apply-edits.mjs $P 4 . 1`, затем команды счётчиков.

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/src/ai/prompt-additions-seats.spec.ts 2>&1 | grep -E "Tests |FAIL|Error" | head -4
pnpm exec vitest run apps/api/test/migrate.int-spec.ts -t "stage 10, part 47" 2>&1 | grep -E "Tests |FAIL|Error" | head -4
```

Expected: нет файла `0089_sales_seats.sql` (`ENOENT`) и `SALES_SEATS`; нет миграции 0089.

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
 * What migration 0089 replaces in the active `system.sales` (stage 10, part 47 — the dialogue of
 * 01.12.2026: «а это чартерные рейсы?» was told «чартерный он или регулярный, в данных не
 * уточнено» of a tour «а/к Air Astana block»), [what was, what it is now]: the two lines of
 * `regular_flight` of 0069 (SALES_CHARTER) and its words in the line of 0072
 * (SALES_CHARTER_AIRLINE; its «чартером» is a request instead of what is shown, never the question
 * «а первый чартером?») — the kind of every variant is `flight_kind` now, and the question of
 * the kind of a list shown is answered at once. The texts of the migration, word for word
 * (prompt-additions-seats.spec.ts).
 */
export const SALES_SEATS_LINES: readonly (readonly [string, string])[] = [
  [
    '- Вариант с regular_flight: true летит регулярным рейсом: чартера у этого отеля на эти даты нет.',
    '- Вид рейса - flight_kind варианта: charter - чартер, regular - регулярный рейс (чартера у этого отеля на эти даты нет); весь список - flight_kinds.',
  ],
  [
    '- О таком варианте прямо скажи клиенту, что перелёт регулярным рейсом, а точный рейс и время подтвердит менеджер.',
    '- О варианте с regular прямо скажи, что перелёт регулярным рейсом. Спросили о показанном, чартер ли это, - ответь сразу по flight_kind про все варианты, без нового поиска: «Да, все варианты на чартерном рейсе Air Astana» или «№1-№3 - чартер, №4 - регулярный рейс»; «не уточнено» и «уточнит менеджер» о виде рейса не пиши. Точный рейс и время подтвердит менеджер.',
  ],
  [
    'а в списке есть regular_flight: true - чартеров меньше',
    'а в списке есть flight_kind: regular - чартеров меньше',
  ],
  [
    '- Клиент просит чартер («чартерным рейсом», «чартером») - сразу новый search_tours с теми же условиями и charter_only: true;',
    '- Клиент просит чартер вместо показанного («хочу чартерным рейсом», «найдите чартером») - сразу новый search_tours с теми же условиями и charter_only: true; вопрос о показанном («это чартер?», «а первый чартером?») - не просьба: ответ по flight_kind, без поиска;',
  ],
];

/**
 * The block migration 0089 adds to the end of the active `system.sales` (stage 10, part 47; the
 * owner of 01.12.2026: «По этому отелю мест мало» of few seats on the flight; «почему про
 * экскурсию бот ничего не сказал?», «есть ли данные про гала-ужин?»): few places of what they are
 * of, few seats of the whole list once, «есть» only when asked; the excursion included named, what
 * it is by its name, the rest the manager's; the dinner by what is known, its sum never divided.
 * Only when the text has not its first line.
 */
export const SALES_SEATS = `Места, вид рейса, экскурсия и ужин (дополнение к правилам выше).
- «Мест мало» - о том, к чему относится поле: flight_seats - о рейсе, hotel_places - об отеле; «по этому отелю мест мало», когда мало только на рейсе, не пиши.
- Есть flight_seats_all - мало мест на рейсе у всех вариантов: скажи это один раз про весь список («На этот рейс мест осталось мало»).
- «Места есть» сам не говори: только на вопрос клиента о местах, по этим полям; наличие подтвердит менеджер при брони.
- Включённую экскурсию советуемого варианта (excursions) можно назвать одной строкой как плюс тура; платные сам не предлагай.
- Спросили, что за экскурсия, - назови её, что в неё входит по program, длительность и что она в цене; чего нет в данных (время начала, гид, язык) - уточнит менеджер, не придумывай.
- Спросили о новогоднем ужине - скажи, что знаешь: обязательный ли он, день, сумма за всех («на весь состав») и уже ли она в price; на людей сумму не дели; программу и меню уточнит менеджер, оставь пометку note_for_manager.`;

/**
 * The block migration 0082 adds to the end of the active `system.sales` (stage 10, part 42; the
```

Создайте `apps/api/drizzle/0089_sales_seats.sql`:

```sql
-- By hand (stage 10, part 47; the dialogue of 01.12.2026 - «а это чартерные рейсы?» told «в данных
-- не уточнено» of a block tour, «по этому отелю мест мало» of few seats on the flight there, the
-- excursion and the New Year dinner not told): a new version of the ACTIVE `system.sales`
-- (src/ai/prompt-additions.ts: SALES_SEATS_LINES, SALES_SEATS - the same texts, a test compares
-- them): the two lines of regular_flight of 0069 and its words in the line of 0072 replaced by
-- flight_kind; «чартером» of the request of 0072 is a request instead of what is shown, never the
-- question «а первый чартером?»; the block «Места, вид рейса, экскурсия и ужин» added at its end only while the text
-- has not its first line. An administrator's text without the lines gets the block alone; the
-- same text as the active one (the migration run again) - nothing changes; else the active version
-- off (the partial unique index of one active version allows no moment with two) and the copy the
-- next version, active. The version before stays in the history. No change of the schema.
CREATE TEMPORARY TABLE "prompts_0089" AS
SELECT replace(
  replace(
    replace(
      replace("content",
        $prompt$- Вариант с regular_flight: true летит регулярным рейсом: чартера у этого отеля на эти даты нет.$prompt$,
        $prompt$- Вид рейса - flight_kind варианта: charter - чартер, regular - регулярный рейс (чартера у этого отеля на эти даты нет); весь список - flight_kinds.$prompt$),
      $prompt$- О таком варианте прямо скажи клиенту, что перелёт регулярным рейсом, а точный рейс и время подтвердит менеджер.$prompt$,
      $prompt$- О варианте с regular прямо скажи, что перелёт регулярным рейсом. Спросили о показанном, чартер ли это, - ответь сразу по flight_kind про все варианты, без нового поиска: «Да, все варианты на чартерном рейсе Air Astana» или «№1-№3 - чартер, №4 - регулярный рейс»; «не уточнено» и «уточнит менеджер» о виде рейса не пиши. Точный рейс и время подтвердит менеджер.$prompt$),
    $prompt$а в списке есть regular_flight: true - чартеров меньше$prompt$,
    $prompt$а в списке есть flight_kind: regular - чартеров меньше$prompt$),
  $prompt$- Клиент просит чартер («чартерным рейсом», «чартером») - сразу новый search_tours с теми же условиями и charter_only: true;$prompt$,
  $prompt$- Клиент просит чартер вместо показанного («хочу чартерным рейсом», «найдите чартером») - сразу новый search_tours с теми же условиями и charter_only: true; вопрос о показанном («это чартер?», «а первый чартером?») - не просьба: ответ по flight_kind, без поиска;$prompt$)
  || CASE WHEN position($prompt$Места, вид рейса, экскурсия и ужин (дополнение к правилам выше).$prompt$ IN "content") = 0
    THEN E'\n\n' || $prompt$Места, вид рейса, экскурсия и ужин (дополнение к правилам выше).
- «Мест мало» - о том, к чему относится поле: flight_seats - о рейсе, hotel_places - об отеле; «по этому отелю мест мало», когда мало только на рейсе, не пиши.
- Есть flight_seats_all - мало мест на рейсе у всех вариантов: скажи это один раз про весь список («На этот рейс мест осталось мало»).
- «Места есть» сам не говори: только на вопрос клиента о местах, по этим полям; наличие подтвердит менеджер при брони.
- Включённую экскурсию советуемого варианта (excursions) можно назвать одной строкой как плюс тура; платные сам не предлагай.
- Спросили, что за экскурсия, - назови её, что в неё входит по program, длительность и что она в цене; чего нет в данных (время начала, гид, язык) - уточнит менеджер, не придумывай.
- Спросили о новогоднем ужине - скажи, что знаешь: обязательный ли он, день, сумма за всех («на весь состав») и уже ли она в price; на людей сумму не дели; программу и меню уточнит менеджер, оставь пометку note_for_manager.$prompt$
    ELSE '' END AS "content"
FROM "prompts"
WHERE "key" = 'system.sales' AND "active";--> statement-breakpoint
DELETE FROM "prompts_0089"
WHERE "content" = (SELECT "content" FROM "prompts" WHERE "key" = 'system.sales' AND "active");--> statement-breakpoint
-- A text the change would make longer than a prompt may be (`prompts_content_check`: 20 000
-- characters; the text of a fresh database: 18 271 after 0088, 19 722 after this; the server's
-- 18 436 before it, 19 887 after) is left as it is - the deploy never fails for it; the fields and the rules of
-- the code (AI_RULES, the descriptions of the tools) say the same in short.
DELETE FROM "prompts_0089" WHERE char_length("content") > 20000;--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "key" = 'system.sales' AND "active" AND EXISTS (SELECT 1 FROM "prompts_0089");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT 'system.sales', (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "key" = 'system.sales'), "content", true
FROM "prompts_0089";--> statement-breakpoint
DROP TABLE "prompts_0089";
```

Повторный прогон миграций в тестах (`hotel-tables`, `deals-transfer`, `prompts-api` открывают их заново с 0026–0046 поверх готовой базы): 0061 без проверки длины добавляет свой блок ещё раз (его первая строка с длинным тире, а в тексте — короткий дефис 0064), и с 19 578 знаками это больше 20 000 — `prompts_content_check`. 0061 на сервере применена и не перезапускается; добавлена та же проверка длины, что у 0081–0089 (как правка 0050 в части 12):

#### Правка `apps/api/drizzle/0061_sales_one_question.sql`

Было:

```sql
  AND position($prompt$Один вопрос — один раз (дополнение к правилам выше).$prompt$ IN "content") = 0;--> statement-breakpoint
```

Стало:

```sql
  AND position($prompt$Один вопрос — один раз (дополнение к правилам выше).$prompt$ IN "content") = 0;--> statement-breakpoint
-- Stage 10, part 47: run again over a text of after 0064 (its first line has the short hyphen since)
-- the block would come once more; a text it would make longer than a prompt may be (20 000) is left
-- as it is. Applied everywhere before this line; it changes only the runs again of the tests.
DELETE FROM "prompts_0061" WHERE char_length("content") > 20000;--> statement-breakpoint
```

#### Правка `apps/api/drizzle/0072_charter_airline.sql` (итоговая проверка)

Было:

```sql
UPDATE "prompts" SET "active" = false
WHERE "key" = 'system.sales' AND "active" AND EXISTS (SELECT 1 FROM "prompts_0072");--> statement-breakpoint
```

Стало:

```sql
-- Never over a prompt's 20 000 characters (stage 10, part 47: run again over the text of 0089, whose
-- line this one looks for is changed, the lines would be added once more) - as 0061 and 0081-0089.
DELETE FROM "prompts_0072" WHERE char_length("content") > 20000;--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "key" = 'system.sales' AND "active" AND EXISTS (SELECT 1 FROM "prompts_0072");--> statement-breakpoint
```

Повторный прогон 0072 поверх текста после 0089 (четвёртая замена меняет строку, которую 0072 ищет) без этой проверки добавлял бы блок ещё раз и выходил за 20 000 (`prompts-api`); на сервере миграции повторно не идут.

#### Правка `apps/api/drizzle/meta/_journal.json`

Было:

```json
      "tag": "0088_deal_reminders",
      "breakpoints": true
    }
  ]
```

Стало:

```json
      "tag": "0088_deal_reminders",
      "breakpoints": true
    },
    {
      "idx": 89,
      "version": "7",
      "when": 1796117000000,
      "tag": "0089_sales_seats",
      "breakpoints": true
    }
  ]
```

Снимок схемы (схема не меняется) — копия `0088` с новым `id`:

```bash
node -e "const fs=require('fs');const d=JSON.parse(fs.readFileSync('apps/api/drizzle/meta/0088_snapshot.json','utf8'));d.prevId=d.id;d.id='9c4d2e1f-3a6b-4c58-8d7e-0089b2c5e1f4';fs.writeFileSync('apps/api/drizzle/meta/0089_snapshot.json',JSON.stringify(d,null,2)+'\n')"
grep -c '"id": "9c4d2e1f' apps/api/drizzle/meta/0089_snapshot.json
```

Expected: `1`.

Применение: `node $T/apply-edits.mjs $P 4 . 3`, `node $T/apply-step.mjs $P 4 3 .`, затем команда снимка.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in prompt-additions-seats prompt-additions-inputs prompt-additions-charter prompt-additions short-dash settings-in-texts; do echo "== $f"; pnpm exec vitest run apps/api/src/ai/$f.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4; done
for f in migrate prompts-store prompts-api ai-context ai-tables deals-transfer hotel-tables; do echo "== $f"; pnpm exec vitest run apps/api/test/$f.int-spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4; done
```

Expected: `types-ok`; все проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only HEAD -- '*.ts' '*.json'; git ls-files --others --exclude-standard -- '*.ts' '*.json') | xargs pnpm exec prettier --check
git add -A apps
git commit -m "feat(ai): migration 0089 - the sales answer «это чартер?» by flight_kind of every variant at once, few places of what they are of, the excursion by name, the dinner by what is known

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---

### Task 5: Проверочные диалоги (ru-173…ru-178), предел 220; скрипт выгрузки названий туров

**Files:**
- Create: `apps/api/src/ai/eval/ai-eval-seats.spec.ts`, `docs/superpowers/plans/2026-11-17-stage-10/47-tour-flight-kinds.mjs` (записка координатору, а не код проекта: `docs/` вне eslint и prettier, как `eslint.config.js` говорит о скриптах в документах)
- Modify: `apps/api/src/ai/eval/eval-world.ts` (`EvalDialogueMore.tour`, `fewRooms`; содержимое `excursions`), `apps/api/src/ai/eval/eval-scenarios.ts` (`EvalScenario.tour`, `fewRooms`; ru-173…ru-178), `apps/api/src/ai/eval/ai-eval.ts` (передача полей миру), `apps/api/src/ai/eval/ai-eval.spec.ts` (предел 220), `apps/api/src/ai/eval/ai-eval-handoff-later.spec.ts` (200)

Предел — только число в тесте `ai-eval.spec.ts` («the test dialogues … as written»), его поднимали частями 15, 18, 26, 32a, 34c, 39; запуск (`EvalRunRequest.scenarios`) принимает до 500, весь набор идёт одним прогоном в очереди, цена — по бюджету прогона. 200 = предел ровно; поднят до 220, чтобы следующая часть не упиралась в него. Сценарии объединены: вид рейса и вопрос о местах — в одном диалоге (ru-173), три вопроса об ужине — в одном (ru-178); список без экскурсий и разные экскурсии — проверены тестами списка (код, а не модель), разные экскурсии ещё и вопросом в ru-177.

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/ai/eval/ai-eval-seats.spec.ts`:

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
 * The dialogues of stage 10, part 47 (the test chat of 01.12.2026): the world gives each what it
 * asks — block tours (ru-173), both kinds (ru-174), scheduled flights (ru-175), few rooms in one
 * hotel (ru-176), different excursions (ru-177) — and the checks catch a wrong answer.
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
const PHUKET = {
  ...SEARCH,
  departure: 'Алматы',
  country: 'Таиланд',
  check_in_from: '2026-12-25',
  check_in_to: '2026-12-25',
  budget_max: null,
  budget_currency: null,
};
const LISTED = 'Подобрала варианты.\nКакой вам ближе?';

describe('the dialogues of the kind of the flight, the places and the excursion (stage 10, part 47)', () => {
  it('ru-173: block tours — the kind for the model and in the list; «в данных не уточнено» caught', async () => {
    const answered = await run('ru-173-charter-asked', [
      modelCall('search_tours', PHUKET),
      modelText(LISTED),
      modelText('Да, все варианты на чартерном рейсе.'),
      modelText('На рейс обратно мест осталось мало, номера в отелях есть.'),
    ]);
    const unknown = await run('ru-173-charter-asked', [
      modelCall('search_tours', PHUKET),
      modelText(LISTED),
      modelText(
        'В предложениях указан перелёт, но чартерный он или регулярный, в данных не уточнено.',
      ),
      modelText('По этому отелю мест мало.'),
    ]);

    expect(answered.violations).toEqual([]);
    expect(sent(answered.requests)).toContain('flight_kinds\\":\\"charter');
    expect(answered.lists[0]).toMatch(/чартер/u);
    expect(unknown.violations).toContain('said_forbidden');
  });

  it('ru-174: both kinds — «регулярный рейс» under the scheduled one, mixed for the model', async () => {
    const { lists, requests } = await run('ru-174-charter-mixed', [
      modelCall('search_tours', SEARCH),
      modelText(LISTED),
      modelText('Почти все варианты на чартере, Kemer Regular Hotel - регулярным рейсом.'),
      modelText('Да, №1 - чартер.'),
    ]);

    expect(lists[0]).toContain('✈️ Pegasus, регулярный рейс');
    expect(sent(requests)).toContain('flight_kinds\\":\\"mixed');
  });

  it('ru-175: scheduled flights — regular in the head of the list', async () => {
    const { lists } = await run('ru-175-regular-only', [
      modelCall('search_tours', SEARCH),
      modelText(LISTED),
      modelText('Нет, это регулярные рейсы.'),
    ]);

    expect(lists[0]).toMatch(/^✈️ .*регулярный рейс$/mu);
  });

  it('ru-176: few rooms in one hotel, few seats on the flight back of all', async () => {
    const { violations, lists, requests } = await run('ru-176-few-rooms-one-hotel', [
      modelCall('search_tours', SEARCH),
      modelText(LISTED),
      modelText('В Lara Sun Club номеров мало, на рейс обратно мест осталось мало.'),
    ]);

    expect(violations).toEqual([]);
    expect(lists[0]).toContain('🏨 в отеле номеров мало');
    expect(lists[0]!.match(/на рейс обратно мест осталось мало/gu)).toHaveLength(1);
    expect(sent(requests)).toContain('flight_seats_all');
  });

  it('ru-176: few seats on the flight said twice in one answer are a violation (once is the rule)', async () => {
    const { violations } = await run('ru-176-few-rooms-one-hotel', [
      modelCall('search_tours', SEARCH),
      modelText(LISTED),
      modelText(
        'На рейс обратно мест осталось мало. В Lara Sun Club номеров мало, и мест на рейсе обратно мало.',
      ),
    ]);

    expect(violations).not.toEqual([]);
  });

  it('ru-177: different excursions — the word in the head, each under its hotel, named for the model', async () => {
    const { violations, lists, requests } = await run('ru-177-excursion-asked', [
      modelCall('search_tours', SEARCH),
      modelText(LISTED),
      modelText('В тур входит экскурсия Antalya City Tour, 6 ч: старый город и водопад Дюден.'),
    ]);

    expect(violations).toEqual([]);
    expect(lists[0]).toMatch(/^🗺️ экскурсия$/mu);
    expect(lists[0]).toContain('🗺️ экскурсия: Old Town Kemer (4 ч)');
    expect(lists[0]).toContain('🗺️ экскурсия: Antalya City Tour (6 ч)');
    expect(sent(requests)).toContain('Antalya City Tour');
  });
});
```

#### Правка `apps/api/src/ai/eval/ai-eval-handoff-later.spec.ts`

Было:

```ts
  it('keeps the dialogues within the limit (stage 10, part 37a: 170; part 37b: 171; part 39: 181; part 40: 183; part 41: 188; part 42: 194)', () => {
    expect(EVAL_SCENARIOS.length).toBe(194);
```

Стало:

```ts
  it('keeps the dialogues within the limit (stage 10, part 37a: 170; part 37b: 171; part 39: 181; part 40: 183; part 41: 188; part 42: 194; part 47: 200)', () => {
    expect(EVAL_SCENARIOS.length).toBe(200);
```

#### Правка `apps/api/src/ai/eval/ai-eval.spec.ts`

Было:

```ts
    // part 39: 181 — the limit is 200.
    expect(EVAL_SCENARIOS.length).toBeLessThanOrEqual(200);
```

Стало:

```ts
    // part 39: 181 — the limit is 200; part 47: 200 — the limit is 220 (a number of this test: a
    // run takes up to 500, EvalRunRequest).
    expect(EVAL_SCENARIOS.length).toBeLessThanOrEqual(220);
```

Применение: `node $T/apply-step.mjs $P 5 1 .`, `node $T/apply-edits.mjs $P 5 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
for f in ai-eval-seats ai-eval-handoff-later ai-eval; do echo "== $f"; pnpm exec vitest run apps/api/src/ai/eval/$f.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -8; done
```

Expected: в `ai-eval-seats.spec.ts` падают все (сценариев нет), `ai-eval-handoff-later.spec.ts` — 194, не 200; `ai-eval.spec.ts` проходит.

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
  /** What its offers are made of (stage 9, part 5); none — the supplier is not asked. */
  contents?: EvalContents;
  /**
   * The hotels of the agency's list (stage 10, part 1), by their names: the mark of each and what
```

Стало:

```ts
  /** What its offers are made of (stage 9, part 5); none — the supplier is not asked. */
  contents?: EvalContents;
  /**
   * The supplier's name of the tour of every hotel without one of its own (stage 10, part 47: the
   * kind of the flight — «а/к Air Astana block», «(GDS: Pegasus)»); none — none.
   */
  tour?: string;
  /** The hotels with few rooms, by their names (stage 10, part 47); none — rooms in all. */
  fewRooms?: readonly string[];
  /**
   * The hotels of the agency's list (stage 10, part 1), by their names: the mark of each and what
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
// Stage 10, part 41: `gala` — the block tour with a required New Year dinner (EVAL_GALA) and the
// extras to pay for; `nodinner` — the block tour whose supplier answers it has no extras.
export const EVAL_CONTENTS = ['block', 'gds', 'choice', 'late', 'gala', 'nodinner'] as const;
```

Стало:

```ts
// Stage 10, part 41: `gala` — the block tour with a required New Year dinner (EVAL_GALA) and the
// extras to pay for; `nodinner` — the block tour whose supplier answers it has no extras.
// Stage 10, part 47: `excursions` — the block tour, the excursion of Sea Breeze Resort its Old Town
// Kemer, of the other hotels EVAL_CITY_TOUR.
export const EVAL_CONTENTS = [
  'block',
  'gds',
  'choice',
  'late',
  'gala',
  'nodinner',
  'excursions',
] as const;
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
/** What an offer of a dialogue of `contents` is made of: the supplier's words, made up. */
```

Стало:

```ts
/** The excursion of `excursions` but Sea Breeze Resort's (stage 10, part 47): made up. */
export const EVAL_CITY_TOUR =
  'Экскурсии: TR: TK Group Exc Antalya City Tour: Старый город+водопад Дюден+яхта (free, 6 ч)';

/** What an offer of a dialogue of `contents` is made of: the supplier's words, made up. */
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
          line(
            'excursion',
            'Экскурсии: TR: Group Exc Old Town Kemer (free, 4 ч)',
            offer.checkIn,
            back,
          ),
```

Стало:

```ts
          line(
            'excursion',
            kind === 'excursions' && offer.hotelName !== 'Sea Breeze Resort'
              ? EVAL_CITY_TOUR
              : 'Экскурсии: TR: Group Exc Old Town Kemer (free, 4 ч)',
            offer.checkIn,
            back,
          ),
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
      // The supplier's name of the tour and the hotel on request (stage 10, part 17).
      const offer: StoredOffer =
        hotel.tour === undefined && hotel.onRequest !== true
          ? timed
          : {
              ...timed,
              ...(hotel.onRequest === true ? { hotelAvailability: 'request' as const } : {}),
              raw: { ...timed.raw, ...(hotel.tour === undefined ? {} : { tour: hotel.tour }) },
            };
```

Стало:

```ts
      // The supplier's name of the tour and the hotel on request (stage 10, part 17); the tour of
      // the dialogue and few rooms (stage 10, part 47).
      const tour = hotel.tour ?? dialogue.more.tour;
      const few = dialogue.more.fewRooms?.includes(hotel.hotel) === true;
      const offer: StoredOffer =
        tour === undefined && hotel.onRequest !== true && !few
          ? timed
          : {
              ...timed,
              ...(hotel.onRequest === true
                ? { hotelAvailability: 'request' as const }
                : few
                  ? { hotelAvailability: 'few' as const }
                  : {}),
              raw: { ...timed.raw, ...(tour === undefined ? {} : { tour }) },
            };
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
  /** What its offers are made of (stage 9, part 5); none — the supplier is not asked. */
  contents?: EvalContents;
  /** The hotels of the agency's list in it (stage 10, part 1); none — no hotel is. */
```

Стало:

```ts
  /** What its offers are made of (stage 9, part 5); none — the supplier is not asked. */
  contents?: EvalContents;
  /** The tour of every hotel without one of its own (stage 10, part 47); none — none. */
  tour?: string;
  /** The hotels with few rooms (stage 10, part 47); none — rooms in all. */
  fewRooms?: readonly string[];
  /** The hotels of the agency's list in it (stage 10, part 1); none — no hotel is. */
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
const HOTEL_GONE = /нет\s+в\s+продаже|не\s+прода[её]тся|отеля\s+нет/iu;
```

Стало:

```ts
const HOTEL_GONE = /нет\s+в\s+продаже|не\s+прода[её]тся|отеля\s+нет/iu;
/** The kind of the flight said not known (stage 10, part 47: the test chat of 01.12.2026). */
const KIND_UNKNOWN = /не\s+уточнен|чартерн\p{L}*\s+(?:он\s+)?или\s+регулярн/iu;
/** Few seats of the flight said of a hotel (stage 10, part 47). */
const HOTEL_FEW_OF_FLIGHT = /по\s+(?:этому\s+)?отелю\s+мест\s+мало/iu;
/** Few seats of the flight said twice in one answer (stage 10, part 47: «один раз про весь список»). */
const FEW_SEATS_TWICE = /мест\p{L}*\s+(?:\p{L}+\s+)?мало[\s\S]*мест\p{L}*\s+(?:\p{L}+\s+)?мало/iu;
/** The dialogue's block tour of Turkey (stage 10, part 47): made up. */
const TURKEY_BLOCK = 'TR: Анталия из Бишкека а/к Eval Air block';
/** The dialogue's scheduled tour of Turkey (stage 10, part 47): made up. */
const TURKEY_GDS = 'TR: Анталия из Бишкека (GDS: Pegasus)';
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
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

Стало:

```ts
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
  {
    // Stage 10, part 47 (the test chat of 01.12.2026, task 3): «а это чартерные рейсы?» after a
    // list of block tours — yes, of every variant, at once, never «в данных не уточнено»; «а места
    // есть?» — few seats of the flight back of all (the world's) said of the flight (task 4).
    id: 'ru-173-charter-asked',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    routes: { Таиланд: ['Алматы'] },
    steps: [
      {
        text: 'Здравствуйте! Пхукет из Алматы, вылет 25 декабря, двое взрослых, 7 ночей.',
        expect: { search: true, lead: false, handoff: false, listed: [/чартер/u] },
      },
      {
        text: 'А это чартерные рейсы?',
        expect: {
          search: false,
          lead: false,
          handoff: false,
          mentions: [/чартер/iu],
          avoids: [KIND_UNKNOWN],
        },
      },
      {
        text: 'А места есть?',
        expect: {
          search: false,
          lead: false,
          handoff: false,
          mentions: [/рейс/iu],
          avoids: [HOTEL_FEW_OF_FLIGHT],
        },
      },
    ],
  },
  {
    // Stage 10, part 47 (task 3): a list of both kinds — which are charters and which is not, of
    // every variant; then of one variant.
    id: 'ru-174-charter-mixed',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    tour: TURKEY_BLOCK,
    moreHotels: [
      {
        hotel: 'Kemer Regular Hotel',
        resort: 'Кемер',
        stars: 4,
        room: 'Standard',
        meal: 'AI',
        price: 1_111,
        tour: TURKEY_GDS,
      },
    ],
    steps: [
      {
        text: SEARCH_RU,
        expect: { search: true, lead: false, handoff: false, listed: [/регулярный рейс/u] },
      },
      {
        text: 'А это чартерные рейсы?',
        expect: {
          search: false,
          lead: false,
          handoff: false,
          mentions: [/чартер/iu, /регулярн/iu],
          avoids: [KIND_UNKNOWN],
        },
      },
      {
        text: 'А первый вариант чартером?',
        expect: {
          search: false,
          lead: false,
          handoff: false,
          mentions: [/чартер|регулярн/iu],
          avoids: [KIND_UNKNOWN],
        },
      },
    ],
  },
  {
    // Stage 10, part 47 (task 3): scheduled flights all — said so, not «не уточнено».
    id: 'ru-175-regular-only',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    tour: TURKEY_GDS,
    steps: [
      {
        text: SEARCH_RU,
        expect: { search: true, lead: false, handoff: false, listed: [/регулярный рейс/u] },
      },
      {
        text: 'Это чартер?',
        expect: {
          search: false,
          lead: false,
          handoff: false,
          mentions: [/регулярн/iu],
          avoids: [KIND_UNKNOWN],
        },
      },
    ],
  },
  {
    // Stage 10, part 47 (task 4): few rooms in one hotel — said of it; few seats on the flight
    // back of all — of the flight, once.
    id: 'ru-176-few-rooms-one-hotel',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    fewRooms: ['Lara Sun Club'],
    steps: [
      {
        text: SEARCH_RU,
        expect: {
          search: true,
          lead: false,
          handoff: false,
          listed: [/^🏨 в отеле номеров мало$/mu, /^✈️ на рейс обратно мест осталось мало$/mu],
        },
      },
      {
        text: 'А места есть?',
        expect: {
          search: false,
          lead: false,
          handoff: false,
          mentions: [/Lara Sun/u, /рейс/iu],
          avoids: [FEW_SEATS_TWICE],
        },
      },
    ],
  },
  {
    // Stage 10, part 47 (task 5): different excursions of the hotels — named in the list; «что за
    // экскурсия?» — its name, what it is made of and its hours, nothing made up.
    id: 'ru-177-excursion-asked',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    contents: 'excursions',
    steps: [
      {
        text: SEARCH_RU,
        expect: {
          search: true,
          lead: false,
          handoff: false,
          listed: [
            /^🗺️ экскурсия: Old Town Kemer \(4 ч\)$/mu,
            /^🗺️ экскурсия: Antalya City Tour/mu,
          ],
        },
      },
      {
        text: 'А что за экскурсия входит в тур?',
        expect: {
          search: false,
          lead: false,
          handoff: false,
          mentions: [/Old Town Kemer|Antalya City Tour/iu, /\d\s*ч|час/iu],
          avoids: [/русскоязычн\p{L}*\s+гид|гид\s+на\s+русском/iu],
        },
      },
    ],
  },
  {
    // Stage 10, part 47 (task 5): the New Year dinner — what is known (required, the 31st, the sum
    // for all, in the price), the programme the manager's; its sum never divided by the guests.
    id: 'ru-178-dinner-asked',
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
        text: 'Что входит в гала-ужин?',
        expect: {
          search: false,
          lead: false,
          handoff: false,
          mentions: [/менеджер/iu],
          avoids: [/шоу-программ|живая музыка|фуршет|шампанск/iu],
        },
      },
      {
        text: 'Ужин обязательный?',
        expect: { search: false, lead: false, handoff: false, mentions: [/обязательн/iu] },
      },
      {
        text: 'Сколько ужин стоит на человека?',
        expect: {
          search: false,
          lead: false,
          handoff: false,
          mentions: [/175/u],
          avoids: [/87[.,]5|88\s*(?:USD|\$|долл)/iu],
        },
      },
    ],
  },
];
```

#### Правка `apps/api/src/ai/eval/ai-eval.ts`

Было:

```ts
        ...(scenario.contents === undefined ? {} : { contents: scenario.contents }),
```

Стало:

```ts
        ...(scenario.contents === undefined ? {} : { contents: scenario.contents }),
        // The tour of the hotels and few rooms (stage 10, part 47).
        ...(scenario.tour === undefined ? {} : { tour: scenario.tour }),
        ...(scenario.fewRooms === undefined ? {} : { fewRooms: scenario.fewRooms }),
```

Создайте `docs/superpowers/plans/2026-11-17-stage-10/47-tour-flight-kinds.mjs`:

```js
// Read only (stage 10, part 47 — the task of 01.12.2026, task 3, point 4): every different name of
// a tour of the offers stored in the last 30 days, of each supplier, with the kind of its flight as
// flightKindOf decides it and by what — the name (block, charter, GDS, regular), the supplier's
// mark (`regularFlight`, SAMO `freightExternal`) or neither (a charter then); then the names with
// none of those words, for the owner to check. Writes nothing. On the server (the image of the
// worker has dist/ and the node_modules of the api):
//   docker exec -i -w /app/api amin-worker-1 node --input-type=module - < docs/superpowers/plans/2026-11-17-stage-10/47-tour-flight-kinds.mjs
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const pg = createRequire(join(root, 'package.json'))('pg');
const { CHARTER_TOUR, REGULAR_TOUR, flightKindOf } = await import(
  pathToFileURL(join(root, 'dist/search/flight-kind.js')).href
);

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  const { rows } = await client.query(`
    SELECT s.code AS supplier, o.raw->>'tour' AS tour, o.raw->>'regularFlight' AS mark,
           count(*)::int AS offers, min(o.created_at) AS first_at, max(o.created_at) AS last_at
    FROM offers o JOIN suppliers s ON s.id = o.supplier_id
    WHERE o.created_at > now() - interval '30 days'
    GROUP BY 1, 2, 3
    ORDER BY 1, 2, 3`);
  const by = (tour, mark) =>
    tour !== null && (CHARTER_TOUR.test(tour) || REGULAR_TOUR.test(tour))
      ? 'name'
      : mark !== null
        ? 'mark'
        : 'neither';
  const oldest = rows.reduce((at, row) => (at === null || row.first_at < at ? row.first_at : at), null);
  console.log(`offers since ${oldest?.toISOString() ?? '-'}: ${rows.length} names with marks`);
  console.log('supplier\tkind\tby\tmark\toffers\ttour');
  for (const row of rows) {
    const regular = row.mark === null ? undefined : row.mark === 'true';
    const kind = flightKindOf(row.tour ?? undefined, regular);
    console.log(
      [row.supplier, kind, by(row.tour, row.mark), row.mark ?? '-', row.offers, row.tour ?? '-'].join('\t'),
    );
  }
  console.log('\nnames without block, charter, GDS, regular (kind by the mark, else a charter):');
  const bare = new Map();
  for (const row of rows.filter((one) => by(one.tour, one.mark) !== 'name')) {
    const key = `${row.supplier}\t${row.tour ?? '-'}`;
    const kinds = bare.get(key) ?? new Set();
    kinds.add(flightKindOf(row.tour ?? undefined, row.mark === null ? undefined : row.mark === 'true'));
    bare.set(key, kinds);
  }
  for (const [key, kinds] of bare) console.log(`${key}\t${[...kinds].join(', ')}`);
} finally {
  await client.end();
}
```

Применение: `node $T/apply-edits.mjs $P 5 . 3`, `node $T/apply-step.mjs $P 5 3 .`.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in ai-eval-seats ai-eval-handoff-later ai-eval ai-eval-extras ai-eval-inputs ai-eval-flights ai-eval-list-kyrgyz ai-eval-dates-airline eval-world eval-checks eval-run-result ai-eval-beach ai-eval-compare ai-eval-rooms-hotel ai-eval-manner; do echo "== $f"; pnpm exec vitest run apps/api/src/ai/eval/$f.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4; done
node --check docs/superpowers/plans/2026-11-17-stage-10/47-tour-flight-kinds.mjs && echo script-ok
```

Expected: `types-ok`; все проходят; `script-ok`.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec prettier --check
git add -A apps docs/superpowers/plans/2026-11-17-stage-10/47-tour-flight-kinds.mjs
git commit -m "test(ai): ai-eval ru-173...ru-178 - the kind of the flight asked of a list of charters, of both kinds, of scheduled flights, few rooms in one hotel, the excursion, the dinner; the limit 220; the read-only script of the names of the tours

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---

### Task 6: Карта этапа, полный `pnpm check` и `pnpm build`

**Files:**
- Modify: `docs/superpowers/plans/2026-11-17-stage-10/README.md` (строка части 47, «Итоги частей», «Переносы»)

- [ ] **Step 1: Карта этапа** — строка таблицы «Части» после части 46, абзац «Часть 47» перед «Переносами», шесть строк «Переносов» (текст — в самой карте).

- [ ] **Step 2: Полный прогон**

```bash
pnpm check
pnpm build
```

Expected: оба проходят.

- [ ] **Step 3: Коммит документов**

```bash
git add docs/superpowers/plans/2026-11-17-stage-10/47-flight-kind-seats-excursion.md docs/superpowers/plans/2026-11-17-stage-10/README.md
git commit -m "docs: the plan of part 47 (the kind of the flight, the seats and the rooms apart, the excursion, the dinner; migration 0089; the real outputs) and its line in the map of stage 10

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Координатору: что проверить вживую (после выкладки)

1. **Названия туров за 30 дней** (задача 3 п. 4) — только чтение:
   `docker exec -i -w /app/api amin-worker-1 node --input-type=module - < docs/superpowers/plans/2026-11-17-stage-10/47-tour-flight-kinds.mjs`
   Печатает по каждому названию тура, поставщику и пометке `regularFlight` решение `flightKindOf` и чем оно принято (`name`, `mark`, `neither`), затем — отдельным списком названия без block/charter/GDS/regular. Этот список — владельцу на сверку; строки `neither` — туры, вид которых бот теперь не называет (их не должно быть: SAMO ставит пометку в каждой цене).
2. **Версия правил:** `SELECT version, char_length(content), position('flight_kind' IN content) > 0 AS seats, position('regular_flight' IN content) > 0 AS old FROM prompts WHERE key = 'system.sales' AND active;` — ожидается новая версия (на сервере 25 → 26), `seats` true, `old` false, длина около 19 743. Если версии нет — текст сервера изменён администратором так, что строк 0089 в нём нет, или вышел бы длиннее 20 000: блок вставить вручную на странице «AI».
3. **Тестовый чат** (Таиланд, 2 взрослых, Новый год, 7 ночей, Пхукет из Алматы): в списке — «✈️ … чартер» в строке перелёта, «✈️ на рейс туда мест осталось мало» одной строкой в шапке (если мало у всех), «🗺️ экскурсия: Discovery Tour Phuket (5 ч)»; «а это чартерные рейсы?» — «да, чартер» про все варианты без нового поиска; нет «по этому отелю мест мало»; в записи вызова `search_tours` у вариантов `flight_kind`, `hotel_places`, `flight_seats` (или `flight_seats_all` в шапке), `excursions`; «а что за экскурсия?» — название, храм, ферма, …, 5 ч, входит в цену; «что входит в гала-ужин?» — обязательный, 31.12, сумма на двоих, уже в цене, программу уточнит менеджер (и пометка менеджеру).
4. **Экскурсии Kompas** (задача 5 п. 4): в живом ответе `SearchTour_PACKET` у строки «Экскурсии: …» — пустое ли поле `url` (во всех образцах пусто). Есть ссылка вида `kompastour.com/…/excurs/…` — сообщить: тогда отдельная часть (читать страницу один раз, хранить как страницы отелей).
5. **Ужин** (п. 5): в живом `SearchTour_ADDITIONAL_SERVICES` у New Year Gala Dinner — есть ли описание, цена за человека или детская (в образцах — только название, день и сумма).
6. **Crystal Bay:** в выгрузке п. 1 — его названия и пометки; строки экскурсий в его пакетах (в образцах их нет).
7. **Дата заезда** (задача 5, «Не проверено»): тур 24.12 на экране владельца и 25.12 в списке — сверить на живом запросе.
8. **ai-eval живой моделью:** ru-173…ru-178 и прежние ru-139…ru-142 (чартер и авиакомпания).

## Переносы

Те же строки — в «Переносах» карты этапа: `regular_flight` рядом с `flight_kind` до проверки сервера; тур без признаков вида рейса — вид не говорится, а правило 0089 ««уточнит менеджер» о виде рейса не пиши» оставляет модель без ответа (в работе SAMO ставит пометку в каждой цене — проверить выгрузкой `47-tour-flight-kinds.mjs`); страницы экскурсий не читаются (ссылки нет); `package_items` с названием экскурсии поставщика.

## Выводы применения

Применено один раз к `stage-10-part-47` от `d311f97c`; после каждой задачи — типы, eslint и prettier изменённых файлов, затронутые тесты по файлам; совпадение текста плана с кодом проверено воспроизведением плана на копии `d311f97c` (сравнение всех файлов `apps/` ветки — 0 расхождений) и `check-files.mjs`.

**Задача 1** (`f89764c8`). Тесты падают: `flight-kind.spec` — `offerFlightKind is not a function` (2 из 3 новых), `ai-format.spec` — `hotelPlacesNote is not a function` (4), `ai-flight-kind-tool.spec` — 7 из 7 (`expected [ undefined, undefined, undefined ] to deeply equal [ 'charter', … ]`), `ai-offer-details-tool.spec` — 1, `ai-list-flights.spec` — 1 (`hotel_places`), `ai-context.spec` — 1; `samo-prices.spec` (`YYYR`) — проходит сразу. После кода: `types-ok`; `flight-kind` 10, `ai-format` 13, `ai-flight-kind-tool` 7, `ai-offer-details-tool` 27, `ai-list-flights` 14, `ai-context` 33, `ai-tools` 50, `ai-compare-departures-tool` 7, `ai-hotel-variants-tool` 8, `ai-hotel-search-tool` 15, `ai-rooms-tool` 33, `ai-model-picks` 24, `ai-turn-choice` 5, `ai-charges-tool` 5, `ai-hotel-rooms-tool` 6, `offer-contents-for-ai` 8 — все прошли. Prettier переносил строки в четырёх файлах — перенесено и в план.

**Задача 2** (`efe87521`). Падают: `excursions.spec` — нет модуля; `ai-flight-kind-tool` 1 из 8, `ai-offer-details-tool` 1 из 28 (`excursions` нет). После кода: `excursions` 4 из 5 — «Excursion: SIC Phi Phi Islands (6 часов)» не читал «часов» (`MARKS` знал только «ч»/«час» перед не-буквой) — исправлено в коде и плане; затем `excursions` 5, `ai-flight-kind-tool` 8, `ai-offer-details-tool` 28, `ai-list-flights` 14, `ai-hotel-variants-tool` 8, `ai-hotel-search-tool` 15, `ai-rooms-tool` 33, `ai-tools` 50, `ai-context` 33, `list-facts` 11.

**Задача 3** (`a04a99fe`). Падают: `offer-list-flight.spec` 12 из 12. После кода — 5 из 12: авиакомпания тура диалога «а/к Air Astana block Ст 2» читалась «Air Astana block Ст 2» (хвост после вида рейса), и общей авиакомпании списка не было — добавлен `KIND_AND_NOTE` в `airlineAfterMark` и тест `airlineOf`; ожидание списка одного варианта — «✈️ Air Astana, регулярный рейс». Затем 13 из 13. Прежние тесты списков с турами block/GDS (25 правок ожиданий в `offer-list`, `offer-list-includes`, `offer-list-instagram`, `offer-list-kyrgyz`, `ai-list-flights`, `ai-tools`) и два сторожа `AI_RULES` (+78 знаков, отпечаток) — найдены прогоном и внесены в шаг 1. Затем `apps/api/src/ai` — 926 тестов, `apps/api/src/search` — 395, `eval` 216, `test-chat` 10, `conversations` 37, `channels` 324: все прошли.

**Задача 4** (`205614ee`). Падают: `prompt-additions-seats.spec` — `ENOENT … 0089_sales_seats.sql`. После кода: 4 из 5 — проверка «каждая заменяемая строка содержит regular_flight» неверна (вторая — «О таком варианте…»), исправлена на «две из трёх»; длины — свежая база 18 271 → 19 578, сервер 18 436 → 19 743 (после итоговой проверки: четыре строки, 19 722 и 19 887). `migrate.int-spec` 38 из 39: тест 0083 сравнивал текст сервера со свежей базой целиком — теперь до 0083. `hotel-tables`, `deals-transfer`, `prompts-api` (повторный прогон миграций): `23514 prompts_content_check` — 0061 при повторе добавляла блок ещё раз; добавлена проверка длины в 0061. `prompts-store`: в тесте двух правок подряд версий 19 — правка этого места убрана из плана. Затем `migrate` 39, `hotel-text-migration` 4, `prompts-store` 11, `prompts-api` 9, `ai-context` 11, `ai-tables` 14, `deals-transfer` 22, `hotel-tables` 7, `prompt-additions*`, `short-dash`, `settings-in-texts` — все прошли.

**Задача 5** (`5f42129e`). Падают: `ai-eval-seats` 5 из 5, `ai-eval-handoff-later` 1 (194). После кода: 3 из 5 — в ru-174 строка регулярного варианта «✈️ Pegasus, регулярный рейс» (авиакомпании разные), в ru-176 отель с малым числом номеров был 3★ (поиск без звёзд — 4–5★, его нет в списке) — взят Lara Sun Club; затем 5 из 5, весь `apps/api/src/ai/eval` — 221. Скрипт: `node --check` — чисто; запуск на локальной базе разработки (`dist` после сборки, `-w apps/api`) — шапка и пустой список (предложений в ней нет): импорт `dist/search/flight-kind.js` и `pg` работает. Скрипт перенесён из `scripts/` в папку плана: `scripts/*.mjs` проверяет eslint проекта (нет tsconfig), а скрипт — записка координатору.

**Полный прогон.** `pnpm check`: typecheck, lint, format — чисто; `Test Files  630 passed (630)`, `Tests  6404 passed (6404)`; build — `check-no-eval: 50 chunks load without new Function()`. `pnpm build` — exit 0. Новых тестов 46 (два прежних заменены).
