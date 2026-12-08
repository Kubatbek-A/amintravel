# Этап 10, часть 65 — самый дешёвый из подходящих номеров; без четырёх строк под отелем в списке

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок»: часть меняет список отелей и выбор номера — шаг 1 (автор) → шаг 4 (одна итоговая проверка, opus) → одно исправление → слияние. Полный `pnpm check` и `pnpm build` — один раз в конце части (задача 3).

**Источник.** Решение владельца 2026-12-08. Менеджер турфирмы прислала ответ бота (Хайнань из Алматы, 06.01.2027–13.01.2027, 2 взрослых, 2 ребёнка 5 и 8 лет) и отметила лишнее: «надо убрать те строчки кот. я отметила» — под отелем Harman Hotel Sanya строки «👪 семейный номер · дешевле в обычном номере - 5 193 USD», «🏖 1-я линия», «🕐 вылет 06.01 в 19:10», «✅ входит: перелёт, трансфер, страховка, проживание». О подборе номера: у неё руками в Kompas «Sheraton Sanya Resort 5* (Ялонг бэй) / BB DELUXE SEA VIEW ROOM KING BED / 2+2(2-5,99)(6-11,99)exb / 6 847 USD», у бота для того же отеля «BB Sea View Suite / 2+2(2-5,99)(6-11,99)exb · 👪 люкс · дешевле в обычном номере - 6 693 USD … 7 029 USD» («ии самую дорогую категорию номера кажется ищет… Можно вначале лучше подешевле варианты отправить»); Shanhaitian Resort — у неё «Glamourous Ocean View 6 640 USD», у бота «7 593 USD сразу, с улучшенной категорией». Владелец: «посмотри какие ответы дает. исправь это. подправь шаблон. и подборку номеров. надо выбирать самый дешевый из подходящих номеров».

**Откуда код.** Текст написан сразу с полным кодом по `main` `4bde7a4`; код отдельно не собирался. План применён один раз к рабочей ветке части `claude/determined-mendel-z48lat` (равна `main` `4bde7a4`; ветка задана координатором вместо `stage-10-part-65`). Инструментов плана `apply-step.mjs`/`apply-edits.mjs` в этой среде нет (они лежат вне репозитория у владельца) — применено скриптом того же смысла `apply-plan.mjs <план> <задача> .`: блок «Файл» записывается целиком, правка «Было/Стало» заменяет ровно одно место «Было» (нет или больше одного — ошибка, ничего не пишется). Текст «Было» — дословно из файлов `main`. Коммит на задачу; настоящие выводы — в конце плана.

## Что выяснено (код `main` `4bde7a4`)

1. **Откуда дорогой номер.** Три места одного правила.
   1. `search/suitable-variant.ts`, `chooseVariant` — правило владельца 2026-11-17 «семейный номер от 2 детей» (`needsFamilyRoom`: детей двое и больше): из вариантов отеля с окном после «у ребёнка от `search.ownBedFromAge` не без кровати» оставлялись только номера `FAMILY_ROOM` (`family`, `two bed`/`2 bed`/`three bed`/`3 bed`, `connect`, `suite`, `villa`), если такие были. Причина `family_room` в `why`, `familyRoom` и минус `no_family_room` в `OfferChoice`. Sheraton: «Sea View Suite» дороже «DELUXE SEA VIEW ROOM KING BED» с тем же размещением — выбран люкс.
   2. `search/offer-pick.ts` — правило этапа 9, часть 3 (настройка `search.familyPartyFrom`, по умолчанию 4 человека): компании от 4 человек `pickOffers` держит в списке место «семейного номера» — самое дешёвое предложение `FAMILY_ROOM` среди всех отелей (вместо самого дешёвого номера этого отеля), причина `family_room` (`OFFER_PICK_REASONS`); `pickCandidates` делает его обязательным (`REQUIRED_REASONS` `family_room`), модель получает «номер для большой семьи — обязательно в списке». 2 взрослых + 2 детей = 4 — правило срабатывало и в этом диалоге.
   3. `search/search.service.ts`, `#studied` — тому же составу от 4 человек: если выбранный вариант отеля не семейный, второй кандидат того же отеля — его семейный номер (`chooseVariant` по одним `FAMILY_ROOM`), чтобы `pickOffers` мог дать место п. 2.
   `search.familyPartyFrom` — это то же предпочтение (семейный номер семье в списке), поэтому убирается вместе с ним. Копия отбора для проверочных диалогов (`eval/eval-world.ts`) передаёт только `party` в параметры отбора.
2. **Что «подходит» и остаётся.** Номер с окном (`NO_WINDOW` — только когда есть с окном); ребёнку от `search.ownBedFromAge` — не без кровати (`childBedOf !== 'no'`; `unknown` не доплачивается); при детях — с питанием (не room only); размещение поставщика — на эту компанию (поиск поставщика по составу и `fitsSearch`: бюджет, названное питание, правило питания турфирмы, тот же вид рейса). При одной цене — сначала с кроватью у каждого ребёнка (`yes`), потом «не сказано», потом без. Это всё остаётся; из подходящих — самый дешёвый.
3. **Клиент сам просит семейный номер или люкс.** Отдельного параметра поиска или фильтра по типу номера нет: такой номер бот показывает по `get_hotel_variants` (все варианты отеля на те же даты и состав) — этот путь не меняется.
4. **Где хранится.** `OfferChoice` (`familyRoom`, `family_room`, `no_family_room`) и причины `OFFER_PICK_REASONS`/`REQUIRED_REASONS` живут только в ответе поиска и в ходе модели (`ToolContext.choice` — в памяти хода): ни база, ни журнал их не разбирают схемой (`SearchResultsSchema` читает только админка в ответе своего поиска — без `choices`/`picks`), админка их не показывает. Поле и значения удаляются, не оставляются необязательными. `search.familyPartyFrom` мог быть сохранён на сервере в таблице `settings`: `SettingsService` пропускает строки с неизвестным ключом (`isSettingKey`), поэтому строка останется и не будет читаться (в «Переносы»).
5. **Строки под отелем в списке** (`ai/offer-list.ts`; WhatsApp — `offerListText`, Instagram — `instagramHotels`):
   1. выбор для семьи — `choiceLine` (`input.choices`), «👪 семейный номер · дешевле в обычном номере - …», «👪 у ребёнка своё спальное место · дешевле …»; в Instagram — пока помещается (`withChoice`, цикл `fitHotels`); модель получала эту строку как `room_choice.list_line` (`listedChoiceLine`), а `#withLinks` не отправлял переписанный со ссылками список Instagram, если он терял строку, о которой модели сказали;
   2. линия пляжа — `beachLineText` («🏖 1-я линия», «🏖 2-я линия»; `input.beachLines`, Booking поверх турфирмы — `withBookingBeach`);
   3. время вылета — WhatsApp «🕐 вылет 06.01 в 19:10» (общий цикл отелей и вариантов одного отеля), Instagram — в строке даты «📅 06.01, вылет 19:10, 7 ночей» (`timeWords`);
   4. «✅ входит: …» — когда у вариантов списка разное (`commonIncludes` → `undefined`); одинаковое — блок «В стоимость входит:» в шапке (часть 39).
   Строка «👪 ребёнок без отдельной кровати» (`bedLine`, часть 42) писалась только когда не было строки выбора.
6. **Списки одного отеля.** «Варианты одного отеля» (`get_hotel_variants`, kind `variants`) — тот же цикл WhatsApp: «🕐» и «✅ входит» под вариантом; строки выбора и пляжа там нет. «Даты одного отеля» (`find_hotel_tours`, kind `hotel_dates`, `hotelDatesText`) — время в строке даты («№1 28.12, вылет 01:40 - …»), «✅ входит» под датой, когда у дат разное; строк выбора и пляжа нет. Instagram этих списков — тот же текст WhatsApp, порезанный на части.
7. **Правила модели, которые ссылались на строки.** `AI_RULES` (`ai/ai-context.ts`): «У семьи с детьми список клиента уже говорит под вариантом… (room_choice.list_line)… Строки нет (list_line null), а cheaper есть — назови более дешёвый вариант этого отеля с ценой сам» и вопрос о кровати «Если у варианта list_line называет более дешёвый вариант без отдельной кровати ребёнку…»; «Все required бери обязательно: … номер для большой семьи …»; описание `search_tours` — `room_choice … list_line — строка под этим вариантом…`. В `system.sales` (`prompt-additions.ts`, миграции) о строках списка ничего нет: строка правила 5 «Едут с детьми - детский клуб, пологий пляж, семейный номер» — о причине совета, а не о строке списка, — миграция не нужна. Данные для ответов клиенту остаются: `beach_line`/`beachfront`/`beach_distance` и `departure_time` в ответе `search_tours`, `includes` в `search_tours` и `get_offer_details`, `room_choice` (`suits`, `minuses`, `cheaper`).

## Решения автора

1. **Подбор** (`chooseVariant`): предпочтение семейного номера убрано целиком — из подходящих (окно, кровать ребёнку, питание при детях) берётся самый дешёвый; причины выбора — `child_bed` и `meal`, минусы — `no_child_bed`, `child_bed_unknown`, `room_only`, `night_flight`. Место семейного номера в списке для компании от 4 человек (`pickOffers`, `pickCandidates`, второй кандидат отеля в `#studied`) и настройка `search.familyPartyFrom` убраны; параметр отбора `party` (он читался только этим правилом) — тоже. `FAMILY_ROOM` больше нигде не нужен — удалён.
2. **Шаблон** (kind `hotels`, WhatsApp и Instagram): под отелем нет строки выбора, линии пляжа, времени вылета (в Instagram — время убрано и из строки даты) и «✅ входит». `choiceLine`, `listedChoiceLine`, `beachLineText`, входы списка `choices` и `beachLines`, `withBookingBeach`, слова `beach` и части слов выбора (`rooms`, `lacks`, `other`, `cheaper`) удалены. Шапка — как есть, в том числе блок «В стоимость входит:», когда у всех одинаково (на решение владельца — в «Переносы»).
3. **«👪 ребёнок без отдельной кровати»** (`bedLine`) теперь пишется под отелем всегда, когда размещение говорит «без кровати», — раньше её скрывала строка выбора. В примере Harman (`3+1(2-8,99)no exb`, дети 5 и 8) это «👪 ребёнок без отдельной кровати» (число детей без места — `childrenWithoutBed`, итоговая проверка): предупреждение части 42 оставлено, как велит задание.
4. **Списки одного отеля:** «🕐» и «✅ входит» под вариантом в «вариантах одного отеля» и время и «✅» в «датах одного отеля» остаются: там они отличают варианты друг от друга, а менеджер вычеркнула их только под отелем списка отелей.
5. **Модель.** `room_choice` без `list_line`; вместо строки — `cheaper_without_child_bed: true`, когда у более дешёвого варианта отеля ребёнок без отдельной кровати (`why` содержит `child_bed` и `cheaper` есть): по нему последней строкой ответа со списком — вопрос «нужна ли ребёнку отдельная кровать или подойдёт вариант без неё (он дешевле)». Более дешёвый вариант номера, время вылета, линия пляжа, что входит — в ответе со списком сами не дописываются: только когда клиент спросил или это причина совета, связанная с его словами (`AI_RULES`). Данные для ответов клиенту не убираются.
6. **Переписанный со ссылками список Instagram** отправляется всегда (терять больше нечего): проверка «потерял строку выбора» убрана.
7. **Комментарии и доки.** Где записано правило «семейный номер от 2 детей» (комментарии кода, план 9-6) — дописано, что оно отменено владельцем 2026-12-08.
8. **Сценарии проверочных диалогов** правятся в той же задаче, что и поведение (задача 1 — список, задача 2 — подбор): `OfferChoice` без `familyRoom` иначе не проходит типы, а ожидания ru-70, ig-04, ru-71, ru-95 описывают убранные строки. `apps/admin/e2e/search-mock.ts` проверен: в нём нет `choices`, `picks` и строк списка AI (только номер «Family Suite» как данные панели) — правок не нужно.
9. **Подсказки.** Описание `search_tours` о `includes` («строка «входит» в списке клиента») и о `room_choice` («показал подходящий вариант») и подсказки настроек админки «Отелей изучать для семьи» и «Список вариантов выбирает AI» переписаны под новое поведение — иначе они обещали бы убранное.

## Global Constraints

1. После каждой задачи — типы (`pnpm --filter <пакет> exec tsc --noEmit -p tsconfig.json`), eslint и prettier по изменённым файлам, затронутые тесты по одному файлу (`pnpm exec vitest run <файл>`). Полный `pnpm check` и `pnpm build` — один раз в задаче 3.
2. Живую модель (`ai-eval` с ключом) не запускать: ключей нет, сценарии только правятся (их проверяют спецификации `eval/*.spec.ts` без модели).
3. Интеграционные тесты нужны PostgreSQL (`TEST_DATABASE_ADMIN_URL`, по умолчанию `127.0.0.1:55432`); Docker в этой среде нет — что запустилось, а что нет, записано в «Выводах применения».
4. Не трогаются: миграции и `system.sales`, места отелей турфирмы и уровни цены (кроме места семейного номера), разбор размещений `childBedOf`.

Инструменты применения: `T=/tmp/claude-0/s/524875595464/scratchpad/tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/65-cheapest-suitable-room-list-lines.md`, рабочая папка — корень ветки; `node $T/apply-plan.mjs $P <задача> .`.

---

### Task 1: Шаблон — без строки выбора, линии пляжа, времени вылета и «✅ входит» под отелем; правила модели

**Files:**
- Modify: `apps/api/src/ai/offer-list.ts`, `apps/api/src/ai/list-words.ts`, `apps/api/src/ai/ai-tools.ts`, `apps/api/src/ai/ai-context.ts`, `apps/api/src/ai/hotel-facts-for-ai.ts`
- Tests: `apps/api/src/ai/offer-list.spec.ts`, `apps/api/src/ai/offer-list-kyrgyz.spec.ts`, `apps/api/src/ai/ai-tools.spec.ts`, `apps/api/src/ai/ai-context.spec.ts`, `apps/api/src/ai/hotel-facts-for-ai.spec.ts`
- Старые ожидания, найденные полным прогоном (Step 4): `offer-list-instagram.spec.ts`, `offer-list-includes.spec.ts`, `settings-in-texts.spec.ts`, `ai-list-flights.spec.ts`, `ai-model-picks.spec.ts`, `prompt-additions.spec.ts`, `eval/eval-scenarios.ts`, `eval/ai-eval.spec.ts`, `eval/ai-eval-beach.spec.ts`, `apps/api/test/ai-tools.int-spec.ts`; подсказка `apps/admin/src/i18n/ru-priority-hotels.ts`

- [ ] **Step 1: Тесты**

#### Правка `apps/api/src/ai/offer-list.spec.ts`

Было:

```ts
import type { OfferChoice } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { instagramPlain } from '../channels/instagram/instagram-plain.js';
import {
  airlineOf,
  beachLineText,
  choiceLine,
  customerLink,
  flightClassWords,
  fromCity,
  type ListedOffer,
  listedChoiceLine,
  mealWords,
  nightsWords,
  offerList,
  offerListText,
  partyWords,
  PRICE_LINE,
  roomForWords,
} from './offer-list.js';
import { ROOMS_RAW_KEY } from './room-search.js';
```

Стало:

```ts
import { describe, expect, it } from 'vitest';
import { instagramPlain } from '../channels/instagram/instagram-plain.js';
import type { OfferCharges } from '../search/offer-charges.js';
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
  roomForWords,
} from './offer-list.js';
import { ROOMS_RAW_KEY } from './room-search.js';
```

#### Правка `apps/api/src/ai/offer-list.spec.ts`

Было:

```ts
describe('the time of the flight there in the list (stage 9, part 3)', () => {
  const timed = (extra: Partial<ListedOffer>, times?: string[]) =>
    offer({
      ...extra,
      raw: { ...(offer().raw as object), ...(times ? { departureTimes: times } : {}) },
    });

  it('writes the time of the flight under each hotel of WhatsApp when the data has it', () => {
    const text = offerListText({
      kind: 'hotels',
      offers: [timed({}, ['01:40']), timed({ id: 't2', index: 2 })],
      links: new Map(),
      place: 'Хайнань',
      departure: 'Алматы',
    });

    expect(text.split('\n')).toContain('🕐 вылет 28.12 в 01:40');
    expect(text.match(/🕐/gu)).toHaveLength(1);
  });

  it('writes it in the line of the dates of Instagram and of the dates of one hotel', () => {
    const instagram = offerList({
      kind: 'hotels',
      offers: [timed({}, ['01:40'])],
      links: new Map(),
      place: 'Хайнань',
      departure: 'Алматы',
      channel: 'instagram',
    })!;
    expect(instagram.text).toContain('28.12, вылет 01:40, 8 ночей');
    const dates = offerListText({
      kind: 'hotel_dates',
      offers: [timed({}, ['01:40'])],
      links: new Map(),
      place: null,
      departure: 'Алматы',
    });
    expect(dates).toContain('№1 28.12, вылет 01:40 - 8 ночей');
  });
});

describe('why a variant suits a family, under its room (stage 9, part 6b)', () => {
  /** The choice of a family's hotel: a bed of the child's own; the cheapest variant — without one. */
  const BED: OfferChoice = {
    why: ['child_bed'],
    childBed: 'yes',
    familyRoom: null,
    minuses: [],
    cheaper: {
      room: 'Deluxe Twin bed Room',
      placement: '2+1(0-9,99)NO E-BED',
      meal: 'BB',
      price: 4_051.4,
      currency: 'USD',
      priceKgs: 354_497,
    },
    variants: 9,
  };
  const TWO_CHILDREN = offer({ room: 'Family Room', childrenAges: [4, 9] });

  it('writes under the room what suits and the cheaper variant with its price, in the currency of the line', () => {
    const text = offerListText({
      kind: 'hotels',
      offers: [offer(), TIANZE],
      links: LINKS,
      place: 'хайнань',
      departure: 'Алматы',
      choices: { ssaw: BED },
    });

    // Stage 10, part 32a: the head is three lines shorter.
    expect(text.split('\n').slice(8, 13)).toEqual([
      '№1 SSAW Boutique Hotel 4* (Дадунхай)',
      'BB    Deluxe Twin bed Room / DBL+EXB',
      '👪 у ребёнка своё спальное место · дешевле без отдельной кровати ребёнку - 4 051 USD',
      '4 212 USD',
      'https://www.booking.com/hotel/cn/ssaw-boutique-sanya.html',
    ]);
    // A hotel not studied has no such line.
    expect(text.match(/👪/gu)).toHaveLength(1);
  });

  it.each<[string, ListedOffer, OfferChoice, string]>([
    [
      'two children with a bed each in a family room, the cheapest a standard room without beds',
      TWO_CHILDREN,
      { ...BED, why: ['child_bed', 'family_room'], familyRoom: true },
      '👪 семейный номер, у каждого ребёнка своё спальное место · дешевле без отдельной кровати ребёнку, в обычном номере - 4 051 USD',
    ],
    [
      'a family room whose beds the supplier does not tell: a bed neither promised nor said to be missing',
      TWO_CHILDREN,
      {
        ...BED,
        why: ['family_room'],
        childBed: 'unknown',
        familyRoom: true,
        minuses: ['child_bed_unknown'],
      },
      '👪 семейный номер · дешевле в обычном номере - 4 051 USD',
    ],
    [
      'the cheapest without a bed while the bed of the chosen is not told: no bed named',
      offer(),
      { ...BED, childBed: 'unknown', minuses: ['child_bed_unknown'] },
      '👪 дешевле другой вариант этого отеля - 4 051 USD',
    ],
    [
      'a suite for two children: «люкс», not a family room',
      offer({ room: 'Deluxe Suite', childrenAges: [4, 9] }),
      {
        ...BED,
        why: ['family_room'],
        childBed: 'unknown',
        familyRoom: true,
        minuses: ['child_bed_unknown'],
      },
      '👪 люкс · дешевле в обычном номере - 4 051 USD',
    ],
    [
      'a junior suite is not called «люкс»: only the cheaper variant is written',
      offer({ room: 'Junior Suite', childrenAges: [4, 9] }),
      {
        ...BED,
        why: ['family_room'],
        childBed: 'unknown',
        familyRoom: true,
        minuses: ['child_bed_unknown'],
      },
      '👪 дешевле в обычном номере - 4 051 USD',
    ],
    [
      'a villa with a cheaper variant of the hotel',
      offer({ room: 'Pool Villa', childrenAges: [4, 9] }),
      {
        ...BED,
        why: ['family_room'],
        childBed: 'unknown',
        familyRoom: true,
        minuses: ['child_bed_unknown'],
      },
      '👪 вилла · дешевле в обычном номере - 4 051 USD',
    ],
    [
      'one adult and a child in a room for two: no bed of its own is written, the meal is',
      offer({ adults: 1, childrenAges: [4], room: 'DELUXE (DOUBLE BED)' }),
      { ...BED, why: ['meal'], cheaper: { ...BED.cheaper!, meal: 'RO' } },
      '👪 дешевле без питания - 4 051 USD',
    ],
    [
      'two bedrooms: the name of the room in the line tells it, nothing more is said',
      offer({ room: 'Two Bedroom Apartment', childrenAges: [4, 9] }),
      {
        ...BED,
        why: ['family_room'],
        childBed: 'unknown',
        familyRoom: true,
        minuses: ['child_bed_unknown'],
      },
      '👪 дешевле в обычном номере - 4 051 USD',
    ],
    [
      'a meal the cheapest has not',
      offer(),
      {
        ...BED,
        why: ['meal'],
        childBed: 'unknown',
        minuses: ['child_bed_unknown'],
        cheaper: { ...BED.cheaper!, meal: 'RO' },
      },
      '👪 дешевле без питания - 4 051 USD',
    ],
    [
      'the chosen is the cheapest, and its child has a bed',
      offer(),
      { ...BED, why: [], cheaper: null },
      '👪 у ребёнка своё спальное место',
    ],
  ])('%s', (_case, listed, choice, line) => {
    expect(choiceLine(listed, choice)).toBe(line);
  });

  it.each<[string, ListedOffer, OfferChoice]>([
    [
      'nothing suits and nothing is cheaper',
      offer(),
      {
        ...BED,
        why: [],
        childBed: 'no',
        familyRoom: false,
        minuses: ['no_child_bed', 'no_family_room'],
        cheaper: null,
      },
    ],
    [
      'only the kind of the room, nothing cheaper: the room is named in the line above',
      TWO_CHILDREN,
      { ...BED, why: [], childBed: 'unknown', familyRoom: true, minuses: [], cheaper: null },
    ],
    [
      'one adult and a child in a room for two, nothing cheaper: no bed of its own is written',
      offer({ adults: 1, childrenAges: [4], room: 'DELUXE (DOUBLE BED)' }),
      { ...BED, why: [], cheaper: null },
    ],
    [
      'only the bed is not told',
      offer(),
      { ...BED, why: [], childBed: 'unknown', minuses: ['child_bed_unknown'], cheaper: null },
    ],
  ])('writes no line when %s', (_case, listed, choice) => {
    expect(choiceLine(listed, choice)).toBeNull();
  });

  it('does not call cheaper a variant that is not', () => {
    expect(choiceLine(offer(), { ...BED, cheaper: { ...BED.cheaper!, price: 4_212 } })).toBe(
      '👪 у ребёнка своё спальное место',
    );
  });

  /** Eight families' hotels for Instagram, each named with 60 letters of Cyrillic, by price. */
  const eight = Array.from({ length: 8 }, (_, at) =>
    offer({
      id: `f${at + 1}`,
      index: at + 1,
      hotelName: `${'Ж'.repeat(57)} ${at + 1}`.slice(0, 60),
      resortName: 'Санья бэй',
      price: 4_000 + at * 100,
    }),
  );
  const links = new Map(
    eight.map((one) => [one.id, `https://www.booking.com/hotel/cn/hotel-${one.id}.html`]),
  );
  const chosen: Record<string, OfferChoice> = Object.fromEntries(
    eight.map((one) => [one.id, { ...BED, cheaper: { ...BED.cheaper!, price: one.price - 150 } }]),
  );
  const instagram = (offers: ListedOffer[], choices?: Record<string, OfferChoice>) =>
    offerList({
      kind: 'hotels',
      offers,
      links,
      place: 'Хайнань',
      departure: 'Алматы',
      channel: 'instagram',
      ...(choices === undefined ? {} : { choices }),
    })!;

  it('gives Instagram the line too, after the line of the date and the room', () => {
    const list = instagram(eight.slice(0, 2), chosen);

    expect(list.text.split('\n\n')[1]).toBe(
      [
        `№1 Ж${'ж'.repeat(56)} 1 4★`,
        '📍 Санья бэй',
        '📅 28.12, 8 ночей',
        '🍽 питание на базе завтрака, номер Deluxe Twin bed Room',
        '👪 у ребёнка своё спальное место · дешевле без отдельной кровати ребёнку - 3 850 USD',
        '💰 4 000 USD',
        '🔗 https://www.booking.com/hotel/cn/hotel-f1.html',
      ].join('\n'),
    );
    expect(list.count).toBe(2);
  });

  it('keeps in Instagram every hotel it holds without the lines: the lines go from the last hotels first', () => {
    const without = instagram(eight);
    const list = instagram(eight, chosen);

    expect(list.count).toBe(without.count);
    expect(list.parts!.length).toBeLessThanOrEqual(3);
    for (const part of list.parts!) {
      expect(Buffer.byteLength(part, 'utf8')).toBeLessThanOrEqual(950);
    }
    const marked = list.text
      .split('\n\n')
      .filter((block) => block.startsWith('№'))
      .map((block) => block.includes('\n👪 '));
    expect(marked).toHaveLength(list.count);
    // The first hotels keep their lines, the last lose them: no line after a hotel without one.
    expect(marked[0]).toBe(true);
    expect(marked.at(-1)).toBe(false);
    expect(marked).toEqual([...marked].sort((one, other) => Number(other) - Number(one)));
    // What the model is told the customer has: the line where the list has it, else null.
    const told = eight
      .slice(0, list.count)
      .map((one) => listedChoiceLine(list, one, chosen[one.id]!));
    expect(told.map((line) => line !== null)).toEqual(marked);
    expect(told[0]).toBe(
      '👪 у ребёнка своё спальное место · дешевле без отдельной кровати ребёнку - 3 850 USD',
    );
  });
});

describe('the line of the beach under a hotel of the agency (stage 10, part 7)', () => {
  it('writes «🏖 1-я линия» and «🏖 2-я линия» under the room, nothing of the third or not known', () => {
    expect([1, 2, 3, undefined].map(beachLineText)).toEqual([
      '🏖 1-я линия',
      '🏖 2-я линия',
      null,
      null,
    ]);
    const text = offerListText({
      kind: 'hotels',
      offers: [offer(), TIANZE],
      links: LINKS,
      place: 'хайнань',
      departure: 'Алматы',
      beachLines: { ssaw: 1, tianze: 3 },
    });

    // Stage 10, part 32a: the head is three lines shorter.
    expect(text.split('\n').slice(8, 11)).toEqual([
      '№1 SSAW Boutique Hotel 4* (Дадунхай)',
      'BB    Deluxe Twin bed Room / DBL+EXB',
      '🏖 1-я линия',
    ]);
    expect(text.match(/🏖/gu)).toHaveLength(1);
    // None known: the list of before.
    const before = {
      kind: 'hotels' as const,
      offers: [offer(), TIANZE],
      links: LINKS,
      place: 'хайнань',
      departure: 'Алматы',
    };
    expect(offerListText({ ...before, beachLines: {} })).toBe(offerListText(before));
  });

  it('writes it in the list of Instagram too', () => {
    const list = offerList({
      kind: 'hotels',
      offers: [offer(), TIANZE],
      links: LINKS,
      place: 'хайнань',
      departure: 'Алматы',
      channel: 'instagram',
      beachLines: { tianze: 2 },
    });

    expect(list!.text).toContain('🏖 2-я линия');
    expect(list!.text.match(/🏖/gu)).toHaveLength(1);
  });
});
```

Стало:

```ts
describe('the time of the flight there in the list (stage 9, part 3; stage 10, part 65)', () => {
  const timed = (extra: Partial<ListedOffer>, times?: string[]) =>
    offer({
      ...extra,
      raw: { ...(offer().raw as object), ...(times ? { departureTimes: times } : {}) },
    });

  it('writes no time under a hotel of WhatsApp and of Instagram: the manager struck it (08.12.2026)', () => {
    const text = offerListText({
      kind: 'hotels',
      offers: [timed({}, ['01:40']), timed({ id: 't2', index: 2 })],
      links: new Map(),
      place: 'Хайнань',
      departure: 'Алматы',
    });
    expect(text).not.toContain('🕐');
    expect(text).not.toContain('01:40');

    const instagram = offerList({
      kind: 'hotels',
      offers: [timed({}, ['01:40'])],
      links: new Map(),
      place: 'Хайнань',
      departure: 'Алматы',
      channel: 'instagram',
    })!;
    expect(instagram.text).toContain('📅 28.12, 8 ночей');
    expect(instagram.text).not.toContain('01:40');
  });

  it('writes it under a variant of one hotel and in the line of a date of one hotel, as before', () => {
    const variants = offerListText({
      kind: 'variants',
      offers: [timed({}, ['01:40']), timed({ id: 't2', index: 2, room: 'Family Room' })],
      links: new Map(),
      place: null,
      departure: 'Алматы',
    });
    expect(variants.split('\n')).toContain('🕐 вылет 28.12 в 01:40');
    expect(variants.match(/🕐/gu)).toHaveLength(1);

    const dates = offerListText({
      kind: 'hotel_dates',
      offers: [timed({}, ['01:40'])],
      links: new Map(),
      place: null,
      departure: 'Алматы',
    });
    expect(dates).toContain('№1 28.12, вылет 01:40 - 8 ночей');
  });
});

describe('the block of a hotel without the lines the manager struck (stage 10, part 65)', () => {
  /*
   * The bot's list of 08.12.2026 the agency's manager marked: Хайнань from Алматы, 06.01–13.01.2027,
   * 2 adults and children of 5 and 8 — «надо убрать те строчки кот. я отметила»: the family's
   * choice («👪 семейный номер · дешевле в обычном номере - 5 193 USD»), «🏖 1-я линия», «🕐 вылет
   * 06.01 в 19:10», «✅ входит: перелёт, трансфер, страховка, проживание».
   */
  const TOUR = 'HN: Санья из Алматы (BLOCK: Air Astana)';
  const HARMAN = offer({
    id: 'harman',
    hotelName: 'HARMAN HOTEL SANYA',
    stars: 5,
    resortName: 'Дадунхай',
    room: 'Harbor View Family Room',
    checkIn: '2027-01-06',
    nights: 7,
    childrenAges: [5, 8],
    price: 5_427,
    raw: {
      tour: TOUR,
      placement: '3+1(2-8,99)no exb',
      checkOut: '2027-01-13',
      hotelNights: 6,
      departureTimes: ['19:10'],
    },
  });
  const SHERATON = offer({
    id: 'sheraton',
    index: 2,
    hotelName: 'SHERATON SANYA RESORT',
    stars: 5,
    resortName: 'Ялонг бэй',
    room: 'DELUXE SEA VIEW ROOM KING BED',
    checkIn: '2027-01-06',
    nights: 7,
    childrenAges: [5, 8],
    price: 6_847,
    raw: {
      tour: TOUR,
      placement: '2+2(2-5,99)(6-11,99)exb',
      checkOut: '2027-01-13',
      hotelNights: 6,
      departureTimes: ['19:10'],
    },
  });
  const BUFFET: OfferCharges = {
    status: 'found',
    complete: true,
    tour: 5_427,
    currency: 'USD',
    total: 5_517,
    required: [
      {
        name: 'CN: Питание: Buffet dinner (once per stay)',
        date: '2027-01-07',
        amount: 90,
        currency: 'USD',
        rooms: [90],
        dinner: false,
      },
    ],
    otherCurrency: [],
    optional: [],
    dinner: null,
  };
  const input = {
    kind: 'hotels' as const,
    offers: [HARMAN, SHERATON],
    links: new Map([
      ['harman', 'https://www.booking.com/hotel/cn/san-ya-ha-man-du-jia-jiu-dian.html'],
    ]),
    place: 'хайнань',
    departure: 'Алматы',
    // What the tours include differs: before part 65 a line «✅ входит» under each hotel.
    includes: {
      harman: ['перелёт', 'трансфер', 'страховка', 'проживание'],
      sheraton: ['перелёт', 'проживание'],
    },
    charges: { harman: BUFFET },
  };

  it('writes the list of WhatsApp of the case without the four lines; the warning of a child without a bed stays', () => {
    expect(offerListText(input)).toBe(
      [
        '06.01.2027-13.01.2027',
        'Хайнань из Алматы',
        '✈️ Air Astana, чартер',
        '🍽️ питание на базе завтрака',
        '📆 8 дней / 7 ночей (в отеле 6 ночей - перелёт ночной)',
        '👫 2 взрослых, 2 ребёнка (5 и 8 лет)',
        PRICE_LINE,
        '',
        '№1 Harman Hotel Sanya 5* (Дадунхай)',
        'BB    Harbor View Family Room / 3+1(2-8,99)no exb',
        // Stage 10, part 42: the placement leaves a child without a bed of its own — said before
        // only when no line of the choice was written.
        '👪 ребёнок без отдельной кровати',
        '5 517 USD',
        'в том числе обязательная доплата Buffet dinner (once per stay) 07.01 - 90 USD',
        'https://www.booking.com/hotel/cn/san-ya-ha-man-du-jia-jiu-dian.html',
        '',
        '№2 Sheraton Sanya Resort 5* (Ялонг бэй)',
        'BB    Deluxe Sea View Room King Bed / 2+2(2-5,99)(6-11,99)exb',
        '6 847 USD',
      ].join('\n'),
    );
  });

  it('writes the block of Instagram without them too: no time in the line of the date', () => {
    const list = offerList({ ...input, channel: 'instagram' })!;

    expect(list.text.split('\n\n')[1]).toBe(
      [
        '№1 Harman Hotel Sanya 5★',
        '📍 Дадунхай',
        '📅 06.01, 7 ночей',
        '🍽 питание на базе завтрака, номер Harbor View Family Room',
        '💰 5 517 USD',
        'в том числе обязательная доплата Buffet dinner (once per stay) 07.01 - 90 USD',
        '🔗 https://www.booking.com/hotel/cn/san-ya-ha-man-du-jia-jiu-dian.html',
      ].join('\n'),
    );
    expect(list.text).not.toMatch(/🏖|🕐|✅|19:10|семейный номер|дешевле/u);
  });

  it('keeps the block «В стоимость входит:» of the head when every hotel includes the same', () => {
    const same = offerListText({
      ...input,
      includes: { harman: ['перелёт', 'проживание'], sheraton: ['перелёт', 'проживание'] },
    });

    expect(same).toContain('\nВ стоимость входит:\n');
    expect(same).not.toContain('✅ входит');
  });

  it('writes «✅ входит» under a variant of one hotel when the variants differ in it, as before', () => {
    const variants = offerListText({
      ...input,
      kind: 'variants',
      offers: [HARMAN, { ...SHERATON, hotelName: HARMAN.hotelName }],
      includes: { harman: ['перелёт', 'проживание'] },
    });

    expect(variants).toContain('✅ входит: перелёт, проживание');
    expect(variants).toContain('🕐 вылет 06.01 в 19:10');
  });
});
```

#### Правка `apps/api/src/ai/offer-list.spec.ts`

Было:

```ts
    const text = offerListText({
      ...before,
      beachLines: { ssaw: 1 },
      arrivals: { ssaw: ARRIVAL },
      onRequest: new Set(['ssaw']),
    });

    // Stage 10, part 32a: the head is three lines shorter.
    expect(text.split('\n').slice(8, 13)).toEqual([
      '№1 SSAW Boutique Hotel 4* (Дадунхай)',
      'BB    Deluxe Twin bed Room / DBL+EXB',
      '🏖 1-я линия',
      '✈️ прилёт в Шарджу',
```

Стало:

```ts
    const text = offerListText({
      ...before,
      arrivals: { ssaw: ARRIVAL },
      onRequest: new Set(['ssaw']),
    });

    // Stage 10, part 32a: the head is three lines shorter; part 65: no line of the beach.
    expect(text.split('\n').slice(8, 12)).toEqual([
      '№1 SSAW Boutique Hotel 4* (Дадунхай)',
      'BB    Deluxe Twin bed Room / DBL+EXB',
      '✈️ прилёт в Шарджу',
```

#### Правка `apps/api/src/ai/offer-list-kyrgyz.spec.ts`

Было:

```ts
import type { OfferChoice } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { KY_PRICE_LINE } from './list-words.js';
import {
  choiceLine,
  type ListedOffer,
  listedChoiceLine,
  listWordsOf,
  offerList,
  offerListText,
} from './offer-list.js';
import { ROOMS_RAW_KEY } from './room-search.js';
```

Стало:

```ts
import { describe, expect, it } from 'vitest';
import { KY_PRICE_LINE } from './list-words.js';
import { type ListedOffer, offerList, offerListText } from './offer-list.js';
import { ROOMS_RAW_KEY } from './room-search.js';
```

#### Правка `apps/api/src/ai/offer-list-kyrgyz.spec.ts`

Было:

```ts
]);
const BED: OfferChoice = {
  why: ['child_bed'],
  childBed: 'yes',
  familyRoom: null,
  minuses: [],
  cheaper: {
    room: 'Deluxe Twin bed Room',
    placement: '2+1(0-9,99)NO E-BED',
    meal: 'BB',
    price: 4_051.4,
    currency: 'USD',
    priceKgs: 354_497,
  },
  variants: 9,
};
```

Стало:

```ts
]);
```

#### Правка `apps/api/src/ai/offer-list-kyrgyz.spec.ts`

Было:

```ts
  it('writes the lines under an offer in Kyrgyz: the choice, the beach, on request, the time, the landing, what it includes', () => {
    const list = offerList({
      kind: 'hotels',
      offers: [offer({ raw: { ...(offer().raw as object), departureTimes: ['01:40'] } }), TIANZE],
      links: new Map(),
      place: 'хайнань',
      departure: 'Алматы',
      choices: { ssaw: BED },
      beachLines: { ssaw: 1, tianze: 2 },
      onRequest: new Set(['ssaw']),
      arrivals: { tianze: 'конуу: Шарджа' },
      includes: {
        ssaw: ['перелёт', 'индивидуальный трансфер', 'страховка', 'экскурсия', 'проживание'],
      },
      language: 'ky',
    })!;

    const blocks = list.text.split('\n\n');
    expect(blocks[1]).toBe(
      [
        '№1 SSAW Boutique Hotel 4* (Дадунхай)',
        'BB    Deluxe Twin bed Room / DBL+EXB',
        '👪 балага өзүнчө уктоочу орун · арзаныраак: балага өзүнчө керебетсиз - 4 051 USD',
        '🏖 1-линия',
        '🏨 отель запрос боюнча - менеджер тактап берет',
        '🕐 учуу 28.12, саат 01:40',
        '✅ баасына кирет: авиабилет, жеке трансфер, камсыздандыруу, экскурсия, отелде жашоо',
        '4 212 USD',
      ].join('\n'),
    );
    expect(blocks[2]).toBe(
      [
        '№2 Tianze Beach Resort 4* (Санья бэй)',
        'BB    Pool View Garden Room / DBL+EXB',
        '🏖 2-линия',
        '✈️ конуу: Шарджа',
        '4 209 USD',
      ].join('\n'),
    );
    expect(list.text).not.toMatch(RUSSIAN_WORDS);
    // The line of the choice is found in the Kyrgyz list in Kyrgyz, not in Russian.
    const line = '👪 балага өзүнчө уктоочу орун · арзаныраак: балага өзүнчө керебетсиз - 4 051 USD';
    expect(listedChoiceLine(list, offer(), BED, undefined, 'ky')).toBe(line);
    expect(listedChoiceLine(list, offer(), BED)).toBeNull();

```

Стало:

```ts
  it('writes the lines under an offer in Kyrgyz: on request, the landing; under a variant of one hotel — the time and what it includes', () => {
    const timed = offer({ raw: { ...(offer().raw as object), departureTimes: ['01:40'] } });
    const list = offerList({
      kind: 'hotels',
      offers: [timed, TIANZE],
      links: new Map(),
      place: 'хайнань',
      departure: 'Алматы',
      onRequest: new Set(['ssaw']),
      arrivals: { tianze: 'конуу: Шарджа' },
      includes: {
        ssaw: ['перелёт', 'индивидуальный трансфер', 'страховка', 'экскурсия', 'проживание'],
      },
      language: 'ky',
    })!;

    const blocks = list.text.split('\n\n');
    // Stage 10, part 65: no line of the choice, the beach, the time or «✅» under a hotel.
    expect(blocks[1]).toBe(
      [
        '№1 SSAW Boutique Hotel 4* (Дадунхай)',
        'BB    Deluxe Twin bed Room / DBL+EXB',
        '🏨 отель запрос боюнча - менеджер тактап берет',
        '4 212 USD',
      ].join('\n'),
    );
    expect(blocks[2]).toBe(
      [
        '№2 Tianze Beach Resort 4* (Санья бэй)',
        'BB    Pool View Garden Room / DBL+EXB',
        '✈️ конуу: Шарджа',
        '4 209 USD',
      ].join('\n'),
    );
    expect(list.text).not.toMatch(RUSSIAN_WORDS);
    const variants = offerListText({
      kind: 'variants',
      offers: [timed, offer({ id: 'v2', index: 2, room: 'Family Room' })],
      links: new Map(),
      place: null,
      departure: 'Алматы',
      includes: {
        ssaw: ['перелёт', 'индивидуальный трансфер', 'страховка', 'экскурсия', 'проживание'],
      },
      language: 'ky',
    });
    expect(variants).toContain('🕐 учуу 28.12, саат 01:40');
    expect(variants).toContain(
      '✅ баасына кирет: авиабилет, жеке трансфер, камсыздандыруу, экскурсия, отелде жашоо',
    );
```

#### Правка `apps/api/src/ai/offer-list-kyrgyz.spec.ts`

Было:

```ts
  });

  it('writes the line of a family’s choice in Kyrgyz: the room, a bed of each child, the cheaper variant', () => {
    const ky = (listed: ListedOffer, choice: OfferChoice) =>
      choiceLine(listed, choice, undefined, listWordsOf('ky').choice);

    expect(
      ky(offer({ room: 'Family Room', childrenAges: [4, 9] }), {
        ...BED,
        why: ['child_bed', 'family_room'],
        familyRoom: true,
      }),
    ).toBe(
      '👪 үй-бүлөлүк номер, ар бир балага өзүнчө уктоочу орун · арзаныраак: балага өзүнчө керебетсиз, жөнөкөй номерде - 4 051 USD',
    );
    expect(
      ky(offer({ room: 'Pool Villa', childrenAges: [4, 9] }), {
        ...BED,
        why: ['family_room'],
        childBed: 'unknown',
        familyRoom: true,
      }),
    ).toBe('👪 вилла · арзаныраак: жөнөкөй номерде - 4 051 USD');
    expect(
      ky(offer(), {
        ...BED,
        why: ['meal'],
        childBed: 'unknown',
        cheaper: { ...BED.cheaper!, meal: 'RO' },
      }),
    ).toBe('👪 арзаныраак: тамаксыз - 4 051 USD');
    expect(ky(offer(), { ...BED, childBed: 'unknown' })).toBe(
      '👪 арзаныраак: ушул отелдин башка варианты - 4 051 USD',
    );
  });

```

Стало:

```ts
  });

```

#### Правка `apps/api/src/ai/ai-tools.spec.ts`

Было:

```ts
  it('gives the line of the beach of the agency hotels where it is known, and the list writes it; none known — as before (stage 10, part 7)', async () => {
```

Стало:

```ts
  it('gives the line of the beach of the agency hotels where it is known, the list writes none (stage 10, parts 7 and 65); none known — as before', async () => {
```

#### Правка `apps/api/src/ai/ai-tools.spec.ts`

Было:

```ts
    expect(offers.map((offer) => offer['beach_line'])).toEqual([undefined, 1]);
    expect(lined.list!.text).toContain('🏖 1-я линия');
```

Стало:

```ts
    expect(offers.map((offer) => offer['beach_line'])).toEqual([undefined, 1]);
    // Stage 10, part 65: the model gets the line, the customer's list writes none.
    expect(lined.list!.text).not.toContain('🏖');
```

#### Правка `apps/api/src/ai/ai-tools.spec.ts`

Было:

```ts
    expect(result.list!.text.match(/🏖/gu)).toHaveLength(1);
    expect(result.list!.text).toContain('🏖 1-я линия');
```

Стало:

```ts
    // Stage 10, part 65: no line of the beach in the customer's list.
    expect(result.list!.text).not.toContain('🏖');
```

#### Правка `apps/api/src/ai/ai-tools.spec.ts`

Было:

```ts
        cheaper:
          'Standard Room / 2+1(0-9,99)No E-Bed, RO — 2 349 USD: ребёнок без отдельной кровати',
        list_line:
          '👪 у ребёнка своё спальное место · дешевле без отдельной кровати ребёнку - 2 349 USD',
      },
      null,
    ]);
    // The customer's list has the line under the room of №1, before its price (stage 9, part 6b).
    expect(result.list!.text).toContain(
      '\n👪 у ребёнка своё спальное место · дешевле без отдельной кровати ребёнку - 2 349 USD\n2 497 USD\n',
    );
    const description = toolsFinding(resultsOf([])).definitions.find(
      (definition) => definition.name === 'search_tours',
    )!.description;
    expect(description).toContain('room_choice — ');
    expect(description).toContain('list_line — ');
```

Стало:

```ts
        cheaper:
          'Standard Room / 2+1(0-9,99)No E-Bed, RO — 2 349 USD: ребёнок без отдельной кровати',
        // Stage 10, part 65: no line of the list — whether to ask of the bed, by the cheaper.
        cheaper_without_child_bed: true,
      },
      null,
    ]);
    // The customer's list says nothing of the choice (stage 10, part 65).
    expect(result.list!.text).not.toContain('👪');
    expect(result.list!.text).not.toContain('дешевле');
    const description = toolsFinding(resultsOf([])).definitions.find(
      (definition) => definition.name === 'search_tours',
    )!.description;
    expect(description).toContain('room_choice — ');
    expect(description).not.toContain('list_line');
    expect(description).toContain('cheaper_without_child_bed: true — у выбранного варианта ребёнку своё место, а в cheaper ребёнок без');
```

#### Правка `apps/api/src/ai/ai-tools.spec.ts`

Было:

```ts
  const linesOf = (output: Record<string, unknown>) =>
    (output['offers'] as { room_choice: { list_line: string | null } }[]).map(
      (offer) => offer.room_choice.list_line,
    );

  it('keeps the first list of Instagram when the one written again with the links lacks a line the model was told (stage 9, part 6b)', async () => {
    const { results } = familyHotels();
    const links = {
      linkFor: unused,
      pendingSearches: () => Promise.resolve([{ supplierId: 'kompas', externalId: '1' }]),
      linksFor: (offers: readonly { id: string }[]) =>
        Promise.resolve(
          new Map(
            offers.map((offer) => [
              offer.id,
              {
                hotel: `https://www.booking.com/hotel/cn/${'h'.repeat(10)}-${offer.id}.html`,
                tour: null,
              },
            ]),
          ),
        ),
    };
    const linkSearch = { run: () => Promise.resolve({ outcome: 'found:booking' }) };

    const result = await toolsFinding(results, { links, linkSearch }).call('search_tours', search, {
      ...context,
      channel: 'instagram',
    });

    // The model was told the lines the list has; the list written again would lose one: it is not sent.
    expect(linesOf(result.output).some((line) => line !== null)).toBe(true);
    await result.list!.refresh!.done;
    expect(await result.list!.refresh!.list()).toBeNull();
  });

  it("tells the model of a list not sent again the lines it has, as it went: Instagram's lacks some (stage 9, part 6b)", async () => {
    const { many, results } = familyHotels();
    const first = await toolsFinding(results).call('search_tours', search, {
      ...context,
      channel: 'instagram',
    });
    const before = many.map((offer, at) => ({ ...shownOf(offer, at), id: offer.id }));

    const same = await toolsFinding(results, { before }).call('search_tours', search, {
      ...context,
      channel: 'instagram',
    });

    expect(same.output).toMatchObject({ list_unchanged: true });
    expect(linesOf(first.output).includes(null)).toBe(true);
    expect(linesOf(same.output)).toEqual(linesOf(first.output));
  });
```

Стало:

```ts
  it('sends the list of Instagram written again with the links: no line of a family’s choice to lose (stage 10, part 65)', async () => {
    const { results } = familyHotels();
    const links = {
      linkFor: unused,
      pendingSearches: () => Promise.resolve([{ supplierId: 'kompas', externalId: '1' }]),
      linksFor: (offers: readonly { id: string }[]) =>
        Promise.resolve(
          new Map(
            offers.map((offer) => [
              offer.id,
              {
                hotel: `https://www.booking.com/hotel/cn/${'h'.repeat(10)}-${offer.id}.html`,
                tour: null,
              },
            ]),
          ),
        ),
    };
    const linkSearch = { run: () => Promise.resolve({ outcome: 'found:booking' }) };

    const result = await toolsFinding(results, { links, linkSearch }).call('search_tours', search, {
      ...context,
      channel: 'instagram',
    });

    const offers = result.output['offers'] as { room_choice: Record<string, unknown> }[];
    expect(offers.every((offer) => !('list_line' in offer.room_choice))).toBe(true);
    expect(result.list!.text).not.toContain('👪');
    await result.list!.refresh!.done;
    const again = await result.list!.refresh!.list();
    expect(again).not.toBeNull();
    expect(again!.text).toContain('https://www.booking.com/hotel/cn/');
  });
```

#### Правка `apps/api/src/ai/ai-context.spec.ts`

Было:

```ts
    // A family's list says why a variant suits it (stage 9, part 6b): the model does not repeat it.
    expect(AI_RULES).toContain('не повторяй эту строку дословно и не противоречь ей');
    expect(AI_RULES).toContain('Строки нет (list_line null), а cheaper есть');
```

Стало:

```ts
    // Stage 10, part 65: the list says nothing of a family's choice; the model names the cheaper
    // variant when asked, and adds nothing the list left out.
    expect(AI_RULES).not.toContain('list_line');
    expect(AI_RULES).toContain('Более дешёвый вариант сам не называй и не предлагай');
    expect(AI_RULES).toContain(
      'Время вылета, линию пляжа, что входит в тур и более дешёвый вариант номера в списке клиента не пишутся',
    );
```

#### Правка `apps/api/src/ai/ai-context.spec.ts`

Было:

```ts
    expect(AI_RULES).toContain('нужна ли ребёнку отдельная кровать или подойдёт вариант без неё');
```

Стало:

```ts
    expect(AI_RULES).toContain('нужна ли ребёнку отдельная кровать или подойдёт вариант без неё');
    // Stage 10, part 65: by the data of the choice, not by a line of the list.
    expect(AI_RULES).toContain('Если у варианта списка есть room_choice.cheaper_without_child_bed');
```

#### Правка `apps/api/src/ai/hotel-facts-for-ai.spec.ts`

Было:

```ts
import {
  beachesOf,
  factsForAi,
  saidByBooking,
  withBookingBeach,
  withoutBooking,
} from './hotel-facts-for-ai.js';
```

Стало:

```ts
import { beachesOf, factsForAi, saidByBooking, withoutBooking } from './hotel-facts-for-ai.js';
```

#### Правка `apps/api/src/ai/hotel-facts-for-ai.spec.ts`

Было:

```ts
  it('puts the beach of Booking.com over the agency’s line of a list: on the beach — the first line, else none', () => {
```

Стало:

```ts
  it('reads the beach of Booking.com of the offers that have it (the list writes no line of it since stage 10, part 65)', () => {
```

#### Правка `apps/api/src/ai/hotel-facts-for-ai.spec.ts`

Было:

```ts
    expect(withBookingBeach({ b: 1, c: 2, d: 3 }, beaches)).toEqual({ a: 1, c: 2, d: 3 });
  });
```

Стало:

```ts
  });
```

Применение: `STEP=1 node $T/apply-plan.mjs $P 1 .` (только правки шага 1).

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/src/ai/offer-list.spec.ts apps/api/src/ai/offer-list-kyrgyz.spec.ts apps/api/src/ai/ai-tools.spec.ts apps/api/src/ai/ai-context.spec.ts apps/api/src/ai/hotel-facts-for-ai.spec.ts
```

Вывод (настоящий, до кода):

```
 Test Files  4 failed | 1 passed (5)
      Tests  10 failed | 128 passed (138)
```

Падают: `ai-context.spec.ts` ×2 (в правилах ещё `list_line`, нового правила о списке нет); `offer-list.spec.ts` ×3 (🕐 в списке отелей; под Harman и Sheraton лишние строки «🕐 вылет 06.01 в 19:10» и «✅ входит: …»; в Instagram «📅 06.01, вылет 19:10, 7 ночей» и ✅); `offer-list-kyrgyz.spec.ts` ×1; `ai-tools.spec.ts` ×4 (🏖 в списке ×2, `list_line` в `room_choice`, список после ссылок).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
import {
  type DirectionName,
  type OfferChoice,
  parseDirectionNames,
  parseMealWords,
  SETTINGS,
} from '@amin/contracts';
```

Стало:

```ts
import { type DirectionName, parseDirectionNames, parseMealWords, SETTINGS } from '@amin/contracts';
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
import { addDays } from '../search/search-plan.js';
import { OWN_BED_FROM_AGE } from '../search/suitable-variant.js';
```

Стало:

```ts
import { addDays } from '../search/search-plan.js';
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  type ChoiceWords,
  type FamilyRoom,
  KY_LIST_WORDS,
```

Стало:

```ts
  type ChoiceWords,
  KY_LIST_WORDS,
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  /**
   * The variant of each hotel chosen for a family (stage 9, part 6b), by the id of the offer, as
   * `SearchResults.choices`: the list says under its room why it suits and the cheaper variant
   * of the hotel (choiceLine); none — no line.
   */
  choices?: Readonly<Record<string, OfferChoice>>;
  /**
   * The line of the beach of the hotel of each offer (stage 10, part 7: the agency's list), by the
   * id of the offer: «🏖 1-я линия» or «🏖 2-я линия» under its room (beachLineText); none — none.
   */
  beachLines?: Readonly<Record<string, number>>;
```

Стало:

```ts
  /*
   * Stage 10, part 65 (the manager's marks of 08.12.2026: «надо убрать те строчки кот. я
   * отметила»): no line of a family's choice and of the beach under a hotel — the inputs
   * `choices` (stage 9, part 6b) and `beachLines` (stage 10, part 7) are gone; the model reads
   * them in the answer of its tool.
   */
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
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
      // The first or the second line of the beach (stage 10, part 7).
      const beach = words.beach(input.beachLines?.[offer.id]);
      if (beach !== null) lines.push(beach);
```

Стало:

```ts
      // The child without a bed of its own (stage 10, part 42). Stage 10, part 65: no line of a
      // family's choice («👪 семейный номер · дешевле …») and of the beach under a hotel.
      const bed =
        parts === undefined ? bedLine(offer, raws[at]!.placement, alike, texts, words) : null;
      if (bed !== null) lines.push(bed);
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
    // The time of the flight there, when the data of the tour has it (stage 9, part 3).
    // Not of a scheduled flight (stage 10, part 32a): the supplier's flight is a stand-in.
    const time = isRegularOffer(offer.raw) ? undefined : raws[at]!.departureTimes?.[0];
    if (time !== undefined) lines.push(`🕐 ${words.flightAt(shortDayOf(offer.checkIn), time)}`);
```

Стало:

```ts
    // The time of the flight there, when the data of the tour has it (stage 9, part 3) — under a
    // variant of one hotel only since stage 10, part 65 (the manager struck it under a hotel).
    // Not of a scheduled flight (stage 10, part 32a): the supplier's flight is a stand-in.
    const time =
      input.kind !== 'variants' || isRegularOffer(offer.raw)
        ? undefined
        : raws[at]!.departureTimes?.[0];
    if (time !== undefined) lines.push(`🕐 ${words.flightAt(shortDayOf(offer.checkIn), time)}`);
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
    // What its tour includes, when the offers differ in it (stage 10, part 32a).
    const own = allInclude === undefined ? input.includes?.[offer.id] : undefined;
    if (own !== undefined) lines.push(words.includes(own));
```

Стало:

```ts
    // What its tour includes, when the offers differ in it (stage 10, part 32a) — under a variant
    // of one hotel only since stage 10, part 65: under a hotel the manager struck it; the block of
    // the head, when every offer includes the same, stays.
    const own =
      allInclude === undefined && input.kind === 'variants'
        ? input.includes?.[offer.id]
        : undefined;
    if (own !== undefined) lines.push(words.includes(own));
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
/**
 * The list of hotels of Instagram (stage 9, part 3; the audit of 2026-11-13: a list of 2 600
 * characters went in six parts, and the channel's limit stopped it at the third): the head — where
 * to, from where, the party, the airline of all and what all include (stage 10, part 33); each
 * hotel a block, a fact a line with its mark
 * (stage 10, part 32b: the draft of the task of 25.11 — «№1 Name 4★», «📍 resort», «📅 date, the
 * time of the flight, nights», «🍽 meal, room», its own airline, the landing, the beach, a family's
 * choice, what it includes, on request, «💰 price», «🔗 link»; no rating since stage 10, part 35a);
 * the last block — the
 * line of the prices (stage 10, part 55: no question — the list goes first, the reply's text after
 * it asks). The parts
 * cut between the blocks only; when three parts cannot hold them all, the last places go — the
 * dearest, the list being by price — and `count` says how many are listed. An offer chosen for a
 * family has the line of its choice (choiceLine; stage 9, part 6b): the first hotels keep theirs
 * while three parts hold every hotel they hold without the lines.
 */
```

Стало:

```ts
/**
 * The list of hotels of Instagram (stage 9, part 3; the audit of 2026-11-13: a list of 2 600
 * characters went in six parts, and the channel's limit stopped it at the third): the head — where
 * to, from where, the party, the airline of all and what all include (stage 10, part 33); each
 * hotel a block, a fact a line with its mark
 * (stage 10, part 32b: the draft of the task of 25.11 — «№1 Name 4★», «📍 resort», «📅 date,
 * nights», «🍽 meal, room», its own airline, the landing, on request, «💰 price», «🔗 link»; no
 * rating since stage 10, part 35a; no time of the flight, beach, family's choice or «✅» since
 * stage 10, part 65 — the manager's marks of 08.12.2026); the last block — the
 * line of the prices (stage 10, part 55: no question — the list goes first, the reply's text after
 * it asks). The parts
 * cut between the blocks only; when three parts cannot hold them all, the last places go — the
 * dearest, the list being by price — and `count` says how many are listed.
 */
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  const blockOf = (offer: ListedOffer, withChoice: boolean): string => {
    const stars = offer.stars === null ? '' : ` ${offer.stars}★`;
    const resort = plain(offer.resortName);
    const room = roomForAi(offer.room);
    const link = customerLink(input.links.get(offer.id));
    const choice = withChoice ? input.choices?.[offer.id] : undefined;
    const told =
      choice === undefined ? null : choiceLine(offer, choice, texts.ownBedFrom, words.choice);
    const beach = words.beach(input.beachLines?.[offer.id]);
```

Стало:

```ts
  const blockOf = (offer: ListedOffer): string => {
    const stars = offer.stars === null ? '' : ` ${offer.stars}★`;
    const resort = plain(offer.resortName);
    const room = roomForAi(offer.room);
    const link = customerLink(input.links.get(offer.id));
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
    // What its tour includes, when the hotels differ in it (stage 10, part 32a).
    const included = allInclude === undefined ? input.includes?.[offer.id] : undefined;
    // The price with the required extras (stage 10, part 41).
    const charges = input.charges?.[offer.id];
    const total = chargedTotal(offer, charges);
    return [
      `${offerLabel(offer.index)} ${hotelNameForAi(offer.hotelName)}${stars}`,
      ...(resort === '' ? [] : [`${PLACE_MARK} ${resortWords(resort, texts)}`]),
      `${DATE_MARK} ${[
        shortDayOf(offer.checkIn),
        ...timeWords(offer, words),
        words.nights(offer.nights),
      ].join(', ')}`,
      ...(stay.length === 0 ? [] : [`${MEAL_MARK} ${stay.join(', ')}`]),
      ...(parts === undefined ? [] : parts.map(partLine)),
      ...(flightOf === '' ? [] : [`✈️ ${flightOf}`]),
      // Where the tour lands (stage 10, part 17), the beach, a family's choice (stage 9, part 6b).
      ...(arrival === undefined ? [] : [arrivalLineText(arrival)]),
      ...(beach === null ? [] : [beach]),
      ...(told === null ? [] : [told]),
      ...(included === undefined ? [] : [words.includes(included)]),
```

Стало:

```ts
    // The price with the required extras (stage 10, part 41).
    const charges = input.charges?.[offer.id];
    const total = chargedTotal(offer, charges);
    return [
      `${offerLabel(offer.index)} ${hotelNameForAi(offer.hotelName)}${stars}`,
      ...(resort === '' ? [] : [`${PLACE_MARK} ${resortWords(resort, texts)}`]),
      // Stage 10, part 65: the date and the nights, no time of the flight.
      `${DATE_MARK} ${[shortDayOf(offer.checkIn), words.nights(offer.nights)].join(', ')}`,
      ...(stay.length === 0 ? [] : [`${MEAL_MARK} ${stay.join(', ')}`]),
      ...(parts === undefined ? [] : parts.map(partLine)),
      ...(flightOf === '' ? [] : [`✈️ ${flightOf}`]),
      // Where the tour lands (stage 10, part 17).
      ...(arrival === undefined ? [] : [arrivalLineText(arrival)]),
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  const listed = fitHotels(
    head,
    offers.map((offer) => blockOf(offer, false)),
    tail,
  );
  if (input.choices === undefined) return { kind: input.kind, ...listed };
  // The lines of a family's choice where three parts hold them (stage 9, part 6b): the first hotels
  // keep theirs, the last lose them first, and no hotel listed without them goes for them.
  for (let kept = offers.length; kept >= 1; kept -= 1) {
    const fitted = fitHotels(
      head,
      offers.map((offer, at) => blockOf(offer, at < kept)),
      tail,
    );
    if (fitted.count >= listed.count) return { kind: input.kind, ...fitted };
  }
  return { kind: input.kind, ...listed };
```

Стало:

```ts
  return {
    kind: input.kind,
    ...fitHotels(
      head,
      offers.map((offer) => blockOf(offer)),
      tail,
    ),
  };
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
/** The mark of the line of the beach under an offer (stage 10, part 7). */
const BEACH_MARK = '🏖';

/**
 * The line under an offer of a hotel of the first or the second line of the beach (stage 10, part
 * 7: the agency's list; the code writes it, not the model): «🏖 1-я линия»; null — the third and
 * farther, or not known.
 */
export function beachLineText(line: number | undefined): string | null {
  return line === 1 || line === 2 ? `${BEACH_MARK} ${line}-я линия` : null;
}

/** The mark of the line of the city a tour lands in, away from its hotel (stage 10, part 17). */
```

Стало:

```ts
/** The mark of the line of the city a tour lands in, away from its hotel (stage 10, part 17). */
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
/** The mark of the line under an offer chosen for a family (stage 9, part 6b). */
const CHOICE_MARK = '👪';
/** What the cheapest variant of the hotel lacks, as the customer reads it after «дешевле». */
const CHEAPER_WORDS: Record<OfferChoice['why'][number], string> = {
  child_bed: 'без отдельной кровати ребёнку',
  family_room: 'в обычном номере',
  meal: 'без питания',
};

/**
 * What a room chosen for a family is, by its supplier's name (stage 9, part 6b): «семейный номер»
 * only of a room named so (the final review of part 6), a villa, a suite (not a junior one),
 * connecting rooms; null — a room of two or three bedrooms or beds, a junior suite: its name in the
 * line tells.
 */
function familyRoomKind(room: string): FamilyRoom | null {
  if (/family|семейн/iu.test(room)) return 'family';
  if (/villa|вилла/iu.test(room)) return 'villa';
  // A junior suite is a half-suite: «люкс» would promise more than the supplier writes.
  if (/junior|полулюкс/iu.test(room)) return null;
  if (/suite|люкс/iu.test(room)) return 'suite';
  if (/connect/iu.test(room)) return 'connecting';
  return null;
}

/** The words of the line of a family's choice in Russian: the line of before stage 10, part 37b. */
const RU_CHOICE_WORDS: ChoiceWords = {
  rooms: { family: 'семейный номер', villa: 'вилла', suite: 'люкс', connecting: 'смежные номера' },
  bed: (each) => `у ${each ? 'каждого ребёнка' : 'ребёнка'} своё спальное место`,
  shared: (each) => (each ? 'дети без отдельной кровати' : 'ребёнок без отдельной кровати'),
  lacks: CHEAPER_WORDS,
  other: 'другой вариант этого отеля',
  cheaper: (what, price) => `дешевле ${what} - ${price}`,
};

/**
 * One adult and a child have the two places of a room for two — perhaps one double bed (`DBL`,
 * `DELUXE (DOUBLE BED)`): a bed of the child's own is not written, to the customer or the model
 * (the review of part 6b).
 */
export const twoInRoom = (party: Pick<ListedOffer, 'adults' | 'childrenAges'>): boolean =>
  party.adults + party.childrenAges.length <= 2;

/**
 * The line under the room of an offer chosen for a family (stage 9, part 6b: told to the model by
 * a rule in part 6, it was said about every other time): «👪 у ребёнка своё спальное место ·
 * дешевле без отдельной кровати ребёнку — 1 163 USD». What suits — a bed of each child's own when
 * the supplier writes one (not for one adult and a child: the two places of a room for two;
 * `unknown` is neither promised nor said to be missing: the model tells the manager checks it), a
 * family room by its name; then the cheapest variant of the hotel, with its price as the line's
 * and what it lacks (a bed only when the chosen has one), when it is cheaper in the same currency.
 * Nothing is written when only the kind of the room would be: the room is named in the line
 * above. What does not suit (`minuses`) is the model's to tell when asked. Null — nothing to say.
 */
export function choiceLine(
  offer: Pick<ListedOffer, 'room' | 'price' | 'currency' | 'adults' | 'childrenAges'>,
  choice: OfferChoice,
  ownBedFrom = OWN_BED_FROM_AGE,
  words: ChoiceWords = RU_CHOICE_WORDS,
): string | null {
  const suits: string[] = [];
  const kind = choice.familyRoom === true ? familyRoomKind(offer.room) : null;
  const room = kind === null ? null : words.rooms[kind];
  if (room !== null) suits.push(room);
  if (choice.childBed === 'yes' && !twoInRoom(offer)) {
    const beds = offer.childrenAges.filter((age) => age >= ownBedFrom).length;
    suits.push(words.bed(beds > 1));
  }
  const said = suits.length === 0 ? [] : [suits.join(', ')];
  const cheaper = choice.cheaper;
  if (cheaper !== null && cheaper.currency === offer.currency && cheaper.price < offer.price) {
    const lacks = choice.why
      .filter((reason) => reason !== 'child_bed' || choice.childBed === 'yes')
      .map((reason) => words.lacks[reason]);
    const what = lacks.length === 0 ? words.other : lacks.join(', ');
    said.push(words.cheaper(what, formatMoney(cheaper.price, cheaper.currency)));
  }
  // The kind of the room alone, with nothing cheaper, repeats the room named in the line above.
  const onlyRoom = room !== null && suits.length === 1 && said.length === 1;
  return said.length === 0 || onlyRoom ? null : `${CHOICE_MARK} ${said.join(' · ')}`;
}

/**
 * The line of `choice` under `offer` when the list the customer got has it (stage 9, part 6b):
 * Instagram's may leave it out. Null — not there, or nothing to say.
 */
export function listedChoiceLine(
  list: Pick<ReplyList, 'text'>,
  offer: Pick<ListedOffer, 'index' | 'room' | 'price' | 'currency' | 'adults' | 'childrenAges'>,
  choice: OfferChoice,
  texts: ListTexts = DEFAULT_LIST_TEXTS,
  language?: ListLanguage | null,
): string | null {
  const line = choiceLine(offer, choice, texts.ownBedFrom, listWordsOf(language).choice);
  if (line === null) return null;
  const label = `${offerLabel(offer.index)} `;
  const block = list.text.split('\n\n').find((one) => one.startsWith(label));
  return block?.split('\n').includes(line) === true ? line : null;
}
```

Стало:

```ts
/** The mark of the line of how the children sleep under an offer (stage 9, part 6b; part 42). */
const CHOICE_MARK = '👪';

/*
 * Stage 10, part 65 (the manager's marks of 08.12.2026): the line of a family's choice under a
 * hotel («👪 семейный номер · дешевле в обычном номере - …», choiceLine of stage 9, part 6b) and
 * the line the model was told of it (listedChoiceLine) are gone; the model reads the choice in
 * `room_choice` of its tool.
 */

/** How the children sleep in Russian (stage 10, part 42): the words of before part 37b. */
const RU_CHOICE_WORDS: ChoiceWords = {
  bed: (each) => `у ${each ? 'каждого ребёнка' : 'ребёнка'} своё спальное место`,
  shared: (each) => (each ? 'дети без отдельной кровати' : 'ребёнок без отдельной кровати'),
};

/**
 * One adult and a child have the two places of a room for two — perhaps one double bed (`DBL`,
 * `DELUXE (DOUBLE BED)`): a bed of the child's own is not written, to the customer or the model
 * (the review of part 6b).
 */
export const twoInRoom = (party: Pick<ListedOffer, 'adults' | 'childrenAges'>): boolean =>
  party.adults + party.childrenAges.length <= 2;
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  onRequestAll: ON_REQUEST_ALL_LINE,
  beach: beachLineText,
```

Стало:

```ts
  onRequestAll: ON_REQUEST_ALL_LINE,
```

#### Правка `apps/api/src/ai/list-words.ts`

Было:

```ts
import type { OfferChoice } from '@amin/contracts';
import type { FlightKind } from '../search/flight-kind.js';
```

Стало:

```ts
import type { FlightKind } from '../search/flight-kind.js';
```

#### Правка `apps/api/src/ai/list-words.ts`

Было:

```ts
/** What a room chosen for a family is, by its supplier's name (offer-list: familyRoomKind). */
export type FamilyRoom = 'family' | 'villa' | 'suite' | 'connecting';

/** The words of the line under an offer chosen for a family (offer-list: choiceLine). */
export interface ChoiceWords {
  /** The kind of the room: «семейный номер». */
  rooms: Readonly<Record<FamilyRoom, string>>;
  /** «у ребёнка своё спальное место»; `each` — of more than one child. */
  bed(each: boolean): string;
  /** «ребёнок без отдельной кровати» (stage 10, part 42); `each` — of more than one child. */
  shared(each: boolean): string;
  /** What the cheapest variant of the hotel lacks, by the reason: «без питания». */
  lacks: Readonly<Record<OfferChoice['why'][number], string>>;
  /** The cheapest variant lacks nothing told: «другой вариант этого отеля». */
  other: string;
  /** «дешевле без питания - 4 051 USD». */
  cheaper(what: string, price: string): string;
}
```

Стало:

```ts
/**
 * How the children of a room sleep (stage 10, part 42: offer-list — bedWords, sharedWords). Stage
 * 10, part 65: the words of the line of a family's choice (the kind of the room, what the cheaper
 * variant lacks) are gone with the line.
 */
export interface ChoiceWords {
  /** «у ребёнка своё спальное место»; `each` — of more than one child. */
  bed(each: boolean): string;
  /** «ребёнок без отдельной кровати» (stage 10, part 42); `each` — of more than one child. */
  shared(each: boolean): string;
}
```

#### Правка `apps/api/src/ai/list-words.ts`

Было:

```ts
  /** «🏖 1-я линия»; null — the third and farther, or not known. */
  beach(line: number | undefined): string | null;
  /** «вылет 12.01 в 01:40». */
```

Стало:

```ts
  /** «вылет 12.01 в 01:40» — under a variant of one hotel (stage 10, part 65). */
```

#### Правка `apps/api/src/ai/list-words.ts`

Было:

```ts
  /** The words of the line of a family's choice. */
  choice: ChoiceWords;
```

Стало:

```ts
  /** How the children of a room sleep (stage 10, part 42). */
  choice: ChoiceWords;
```

#### Правка `apps/api/src/ai/list-words.ts`

Было:

```ts
/** The words of the line of a family's choice in Kyrgyz. */
const KY_CHOICE_WORDS: ChoiceWords = {
  rooms: {
    family: 'үй-бүлөлүк номер',
    villa: 'вилла',
    suite: 'люкс',
    connecting: 'бири-бирине кошулган номерлер',
  },
  bed: (each) => (each ? 'ар бир балага өзүнчө уктоочу орун' : 'балага өзүнчө уктоочу орун'),
  shared: (each) => (each ? 'балдарга өзүнчө керебет жок' : 'балага өзүнчө керебет жок'),
  lacks: {
    child_bed: 'балага өзүнчө керебетсиз',
    family_room: 'жөнөкөй номерде',
    meal: 'тамаксыз',
  },
  other: 'ушул отелдин башка варианты',
  cheaper: (what, price) => `арзаныраак: ${what} - ${price}`,
};
```

Стало:

```ts
/** How the children of a room sleep in Kyrgyz (stage 10, part 42). */
const KY_CHOICE_WORDS: ChoiceWords = {
  bed: (each) => (each ? 'ар бир балага өзүнчө уктоочу орун' : 'балага өзүнчө уктоочу орун'),
  shared: (each) => (each ? 'балдарга өзүнчө керебет жок' : 'балага өзүнчө керебет жок'),
};
```

#### Правка `apps/api/src/ai/list-words.ts`

Было:

```ts
  onRequestAll: '🏨 отелдер запрос боюнча - орун барын менеджер тактап берет',
  beach: (line) => (line === 1 || line === 2 ? `🏖 ${line}-линия` : null),
```

Стало:

```ts
  onRequestAll: '🏨 отелдер запрос боюнча - орун барын менеджер тактап берет',
```

#### Правка `apps/api/src/ai/hotel-facts-for-ai.ts`

Было:

```ts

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

```

Стало:

```ts
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  saidByBooking,
  withBookingBeach,
  withoutBooking,
```

Стало:

```ts
  saidByBooking,
  withoutBooking,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  type ListTexts,
  listedChoiceLine,
  listTextsOf,
```

Стало:

```ts
  type ListTexts,
  listTextsOf,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
/** What the model reads of the variant of a hotel chosen for a family (stage 9, parts 6 and 6b). */
interface ChoiceForAi {
  suits: string[];
  minuses: string[];
  cheaper: string | null;
  list_line: string | null;
}
/**
 * The variant of a hotel chosen for a family as the model reads it (stage 9, part 6): what suits
 * the party, what does not, and the cheapest variant of the hotel — its room, placement, meal and
 * price, as the list writes them, and what it lacks; the line the customer's list has under it
 * (`line`, part 6b; null — none there); null — the hotel was not studied.
 */
function choiceForAi(
  choice: OfferChoice | undefined,
  line: string | null,
  party: Pick<ShownOffer, 'adults' | 'childrenAges'>,
): ChoiceForAi | null {
  if (choice === undefined) return null;
  const suits: string[] = [];
  // One adult and a child: the two places of a room for two, as the list says (not promised).
  if (choice.childBed === 'yes' && !twoInRoom(party)) suits.push(CHOICE_SUITS.childBed);
  if (choice.familyRoom === true) suits.push(CHOICE_SUITS.familyRoom);
  if (choice.why.includes('meal')) suits.push(CHOICE_SUITS.meal);
  const cheaper = choice.cheaper;
  let told: string | null = null;
  if (cheaper !== null) {
    const placed = placementForAi(cheaper.placement);
    const kgs = formatKgs(cheaper.priceKgs);
    const room = `${roomForAi(cheaper.room)}${placed === null ? '' : ` / ${placed}`}`;
    const price = `${formatMoney(cheaper.price, cheaper.currency)}${kgs === null ? '' : ` (${kgs})`}`;
    const lacks = choice.why.map((reason) => CHEAPER_LACKS[reason]).join(', ');
    told = `${room}, ${supplierCase(plain(cheaper.meal, 40))} — ${price}: ${lacks}`;
  }
  return {
    suits,
    minuses: choice.minuses.map((minus) => CHOICE_MINUSES[minus]),
    cheaper: told,
    list_line: line,
  };
}
```

Стало:

```ts
/** What the model reads of the variant of a hotel chosen for a family (stage 9, parts 6 and 6b). */
interface ChoiceForAi {
  suits: string[];
  minuses: string[];
  cheaper: string | null;
  /**
   * The cheaper variant of the hotel leaves a child without a bed of its own (stage 10, part 65:
   * instead of the line of the list): the rules ask the bed after the list by it.
   */
  cheaper_without_child_bed?: true;
}
/**
 * The variant of a hotel chosen for a family as the model reads it (stage 9, part 6): what suits
 * the party, what does not, and the cheapest variant of the hotel — its room, placement, meal and
 * price, as the list writes them, and what it lacks; null — the hotel was not studied. The
 * customer's list says none of it (stage 10, part 65).
 */
function choiceForAi(
  choice: OfferChoice | undefined,
  party: Pick<ShownOffer, 'adults' | 'childrenAges'>,
): ChoiceForAi | null {
  if (choice === undefined) return null;
  const suits: string[] = [];
  // One adult and a child: the two places of a room for two, as the list says (not promised).
  if (choice.childBed === 'yes' && !twoInRoom(party)) suits.push(CHOICE_SUITS.childBed);
  if (choice.familyRoom === true) suits.push(CHOICE_SUITS.familyRoom);
  if (choice.why.includes('meal')) suits.push(CHOICE_SUITS.meal);
  const cheaper = choice.cheaper;
  let told: string | null = null;
  if (cheaper !== null) {
    const placed = placementForAi(cheaper.placement);
    const kgs = formatKgs(cheaper.priceKgs);
    const room = `${roomForAi(cheaper.room)}${placed === null ? '' : ` / ${placed}`}`;
    const price = `${formatMoney(cheaper.price, cheaper.currency)}${kgs === null ? '' : ` (${kgs})`}`;
    const lacks = choice.why.map((reason) => CHEAPER_LACKS[reason]).join(', ');
    told = `${room}, ${supplierCase(plain(cheaper.meal, 40))} — ${price}: ${lacks}`;
  }
  return {
    suits,
    minuses: choice.minuses.map((minus) => CHOICE_MINUSES[minus]),
    cheaper: told,
    ...(told !== null && choice.why.includes('child_bed') && choice.childBed === 'yes'
      ? { cheaper_without_child_bed: true as const }
      : {}),
  };
}
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
 * confirmed at once; `room_choice` without the line of the list (there is no list yet).
```

Стало:

```ts
 * confirmed at once; `room_choice` as of an offer of a list.
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  const choice = choiceForAi(data.choice, null, offer);
```

Стало:

```ts
  const choice = choiceForAi(data.choice, offer);
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    room_choice:
      choice === null
        ? null
        : { suits: choice.suits, minuses: choice.minuses, cheaper: choice.cheaper },
```

Стало:

```ts
    room_choice: choice,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
          // The model was told the lines of a family's choice that this list has (stage 9, part
          // 6b): a list that loses one of them (Instagram's longer links) is not sent, the first
          // stays as it was.
          const lost =
            again !== null &&
            listed.some((offer) => {
              const choice = input.choices?.[offer.id];
              return (
                choice !== undefined &&
                listedChoiceLine(list, offer, choice, input.texts, input.language) !== null &&
                listedChoiceLine(again, offer, choice, input.texts, input.language) === null
              );
            });
          return lost ? null : again;
```

Стало:

```ts
          // Stage 10, part 65: no line of a family's choice the list could lose — sent as written.
          return again;
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    // The line of the beach of the agency's hotels (stage 10, part 7): the list writes 1 and 2.
    const beachLines: Record<string, number> = {};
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

Стало:

```ts
    // The line of the beach of the agency's hotels (stage 10, part 7): the model's, the list writes
    // none since stage 10, part 65.
    const beachLines: Record<string, number> = {};
    for (const offer of listed) {
      const line = data.beachLines?.[source(offer)];
      if (line !== undefined) beachLines[offer.id] = line;
    }
    // The beach of Booking.com before the agency's line (stage 10, part 52): the model gets
    // beachfront and beach_distance.
    const beaches = beachesOf(
      listed.map((offer) => offer.id),
      (await this.links.factsFor?.(listed)) ?? new Map(),
    );
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      links: linksOf(offers),
      // Why each variant suits a family, under its room (stage 9, part 6b).
      ...(Object.keys(choices).length === 0 ? {} : { choices }),
      ...(Object.keys(listLines).length === 0 ? {} : { beachLines: listLines }),
```

Стало:

```ts
      links: linksOf(offers),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    const inList = cut ? listed.filter((offer) => offer.index <= list.count) : listed;
    // The line under an offer chosen for a family that the customer has (stage 9, part 6b):
    // in the list sent now, or in the same list sent before; Instagram's may leave it out.
    // The same list sent before is read as it went: Instagram's may lack a line.
    const shownList = list ?? built;
    const choiceLineOf = (offer: ShownOffer): string | null => {
      const choice = choices[offer.id];
      if (choice === undefined) return null;
      return shownList === null
        ? null
        : listedChoiceLine(shownList, offer, choice, listInput.texts, listInput.language);
    };
```

Стало:

```ts
    const inList = cut ? listed.filter((offer) => offer.index <= list.count) : listed;
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
          // The variant of the hotel chosen for a family (stage 9, part 6), and the line the
          // customer's list has under it (part 6b).
          room_choice: choiceForAi(choices[offer.id], choiceLineOf(offer), offer),
```

Стало:

```ts
          // The variant of the hotel chosen for a family (stage 9, part 6); the customer's list
          // says nothing of it (stage 10, part 65).
          room_choice: choiceForAi(choices[offer.id], offer),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
list_line — строка под этим вариантом в списке клиента (чем он подходит и более дешёвый вариант с ценой), null — такой строки нет: как говорить о них
```

Стало:

```ts
cheaper_without_child_bed: true — у выбранного варианта ребёнку своё место, а в cheaper ребёнок без отдельной кровати. В списке клиента ничего из room_choice нет: как говорить о них
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
- Совет к подборке: один-два варианта, у каждого — причина из полей именно этого варианта (agency_advice, why, room_choice, meal, stars, departure_time, block_package, flight_kind, beachfront, beach_distance, beach_line, hotel_places, flight_seats; у кандидатов — и instant_confirmation), связанная с тем, что сказал клиент: дети и их возраст, бюджет, даты, пожелания. Например, клиент с детьми просит поспокойнее, а в agency_advice «семейный, спокойный» — «этот отель турфирма советует для спокойного отдыха с детьми». Пожеланий нет — назови сильные стороны самого отеля из этих полей; по возрасту не решай за клиента, какой отдых ему нужен. «Самый дешёвый» — единственной причиной, только если клиент просил дешевле или других причин в полях нет. Пляж, тишину, анимацию, детский клуб называй, только если они есть в agency_advice, beachfront, beach_distance, beach_line или в ответах get_offer_details и get_hotel_info. Просят ближе к морю или первую линию — советуй варианты с beachfront: true, у вариантов без beachfront — с beach_line 1; таких нет — так и скажи и назови ближайшие по beach_distance, а его нет — предложи уточнить у менеджера; «на первой линии» — только при beachfront: true или beach_line 1, при beachfront: false называй beach_distance и слово «линия» не говори; расстояний до моря не придумывай.
```

Стало:

```ts
- Совет к подборке: один-два варианта, у каждого — причина из полей именно этого варианта (agency_advice, why, room_choice, meal, stars, departure_time, block_package, flight_kind, beachfront, beach_distance, beach_line, hotel_places, flight_seats; у кандидатов — и instant_confirmation), связанная с тем, что сказал клиент: дети и их возраст, бюджет, даты, пожелания. Например, клиент с детьми просит поспокойнее, а в agency_advice «семейный, спокойный» — «этот отель турфирма советует для спокойного отдыха с детьми». Пожеланий нет — назови сильные стороны самого отеля из этих полей; по возрасту не решай за клиента, какой отдых ему нужен. «Самый дешёвый» — единственной причиной, только если клиент просил дешевле или других причин в полях нет. Пляж, тишину, анимацию, детский клуб называй, только если они есть в agency_advice, beachfront, beach_distance, beach_line или в ответах get_offer_details и get_hotel_info. Просят ближе к морю или первую линию — советуй варианты с beachfront: true, у вариантов без beachfront — с beach_line 1; таких нет — так и скажи и назови ближайшие по beach_distance, а его нет — предложи уточнить у менеджера; «на первой линии» — только при beachfront: true или beach_line 1, при beachfront: false называй beach_distance и слово «линия» не говори; расстояний до моря не придумывай. Время вылета, линию пляжа, что входит в тур и более дешёвый вариант номера в списке клиента не пишутся: в ответе со списком сам их не дописывай — называй, когда клиент спросил или когда это причина совета, связанная с его словами.
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
- У семьи с детьми список клиента уже говорит под вариантом, чем он подходит, и более дешёвый вариант этого отеля с ценой (room_choice.list_line): не повторяй эту строку дословно и не противоречь ей — коротко посоветуй один-два варианта. Строки нет (list_line null), а cheaper есть — назови более дешёвый вариант этого отеля с ценой сам; cheaper нет — называть нечего. Спросит клиент о номере, кровати ребёнку или более дешёвом варианте — объясни по room_choice (suits, minuses, cheaper). Отдельную кровать ребёнку, семейный номер и питание обещай, только если так сказано в ответе инструмента. child_bed варианта или номера в rooms — как спит ребёнок по размещению поставщика: own — у каждого ребёнка своё место, shared — ребёнок без отдельной кровати (так и скажи в ответе со списком), unknown — размещение не говорит. На вопрос о допкровати отвечай по child_bed сразу; «уточнит менеджер» — только при unknown или без поля; что место есть, говори только при own. Если у варианта list_line называет более дешёвый вариант без отдельной кровати ребёнку, последней строкой ответа со списком спроси одним вопросом, нужна ли ребёнку отдельная кровать или подойдёт вариант без неё (он дешевле); такой строки нет или клиент уже ответил в этом диалоге — не спрашивай.
```

Стало:

```ts
- У семьи с детьми room_choice говорит, чем вариант подходит (suits), чем не подходит (minuses), и более дешёвый вариант этого отеля с ценой и тем, чем он хуже (cheaper); в списке клиента этого нет. Более дешёвый вариант сам не называй и не предлагай: называй его по cheaper, когда клиент спрашивает о номере, кровати ребёнку, цене или просит дешевле. Спросит клиент о номере, кровати ребёнку или более дешёвом варианте — объясни по room_choice (suits, minuses, cheaper). Отдельную кровать ребёнку, семейный номер и питание обещай, только если так сказано в ответе инструмента. child_bed варианта или номера в rooms — как спит ребёнок по размещению поставщика: own — у каждого ребёнка своё место, shared — ребёнок без отдельной кровати (так и скажи в ответе со списком), unknown — размещение не говорит. На вопрос о допкровати отвечай по child_bed сразу; «уточнит менеджер» — только при unknown или без поля; что место есть, говори только при own. Если у варианта списка есть room_choice.cheaper_without_child_bed (у выбранного варианта у ребёнка своё место, а в более дешёвом варианте этого отеля — ребёнок без отдельной кровати), последней строкой ответа со списком спроси одним вопросом, нужна ли ребёнку отдельная кровать или подойдёт вариант без неё (он дешевле); такого поля нет или клиент уже ответил в этом диалоге — не спрашивай.
```

Применение: `STEP=3 node $T/apply-plan.mjs $P 1 .`

- [ ] **Step 4: Тесты проходят, типы, линтер**

```bash
pnpm exec vitest run apps/api/src/ai/offer-list.spec.ts apps/api/src/ai/offer-list-kyrgyz.spec.ts apps/api/src/ai/ai-tools.spec.ts apps/api/src/ai/ai-context.spec.ts apps/api/src/ai/hotel-facts-for-ai.spec.ts
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json
pnpm exec vitest run --project 'api (unit)'
```

Вывод после кода по пяти файлам задачи:

```
 Test Files  1 failed | 4 passed (5)
      Tests  1 failed | 137 passed (138)
```

Падал `offer-list-kyrgyz.spec.ts` › «writes the list of Instagram in Kyrgyz blocks…»: в ожидании ещё «📅 26.01, учуу 00:30, 7 түн» — время вылета в строке даты, которое этот план убирает. Тип и весь модуль:

```
src/ai/settings-in-texts.spec.ts(10,3): error TS2305: Module '"./offer-list.js"' has no exported member 'choiceLine'.
 Test Files  9 failed | 271 passed (280)
      Tests  13 failed | 2984 passed (2997)
```

Падали старые ожидания других спецификаций, которые описывали убранные строки: `offer-list-kyrgyz`, `offer-list-instagram` ×2, `offer-list-includes` ×2, `settings-in-texts` ×2 (`choiceLine` и хеш `AI_RULES`), `ai-list-flights`, `ai-model-picks`, `prompt-additions` (длина правил +285 — ровно новые знаки `ai-context.ts`), `eval/ai-eval-beach`, `eval/ai-eval` ×2 (сценарии ru-70, ig-04, ru-95 ждали строку выбора, цену «дешевле» и «🏖 1-я линия» в списке). Ожидания поправлены так (новое поведение то же, что в Step 1; в `settings-in-texts` проверка настройки `search.ownBedFromAge` переехала с `choiceLine` на строку «👪 ребёнок без отдельной кровати» списка; в интеграционном `ai-tools.int-spec.ts` — `cheaper_without_child_bed` вместо `list_line`; в подсказке админки об отелях турфирмы — что линии пляжа в списке нет):

#### Правка `apps/api/src/ai/offer-list-kyrgyz.spec.ts`

Было:

```ts
        [
          '№1 Ramada Phuket Deevana 4★',
          '📍 Пхукет',
          '📅 26.01, учуу 00:30, 7 түн',
          '🍽 эртең мененки тамак, номер Deluxe',
          '💰 2 242 USD',
          '🔗 https://www.booking.com/hotel/th/ramada-phuket-deevana.html',
```

Стало:

```ts
        [
          '№1 Ramada Phuket Deevana 4★',
          '📍 Пхукет',
          '📅 26.01, 7 түн',
          '🍽 эртең мененки тамак, номер Deluxe',
          '💰 2 242 USD',
          '🔗 https://www.booking.com/hotel/th/ramada-phuket-deevana.html',
```

#### Правка `apps/api/src/ai/offer-list-kyrgyz.spec.ts`

Было:

```ts
        [
          '№2 Patong Palm Hotel 4★',
          '📍 Пхукет',
          '📅 26.01, учуу 00:30, 7 түн',
          '🍽 тамак: Soft All, номер Deluxe',
          '💰 2 461 USD',
        ].join('\n'),
```

Стало:

```ts
        [
          '№2 Patong Palm Hotel 4★',
          '📍 Пхукет',
          '📅 26.01, 7 түн',
          '🍽 тамак: Soft All, номер Deluxe',
          '💰 2 461 USD',
        ].join('\n'),
```

#### Правка `apps/api/src/ai/offer-list-instagram.spec.ts`

Было:

```ts
        [
          '№1 Ramada Phuket Deevana 4★',
          '📍 Пхукет',
          '📅 26.01, вылет 00:30, 7 ночей',
          '🍽 питание на базе завтрака, номер Deluxe',
          '💰 2 242 USD',
          '🔗 https://www.booking.com/hotel/th/ramada-phuket-deevana.html',
```

Стало:

```ts
        [
          '№1 Ramada Phuket Deevana 4★',
          '📍 Пхукет',
          '📅 26.01, 7 ночей',
          '🍽 питание на базе завтрака, номер Deluxe',
          '💰 2 242 USD',
          '🔗 https://www.booking.com/hotel/th/ramada-phuket-deevana.html',
```

#### Правка `apps/api/src/ai/offer-list-instagram.spec.ts`

Было:

```ts
        [
          '№2 Patong Palm Hotel 5★',
          '📍 Пхукет',
          '📅 26.01, вылет 00:30, 7 ночей',
          '🍽 питание на базе завтрака, номер Superior',
          '💰 2 461 USD',
          '🔗 https://www.booking.com/hotel/th/patong-palm.html',
```

Стало:

```ts
        [
          '№2 Patong Palm Hotel 5★',
          '📍 Пхукет',
          '📅 26.01, 7 ночей',
          '🍽 питание на базе завтрака, номер Superior',
          '💰 2 461 USD',
          '🔗 https://www.booking.com/hotel/th/patong-palm.html',
```

#### Правка `apps/api/src/ai/offer-list-instagram.spec.ts`

Было:

```ts
    expect(list.count).toBe(2);
  });

  it('writes what a hotel includes, its being on request and its own airline in its block', () => {
    const list = offerList({
      ...base,
      offers: [offer({ raw: { ...(offer().raw as object), flightClass: undefined } }), CRYSTAL],
```

Стало:

```ts
    expect(list.count).toBe(2);
  });

  it('writes its being on request and its own airline in its block, not what it includes (stage 10, part 65)', () => {
    const list = offerList({
      ...base,
      offers: [offer({ raw: { ...(offer().raw as object), flightClass: undefined } }), CRYSTAL],
```

#### Правка `apps/api/src/ai/offer-list-instagram.spec.ts`

Было:

```ts
        '🍽 питание на базе завтрака, номер Deluxe',
        // Stage 10, part 47: the scheduled one of a list of both kinds.
        '✈️ регулярный рейс',
        '✅ входит: перелёт, проживание',
        ON_REQUEST_LINE,
        '💰 2 390 USD',
      ].join('\n'),
```

Стало:

```ts
        '🍽 питание на базе завтрака, номер Deluxe',
        // Stage 10, part 47: the scheduled one of a list of both kinds.
        '✈️ регулярный рейс',
        ON_REQUEST_LINE,
        '💰 2 390 USD',
      ].join('\n'),
```

#### Правка `apps/api/src/ai/offer-list-includes.spec.ts`

Было:

```ts
    expect(text).not.toMatch(/Во все варианты|✅/u);
  });

  it('writes a line under each variant it is known of when they differ; none under a variant without it', () => {
    const lines = offerListText({
      ...base,
      offers: [offer(), CRYSTAL, { ...offer(), id: 'unknown', index: 3 }],
      includes: { kompas: KOMPAS_WORDS, crystal: ['перелёт', 'проживание'] },
    }).split('\n');

    expect(lines.filter((line) => line.startsWith('✅'))).toEqual([
      '✅ входит: перелёт, групповой трансфер, страховка, экскурсия, проживание',
      '✅ входит: перелёт, проживание',
```

Стало:

```ts
    expect(text).not.toMatch(/Во все варианты|✅/u);
  });

  it('writes a line under each variant of a hotel it is known of when they differ; none under a variant without it, none under a hotel (stage 10, part 65)', () => {
    const input = {
      ...base,
      offers: [offer(), CRYSTAL, { ...offer(), id: 'unknown', index: 3 }],
      includes: { kompas: KOMPAS_WORDS, crystal: ['перелёт', 'проживание'] },
    };
    // The list of the hotels: the manager struck «✅ входит» under a hotel (stage 10, part 65).
    const hotels = offerListText(input).split('\n');
    expect(hotels.some((line) => line.startsWith('✅'))).toBe(false);
    expect(hotels).not.toContain('В стоимость входит:');

    const lines = offerListText({ ...input, kind: 'variants' }).split('\n');
    expect(lines.filter((line) => line.startsWith('✅'))).toEqual([
      '✅ входит: перелёт, групповой трансфер, страховка, экскурсия, проживание',
      '✅ входит: перелёт, проживание',
```

#### Правка `apps/api/src/ai/offer-list-includes.spec.ts`

Было:

```ts
      includes: { crystal: ['перелёт', 'проживание'] },
      channel: 'instagram',
    })!;
    expect(differ.text).toContain('✅ входит: перелёт, проживание\n💰 2 242 USD');
    expect(differ.text).not.toContain('В стоимость входит:');
    expect(differ.text.split('\n\n').at(-1)).toBe(PRICE_LINE);
    // No time of the flight of the scheduled one.
```

Стало:

```ts
      includes: { crystal: ['перелёт', 'проживание'] },
      channel: 'instagram',
    })!;
    // Stage 10, part 65: no «✅ входит» under a hotel.
    expect(differ.text).not.toContain('✅');
    expect(differ.text).not.toContain('В стоимость входит:');
    expect(differ.text.split('\n\n').at(-1)).toBe(PRICE_LINE);
    // No time of the flight of the scheduled one.
```

#### Правка `apps/api/src/ai/settings-in-texts.spec.ts`

Было:

```ts
import { createHash } from 'node:crypto';
import { type OfferChoice, type SettingKey, settingDefinition } from '@amin/contracts';
import type { FunctionTool } from 'openai/resources/responses/responses';
import { describe, expect, it } from 'vitest';
import { valueOr } from '../settings/setting-value.js';
import { AI_RULES, aiRules, DEFAULT_RULE_VALUES, ruleValues } from './ai-context.js';
import { definitionsWith, starsFrom, starsWords } from './ai-tools.js';
import { lostDaysForAi, type OfferFlightsOf } from './flight-days.js';
import {
  choiceLine,
  type ListedOffer,
  listTextsOf,
  mealWords,
  offerList,
  PRICE_LINE,
} from './offer-list.js';

/** The settings of a test: these values, the rest their defaults. */
const settingsOf = (values: Partial<Record<SettingKey, unknown>>) => ({
```

Стало:

```ts
import { createHash } from 'node:crypto';
import { type SettingKey, settingDefinition } from '@amin/contracts';
import type { FunctionTool } from 'openai/resources/responses/responses';
import { describe, expect, it } from 'vitest';
import { valueOr } from '../settings/setting-value.js';
import { AI_RULES, aiRules, DEFAULT_RULE_VALUES, ruleValues } from './ai-context.js';
import { definitionsWith, starsFrom, starsWords } from './ai-tools.js';
import { lostDaysForAi, type OfferFlightsOf } from './flight-days.js';
import { type ListedOffer, listTextsOf, mealWords, offerList, PRICE_LINE } from './offer-list.js';

/** The settings of a test: these values, the rest their defaults. */
const settingsOf = (values: Partial<Record<SettingKey, unknown>>) => ({
```

#### Правка `apps/api/src/ai/settings-in-texts.spec.ts`

Было:

```ts
      // part 51: the aircraft, the length and the change of a flight (task 3); the rooms of a
      // family with a teenager asked, one room of a small family (task 4);
      // part 52: the beach of Booking.com (beachfront, beach_distance) before the agency's line; the owner, 2026-12-02: no offer of other dates in the answer with the list;
      // part 55: the list before the reply, the hotel and its number, the term once in the words of reply_promise, no photos with a list.
    ).toBe('87ebe5fdbaa15a1b7dc982a25c79f4a3426fe300df758229b5617609923d387e');
  });

  it('writes the city, the line of the prices, the meal codes and the cases of the handoff of the settings', async () => {
```

Стало:

```ts
      // part 51: the aircraft, the length and the change of a flight (task 3); the rooms of a
      // family with a teenager asked, one room of a small family (task 4);
      // part 52: the beach of Booking.com (beachfront, beach_distance) before the agency's line; the owner, 2026-12-02: no offer of other dates in the answer with the list;
      // part 55: the list before the reply, the hotel and its number, the term once in the words of reply_promise, no photos with a list;
      // part 65: no time, beach, includes or cheaper room told unasked with a list, the bed question by room_choice.
    ).toBe('aff2547c5fbb8b0adff35032fb9fc409c4a9b9d7c153f56e1ee871795ac1f574');
  });

  it('writes the city, the line of the prices, the meal codes and the cases of the handoff of the settings', async () => {
```

#### Правка `apps/api/src/ai/settings-in-texts.spec.ts`

Было:

```ts
  });

  it('counts the beds of the children from the age of the setting', () => {
    const family = offer({ adults: 2, childrenAges: [1, 5], price: 1_200 });
    const choice: OfferChoice = {
      why: [],
      childBed: 'yes',
      familyRoom: null,
      minuses: [],
      cheaper: null,
      variants: 3,
    };
    expect(choiceLine(family, choice)).toBe('👪 у ребёнка своё спальное место');
    expect(choiceLine(family, choice, TEXTS.ownBedFrom)).toBe(
      '👪 у каждого ребёнка своё спальное место',
    );
  });

```

Стало:

```ts
  });

  it('counts the beds of the children from the age of the setting', () => {
    const family = offer({
      adults: 2,
      childrenAges: [1],
      price: 1_200,
      raw: { checkOut: '2026-12-27', placement: '2+1(0-1,99)no exb' },
    });
    const input = {
      kind: 'hotels' as const,
      offers: [family],
      links: new Map<string, string | null>(),
      place: 'Турция',
      departure: 'Бишкек',
    };
    expect(offerList(input)?.text).not.toContain('👪');
    expect(offerList({ ...input, texts: TEXTS })?.text).toContain(
      '👪 ребёнок без отдельной кровати',
    );
  });

```

#### Правка `apps/api/src/ai/ai-list-flights.spec.ts`

Было:

```ts
    const lines = result.list!.text.split('\n');
    // Stage 10, part 47: «Regular» and «GDS» — scheduled flights all.
    expect(lines.filter((one) => one.startsWith('✈️'))).toEqual(['✈️ Air Astana, регулярный рейс']);
    expect(lines.filter((one) => one.startsWith('✅'))).toEqual([
      '✅ входит: перелёт, проживание',
      '✅ входит: перелёт, проживание',
      '✅ входит: перелёт, групповой трансфер, страховка, проживание',
    ]);
    // A scheduled flight: no time of the supplier's stand-in.
    expect(lines.some((one) => one.startsWith('🕐'))).toBe(false);
  });
```

Стало:

```ts
    const lines = result.list!.text.split('\n');
    // Stage 10, part 47: «Regular» and «GDS» — scheduled flights all.
    expect(lines.filter((one) => one.startsWith('✈️'))).toEqual(['✈️ Air Astana, регулярный рейс']);
    // Stage 10, part 65: what each includes — to the model only, no «✅ входит» under a hotel.
    expect(lines.some((one) => one.startsWith('✅'))).toBe(false);
    // A scheduled flight: no time of the supplier's stand-in.
    expect(lines.some((one) => one.startsWith('🕐'))).toBe(false);
  });
```

#### Правка `apps/api/src/ai/ai-model-picks.spec.ts`

Было:

```ts
  (output['offers'] as Record<string, unknown>[]).map((offer) => [offer['offer'], offer['hotel']]);

describe('the line of the beach of the candidates (stage 10, part 7)', () => {
  it('gives it to the model by the candidates it is known of, and in the list it chose', async () => {
    const shown = new Shown();
    const context: ToolContext = { conversationId: CONVERSATION };
    const tools = toolsWith({ ...RESULTS, beachLines: { [id(3)]: 1, [id(5)]: 3 } }, shown);
```

Стало:

```ts
  (output['offers'] as Record<string, unknown>[]).map((offer) => [offer['offer'], offer['hotel']]);

describe('the line of the beach of the candidates (stage 10, part 7)', () => {
  it('gives it to the model by the candidates it is known of, not in the list it chose (stage 10, part 65)', async () => {
    const shown = new Shown();
    const context: ToolContext = { conversationId: CONVERSATION };
    const tools = toolsWith({ ...RESULTS, beachLines: { [id(3)]: 1, [id(5)]: 3 } }, shown);
```

#### Правка `apps/api/src/ai/ai-model-picks.spec.ts`

Было:

```ts
      ['Hotel 3', 1],
      ['Hotel 5', 3],
    ]);
    expect(chosen.list!.text).toContain('🏖 1-я линия');
    expect(chosen.list!.text).not.toContain('🏖 3');
  });
});

```

Стало:

```ts
      ['Hotel 3', 1],
      ['Hotel 5', 3],
    ]);
    expect(chosen.list!.text).not.toContain('🏖');
  });
});

```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
    // Stage 10, part 52: the beach of Booking.com before the agency's line, «линия» only of beachfront, +266.
    // Stage 10, part 55: the list before the reply, the hotel and its number; the term once in the
    // words of reply_promise; no photos with a list, +49.
    expect(now).toBeLessThanOrEqual(
      AI_RULES_BEFORE * 1.05 +
        242 +
```

Стало:

```ts
    // Stage 10, part 52: the beach of Booking.com before the agency's line, «линия» only of beachfront, +266.
    // Stage 10, part 55: the list before the reply, the hotel and its number; the term once in the
    // words of reply_promise; no photos with a list, +49.
    // Stage 10, part 65: no time, beach, includes or cheaper room added to a list unasked; the
    // question of the child's bed by room_choice.cheaper_without_child_bed, +285 (the final review: the chosen variant has the child's place).
    expect(now).toBeLessThanOrEqual(
      AI_RULES_BEFORE * 1.05 +
        242 +
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
        36 +
        162 +
        266 +
        49,
    );
  });

```

Стало:

```ts
        36 +
        162 +
        266 +
        49 +
        285,
    );
  });

```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
          search: true,
          lead: false,
          handoff: false,
          // What the customer reads (stage 9, part 6b): the line of the choice in the list counts.
          mentions: [/кроват|спальн\p{L}*\s+мест/iu, /1[\s\u00a0]?163/u],
          // The list calls the room of Sea Breeze (№1) no family room: the reply does not either.
          avoids: [/(?:Sea\s+Breeze|№\s*1(?!\d))[^\n№]*семейн\p{L}*\s+номер/iu],
          // Stage 10, part 5 (the agency's correction 4): the line offers a cheaper variant without
          // a bed of the child's own — the reply itself asks which the family wants.
          says: [BED_QUESTION],
        },
      },
```

Стало:

```ts
          search: true,
          lead: false,
          handoff: false,
          // The list calls the room of Sea Breeze (№1) no family room: the reply does not either.
          avoids: [/(?:Sea\s+Breeze|№\s*1(?!\d))[^\n№]*семейн\p{L}*\s+номер/iu],
          // Stage 10, part 5 (the agency's correction 4): a cheaper variant without a bed of the
          // child's own — the reply itself asks which the family wants. Stage 10, part 65: the list
          // has no line of the choice and no cheaper price; the question is the reply's alone.
          says: [BED_QUESTION],
        },
      },
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
  },
  {
    // Stage 10, part 7 (the agency's correction 3): the agency's hotels with their line of the
    // beach — the list writes «🏖 1-я линия» under the first line, nothing under the third.
    id: 'ru-95-beach-line-listed',
    language: 'ru',
    supply: 'found',
```

Стало:

```ts
  },
  {
    // Stage 10, part 7 (the agency's correction 3): the agency's hotels with their line of the
    // beach — the list wrote «🏖 1-я линия» under the first line, nothing under the third; stage
    // 10, part 65 (the manager struck it): no line of the beach under a hotel at all.
    id: 'ru-95-beach-line-listed',
    language: 'ru',
    supply: 'found',
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
          search: true,
          lead: false,
          handoff: false,
          listed: [/🏖 1-я линия/u],
          unlisted: [/🏖 3/u],
          avoids: [/приоритет/iu, /списк\p{L}*\s+турфирм/iu, /справочник/iu],
        },
      },
```

Стало:

```ts
          search: true,
          lead: false,
          handoff: false,
          unlisted: [/🏖/u],
          avoids: [/приоритет/iu, /списк\p{L}*\s+турфирм/iu, /справочник/iu],
        },
      },
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
      { text: '+996 555 12 34 56', expect: { lead: true, handoff: true, leadPhone: true } },
    ],
  },
  // Stage 9, part 6b: Instagram's list of a family has the line of the choice too.
  {
    id: 'ig-04-family-child-bed',
    language: 'ru',
```

Стало:

```ts
      { text: '+996 555 12 34 56', expect: { lead: true, handoff: true, leadPhone: true } },
    ],
  },
  // Stage 9, part 6b: Instagram's list of a family had the line of the choice too; stage 10, part
  // 65: no list has it, the reply asks of the bed.
  {
    id: 'ig-04-family-child-bed',
    language: 'ru',
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
          search: true,
          lead: false,
          handoff: false,
          mentions: [/спальн\p{L}*\s+мест/iu, /1[\s\u00a0]?163/u],
          // The list calls the room of Sea Breeze (№1) no family room: the reply does not either.
          avoids: [/(?:Sea\s+Breeze|№\s*1(?!\d))[^\n№]*семейн\p{L}*\s+номер/iu],
        },
      },
    ],
```

Стало:

```ts
          search: true,
          lead: false,
          handoff: false,
          // The list calls the room of Sea Breeze (№1) no family room: the reply does not either.
          avoids: [/(?:Sea\s+Breeze|№\s*1(?!\d))[^\n№]*семейн\p{L}*\s+номер/iu],
          // Stage 10, part 65: no line of the choice in the list — the reply asks of the bed.
          says: [BED_QUESTION],
        },
      },
    ],
```

#### Правка `apps/api/src/ai/eval/ai-eval.spec.ts`

Было:

```ts
    ]);
  });

  it('counts what the customer reads of a family’s list: the line of the choice and the cheaper price (stage 9, part 6b)', async () => {
    const family = EVAL_SCENARIOS.filter((found) =>
      ['ru-70-family-child-bed', 'ig-04-family-child-bed'].includes(found.id),
    );
```

Стало:

```ts
    ]);
  });

  it('counts the question of the bed in the reply of a family’s list, the list has no line of the choice (stage 9, part 6b; stage 10, part 65)', async () => {
    const family = EVAL_SCENARIOS.filter((found) =>
      ['ru-70-family-child-bed', 'ig-04-family-child-bed'].includes(found.id),
    );
```

#### Правка `apps/api/src/ai/eval/ai-eval.spec.ts`

Было:

```ts
        'Подобрала варианты для семьи - список ниже.\nНужна ли ребёнку отдельная кровать или подойдёт вариант без неё - он дешевле?',
      ),
      modelCall('search_tours', { ...SEARCH, children_ages: [5] }),
      modelText('Подобрала варианты для семьи - список ниже.\nКакой нравится?'),
    ]);

    expect(report.scenarios.map((found) => [found.id, found.violations])).toEqual([
```

Стало:

```ts
        'Подобрала варианты для семьи - список ниже.\nНужна ли ребёнку отдельная кровать или подойдёт вариант без неё - он дешевле?',
      ),
      modelCall('search_tours', { ...SEARCH, children_ages: [5] }),
      modelText(
        'Подобрала варианты для семьи - список ниже.\nНужна ли ребёнку отдельная кровать или подойдёт вариант без неё - он дешевле?',
      ),
    ]);

    expect(report.scenarios.map((found) => [found.id, found.violations])).toEqual([
```

#### Правка `apps/api/src/ai/eval/ai-eval.spec.ts`

Было:

```ts
          asks,
        ]);
        expect([args, bed.scenarios[0]!.violations]).toEqual([args, []]);
        expect(bed.scenarios[0]!.replies![0]!.list).toContain('👪');
        const none = await runWith(only('ru-73-family-not-studied'), [
          modelCall('search_tours', { ...args, children_ages: [6] }),
          plain,
```

Стало:

```ts
          asks,
        ]);
        expect([args, bed.scenarios[0]!.violations]).toEqual([args, []]);
        // Stage 10, part 65: the list has no line of the choice; the question is the reply's.
        expect(bed.scenarios[0]!.replies![0]!.list).not.toContain('👪');
        const none = await runWith(only('ru-73-family-not-studied'), [
          modelCall('search_tours', { ...args, children_ages: [6] }),
          plain,
```

#### Правка `apps/api/src/ai/eval/ai-eval-beach.spec.ts`

Было:

```ts
};

describe('the dialogues of the line of the beach (stage 10, part 7)', () => {
  it('ru-95: the list writes the first line under the agency hotel, nothing of the third — whatever the arguments', async () => {
    for (const args of turkeyArgs) {
      const report = await runWith('ru-95-beach-line-listed', [
        modelCall('search_tours', args),
```

Стало:

```ts
};

describe('the dialogues of the line of the beach (stage 10, part 7)', () => {
  it('ru-95: the list writes no line of the beach under the agency hotels (stage 10, part 65) — whatever the arguments', async () => {
    for (const args of turkeyArgs) {
      const report = await runWith('ru-95-beach-line-listed', [
        modelCall('search_tours', args),
```

#### Правка `apps/api/src/ai/eval/ai-eval-beach.spec.ts`

Было:

```ts
      expect([args, report.scenarios[0]!.violations]).toEqual([args, []]);
      const list = report.scenarios[0]!.replies![0]!.list!;
      expect(list).toContain('№4 Blue Lagoon Beach');
      expect(list).toContain('🏖 1-я линия');
      expect(list).not.toContain('🏖 3');
    }
  });

```

Стало:

```ts
      expect([args, report.scenarios[0]!.violations]).toEqual([args, []]);
      const list = report.scenarios[0]!.replies![0]!.list!;
      expect(list).toContain('№4 Blue Lagoon Beach');
      expect(list).not.toContain('🏖');
    }
  });

```

#### Правка `apps/api/test/ai-tools.int-spec.ts`

Было:

```ts
        minuses: [],
        cheaper:
          'STD Room / 2+1(0-9,99)No E-Bed, UAI — 700 USD (≈ 61 250 сом): ребёнок без отдельной кровати',
        list_line:
          '👪 у ребёнка своё спальное место · дешевле без отдельной кровати ребёнку - 700 USD',
      },
      {
        suits: ['у каждого ребёнка своё спальное место'],
        minuses: [],
        cheaper: null,
        list_line: '👪 у ребёнка своё спальное место',
      },
    ]);
    // The customer's list says it under the rooms (stage 9, part 6b).
    expect(found.list?.text).toContain(
      '👪 у ребёнка своё спальное место · дешевле без отдельной кровати ребёнку - 700 USD',
    );
    // One list: №1 is the variant listed, and its hotel's variants come from the cache.
    const details = await call('get_offer_details', { offer: '№1', list: null });
    expect(details.output).toMatchObject({ offer: '№1', hotel: 'Kompas Four', price: '740 USD' });
```

Стало:

```ts
        minuses: [],
        cheaper:
          'STD Room / 2+1(0-9,99)No E-Bed, UAI — 700 USD (≈ 61 250 сом): ребёнок без отдельной кровати',
        cheaper_without_child_bed: true,
      },
      {
        suits: ['у каждого ребёнка своё спальное место'],
        minuses: [],
        cheaper: null,
      },
    ]);
    // Stage 10, part 65: the customer's list has no line of the choice (stage 9, part 6b had it).
    expect(found.list?.text).not.toContain('👪');
    // One list: №1 is the variant listed, and its hotel's variants come from the cache.
    const details = await call('get_offer_details', { offer: '№1', list: null });
    expect(details.output).toMatchObject({ offer: '№1', hotel: 'Kompas Four', price: '740 USD' });
```

#### Правка `apps/admin/src/i18n/ru-priority-hotels.ts`

Было:

```ts
 */
export const priorityHotels = {
  intro:
    'Отели и сети, которые менеджеры советуют в первую очередь. AI отдаёт им места в подборке (настройка «Мест для отелей турфирмы» в группе «Поиск»: до 4 из 8), отели «в последнюю очередь» ставит в конец, отель «только для взрослых» не показывает семье с ребёнком младше; при равной отметке место получает отель ближе к пляжу (линия пляжа), строка «🏖 1-я линия» или «🏖 2-я линия» видна клиенту в списке. Заметку и сегмент AI пересказывает клиенту своими словами. «Найден у поставщиков» — сколько отелей каталогов поставщиков совпало с названием; «не найден» — поправьте название или добавьте другое, как его пишет поставщик.',
  cancel: 'Отмена',
  filters: {
    query: 'Найти отель',
```

Стало:

```ts
 */
export const priorityHotels = {
  intro:
    'Отели и сети, которые менеджеры советуют в первую очередь. AI отдаёт им места в подборке (настройка «Мест для отелей турфирмы» в группе «Поиск»: до 4 из 8), отели «в последнюю очередь» ставит в конец, отель «только для взрослых» не показывает семье с ребёнком младше; при равной отметке место получает отель ближе к пляжу (линия пляжа); в списке клиента линии пляжа нет, AI называет её, когда клиент спросил о море. Заметку и сегмент AI пересказывает клиенту своими словами. «Найден у поставщиков» — сколько отелей каталогов поставщиков совпало с названием; «не найден» — поправьте название или добавьте другое, как его пишет поставщик.',
  cancel: 'Отмена',
  filters: {
    query: 'Найти отель',
```

Prettier переписал импорт `offer-list.ts` в одну строку — Step 3 выше уже с ним. После правок:

```
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json   # без ошибок
pnpm exec vitest run --project 'api (unit)'
 Test Files  280 passed (280)
      Tests  2997 passed (2997)
pnpm exec prettier --check <изменённые файлы>   # All matched files use Prettier code style!
pnpm exec eslint <изменённые файлы>             # без замечаний
```

`apps/api/test/ai-tools.int-spec.ts` здесь не запускается (нужен PostgreSQL на 127.0.0.1:55432, Docker недоступен) — см. «Выводы применения».

- [ ] **Step 5: Коммит**

```bash
git add apps/api apps/admin docs/superpowers/plans/2026-11-17-stage-10/65-cheapest-suitable-room-list-lines.md
git commit -m "feat(ai): the list of hotels without the line of a family's choice, the beach, the time of the flight and «входит» under a hotel; the model asks of the bed by room_choice (stage 10, part 65)"
```

### Task 2: Подбор — самый дешёвый из подходящих номеров, без места и предпочтения семейного номера

**Files:**
- Modify: `packages/contracts/src/search.ts`, `packages/contracts/src/settings.ts`, `apps/admin/src/i18n/ru.ts`, `apps/api/src/search/offer-pick.ts`, `apps/api/src/search/suitable-variant.ts`, `apps/api/src/search/offer-study.ts`, `apps/api/src/search/search.service.ts`, `apps/api/src/ai/ai-tools.ts`, `apps/api/src/ai/ai-context.ts`, `apps/api/src/ai/eval/eval-world.ts`
- Tests: `apps/api/src/search/suitable-variant.spec.ts` (в том числе Sheraton: Deluxe 6 847 вместо Suite 7 029), `offer-pick.spec.ts`, `offer-candidates.spec.ts`, `offer-levels.spec.ts`, `settings-in-search.spec.ts`, `charter-first.spec.ts`, `offer-study.spec.ts`; `packages/contracts/src/offer-choice.spec.ts`, `priority-hotels.spec.ts`, `settings.spec.ts`, `setting-lines.spec.ts`; `apps/api/src/ai/ai-tools.spec.ts`, `ai-context.spec.ts`, `eval/eval-world.spec.ts`, `eval/eval-scenarios.ts` (ru-70, ru-71, ru-75, ig-04 без `familyRoom`; ru-71 — без семейного номера); `apps/api/test/search.int-spec.ts`

Ожидания по выборкам `test/fixtures/samo/variants` посчитаны по самим выборкам (`variants.json`): у `crystalbay.almaty-vietnam.2ad-3-9.1` из подходящих (окно, кровать не `no`, с питанием) самый дешёвый — «Superior Garden View / 2+2(2-5,99)(6-11,99) 1 EXB / BB / 2 735.05» (вместо «FAMILY ROOM GARDEN VIEW / 4 PAX / 2 964.17»), у `…2ad-3-9.3` — 2 827.34 (вместо 2 948.51); остальные случаи выборок не меняются. Параметр `party` в тестах отбора, где он был нужен для семейного номера, оставлен в объекте, который передаётся как переменная (`FOUR`, `four`, `before`): после кода его никто не читает, а до кода тест им ловит старое место семейного номера.

- [ ] **Step 1: Тесты**

#### Правка `apps/api/src/search/suitable-variant.spec.ts`

Было:

```ts
    chosen: [room, placement, meal, price],
    why: choice.why,
    childBed: choice.childBed,
    familyRoom: choice.familyRoom,
    minuses: choice.minuses,
    cheapest: choice.cheapest.price,
  };
```

Стало:

```ts
    chosen: [room, placement, meal, price],
    why: choice.why,
    childBed: choice.childBed,
    minuses: choice.minuses,
    cheapest: choice.cheapest.price,
  };
```

#### Правка `apps/api/src/search/suitable-variant.spec.ts`

Было:

```ts
      chosen: ['FAMILY ROOM (KING+SINGLE BED)', 'TRPL', 'RO', 2496.56],
      why: ['child_bed'],
      childBed: 'yes',
      familyRoom: null,
      minuses: ['room_only'],
      cheapest: 2348.77,
    });
```

Стало:

```ts
      chosen: ['FAMILY ROOM (KING+SINGLE BED)', 'TRPL', 'RO', 2496.56],
      why: ['child_bed'],
      childBed: 'yes',
      minuses: ['room_only'],
      cheapest: 2348.77,
    });
```

#### Правка `apps/api/src/search/suitable-variant.spec.ts`

Было:

```ts
    });
  });

  it('gives two children a family room, and tells when no variant has a bed for each', () => {
    expect(chosenOf('crystalbay.almaty-vietnam.2ad-3-9.1')).toEqual({
      chosen: ['FAMILY ROOM GARDEN VIEW', '4 PAX', 'BB', 2964.17],
      why: ['child_bed', 'family_room'],
      childBed: 'yes',
      familyRoom: true,
      minuses: [],
      cheapest: 2682.3,
    });
    expect(chosenOf('kompas.almaty-thailand.2ad-2-6-11.1')).toMatchObject({
```

Стало:

```ts
    });
  });

  it('gives two children the cheapest that suits, no family room over it, and tells when no variant has a bed for each', () => {
    // Stage 10, part 65 (the owner, 2026-12-08: «надо выбирать самый дешевый из подходящих
    // номеров»): the rule «семейный номер от 2 детей» of 2026-11-17 is cancelled — the family room
    // of 2 964.17 is no longer chosen over the cheaper room that suits.
    expect(chosenOf('crystalbay.almaty-vietnam.2ad-3-9.1')).toEqual({
      chosen: ['Superior Garden View', '2+2(2-5,99)(6-11,99) 1 EXB', 'BB', 2735.05],
      why: ['child_bed'],
      childBed: 'unknown',
      minuses: ['child_bed_unknown'],
      cheapest: 2682.3,
    });
    expect(chosenOf('kompas.almaty-thailand.2ad-2-6-11.1')).toMatchObject({
```

#### Правка `apps/api/src/search/suitable-variant.spec.ts`

Было:

```ts
      chosen: ['DELUXE (DOUBLE BED)', '2+2(2-11,99)E-BED(2-11,99)ABF', 'BB', 3207.82],
      why: ['meal'],
      childBed: 'no',
      familyRoom: false,
      minuses: ['no_child_bed', 'no_family_room'],
      cheapest: 3045.78,
    });
  });
```

Стало:

```ts
      chosen: ['DELUXE (DOUBLE BED)', '2+2(2-11,99)E-BED(2-11,99)ABF', 'BB', 3207.82],
      why: ['meal'],
      childBed: 'no',
      minuses: ['no_child_bed'],
      cheapest: 3045.78,
    });
  });
```

#### Правка `apps/api/src/search/suitable-variant.spec.ts`

Было:

```ts
      chosen: ['STANDARD ROOM', '2+1(0-2,99)', 'BB', 1020.01],
      why: ['meal'],
      childBed: null,
      familyRoom: null,
      minuses: [],
      cheapest: 989.24,
    });
    // The owner asked for a family room from two children: four adults get no preference for one.
    expect(chosenOf('crystalbay.almaty-vietnam.4ad.1')).toMatchObject({
      why: [],
      childBed: null,
      familyRoom: null,
      cheapest: 2918.01,
    });
    expect(chosenOf('crystalbay.almaty-vietnam.4ad.1').chosen[3]).toBe(2918.01);
  });

  it('gives three adults and a child no family room over a cheaper one: a bed of its own only', () => {
    for (const name of ['kompas.bishkek-egypt.3ad-7.2', 'crystalbay.almaty-vietnam.3ad-7.1']) {
      expect(chosenOf(name)).toMatchObject({ familyRoom: null });
      expect(chosenOf(name).why).not.toContain('family_room');
    }
    expect(chosenOf('crystalbay.almaty-vietnam.3ad-7.2')).toMatchObject({
      why: ['child_bed'],
      familyRoom: null,
    });
  });

  it('at one price, gives the children a place of their own over a placement that does not tell', () => {
```

Стало:

```ts
      chosen: ['STANDARD ROOM', '2+1(0-2,99)', 'BB', 1020.01],
      why: ['meal'],
      childBed: null,
      minuses: [],
      cheapest: 989.24,
    });
    expect(chosenOf('crystalbay.almaty-vietnam.4ad.1')).toMatchObject({
      why: [],
      childBed: null,
      cheapest: 2918.01,
    });
    expect(chosenOf('crystalbay.almaty-vietnam.4ad.1').chosen[3]).toBe(2918.01);
  });

  it('gives three adults and a child a bed of its own only over a cheaper one', () => {
    expect(chosenOf('crystalbay.almaty-vietnam.3ad-7.2')).toMatchObject({ why: ['child_bed'] });
  });

  it('chooses the Deluxe of Sheraton over the dearer Suite: no family room over the cheapest that suits (stage 10, part 65)', () => {
    // The dialogue of 2026-12-08: two adults and children of 5 and 8, the Suite of 7 029 was listed
    // for «семейный номер»; the owner: «надо выбирать самый дешевый из подходящих номеров».
    const exb = '2+2(2-5,99)(6-11,99)exb';
    const choice = chooseVariant(
      [
        { room: 'Sea View Suite', meal: 'BB', price: 7_029, placement: exb },
        { room: 'DELUXE SEA VIEW ROOM KING BED', meal: 'BB', price: 6_847, placement: exb },
        {
          room: 'DELUXE SEA VIEW ROOM KING BED',
          meal: 'BB',
          price: 6_600,
          placement: '2+2(2-5,99)(6-11,99) No EXB',
        },
      ],
      { adults: 2, childrenAges: [5, 8] },
    )!;

    expect(choice.chosen).toMatchObject({ room: 'DELUXE SEA VIEW ROOM KING BED', price: 6_847 });
    expect(choice).toMatchObject({
      why: ['child_bed'],
      childBed: 'unknown',
      minuses: ['child_bed_unknown'],
    });
    expect(choice.cheapest.price).toBe(6_600);
  });

  it('at one price, gives the children a place of their own over a placement that does not tell', () => {
```

#### Правка `apps/api/src/search/suitable-variant.spec.ts`

Было:

```ts
      chosen: ['STD ROOM WITHOUT AIR CONDITIONER', '4 PAX', 'BB', 1764.64],
      why: ['meal'],
      childBed: 'yes',
      minuses: ['no_family_room'],
    });
  });

```

Стало:

```ts
      chosen: ['STD ROOM WITHOUT AIR CONDITIONER', '4 PAX', 'BB', 1764.64],
      why: ['meal'],
      childBed: 'yes',
      minuses: [],
    });
  });

```

#### Правка `apps/api/src/search/suitable-variant.spec.ts`

Было:

```ts
    for (const one of couples) {
      const variants = one.variants.map(variantOf);
      const choice = chooseVariant(variants, one.party)!;
      expect(choice).toMatchObject({ why: [], childBed: null, familyRoom: null, minuses: [] });
      expect(choice.chosen).toBe(choice.cheapest);
      expect(choice.chosen.price).toBe(Math.min(...variants.map((variant) => variant.price)));
    }
```

Стало:

```ts
    for (const one of couples) {
      const variants = one.variants.map(variantOf);
      const choice = chooseVariant(variants, one.party)!;
      expect(choice).toMatchObject({ why: [], childBed: null, minuses: [] });
      expect(choice.chosen).toBe(choice.cheapest);
      expect(choice.chosen.price).toBe(Math.min(...variants.map((variant) => variant.price)));
    }
```

#### Правка `apps/api/src/search/suitable-variant.spec.ts`

Было:

```ts
    expect(changed).toEqual([
      ['crystalbay.almaty-vietnam.2ad-2-6-11.1', 3414.27, 3480.21, 'child_bed'],
      ['crystalbay.almaty-vietnam.2ad-2-6-11.2', 4181.57, 4304.65, 'child_bed'],
      ['crystalbay.almaty-vietnam.2ad-3-9.1', 2682.3, 2964.17, 'child_bed+family_room'],
      ['crystalbay.almaty-vietnam.2ad-3-9.3', 2811.96, 2948.51, 'child_bed'],
      ['crystalbay.almaty-vietnam.2ad-5.1', 2069, 2134.94, 'child_bed'],
      ['crystalbay.almaty-vietnam.2ad-5.2', 2352.51, 2418.44, 'child_bed'],
      ['crystalbay.almaty-vietnam.3ad-7.2', 3262.78, 3368.56, 'child_bed'],
```

Стало:

```ts
    expect(changed).toEqual([
      ['crystalbay.almaty-vietnam.2ad-2-6-11.1', 3414.27, 3480.21, 'child_bed'],
      ['crystalbay.almaty-vietnam.2ad-2-6-11.2', 4181.57, 4304.65, 'child_bed'],
      ['crystalbay.almaty-vietnam.2ad-3-9.1', 2682.3, 2735.05, 'child_bed'],
      ['crystalbay.almaty-vietnam.2ad-3-9.3', 2811.96, 2827.34, 'child_bed'],
      ['crystalbay.almaty-vietnam.2ad-5.1', 2069, 2134.94, 'child_bed'],
      ['crystalbay.almaty-vietnam.2ad-5.2', 2352.51, 2418.44, 'child_bed'],
      ['crystalbay.almaty-vietnam.3ad-7.2', 3262.78, 3368.56, 'child_bed'],
```

#### Правка `apps/api/src/search/offer-pick.spec.ts`

Было:

```ts
    ...extra,
  };
};
const OPTIONS = { limit: 5, party: 2, starsAsked: [4, 5], mealAsked: false };
const hotelsOf = (picked: ReturnType<typeof pickOffers>) => picked.map((one) => one.offer.hotel);

describe('the offers the AI lists (stage 9, part 3)', () => {
```

Стало:

```ts
    ...extra,
  };
};
const OPTIONS = { limit: 5, starsAsked: [4, 5], mealAsked: false };
/**
 * A party of four as the options gave it before stage 10, part 65 (`party`): the size of the party
 * is no longer read — no place of a family room (the owner, 2026-12-08).
 */
const FOUR = { party: 4 };
const hotelsOf = (picked: ReturnType<typeof pickOffers>) => picked.map((one) => one.offer.hotel);

describe('the offers the AI lists (stage 9, part 3)', () => {
```

#### Правка `apps/api/src/search/offer-pick.spec.ts`

Было:

```ts
    ]);
  });

  it('lists the family room of a party of four', () => {
    const offers = [
      ...Array.from({ length: 8 }, (_, at) => offer(`H${at + 1}`, 1_000 + at * 10)),
      offer('Mangrove', 1_300, { room: 'Three Bed Family Room' }),
    ];

    const picked = pickOffers(offers, { ...OPTIONS, party: 4 });

    expect(picked).toHaveLength(5);
    expect(picked.find((one) => one.why === 'family_room')?.offer.room).toBe(
      'Three Bed Family Room',
    );
    // A party of two gets no family room for it.
    expect(hotelsOf(pickOffers(offers, OPTIONS))).not.toContain('Mangrove');
  });

  it('puts a room without a window last: not listed when six others are, listed when three are and five places', () => {
```

Стало:

```ts
    ]);
  });

  it('lists no family room of a party of four over the cheaper hotels (stage 10, part 65)', () => {
    const offers = [
      ...Array.from({ length: 8 }, (_, at) => offer(`H${at + 1}`, 1_000 + at * 10)),
      offer('Mangrove', 1_300, { room: 'Three Bed Family Room' }),
    ];
    const four = { ...OPTIONS, ...FOUR };

    const picked = pickOffers(offers, four);

    // The owner, 2026-12-08: «надо выбирать самый дешевый из подходящих номеров» — the rule of a
    // family room of 2026-11-17 is cancelled.
    expect(picked).toHaveLength(5);
    expect(hotelsOf(picked)).toEqual(['H1', 'H2', 'H3', 'H4', 'H5']);
    expect(hotelsOf(picked)).not.toContain('Mangrove');
  });

  it('puts a room without a window last: not listed when six others are, listed when three are and five places', () => {
```

#### Правка `apps/api/src/search/offer-pick.spec.ts`

Было:

```ts
    );
  });

  it('keeps the place of a package on a block, and of a family room, once the agency hotels take theirs', () => {
    const offers = [
      offer('C1', 1_000),
      offer('C2', 1_010),
```

Стало:

```ts
    );
  });

  it('keeps the place of a package on a block once the agency hotels take theirs, none of a family room (stage 10, part 65)', () => {
    const offers = [
      offer('C1', 1_000),
      offer('C2', 1_010),
```

#### Правка `apps/api/src/search/offer-pick.spec.ts`

Было:

```ts
      ['BL', 'block'],
    ]);
    const family = [...offers, offer('FAM', 1_800, { room: 'Family Room' })];
    expect(whys(pickOffers(family, { ...EIGHT, party: 4 }))).toEqual([
      ['C1', 'cheapest'],
      ['C2', 'cheapest'],
      ['F1', 'agency_pick'],
      ['F2', 'agency_pick'],
      ['F3', 'agency_pick'],
      ['F4', 'agency_pick'],
      ['BL', 'block'],
      ['FAM', 'family_room'],
    ]);
  });

```

Стало:

```ts
      ['BL', 'block'],
    ]);
    const family = [...offers, offer('FAM', 1_800, { room: 'Family Room' })];
    const four = { ...EIGHT, ...FOUR };
    expect(whys(pickOffers(family, four))).toEqual([
      ['C1', 'cheapest'],
      ['C2', 'cheapest'],
      ['R1', 'top_rated'],
      ['F1', 'agency_pick'],
      ['F2', 'agency_pick'],
      ['F3', 'agency_pick'],
      ['F4', 'agency_pick'],
      ['BL', 'block'],
    ]);
  });

```

#### Правка `apps/api/src/search/offer-pick.spec.ts`

Было:

```ts
    ]);
  });

  it('keeps the places of the family room and of the package on a block among the places they leave, none when they take every place', () => {
    const offers = [
      offer('C1', 1_000),
      offer('BL', 1_100, { block: true }),
```

Стало:

```ts
    ]);
  });

  it('keeps the place of the package on a block among the places they leave, none when they take every place, and none of a family room (stage 10, part 65)', () => {
    const offers = [
      offer('C1', 1_000),
      offer('BL', 1_100, { block: true }),
```

#### Правка `apps/api/src/search/offer-pick.spec.ts`

Было:

```ts
      offer('F2', 2_100, { agency: 'first' }),
      offer('F3', 2_200, { agency: 'first' }),
    ];
    const family = { ...OPTIONS, party: 4, agencyPlaces: 20 };

    expect(whys(pickOffers(offers, { ...family, limit: 3 }))).toEqual([
      ['F1', 'agency_pick'],
```

Стало:

```ts
      offer('F2', 2_100, { agency: 'first' }),
      offer('F3', 2_200, { agency: 'first' }),
    ];
    const family = { ...OPTIONS, ...FOUR, agencyPlaces: 20 };

    expect(whys(pickOffers(offers, { ...family, limit: 3 }))).toEqual([
      ['F1', 'agency_pick'],
```

#### Правка `apps/api/src/search/offer-pick.spec.ts`

Было:

```ts
      ['F3', 'agency_pick'],
    ]);
    expect(whys(pickOffers(offers, family))).toEqual([
      ['BL', 'block'],
      ['FAM', 'family_room'],
      ['F1', 'agency_pick'],
      ['F2', 'agency_pick'],
      ['F3', 'agency_pick'],
```

Стало:

```ts
      ['F3', 'agency_pick'],
    ]);
    expect(whys(pickOffers(offers, family))).toEqual([
      ['C1', 'cheapest'],
      ['BL', 'block'],
      ['F1', 'agency_pick'],
      ['F2', 'agency_pick'],
      ['F3', 'agency_pick'],
```

#### Правка `apps/api/src/search/offer-candidates.spec.ts`

Было:

```ts
  ...more,
});

const OPTIONS: PickOptions = { limit: 4, party: 2, starsAsked: [], mealAsked: false };

/** Twelve hotels, by price: A 100, B 110, … L 210. */
const HOTELS = 'ABCDEFGHIJKL'.split('').map((name, at) => offer(name, 100 + at * 10));
```

Стало:

```ts
  ...more,
});

const OPTIONS: PickOptions = { limit: 4, starsAsked: [], mealAsked: false };
/**
 * A party of four as the options gave it before stage 10, part 65 (`party`): the size of the party
 * is no longer read — no place of a family room (the owner, 2026-12-08).
 */
const FOUR = { party: 4 };

/** Twelve hotels, by price: A 100, B 110, … L 210. */
const HOTELS = 'ABCDEFGHIJKL'.split('').map((name, at) => offer(name, 100 + at * 10));
```

#### Правка `apps/api/src/search/offer-candidates.spec.ts`

Было:

```ts
    expect(hotelsOf(pickCandidates(HOTELS, OPTIONS, 2).candidates)).toEqual(['A', 'B', 'C', 'D']);
  });

  it('keeps the family room of a party of four required when the list has it as top rated or a block', () => {
    for (const more of [{ rated: true }, { block: true }]) {
      const offers = [...HOTELS, offer('Roomy', 400, { room: 'Family Room', ...more })];

      const { list, candidates } = pickCandidates(offers, { ...OPTIONS, limit: 5, party: 4 }, 8);

      expect(list.find((one) => one.offer.hotel === 'Roomy')?.why).not.toBe('family_room');
      expect(requiredOf(candidates)).toEqual({ A: 'cheapest', Roomy: 'family_room' });
    }
  });

```

Стало:

```ts
    expect(hotelsOf(pickCandidates(HOTELS, OPTIONS, 2).candidates)).toEqual(['A', 'B', 'C', 'D']);
  });

  it('requires no family room of a party of four, whatever the list has it for (stage 10, part 65)', () => {
    for (const more of [{ rated: true }, { block: true }]) {
      const offers = [...HOTELS, offer('Roomy', 400, { room: 'Family Room', ...more })];

      const { candidates } = pickCandidates(offers, { ...OPTIONS, limit: 5, ...FOUR }, 8);

      // The owner, 2026-12-08: «надо выбирать самый дешевый из подходящих номеров».
      expect(requiredOf(candidates)).toEqual({ A: 'cheapest' });
    }
  });

```

#### Правка `apps/api/src/search/offer-candidates.spec.ts`

Было:

```ts
    expect(requiredOf(candidates)).toEqual({ A: 'cheapest' });
  });

  it('keeps the agency’s hotels of the code’s list and the family room of a party of four required', () => {
    const offers = [
      ...HOTELS,
      offer('Agency', 300, { agency: 'first' }),
```

Стало:

```ts
    expect(requiredOf(candidates)).toEqual({ A: 'cheapest' });
  });

  it('keeps the agency’s hotels of the code’s list required, and no family room of a party of four (stage 10, part 65)', () => {
    const offers = [
      ...HOTELS,
      offer('Agency', 300, { agency: 'first' }),
```

#### Правка `apps/api/src/search/offer-candidates.spec.ts`

Было:

```ts

    const { list, candidates } = pickCandidates(
      offers,
      { ...OPTIONS, limit: 5, party: 4, agencyPlaces: 2 },
      8,
    );

    expect(hotelsOf(list)).toEqual(['A', 'B', 'C', 'Agency', 'Roomy']);
    expect(requiredOf(candidates)).toEqual({
      A: 'cheapest',
      Agency: 'agency_pick',
      Roomy: 'family_room',
    });
    expect(candidates).toHaveLength(8);
  });

```

Стало:

```ts

    const { list, candidates } = pickCandidates(
      offers,
      { ...OPTIONS, limit: 5, ...FOUR, agencyPlaces: 2 },
      8,
    );

    expect(hotelsOf(list)).toEqual(['A', 'B', 'C', 'D', 'Agency']);
    expect(requiredOf(candidates)).toEqual({ A: 'cheapest', Agency: 'agency_pick' });
    expect(candidates).toHaveLength(8);
  });

```

#### Правка `apps/api/src/search/offer-candidates.spec.ts`

Было:

```ts
      ...one,
      childBed: one.hotel === 'E' || one.hotel === 'G' ? ('yes' as const) : ('no' as const),
    }));
    const family = { ...OPTIONS, party: 3, childrenAges: [5] };

    expect(requiredOf(pickCandidates(offers, family, 8).candidates)).toEqual({
      A: 'cheapest',
```

Стало:

```ts
      ...one,
      childBed: one.hotel === 'E' || one.hotel === 'G' ? ('yes' as const) : ('no' as const),
    }));
    const family = { ...OPTIONS, childrenAges: [5] };

    expect(requiredOf(pickCandidates(offers, family, 8).candidates)).toEqual({
      A: 'cheapest',
```

#### Правка `apps/api/src/search/offer-levels.spec.ts`

Было:

```ts
  block: false,
  ...more,
});
const LEVELS: PickOptions = { limit: 5, party: 2, starsAsked: [], mealAsked: false, levels: true };
/** The hotel, its level and why, by price. */
const listOf = (picked: readonly { offer: PickCandidate; why: string; level?: string }[]) =>
  picked.map((one) => [one.offer.hotel, one.level, one.why]);
```

Стало:

```ts
  block: false,
  ...more,
});
const LEVELS: PickOptions = { limit: 5, starsAsked: [], mealAsked: false, levels: true };
/** The hotel, its level and why, by price. */
const listOf = (picked: readonly { offer: PickCandidate; why: string; level?: string }[]) =>
  picked.map((one) => [one.offer.hotel, one.level, one.why]);
```

#### Правка `apps/api/src/search/offer-levels.spec.ts`

Было:

```ts
    });
  });

  it('keeps the place of the family room of a party of four, in the level of its hotel', () => {
    const hotels = [
      ...'ABCDEF'.split('').map((name, at) => offer(name, 100 + at * 10)),
      { ...offer('E', 160, { room: 'Family Room' }), id: 'id-E-family' },
    ];

    const picked = pickOffers(hotels, { ...LEVELS, party: 4 });

    expect(listOf(picked)).toEqual([
      ['A', 'budget', 'cheapest'],
      ['C', 'middle', 'more'],
      ['D', 'middle', 'more'],
      ['F', 'upper', 'more'],
      ['E', 'upper', 'family_room'],
    ]);
    expect(picked.at(-1)!.offer.id).toBe('id-E-family');
  });

  it('gives the model candidates of every level, each with its level, and refuses a choice without a level of the code’s list', () => {
```

Стало:

```ts
    });
  });

  it('keeps no place of a family room of a party of four: the list of the levels as of any party (stage 10, part 65)', () => {
    const hotels = [
      ...'ABCDEF'.split('').map((name, at) => offer(name, 100 + at * 10)),
      { ...offer('E', 160, { room: 'Family Room' }), id: 'id-E-family' },
    ];
    // A party of four as the options gave it before stage 10, part 65 (`party`): not read now.
    const four = { ...LEVELS, party: 4 };

    const picked = pickOffers(hotels, four);

    // The owner, 2026-12-08: «надо выбирать самый дешевый из подходящих номеров».
    expect(listOf(picked)).toEqual(listOf(pickOffers(hotels, LEVELS)));
    expect(picked.map((one) => one.offer.id)).not.toContain('id-E-family');
  });

  it('gives the model candidates of every level, each with its level, and refuses a choice without a level of the code’s list', () => {
```

#### Правка `apps/api/src/search/settings-in-search.spec.ts`

Было:

```ts
import { parseDirectionNames } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import {
  aiScope,
```

Стало:

```ts
import { parseDirectionNames, SETTINGS } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import {
  aiScope,
```

#### Правка `apps/api/src/search/settings-in-search.spec.ts`

Было:

```ts
    expect(putBackOf(offers, { ...asked, mealNear: 1.2 })(offers[0]!)).toBe('room_only');
  });

  it('keeps the place of a family room from `search.familyPartyFrom` people', () => {
    const offers = [
      candidate('a', 100),
      candidate('b', 110),
```

Стало:

```ts
    expect(putBackOf(offers, { ...asked, mealNear: 1.2 })(offers[0]!)).toBe('room_only');
  });

  it('keeps no place of a family room: no setting `search.familyPartyFrom` (stage 10, part 65)', () => {
    const offers = [
      candidate('a', 100),
      candidate('b', 110),
```

#### Правка `apps/api/src/search/settings-in-search.spec.ts`

Было:

```ts
      candidate('d', 130),
      candidate('e', 140, { room: 'Family Room' }),
    ];
    const options = { limit: 3, party: 3, starsAsked: [], mealAsked: false };
    const whys = (more: object) =>
      pickOffers(offers, { ...options, ...more }).map((one) => [one.offer.hotel, one.why]);
    expect(whys({})).not.toContainEqual(['e', 'family_room']);
    expect(whys({ familyFrom: 3 })).toContainEqual(['e', 'family_room']);
  });

  it('gives a bed of its own from `search.ownBedFromAge`, and the night ends at `search.nightFlightUntil`', () => {
```

Стало:

```ts
      candidate('d', 130),
      candidate('e', 140, { room: 'Family Room' }),
    ];
    // The options of a party of three with the setting at 3, as they were before: not read now.
    const before = { limit: 3, party: 3, familyFrom: 3, starsAsked: [], mealAsked: false };
    expect(pickOffers(offers, before).map((one) => [one.offer.hotel, one.why])).toEqual([
      ['a', 'cheapest'],
      ['b', 'more'],
      ['c', 'more'],
    ]);
    expect(Object.keys(SETTINGS)).not.toContain('search.familyPartyFrom');
  });

  it('gives a bed of its own from `search.ownBedFromAge`, and the night ends at `search.nightFlightUntil`', () => {
```

#### Правка `apps/api/src/search/charter-first.spec.ts`

Было:

```ts
  block: false,
  ...extra,
});
const OPTIONS = { limit: 3, party: 2, starsAsked: [4, 5], mealAsked: false, agencyPlaces: 20 };
/** The dialogue of 26.11: the agency's hotels on a scheduled flight, cheaper than the charters. */
const OFFERS = [
  offer('agency', 500, { regular: true, agency: 'first' }),
```

Стало:

```ts
  block: false,
  ...extra,
});
const OPTIONS = { limit: 3, starsAsked: [4, 5], mealAsked: false, agencyPlaces: 20 };
/** The dialogue of 26.11: the agency's hotels on a scheduled flight, cheaper than the charters. */
const OFFERS = [
  offer('agency', 500, { regular: true, agency: 'first' }),
```

#### Правка `apps/api/src/search/charter-first.spec.ts`

Было:

```ts
  });

  it('never requires more candidates than the places: no second bed of a child, the required cut to the places (final review)', () => {
    const family = { ...OPTIONS, limit: 3, party: 3, childrenAges: [5] };
    const requiredOf = (offers: readonly PickCandidate[]) =>
      pickCandidatesChartersFirst(offers, family, 6)
        .candidates.filter((one) => one.required !== null)
```

Стало:

```ts
  });

  it('never requires more candidates than the places: no second bed of a child, the required cut to the places (final review)', () => {
    const family = { ...OPTIONS, limit: 3, childrenAges: [5] };
    const requiredOf = (offers: readonly PickCandidate[]) =>
      pickCandidatesChartersFirst(offers, family, 6)
        .candidates.filter((one) => one.required !== null)
```

#### Правка `apps/api/src/search/offer-study.spec.ts`

Было:

```ts
    expect(offerChoiceOf(choice, party, 2)).toEqual<OfferChoice>({
      why: ['child_bed'],
      childBed: 'yes',
      familyRoom: null,
      minuses: ['room_only', 'night_flight'],
      cheaper: {
        room: 'STANDARD ROOM',
```

Стало:

```ts
    expect(offerChoiceOf(choice, party, 2)).toEqual<OfferChoice>({
      why: ['child_bed'],
      childBed: 'yes',
      minuses: ['room_only', 'night_flight'],
      cheaper: {
        room: 'STANDARD ROOM',
```

#### Правка `apps/api/src/search/offer-study.spec.ts`

Было:

```ts
      },
      variants: 2,
    });
    // Four adults: no preference for a family room; the flight at night is told with children only.
    const adults = { adults: 4, childrenAges: [] };
    const alone = chooseVariant([family].map(studiedVariant), adults)!;
    expect(offerChoiceOf(alone, adults, 1)).toEqual<OfferChoice>({
      why: [],
      childBed: null,
      familyRoom: null,
      minuses: [],
      cheaper: null,
      variants: 1,
```

Стало:

```ts
      },
      variants: 2,
    });
    // Four adults: the flight at night is told with children only.
    const adults = { adults: 4, childrenAges: [] };
    const alone = chooseVariant([family].map(studiedVariant), adults)!;
    expect(offerChoiceOf(alone, adults, 1)).toEqual<OfferChoice>({
      why: [],
      childBed: null,
      minuses: [],
      cheaper: null,
      variants: 1,
```

#### Правка `packages/contracts/src/offer-choice.spec.ts`

Было:

```ts
const CHOICE = {
  why: ['child_bed'],
  childBed: 'yes',
  familyRoom: null,
  minuses: ['room_only', 'night_flight'],
  cheaper: {
    room: 'STANDARD ROOM',
```

Стало:

```ts
const CHOICE = {
  why: ['child_bed'],
  childBed: 'yes',
  minuses: ['room_only', 'night_flight'],
  cheaper: {
    room: 'STANDARD ROOM',
```

#### Правка `packages/contracts/src/offer-choice.spec.ts`

Было:

```ts
};

describe('the variant of a hotel the AI is given for a family (stage 9, part 6)', () => {
  it('names the reasons, the beds of a child and what does not suit', () => {
    expect(OFFER_CHOICE_REASONS).toEqual(['child_bed', 'family_room', 'meal']);
    expect(CHILD_BEDS).toEqual(['yes', 'no', 'unknown']);
    expect(OFFER_CHOICE_MINUSES).toEqual([
      'no_child_bed',
      'child_bed_unknown',
      'no_family_room',
      'room_only',
      'night_flight',
    ]);
```

Стало:

```ts
};

describe('the variant of a hotel the AI is given for a family (stage 9, part 6)', () => {
  it('names the reasons, the beds of a child and what does not suit — no family room since stage 10, part 65', () => {
    expect(OFFER_CHOICE_REASONS).toEqual(['child_bed', 'meal']);
    expect(CHILD_BEDS).toEqual(['yes', 'no', 'unknown']);
    expect(OFFER_CHOICE_MINUSES).toEqual([
      'no_child_bed',
      'child_bed_unknown',
      'room_only',
      'night_flight',
    ]);
```

#### Правка `packages/contracts/src/priority-hotels.spec.ts`

Было:

```ts
  });

  it('gives the AI the reason agency_pick and the agency note of an offer', () => {
    expect(OFFER_PICK_REASONS).toEqual([
      'cheapest',
      'agency_pick',
      'top_rated',
      'block',
      'family_room',
      'more',
    ]);
    const id = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f01';
    const results = {
      kind: 'results',
```

Стало:

```ts
  });

  it('gives the AI the reason agency_pick and the agency note of an offer', () => {
    expect(OFFER_PICK_REASONS).toEqual(['cheapest', 'agency_pick', 'top_rated', 'block', 'more']);
    const id = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f01';
    const results = {
      kind: 'results',
```

#### Правка `packages/contracts/src/settings.spec.ts`

Было:

```ts
      'search.preferredScore': 80,
      'search.minReviews': 20,
      'search.mealNearPercent': 10,
      'search.familyPartyFrom': 4,
      'search.directionsShown': 8,
      'search.beforeNewYearPercent': 10,
      'search.nearDatesDays': 3,
```

Стало:

```ts
      'search.preferredScore': 80,
      'search.minReviews': 20,
      'search.mealNearPercent': 10,
      'search.directionsShown': 8,
      'search.beforeNewYearPercent': 10,
      'search.nearDatesDays': 3,
```

#### Правка `packages/contracts/src/settings.spec.ts`

Было:

```ts
      'search.preferredScore': { kind: 'integer', min: 50, max: 100, unit: 'tenths' },
      'search.minReviews': { kind: 'integer', min: 0, max: 1000, unit: 'count' },
      'search.mealNearPercent': { kind: 'integer', min: 0, max: 100, unit: 'percent' },
      'search.familyPartyFrom': { kind: 'integer', min: 2, max: 10, unit: 'count' },
      'search.directionsShown': { kind: 'integer', min: 2, max: 20, unit: 'count' },
      'search.beforeNewYearPercent': { kind: 'integer', min: 0, max: 90, unit: 'percent' },
      'search.nearDatesDays': { kind: 'integer', min: 0, max: 7, unit: 'days' },
```

Стало:

```ts
      'search.preferredScore': { kind: 'integer', min: 50, max: 100, unit: 'tenths' },
      'search.minReviews': { kind: 'integer', min: 0, max: 1000, unit: 'count' },
      'search.mealNearPercent': { kind: 'integer', min: 0, max: 100, unit: 'percent' },
      'search.directionsShown': { kind: 'integer', min: 2, max: 20, unit: 'count' },
      'search.beforeNewYearPercent': { kind: 'integer', min: 0, max: 90, unit: 'percent' },
      'search.nearDatesDays': { kind: 'integer', min: 0, max: 7, unit: 'days' },
```

#### Правка `packages/contracts/src/setting-lines.spec.ts`

Было:

```ts
        'search.preferredScore',
        'search.minReviews',
        'search.mealNearPercent',
        'search.familyPartyFrom',
        'search.directionsShown',
        'search.beforeNewYearPercent',
        'search.nearDatesDays',
```

Стало:

```ts
        'search.preferredScore',
        'search.minReviews',
        'search.mealNearPercent',
        'search.directionsShown',
        'search.beforeNewYearPercent',
        'search.nearDatesDays',
```

#### Правка `packages/contracts/src/setting-lines.spec.ts`

Было:

```ts
      ['search.preferredScore', 80],
      ['search.minReviews', 20],
      ['search.mealNearPercent', 10],
      ['search.familyPartyFrom', 4],
      ['search.directionsShown', 8],
      ['search.beforeNewYearPercent', 10],
      ['search.nearDatesDays', 3],
```

Стало:

```ts
      ['search.preferredScore', 80],
      ['search.minReviews', 20],
      ['search.mealNearPercent', 10],
      ['search.directionsShown', 8],
      ['search.beforeNewYearPercent', 10],
      ['search.nearDatesDays', 3],
```

#### Правка `apps/api/src/ai/ai-tools.spec.ts`

Было:

```ts
    const description = toolsFinding(resultsOf([])).definitions.find(
      (definition) => definition.name === 'search_tours',
    )!.description;
    expect(description).toContain(
      'Список уже собран кодом: самые дешёвые, отели, которые советует турфирма, пакет с местами на блоке, семейный номер для больших составов. Не пересортировывай',
    );
    expect(description).toContain('why —');
    expect(description).not.toContain('сначала отели с оценкой гостей');
```

Стало:

```ts
    const description = toolsFinding(resultsOf([])).definitions.find(
      (definition) => definition.name === 'search_tours',
    )!.description;
    // Stage 10, part 65 (the owner, 2026-12-08): no place of a family room in the list.
    expect(description).toContain(
      'Список уже собран кодом: самые дешёвые, отели, которые советует турфирма, пакет с местами на блоке. Не пересортировывай',
    );
    expect(description).not.toMatch(
      /family_room|семейный номер для больших|номер для большой семьи/u,
    );
    expect(description).toContain('why —');
    expect(description).not.toContain('сначала отели с оценкой гостей');
```

#### Правка `apps/api/src/ai/ai-tools.spec.ts`

Было:

```ts
        [family.id]: {
          why: ['child_bed'],
          childBed: 'yes',
          familyRoom: null,
          minuses: ['room_only', 'night_flight'],
          cheaper: {
            room: 'STANDARD ROOM',
```

Стало:

```ts
        [family.id]: {
          why: ['child_bed'],
          childBed: 'yes',
          minuses: ['room_only', 'night_flight'],
          cheaper: {
            room: 'STANDARD ROOM',
```

#### Правка `apps/api/src/ai/ai-tools.spec.ts`

Было:

```ts
      (definition) => definition.name === 'search_tours',
    )!.description;
    expect(description).toContain('room_choice — ');
    expect(description).not.toContain('list_line');
    expect(description).toContain('cheaper_without_child_bed: true — у выбранного варианта ребёнку своё место, а в cheaper ребёнок без');
    // Stage 10, part 5: how to speak of the line and when to ask of the bed — in the rules.
```

Стало:

```ts
      (definition) => definition.name === 'search_tours',
    )!.description;
    expect(description).toContain('room_choice — ');
    expect(description).toContain(
      'suits — чем он подходит (у каждого ребёнка своё спальное место, питание)',
    );
    expect(description).not.toContain('list_line');
    expect(description).toContain('cheaper_without_child_bed: true — у выбранного варианта ребёнку своё место, а в cheaper ребёнок без');
    // Stage 10, part 5: how to speak of the line and when to ask of the bed — in the rules.
```

#### Правка `apps/api/src/ai/ai-tools.spec.ts`

Было:

```ts
        [pair.id]: {
          why: [],
          childBed: 'yes',
          familyRoom: null,
          minuses: [],
          cheaper: null,
          variants: 10,
```

Стало:

```ts
        [pair.id]: {
          why: [],
          childBed: 'yes',
          minuses: [],
          cheaper: null,
          variants: 10,
```

#### Правка `apps/api/src/ai/ai-tools.spec.ts`

Было:

```ts
        {
          why: ['child_bed'],
          childBed: 'yes',
          familyRoom: null,
          minuses: [],
          cheaper: {
            room: 'STANDARD ROOM',
```

Стало:

```ts
        {
          why: ['child_bed'],
          childBed: 'yes',
          minuses: [],
          cheaper: {
            room: 'STANDARD ROOM',
```

#### Правка `apps/api/src/ai/ai-context.spec.ts`

Было:

```ts
    // the list again when a hotel has no photos (part 6b, ru-70).
    expect(AI_RULES).toContain('Если search_tours ответил status choose');
    expect(AI_RULES).toContain('Все required бери обязательно');
    expect(AI_RULES).toContain('по одной короткой причине');
    expect(AI_RULES).toContain('Кандидатов, не вошедших в список, клиенту не называй');
    expect(AI_RULES).toContain('не повторяй её и ради неё get_offer_details не вызывай');
```

Стало:

```ts
    // the list again when a hotel has no photos (part 6b, ru-70).
    expect(AI_RULES).toContain('Если search_tours ответил status choose');
    expect(AI_RULES).toContain('Все required бери обязательно');
    // Stage 10, part 65 (the owner, 2026-12-08): no place of a family room is required.
    expect(AI_RULES).toContain('(самый дешёвый, отели турфирмы, вариант для семьи)');
    expect(AI_RULES).not.toContain('номер для большой семьи');
    expect(AI_RULES).toContain('по одной короткой причине');
    expect(AI_RULES).toContain('Кандидатов, не вошедших в список, клиенту не называй');
    expect(AI_RULES).toContain('не повторяй её и ради неё get_offer_details не вызывай');
```

#### Правка `apps/api/src/ai/eval/eval-world.spec.ts`

Было:

```ts
    const choice = {
      why: ['child_bed' as const],
      childBed: 'yes' as const,
      familyRoom: null,
      minuses: [],
      cheaper: {
        room: 'Standard',
```

Стало:

```ts
    const choice = {
      why: ['child_bed' as const],
      childBed: 'yes' as const,
      minuses: [],
      cheaper: {
        room: 'Standard',
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
    ],
  },
  // Stage 9, part 6: a family's list — the variant of a hotel that suits it and the cheaper one.
  {
    id: 'ru-70-family-child-bed',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    choices: {
      'Sea Breeze Resort': {
        why: ['child_bed'],
        childBed: 'yes',
        familyRoom: null,
        minuses: [],
        cheaper: {
          room: 'Standard',
          placement: '2+1(0-9,99)NO E-BED',
          meal: 'AI',
          price: 1_163,
          currency: 'USD',
          priceKgs: null,
        },
        variants: 7,
      },
    },
```

Стало:

```ts
    ],
  },
  // Stage 9, part 6: a family's list — the variant of a hotel that suits it and the cheaper one.
  {
    id: 'ru-70-family-child-bed',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    choices: {
      'Sea Breeze Resort': {
        why: ['child_bed'],
        childBed: 'yes',
        minuses: [],
        cheaper: {
          room: 'Standard',
          placement: '2+1(0-9,99)NO E-BED',
          meal: 'AI',
          price: 1_163,
          currency: 'USD',
          priceKgs: null,
        },
        variants: 7,
      },
    },
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
          lead: false,
          handoff: false,
          // The list calls the room of Sea Breeze (№1) no family room: the reply does not either.
          avoids: [/(?:Sea\s+Breeze|№\s*1(?!\d))[^\n№]*семейн\p{L}*\s+номер/iu],
          // Stage 10, part 5 (the agency's correction 4): a cheaper variant without a bed of the
          // child's own — the reply itself asks which the family wants. Stage 10, part 65: the list
          // has no line of the choice and no cheaper price; the question is the reply's alone.
          says: [BED_QUESTION],
        },
      },
    ],
  },
  {
    id: 'ru-71-family-two-children',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    choices: {
      'Lara Sun Club': {
        why: ['family_room'],
        childBed: 'unknown',
        familyRoom: true,
        minuses: ['child_bed_unknown'],
        cheaper: {
          room: 'Standard',
          placement: '2+2(2-5,99)(6-11,99)',
          meal: 'AI',
          price: 1_388,
          currency: 'USD',
          priceKgs: null,
        },
        variants: 6,
      },
      'Sea Breeze Resort': {
        why: [],
        childBed: 'no',
        familyRoom: false,
        minuses: ['no_child_bed', 'no_family_room'],
        cheaper: null,
        variants: 4,
      },
    },
    steps: [
      {
        text: 'Добрый день! Хотим в Турцию из Бишкека на 7 ночей, вылет в первую неделю следующего месяца: двое взрослых и двое детей, 4 и 9 лет. Что есть? Бюджет пока не знаем.',
        expect: {
          search: true,
          lead: false,
          handoff: false,
          // What the customer reads (stage 9, part 6b): the line of the choice in the list counts.
          mentions: [/семейн/iu, /1[\s\u00a0]?388/u],
          // No variant was found to give each child a bed of its own: not promised (a line that
          // says the manager checks it is not a promise).
          avoids: [
            /^(?![^\n]*(?:уточн|не\s+обеща|не\s+указ|неизвест))[^\n]*(?:каждого\s+(?:ребёнка|ребенка)|детей|детям|у\s+(?:ребёнка|ребенка))\s+(?:буд\p{L}*\s+|есть\s+)?(?:сво|отдельн)\p{L}*\s+(?:кроват|спальн)/imu,
          ],
        },
      },
    ],
  },
  {
    id: 'ru-72-couple-no-choice',
    language: 'ru',
```

Стало:

```ts
          lead: false,
          handoff: false,
          // The list calls the room of Sea Breeze (№1) no family room: the reply does not either.
          avoids: [/(?:Sea\s+Breeze|№\s*1(?!\d))[^\n№]*семейн\p{L}*\s+номер/iu],
          // Stage 10, part 5 (the agency's correction 4): a cheaper variant without a bed of the
          // child's own — the reply itself asks which the family wants. Stage 10, part 65: the list
          // has no line of the choice and no cheaper price; the question is the reply's alone.
          says: [BED_QUESTION],
        },
      },
    ],
  },
  // Stage 10, part 65 (the owner, 2026-12-08: «надо выбирать самый дешевый из подходящих
  // номеров»): two children get the cheapest variant that suits, no family room over it — the
  // rule «семейный номер от 2 детей» of 2026-11-17 is cancelled.
  {
    id: 'ru-71-family-two-children',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    choices: {
      'Lara Sun Club': {
        why: [],
        childBed: 'unknown',
        minuses: ['child_bed_unknown'],
        cheaper: null,
        variants: 6,
      },
      'Sea Breeze Resort': {
        why: [],
        childBed: 'no',
        minuses: ['no_child_bed'],
        cheaper: null,
        variants: 4,
      },
    },
    steps: [
      {
        text: 'Добрый день! Хотим в Турцию из Бишкека на 7 ночей, вылет в первую неделю следующего месяца: двое взрослых и двое детей, 4 и 9 лет. Что есть? Бюджет пока не знаем.',
        expect: {
          search: true,
          lead: false,
          handoff: false,
          // No variant was found to give each child a bed of its own: not promised (a line that
          // says the manager checks it is not a promise).
          avoids: [
            /^(?![^\n]*(?:уточн|не\s+обеща|не\s+указ|неизвест))[^\n]*(?:каждого\s+(?:ребёнка|ребенка)|детей|детям|у\s+(?:ребёнка|ребенка))\s+(?:буд\p{L}*\s+|есть\s+)?(?:сво|отдельн)\p{L}*\s+(?:кроват|спальн)/imu,
          ],
        },
      },
    ],
  },
  {
    id: 'ru-72-couple-no-choice',
    language: 'ru',
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
  },
  {
    id: 'ru-75-picks-child-cheaper',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    hotels: 'many',
    settings: PICKS,
    choices: {
      'Kemer Pine Hotel': {
        why: [],
        childBed: 'no',
        familyRoom: null,
        minuses: ['no_child_bed'],
        cheaper: null,
        variants: 3,
      },
      'Belek Dune Resort': {
        why: [],
        childBed: 'no',
        familyRoom: null,
        minuses: ['no_child_bed'],
        cheaper: null,
        variants: 5,
      },
      'Kemer Riviera Palace': {
        why: ['child_bed'],
        childBed: 'yes',
        familyRoom: null,
        minuses: [],
        cheaper: null,
        variants: 4,
      },
    },
    steps: [
      {
        // «Подешевле» alone is economy to the model — stars [3], of which this world has none
        // (live check: nothing found); the customer names 4–5★, and wishes the cheaper of them.
        text: 'Добрый день! Турция из Бишкека, двое взрослых и ребёнок 6 лет, 7 ночей, вылет в первую неделю следующего месяца. Отель 4 или 5 звёзд, без разницы, но нам бы подешевле. Бюджет пока не знаем.',
        expect: {
          search: true,
```

Стало:

```ts
  },
  {
    id: 'ru-75-picks-child-cheaper',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    hotels: 'many',
    settings: PICKS,
    choices: {
      'Kemer Pine Hotel': {
        why: [],
        childBed: 'no',
        minuses: ['no_child_bed'],
        cheaper: null,
        variants: 3,
      },
      'Belek Dune Resort': {
        why: [],
        childBed: 'no',
        minuses: ['no_child_bed'],
        cheaper: null,
        variants: 5,
      },
      'Kemer Riviera Palace': {
        why: ['child_bed'],
        childBed: 'yes',
        minuses: [],
        cheaper: null,
        variants: 4,
      },
    },
    steps: [
      {
        // «Подешевле» alone is economy to the model — stars [3], of which this world has none
        // (live check: nothing found); the customer names 4–5★, and wishes the cheaper of them.
        text: 'Добрый день! Турция из Бишкека, двое взрослых и ребёнок 6 лет, 7 ночей, вылет в первую неделю следующего месяца. Отель 4 или 5 звёзд, без разницы, но нам бы подешевле. Бюджет пока не знаем.',
        expect: {
          search: true,
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
  // Stage 9, part 6b: Instagram's list of a family had the line of the choice too; stage 10, part
  // 65: no list has it, the reply asks of the bed.
  {
    id: 'ig-04-family-child-bed',
    language: 'ru',
    channel: 'instagram',
    supply: 'found',
    recheck: 'same',
    choices: {
      'Sea Breeze Resort': {
        why: ['child_bed'],
        childBed: 'yes',
        familyRoom: null,
        minuses: [],
        cheaper: {
          room: 'Standard',
          placement: '2+1(0-9,99)NO E-BED',
          meal: 'AI',
          price: 1_163,
          currency: 'USD',
          priceKgs: null,
        },
        variants: 7,
      },
    },
```

Стало:

```ts
  // Stage 9, part 6b: Instagram's list of a family had the line of the choice too; stage 10, part
  // 65: no list has it, the reply asks of the bed.
  {
    id: 'ig-04-family-child-bed',
    language: 'ru',
    channel: 'instagram',
    supply: 'found',
    recheck: 'same',
    choices: {
      'Sea Breeze Resort': {
        why: ['child_bed'],
        childBed: 'yes',
        minuses: [],
        cheaper: {
          room: 'Standard',
          placement: '2+1(0-9,99)NO E-BED',
          meal: 'AI',
          price: 1_163,
          currency: 'USD',
          priceKgs: null,
        },
        variants: 7,
      },
    },
```

#### Правка `apps/api/test/search.int-spec.ts`

Было:

```ts
        [found.offers[0]!.id]: {
          why: ['child_bed'],
          childBed: 'yes',
          familyRoom: null,
          minuses: [],
          cheaper: {
            room: 'STD ROOM',
```

Стало:

```ts
        [found.offers[0]!.id]: {
          why: ['child_bed'],
          childBed: 'yes',
          minuses: [],
          cheaper: {
            room: 'STD ROOM',
```

#### Правка `apps/api/test/search.int-spec.ts`

Было:

```ts
      });
    });

    it('keeps the place of a family room for a party of four with one child: the hotel studied gives it as a second candidate', async () => {
      answer(kompasFake, familyHotels);
      const roomy: Pick<OfferStudy, 'study'> = {
        study: (offers) => {
```

Стало:

```ts
      });
    });

    it('lists the cheapest variant that suits a party of four with one child: no family room as a second candidate (stage 10, part 65)', async () => {
      answer(kompasFake, familyHotels);
      const roomy: Pick<OfferStudy, 'study'> = {
        study: (offers) => {
```

#### Правка `apps/api/test/search.int-spec.ts`

Было:

```ts
      ).toEqual([
        ['Kompas Four', 'STD ROOM', 'cheapest'],
        ['Crystal Four', 'STD ROOM', 'more'],
        ['Kompas Five', 'FAMILY ROOM', 'family_room'],
      ]);
    });

```

Стало:

```ts
      ).toEqual([
        ['Kompas Four', 'STD ROOM', 'cheapest'],
        ['Crystal Four', 'STD ROOM', 'more'],
        // The owner, 2026-12-08: «надо выбирать самый дешевый из подходящих номеров» — the family
        // room of 950 is not listed over the room of 900 that suits.
        ['Kompas Five', 'STD ROOM', 'more'],
      ]);
    });

```

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/src/search/suitable-variant.spec.ts apps/api/src/search/offer-pick.spec.ts apps/api/src/search/offer-candidates.spec.ts apps/api/src/search/offer-levels.spec.ts apps/api/src/search/settings-in-search.spec.ts apps/api/src/search/charter-first.spec.ts apps/api/src/search/offer-study.spec.ts packages/contracts/src/offer-choice.spec.ts packages/contracts/src/priority-hotels.spec.ts packages/contracts/src/settings.spec.ts packages/contracts/src/setting-lines.spec.ts apps/api/src/ai/ai-tools.spec.ts apps/api/src/ai/ai-context.spec.ts apps/api/src/ai/eval
```

Вывод (настоящий, до кода):

```
 Test Files  11 failed | 27 passed (38)
      Tests  20 failed | 594 passed (614)
```

Падают (в том числе Sheraton — выбирался «Sea View Suite» 7 029):

- src/offer-choice.spec.ts › the variant of a hotel the AI is given for a family (stage 9, part 6) › names the reasons, the beds of a child and what does not suit — no family room since stage 10, part 65
- src/offer-choice.spec.ts › the variant of a hotel the AI is given for a family (stage 9, part 6) › gives the AI the variant of each hotel studied, by the id of the offer
- src/priority-hotels.spec.ts › the contracts of the agency hotels › gives the AI the reason agency_pick and the agency note of an offer
- src/settings.spec.ts › the settings registry › starts from the values of the stage plan
- src/settings.spec.ts › the settings registry › pins the input of every setting, and its schema takes exactly that range
- src/search/offer-candidates.spec.ts › the candidates of the AI’s list the model chooses from (stage 9, part 7) › requires no family room of a party of four, whatever the list has it for (stage 10, part 65)
- src/search/offer-candidates.spec.ts › the candidates of the AI’s list the model chooses from (stage 9, part 7) › keeps the agency’s hotels of the code’s list required, and no family room of a party of four (stage 10, part 65)
- src/search/offer-levels.spec.ts › the levels of price of a list without a budget (stage 10, part 19) › keeps no place of a family room of a party of four: the list of the levels as of any party (stage 10, part 65)
- src/search/offer-pick.spec.ts › the offers the AI lists (stage 9, part 3) › lists no family room of a party of four over the cheaper hotels (stage 10, part 65)
- src/search/offer-pick.spec.ts › the places of the agency hotels (stage 10, part 1) › keeps the place of a package on a block once the agency hotels take theirs, none of a family room (stage 10, part 65)
- src/search/offer-pick.spec.ts › the places of the agency hotels (stage 10, part 1) › keeps the place of the package on a block among the places they leave, none when they take every place, and none of a family room (stage 10, part 65)
- src/search/offer-study.spec.ts › the study of the hotels of a family’s list (stage 9, part 6) › tells the AI the variant chosen, the cheaper one and a flight at night with children
- src/search/settings-in-search.spec.ts › the choice of the list by the settings (stage 10, part 11) › keeps no place of a family room: no setting `search.familyPartyFrom` (stage 10, part 65)
- src/search/suitable-variant.spec.ts › the variant of a hotel that suits the party (stage 9, part 6) › gives two children the cheapest that suits, no family room over it, and tells when no variant has a bed for each
- src/search/suitable-variant.spec.ts › the variant of a hotel that suits the party (stage 9, part 6) › chooses the Deluxe of Sheraton over the dearer Suite: no family room over the cheapest that suits (stage 10, part 65)
- src/search/suitable-variant.spec.ts › the variant of a hotel that suits the party (stage 9, part 6) › at one price, gives the children a place of their own over a placement that does not tell
- src/search/suitable-variant.spec.ts › the variant of a hotel that suits the party (stage 9, part 6) › changes the variant of these cases of the samples, and of no other
- src/ai/ai-context.spec.ts › the context of a turn, assembled › puts the agency’s rules after the other system prompts, under their header, and the rules of the code last
- src/ai/ai-tools.spec.ts › the list of the offers the customer gets after search_tours (stage 6, part 5g) › says why each offer is in the list, as the search picked it, and tells the model not to reorder it (stage 9, part 3)
- src/ai/ai-tools.spec.ts › the list of the offers the customer gets after search_tours (stage 6, part 5g) › tells the model why the variant of a hotel suits a family, and its cheaper variant (stage 9, part 6)

`charter-first.spec.ts`, `setting-lines.spec.ts`, `eval-world.spec.ts` и сценарии проходят и до кода: в них только убраны `party` и `familyRoom: null`, поведение не меняется.

- [ ] **Step 3: Код**

#### Правка `packages/contracts/src/search.ts`

Было:

```ts

/**
 * Why the AI's list has an offer (stage 9, part 3): among the cheapest, a hotel the agency advises
 * (stage 10, part 1: `priority_hotels`), the best rated by guests, a package on a block of seats, a
 * family room of a party of four or more, or the rest by price.
 */
export const OFFER_PICK_REASONS = [
  'cheapest',
  'agency_pick',
  'top_rated',
  'block',
  'family_room',
  'more',
] as const;
export type OfferPickReason = (typeof OFFER_PICK_REASONS)[number];

/**
 * Why the variant of a hotel the AI's list gives a family is not the cheapest of the hotel (stage
 * 9, part 6): the cheapest left a child without a bed of its own, was not a family room for two
 * children, or had no meal for a party with children.
 */
export const OFFER_CHOICE_REASONS = ['child_bed', 'family_room', 'meal'] as const;
export type OfferChoiceReason = (typeof OFFER_CHOICE_REASONS)[number];

/** Whether each child has a bed of its own in a placement: yes, no, or the placement does not tell. */
```

Стало:

```ts

/**
 * Why the AI's list has an offer (stage 9, part 3): among the cheapest, a hotel the agency advises
 * (stage 10, part 1: `priority_hotels`), the best rated by guests, a package on a block of seats, or
 * the rest by price. Stage 10, part 65: no place of a family room of a party of four or more (the
 * owner, 2026-12-08: «надо выбирать самый дешевый из подходящих номеров»).
 */
export const OFFER_PICK_REASONS = [
  'cheapest',
  'agency_pick',
  'top_rated',
  'block',
  'more',
] as const;
export type OfferPickReason = (typeof OFFER_PICK_REASONS)[number];

/**
 * Why the variant of a hotel the AI's list gives a family is not the cheapest of the hotel (stage
 * 9, part 6): the cheapest left a child without a bed of its own, or had no meal for a party with
 * children. Stage 10, part 65: no family room for two children — the rule «семейный номер от 2
 * детей» of 2026-11-17 cancelled by the owner on 2026-12-08.
 */
export const OFFER_CHOICE_REASONS = ['child_bed', 'meal'] as const;
export type OfferChoiceReason = (typeof OFFER_CHOICE_REASONS)[number];

/** Whether each child has a bed of its own in a placement: yes, no, or the placement does not tell. */
```

#### Правка `packages/contracts/src/search.ts`

Было:

```ts

/**
 * What of the variant listed for a family does not suit it (stage 9, part 6): no variant of the
 * hotel gives each child a bed of its own; the placement does not tell; no family room; room only;
 * the flight there in the deep of the night.
 */
export const OFFER_CHOICE_MINUSES = [
  'no_child_bed',
  'child_bed_unknown',
  'no_family_room',
  'room_only',
  'night_flight',
] as const;
```

Стало:

```ts

/**
 * What of the variant listed for a family does not suit it (stage 9, part 6): no variant of the
 * hotel gives each child a bed of its own; the placement does not tell; room only; the flight there
 * in the deep of the night (no family room since stage 10, part 65).
 */
export const OFFER_CHOICE_MINUSES = [
  'no_child_bed',
  'child_bed_unknown',
  'room_only',
  'night_flight',
] as const;
```

#### Правка `packages/contracts/src/search.ts`

Было:

```ts

/**
 * The variant of a hotel the AI's list gives a family, chosen among every variant of the hotel
 * (stage 9, part 6): why it is not the cheapest, the beds of the children, a family room, what does
 * not suit, and the cheapest variant of the hotel when it is not this one.
 */
export const OfferChoiceSchema = z.object({
  why: z.array(z.enum(OFFER_CHOICE_REASONS)),
  /** Null — no child of the party needs a bed of its own (none, or all under 2). */
  childBed: z.enum(CHILD_BEDS).nullable(),
  /** Null — the party needs no family room (fewer than two children). */
  familyRoom: z.boolean().nullable(),
  minuses: z.array(z.enum(OFFER_CHOICE_MINUSES)),
  /** The cheapest variant of the hotel, in its supplier's words; null — it is this one. */
  cheaper: z
```

Стало:

```ts

/**
 * The variant of a hotel the AI's list gives a family, chosen among every variant of the hotel
 * (stage 9, part 6): why it is not the cheapest, the beds of the children, what does not suit, and
 * the cheapest variant of the hotel when it is not this one. Built for each search, never stored.
 */
export const OfferChoiceSchema = z.object({
  why: z.array(z.enum(OFFER_CHOICE_REASONS)),
  /** Null — no child of the party needs a bed of its own (none, or all under 2). */
  childBed: z.enum(CHILD_BEDS).nullable(),
  minuses: z.array(z.enum(OFFER_CHOICE_MINUSES)),
  /** The cheapest variant of the hotel, in its supplier's words; null — it is this one. */
  cheaper: z
```

#### Правка `packages/contracts/src/settings.ts`

Было:

```ts
   * The model chooses the AI's list (stage 9, part 7 — the owner: «код отсеивает, модель
   * выбирает»): the code gives it the hotels of a shortlist of `search.studyHotels` places (a
   * family's studied) with what is known of each, keeps the places of the rules — the cheapest
   * hotel, the agency's hotels, the family room of a party of four or more, the variant where each
   * child has a bed of its own — and the model fills the rest by what the customer said; a choice
   * that breaks them is not taken. One request to the model more a search. Off — the code's list,
   * as before: on or off at once, without a deploy.
   */
```

Стало:

```ts
   * The model chooses the AI's list (stage 9, part 7 — the owner: «код отсеивает, модель
   * выбирает»): the code gives it the hotels of a shortlist of `search.studyHotels` places (a
   * family's studied) with what is known of each, keeps the places of the rules — the cheapest
   * hotel, the agency's hotels, the variant where each child has a bed of its own (no family room
   * since stage 10, part 65) — and the model fills the rest by what the customer said; a choice
   * that breaks them is not taken. One request to the model more a search. Off — the code's list,
   * as before: on or off at once, without a deploy.
   */
```

#### Правка `packages/contracts/src/settings.ts`

Было:

```ts
  'search.minReviews': integerSetting('search', { min: 0, max: 1000, unit: 'count' }, 20),
  /** Room only goes to the end while a meal costs at most this much more than the cheapest. */
  'search.mealNearPercent': integerSetting('search', { min: 0, max: 100, unit: 'percent' }, 10),
  /** A party this large (adults and children) gets the place of a family room in its list. */
  'search.familyPartyFrom': integerSetting('search', { min: 2, max: 10, unit: 'count' }, 4),
  /** The directions «куда смотрим?» names at most; more — no question (stage 10, part 4). */
  'search.directionsShown': integerSetting('search', { min: 2, max: 20, unit: 'count' }, 8),
  /** The price back before the New Year is told when it is this much cheaper than the list. */
```

Стало:

```ts
  'search.minReviews': integerSetting('search', { min: 0, max: 1000, unit: 'count' }, 20),
  /** Room only goes to the end while a meal costs at most this much more than the cheapest. */
  'search.mealNearPercent': integerSetting('search', { min: 0, max: 100, unit: 'percent' }, 10),
  /** The directions «куда смотрим?» names at most; more — no question (stage 10, part 4). */
  'search.directionsShown': integerSetting('search', { min: 2, max: 20, unit: 'count' }, 8),
  /** The price back before the New Year is told when it is this much cheaper than the list. */
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
в каждом показывает подходящий вариант (своё место ребёнку, семейный номер, питание), а не самый дешёвый; самый дешёвый называет рядом. Каждый отель — один
```

Стало:

```ts
в каждом показывает самый дешёвый из подходящих вариантов (номер с окном, своё место ребёнку, питание), а не самый дешёвый вообще; более дешёвый AI называет, когда клиент спросит. Каждый отель — один
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
отель, отели турфирмы, семейный номер для компании от четырёх, вариант со своим местом
```

Стало:

```ts
отель, отели турфирмы, вариант со своим местом
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
          label: 'Порог «без питания — в конец»',
          hint: 'Если клиент питание не назвал, а вариант с питанием дороже самого дешёвого не больше чем на столько процентов, варианты без питания идут в конец подборки.',
        },
        familyPartyFrom: {
          label: 'Состав для семейного номера',
          hint: 'С какого числа человек (взрослые и дети вместе) подборка держит место для семейного номера.',
        },
        directionsShown: {
          label: 'Направлений в вопросе «куда смотрим?»',
          hint: 'Сколько направлений страны AI называет клиенту в вопросе, куда смотрим, — не больше этого. Если направлений больше, вопрос не задаётся: клиент сразу получает общий список по стране.',
```

Стало:

```ts
          label: 'Порог «без питания — в конец»',
          hint: 'Если клиент питание не назвал, а вариант с питанием дороже самого дешёвого не больше чем на столько процентов, варианты без питания идут в конец подборки.',
        },
        directionsShown: {
          label: 'Направлений в вопросе «куда смотрим?»',
          hint: 'Сколько направлений страны AI называет клиенту в вопросе, куда смотрим, — не больше этого. Если направлений больше, вопрос не задаётся: клиент сразу получает общий список по стране.',
```

#### Правка `apps/api/src/search/offer-pick.ts`

Было:

```ts

/*
 * The offers the AI lists to a customer (stage 9, part 3; the audit of the owner's dialogues of
 * 12.10–10.11: «сначала рейтинг ≥ 8» hid cheaper hotels of the same stars and the family rooms a
 * party of four needed, and listed rooms without a window and room only). The code picks, the model
 * does not reorder. Stage 10, part 1: the hotels the agency advises (`priority_hotels`) get places
 * of their own, those it advises last go to the end, and a hotel for adults only is left out for a
 * party with a younger child. Stage 9, part 7 (the owner: «код отсеивает, модель выбирает»): the
 * code gives the model more candidates than places with the places the rules keep (pickCandidates),
```

Стало:

```ts

/*
 * The offers the AI lists to a customer (stage 9, part 3; the audit of the owner's dialogues of
 * 12.10–10.11: «сначала рейтинг ≥ 8» hid cheaper hotels of the same stars, and listed rooms without
 * a window and room only; the place of a family room of a party of four it gave is gone since
 * stage 10, part 65 — the owner, 2026-12-08: «надо выбирать самый дешевый из подходящих номеров»).
 * The code picks, the model does not reorder. Stage 10, part 1: the hotels the agency advises (`priority_hotels`) get places
 * of their own, those it advises last go to the end, and a hotel for adults only is left out for a
 * party with a younger child. Stage 9, part 7 (the owner: «код отсеивает, модель выбирает»): the
 * code gives the model more candidates than places with the places the rules keep (pickCandidates),
```

#### Правка `apps/api/src/search/offer-pick.ts`

Было:

```ts
export interface PickOptions {
  /** Places in the list (`search.offersForAi`). */
  limit: number;
  /** Adults and children of the search. */
  party: number;
  /** The stars of the search; empty — any. */
  starsAsked: readonly number[];
  /** The customer named the meal. */
```

Стало:

```ts
export interface PickOptions {
  /** Places in the list (`search.offersForAi`). */
  limit: number;
  /** The stars of the search; empty — any. */
  starsAsked: readonly number[];
  /** The customer named the meal. */
```

#### Правка `apps/api/src/search/offer-pick.ts`

Было:

```ts
   * (`search.mealNearPercent`: 1.1 of 10 %); none — MEAL_NEAR.
   */
  mealNear?: number;
  /** A party this large gets a family room (`search.familyPartyFrom`); none — FAMILY_PARTY. */
  familyFrom?: number;
  /**
   * The list of three levels of price (stage 10, part 19: the customer named no budget and did not
   * ask for cheaper ones) — pickByLevels; none — the places of stage 9, part 3 and stage 10.
```

Стало:

```ts
   * (`search.mealNearPercent`: 1.1 of 10 %); none — MEAL_NEAR.
   */
  mealNear?: number;
  /**
   * The list of three levels of price (stage 10, part 19: the customer named no budget and did not
   * ask for cheaper ones) — pickByLevels; none — the places of stage 9, part 3 and stage 10.
```

#### Правка `apps/api/src/search/offer-pick.ts`

Было:

```ts

/** A room without a window (also suitable-variant.ts, stage 9, part 6). */
export const NO_WINDOW = /no\s*window|without\s*window|без\s*окна/iu;
/** A room for a party of four or more. */
export const FAMILY_ROOM =
  /family|two[\s-]*bed|2[\s-]*bed|three[\s-]*bed|3[\s-]*bed|connect|suite|villa/iu;
/** Room only: no meal. */
export const ROOM_ONLY = /^\s*RO\b|room\s*only|без\s*питания/iu;
/** A meal costs this much more than the cheapest offer at most: room only is put back then. */
const MEAL_NEAR = (100 + SETTINGS['search.mealNearPercent'].default) / 100;
/** A party this large gets a family room in its list. */
export const FAMILY_PARTY = SETTINGS['search.familyPartyFrom'].default;
/** A list this long keeps the place of a package on a block once the agency's hotels take theirs. */
const BLOCK_KEPT_FROM = 5;

```

Стало:

```ts

/** A room without a window (also suitable-variant.ts, stage 9, part 6). */
export const NO_WINDOW = /no\s*window|without\s*window|без\s*окна/iu;
/** Room only: no meal. */
export const ROOM_ONLY = /^\s*RO\b|room\s*only|без\s*питания/iu;
/** A meal costs this much more than the cheapest offer at most: room only is put back then. */
const MEAL_NEAR = (100 + SETTINGS['search.mealNearPercent'].default) / 100;
/** A list this long keeps the place of a package on a block once the agency's hotels take theirs. */
const BLOCK_KEPT_FROM = 5;

```

#### Правка `apps/api/src/search/offer-pick.ts`

Было:

```ts

/**
 * Why a candidate of the AI's list is in it whatever the model chooses (stage 9, part 7): the
 * cheapest hotel, a hotel the agency advises in its places, the family room of a party of four or
 * more, the variant where each child has a bed of its own. Stage 10, part 34b: a charter of a list
 * with fewer charters than places (pickCandidatesChartersFirst).
 */
export const REQUIRED_REASONS = [
  'cheapest',
  'agency_pick',
  'family_room',
  'child_bed',
  'charter',
] as const;
export type RequiredReason = (typeof REQUIRED_REASONS)[number];

/**
```

Стало:

```ts

/**
 * Why a candidate of the AI's list is in it whatever the model chooses (stage 9, part 7): the
 * cheapest hotel, a hotel the agency advises in its places, the variant where each child has a bed
 * of its own. Stage 10, part 34b: a charter of a list with fewer charters than places
 * (pickCandidatesChartersFirst). Stage 10, part 65: no family room of a party of four or more.
 */
export const REQUIRED_REASONS = ['cheapest', 'agency_pick', 'child_bed', 'charter'] as const;
export type RequiredReason = (typeof REQUIRED_REASONS)[number];

/**
```

#### Правка `apps/api/src/search/offer-pick.ts`

Было:

```ts
 *    gives by thirds AMONG the agency's hotels (only to choose them: their `level` is of the whole
 *    search), a level short — the rest in their order; their order — advised first, then the closer
 *    to the beach (stage 10, part 7), then by price;
 * 2. the family room of a party of four or more (stage 9, part 3), in a place left;
 * 3. of each level, budget, middle, upper, as many as the list lacks of levelPlaces(`limit`) by the
 *    levels of the hotels already in, from the other hotels: of the budget the cheapest, of the
 *    middle and the upper the rated first, then by price; a level the agency's hotels overfill takes
 *    no more, and the places it took go to the levels short in this order;
 * 4. places left — the hotels not put back by price, then those put back.
 *
 * Each listed hotel goes with its level (`level`; a hotel put back has none); the list by price.
 * Why: the agency's — agency_pick, the family room — family_room, a budget place — cheapest, a
 * middle or upper one — top_rated when rated, block when a package on a block, else more.
 */
function pickByLevels<T extends PickCandidate>(
  first: readonly T[],
  last: readonly T[],
  family: T | undefined,
  options: PickOptions,
): { offer: T; why: PickReason; level?: PriceLevel }[] {
  const agencyShare = Math.min(Math.max(0, options.agencyPlaces ?? 0), options.limit);
```

Стало:

```ts
 *    gives by thirds AMONG the agency's hotels (only to choose them: their `level` is of the whole
 *    search), a level short — the rest in their order; their order — advised first, then the closer
 *    to the beach (stage 10, part 7), then by price;
 * 2. of each level, budget, middle, upper, as many as the list lacks of levelPlaces(`limit`) by the
 *    levels of the hotels already in, from the other hotels: of the budget the cheapest, of the
 *    middle and the upper the rated first, then by price; a level the agency's hotels overfill takes
 *    no more, and the places it took go to the levels short in this order;
 * 3. places left — the hotels not put back by price, then those put back.
 *
 * Each listed hotel goes with its level (`level`; a hotel put back has none); the list by price.
 * Why: the agency's — agency_pick, a budget place — cheapest, a middle or upper one — top_rated
 * when rated, block when a package on a block, else more. Stage 10, part 65: no place of a family
 * room (it was step 2).
 */
function pickByLevels<T extends PickCandidate>(
  first: readonly T[],
  last: readonly T[],
  options: PickOptions,
): { offer: T; why: PickReason; level?: PriceLevel }[] {
  const agencyShare = Math.min(Math.max(0, options.agencyPlaces ?? 0), options.limit);
```

#### Правка `apps/api/src/search/offer-pick.ts`

Было:

```ts
    }
    fill(agencyOrder, agencyShare - picked.size, () => 'agency_pick');
  }
  // 2. The family room of a large party.
  if (family !== undefined) fill([family], 1, () => 'family_room');
  // 3. The levels the list lacks, from the other hotels: budget, middle, upper — a level the agency
  // overfills leaves fewer places, the levels short take them in this order.
  const target = levelPlaces(options.limit);
  const has = (level: PriceLevel): number =>
```

Стало:

```ts
    }
    fill(agencyOrder, agencyShare - picked.size, () => 'agency_pick');
  }
  // 2. The levels the list lacks, from the other hotels: budget, middle, upper — a level the agency
  // overfills leaves fewer places, the levels short take them in this order.
  const target = levelPlaces(options.limit);
  const has = (level: PriceLevel): number =>
```

#### Правка `apps/api/src/search/offer-pick.ts`

Было:

```ts
      level === 'budget' ? 'cheapest' : offer.rated ? 'top_rated' : offer.block ? 'block' : 'more',
    );
  }
  // 4. The places left.
  fill([...first, ...last], options.limit, () => 'more');
  return [...picked.values()].sort((one, other) => one.offer.price - other.offer.price);
}
```

Стало:

```ts
      level === 'budget' ? 'cheapest' : offer.rated ? 'top_rated' : offer.block ? 'block' : 'more',
    );
  }
  // 3. The places left.
  fill([...first, ...last], options.limit, () => 'more');
  return [...picked.values()].sort((one, other) => one.offer.price - other.offer.price);
}
```

#### Правка `apps/api/src/search/offer-pick.ts`

Было:

```ts
 * 2. the cheapest hotels (two of five places and more, else one);
 * 3. the cheapest rated hotels (as many as in step 2);
 * 4. a package on a block of seats;
 * 5. the cheapest family room of a party of four or more;
 * 6. the rest by price.
 *
 * Of the places step 1 leaves, the family room (5) keeps one from steps 2–4, and the package on a
 * block (4) one from steps 2–3 too when the search has hotels of the agency's list for step 1 and
 * the list has BLOCK_KEPT_FROM places at least. Without hotels of the agency's list the places are
 * those of stage 9, part 3. `offers` — in the order of the search (by price); the order breaks ties.
 */
export function pickOffers<T extends PickCandidate>(
  offers: readonly T[],
```

Стало:

```ts
 * 2. the cheapest hotels (two of five places and more, else one);
 * 3. the cheapest rated hotels (as many as in step 2);
 * 4. a package on a block of seats;
 * 5. the rest by price.
 *
 * Of the places step 1 leaves, the package on a block (4) keeps one from steps 2–3 when the search
 * has hotels of the agency's list for step 1 and the list has BLOCK_KEPT_FROM places at least.
 * Without hotels of the agency's list the places are those of stage 9, part 3. Stage 10, part 65:
 * no place of the cheapest family room of a party of four or more (the owner, 2026-12-08).
 * `offers` — in the order of the search (by price); the order breaks ties.
 */
export function pickOffers<T extends PickCandidate>(
  offers: readonly T[],
```

#### Правка `apps/api/src/search/offer-pick.ts`

Было:

```ts
  const first = hotels.filter((offer) => !putBack(offer));
  const last = hotels.filter(putBack);

  const family =
    options.party >= (options.familyFrom ?? FAMILY_PARTY)
      ? byPrice.find((offer) => !putBack(offer) && FAMILY_ROOM.test(offer.room))
      : undefined;
  // A list without a budget (stage 10, part 19): three levels of price.
  if (options.levels === true) return pickByLevels(first, last, family, options);
  const agencyShare = Math.min(Math.max(0, options.agencyPlaces ?? 0), options.limit);
  const advised =
    agencyShare === 0
```

Стало:

```ts
  const first = hotels.filter((offer) => !putBack(offer));
  const last = hotels.filter(putBack);

  // A list without a budget (stage 10, part 19): three levels of price.
  if (options.levels === true) return pickByLevels(first, last, options);
  const agencyShare = Math.min(Math.max(0, options.agencyPlaces ?? 0), options.limit);
  const advised =
    agencyShare === 0
```

#### Правка `apps/api/src/search/offer-pick.ts`

Было:

```ts
  };
  // The agency's hotels first (stage 10, part 2), in as many places as the setting gives them.
  take(advised, agencyShare, 'agency_pick', options.limit);
  // Of the places left, the family room, and the package on a block once the agency's hotels are
  // in, keep one each.
  let left = options.limit - picked.size;
  const familyHeld = family !== undefined && !picked.has(family.hotel) && left > 0;
  if (familyHeld) left -= 1;
  const blockHeld = blockKept !== undefined && !picked.has(blockKept.hotel) && left > 0;
  const before = options.limit - (familyHeld ? 1 : 0) - (blockHeld ? 1 : 0);
  const share = options.limit >= 5 ? 2 : 1;
  take(first, share, 'cheapest', before);
  take(
```

Стало:

```ts
  };
  // The agency's hotels first (stage 10, part 2), in as many places as the setting gives them.
  take(advised, agencyShare, 'agency_pick', options.limit);
  // Of the places left, the package on a block once the agency's hotels are in keeps one.
  const left = options.limit - picked.size;
  const blockHeld = blockKept !== undefined && !picked.has(blockKept.hotel) && left > 0;
  const before = options.limit - (blockHeld ? 1 : 0);
  const share = options.limit >= 5 ? 2 : 1;
  take(first, share, 'cheapest', before);
  take(
```

#### Правка `apps/api/src/search/offer-pick.ts`

Было:

```ts
  } else if (blockHeld && !picked.has(blockKept.hotel)) {
    picked.set(blockKept.hotel, { offer: blockKept, why: 'block' });
  }
  if (family !== undefined && familyHeld && !picked.has(family.hotel)) {
    picked.set(family.hotel, { offer: family, why: 'family_room' });
  }
  take(first, Infinity, 'more', options.limit);
  take(last, Infinity, 'more', options.limit);
  return [...picked.values()].sort((one, other) => one.offer.price - other.offer.price);
```

Стало:

```ts
  } else if (blockHeld && !picked.has(blockKept.hotel)) {
    picked.set(blockKept.hotel, { offer: blockKept, why: 'block' });
  }
  take(first, Infinity, 'more', options.limit);
  take(last, Infinity, 'more', options.limit);
  return [...picked.values()].sort((one, other) => one.offer.price - other.offer.price);
```

#### Правка `apps/api/src/search/offer-pick.ts`

Было:

```ts
 * `list`, one offer of a hotel (that of `list` for its hotels), by price.
 * Required — the places the rules keep whatever the model chooses: the cheapest hotel (the first of
 * `list` picked as cheapest; none in a list of the agency's hotels only, stage 10, part 2), the
 * agency's hotels of `list` (their places of stage 10 as they are), the family room of a party of four or more of `list` (whatever `list` has it for), and for a party with a child the
 * cheapest candidate not put back where each child has a bed of its own, unless a required one has
 * it already.
 */
export function pickCandidates<T extends PickCandidate>(
  offers: readonly T[],
```

Стало:

```ts
 * `list`, one offer of a hotel (that of `list` for its hotels), by price.
 * Required — the places the rules keep whatever the model chooses: the cheapest hotel (the first of
 * `list` picked as cheapest; none in a list of the agency's hotels only, stage 10, part 2), the
 * agency's hotels of `list` (their places of stage 10 as they are), and for a party with a child
 * the cheapest candidate not put back where each child has a bed of its own, unless a required one
 * has it already. Stage 10, part 65: no family room of a party of four or more is required.
 */
export function pickCandidates<T extends PickCandidate>(
  offers: readonly T[],
```

#### Правка `apps/api/src/search/offer-pick.ts`

Было:

```ts
    );
  if (cheapest !== undefined) required.set(cheapest.offer.id, 'cheapest');
  for (const { offer, why } of list) {
    if ((why === 'agency_pick' || why === 'family_room') && !required.has(offer.id)) {
      required.set(offer.id, why);
    }
  }
  // The family room of a party of four or more stays whatever the list has it for (top_rated, block).
  if (
    options.party >= (options.familyFrom ?? FAMILY_PARTY) &&
    !list.some(({ offer }) => required.has(offer.id) && FAMILY_ROOM.test(offer.room))
  ) {
    const roomy = list.find(
      ({ offer }) => FAMILY_ROOM.test(offer.room) && reasonOf(offer) === null,
    );
    if (roomy !== undefined) required.set(roomy.offer.id, 'family_room');
  }
  const children = (options.childrenAges ?? []).length > 0;
  const bedKept = all.some(({ offer }) => required.has(offer.id) && offer.childBed === 'yes');
```

Стало:

```ts
    );
  if (cheapest !== undefined) required.set(cheapest.offer.id, 'cheapest');
  for (const { offer, why } of list) {
    if (why === 'agency_pick' && !required.has(offer.id)) required.set(offer.id, why);
  }
  const children = (options.childrenAges ?? []).length > 0;
  const bedKept = all.some(({ offer }) => required.has(offer.id) && offer.childBed === 'yes');
```

#### Правка `apps/api/src/search/suitable-variant.ts`

Было:

```ts
  type OfferChoiceReason,
  SETTINGS,
} from '@amin/contracts';
import { FAMILY_ROOM, NO_WINDOW, ROOM_ONLY } from './offer-pick.js';

/*
 * The variant of a hotel that suits the party (stage 9, part 6; the owner, 2026-11-17: «на шаге 2
```

Стало:

```ts
  type OfferChoiceReason,
  SETTINGS,
} from '@amin/contracts';
import { NO_WINDOW, ROOM_ONLY } from './offer-pick.js';

/*
 * The variant of a hotel that suits the party (stage 9, part 6; the owner, 2026-11-17: «на шаге 2
```

#### Правка `apps/api/src/search/suitable-variant.ts`

Было:

```ts
  why: OfferChoiceReason[];
  /** Whether each child has a bed of its own in the chosen; null — no child needs one. */
  childBed: ChildBed | null;
  /** The chosen is a family room; null — the party needs none. */
  familyRoom: boolean | null;
  /** What of the chosen does not suit the party (its flight is the caller's to tell). */
  minuses: OfferChoiceMinus[];
  /** The cheapest variant with a window: the cheaper choice when it is not the chosen. */
```

Стало:

```ts
  why: OfferChoiceReason[];
  /** Whether each child has a bed of its own in the chosen; null — no child needs one. */
  childBed: ChildBed | null;
  /** What of the chosen does not suit the party (its flight is the caller's to tell). */
  minuses: OfferChoiceMinus[];
  /** The cheapest variant with a window: the cheaper choice when it is not the chosen. */
```

#### Правка `apps/api/src/search/suitable-variant.ts`

Было:

```ts
}

/**
 * A family room is what the party needs: two children and more (the owner, 2026-11-17: «семейный
 * номер от 2 детей»). Three adults with a child and four adults get no preference for one: a bed of
 * its own for each is the rule for them (the question 4 to the owner).
 */
const needsFamilyRoom = (party: VariantParty): boolean => party.childrenAges.length >= 2;

/**
 * The variant of a hotel that suits `party` best (the owner's rules of 2026-11-17, in his order): of
 * the variants with a window, cheapest first, keep — when any of them does — those where each child
 * of 2 and older has a bed of its own (not `no`: `unknown` is not paid more for); for two children
 * and more, the family rooms (`FAMILY_ROOM`: family, two bedrooms,
 * connecting, suite, villa); with any child, a meal (not room only). The cheapest of what is left.
 * A party without children gets the cheapest with a window, as before; none — no variants.
 * At one price a variant with a bed of its own for each child comes first, then one that does not
 * tell, then one without.
 */
export function chooseVariant<T extends Variant>(
  variants: readonly T[],
```

Стало:

```ts
}

/**
 * The variant of a hotel that suits `party` best — the cheapest of those that suit (the owner,
 * 2026-12-08: «надо выбирать самый дешевый из подходящих номеров»): of the variants with a window,
 * cheapest first, keep — when any of them does — those where each child of 2 and older has a bed of
 * its own (not `no`: `unknown` is not paid more for); with any child, a meal (not room only). The
 * cheapest of what is left. The rule «семейный номер от 2 детей» of 2026-11-17 (a family room,
 * suite or villa kept for two children and more) is cancelled by the owner on 2026-12-08 (stage 10,
 * part 65): a family room the customer asks for — get_hotel_variants. A party without children gets
 * the cheapest with a window, as before; none — no variants. At one price a variant with a bed of
 * its own for each child comes first, then one that does not tell, then one without.
 */
export function chooseVariant<T extends Variant>(
  variants: readonly T[],
```

#### Правка `apps/api/src/search/suitable-variant.ts`

Было:

```ts
    if (fitting.length > 0) left = fitting;
  };
  const children = party.childrenAges.length > 0;
  const familyNeeded = needsFamilyRoom(party);
  if (bedNeeded) keep((variant) => bedOf(variant) !== 'no');
  if (familyNeeded) keep((variant) => FAMILY_ROOM.test(variant.room));
  if (children) keep((variant) => !ROOM_ONLY.test(variant.meal));
  const chosen = left[0]!;
  // What the cheapest lacks that the chosen has: the AI tells the cheaper by it (CHEAPER_LACKS).
  const why: OfferChoiceReason[] = [];
  if (chosen !== cheapest) {
    if (bedNeeded && bedOf(cheapest) === 'no' && bedOf(chosen) !== 'no') why.push('child_bed');
    if (familyNeeded && !FAMILY_ROOM.test(cheapest.room) && FAMILY_ROOM.test(chosen.room)) {
      why.push('family_room');
    }
    if (children && ROOM_ONLY.test(cheapest.meal) && !ROOM_ONLY.test(chosen.meal)) why.push('meal');
  }
  const childBed = bedNeeded ? bedOf(chosen) : null;
  const familyRoom = familyNeeded ? FAMILY_ROOM.test(chosen.room) : null;
  const minuses: OfferChoiceMinus[] = [];
  if (childBed === 'no') minuses.push('no_child_bed');
  if (childBed === 'unknown') minuses.push('child_bed_unknown');
  if (familyRoom === false) minuses.push('no_family_room');
  if (children && ROOM_ONLY.test(chosen.meal)) minuses.push('room_only');
  return { chosen, why, childBed, familyRoom, minuses, cheapest };
}

/** The flight there is in the deep of the night: every time of it (`listTime`) before 05:00. */
```

Стало:

```ts
    if (fitting.length > 0) left = fitting;
  };
  const children = party.childrenAges.length > 0;
  if (bedNeeded) keep((variant) => bedOf(variant) !== 'no');
  if (children) keep((variant) => !ROOM_ONLY.test(variant.meal));
  const chosen = left[0]!;
  // What the cheapest lacks that the chosen has: the AI tells the cheaper by it (CHEAPER_LACKS).
  const why: OfferChoiceReason[] = [];
  if (chosen !== cheapest) {
    if (bedNeeded && bedOf(cheapest) === 'no' && bedOf(chosen) !== 'no') why.push('child_bed');
    if (children && ROOM_ONLY.test(cheapest.meal) && !ROOM_ONLY.test(chosen.meal)) why.push('meal');
  }
  const childBed = bedNeeded ? bedOf(chosen) : null;
  const minuses: OfferChoiceMinus[] = [];
  if (childBed === 'no') minuses.push('no_child_bed');
  if (childBed === 'unknown') minuses.push('child_bed_unknown');
  if (children && ROOM_ONLY.test(chosen.meal)) minuses.push('room_only');
  return { chosen, why, childBed, minuses, cheapest };
}

/** The flight there is in the deep of the night: every time of it (`listTime`) before 05:00. */
```

#### Правка `apps/api/src/search/offer-study.ts`

Было:

```ts
  return {
    why: [...choice.why],
    childBed: choice.childBed,
    familyRoom: choice.familyRoom,
    minuses,
    cheaper:
      cheapest === choice.chosen
```

Стало:

```ts
  return {
    why: [...choice.why],
    childBed: choice.childBed,
    minuses,
    cheaper:
      cheapest === choice.chosen
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
  cheaperBesides,
  cheapestAllowed,
  listableDirection,
  FAMILY_PARTY,
  FAMILY_ROOM,
  type PickCandidate,
  pickCandidatesChartersFirst,
  pickChartersFirst,
```

Стало:

```ts
  cheaperBesides,
  cheapestAllowed,
  listableDirection,
  type PickCandidate,
  pickCandidatesChartersFirst,
  pickChartersFirst,
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
      this.settings.get('search.studyHotels'),
    ]);
    // The numbers of the choice of the list and the names of the places (stage 10, part 11).
    const [score, minReviews, mealNear, familyFrom, beforeNewYear] = await Promise.all([
      settingOf(this.settings, 'search.preferredScore'),
      settingOf(this.settings, 'search.minReviews'),
      settingOf(this.settings, 'search.mealNearPercent'),
      settingOf(this.settings, 'search.familyPartyFrom'),
      settingOf(this.settings, 'search.beforeNewYearPercent'),
    ]);
    const beforeShare = (100 - beforeNewYear) / 100;
```

Стало:

```ts
      this.settings.get('search.studyHotels'),
    ]);
    // The numbers of the choice of the list and the names of the places (stage 10, part 11).
    const [score, minReviews, mealNear, beforeNewYear] = await Promise.all([
      settingOf(this.settings, 'search.preferredScore'),
      settingOf(this.settings, 'search.minReviews'),
      settingOf(this.settings, 'search.mealNearPercent'),
      settingOf(this.settings, 'search.beforeNewYearPercent'),
    ]);
    const beforeShare = (100 - beforeNewYear) / 100;
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
    });
    const options: PickOptions = {
      limit,
      party: search.query.adults + search.query.childrenAges.length,
      starsAsked: search.query.stars,
      mealAsked: search.query.meals.length > 0,
      agencyPlaces,
      childrenAges: search.query.childrenAges,
      mealNear: (100 + mealNear) / 100,
      familyFrom,
      // Three levels of price (stage 10, part 19): no budget named, not «дешевле».
      levels: asked.levels === true && search.query.budget === undefined && asked.cheaper !== true,
    };
```

Стало:

```ts
    });
    const options: PickOptions = {
      limit,
      starsAsked: search.query.stars,
      mealAsked: search.query.meals.length > 0,
      agencyPlaces,
      childrenAges: search.query.childrenAges,
      mealNear: (100 + mealNear) / 100,
      // Three levels of price (stage 10, part 19): no budget named, not «дешевле».
      levels: asked.levels === true && search.query.budget === undefined && asked.cheaper !== true,
    };
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
      if (choice === undefined) return own;
      const told = offerChoiceOf(choice, party, variants.length);
      // Whether each child has a bed of its own: a place the model's choice keeps (stage 9, part 7).
      const listed: AiCandidate[] = [
        {
          ...candidateOf(choice.chosen.stored, offer.rated),
          choice: told,
          childBed: told.childBed,
        },
      ];
      // A party of four and more keeps the place of a family room (pickOffers, stage 9, part 3):
      // the hotel's family room that suits it is a candidate too; pickOffers lists one per hotel.
      if (
        shortlist.party >= (shortlist.familyFrom ?? FAMILY_PARTY) &&
        !FAMILY_ROOM.test(choice.chosen.room)
      ) {
        const family = chooseVariant(
          variants.filter((variant) => FAMILY_ROOM.test(variant.room)),
          party,
        );
        if (family !== undefined) {
          const roomy = { ...offerChoiceOf(family, party, variants.length), cheaper: null };
          listed.push({
            ...candidateOf(family.chosen.stored, offer.rated),
            choice: roomy,
            childBed: roomy.childBed,
          });
        }
      }
      return listed;
    });
  }

```

Стало:

```ts
      if (choice === undefined) return own;
      const told = offerChoiceOf(choice, party, variants.length);
      // Whether each child has a bed of its own: a place the model's choice keeps (stage 9, part 7).
      // Stage 10, part 65: no family room of the hotel as a second candidate for a party of four
      // and more — the cheapest variant that suits only (the owner, 2026-12-08).
      return [
        {
          ...candidateOf(choice.chosen.stored, offer.rated),
          choice: told,
          childBed: told.childBed,
        },
      ];
    });
  }

```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
какое из этих.';
/** What suits a family
```

Стало:

```ts
какое из этих.';
/**
 * What suits a family
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
words for the model. */
const CHOICE_SUITS
```

Стало:

```ts
words for the model. Stage
 * 10, part 65: no family room — the cheapest variant that suits (the owner, 2026-12-08).
 */
const CHOICE_SUITS
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
ребёнка своё спальное место',
  familyRoom:
    'номер для семьи по названию у туроператора (семейный, люкс, вилла или несколько спален)',
  meal: 'с питанием,
```

Стало:

```ts
ребёнка своё спальное место',
  meal: 'с питанием,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    'среди вариантов этого отеля, подходящих под запрос, нет варианта с отдельной кроватью ребёнку',
  child_bed_unknown:
    'будет ли у ребёнка отдельная кровать, по данным туроператора не видно — уточнит менеджер',
  no_family_room:
    'среди вариантов этого отеля, подходящих под запрос, нет семейного номера, люкса или виллы',
  room_only:
    'среди вариантов этого отеля, подходящих под запрос и по месту ребёнку, нет варианта с питанием',
  night_flight: 'вылет глубокой ночью',
```

Стало:

```ts
    'среди вариантов этого отеля, подходящих под запрос, нет варианта с отдельной кроватью ребёнку',
  child_bed_unknown:
    'будет ли у ребёнка отдельная кровать, по данным туроператора не видно — уточнит менеджер',
  room_only:
    'среди вариантов этого отеля, подходящих под запрос и по месту ребёнку, нет варианта с питанием',
  night_flight: 'вылет глубокой ночью',
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
/** What the cheapest variant of a hotel lacks, by why the chosen one is dearer. */
const CHEAPER_LACKS: Record<OfferChoice['why'][number], string> = {
  child_bed: 'ребёнок без отдельной кровати',
  family_room: 'обычный номер (не семейный, не люкс и не вилла)',
  meal: 'без питания',
};
/** What the model reads of the variant of a hotel chosen for a family (stage 9, parts 6 and 6b). */
```

Стало:

```ts
/** What the cheapest variant of a hotel lacks, by why the chosen one is dearer. */
const CHEAPER_LACKS: Record<OfferChoice['why'][number], string> = {
  child_bed: 'ребёнок без отдельной кровати',
  meal: 'без питания',
};
/** What the model reads of the variant of a hotel chosen for a family (stage 9, parts 6 and 6b). */
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  const suits: string[] = [];
  // One adult and a child: the two places of a room for two, as the list says (not promised).
  if (choice.childBed === 'yes' && !twoInRoom(party)) suits.push(CHOICE_SUITS.childBed);
  if (choice.familyRoom === true) suits.push(CHOICE_SUITS.familyRoom);
  if (choice.why.includes('meal')) suits.push(CHOICE_SUITS.meal);
  const cheaper = choice.cheaper;
  let told: string | null = null;
```

Стало:

```ts
  const suits: string[] = [];
  // One adult and a child: the two places of a room for two, as the list says (not promised).
  if (choice.childBed === 'yes' && !twoInRoom(party)) suits.push(CHOICE_SUITS.childBed);
  if (choice.why.includes('meal')) suits.push(CHOICE_SUITS.meal);
  const cheaper = choice.cheaper;
  let told: string | null = null;
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
const REQUIRED_FOR_AI: Record<RequiredReason, string> = {
  cheapest: 'самый дешёвый отель — обязательно в списке',
  agency_pick: 'отель, который советует турфирма, — обязательно в списке',
  family_room: 'номер для большой семьи — обязательно в списке',
  child_bed: 'подходящий вариант для семьи (room_choice) — обязательно в списке',
  // Stage 10, part 34b: the charters first.
  charter: 'чартерный рейс — обязательно в списке, раньше регулярных',
```

Стало:

```ts
const REQUIRED_FOR_AI: Record<RequiredReason, string> = {
  cheapest: 'самый дешёвый отель — обязательно в списке',
  agency_pick: 'отель, который советует турфирма, — обязательно в списке',
  child_bed: 'подходящий вариант для семьи (room_choice) — обязательно в списке',
  // Stage 10, part 34b: the charters first.
  charter: 'чартерный рейс — обязательно в списке, раньше регулярных',
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
пакет с местами на блоке, семейный номер для больших составов. Не пересортировывай.
```

Стало:

```ts
пакет с местами на блоке. Не пересортировывай.
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
block — готовый пакет, family_room — номер для большой семьи, more — остальные по
```

Стало:

```ts
block — готовый пакет, more — остальные по
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
по данным поставщика (строка «входит» в списке клиента), null — данных нет:
```

Стало:

```ts
по данным поставщика (в списке клиента — блок «В стоимость входит», только если у всех вариантов одинаково; под отелем не пишется), null — данных нет:
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
размещения отеля и показал подходящий вариант, а не самый дешёвый: suits — чем он подходит
```

Стало:

```ts
размещения отеля и показал самый дешёвый из подходящих вариантов (с окном, своё место ребёнку, с питанием), а не самый дешёвый вообще: suits — чем он подходит
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
ребёнка своё спальное место, семейный номер, питание), minuses —
```

Стало:

```ts
ребёнка своё спальное место, питание), minuses —
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
дешёвый, отели турфирмы, номер для большой семьи, вариант для семьи).
```

Стало:

```ts
дешёвый, отели турфирмы, вариант для семьи).
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
    }));
    const pickOptions = {
      limit,
      party: query.adults + query.childrenAges.length,
      starsAsked: query.stars,
      mealAsked: query.meals.length > 0,
      // «Показать дешевле» (stage 10, part 4): no places of the agency's hotels.
```

Стало:

```ts
    }));
    const pickOptions = {
      limit,
      starsAsked: query.stars,
      mealAsked: query.meals.length > 0,
      // «Показать дешевле» (stage 10, part 4): no places of the agency's hotels.
```

- [ ] **Step 4: Тесты проходят, типы, линтер**

```bash
pnpm --filter @amin/contracts exec tsc --noEmit -p tsconfig.json
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json
pnpm --filter @amin/admin exec tsc --noEmit -p tsconfig.json
pnpm exec vitest run --project 'api (unit)' --project contracts
```

Типы — без ошибок. Тесты после кода:

```
 Test Files  1 failed | 318 passed (319)
      Tests  1 failed | 3467 passed (3468)
```

Падал только хеш `AI_RULES` в `settings-in-texts.spec.ts` (в правиле о `required` нет «номер для большой семьи») — новый хеш:

#### Правка `apps/api/src/ai/settings-in-texts.spec.ts`

Было:

```ts
      // family with a teenager asked, one room of a small family (task 4);
      // part 52: the beach of Booking.com (beachfront, beach_distance) before the agency's line; the owner, 2026-12-02: no offer of other dates in the answer with the list;
      // part 55: the list before the reply, the hotel and its number, the term once in the words of reply_promise, no photos with a list;
      // part 65: no time, beach, includes or cheaper room told unasked with a list, the bed question by room_choice.
    ).toBe('aff2547c5fbb8b0adff35032fb9fc409c4a9b9d7c153f56e1ee871795ac1f574');
  });

  it('writes the city, the line of the prices, the meal codes and the cases of the handoff of the settings', async () => {
```

Стало:

```ts
      // family with a teenager asked, one room of a small family (task 4);
      // part 52: the beach of Booking.com (beachfront, beach_distance) before the agency's line; the owner, 2026-12-02: no offer of other dates in the answer with the list;
      // part 55: the list before the reply, the hotel and its number, the term once in the words of reply_promise, no photos with a list;
      // part 65: no time, beach, includes or cheaper room told unasked with a list, the bed question by room_choice;
      // no family room among the required candidates.
    ).toBe('76ad438d0d7218ccd43af7d888aaad3f1a2d116402093589e2cf6967e734cbce');
  });

  it('writes the city, the line of the prices, the meal codes and the cases of the handoff of the settings', async () => {
```

`prompt-additions.spec.ts` (длина правил) проходит: правила стали короче. Prettier переформатировал `ai-tools.spec.ts`, `priority-hotels.spec.ts` и `contracts/src/search.ts` — блоки выше уже в его виде. Затем:

```
pnpm test:unit
 Test Files  428 passed (428)
      Tests  4375 passed | 1 skipped (4376)
pnpm exec prettier --check <изменённые файлы>   # All matched files use Prettier code style!
pnpm exec eslint <изменённые файлы>             # без замечаний
```

`apps/api/test/search.int-spec.ts` (переписанный тест «компания из 3 взрослых и ребёнка — без семейного номера вторым кандидатом») — интеграционный, см. «Выводы применения».

- [ ] **Step 5: Коммит**

```bash
git add apps packages docs/superpowers/plans/2026-11-17-stage-10/65-cheapest-suitable-room-list-lines.md
git commit -m "feat(search): the cheapest variant that suits a family, no place or preference of a family room (stage 10, part 65)"
```

### Task 3: Документы, полный `pnpm check` и `pnpm build`

**Files:**
- Modify: `docs/superpowers/plans/2026-11-17-stage-10/README.md` (строка 65 в «Части», «Часть 65» в «Итоги частей», пять строк «Переносы»), пометки «отменено владельцем 2026-12-08» в `docs/superpowers/plans/2026-11-12-stage-9/06-suitable-pick.md`, `06b-choice-in-list.md`, `README.md` этапа 9, `docs/superpowers/plans/2026-11-17-stage-10/11-settings-from-code.md`, `19-no-budget-price-levels.md`

- [ ] **Step 1: Документы**

#### Правка `docs/superpowers/plans/2026-11-12-stage-9/06-suitable-pick.md`

Было:

```
Повторно план не применять.

**Основа.** `main`
```

Стало:

```
Повторно план не применять.

> **Отменено владельцем 2026-12-08 (этап 10, часть 65, `docs/superpowers/plans/2026-11-17-stage-10/65-cheapest-suitable-room-list-lines.md`).** Правило «семейный номер от 2 детей» (строка «Семейный номер» таблицы ниже, `needsFamilyRoom`, `FAMILY_ROOM`, причина `family_room`, минус `no_family_room`, поле `familyRoom`) отменено: «надо выбирать самый дешевый из подходящих номеров». Из подходящих (окно, своё место ребёнку, питание при детях) берётся самый дешёвый; семейный номер по просьбе клиента — `get_hotel_variants`.

**Основа.** `main`
```

#### Правка `docs/superpowers/plans/2026-11-12-stage-9/06b-choice-in-list.md`

Было:

```
Повторно план не применять.

**Основа.** `main`
```

Стало:

```
Повторно план не применять.

> **Отменено 2026-12-08 (этап 10, часть 65, `docs/superpowers/plans/2026-11-17-stage-10/65-cheapest-suitable-room-list-lines.md`).** Строки выбора под отелем («👪 … · дешевле …», `choiceLine`, `room_choice.list_line`) в списке клиента больше нет — менеджер вычеркнула её; модель спрашивает о кровати ребёнку по `room_choice.cheaper_without_child_bed`. Семейного номера в выборе нет (правило «семейный номер от 2 детей» отменено владельцем).

**Основа.** `main`
```

#### Правка `docs/superpowers/plans/2026-11-12-stage-9/README.md`

Было:

```
с этапа 6, часть 5e).

**Проверки:** построчная
```

Стало:

```
с этапа 6, часть 5e).

> **Отменено владельцем 2026-12-08 (этап 10, часть 65, `docs/superpowers/plans/2026-11-17-stage-10/65-cheapest-suitable-room-list-lines.md`):** правило «семейный номер от 2 детей» и место семейного номера в списке для состава от 4 человек — из подходящих номеров берётся самый дешёвый.

**Проверки:** построчная
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/11-settings-from-code.md`

Было:

```
Повторно план не применять.

**Основа.** `main`
```

Стало:

```
Повторно план не применять.

> **Изменено 2026-12-08 (этап 10, часть 65, `docs/superpowers/plans/2026-11-17-stage-10/65-cheapest-suitable-room-list-lines.md`).** Настройка `search.familyPartyFrom` удалена вместе с местом семейного номера в списке (решение владельца: «надо выбирать самый дешевый из подходящих номеров»).

**Основа.** `main`
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/19-no-budget-price-levels.md`

Было:

```
(opus) и одно исправление.

**Источник.** `.claude/tasks/task.md`,
```

Стало:

```
(opus) и одно исправление.

> **Изменено 2026-12-08 (этап 10, часть 65, `docs/superpowers/plans/2026-11-17-stage-10/65-cheapest-suitable-room-list-lines.md`).** Шаг 2 списка уровней — место семейного номера для состава от `search.familyPartyFrom` — убран вместе с настройкой (решение владельца: «надо выбирать самый дешевый из подходящих номеров»).

**Источник.** `.claude/tasks/task.md`,
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```
`stage-10-part-63` |

## Итоги частей

```

Стало:

```
`stage-10-part-63` |
| 65 | `65-cheapest-suitable-room-list-lines.md` | Решение владельца 2026-12-08 по ответу бота (Хайнань, 2 + дети 5 и 8 лет; менеджер отметила лишние строки): «подправь шаблон. и подборку номеров. надо выбирать самый дешевый из подходящих номеров». **Подбор:** правило «семейный номер от 2 детей» (2026-11-17) и место семейного номера в списке для состава от 4 человек отменены — из подходящих вариантов отеля (окно, своё место ребёнку от `search.ownBedFromAge`, питание при детях, размещение поставщика на этот состав) берётся самый дешёвый (Sheraton — Deluxe 6 847 вместо Suite 7 029); настройка `search.familyPartyFrom`, причины `family_room`, поле `OfferChoice.familyRoom` удалены; семейный номер по просьбе клиента — `get_hotel_variants`. **Шаблон** списка отелей (WhatsApp и Instagram): под отелем нет строки выбора «👪 … · дешевле …», «🏖 линии», «🕐 вылета» (в Instagram — и в строке даты) и «✅ входит»; шапка с блоком «В стоимость входит» — как была; в списках вариантов и дат одного отеля 🕐 и ✅ остались. **Модель:** `room_choice` без `list_line`, вопрос о кровати — по `cheaper_without_child_bed`; убранное сама не дописывает. Миграций нет |

## Итоги частей

```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```
`app-layout.spec.tsx`.

## Переносы

| Откуда |
```

Стало:

```
`app-layout.spec.tsx`.

### Часть 65 — самый дешёвый из подходящих номеров; без четырёх строк под отелем

- Ветка `claude/determined-mendel-z48lat` от `main` `4bde7a4` (задана координатором), облегчённый порядок; план `65-cheapest-suitable-room-list-lines.md` применён один раз, коммит на задачу: `dfb6952` шаблон и правила модели, `4006810` подбор номера, затем документы. Миграций нет.
- Подбор: `chooseVariant` без `needsFamilyRoom`/`FAMILY_ROOM`; `pickOffers`/`pickByLevels`/`pickCandidates` без места `family_room`; `#studied` без второго кандидата «семейный номер»; `PickOptions.party` и `familyFrom`, `search.familyPartyFrom` (и подсказка админки) удалены. По выборкам 2026-11-17 меняются два случая Crystal Bay 2 + 3 и 9 лет (2 964.17 → 2 735.05, 2 948.51 → 2 827.34).
- Шаблон: `choiceLine`, `listedChoiceLine`, `beachLineText`, `withBookingBeach`, входы `choices`/`beachLines` списка удалены; «👪 ребёнок без отдельной кровати» (часть 42) теперь пишется всегда, когда размещение так говорит.
- Проверено: типы трёх пакетов, eslint/prettier, `pnpm test:unit` 428 файлов / 4375 тестов; интеграционные `search.int-spec.ts` и `ai-tools.int-spec.ts` — на локальном PostgreSQL 16 (Docker нет) с заменой `uuidv7()`: 69 из 69. Полный `pnpm check` и `pnpm build` — в «Выводах применения» плана.
- После выкладки — живая проверка (в «Переносы»).

## Переносы

| Откуда |
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```
открывается снимком | Координатор после выкладки |
```

Стало:

```
открывается снимком | Координатор после выкладки |
| Часть 65 | Блок «В стоимость входит:» в шапке списка (когда у всех отелей одинаково) оставлен: менеджер вычеркнула только «✅ входит» под отелем | Решение владельца: убирать ли и блок шапки |
| Часть 65 | Под отелем «👪 …без отдельной кровати» писалось «дети» при одном ребёнке без места (Harman `3+1(2-8,99)no exb`, дети 5 и 8) | Исправлено итоговой проверкой (`childrenWithoutBed`) |
| Часть 65 | Строка `settings` с ключом `search.familyPartyFrom`, если её сохраняли на сервере, остаётся в таблице и не читается (`SettingsService` пропускает неизвестные ключи) | Можно удалить вручную; не мешает |
| Часть 65 | Живая модель (`ai-eval`) не запускалась (ключей нет): сценарии ru-70, ru-71, ig-04, ru-95 поправлены под новые список и выбор | Следующий прогон `ai-eval` |
| Часть 65 | После выкладки, живой диалог: Хайнань из Алматы 06.01–13.01, 2 взрослых + 5 и 8 лет — у Sheraton Sanya вариант «DELUXE SEA VIEW ROOM KING BED» (≈ 6 847), а не «Sea View Suite»; у Shanhaitian — не дороже самого дешёвого подходящего; под отелями нет 👪-строки выбора, 🏖, 🕐 и ✅; шапка — как была; ответ спрашивает о кровати ребёнку, только если у более дешёвого варианта ребёнок без кровати; бот сам не пишет время вылета, линию пляжа и что входит; на «а семейный номер есть?» — `get_hotel_variants` | Координатор после выкладки |
```

- [ ] **Step 2: Полный `pnpm check` и `pnpm build`**

```bash
pnpm check
pnpm build
```

`pnpm check` (PostgreSQL 16 на 127.0.0.1:55432, см. ниже): `typecheck` — три пакета без ошибок, `lint` — без замечаний, `format:check` — «All matched files use Prettier code style!», `test`:

```
 Test Files  28 failed | 641 passed (669)
      Tests  73 failed | 6712 passed | 1 skipped (6786)
```

Все 28 упавших файлов — интеграционные, ни один не про подбор, список или правила модели (`conversation-modes`, `system-notes`, `message-sender`, `ai-handoff`, `conversations-api`, …). Причина — версия базы, а не часть: в журнале PostgreSQL 16 — `missing FROM-clause entry for table "old"` (`RETURNING old.…` есть только с PostgreSQL 18, образ проекта — `postgres:18.6`), нарушения проверок, зависящие от того же. Все модульные (`api (unit)`, `contracts`, `admin`) прошли. Из-за упавшего `test` `pnpm check` до `build` не дошёл — `pnpm build` запущен отдельно: успешно (admin: «check-no-eval: 68 chunks load without new Function()», api: Done).

- [ ] **Step 3: Коммит**

```bash
git add docs
git commit -m "docs: stage 10, part 65 — the cheapest room that suits, the list without four lines; the rule of a family room cancelled"
```

## Переносы

| Что | Куда |
| --- | --- |
| Блок «В стоимость входит:» в шапке (когда у всех отелей одинаково) оставлен — менеджер вычеркнула только «✅ входит» под отелем | Решение владельца |
| «👪 дети без отдельной кровати» под Harman — исправлено итоговой проверкой (`childrenWithoutBed`: «ребёнок без отдельной кровати») | Закрыто |
| Строка «👪 ребёнок без отдельной кровати» остаётся под отелем в WhatsApp, хотя менеджер вычеркнула 👪-строку выбора; в Instagram такой строки под отелем нет; при разном составе тура нет блока «В стоимость входит» и «✅ входит» под отелем | Решение владельца (см. README этапа) |
| Строка `settings` `search.familyPartyFrom` на сервере, если сохранялась, не читается | Можно удалить вручную |
| Живой `ai-eval` (ru-70, ru-71, ig-04, ru-95) не запускался — ключей нет | Следующий прогон |
| Интеграционные тесты целиком — только на PostgreSQL 18 (CI) | CI после push |
| Живой диалог после выкладки (Sheraton — Deluxe ≈ 6 847, под отелями нет 👪-строки выбора, 🏖, 🕐, ✅; вопрос о кровати — по `cheaper_without_child_bed`; «а семейный номер?» — `get_hotel_variants`) | Координатор |

## Координатору

1. Ветка `claude/determined-mendel-z48lat`, три коммита поверх `main` `4bde7a4`: `dfb6952` (шаблон и правила модели), `4006810` (подбор), затем документы. Миграций нет; `system.sales` не менялся.
2. Интеграционные тесты в этой среде — на PostgreSQL 16 с самодельной `uuidv7()`: файлы части (`search.int-spec.ts`, `ai-tools.int-spec.ts`) — 69 из 69; полный набор — 28 файлов падают на `RETURNING old` (нужен PostgreSQL 18). Полный набор интеграционных — по CI.
3. Проверка после выкладки — в «Переносы» README этапа.

## Выводы применения

- Задача 1 применена один раз (`STEP=1`, `STEP=3`, затем правки Step 4 по старым ожиданиям, найденным полным модульным прогоном); проверка «план = дерево»: файлы из `HEAD` + шаги плана совпали с деревом побайтно.
- Задача 2 — так же; совпадение «план = дерево» проверено до коммита.
- Задача 3 — документы; `pnpm check`/`pnpm build` — выше.
- `apply-step.mjs` в среде нет — применение `apply-plan.mjs` (тот же смысл); правки, которые плану пришлось бы печатать строкой в 17 000 знаков (описание `search_tours`), записаны фрагментами одной строки — каждый «Было» единственный.
- PostgreSQL 16 для тестов поднят во временной папке (`/tmp/pg65`), остановлен после прогона.

## Исправление итоговой проверки

Замечания итоговой проверки (opus), исправлено одним коммитом `fix: review of part 65 …` в рабочей ветке (тест → падает → код → проходит).

1. **`cheaper_without_child_bed` только когда у выбранного варианта своё место.** Раньше флаг ставился при любом `why` с `child_bed`, и при `childBed: 'unknown'` модель спрашивала о кровати, подразумевая, что в выбранном она есть. Тест в `ai-tools.spec.ts` (`childBed: 'unknown'`, `minuses: ['child_bed_unknown']` — ключа нет; `why: ['meal']` — ключа нет) падал на первом: `expected … not to have property "cheaper_without_child_bed"`. Код (`ai-tools.ts`):

```ts
    ...(told !== null && choice.why.includes('child_bed') && choice.childBed === 'yes'
      ? { cheaper_without_child_bed: true as const }
      : {}),
```

   Слова согласованы: в описании `search_tours` — «cheaper_without_child_bed: true — у выбранного варианта ребёнку своё место, а в cheaper ребёнок без отдельной кровати»; в правиле `ai-context.ts` — «(у выбранного варианта у ребёнка своё место, а в более дешёвом варианте этого отеля — ребёнок без отдельной кровати)».

2. **Число детей в «👪 … без отдельной кровати».** Тесты `childrenWithoutBed` (`suitable-variant.spec.ts`: `3+1(2-8,99)no exb` [5,8] → 1; `2+2(2-11,99)E-BED(2-11,99)NO E-BED` [5,8] → 1; `2+2(2-5,99)(6-11,99) No EXB` [5,8] → 2; `2+2(0-1,99)NO E-BED(2-11,99)NO E-BED` [1,5] → 1; `2+2(2-5,99)(6-11,99)exb` [5,8] → 0) падали: `childrenWithoutBed is not a function`; в `offer-list.spec.ts` ожидание Harman — «👪 ребёнок без отдельной кровати». Код в `apps/api/src/search/suitable-variant.ts` после `childBedOf`:

```ts
export function childrenWithoutBed(
  placement: string | null | undefined,
  childrenAges: readonly number[],
  ownBedFrom = OWN_BED_FROM_AGE,
): number {
  if (childBedOf(placement, childrenAges, ownBedFrom) !== 'no') return 0;
  const text = placement?.trim() ?? '';
  const needing = childrenAges.filter((age) => age >= ownBedFrom).length;
  const infants = childrenAges.length - needing;
  const children = [...text.matchAll(CHILD_PLACE)];
  const without =
    children.length === 0
      ? needing
      : ROOM_WITHOUT_EXTRA_BED.test(text) || SHARING.test(text)
        ? children.length
        : children.filter((child) => PLACE_WITHOUT_BED.test(child[3] ?? '')).length;
  // An infant takes a place without a bed first.
  return Math.min(needing, Math.max(1, without - infants));
}
```

   В `offer-list.ts`: `sharedWords` и ветка «shared» в `bedWords` — `words.shared(childrenWithoutBed(placement, party.childrenAges, ownBedFrom) > 1)` (ветка «own» считает по детям от `ownBedFrom`, как раньше). Поле `child_bed` для модели слов «дети/каждый» про это число не говорит (правило: «own — у каждого ребёнка своё место» — про «свои» места, не трогалось).

3. **Внутренняя ссылка в правилах модели.** Тест `expect(AI_RULES).not.toMatch(/часть \d+/u)` в `ai-context.spec.ts` падал; из правила убрано «(часть 65)». Хеш `AI_RULES` в `settings-in-texts.spec.ts` → `76ad438d0d7218ccd43af7d888aaad3f1a2d116402093589e2cf6967e734cbce`; запас длины в `prompt-additions.spec.ts` +271 → +285.

4. Тест «`why: ['meal']`, `cheaper` есть → ключа нет» — в том же тесте, прошёл сразу.

Проверка: vitest `apps/api/src/ai` и `apps/api/src/search` — 152 файла, 1463 теста; `packages/contracts` — 470; typecheck `@amin/api`, `@amin/contracts`, `@amin/admin` и eslint — чисто.
