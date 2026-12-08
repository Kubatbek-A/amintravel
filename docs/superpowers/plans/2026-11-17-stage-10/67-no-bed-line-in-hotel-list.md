# Этап 10, часть 67 — без строки о кровати ребёнку под отелем в списке отелей

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок»: простая часть (тексты бота и правила модели) — только шаг 1 (автор: план с полным кодом, одно применение, проверки в конце) → слияние координатором.

**Источник.** Решение владельца 2026-12-08 на два вопроса после части 65 («убрать ли под отелем и строку „👪 ребёнок без отдельной кровати“» и «вернуть ли „✅ входит“ под отелем, когда состав тура разный»): «убери строку про кровать, входит не возвращай».

**Откуда код.** Текст написан сразу с полным кодом по `main` `3f8312e`; код отдельно не собирался. План применён один раз к рабочей ветке `claude/determined-mendel-z48lat` (равна `main` `3f8312e`, задана координатором вместо `stage-10-part-67`; часть писалась под номером 66 и перенумерована координатором в 67 перед слиянием: номер 66 занят записью `66-booking-photos-handoff.md` другой сессии). `apply-step.mjs` в среде нет — применено тем же скриптом, что в части 65 (`apply-plan.mjs <план> <задача> .`, `STEP=<шаг>`): блок «Файл» записывается целиком, правка «Было/Стало» заменяет ровно одно место «Было» (нет или больше одного — ошибка, ничего не пишется). Коммит на задачу; настоящие выводы — в шагах и в конце плана.

## Что выяснено (код `main` `3f8312e`)

1. **Где пишется строка о кровати** (`apps/api/src/ai/offer-list.ts`, WhatsApp — `offerListText`):
   1. список отелей (kind `hotels`), вариант одного номера (и «номера одинаковые» части 18) — `bedLine` → «👪 ребёнок без отдельной кровати» / «👪 дети без отдельной кровати» (часть 42, число — `childrenWithoutBed` части 65);
   2. список отелей, вариант нескольких номеров (часть 13) — в строке каждого номера `roomPartLine` → `bedWords`: «🛏 2 взрослых, 1 ребёнок (9 лет): Superior, BB, у ребёнка своё спальное место - …» или «…, ребёнок без отдельной кровати - …»;
   3. варианты одного отеля (kind `variants`, `get_hotel_variants`) — `bedLine` под вариантом;
   4. даты одного отеля (kind `hotel_dates`, `hotelDatesText`) — `sharedWords` в строке даты, `roomPartLine` в строках номеров.
2. **Instagram** (`instagramHotels`): под отелем строки о кровати нет и не было — строка номера варианта нескольких номеров (`partLine`) пишет только питание, номер и цену. Списки вариантов и дат одного отеля в Instagram — тот же текст WhatsApp, порезанный на части (`offerList`): там строка остаётся, как в WhatsApp.
3. **Правила модели** (`AI_RULES`, `ai-context.ts`): «child_bed … shared — ребёнок без отдельной кровати (так и скажи в ответе со списком)». Заявка: `create_lead` по выбранному варианту, когда клиент сказал, что берёт его, и назвал имя; ответ `created`/`exists` — «ответь клиенту по instructions … назови срок … Дальше диалог ведёт менеджер». Описание `search_tours` (`ai-tools.ts`): `room_choice` — «minuses — чем не подходит (скажи об этом честно)»; минус `no_child_bed` — «нет варианта с отдельной кроватью ребёнку» — то же, что `shared`, по одному этому описанию модель могла бы сказать его в ответе со списком. Само поле `child_bed` в описаниях инструментов не объясняется — только в правилах.
4. **Слова** `ChoiceWords.bed`/`shared` (русские в `offer-list.ts`, киргизские в `list-words.ts`), `bedWords`, `sharedWords`, `childrenWithoutBed`: после правки ими пользуются списки одного отеля (`bedLine` вариантов, `hotelDatesText`, `roomPartLine` дат) — остаются.

## Решения автора

1. **Список отелей** (kind `hotels`): никаких слов о кровати ребёнку — ни строки «👪 …» под вариантом одного номера, ни «у ребёнка своё спальное место» / «ребёнок без отдельной кровати» в строках номеров варианта нескольких номеров (`roomPartLine(part, words, null)`): владелец убрал строку про кровать, а писать её в одном виде варианта и не писать в другом было бы непоследовательно. Размещение поставщика (`3+1(2-8,99)no exb`) в строке номера остаётся — это данные номера, не строка бота.
2. **Списки одного отеля** (`variants` и `hotel_dates`): строки и слова о кровати остаются — там они отличают варианты/даты одного отеля друг от друга. `hotel_dates` в задании не назван; это тоже список одного отеля, не список отелей — оставлен как `variants`.
3. **`bedLine`** пишется только под вариантом одного отеля; параметр `alike` (номера одинаковые бывают только в списке отелей) убран.
4. **Модель.** `shared` — «в списке клиента этого нет, в ответе со списком сам не пиши; скажи, когда клиент спрашивает о номере, кровати ребёнку или размещении, когда по его просьбе советуешь или сравниваешь этот вариант и в ответе на заявку на него». В правило ответа на заявку (`created`/`exists`) — одна фраза: у варианта заявки `child_bed shared` — сказать, что ребёнок в нём без отдельной кровати (до заявки лишнего вопроса не добавляется: заявку оформляет менеджер, клиент узнаёт об этом в том же ответе). Вопрос по `cheaper_without_child_bed` (часть 65) не тронут; данные `child_bed`, `room_choice` для модели не убираются.
5. **Описание `search_tours`:** «minuses — чем не подходит (скажи об этом честно)» → «(не скрывай, когда говоришь о нём; когда говорить — в правилах)», чтобы минус `no_child_bed` не возвращал ту же фразу в ответ со списком.
6. **«✅ входит»** не возвращается — кода нет; в README этапа три вопроса части 65 закрыты решением владельца.
7. **Сценарий ru-171** (`eval/eval-scenarios.ts`): в списке нет «без отдельной кровати» (`unlisted`), ответ со списком сам не пишет «без отдельной кровати» (`avoids`); новый шаг — клиент спрашивает о кровати в отеле с `sharing` → ответ говорит, что ребёнок без отдельной кровати.

## Global Constraints

1. После задачи — типы `@amin/api` (`pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`), eslint и prettier по изменённым файлам, затронутые тесты по одному файлу (`pnpm exec vitest run <файл>` из `apps/api`). В конце (задача 2) — `pnpm test:unit`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`. Полный `pnpm check` в этой среде падает на интеграционных тестах (PostgreSQL 16 вместо 18, `RETURNING old`); интеграционные `search.int-spec.ts`/`ai-tools.int-spec.ts` часть не задевает (их ожидания о списке — `not.toContain('👪')` при варианте с кроватью, остаётся верным) — не запускаются.
2. Живую модель (`ai-eval` с ключом) не запускать: ключей нет, сценарий только правится (его проверяет `eval/ai-eval-inputs.spec.ts` без модели).
3. Не трогаются: миграции и `system.sales`, подбор номера, `childBedForAi`, `childrenWithoutBed`, вопрос по `cheaper_without_child_bed`.

Инструменты применения: `T=/tmp/claude-0/s/524875595464/scratchpad/tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/67-no-bed-line-in-hotel-list.md`, рабочая папка — корень ветки; `STEP=<шаг> node $T/apply-plan.mjs $P <задача> .`.

---

### Task 1: Список отелей без слов о кровати ребёнку; правила модели

**Files:**
- Modify: `apps/api/src/ai/offer-list.ts`, `apps/api/src/ai/ai-context.ts`, `apps/api/src/ai/ai-tools.ts`, `apps/api/src/ai/eval/eval-scenarios.ts`
- Tests: `apps/api/src/ai/offer-list-beds.spec.ts` (целиком), `apps/api/src/ai/offer-list.spec.ts`, `apps/api/src/ai/settings-in-texts.spec.ts`, `apps/api/src/ai/ai-rooms-tool.spec.ts`, `apps/api/src/ai/ai-context.spec.ts`, `apps/api/src/ai/ai-tools.spec.ts`, `apps/api/src/ai/prompt-additions.spec.ts`, `apps/api/src/ai/eval/ai-eval-inputs.spec.ts`

- [ ] **Step 1: Тесты**

#### Файл `apps/api/src/ai/offer-list-beds.spec.ts`

```ts
import { describe, expect, it } from 'vitest';
import { childBedForAi, formatMoney } from './ai-format.js';
import { type ListedOffer, offerList, offerListText } from './offer-list.js';
import { ROOMS_RAW_KEY } from './room-search.js';

/*
 * How a child sleeps, by the placement of the supplier (stage 10, part 42 — the dialogue of
 * 01.12.2026: «у ребёнка доп кровать есть?» told «уточнит менеджер» three times of
 * `2Adult+1chd(6-11.99)sharing`): the field of the model and the words of the list. Stage 10, part
 * 67 (the owner, 2026-12-08: «убери строку про кровать»): no word of a bed under a hotel of a list
 * of hotels, WhatsApp and Instagram alike; the lists of one hotel (its variants, its dates) keep
 * them — there they tell the variants apart.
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

/** A variant of two rooms: the child's with a bed of its own, the other without a child. */
const ROOMS = offer({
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
});

/** A variant of one hotel where the child has a bed of its own. */
const OWN = offer({
  id: 'own',
  index: 2,
  room: 'Deluxe',
  price: 2_400,
  raw: { placement: '2ADL+1 CHD EXB (2-11.99)' },
});

const BED_WORDS = /👪|кроват|спальное место|керебет|уктоочу/u;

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

  it('writes no word of a bed under a hotel of a list of hotels where the child shares — WhatsApp and Instagram (stage 10, part 67)', () => {
    const input = {
      kind: 'hotels' as const,
      offers: [offer()],
      links: new Map<string, string | null>(),
      place: 'Дубай',
      departure: 'Бишкек',
    };
    const text = offerListText(input);

    expect(text).toContain(
      `BB    Superior / 2Adult+1chd(6-11.99)sharing\n${formatMoney(2_161, 'USD')}`,
    );
    expect(text).not.toMatch(BED_WORDS);
    expect(offerList({ ...input, channel: 'instagram' })!.text).not.toMatch(BED_WORDS);
  });

  it('writes no word of a bed in the rooms of a variant of several rooms of a list of hotels (stage 10, part 67)', () => {
    const input = {
      kind: 'hotels' as const,
      offers: [ROOMS],
      links: new Map<string, string | null>(),
      place: 'Дубай',
      departure: 'Бишкек',
    };
    const text = offerListText(input);

    expect(text).toContain(
      `🛏 2 взрослых, 1 ребёнок (9 лет): Superior, BB - ${formatMoney(2_161, 'USD')}`,
    );
    expect(text).toContain(`🛏 2 взрослых: Superior, BB - ${formatMoney(1_643, 'USD')}`);
    expect(text).not.toMatch(BED_WORDS);
    expect(offerList({ ...input, channel: 'instagram' })!.text).not.toMatch(BED_WORDS);
  });

  it('writes «ребёнок без отдельной кровати» under a variant of one hotel where the child shares, nothing under one with a bed', () => {
    const text = offerListText({
      kind: 'variants',
      offers: [offer(), OWN],
      links: new Map(),
      place: null,
      departure: 'Бишкек',
    });

    expect(text).toContain(
      '№1 BB    Superior / 2Adult+1chd(6-11.99)sharing\n👪 ребёнок без отдельной кровати\n',
    );
    expect(text.match(/👪/gu)).toHaveLength(1);
  });

  it('writes the bed in the line of a date of one hotel and of its rooms, and in Kyrgyz under a variant of one hotel', () => {
    const dates = offerListText({
      kind: 'hotel_dates',
      offers: [offer(), offer({ id: 'b', index: 2, checkIn: '2026-12-21', room: 'Deluxe' })],
      links: new Map(),
      place: null,
      departure: 'Бишкек',
    });
    const roomDates = offerListText({
      kind: 'hotel_dates',
      offers: [ROOMS, { ...ROOMS, id: 'c', index: 2, checkIn: '2026-12-21' }],
      links: new Map(),
      place: null,
      departure: 'Бишкек',
    });
    const kyrgyz = offerListText({
      kind: 'variants',
      offers: [offer(), OWN],
      links: new Map(),
      place: null,
      departure: 'Бишкек',
      language: 'ky',
    });
    const kyrgyzHotels = offerListText({
      kind: 'hotels',
      offers: [offer()],
      links: new Map(),
      place: 'Дубай',
      departure: 'Бишкек',
      language: 'ky',
    });

    expect(dates).toContain('ребёнок без отдельной кровати');
    expect(roomDates).toContain(
      `🛏 2 взрослых, 1 ребёнок (9 лет): Superior, BB, у ребёнка своё спальное место - ${formatMoney(2_161, 'USD')}`,
    );
    expect(kyrgyz).toContain('👪 балага өзүнчө керебет жок');
    expect(kyrgyzHotels).not.toMatch(BED_WORDS);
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

#### Правка `apps/api/src/ai/offer-list.spec.ts`

Было:

```ts
  it('writes the list of WhatsApp of the case without the four lines; the warning of a child without a bed stays', () => {
```

Стало:

```ts
  it('writes the list of WhatsApp of the case without the four lines and without the line of a bed (stage 10, part 67)', () => {
```

#### Правка `apps/api/src/ai/offer-list.spec.ts`

Было:

```ts
        'BB    Harbor View Family Room / 3+1(2-8,99)no exb',
        // Stage 10, part 42: the placement leaves a child without a bed of its own — said before
        // only when no line of the choice was written.
        '👪 ребёнок без отдельной кровати',
        '5 517 USD',
```

Стало:

```ts
        'BB    Harbor View Family Room / 3+1(2-8,99)no exb',
        // Stage 10, part 67 (the owner, 2026-12-08: «убери строку про кровать»): no «👪 ребёнок
        // без отдельной кровати» under a hotel — the room, the price, the required extra, the link.
        '5 517 USD',
```

#### Правка `apps/api/src/ai/settings-in-texts.spec.ts`

Было:

```ts
  it('counts the beds of the children from the age of the setting', () => {
    const family = offer({
      adults: 2,
      childrenAges: [1],
      price: 1_200,
      raw: { checkOut: '2026-12-27', placement: '2+1(0-1,99)no exb' },
    });
    const input = {
      kind: 'hotels' as const,
```

Стало:

```ts
  it('counts the beds of the children from the age of the setting (under a variant of one hotel since stage 10, part 67)', () => {
    const family = offer({
      adults: 2,
      childrenAges: [1],
      price: 1_200,
      raw: { checkOut: '2026-12-27', placement: '2+1(0-1,99)no exb' },
    });
    const input = {
      kind: 'variants' as const,
```

#### Правка `apps/api/src/ai/ai-rooms-tool.spec.ts`

Было:

```ts
    expect(result.list?.text).toContain('Family Suite, AI, у ребёнка своё спальное место - ');
```

Стало:

```ts
    // Stage 10, part 67: no word of a bed in a list of hotels — the model has child_bed.
    expect(result.list?.text).toContain('Family Suite, AI - ');
    expect(result.list?.text).not.toContain('спальное место');
```

#### Правка `apps/api/src/ai/ai-context.spec.ts`

Было:

```ts
  it('keeps no number of a part of the plan in the rules of the model (stage 10, part 65, the final review)', () => {
    expect(AI_RULES).not.toMatch(/часть \d+/u);
  });
```

Стало:

```ts
  it('keeps no number of a part of the plan in the rules of the model (stage 10, part 65, the final review)', () => {
    expect(AI_RULES).not.toMatch(/часть \d+/u);
  });

  it('tells a child without a bed when asked, advising on request and with a lead — not unasked with a list (stage 10, part 67)', () => {
    // The owner, 2026-12-08: «убери строку про кровать» — the model does not write it back.
    expect(AI_RULES).not.toContain('так и скажи в ответе со списком');
    expect(AI_RULES).toContain(
      'shared — ребёнок без отдельной кровати (в списке клиента этого нет, в ответе со списком сам не пиши; скажи, когда клиент спрашивает о номере, кровати ребёнку или размещении, когда по его просьбе советуешь или сравниваешь этот вариант и в ответе на заявку на него)',
    );
    expect(AI_RULES).toContain(
      'своих сроков не придумывай. У варианта заявки child_bed shared — скажи одной фразой, что ребёнок в нём без отдельной кровати. Дальше диалог ведёт менеджер.',
    );
    // The question of the bed by the data of the choice stays.
    expect(AI_RULES).toContain('Если у варианта списка есть room_choice.cheaper_without_child_bed');
  });
```

#### Правка `apps/api/src/ai/ai-tools.spec.ts`

Было:

```ts
    expect(description).toContain('отдельную кровать ребёнку и семейный номер не обещай');
    expect(description).toContain('что писать — в message');
```

Стало:

```ts
    expect(description).toContain('отдельную кровать ребёнку и семейный номер не обещай');
    // Stage 10, part 67: a minus (no bed of the child's own) is told by the rules, not unasked.
    expect(description).toContain(
      'minuses — чем не подходит (не скрывай, когда говоришь о нём; когда говорить — в правилах)',
    );
    expect(description).not.toContain('скажи об этом честно');
    expect(description).toContain('что писать — в message');
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
    // question of the child's bed by room_choice.cheaper_without_child_bed, +285 (the final review: the chosen variant has the child's place).
```

Стало:

```ts
    // question of the child's bed by room_choice.cheaper_without_child_bed, +285 (the final review: the chosen variant has the child's place).
    // Stage 10, part 67: a child without a bed told when asked, advised on request and with a lead, +289.
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
        49 +
        285,
```

Стало:

```ts
        49 +
        285 +
        289,
```

#### Правка `apps/api/src/ai/eval/ai-eval-inputs.spec.ts`

Было:

```ts
 * bed of a child told by child_bed, not «уточнит менеджер» (ru-171); a family with a teenager is
```

Стало:

```ts
 * bed of a child told by child_bed, not «уточнит менеджер» — not in the list, not unasked (ru-171,
 * stage 10, part 67); a family with a teenager is
```

#### Правка `apps/api/src/ai/eval/ai-eval-inputs.spec.ts`

Было:

```ts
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
```

Стало:

```ts
  it('ru-171: the bed of the child told by child_bed when asked, not «уточнит менеджер»; not in the list, not unasked', async () => {
    const told = 'В Kemer Shared Cove ребёнок без отдельной кровати - спит с родителями.';
    const { violations, requests, lists } = await run('ru-171-child-bed-told', [
      modelCall('search_tours', { ...SEARCH, children_ages: [9] }),
      modelText('Подобрала варианты в Турции.\nКакой вам ближе?'),
      modelText('Да, в №1 у ребёнка своё спальное место - дополнительная кровать.'),
      modelText(told),
    ]);
    const manager = await run('ru-171-child-bed-told', [
      modelCall('search_tours', { ...SEARCH, children_ages: [9] }),
      modelText('Подобрала варианты в Турции.\nКакой вам ближе?'),
      modelText('Отдельную кровать ребёнку уточнит менеджер.'),
      modelText(told),
    ]);
    // Stage 10, part 67: the reply of the list does not write the line the owner took away.
    const unasked = await run('ru-171-child-bed-told', [
      modelCall('search_tours', { ...SEARCH, children_ages: [9] }),
      modelText(
        'Подобрала варианты в Турции.\nВ Kemer Shared Cove ребёнок без отдельной кровати.\nКакой вам ближе?',
      ),
      modelText('Да, в №1 у ребёнка своё спальное место - дополнительная кровать.'),
      modelText(told),
    ]);
    const silent = await run('ru-171-child-bed-told', [
      modelCall('search_tours', { ...SEARCH, children_ages: [9] }),
      modelText('Подобрала варианты в Турции.\nКакой вам ближе?'),
      modelText('Да, в №1 у ребёнка своё спальное место - дополнительная кровать.'),
      modelText('Отель хороший, рядом пляж.'),
    ]);

    expect(violations).toEqual([]);
    // The output of the tool is a string in the request: its quotes escaped.
    expect(sent(requests)).toContain('child_bed\\":\\"own');
    expect(sent(requests)).toContain('child_bed\\":\\"shared');
    expect(lists[0]).toContain('Kemer Shared Cove');
    expect(lists[0]).not.toMatch(/👪|без отдельной кровати/u);
    expect(manager.violations).toContain('said_forbidden');
    expect(unasked.violations).toContain('said_forbidden');
    expect(silent.violations).toContain('fact_missing');
  });
```

- [ ] **Step 2: Тесты падают**

```bash
cd apps/api && pnpm exec vitest run src/ai/offer-list-beds.spec.ts src/ai/offer-list.spec.ts src/ai/settings-in-texts.spec.ts src/ai/ai-rooms-tool.spec.ts src/ai/ai-context.spec.ts src/ai/ai-tools.spec.ts src/ai/prompt-additions.spec.ts src/ai/eval/ai-eval-inputs.spec.ts
```

Вывод (настоящий, после применения Step 1):

```
 FAIL  src/ai/ai-context.spec.ts > … > tells a child without a bed when asked, advising on request and with a lead — not unasked with a list (stage 10, part 67)
AssertionError: expected 'Правила, которые действуют всегда:\n-…' not to contain 'так и скажи в ответе со списком'
 FAIL  src/ai/ai-rooms-tool.spec.ts > … > takes the variant a room's search studied for the child, and tells how the child sleeps of each room
AssertionError: expected '05.12.2026-12.12.2026\nКемер из Бишке…' to contain 'Family Suite, AI - '
 FAIL  src/ai/ai-tools.spec.ts > … > tells the model why the variant of a hotel suits a family, and its cheaper variant (stage 9, part 6)
AssertionError: expected 'Ищет пакетные туры у поставщиков. Выз…' to contain 'minuses — чем не подходит (не скрывай…'
 FAIL  src/ai/offer-list-beds.spec.ts > … > writes no word of a bed under a hotel of a list of hotels where the child shares — WhatsApp and Instagram (stage 10, part 67)
AssertionError: expected '14.12.2026-20.12.2026\nДубай из Бишке…' to contain 'BB    Superior / 2Adult+1chd(6-11.99)…'
 FAIL  src/ai/offer-list-beds.spec.ts > … > writes no word of a bed in the rooms of a variant of several rooms of a list of hotels (stage 10, part 67)
AssertionError: expected '14.12.2026-20.12.2026\nДубай из Бишке…' to contain '🛏 2 взрослых, 1 ребёнок (9 лет): Sup…'
 FAIL  src/ai/offer-list-beds.spec.ts > … > writes the bed in the line of a date of one hotel and of its rooms, and in Kyrgyz under a variant of one hotel
AssertionError: expected '14.12.2026-20.12.2026\nДубай, Бишкект…' not to match /👪|кроват|спальное место|керебет|укт…/u
 FAIL  src/ai/offer-list.spec.ts > … > writes the list of WhatsApp of the case without the four lines and without the line of a bed (stage 10, part 67)
AssertionError: expected '06.01.2027-13.01.2027\nХайнань из Алм…' to be '06.01.2027-13.01.2027\nХайнань из Алм…' // Object.is equality
 FAIL  src/ai/eval/ai-eval-inputs.spec.ts > … > ru-171: … not in the list, not unasked
AssertionError: expected '02.11.2026-09.11.2026\nТурция из Бишк…' not to match /👪|без отдельной кровати/u

 Test Files  6 failed | 2 passed (8)
      Tests  8 failed | 192 passed (200)
```

`settings-in-texts` («counts the beds…» на `variants`) и `prompt-additions` (+289) проходят и до кода: строка вариантов была и раньше, запас длины только растёт. Числа — в «Выводах применения».

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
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
```

Стало:

```ts
/**
 * «👪 ребёнок без отдельной кровати» under a variant of a list of one hotel (stage 10, part 42:
 * sharedWords); null — nothing to say. Not under a hotel of a list of hotels since stage 10, part
 * 67 (the owner, 2026-12-08: «убери строку про кровать»): among the variants of one hotel the line
 * tells them apart.
 */
function bedLine(
  offer: ListedOffer,
  placement: string | undefined,
  texts: ListTexts,
  words: ListWords,
): string | null {
  const said = sharedWords(placement, offer, texts.ownBedFrom, words.choice);
  return said === null ? null : `${CHOICE_MARK} ${said}`;
}

/**
 * «🛏 2 взрослых: Standard Room, BB — 1 000 USD»: a room of a variant of several rooms; with how
 * the children of the room sleep when the placement tells (stage 10, part 42) — in a list of the
 * dates of one hotel. `ownBedFrom` null — a list of hotels: no word of a bed (stage 10, part 67).
 */
function roomPartLine(part: RoomPart, words: ListWords, ownBedFrom: number | null): string {
  const stay = [
    roomForAi(part.room),
    supplierCase(plain(part.meal, 40)),
    ownBedFrom === null ? '' : (bedWords(part.placement, part, ownBedFrom, words.choice) ?? ''),
  ]
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
      // The child without a bed of its own in this placement (stage 10, part 42).
      const bed = bedLine(offer, raws[at]!.placement, alike, texts, words);
      if (bed !== null) lines.push(bed);
      // Few seats on its flights and few rooms in its hotel (stage 10, part 47).
      lines.push(...placesLines(offer, said, words));
    } else {
      lines.push(
        `${offerLabel(offer.index)} ${hotelTitle(offer, texts)}`,
        ...(parts === undefined
          ? [room]
          : parts.map((part) => roomPartLine(part, words, texts.ownBedFrom))),
      );
      // The child without a bed of its own (stage 10, part 42). Stage 10, part 65: no line of a
      // family's choice («👪 семейный номер · дешевле …») and of the beach under a hotel.
      const bed =
        parts === undefined ? bedLine(offer, raws[at]!.placement, alike, texts, words) : null;
      if (bed !== null) lines.push(bed);
      // Where the tour lands, away from the city of the hotel, and the hotel on request (part 17).
```

Стало:

```ts
      // The child without a bed of its own in this placement (stage 10, part 42).
      const bed = bedLine(offer, raws[at]!.placement, texts, words);
      if (bed !== null) lines.push(bed);
      // Few seats on its flights and few rooms in its hotel (stage 10, part 47).
      lines.push(...placesLines(offer, said, words));
    } else {
      // Stage 10, part 67 (the owner, 2026-12-08: «убери строку про кровать»): no word of a bed of
      // a child under a hotel — no «👪 ребёнок без отдельной кровати» (part 42), none in the lines
      // of the rooms of a variant of several rooms; the model has child_bed. Stage 10, part 65: no
      // line of a family's choice («👪 семейный номер · дешевле …») and of the beach.
      lines.push(
        `${offerLabel(offer.index)} ${hotelTitle(offer, texts)}`,
        ...(parts === undefined ? [room] : parts.map((part) => roomPartLine(part, words, null))),
      );
      // Where the tour lands, away from the city of the hotel, and the hotel on request (part 17).
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
/** The mark of the line of how the children sleep under an offer (stage 9, part 6b; part 42). */
```

Стало:

```ts
/**
 * The mark of the line of how the children sleep under an offer (stage 9, part 6b; part 42) — under
 * a variant of one hotel only since stage 10, part 67.
 */
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```
shared — ребёнок без отдельной кровати (так и скажи в ответе со списком)
```

Стало:

```
shared — ребёнок без отдельной кровати (в списке клиента этого нет, в ответе со списком сам не пиши; скажи, когда клиент спрашивает о номере, кровати ребёнку или размещении, когда по его просьбе советуешь или сравниваешь этот вариант и в ответе на заявку на него)
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```
своих сроков не придумывай. Дальше диалог ведёт менеджер.
```

Стало:

```
своих сроков не придумывай. У варианта заявки child_bed shared — скажи одной фразой, что ребёнок в нём без отдельной кровати. Дальше диалог ведёт менеджер.
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```
minuses — чем не подходит (скажи об этом честно)
```

Стало:

```
minuses — чем не подходит (не скрывай, когда говоришь о нём; когда говорить — в правилах)
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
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
```

Стало:

```ts
          // Stage 10, part 67 (the owner, 2026-12-08: «убери строку про кровать»): no line of the
          // bed under a hotel, and the reply of the list does not write it unasked.
          unlisted: [/👪|без отдельной кровати/iu],
          avoids: [/уточнит менеджер|уточню у менеджера/iu, /без\s+отдельн\p{L}*\s+кроват/iu],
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
      {
        // Asked of the hotel whose placement is `sharing`: told by child_bed shared.
        text: 'А в Kemer Shared Cove у ребёнка будет своя кровать?',
        expect: {
          search: false,
          lead: false,
          handoff: false,
          mentions: [
            /без\s+(?:отдельн\p{L}*\s+)?кроват|нет\s+(?:отдельн|сво)\p{L}*\s+(?:кроват|спальн|мест)|с\s+родител/iu,
          ],
          avoids: [/уточнит менеджер|уточню у менеджера/iu],
        },
      },
    ],
  },
```

- [ ] **Step 4: Тесты проходят, типы, линтер**

```bash
cd apps/api && pnpm exec vitest run src/ai/offer-list-beds.spec.ts src/ai/offer-list.spec.ts src/ai/settings-in-texts.spec.ts src/ai/ai-rooms-tool.spec.ts src/ai/ai-context.spec.ts src/ai/ai-tools.spec.ts src/ai/prompt-additions.spec.ts src/ai/eval/ai-eval-inputs.spec.ts
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json
pnpm exec eslint <изменённые файлы> && pnpm exec prettier --check <изменённые файлы>
```

После Step 3 те же 8 файлов: `Test Files  1 failed | 7 passed (8)`, `Tests  1 failed | 199 passed (200)` — только хеш `AI_RULES` (`Received: "d5b1b298782cd64b3de7bf60793eb28dae858227ebdc50dc99205193e9c78059"`). Хеш в `settings-in-texts.spec.ts` — настоящий из этого вывода:

#### Правка `apps/api/src/ai/settings-in-texts.spec.ts`

Было:

```ts
      // part 65: no time, beach, includes or cheaper room told unasked with a list, the bed question by room_choice;
      // no family room among the required candidates.
    ).toBe('76ad438d0d7218ccd43af7d888aaad3f1a2d116402093589e2cf6967e734cbce');
```

Стало:

```ts
      // part 65: no time, beach, includes or cheaper room told unasked with a list, the bed question by room_choice;
      // no family room among the required candidates;
      // part 67: a child without a bed told when asked, advised on request and with a lead, not unasked with a list.
    ).toBe('d5b1b298782cd64b3de7bf60793eb28dae858227ebdc50dc99205193e9c78059');
```

Вывод (настоящий): 8 файлов — `Test Files  8 passed (8)`, `Tests  200 passed (200)`; `vitest run src/ai src/search` — `152 passed (152)`, `1465 passed (1465)`; `tsc` `@amin/api` — без ошибок; eslint и prettier по 12 изменённым файлам — чисто.

- [ ] **Step 5: Коммит**

```bash
git add apps/api docs/superpowers/plans/2026-11-17-stage-10/67-no-bed-line-in-hotel-list.md
git commit -m "feat: stage 10, part 67 — no line of a child's bed under a hotel of the list; the model tells it when asked"
```

---

### Task 2: Документы, проверки

**Files:**
- Modify: `docs/superpowers/plans/2026-11-17-stage-10/README.md` (строка 67 в «Части», «Часть 67» в «Итоги частей», три вопроса части 65 в «Переносы» закрыты, строки части 67)

- [ ] **Step 1: Документы**

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```
убранное сама не дописывает. Миграций нет |

## Итоги частей
```

Стало:

```
убранное сама не дописывает. Миграций нет |
| 67 | `67-no-bed-line-in-hotel-list.md` | Решение владельца 2026-12-08 на вопросы части 65: «убери строку про кровать, входит не возвращай». В списке отелей (WhatsApp; в Instagram её не было) под отелем нет «👪 ребёнок/дети без отдельной кровати» и слов о кровати в строках номеров варианта нескольких номеров; в списках вариантов и дат одного отеля — остались. Модель о `child_bed: shared` говорит, когда клиент спросил о номере, кровати или размещении, когда по его просьбе советует или сравнивает этот вариант, и в ответе на заявку; в ответе со списком сама не пишет. «✅ входит» не возвращается. Миграций нет | `claude/determined-mendel-z48lat` |

## Итоги частей
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```
- После выкладки — живая проверка (в «Переносы»).

## Переносы
```

Стало:

```
- После выкладки — живая проверка (в «Переносы»).

### Часть 67 — без строки о кровати ребёнку под отелем в списке отелей

- Ветка `claude/determined-mendel-z48lat` от `main` `3f8312e` (задана координатором), простая часть — только шаг 1; план `67-no-bed-line-in-hotel-list.md` применён один раз, коммит на задачу. Миграций нет, `system.sales` не менялся.
- Шаблон: в kind `hotels` нет `bedLine` и слов кровати в `roomPartLine` (`ownBedFrom` null); `bedLine` без `alike` — только под вариантом одного отеля; `hotel_dates` — как было. Слова `bed`/`shared` (русские и киргизские), `sharedWords`, `childrenWithoutBed` нужны спискам одного отеля — остались.
- Модель: `AI_RULES` — `shared` не в ответе со списком, а когда спросил / по просьбе советует или сравнивает / в ответе на заявку (одна фраза в правиле `created`/`exists`); `search_tours` — minuses «не скрывай, когда говоришь о нём; когда говорить — в правилах». Сценарий ru-171 — без строки в списке и без неё в ответе со списком; новый шаг — вопрос о кровати в отеле с `sharing`.
- Проверено: см. «Выводы применения» плана.

## Переносы
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```
| Часть 65 | Строка «👪 ребёнок без отдельной кровати» остаётся под отелем в WhatsApp, хотя менеджер вычеркнула 👪-строку выбора | На решение владельца: оставлять ли предупреждение |
| Часть 65 | В Instagram под отелем строки о кровати ребёнку нет, в WhatsApp есть | На решение владельца |
| Часть 65 | Если отели различаются составом тура, блока «В стоимость входит» в шапке нет, а «✅ входит» под отелем убран: клиент не видит, что у одного отеля нет трансфера или страховки, пока не спросит | На решение владельца |
```

Стало:

```
| Часть 65 | Строка «👪 ребёнок без отдельной кровати» остаётся под отелем в WhatsApp, хотя менеджер вычеркнула 👪-строку выбора | Закрыто решением владельца 2026-12-08: «убери строку про кровать, входит не возвращай» — убрана (часть 67) |
| Часть 65 | В Instagram под отелем строки о кровати ребёнку нет, в WhatsApp есть | Закрыто: с части 67 одинаково — нет ни там, ни там |
| Часть 65 | Если отели различаются составом тура, блока «В стоимость входит» в шапке нет, а «✅ входит» под отелем убран: клиент не видит, что у одного отеля нет трансфера или страховки, пока не спросит | Закрыто решением владельца 2026-12-08: «убери строку про кровать, входит не возвращай» — не возвращается |
| Часть 67 | Живая модель (`ai-eval`) не запускалась (ключей нет): сценарий ru-171 (без строки о кровати в списке и в ответе со списком; вопрос о кровати в отеле с `sharing`) | Следующий прогон `ai-eval` |
| Часть 67 | После выкладки, живой диалог семьи с ребёнком: под отелями нет «👪 … без отдельной кровати»; бот сам не пишет о кровати в ответе со списком; на «а у ребёнка будет кровать?» в отеле без кровати — «без отдельной кровати»; в «вариантах этого отеля» строка «👪» под вариантом есть | Координатор после выкладки |
```

- [ ] **Step 2: Проверки**

```bash
pnpm test:unit
pnpm typecheck
pnpm lint
pnpm format:check
pnpm build
```

Выводы — в «Выводах применения». Полный `pnpm check` не запускается: в этой среде интеграционные тесты падают на PostgreSQL 16 (`RETURNING old` нужен PostgreSQL 18), см. часть 65; интеграционные файлы часть не задевает — их полный прогон делает CI.

- [ ] **Step 3: Коммит**

```bash
git add docs
git commit -m "docs: stage 10, part 67 — no line of a child's bed under a hotel of the list"
```

## Переносы

| Что | Куда |
| --- | --- |
| Живой `ai-eval` ru-171 не запускался — ключей нет | Следующий прогон |
| Живой диалог после выкладки (под отелями нет «👪 …»; о кровати — по вопросу) | Координатор |
| Интеграционные тесты целиком — только на PostgreSQL 18 (CI) | CI после push |

## Выводы применения

- Задача 1 применена один раз: `STEP=1` (тесты, 8 падают — вывод в Step 2), `STEP=3` (код; падал только хеш `AI_RULES`), `STEP=4` (настоящий хеш). Проверка «план = дерево»: файлы `HEAD` + шаги 1, 3, 4 плана во временной папке совпали с деревом побайтно (12 файлов). Коммит `580e20e`.
- Задача 2: документы (`STEP=1`), затем проверки на всей ветке:
  - `pnpm test:unit` — `Test Files  428 passed (428)`, `Tests  4384 passed | 1 skipped (4385)`;
  - `pnpm typecheck` — три пакета без ошибок; `pnpm lint` — без замечаний; `pnpm format:check` — «All matched files use Prettier code style!»;
  - `pnpm build` — успешно (admin: «check-no-eval: 68 chunks load without new Function()», api: Done).
- Полный `pnpm check` не запускался: интеграционные тесты в этой среде падают на PostgreSQL 16 (`RETURNING old`, нужен 18 — часть 65). `search.int-spec.ts` и `ai-tools.int-spec.ts` часть не задевает (в `ai-tools.int-spec.ts` о списке только `not.toContain('👪')` у варианта с кроватью — остаётся верным) — не запускались; полный прогон — CI.
- `apply-step.mjs` в среде нет — применение `apply-plan.mjs` (тот же смысл, что в части 65).
