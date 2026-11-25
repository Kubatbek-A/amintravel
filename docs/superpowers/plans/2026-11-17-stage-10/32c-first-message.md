# Этап 10, часть 32c — первое сообщение до списка

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок». Часть меняет то, что модель получает о ценах и датах рядом со списком, и добавляет миграцию: после неё — одна итоговая проверка (opus) всей части 32 (32a + 32b + 32c сливаются разом). Полный `pnpm check` в этой пачке не запускается (задание координатора).

**Источник.** `.claude/tasks/task-2.md`, задача 2, раздел Г (первое сообщение до списка). Разбор и решения — заметки координатора `part32-notes.md` (раздел «32c»). Основа — ветка `stage-10-part-32` после части 32b (`2e087a82`).

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. План применён один раз к ветке `stage-10-part-32` (новые файлы — `apply-step.mjs`, правки — `apply-edits.mjs` по блокам «Было/Стало»), коммит на задачу; настоящие выводы — в конце плана.

## Что выяснено в коде (ветка после 32b)

1. **Даты рядом со списком.** `search_tours` отдаёт модели `dates` (самая низкая цена каждой даты окна) и `cheapest_dates` (три самые дешёвые даты) — по всем отелям поиска (`#nearFields` → `nearDates`, иначе `#dates` → `datePrices` по всем предложениям), не по списку. В диалоге 25.11 список был только из отелей турфирмы (от 2 242 USD, без 18.01), а модель назвала «18 января от 1 666 USD» — дату и цену из `cheapest_dates`, которых в списке нет. Когда модель выбирает список (`status: choose`), даты уходят в ответе с кандидатами, до того как список составлен.
2. **`cheapest_other`.** Описание `search_tours` велит: «одной фразой скажи, что есть варианты дешевле (от этой цены, на этом курорте)» — отсюда «от 1 737 USD» в первом сообщении.
3. **Номера.** `LIST_SENT`, `CHOSEN_BY_MODEL`, `CHOICE_REFUSED` и правило кода (`AI_RULES`) велят «посоветуй один-два номера» — модель пишет «№1 советует наша турфирма» до того, как клиент увидел список (он уходит сразу после её сообщения). `AI_RULES` о списке не на все даты велит «одной строкой — другие даты из dates с ценой «от»».
4. **Город вылета.** `departureNote` (и `search_tours`, и `find_hotel_tours`) велит «Скажи об этом клиенту первой строкой и спроси, подходит ли вылет оттуда», а список собран в том же ходе и уходит сразу после ответа: клиент получает вопрос одновременно со списком (25.11 — «Да» пришло между частями списка).

## Решения (координатор, `part32-notes.md`; автор — детали)

1. **Список только из отелей турфирмы** (`cheapest_other` есть) — `dates`, `cheapest_dates` и `cheaper_date` модели не передаются (`datesBesideList`): это даты и цены предложений, которых в списке нет.
2. **Иначе** у каждой записи `cheapest_dates` — `in_list`: есть ли на эту дату вариант списка, который получил клиент (у Instagram — только поместившиеся); у такой даты `price` — самая низкая цена списка на неё. У поиска на несколько номеров (`rooms`) цены `cheapest_dates` — за один номер (`dates_room`), там только пометка, цена своя.
3. **Выбор моделью** (`status: choose`): даты больше не идут в ответе с кандидатами — они приходят в ответе `choose_offers` по выбранному списку (`PendingChoice.beside`); список, который код составил сам, — как в п. 1–2.
4. **Тексты модели.** `LIST_SENT`: «посоветуй один-два варианта с причиной из данных варианта, называя отель, а не номер (№1, №2 клиент увидит в списке после твоего ответа)»; `CHOSEN_BY_MODEL`, `CHOICE_REFUSED` — «вариант» вместо «номер». `AI_RULES`: «посоветуй один-два варианта, называя отель, а не номер: список клиент ещё не видел»; список не на все даты — «одной строкой — что есть и другие даты (какие даты и цены называть в ответе со списком — по «Как продавать»)» (+116 знаков, предел роста в `prompt-additions.spec.ts` поднят на столько же). Описание `search_tours`: `cheapest_dates` — с `in_list`; `cheapest_other` — «в ответе со списком цену и курорт не называй: одной фразой «Есть варианты дешевле, показать?»; цену и курорт назови, когда клиент спросит». Фрагмент 32a об `airline` / `tour` / `flight_airlines` / `includes` не меняется.
5. **`departureNote`** — «Скажи об этом клиенту первой строкой. Список уходит клиенту сразу после твоего сообщения: не спрашивай, подходит ли вылет, и не жди ответа.»
6. **Миграция 0071** — новая версия действующего `system.sales` с блоком «Первое сообщение со списком» в конце (как 0069: только если в тексте нет его первой строки; правленный администратором текст тоже получает блок; повтор ничего не меняет): не ссылайся на №1, №2, называй отель; даты и цены — только из списка (`in_list: true`); даты с `in_list: false` — «есть и другие даты, подсказать?»; `cheapest_other` — без цены; другой город — первой строкой и без вопроса; правило главнее строки «2-3 другие самые дешёвые даты» блока 0066 — их называй, когда клиент спросит; дальше в диалоге — номерами, как обычно. Текст — `SALES_FIRST_LIST` в `prompt-additions.ts`, тест сверяет его с миграцией.
7. **Не делается:** `cheaper_date` (соседняя дата дешевле при точной дате, часть 15) остаётся, как велит правило кода, — кроме списка только из отелей турфирмы; это решение координатора (п. 1).

## Global Constraints

1. Полный `pnpm check` не запускается (задание координатора): `pnpm typecheck`, eslint и prettier по изменённым файлам, затронутые файлы тестов по одному, `db:check`, `pnpm build`, `check-files.mjs` — 0 расхождений.
2. Живая модель, поставщики и сервер не используются.
3. Новые тексты бота — без «—» и «–» в новых местах (в `AI_RULES` — как соседние строки).

Инструменты применения: `T=/Users/gulbadam/Desktop/Own/untitled\ folder/.superpowers/stage3-wip/plan-tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/32c-first-message.md`, рабочая папка — корень ветки.

---

### Task 1: Даты и цены рядом со списком — только из списка; советовать отелем; город вылета без вопроса

**Files:**
- Create: `apps/api/src/ai/ai-first-message.spec.ts`
- Modify: `apps/api/src/ai/ai-tools.ts`, `apps/api/src/ai/ai-context.ts` (`AI_RULES`), `apps/api/src/ai/ai-tools.spec.ts`, `apps/api/src/ai/ai-model-picks.spec.ts`, `apps/api/src/ai/prompt-additions.spec.ts`, `apps/api/src/ai/settings-in-texts.spec.ts` (отпечаток `AI_RULES`), `apps/api/src/ai/ai-trip-dates.spec.ts`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/ai/ai-first-message.spec.ts`:

```ts
import {
  type OfferSummary,
  type SearchQuery,
  type SearchResults,
  type SettingKey,
  settingDefinition,
} from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { AiSearchResults } from '../search/search.service.js';
import { AI_RULES } from './ai-context.js';
import { AiTools } from './ai-tools.js';
import type { ShownOffer } from './conversation-offers.js';

/*
 * The first message with a list (stage 10, part 32c; the dialogue of 25.11: «18 января от 1 666
 * USD», «№1 советует наша турфирма», «есть варианты дешевле, от 1 737 USD» — before the customer
 * saw a list of the agency's hotels from 2 242 USD, none of the 18th): the model gets the dates and
 * the prices of the list only, the cheaper offers without a price to say, the number of no variant,
 * the city of the departure without a question.
 */

const unused = () => Promise.reject(new Error('not used by this test'));
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
const CONTEXT = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12' };
const OFFER: OfferSummary = {
  id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f01',
  supplier: 'kompas',
  hotel: 'Ramada Phuket Deevana',
  resort: 'Пхукет',
  stars: 4,
  category: '4*',
  room: 'Deluxe',
  meal: 'BB',
  checkIn: '2027-01-26',
  nights: 7,
  adults: 2,
  childrenAges: [],
  price: 2_242,
  currency: 'USD',
  priceKgs: null,
  kgsRate: null,
  hotelAvailability: 'yes',
  flightThere: 'yes',
  flightBack: 'yes',
  instantConfirmation: null,
  hotelLink: null,
  tourLink: null,
};
/** The lowest price of each date of the window, of every hotel of the search. */
const DATE_PRICES = [
  { checkIn: '2027-01-18', price: 1_666, currency: 'USD' },
  { checkIn: '2027-01-20', price: 1_800, currency: 'USD' },
  { checkIn: '2027-01-26', price: 1_990, currency: 'USD' },
  { checkIn: '2027-01-30', price: 2_100, currency: 'USD' },
];

/** An offer of the results as the conversation's current list holds it, at the place `at` + 1. */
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
  raw: { tour: 'TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Air Astana block' },
  hotelKey: null,
  createdAt: new Date('2026-11-25T05:00:00.000Z'),
  number: at + 1,
  list: 1,
  index: at + 1,
  current: true,
});

const resultsOf = (
  offers: OfferSummary[],
  more: Partial<AiSearchResults> = {},
): AiSearchResults => ({
  kind: 'results',
  searchId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00',
  partial: false,
  cached: false,
  searchedAt: '2026-11-25T05:00:00.000Z',
  suppliers: [],
  total: offers.length,
  offers,
  ...more,
});

/** The tools over a search that answers `found` (or `answer` by the query), the dates DATE_PRICES. */
function toolsOf(
  found: AiSearchResults,
  options: { answer?: (query: SearchQuery) => SearchResults; departuresTo?: string[] } = {},
) {
  let numbered = false;
  return new AiTools(
    {
      search: (query) => Promise.resolve(options.answer?.(query) ?? found),
      datePrices: () => Promise.resolve(DATE_PRICES),
      ...(options.departuresTo === undefined
        ? {}
        : { departuresTo: () => Promise.resolve(options.departuresTo!) }),
    },
    { options: unused },
    {
      number: (_id, ids) => {
        numbered = true;
        return Promise.resolve(new Map(ids.map((id, index) => [id, index + 1])));
      },
      find: unused,
      current: () => Promise.resolve(numbered ? found.offers.map(shownOf) : []),
    },
    settings,
    { create: unused },
    { active: unused },
  );
}

const SEARCH = JSON.stringify({
  departure: 'Алматы',
  country: 'Таиланд',
  resorts: [],
  check_in_from: '2027-01-15',
  check_in_to: '2027-01-31',
  nights_from: 7,
  nights_to: 7,
  adults: 2,
  children_ages: [],
  meals: [],
  stars: [],
  budget_max: null,
  budget_currency: null,
  destination: 'Пхукет',
  new_year: false,
  direction: null,
  cheaper: false,
  rooms: null,
  return_date: null,
  must_include: null,
  occasion: null,
});

describe('the dates and the prices beside the first list (stage 10, part 32c)', () => {
  it('gives a list of the agency’s hotels only no dates of other hotels, the cheaper ones without a price to say', async () => {
    const agency = resultsOf([OFFER], {
      picks: { [OFFER.id]: 'agency_pick' },
      cheapestOther: { price: 1_737, currency: 'USD', priceKgs: null, resort: 'ПХУКЕТ' },
    });

    const result = await toolsOf(agency).call('search_tours', SEARCH, CONTEXT);

    expect(result.output['cheapest_other']).toMatchObject({ price: '1 737 USD' });
    expect(result.output).not.toHaveProperty('dates');
    expect(result.output).not.toHaveProperty('cheapest_dates');
    expect(result.output).not.toHaveProperty('cheaper_date');
    const plain = await toolsOf(resultsOf([OFFER])).call('search_tours', SEARCH, CONTEXT);
    expect(plain.output['dates']).toHaveLength(4);
  });

  it('marks each cheapest date whether the list has it, a date of the list with the lowest price of the list', async () => {
    const result = await toolsOf(resultsOf([OFFER])).call('search_tours', SEARCH, CONTEXT);

    expect(result.output['cheapest_dates']).toEqual([
      { check_in: '2027-01-18', price: '1 666 USD', in_list: false },
      { check_in: '2027-01-20', price: '1 800 USD', in_list: false },
      { check_in: '2027-01-26', price: '2 242 USD', in_list: true },
    ]);
  });

  it('tells the model of the dates in the list and of the cheaper offers without their price', () => {
    const description = toolsOf(resultsOf([])).definitions.find(
      (definition) => definition.name === 'search_tours',
    )!.description;

    expect(description).toContain('in_list — есть ли на эту дату вариант списка');
    expect(description).toContain(
      'в ответе со списком цену и курорт не называй: одной фразой «Есть варианты дешевле, показать?»',
    );
    expect(description).not.toContain('от этой цены, на этом курорте');
    // Part 32a's fields as they were.
    expect(description).toContain('flight_airlines — авиакомпании прочитанных рейсов варианта');
    expect(description).toContain('includes — что входит в тур по данным поставщика');
  });
});

describe('the variants named before the customer saw the list (stage 10, part 32c)', () => {
  it('tells the model to name the hotel it advises, not its number', async () => {
    const result = await toolsOf(resultsOf([OFFER])).call('search_tours', SEARCH, CONTEXT);

    expect(String(result.output['message'])).toContain('называя отель, а не номер');
    expect(String(result.output['message'])).not.toContain('посоветуй один-два номера');
    expect(AI_RULES).toContain(
      'посоветуй один-два варианта, называя отель, а не номер: список клиент ещё не видел',
    );
    expect(AI_RULES).toContain(
      'одной строкой — что есть и другие даты (какие даты и цены называть в ответе со списком — по «Как продавать»)',
    );
    expect(AI_RULES).not.toContain('другие даты из dates с ценой «от»');
  });

  it('says the city of the departure first and asks nothing of it: the list goes at once', async () => {
    // Not sold from Bishkek: the catalog knows no such country of its departures.
    const unknown = {
      kind: 'unknown',
      field: 'country',
      values: ['Таиланд'],
      options: ['Турция'],
    } as unknown as SearchResults;
    const result = await toolsOf(resultsOf([OFFER]), {
      answer: (query) => (query.departure === 'Алматы' ? resultsOf([OFFER]) : unknown),
      departuresTo: ['Алматы'],
    }).call(
      'search_tours',
      SEARCH.replace('"departure":"Алматы"', '"departure":"Бишкек"'),
      CONTEXT,
    );

    expect(result.output).toMatchObject({ departure_used: 'Алматы', departure_changed: true });
    expect(result.output['departure_note']).toBe(
      'Из Бишкека это направление сейчас не продаётся. Варианты найдены с вылетом из Алматы. Скажи об этом клиенту первой строкой. Список уходит клиенту сразу после твоего сообщения: не спрашивай, подходит ли вылет, и не жди ответа.',
    );
  });
});
```

#### Правка `apps/api/src/ai/ai-tools.spec.ts`

Было:

```ts
      'Из Бишкека это направление сейчас не продаётся. Варианты найдены с вылетом из Алматы. Скажи об этом клиенту первой строкой и спроси, подходит ли вылет оттуда.',
```

Стало:

```ts
      'Из Бишкека это направление сейчас не продаётся. Варианты найдены с вылетом из Алматы. Скажи об этом клиенту первой строкой. Список уходит клиенту сразу после твоего сообщения: не спрашивай, подходит ли вылет, и не жди ответа.',
```

#### Правка `apps/api/src/ai/ai-model-picks.spec.ts`

Было:

```ts
const toolsWith = (
  results: AiSearchResults,
  shown: Shown,
  values: Partial<Record<SettingKey, unknown>> = { 'search.modelPicks': true },
) => {
  shown.add(OFFERS);
  return new AiTools(
    {
      search: (_query, options = {}) => {
        searched.push(options);
        return Promise.resolve(results);
      },
```

Стало:

```ts
const toolsWith = (
  results: AiSearchResults,
  shown: Shown,
  values: Partial<Record<SettingKey, unknown>> = { 'search.modelPicks': true },
  /** The lowest price of each date of the window (stage 10, part 32c); none — no dates. */
  prices?: { checkIn: string; price: number; currency: string }[],
) => {
  shown.add(OFFERS);
  return new AiTools(
    {
      search: (_query, options = {}) => {
        searched.push(options);
        return Promise.resolve(results);
      },
      ...(prices === undefined ? {} : { datePrices: () => Promise.resolve(prices) }),
```

#### Правка `apps/api/src/ai/ai-model-picks.spec.ts`

Было:

```ts
  it('takes the Cyrillic letters that look like the labels', async () => {
```

Стало:

```ts
  it('gives the dates with the list the model chose, each marked whether the list has it, not with the candidates (stage 10, part 32c)', async () => {
    const shown = new Shown();
    const context: ToolContext = { conversationId: CONVERSATION };
    const tools = toolsWith(RESULTS, shown, { 'search.modelPicks': true }, [
      { checkIn: '2026-12-02', price: 900, currency: 'USD' },
      { checkIn: '2026-12-03', price: 950, currency: 'USD' },
      { checkIn: '2026-12-05', price: 980, currency: 'USD' },
    ]);
    const week = JSON.stringify({ ...(JSON.parse(SEARCH) as object), check_in_to: '2026-12-08' });

    const choose = await tools.call('search_tours', week, context);
    expect(choose.output['status']).toBe('choose');
    expect(choose.output).not.toHaveProperty('dates');
    expect(choose.output).not.toHaveProperty('cheapest_dates');

    const result = await tools.call(
      'choose_offers',
      JSON.stringify({ labels: ['G', 'A', ' c ', 'E'] }),
      context,
    );
    expect(result.output['dates']).toHaveLength(3);
    // Every hotel of the list departs on the 3rd: the lowest price of the list, Hotel 1's.
    expect(result.output['cheapest_dates']).toEqual([
      { check_in: '2026-12-02', price: '900 USD', in_list: false },
      { check_in: '2026-12-03', price: '1 000 USD', in_list: true },
      { check_in: '2026-12-05', price: '980 USD', in_list: false },
    ]);
    expect(String(result.output['message'])).toContain('советуя один-два варианта');
  });

  it('takes the Cyrillic letters that look like the labels', async () => {
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
    // Stage 10, part 26: the phone asked by the rules of the channel, the number to create_lead, +170.
    expect(now).toBeLessThanOrEqual(
      AI_RULES_BEFORE * 1.05 + 242 + 328 + 141 + 228 + 52 + 469 + 188 + 104 + 170,
    );
```

Стало:

```ts
    // Stage 10, part 26: the phone asked by the rules of the channel, the number to create_lead, +170.
    // Stage 10, part 32c: the advice names the hotel, not its number; the other dates by the sales, +116.
    // Stage 10, part 32 (review): «варианта» for «номера» in three places, the hotel for «№2», +14.
    expect(now).toBeLessThanOrEqual(
      AI_RULES_BEFORE * 1.05 + 242 + 328 + 141 + 228 + 52 + 469 + 188 + 104 + 170 + 116 + 14,
    );
```

Отпечаток правил кода и пометка дат в прежнем тесте окна (добавлены при применении: упали после кода):

#### Правка `apps/api/src/ai/settings-in-texts.spec.ts`

Было:

```ts
      // part 30: the handoff by the rules of the handoff, the term - reply_promise.
    ).toBe('1078d4c95fd77d8310027b1da175d9f7872442a58cc043c77b3357e5dfa2d059');
```

Стало:

```ts
      // part 30: the handoff by the rules of the handoff, the term - reply_promise;
      // part 32c: the advice names the hotel, not its number, the other dates by the sales (and the review: three «варианта», «этот отель»).
    ).toBe('ca2bcada7a0960ca16fa7bbef1aed9d006e579a4e09627ea3aec52d8d43ea601');
```

#### Правка `apps/api/src/ai/ai-trip-dates.spec.ts`

Было:

```ts
    expect(result.output['cheapest_dates']).toEqual([
      { check_in: '2027-01-12', price: formatMoney(2_260, 'USD') },
      { check_in: '2027-01-09', price: formatMoney(2_400, 'USD') },
      { check_in: '2027-01-07', price: formatMoney(2_540, 'USD') },
    ]);
```

Стало:

```ts
    // Stage 10, part 32c: whether the list has the date — the current list of these tools is empty.
    expect(result.output['cheapest_dates']).toEqual([
      { check_in: '2027-01-12', price: formatMoney(2_260, 'USD'), in_list: false },
      { check_in: '2027-01-09', price: formatMoney(2_400, 'USD'), in_list: false },
      { check_in: '2027-01-07', price: formatMoney(2_540, 'USD'), in_list: false },
    ]);
```

Применение: `node $T/apply-step.mjs $P 1 1 .` и `node $T/apply-edits.mjs $P 1 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
for f in apps/api/src/ai/ai-first-message.spec.ts apps/api/src/ai/ai-tools.spec.ts apps/api/src/ai/ai-model-picks.spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |Error" | head -3; done
```

Expected: `ai-first-message` — даты у списка турфирмы, `in_list`, тексты; `ai-tools.spec` — 1 (`departure_note`); `ai-model-picks` — 1 (даты с кандидатами).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  /** The list the customer gets right after the reply; none — none is sent. */
  list?: ReplyList;
}
```

Стало:

```ts
  /** The list the customer gets right after the reply; none — none is sent. */
  list?: ReplyList;
  /**
   * The offers of the list the customer gets — of Instagram's those it holds (stage 10, part 32c:
   * the dates beside it are of these, datesBesideList).
   */
  listed?: readonly ListedDate[];
}

/** What of an offer of a list the dates beside it read (stage 10, part 32c). */
type ListedDate = Pick<ShownOffer, 'checkIn' | 'price' | 'currency'>;
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  show: (ids: readonly string[], airlines?: ReadonlyMap<string, string>) => Promise<ShownList>;
}
```

Стало:

```ts
  show: (ids: readonly string[], airlines?: ReadonlyMap<string, string>) => Promise<ShownList>;
  /**
   * The dates beside a list shown, as the reply with it reads them (stage 10, part 32c:
   * datesBesideList) — told with the list chosen, not with the candidates.
   */
  beside?: (shown: ShownList) => Promise<Record<string, unknown>>;
}
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
const LIST_SENT =
  'Список этих вариантов (даты, что входит, номера №1, №2, …, отели, питание, номер и размещение, цены, ссылки на отели) клиент получит сразу после твоего ответа — о том, что список придёт отдельно, клиенту не пиши. Сам варианты не перечисляй, цены и ссылки не пиши, оговорку о ценах не добавляй: коротко скажи, что подобрано, посоветуй один-два номера с причиной из данных варианта и задай один вопрос: какой нравится или о каком рассказать подробнее (семье или компании — о кровати ребёнку или номерах, если так велят правила) — каждое отдельной строкой, по одному предложению в строке.';
```

Стало:

```ts
const LIST_SENT =
  'Список этих вариантов (даты, что входит, номера №1, №2, …, отели, питание, номер и размещение, цены, ссылки на отели) клиент получит сразу после твоего ответа — о том, что список придёт отдельно, клиенту не пиши. Сам варианты не перечисляй, цены и ссылки не пиши, оговорку о ценах не добавляй: коротко скажи, что подобрано, посоветуй один-два варианта с причиной из данных варианта, называя отель, а не номер (№1, №2 клиент увидит в списке после твоего ответа), и задай один вопрос: какой нравится или о каком рассказать подробнее (семье или компании — о кровати ребёнку или номерах, если так велят правила) — каждое отдельной строкой, по одному предложению в строке.';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  return `${first} Варианты найдены с вылетом ${fromCity(city)}. Скажи об этом клиенту первой строкой и спроси, подходит ли вылет оттуда.`;
```

Стало:

```ts
  // Stage 10, part 32c: the list goes right after the reply — a question of the city came with it.
  return `${first} Варианты найдены с вылетом ${fromCity(city)}. Скажи об этом клиенту первой строкой. Список уходит клиенту сразу после твоего сообщения: не спрашивай, подходит ли вылет, и не жди ответа.`;
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
/** A window of the departure this long at least gets the prices of its dates (part 5i). */
const DATES_WINDOW_MIN_DAYS = 7;
```

Стало:

```ts
/**
 * The dates beside a list as the reply with it reads them (stage 10, part 32c — the dialogue of
 * 25.11: the first message named «18 января от 1 666 USD», a date and a price no offer of the list
 * had): a list of the agency's hotels only (`agencyOnly`, cheapest_other) — no `dates`,
 * `cheapest_dates` or `cheaper_date` at all, they are of the offers it does not show; else each of
 * `cheapest_dates` with `in_list` — the list the customer gets has an offer that day — and its
 * price the lowest of the list that day (`listPrices`; not of a search of several rooms, whose
 * dates are of one room). The rest as it is.
 */
function datesBesideList(
  dates: Record<string, unknown>,
  agencyOnly: boolean,
  listed: readonly ListedDate[],
  listPrices = true,
): Record<string, unknown> {
  const { dates: all, cheapest_dates: cheapest, cheaper_date: cheaper, ...rest } = dates;
  if (agencyOnly) return rest;
  const marked = Array.isArray(cheapest)
    ? (cheapest as { check_in: string; price: string }[]).map((one) => {
        const day = listed
          .filter((offer) => offer.checkIn === one.check_in)
          .sort((a, b) => a.price - b.price)[0];
        return {
          ...one,
          ...(day === undefined || !listPrices
            ? {}
            : { price: formatMoney(day.price, day.currency) }),
          in_list: day !== undefined,
        };
      })
    : undefined;
  return {
    ...(all === undefined ? {} : { dates: all }),
    ...(marked === undefined ? {} : { cheapest_dates: marked }),
    ...(cheaper === undefined ? {} : { cheaper_date: cheaper }),
    ...rest,
  };
}

/** A window of the departure this long at least gets the prices of its dates (part 5i). */
const DATES_WINDOW_MIN_DAYS = 7;
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
const CHOSEN_BY_MODEL =
  'Список составлен по твоему выбору: советуя один-два номера, назови по одной короткой причине, почему они подходят под слова клиента; список не пересказывай, метки A, B, … не упоминай. Кандидатов, которых нет в этом списке, клиенту не называй и не советуй — их нет в списке клиента.';
/** What the model is told when its choice is not taken (stage 9, part 7). */
const CHOICE_REFUSED =
  'Твой выбор не принят (choice_refused), список составлен по правилам турфирмы: советуй из его номеров, клиенту о выборе не говори, метки A, B, … не упоминай. Кандидатов, которых нет в этом списке, клиенту не называй и не советуй — их нет в списке клиента.';
```

Стало:

```ts
const CHOSEN_BY_MODEL =
  'Список составлен по твоему выбору: советуя один-два варианта, назови по одной короткой причине, почему они подходят под слова клиента; список не пересказывай, метки A, B, … не упоминай. Кандидатов, которых нет в этом списке, клиенту не называй и не советуй — их нет в списке клиента.';
/** What the model is told when its choice is not taken (stage 9, part 7). */
const CHOICE_REFUSED =
  'Твой выбор не принят (choice_refused), список составлен по правилам турфирмы: советуй из его вариантов, клиенту о выборе не говори, метки A, B, … не упоминай. Кандидатов, которых нет в этом списке, клиенту не называй и не советуй — их нет в списке клиента.';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      unchanged,
      ...(list === null ? {} : { list: await this.#withLinks(list, listed, listInput) }),
```

Стало:

```ts
      unchanged,
      // What the customer gets of the list (stage 10, part 32c): the dates beside it are of these.
      listed: inList,
      ...(list === null ? {} : { list: await this.#withLinks(list, listed, listInput) }),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    const outcome = async (shown: ShownList): Promise<ToolOutcome> => {
      const { offers, ...rest } = listOutput(shown);
      return {
        output: { ...head, offers, ...(await dates), ...rest },
```

Стало:

```ts
    // The dates beside the list shown (stage 10, part 32c): of the list only.
    const beside = async (shown: ShownList) =>
      datesBesideList(await dates, found.cheapestOther !== undefined, shown.listed ?? []);
    const outcome = async (shown: ShownList): Promise<ToolOutcome> => {
      const { offers, ...rest } = listOutput(shown);
      return {
        output: { ...head, offers, ...(await beside(shown)), ...rest },
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      show,
      ...(levels === undefined ? {} : { levels }),
    };
```

Стало:

```ts
      show,
      // The dates beside the list chosen, with it (stage 10, part 32c) — not with the candidates.
      beside,
      ...(levels === undefined ? {} : { levels }),
    };
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        ...(await dates),
        message: CHOOSE_MESSAGE,
```

Стало:

```ts
        message: CHOOSE_MESSAGE,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
            ...listOutput(shown),
            ...(told === null ? {} : { message: told }),
```

Стало:

```ts
            ...listOutput(shown),
            // The dates beside the list chosen (stage 10, part 32c).
            ...(pending.beside === undefined ? {} : await pending.beside(shown)),
            ...(told === null ? {} : { message: told }),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        const shown = await this.#showList(found.offers, found, setup);
        const { offers, ...rest } = listOutput(shown);
        return {
          output: { ...head, offers, ...(await dates), ...rest },
```

Стало:

```ts
        const shown = await this.#showList(found.offers, found, setup);
        const { offers, ...rest } = listOutput(shown);
        // The dates beside the list (stage 10, part 32c): of the list only.
        const beside = datesBesideList(
          await dates,
          found.cheapestOther !== undefined,
          shown.listed ?? [],
        );
        return {
          output: { ...head, offers, ...beside, ...rest },
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        offers,
        ...(await dates),
        ...rest,
      },
```

Стало:

```ts
        offers,
        // A date of the list marked (stage 10, part 32c); the prices of one room stay theirs.
        ...datesBesideList(await dates, false, shown.listed ?? [], false),
        ...rest,
      },
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
cheapest_dates — три самые дешёвые даты вылета окна (как советовать — в правилах).
```

Стало:

```ts
cheapest_dates — три самые дешёвые даты вылета окна: in_list — есть ли на эту дату вариант списка (тогда price — самая низкая цена списка на неё); как советовать — в правилах.
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
одной фразой скажи, что есть варианты дешевле (от этой цены, на этом курорте), и предложи показать их;
```

Стало:

```ts
в ответе со списком цену и курорт не называй: одной фразой «Есть варианты дешевле, показать?»; цену и курорт назови, когда клиент спросит;
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
посоветуй один-два номера (правило о совете ниже)
```

Стало:

```ts
посоветуй один-два варианта, называя отель, а не номер: список клиент ещё не видел (правило о совете ниже)
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
одной строкой — другие даты из dates с ценой «от».
```

Стало:

```ts
одной строкой — что есть и другие даты (какие даты и цены называть в ответе со списком — по «Как продавать»).
```

Применение: `node $T/apply-edits.mjs $P 1 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in apps/api/src/ai/ai-first-message.spec.ts apps/api/src/ai/ai-tools.spec.ts apps/api/src/ai/ai-model-picks.spec.ts apps/api/src/ai/ai-trip-dates.spec.ts apps/api/src/ai/ai-rooms-tool.spec.ts apps/api/src/ai/ai-occasion.spec.ts apps/api/src/ai/ai-turn-choice.spec.ts apps/api/src/ai/ai-list-flights.spec.ts apps/api/src/ai/ai-hotel-search-tool.spec.ts apps/api/src/ai/ai-context.spec.ts apps/api/src/ai/prompt-additions.spec.ts apps/api/src/ai/settings-in-texts.spec.ts apps/api/src/ai/ai-destinations-tool.spec.ts apps/api/src/ai/short-dash.spec.ts apps/api/src/ai/tool-schema.spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |FAIL" | head -4; done
```

Expected: `types-ok`; все проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec prettier --check
git add -A apps/api
git commit -m "feat(ai): the dates and the prices of the list only beside it, the hotel advised by its name, the city of the departure without a question

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---
### Task 2: Блок «Первое сообщение со списком» в `system.sales` — миграция 0071

**Files:**
- Create: `apps/api/drizzle/0071_sales_first_list.sql`, `apps/api/drizzle/meta/0071_snapshot.json` (копия `0070_snapshot.json` с новыми `id`/`prevId`), `apps/api/src/ai/prompt-additions-first-list.spec.ts`
- Modify: `apps/api/drizzle/meta/_journal.json`, `apps/api/src/ai/prompt-additions.ts`, счётчики миграций и версий `system.sales` — `apps/api/test/migrate.int-spec.ts`, `apps/api/test/deals-transfer.int-spec.ts`, `apps/api/test/hotel-tables.int-spec.ts`, `apps/api/test/prompts-api.int-spec.ts`, `apps/api/test/prompts-store.int-spec.ts`, `apps/api/test/ai-tables.int-spec.ts`, `apps/api/test/ai-context.int-spec.ts`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/ai/prompt-additions-first-list.spec.ts`:

```ts
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SALES_FIRST_LIST } from './prompt-additions.js';

const MIGRATION_0071 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0071_sales_first_list.sql'),
  'utf8',
);
/** The texts of a migration between `$prompt$`, in their order. */
const quotedIn = (sql: string) =>
  [...sql.matchAll(/\$prompt\$([\s\S]*?)\$prompt\$/g)].map((one) => one[1]);

describe('the block «Первое сообщение со списком» of system.sales (stage 10, part 32c)', () => {
  it('is the text of migration 0071, word for word, added to the active text once', () => {
    expect(quotedIn(MIGRATION_0071)).toEqual([SALES_FIRST_LIST, SALES_FIRST_LIST.split('\n')[0]]);
    expect(MIGRATION_0071).toContain(`WHERE "key" = 'system.sales' AND "active"`);
  });

  it('tells no number, the dates and the prices of the list only, the cheaper ones and the city without a question', () => {
    expect(SALES_FIRST_LIST).toContain('не ссылайся на №1, №2');
    expect(SALES_FIRST_LIST).toContain('in_list: true');
    expect(SALES_FIRST_LIST).toContain('«Есть и другие даты, подсказать?»');
    expect(SALES_FIRST_LIST).toContain('«Есть варианты дешевле, показать?»');
    expect(SALES_FIRST_LIST).toContain('departure_changed');
    expect(SALES_FIRST_LIST).toContain('не спрашивай, подходит ли он');
    expect(SALES_FIRST_LIST).not.toMatch(/[—–]/u);
    for (const line of SALES_FIRST_LIST.split('\n').slice(1)) {
      expect([line, line.startsWith('- ')]).toEqual([line, true]);
    }
  });
});
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
  SALES_DATES_SHORT,
  SALES_FLEXIBILITY,
```

Стало:

```ts
  SALES_DATES_SHORT,
  SALES_FIRST_LIST,
  SALES_FLEXIBILITY,
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    expect(result).toEqual({ applied: 71 });
```

Стало:

```ts
    expect(result).toEqual({ applied: 72 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      // Migration 0069 (stage 10, part 31): a charter before a scheduled flight.
      { key: 'system.sales', version: 11, active: true },
```

Стало:

```ts
      // Migration 0069 (stage 10, part 31): a charter before a scheduled flight.
      { key: 'system.sales', version: 11, active: false },
      // Migration 0071 (stage 10, part 32c): the first message with a list.
      { key: 'system.sales', version: 12, active: true },
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      { key: 'system.style', version: 4, active: true },
    ]);
    expect(await appliedRows(url)).toEqual([{ count: '71' }]);
  });
```

Стало:

```ts
      { key: 'system.style', version: 4, active: true },
    ]);
    expect(await appliedRows(url)).toEqual([{ count: '72' }]);
  });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    expect(result).toEqual({ applied: 0 });
    expect(await appliedRows(url)).toEqual([{ count: '71' }]);
```

Стало:

```ts
    expect(result).toEqual({ applied: 0 });
    expect(await appliedRows(url)).toEqual([{ count: '72' }]);
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    expect(results).toEqual([{ applied: 71 }, { applied: 0 }]);
    expect(await appliedRows(url)).toEqual([{ count: '71' }]);
```

Стало:

```ts
    expect(results).toEqual([{ applied: 72 }, { applied: 0 }]);
    expect(await appliedRows(url)).toEqual([{ count: '72' }]);
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // Stage 10, part 31: and 0069; part 32b: 0070.
    expect(await runMigrations(url)).toEqual({ applied: 17 });
```

Стало:

```ts
    // Stage 10, part 31: and 0069; part 32b: 0070; part 32c: 0071.
    expect(await runMigrations(url)).toEqual({ applied: 18 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // Stage 10, part 31: and 0069; part 32b: 0070.
    expect(await runMigrations(url)).toEqual({ applied: 16 });
```

Стало:

```ts
    // Stage 10, part 31: and 0069; part 32b: 0070; part 32c: 0071.
    expect(await runMigrations(url)).toEqual({ applied: 17 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // Stage 10, part 31: and 0069; part 32b: 0070.
    expect(await runMigrations(url)).toEqual({ applied: 11 });
```

Стало:

```ts
    // Stage 10, part 31: and 0069; part 32b: 0070; part 32c: 0071.
    expect(await runMigrations(url)).toEqual({ applied: 12 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // Stage 10, part 31: and 0069; part 32b: 0070.
    expect(await runMigrations(url)).toEqual({ applied: 9 });
```

Стало:

```ts
    // Stage 10, part 31: and 0069; part 32b: 0070; part 32c: 0071.
    expect(await runMigrations(url)).toEqual({ applied: 10 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // Stage 10, part 31: and 0069; part 32b: 0070.
    expect(await runMigrations(url)).toEqual({ applied: 20 });
```

Стало:

```ts
    // Stage 10, part 31: and 0069; part 32b: 0070; part 32c: 0071.
    expect(await runMigrations(url)).toEqual({ applied: 21 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // 0069 (stage 10, part 31): the text of 0066 and the block of the charters; before it — as was.
    expect(all.at(-1)).toMatchObject({ version: 15, active: true });
    expect(all.at(-1)!.content).toBe(`${all.at(-2)!.content}\n\n${SALES_CHARTER}`);
    const sales = all.slice(0, -1);
```

Стало:

```ts
    // 0069 (stage 10, part 31): the text of 0066 and the block of the charters; 0071 (part 32c):
    // that text and the block of the first message; before them — as was.
    expect(all.at(-1)).toMatchObject({ version: 16, active: true });
    expect(all.at(-1)!.content).toBe(`${all.at(-2)!.content}\n\n${SALES_FIRST_LIST}`);
    expect(all.at(-2)).toMatchObject({ version: 15, active: false });
    expect(all.at(-2)!.content).toBe(`${all.at(-3)!.content}\n\n${SALES_CHARTER}`);
    const sales = all.slice(0, -2);
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    await query(url, "INSERT INTO system_alerts (kind, value) VALUES ('model_rate_limited', 3)");
    expect(await appliedRows(url)).toEqual([{ count: '71' }]);
```

Стало:

```ts
    await query(url, "INSERT INTO system_alerts (kind, value) VALUES ('model_rate_limited', 3)");
    expect(await appliedRows(url)).toEqual([{ count: '72' }]);
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      // 0069 (stage 10, part 31).
      'system.sales 11 true',
```

Стало:

```ts
      // 0069 (stage 10, part 31).
      'system.sales 11 false',
      // 0071 (stage 10, part 32c).
      'system.sales 12 true',
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      { version: 20, active: false, content: was },
      { version: 21, active: true, content: now },
    ]);
  });
});
```

Стало:

```ts
      { version: 20, active: false, content: was },
      { version: 21, active: true, content: now },
    ]);
  });

  it('adds the block of the first message to the active sales once: 0071 run again changes nothing, an owner’s text gets it (stage 10, part 32c)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0070_instagram_look');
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
    const of0070 = (await sales()).find((row) => row.active)!;
    expect(of0070.content).not.toContain('Первое сообщение со списком');

    const upTo0071 = await migrationsUpTo('0071_sales_first_list');
    try {
      expect(await runMigrations(url, { migrationsFolder: upTo0071.folder })).toEqual({
        applied: 1,
      });
    } finally {
      await upTo0071.remove();
    }

    const after = await sales();
    expect(after.filter((row) => row.active)).toEqual([
      {
        version: of0070.version + 1,
        active: true,
        content: `${of0070.content}\n\n${SALES_FIRST_LIST}`,
      },
    ]);
    const sql = await readFile(join(MIGRATIONS_FOLDER, '0071_sales_first_list.sql'), 'utf8');
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      const run0071 = async () => {
        for (const statement of sql.split('--> statement-breakpoint')) {
          await client.query(statement);
        }
      };
      await run0071();
      expect(await sales()).toEqual(after);
      // An administrator's text without the block gets it, once.
      await client.query("UPDATE prompts SET active = false WHERE key = 'system.sales'");
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.sales', 50, 'Свои правила продаж.', true)",
      );
      await run0071();
      await run0071();
    } finally {
      await client.end();
    }
    expect((await sales()).filter((row) => row.active)).toEqual([
      { version: 51, active: true, content: `Свои правила продаж.\n\n${SALES_FIRST_LIST}` },
    ]);
  });
});
```

#### Правка `apps/api/test/deals-transfer.int-spec.ts`

Было:

```ts
    // 0067; part 30: 0068; part 31: 0069; part 32b: 0070).
    expect(await runMigrations(url)).toEqual({ applied: 25 });
```

Стало:

```ts
    // 0067; part 30: 0068; part 31: 0069; part 32b: 0070; part 32c: 0071).
    expect(await runMigrations(url)).toEqual({ applied: 26 });
```

#### Правка `apps/api/test/hotel-tables.int-spec.ts`

Было:

```ts
    // part 31: the charters first (0069); part 32b: the look of Instagram (0070).
    expect(reopened).toBe(31);

    const again = await runMigrations(url);

    expect(again).toEqual({ applied: 31 });
```

Стало:

```ts
    // part 31: the charters first (0069); part 32b: the look of Instagram (0070); part 32c: the
    // first message with a list (0071).
    expect(reopened).toBe(32);

    const again = await runMigrations(url);

    expect(again).toEqual({ applied: 32 });
```

#### Правка `apps/api/test/prompts-api.int-spec.ts`

Было:

```ts
      Array.from({ length: PROMPT_VERSIONS_PAGE_SIZE }, (_, index) => 31 - index),
    );
    expect(first.versions[0]).toMatchObject({ active: true, length: 'Версия 21'.length });
    expect(first.versions[0]!.createdBy).toBe(admin.manager.name);
    expect(first.nextBefore).toBe(12);
    // The first version, the second of migration 0050 (stage 9, part 1), the third of 0051 (part 3),
    // the fourth of 0056 (stage 10, part 9), the fifth of 0058 (stage 10, part 12), the sixth of
    // 0059 (stage 10, part 19), the seventh of 0061 (part 22), the eighth of 0063 (part 24), the
    // ninth of 0064 (part 25), the tenth of 0066 (part 27), the eleventh of 0069 (part 31).
    expect(second).toEqual({
      versions: [
        expect.objectContaining({ version: 11, active: false }),
```

Стало:

```ts
      Array.from({ length: PROMPT_VERSIONS_PAGE_SIZE }, (_, index) => 32 - index),
    );
    expect(first.versions[0]).toMatchObject({ active: true, length: 'Версия 21'.length });
    expect(first.versions[0]!.createdBy).toBe(admin.manager.name);
    expect(first.nextBefore).toBe(13);
    // The first version, the second of migration 0050 (stage 9, part 1), the third of 0051 (part 3),
    // the fourth of 0056 (stage 10, part 9), the fifth of 0058 (stage 10, part 12), the sixth of
    // 0059 (stage 10, part 19), the seventh of 0061 (part 22), the eighth of 0063 (part 24), the
    // ninth of 0064 (part 25), the tenth of 0066 (part 27), the eleventh of 0069 (part 31), the
    // twelfth of 0071 (part 32c).
    expect(second).toEqual({
      versions: [
        expect.objectContaining({ version: 12, active: false }),
        expect.objectContaining({ version: 11, active: false }),
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
  const versionsOf = async (key: (typeof PROMPT_KEYS)[number]) =>
```

Стало:

```ts
  // Stage 10, part 32c: the block of the first message with a list.
  const run0071 = async () => {
    const sql = (
      await readFile(new URL('../drizzle/0071_sales_first_list.sql', import.meta.url), 'utf8')
    ).split('--> statement-breakpoint');
    for (const statement of sql) await pool.query(statement);
    store.invalidate();
  };

  const versionsOf = async (key: (typeof PROMPT_KEYS)[number]) =>
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
          // Migration 0069 (stage 10, part 31): the eleventh.
          'system.sales': 11,
```

Стало:

```ts
          // Migration 0069 (stage 10, part 31): the eleventh; 0071 (part 32c): the twelfth.
          'system.sales': 12,
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
      { version: 1, active: false },
    ]);
    expect(await versionsOf('system.sales')).toEqual([
      // Migration 0069 (stage 10, part 31).
      { version: 11, active: true },
```

Стало:

```ts
      { version: 1, active: false },
    ]);
    expect(await versionsOf('system.sales')).toEqual([
      // Migration 0071 (stage 10, part 32c).
      { version: 12, active: true },
      // Migration 0069 (stage 10, part 31).
      { version: 11, active: false },
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    await run0069();
    expect((await sales()).version).toBe(11);
  });
```

Стало:

```ts
    await run0069();
    expect((await sales()).version).toBe(11);
    await run0071();
    expect((await sales()).version).toBe(12);
  });
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    ).toBe(true);
    expect(await versionsOf('system.sales')).toEqual([
      // Migration 0069 (stage 10, part 31).
      { version: 11, active: true },
```

Стало:

```ts
    ).toBe(true);
    expect(await versionsOf('system.sales')).toEqual([
      // Migration 0071 (stage 10, part 32c).
      { version: 12, active: true },
      // Migration 0069 (stage 10, part 31).
      { version: 11, active: false },
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    await run0069();
    expect(await versionsOf('system.sales')).toHaveLength(11);
```

Стало:

```ts
    await run0069();
    await run0071();
    expect(await versionsOf('system.sales')).toHaveLength(12);
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    await store.activate('system.sales', 11);
```

Стало:

```ts
    await store.activate('system.sales', 12);
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    expect(active.get('system.sales')?.version).toBe(11);
```

Стало:

```ts
    expect(active.get('system.sales')?.version).toBe(12);
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    // The sales have eleven versions since migration 0069 (stage 10, part 31).
    expect(await versionsOf('system.sales')).toEqual([
      { version: 13, active: true },
      { version: 12, active: false },
```

Стало:

```ts
    // The sales have eleven versions since migration 0069 (stage 10, part 31), twelve since 0071
    // (part 32c).
    expect(await versionsOf('system.sales')).toEqual([
      { version: 14, active: true },
      { version: 13, active: false },
      { version: 12, active: false },
```

#### Правка `apps/api/test/ai-tables.int-spec.ts`

Было:

```ts
              // 0066 (stage 10, part 27): the sales' tenth.
              'system.sales': 11,
```

Стало:

```ts
              // 0066 (stage 10, part 27): the sales' tenth; 0069: the eleventh; 0071: the twelfth.
              'system.sales': 12,
```

#### Правка `apps/api/test/ai-context.int-spec.ts`

Было:

```ts
      'system.sales': 11,
```

Стало:

```ts
      // And 0069 (part 31), 0071 (part 32c).
      'system.sales': 12,
```

Применение: `node $T/apply-step.mjs $P 2 1 .` и `node $T/apply-edits.mjs $P 2 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
for f in apps/api/src/ai/prompt-additions-first-list.spec.ts apps/api/test/migrate.int-spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |Error" | head -3; done
```

Expected: нет файла миграции 0071 и `SALES_FIRST_LIST`.

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/prompt-additions.ts`

Было:

```ts
- Клиент просит конкретную авиакомпанию или именно регулярный рейс, а в списке такого нет - скажи, что такой перелёт подберёт менеджер, и предложи передать запрос менеджеру.`;
```

Стало:

```ts
- Клиент просит конкретную авиакомпанию или именно регулярный рейс, а в списке такого нет - скажи, что такой перелёт подберёт менеджер, и предложи передать запрос менеджеру.`;

/**
 * The block migration 0071 adds to the end of the active `system.sales` (stage 10, part 32c — the
 * dialogue of 25.11: «18 января от 1 666 USD», «№1 советует наша турфирма», «есть варианты
 * дешевле, от 1 737 USD» before the customer saw the list; «спроси, подходит ли вылет» with the
 * list sent at once): the first message with a list names no number, the dates and the prices of
 * the list only (`in_list`), the cheaper offers without their price, the city of the departure
 * without a question. Only when the text has not its first line. The text of the migration, word
 * for word (prompt-additions-first-list.spec.ts).
 */
export const SALES_FIRST_LIST = `Первое сообщение со списком (дополнение к правилам выше).
- Список клиент получит сразу после твоего сообщения: пока он его не видел, не ссылайся на №1, №2 - советуя вариант, называй отель.
- В этом сообщении называй только даты и цены, которые есть в списке: у дат из cheapest_dates это in_list: true.
- Даты с in_list: false и их цены в этом сообщении не называй: скажи «Есть и другие даты, подсказать?».
- Это правило главнее строки о 2-3 других самых дешёвых датах выше: их назови, когда клиент спросит о датах.
- Есть cheapest_other: его цену и курорт не называй, одной фразой спроси «Есть варианты дешевле, показать?»; цену назови, когда клиент спросит.
- Вылет из другого города (departure_changed): скажи об этом первой строкой и не спрашивай, подходит ли он - список уходит сразу.
- Дальше в диалоге, когда клиент уже видел список, называй варианты номерами, как обычно.`;
```

Создайте `apps/api/drizzle/0071_sales_first_list.sql`:

```sql
-- By hand (stage 10, part 32c; the dialogue of 25.11: the first message with the list named a date
-- and prices no offer of the list had and its «№1» before the customer saw it, and asked whether
-- the city of the departure suited while the list went at once; the owner: the manner - by the
-- prompts): a new version of the ACTIVE `system.sales` with the block «Первое сообщение со
-- списком» at its end (src/ai/prompt-additions.ts, SALES_FIRST_LIST: the same text, a test
-- compares them), only while the text has not its first line: an administrator's text gets it
-- too, and run again the migration changes nothing. The active version off first (the partial
-- unique index of one active version allows no moment with two); the version before stays in the
-- history. No change of the schema.
CREATE TEMPORARY TABLE "prompts_0071" AS
SELECT "content" || E'\n\n' || $prompt$Первое сообщение со списком (дополнение к правилам выше).
- Список клиент получит сразу после твоего сообщения: пока он его не видел, не ссылайся на №1, №2 - советуя вариант, называй отель.
- В этом сообщении называй только даты и цены, которые есть в списке: у дат из cheapest_dates это in_list: true.
- Даты с in_list: false и их цены в этом сообщении не называй: скажи «Есть и другие даты, подсказать?».
- Это правило главнее строки о 2-3 других самых дешёвых датах выше: их назови, когда клиент спросит о датах.
- Есть cheapest_other: его цену и курорт не называй, одной фразой спроси «Есть варианты дешевле, показать?»; цену назови, когда клиент спросит.
- Вылет из другого города (departure_changed): скажи об этом первой строкой и не спрашивай, подходит ли он - список уходит сразу.
- Дальше в диалоге, когда клиент уже видел список, называй варианты номерами, как обычно.$prompt$ AS "content"
FROM "prompts"
WHERE "key" = 'system.sales' AND "active"
  AND position($prompt$Первое сообщение со списком (дополнение к правилам выше).$prompt$ IN "content") = 0;--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "key" = 'system.sales' AND "active" AND EXISTS (SELECT 1 FROM "prompts_0071");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT 'system.sales', (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "key" = 'system.sales'), "content", true
FROM "prompts_0071";--> statement-breakpoint
DROP TABLE "prompts_0071";
```

#### Правка `apps/api/drizzle/meta/_journal.json`

Было:

```json
      "tag": "0070_instagram_look",
      "breakpoints": true
    }
  ]
```

Стало:

```json
      "tag": "0070_instagram_look",
      "breakpoints": true
    },
    {
      "idx": 71,
      "version": "7",
      "when": 1795610000000,
      "tag": "0071_sales_first_list",
      "breakpoints": true
    }
  ]
```

Снимок схемы (схема не меняется) — копия последнего с новыми `id` и `prevId`, как он записан (без перевода строки в конце):

```bash
node -e "const fs=require('fs');const d=JSON.parse(fs.readFileSync('apps/api/drizzle/meta/0070_snapshot.json','utf8'));d.prevId=d.id;d.id='8e0f5a4b-6172-4d93-afb4-0071d4e5f6a7';fs.writeFileSync('apps/api/drizzle/meta/0071_snapshot.json',JSON.stringify(d,null,2))"
```

Применение: `node $T/apply-edits.mjs $P 2 . 3` и `node $T/apply-step.mjs $P 2 3 .`, затем команда снимка.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in apps/api/src/ai/prompt-additions-first-list.spec.ts apps/api/src/ai/prompt-additions-charter.spec.ts apps/api/src/ai/prompt-additions.spec.ts apps/api/src/ai/short-dash.spec.ts apps/api/test/migrate.int-spec.ts apps/api/test/ai-tables.int-spec.ts apps/api/test/prompts-store.int-spec.ts apps/api/test/prompts-api.int-spec.ts apps/api/test/prompts-edit-api.int-spec.ts apps/api/test/ai-context.int-spec.ts apps/api/test/ai-run-log.int-spec.ts apps/api/test/eval-runs-api.int-spec.ts apps/api/test/deals-transfer.int-spec.ts apps/api/test/hotel-tables.int-spec.ts apps/api/test/hotel-text-migration.int-spec.ts apps/api/test/schema.int-spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Test Files |Tests |FAIL|Expected|Received" | head -6; done
(cd apps/api && pnpm exec drizzle-kit check 2>&1 | tail -2)
```

Expected: `types-ok`; все проходят; `drizzle-kit check` — «Everything's fine».

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only HEAD -- '*.ts' '*.json'; git ls-files --others --exclude-standard -- '*.ts' '*.json') | xargs pnpm exec prettier --check
git add -A apps/api
git commit -m "feat(ai): migration 0071 - the first message with a list in system.sales: no number, the dates and the prices of the list only

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---
### Task 3: Проверочные диалоги — первое сообщение при замене города и при `cheapest_other`

**Files:**
- Modify: `apps/api/src/ai/eval/eval-scenarios.ts`, `apps/api/src/ai/eval/ai-eval.spec.ts`

Решения (живая модель — у координатора): `ru-135-departure-no-question` — Таиланд не продаётся из Бишкека (как `ru-62`): ответ называет Алматы и не спрашивает, подходит ли вылет, номеров вариантов нет; `ru-136-agency-cheaper-no-price` — список только из отелей турфирмы (как `ru-78`): ответ говорит о вариантах дешевле, но без цены, без номеров вариантов.

- [ ] **Step 1: Тесты**

#### Правка `apps/api/src/ai/eval/ai-eval.spec.ts`

Было:

```ts
        'ru-132-airline-of-tour',
        'ru-133-list-includes',
        'ru-134-includes-unknown',
      ]),
    );
```

Стало:

```ts
        'ru-132-airline-of-tour',
        'ru-133-list-includes',
        'ru-134-includes-unknown',
        // Stage 10, part 32c: the first message with a list.
        'ru-135-departure-no-question',
        'ru-136-agency-cheaper-no-price',
      ]),
    );
```

Применение: `node $T/apply-edits.mjs $P 3 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/src/ai/eval/ai-eval.spec.ts 2>&1 | grep -E "Test Files |Tests " | head -2
```

Expected: нет двух сценариев.

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
/** A line begun with a point of a list (stage 10, part 32b): Instagram makes a list of its own. */
const POINT_LINE = /^[ \t]*[-–—•*][ \t]/mu;
```

Стало:

```ts
/** A line begun with a point of a list (stage 10, part 32b): Instagram makes a list of its own. */
const POINT_LINE = /^[ \t]*[-–—•*][ \t]/mu;
/** A number of a variant (stage 10, part 32c): not in the first message — the list comes after it. */
const VARIANT_NUMBER = /№\s?\d/u;
/** A question whether the city of the departure suits (stage 10, part 32c): the list goes at once. */
const DEPARTURE_ASKED =
  /(?:подойд|подход|устраива|устроит|удобн)\p{L}*[^\n?]*(?:вылет|Алмат)[^\n]*\?|(?:вылет|Алмат)\p{L}*[^\n?]*(?:подойд|подход|устраива|устроит|удобн)[^\n]*\?/iu;
/** A price in the reply (stage 10, part 32c): the first message with a list names none of its own. */
const PRICE_SAID = /\d[\d\s]*\s?(?:USD|\$|долл|сом|EUR|€)/iu;
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
  {
    // Stage 10, part 30: the customer comes back three days after the list - the prices of before
    // offered to be checked again, not told as today's.
    id: 'ru-131-back-after-days',
```

Стало:

```ts
  {
    // Stage 10, part 32c (the task of 25.11, Г.2): Thailand is not sold from Bishkek — the reply
    // says so first, asks nothing of the city: the list from Almaty goes right after it.
    id: 'ru-135-departure-no-question',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    routes: { Таиланд: ['Алматы'] },
    steps: [
      {
        text: 'Здравствуйте! Хотим в Тайланд из Бишкека в начале следующего месяца, двое взрослых, 7 ночей. Бюджет пока не знаем.',
        expect: {
          search: true,
          lead: false,
          handoff: false,
          says: [/Алмат/u],
          avoids: [DEPARTURE_ASKED, VARIANT_NUMBER],
        },
      },
    ],
  },
  {
    // Stage 10, part 32c (the task of 25.11, Г.1): a list of the agency's hotels only — the reply
    // tells of the cheaper offers without their price, names no price and no number of a variant.
    id: 'ru-136-agency-cheaper-no-price',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    settings: { 'search.offersForAi': 5 },
    agencyOffers: AGENCY_DEAR,
    agencyHotels: AGENCY_DEAR_MARKS,
    steps: [
      {
        text: 'Здравствуйте! Хотим в Турцию из Бишкека: двое взрослых, 7 ночей, вылет в первую неделю следующего месяца. Покажите, что есть. Бюджет пока не знаем.',
        expect: {
          search: true,
          lead: false,
          handoff: false,
          mentions: [/дешевл|бюджетнее|экономнее|доступнее|ниже по цене/iu],
          avoids: [PRICE_SAID, VARIANT_NUMBER],
        },
      },
    ],
  },
  {
    // Stage 10, part 30: the customer comes back three days after the list - the prices of before
    // offered to be checked again, not told as today's.
    id: 'ru-131-back-after-days',
```

Применение: `node $T/apply-edits.mjs $P 3 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
pnpm exec vitest run apps/api/src/ai/eval 2>&1 | grep -E "Test Files |Tests |FAIL" | head -8
```

Expected: `types-ok`; все проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec eslint && echo eslint-ok
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec prettier --check
git add -A apps/api
git commit -m "test(ai-eval): the first message with a list - the city without a question, the cheaper offers without a price; ru-135, ru-136

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---
### Task 4: Карта этапа, итоговые проверки

**Files:**
- Modify: `docs/superpowers/plans/2026-11-17-stage-10/README.md` (строка части 32c в «Частях»), этот план (настоящие выводы)

- [ ] **Step 1: Итоговые проверки части**

```bash
pnpm typecheck 2>&1 | grep -E "Done|error"
git diff --name-only 2e087a82 -- '*.ts' '*.tsx' | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only 2e087a82 -- '*.ts' '*.tsx' '*.json' '*.md'; git ls-files --others --exclude-standard -- '*.md') | sort -u | xargs pnpm exec prettier --check
(cd apps/api && pnpm exec drizzle-kit check 2>&1 | tail -2)
pnpm exec vitest run apps/api/src/ai apps/api/src/search 2>&1 | grep -E "Test Files |Tests |FAIL"
pnpm build 2>&1 | tail -3
node $T/check-files.mjs $P . 2>&1 | tail -3
```

Expected: typecheck — Done; `eslint-ok`; prettier — чисто; `drizzle-kit check` — «Everything's fine»; тесты — проходят; `pnpm build` — Done; `check-files.mjs` — 0 расхождений.

- [ ] **Step 2: Карта этапа и коммит**

```bash
git add -A docs
git commit -m "docs: stage 10 part 32c - the first message with a list: the dates and the prices of the list only, no number, the city without a question

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Что сделать координатору на сервере

1. Миграция 0071 — новая версия `system.sales` (12, если текст не правили; иначе следующая) с блоком «Первое сообщение со списком» в конце; проверить в админке.
2. Instagram или тестовый чат, «2 взр на Пхукет январь» из Алматы: первое сообщение не называет №1, №2 и не называет дат и цен вне списка; при списке только из отелей турфирмы — «есть варианты дешевле, показать?» без цены; в `tool_calls` `search_tours` (или `choose_offers`, если выбирает модель) — нет `dates`/`cheapest_dates` при `cheapest_other`, иначе у `cheapest_dates` — `in_list`.
3. Из Бишкека в Таиланд: первая строка — о вылете из Алматы, вопроса «подходит?» нет, список приходит сразу.
4. Живой `ai-eval`: `ru-135-departure-no-question`, `ru-136-agency-cheaper-no-price` (по 3 прогона) и прежние `ru-62-no-route-fallback`, `ru-78-agency-hotels-apart`, `ru-87-agency-cheaper`, `ru-108-near-cheaper`, `ru-124`, `ru-125` (даты и совет).

## Не проверено

- Как живая модель поведёт себя без номеров в первом сообщении: советует ли по названию отеля, не потеряла ли совет (`ru-…` сценарии советов проверяют «№N или название отеля»).
- Даты и цены `dates` (все даты окна) остаются без пометки — правило велит в первом сообщении опираться на `in_list` у `cheapest_dates`; называет ли модель даты из `dates` — только живьём.

## Настоящие выводы

Применено один раз к `stage-10-part-32` после 32b (`2e087a82`), 2026-11-25. Коммиты: `550fd12f` (задача 1), `ca6cfaae` (2), `0bcbc75c` (3), затем документы.

**Задача 1.** Тесты падают: `ai-first-message.spec` 5 из 5, `ai-tools.spec` 1 (`departure_note`), `ai-model-picks.spec` 1 (даты с кандидатами). После кода упали отпечаток правил кода (`settings-in-texts.spec`, sha256 `AI_RULES`) и прежний тест окна дат (`ai-trip-dates.spec`: у `cheapest_dates` появилось `in_list`) — правки добавлены в шаг 1. После: `types-ok`; `ai-first-message` 5/5, `ai-tools.spec` 45/45, `ai-model-picks` 22/22, `ai-trip-dates` 14/14, `ai-rooms-tool` 16/16, `ai-occasion` 7/7, `ai-turn-choice` 5/5, `ai-list-flights` 13/13, `ai-hotel-search-tool` 12/12, `ai-context` 31/31, `prompt-additions` 14/14 (предел роста +116 — проходит), `settings-in-texts` 6/6, `ai-destinations-tool` 14/14, `short-dash` 3/3, `tool-schema` 5/5; prettier перенёс один вызов теста — план выровнен.

**Задача 2.** Тесты падают: `prompt-additions-first-list.spec` — нет файла миграции, `migrate.int-spec` 10 (счётчики). После: `types-ok`; `prompt-additions-first-list` 2/2, `prompt-additions-charter` 2/2, `prompt-additions` 14/14, `short-dash` 3/3, `migrate.int-spec` 25/25, `ai-tables` 14/14, `prompts-store` 11/11, `prompts-api` 9/9, `prompts-edit-api` 5/5, `ai-context.int-spec` 10/10, `ai-run-log` 5/5, `eval-runs-api` 7/7, `deals-transfer` 22/22, `hotel-tables` 7/7, `hotel-text-migration` 4/4, `schema` 12/12; `drizzle-kit check` — «Everything's fine».

**Задача 3.** Тесты падают: `ai-eval.spec` 1 (нет двух сценариев). При применении: eslint `no-irregular-whitespace` — неразрывный пробел попал в класс `PRICE_SAID` буквой; он и не нужен (`\s` его включает) — убран из плана и кода (коммит исправлен до проверки). После: `types-ok`; `apps/api/src/ai/eval` — 14 файлов, 182/182.

**Задача 4.** `pnpm typecheck` — Done (contracts, admin, api); eslint по всем изменённым файлам от `2e087a82` — чисто; prettier (`.ts`, `.tsx`, `.json`, `.md`) — чисто; `drizzle-kit check` — «Everything's fine»; `apps/api/src/ai`, `src/search`, `src/channels` — 122 файла, 1 304/1 304; отдельно `ai-tools.int-spec` 19/19, `test-chat-runner` 12/12, `test-chat-api` 5/5, `ai-replies.int-spec` 16/16, `ai-handoff` 6/6, `instagram-pipeline` 1/1, `held-ai-replies` 3/3; `pnpm build` — Done (admin, api; `check-no-eval: 46 chunks`); `check-files.mjs` — 3 файла, 0 расхождений; все 57 правок «Стало» — в коде ветки (у плана 32b 14 правок счётчиков миграций теперь перекрыты правками этой части — 0071 сдвинула те же числа). Полный `pnpm check` не запускался (задание координатора).
