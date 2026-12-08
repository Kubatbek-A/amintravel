# Этап 10, часть 65 — самый дешёвый из подходящих номеров; без четырёх строк под отелем в списке

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок»: часть меняет список отелей и выбор номера — шаг 1 (автор) → шаг 4 (одна итоговая проверка, opus) → одно исправление → слияние. Полный `pnpm check` и `pnpm build` — один раз в конце части (задача 4).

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
3. **«👪 ребёнок без отдельной кровати»** (`bedLine`) теперь пишется под отелем всегда, когда размещение говорит «без кровати», — раньше её скрывала строка выбора. В примере Harman (`3+1(2-8,99)no exb`, дети 5 и 8) это «👪 дети без отдельной кровати»: предупреждение части 42 оставлено, как велит задание; что текст говорит «дети» про одного ребёнка без места — в «Переносы».
4. **Списки одного отеля:** «🕐» и «✅ входит» под вариантом в «вариантах одного отеля» и время и «✅» в «датах одного отеля» остаются: там они отличают варианты друг от друга, а менеджер вычеркнула их только под отелем списка отелей.
5. **Модель.** `room_choice` без `list_line`; вместо строки — `cheaper_without_child_bed: true`, когда у более дешёвого варианта отеля ребёнок без отдельной кровати (`why` содержит `child_bed` и `cheaper` есть): по нему последней строкой ответа со списком — вопрос «нужна ли ребёнку отдельная кровать или подойдёт вариант без неё (он дешевле)». Более дешёвый вариант номера, время вылета, линия пляжа, что входит — в ответе со списком сами не дописываются: только когда клиент спросил или это причина совета, связанная с его словами (`AI_RULES`). Данные для ответов клиенту не убираются.
6. **Переписанный со ссылками список Instagram** отправляется всегда (терять больше нечего): проверка «потерял строку выбора» убрана.
7. **Комментарии и доки.** Где записано правило «семейный номер от 2 детей» (комментарии кода, план 9-6) — дописано, что оно отменено владельцем 2026-12-08.

## Global Constraints

1. После каждой задачи — типы (`pnpm --filter <пакет> exec tsc --noEmit -p tsconfig.json`), eslint и prettier по изменённым файлам, затронутые тесты по одному файлу (`pnpm exec vitest run <файл>`). Полный `pnpm check` и `pnpm build` — один раз в задаче 4.
2. Живую модель (`ai-eval` с ключом) не запускать: ключей нет, сценарии только правятся (их проверяют спецификации `eval/*.spec.ts` без модели).
3. Интеграционные тесты нужны PostgreSQL (`TEST_DATABASE_ADMIN_URL`, по умолчанию `127.0.0.1:55432`); Docker в этой среде нет — что запустилось, а что нет, записано в «Выводах применения».
4. Не трогаются: миграции и `system.sales`, места отелей турфирмы и уровни цены (кроме места семейного номера), разбор размещений `childBedOf`.

Инструменты применения: `T=/tmp/claude-0/s/524875595464/scratchpad/tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/65-cheapest-suitable-room-list-lines.md`, рабочая папка — корень ветки; `node $T/apply-plan.mjs $P <задача> .`.

---

### Task 1: Шаблон — без строки выбора, линии пляжа, времени вылета и «✅ входит» под отелем; правила модели

**Files:**
- Modify: `apps/api/src/ai/offer-list.ts`, `apps/api/src/ai/list-words.ts`, `apps/api/src/ai/ai-tools.ts`, `apps/api/src/ai/ai-context.ts`, `apps/api/src/ai/hotel-facts-for-ai.ts`
- Tests: `apps/api/src/ai/offer-list.spec.ts`, `apps/api/src/ai/offer-list-kyrgyz.spec.ts`, `apps/api/src/ai/ai-tools.spec.ts`, `apps/api/src/ai/ai-context.spec.ts`, `apps/api/src/ai/hotel-facts-for-ai.spec.ts`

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
        '👪 дети без отдельной кровати',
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
    expect(description).toContain('cheaper_without_child_bed: true — в cheaper ребёнок без');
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
    ...(told !== null && choice.why.includes('child_bed')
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
cheaper_without_child_bed: true — в cheaper ребёнок без отдельной кровати. В списке клиента ничего из room_choice нет: как говорить о них
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
- Совет к подборке: один-два варианта, у каждого — причина из полей именно этого варианта (agency_advice, why, room_choice, meal, stars, departure_time, block_package, flight_kind, beachfront, beach_distance, beach_line, hotel_places, flight_seats; у кандидатов — и instant_confirmation), связанная с тем, что сказал клиент: дети и их возраст, бюджет, даты, пожелания. Например, клиент с детьми просит поспокойнее, а в agency_advice «семейный, спокойный» — «этот отель турфирма советует для спокойного отдыха с детьми». Пожеланий нет — назови сильные стороны самого отеля из этих полей; по возрасту не решай за клиента, какой отдых ему нужен. «Самый дешёвый» — единственной причиной, только если клиент просил дешевле или других причин в полях нет. Пляж, тишину, анимацию, детский клуб называй, только если они есть в agency_advice, beachfront, beach_distance, beach_line или в ответах get_offer_details и get_hotel_info. Просят ближе к морю или первую линию — советуй варианты с beachfront: true, у вариантов без beachfront — с beach_line 1; таких нет — так и скажи и назови ближайшие по beach_distance, а его нет — предложи уточнить у менеджера; «на первой линии» — только при beachfront: true или beach_line 1, при beachfront: false называй beach_distance и слово «линия» не говори; расстояний до моря не придумывай.
```

Стало:

```ts
- Совет к подборке: один-два варианта, у каждого — причина из полей именно этого варианта (agency_advice, why, room_choice, meal, stars, departure_time, block_package, flight_kind, beachfront, beach_distance, beach_line, hotel_places, flight_seats; у кандидатов — и instant_confirmation), связанная с тем, что сказал клиент: дети и их возраст, бюджет, даты, пожелания. Например, клиент с детьми просит поспокойнее, а в agency_advice «семейный, спокойный» — «этот отель турфирма советует для спокойного отдыха с детьми». Пожеланий нет — назови сильные стороны самого отеля из этих полей; по возрасту не решай за клиента, какой отдых ему нужен. «Самый дешёвый» — единственной причиной, только если клиент просил дешевле или других причин в полях нет. Пляж, тишину, анимацию, детский клуб называй, только если они есть в agency_advice, beachfront, beach_distance, beach_line или в ответах get_offer_details и get_hotel_info. Просят ближе к морю или первую линию — советуй варианты с beachfront: true, у вариантов без beachfront — с beach_line 1; таких нет — так и скажи и назови ближайшие по beach_distance, а его нет — предложи уточнить у менеджера; «на первой линии» — только при beachfront: true или beach_line 1, при beachfront: false называй beach_distance и слово «линия» не говори; расстояний до моря не придумывай. Время вылета, линию пляжа, что входит в тур и более дешёвый вариант номера в списке клиента не пишутся (часть 65): в ответе со списком сам их не дописывай — называй, когда клиент спросил или когда это причина совета, связанная с его словами.
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
- У семьи с детьми список клиента уже говорит под вариантом, чем он подходит, и более дешёвый вариант этого отеля с ценой (room_choice.list_line): не повторяй эту строку дословно и не противоречь ей — коротко посоветуй один-два варианта. Строки нет (list_line null), а cheaper есть — назови более дешёвый вариант этого отеля с ценой сам; cheaper нет — называть нечего. Спросит клиент о номере, кровати ребёнку или более дешёвом варианте — объясни по room_choice (suits, minuses, cheaper). Отдельную кровать ребёнку, семейный номер и питание обещай, только если так сказано в ответе инструмента. child_bed варианта или номера в rooms — как спит ребёнок по размещению поставщика: own — у каждого ребёнка своё место, shared — ребёнок без отдельной кровати (так и скажи в ответе со списком), unknown — размещение не говорит. На вопрос о допкровати отвечай по child_bed сразу; «уточнит менеджер» — только при unknown или без поля; что место есть, говори только при own. Если у варианта list_line называет более дешёвый вариант без отдельной кровати ребёнку, последней строкой ответа со списком спроси одним вопросом, нужна ли ребёнку отдельная кровать или подойдёт вариант без неё (он дешевле); такой строки нет или клиент уже ответил в этом диалоге — не спрашивай.
```

Стало:

```ts
- У семьи с детьми room_choice говорит, чем вариант подходит (suits), чем не подходит (minuses), и более дешёвый вариант этого отеля с ценой и тем, чем он хуже (cheaper); в списке клиента этого нет. Более дешёвый вариант сам не называй и не предлагай: называй его по cheaper, когда клиент спрашивает о номере, кровати ребёнку, цене или просит дешевле. Спросит клиент о номере, кровати ребёнку или более дешёвом варианте — объясни по room_choice (suits, minuses, cheaper). Отдельную кровать ребёнку, семейный номер и питание обещай, только если так сказано в ответе инструмента. child_bed варианта или номера в rooms — как спит ребёнок по размещению поставщика: own — у каждого ребёнка своё место, shared — ребёнок без отдельной кровати (так и скажи в ответе со списком), unknown — размещение не говорит. На вопрос о допкровати отвечай по child_bed сразу; «уточнит менеджер» — только при unknown или без поля; что место есть, говори только при own. Если у варианта списка есть room_choice.cheaper_without_child_bed (более дешёвый вариант этого отеля — ребёнок без отдельной кровати), последней строкой ответа со списком спроси одним вопросом, нужна ли ребёнку отдельная кровать или подойдёт вариант без неё (он дешевле); такого поля нет или клиент уже ответил в этом диалоге — не спрашивай.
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

Падали старые ожидания других спецификаций, которые описывали убранные строки: `offer-list-kyrgyz`, `offer-list-instagram` ×2, `offer-list-includes` ×2, `settings-in-texts` ×2 (`choiceLine` и хеш `AI_RULES`), `ai-list-flights`, `ai-model-picks`, `prompt-additions` (длина правил +271 — ровно новые знаки `ai-context.ts`), `eval/ai-eval-beach`, `eval/ai-eval` ×2 (сценарии ru-70, ig-04, ru-95 ждали строку выбора, цену «дешевле» и «🏖 1-я линия» в списке). Ожидания поправлены так (новое поведение то же, что в Step 1; в `settings-in-texts` проверка настройки `search.ownBedFromAge` переехала с `choiceLine` на строку «👪 ребёнок без отдельной кровати» списка; в интеграционном `ai-tools.int-spec.ts` — `cheaper_without_child_bed` вместо `list_line`; в подсказке админки об отелях турфирмы — что линии пляжа в списке нет):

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
    // question of the child's bed by room_choice.cheaper_without_child_bed, +271.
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
        271,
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
