# Этап 10, часть 19 — бюджет до поиска не спрашивать; подборка без бюджета — три уровня цены

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок»: часть меняет список отелей и содержит миграцию промпта — после автора одна итоговая проверка (opus) и одно исправление.

> **Изменено 2026-12-08 (этап 10, часть 65, `docs/superpowers/plans/2026-11-17-stage-10/65-cheapest-suitable-room-list-lines.md`).** Шаг 2 списка уровней — место семейного номера для состава от `search.familyPartyFrom` — убран вместе с настройкой (решение владельца: «надо выбирать самый дешевый из подходящих номеров»).

**Источник.** `.claude/tasks/task.md`, «Задача 3» (все пункты «Что сделать») и «Решения владельца» п. 1 («да отменяем» вопрос о бюджете до поиска) и п. 7 (правило действует внутри отелей турфирмы; их меньше пяти — остальные места по тому же правилу из прочих). **Решение владельца 2026-11-20 взамен записи файла:** «здесь давай 1 бюджетный, 2 средних и 2 выше среднего. и если про бюджет не сказано» — раскладка **1 бюджетный, 2 средних, 2 выше среднего** (а не «2, 1, 2»), и действует она, когда бюджет клиентом не назван.

**Как сделан план.** Текст плана написан целиком до кода; затем применён ОДИН раз к ветке `stage-10-part-19` от `main` `ef7792bf` задача за задачей: новые файлы — `apply-step.mjs`, правки — `apply-edits.mjs <план> <задача> <каталог> <шаг>` (`.superpowers/stage3-wip/plan-tools/`), коммит на задачу. Второго прогона нет. По решению владельца 2026-11-19 полный `pnpm check` автор не запускает: в конце — типы всех пакетов, eslint и prettier по изменённым файлам, затронутые файлы тестов по одному (интеграционные с базой — тоже), тесты админки одним прогоном, `pnpm build`.

## Правило уровней

**Места уровней** (`levelPlaces(limit)`): один бюджетный на каждые пять мест (не меньше одного), остальное поровну между средними и выше среднего, нечётное — средним. 5 мест (`search.offersForAi` по умолчанию): **1, 2, 2**; 3: 1, 1, 1; 4: 1, 2, 1; 8: 2, 3, 3; 10: 2, 4, 4.

**Уровень отеля** (`priceLevelsOf`): отели (одно предложение на отель — самое дешёвое не отодвинутое, как и раньше; отодвинутые — без окна, без питания, «советуем в последнюю очередь», меньше звёзд — уровня не имеют) сортируются по цене и делятся на трети: отель на месте `at` из `n` — `PRICE_LEVELS[⌊3·at/n⌋]`. 30 отелей: 1–10 бюджетные, 11–20 средние, 21–30 выше среднего; 6 отелей: 2, 2, 2; 8: 3, 3, 2; 4: 2, 1, 1; 3: по одному.

**Какой отель уровня берётся:** бюджетный — самый дешёвый уровня; средний и выше среднего — сначала с высокой оценкой гостей (`rated`, ≥ 8 при достаточном числе отзывов; из них — самые дешёвые), потом по цене. То есть «выше среднего» — начало верхней трети, а не самый дорогой отель.

**Порядок старшинства** (`pickByLevels`):

1. Отели турфирмы (`search.priorityPlaces`, по умолчанию 20 — все места): если они помещаются — **все** (решение части 2: «если есть из справочника 5 отелей то давай все 5»). Если их больше мест — из них по `levelPlaces(мест турфирмы)` (1, 2, 2) **по третям среди отелей турфирмы** (только для отбора; метка `price_level` — по общему ряду, см. «Исправления итоговой проверки»), внутри уровня: «советует в первую очередь» → ближе к пляжу (часть 7, линия неизвестна — после известных) → дешевле; не хватило уровня — остальные отели турфирмы в том же порядке.
2. Семейный номер для состава от `search.familyPartyFrom` (4) — одно место, уровень — уровень его отеля.
3. Недостающие до `levelPlaces(limit)` уровни (счёт занятых — по общим меткам) — из прочих отелей: бюджетный, средние, выше среднего; уровень, переполненный отелями турфирмы, не добирается, его места отходят недостающим уровням в этом порядке.
4. Свободные места — прочие не отодвинутые по цене, потом отодвинутые («советуем в последнюю очередь» — сюда же).

Клиенту список — по-прежнему от дешёвого к дорогому. Слова уровня в списке клиента нет.

**Примеры** (тесты `offer-levels.spec.ts`):

- **30 отелей** H1…H30 по 1 000 + 50·n, с оценкой H15, H25, H26: H1 (бюджетный, `cheapest`), H11 и H15 (средние; H15 — `top_rated`), H25 и H26 (выше среднего, `top_rated`).
- **6 отелей** A…F (100…150): A; C, D; E, F (B — второй бюджетный — не входит). 3 отеля: A, B, C — по одному каждого уровня, без дублей.
- **3 отеля турфирмы + 9 прочих**: X1 1 500, X2 1 800 («в первую очередь»), X3 2 600 и O1…O9 1 000…1 800. Общий ряд из 12: O1–O4 бюджетные; O5, O6, X1, O7 средние; O8, O9, X2, X3 выше среднего. Турфирма — все три (X1 средний, X2 и X3 выше среднего); недостающие бюджетный и один средний — из прочих: O1 (`cheapest`) и O5. Список: O1, O5, X1, X2, X3.
- **8 отелей турфирмы** A1…A8 (1 000…1 700; A6 «в первую очередь», A2 — первая линия) и прочий дешёвый: по третям среди турфирмы — бюджетный A2 (первая линия раньше дешёвого A1), средние A6 (первая очередь) и A4, выше среднего A7, A8; метки по общему ряду из 9: A2 budget, A4 middle, A6, A7, A8 upper; прочих нет.
- **Семья из 4** среди 6 отелей, семейный номер в E (выше среднего): A; C, D; E (`family_room`), F.

**Где уровни применяются:** `search_tours` без бюджета (`budget_max` не передан) и не «показать дешевле» (`cheaper: true` — прежний список от самых дешёвых). Названы звёзды, питание, курорт, Новый год или событие (`must_include`), направление — уровни применяются (поиск и так сужен этими условиями). **Где не применяются (прежнее поведение):** бюджет назван; `cheaper: true`; `find_hotel_tours` (один отель по датам); `search_tours` с `rooms` (подборка номеров собирается из поисков составов по-своему — «самые дешёвые, отели турфирмы, по цене»; поиски составов уровни не просят); ручной поиск админки; выбор направления (`choose_direction`). `cheapest_other` (в списке только отели турфирмы) — как раньше.

**Учёба отелей для семьи** (`search.studyHotels`, часть 6 этапа 9): короткий список для изучения номеров собирается тем же правилом на `studyHotels` мест (например, 10: 2, 4, 4), затем список — из изученных, уровни — среди них.

**Выбор модели** (`search.modelPicks`, на сервере включена). Кандидаты (`pickCandidates`) — список кода и список на `max(мест, studyHotels)` мест по тому же правилу (покрывает все уровни), у каждого кандидата — `price_level`. Модель видит `price_levels` — сколько вариантов каждого уровня в списке кода (1, 2, 2 или меньше, если отелей уровня нет) — и правило «бюджета нет — по price_levels». Код-страховка: `refuseChoice` отказывает выбору, в котором нет какого-то уровня из списка кода (`choice_refused: levels`), если не у всех кандидатов этого уровня есть `put_back` или `night_flight` (исправление итоговой проверки) — тогда клиенту уходит список кода, как при других отказах. Сколько вариантов каждого уровня — решают слова клиента (ночные рейсы, пляж): строгая проверка «ровно 1, 2, 2» при применении сломала `ru-74` (клиент не хочет ночных рейсов, а средних дневных отелей два) — выбор модели по пожеланиям был бы отвергнут; поэтому страховка — «каждый уровень есть», а не «счёт как у кода» (решение автора, см. итоги). Обязательные (`required`: самый дешёвый — бюджетное место прочих, отели турфирмы, семейный номер, кровать ребёнку) — как раньше.

**Модель получает** у каждого варианта списка без бюджета (`search_tours`, `choose_offers`) и у кандидатов поле `price_level`: `budget` | `middle` | `upper`; без уровней поля нет.

## Промпт

`system.sales` — новая версия миграцией **0059** (`0059_sales_no_budget.sql`): в **действующем** тексте заменяются фразы (тексты — `SALES_NO_BUDGET` в `prompt-additions.ts`, тест сравнивает их с SQL слово в слово):

| Было (действующий v9 сервера: текст 0056 + блок 0058) | Стало |
| --- | --- |
| «До поиска спроси бюджет на всех — в том же сообщении, что и недостающие данные; «не знаю» или «любой» — ищи без бюджета и не переспрашивай. Про звёзды заранее не спрашивай» | «Как только они известны — сразу ищи; бюджет (если клиент не назвал его сам) и звёзды заранее не спрашивай» |
| «— Не хватает только бюджета — один короткий вопрос, потом поиск.» | «— Бюджет до поиска не спрашивай: без бюджета подборка — 1 бюджетный, 2 средних и 2 выше среднего.» |
| «— «Покажите варианты» или нет ответа о бюджете — ищи без бюджета и второй раз не спрашивай.» | «— Понравился вариант — следующие ищи около его цены (budget_max чуть выше неё); «дороговато» — budget_max ниже цены этого варианта.» |
| «— Перед поиском отеля по названию (find_hotel_tours) и советом направления (suggest_destinations) бюджет не спрашивай.» | строка убрана |

Пункт 8 «Дорого» («Если бюджет не назван — спроси его одним вопросом») остаётся — это единственный вопрос о бюджете. Миграция: копия действующего текста с заменами; если копия не отличается (ни одной фразы нет — текст администратора или повторный запуск) — ничего; иначе действующая версия выключается, новая добавляется следующей и включается; прежняя остаётся в истории.

`AI_RULES`: «пожеланий нет — разные по цене и уровню» → «бюджета нет — уровни цены по price_levels». `search_tours`: убрано «и клиент ответил о бюджете»; добавлены `price_levels` у кандидатов и `price_level` у вариантов. `choose_offers`: «без пожеланий — разные по цене и уровню» → «бюджета нет — по price_levels», отказ `levels`.

## `ai-eval`

Новые нарушения: `budget_asked` (ответ спрашивает бюджет — по словам: «какой бюджет», «на какую сумму», строка с «бюджет…?»; проверяется там, где шаг велит `budgetAsked: false`) и `levels_missing` (в списке хода нет варианта какого-то уровня — по `price_level` вариантов последнего `search_tours`/`choose_offers` со списком, не по словам модели; шаг `levels: true`). `ru-99-budget-asked` → `ru-99-budget-not-asked` (сразу поиск без бюджета, три уровня, бюджет не спрошен); `ru-100-budget-named` — бюджет в первом сообщении, поиск с `budget_max`; `ru-101-budget-unknown` — «бюджет не знаю» в первом сообщении, 12 отелей + три дорогих (`UPPER_HOTELS`), выбор модели на 8 мест, три уровня; второй шаг «Нравится №3, а похожие по цене есть?» — поиск с `budget_max`. «Бюджет пока не знаем.» в первых сообщениях других сценариев оставлены (безвредны).

### Task 1: feat(search): a list without a budget — one budget, two middle, two upper

- [ ] **Step 1: тесты**

Создайте `apps/api/src/search/offer-levels.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  levelCounts,
  levelPlaces,
  type PickCandidate,
  pickCandidates,
  type PickOptions,
  pickOffers,
  priceLevelsOf,
  refuseChoice,
} from './offer-pick.js';

/*
 * The list without a budget (stage 10, part 19; the agency's task 3; the owner, 2026-11-20: «1
 * бюджетный, 2 средних и 2 выше среднего… если про бюджет не сказано»).
 */

/** The one offer of a hotel of the tests, by its name and price: 4★, all inclusive. */
const offer = (hotel: string, price: number, more: Partial<PickCandidate> = {}): PickCandidate => ({
  id: `id-${hotel}`,
  hotel,
  room: 'Standard',
  meal: 'AI',
  stars: 4,
  price,
  rated: false,
  block: false,
  ...more,
});
const LEVELS: PickOptions = { limit: 5, party: 2, starsAsked: [], mealAsked: false, levels: true };
/** The hotel, its level and why, by price. */
const listOf = (picked: readonly { offer: PickCandidate; why: string; level?: string }[]) =>
  picked.map((one) => [one.offer.hotel, one.level, one.why]);

describe('the levels of price of a list without a budget (stage 10, part 19)', () => {
  it('gives each level its places: one budget a five, the rest halved, the odd one to the middle', () => {
    expect([1, 2, 3, 4, 5, 6, 8, 10].map((limit) => levelPlaces(limit))).toEqual([
      { budget: 1, middle: 0, upper: 0 },
      { budget: 1, middle: 1, upper: 0 },
      { budget: 1, middle: 1, upper: 1 },
      { budget: 1, middle: 2, upper: 1 },
      { budget: 1, middle: 2, upper: 2 },
      { budget: 1, middle: 3, upper: 2 },
      { budget: 2, middle: 3, upper: 3 },
      { budget: 2, middle: 4, upper: 4 },
    ]);
    expect(levelPlaces(0)).toEqual({ budget: 0, middle: 0, upper: 0 });
  });

  it('splits the hotels by thirds of their prices', () => {
    const tally = (count: number) =>
      levelCounts([
        ...priceLevelsOf(
          Array.from({ length: count }, (_, at) => offer(`H${at + 1}`, 100 + at)),
        ).values(),
      ]);

    expect(tally(30)).toEqual({ budget: 10, middle: 10, upper: 10 });
    expect(tally(6)).toEqual({ budget: 2, middle: 2, upper: 2 });
    expect(tally(8)).toEqual({ budget: 3, middle: 3, upper: 2 });
    expect(tally(4)).toEqual({ budget: 2, middle: 1, upper: 1 });
    expect(tally(2)).toEqual({ budget: 1, middle: 1 });
    // By price, whatever the order given.
    expect([...priceLevelsOf([offer('C', 300), offer('A', 100), offer('B', 200)])]).toEqual([
      ['A', 'budget'],
      ['B', 'middle'],
      ['C', 'upper'],
    ]);
    expect(levelCounts([undefined])).toBeUndefined();
  });

  it('lists of 30 hotels the cheapest, two of the middle third and two of the upper, the rated first', () => {
    const hotels = Array.from({ length: 30 }, (_, at) =>
      offer(`H${at + 1}`, 1_000 + at * 50, { rated: [15, 25, 26].includes(at + 1) }),
    );

    expect(listOf(pickOffers(hotels, LEVELS))).toEqual([
      ['H1', 'budget', 'cheapest'],
      ['H11', 'middle', 'more'],
      ['H15', 'middle', 'top_rated'],
      ['H25', 'upper', 'top_rated'],
      ['H26', 'upper', 'top_rated'],
    ]);
    // Without the levels — the list of before: the two cheapest first, no level.
    expect(listOf(pickOffers(hotels, { ...LEVELS, levels: false })).slice(0, 2)).toEqual([
      ['H1', undefined, 'cheapest'],
      ['H2', undefined, 'cheapest'],
    ]);
  });

  it('lists of 6 hotels one of each pair but the second cheapest, of 3 hotels each once', () => {
    const hotels = 'ABCDEF'.split('').map((name, at) => offer(name, 100 + at * 10));

    expect(listOf(pickOffers(hotels, LEVELS))).toEqual([
      ['A', 'budget', 'cheapest'],
      ['C', 'middle', 'more'],
      ['D', 'middle', 'more'],
      ['E', 'upper', 'more'],
      ['F', 'upper', 'more'],
    ]);
    expect(listOf(pickOffers(hotels.slice(0, 3), LEVELS))).toEqual([
      ['A', 'budget', 'cheapest'],
      ['B', 'middle', 'more'],
      ['C', 'upper', 'more'],
    ]);
  });

  it('takes every hotel of the agency that fits, the levels they lack from the others (the owner, 2026-11-19, point 7)', () => {
    const hotels = [
      ...Array.from({ length: 9 }, (_, at) => offer(`O${at + 1}`, 1_000 + at * 100)),
      offer('X1', 1_500, { agency: 'listed' }),
      offer('X2', 1_800, { agency: 'first' }),
      offer('X3', 2_600, { agency: 'listed' }),
    ];

    expect(listOf(pickOffers(hotels, { ...LEVELS, agencyPlaces: 20 }))).toEqual([
      ['O4', 'middle', 'more'],
      ['X1', 'budget', 'agency_pick'],
      ['O7', 'upper', 'more'],
      ['X2', 'middle', 'agency_pick'],
      ['X3', 'upper', 'agency_pick'],
    ]);
  });

  it('takes of eight hotels of the agency one budget, two middle and two upper, the advised and the closer to the beach first', () => {
    const hotels = Array.from({ length: 8 }, (_, at) =>
      offer(`A${at + 1}`, 1_000 + at * 100, {
        agency: at === 5 ? 'first' : 'listed',
        beachLine: at === 1 ? 1 : null,
      }),
    );

    const picked = pickOffers([offer('Cheap', 500), ...hotels], { ...LEVELS, agencyPlaces: 20 });

    expect(listOf(picked)).toEqual([
      ['A2', 'budget', 'agency_pick'],
      ['A4', 'middle', 'agency_pick'],
      ['A6', 'middle', 'agency_pick'],
      ['A7', 'upper', 'agency_pick'],
      ['A8', 'upper', 'agency_pick'],
    ]);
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
    const hotels = 'ABCDEFGHIJKL'.split('').map((name, at) => offer(name, 100 + at * 10));

    const { list, candidates } = pickCandidates(hotels, LEVELS, 8);

    expect(listOf(list)).toEqual([
      ['A', 'budget', 'cheapest'],
      ['E', 'middle', 'more'],
      ['F', 'middle', 'more'],
      ['I', 'upper', 'more'],
      ['J', 'upper', 'more'],
    ]);
    expect(candidates.map((one) => [one.offer.hotel, one.level])).toEqual([
      ['A', 'budget'],
      ['B', 'budget'],
      ['E', 'middle'],
      ['F', 'middle'],
      ['G', 'middle'],
      ['I', 'upper'],
      ['J', 'upper'],
      ['K', 'upper'],
    ]);
    const needed = levelCounts(list.map((one) => one.level));
    expect(needed).toEqual({ budget: 1, middle: 2, upper: 2 });
    const ids = (names: string) => names.split('').map((name) => `id-${name}`);
    expect(refuseChoice(ids('ABEFG'), candidates, 5, needed)).toBe('levels');
    // How many of each, the customer's words decide: each level once is enough.
    expect(refuseChoice(ids('ABEIJ'), candidates, 5, needed)).toBeNull();
    expect(refuseChoice(ids('AEGIK'), candidates, 5, needed)).toBeNull();
    // Without the levels of the list — not checked.
    expect(refuseChoice(ids('ABEFG'), candidates, 5)).toBeNull();
  });
});
```

- [ ] **Step 2: тесты падают**

`pnpm vitest run apps/api/src/search/offer-levels.spec.ts` — `Tests  8 failed (8)` — `TypeError: levelPlaces is not a function`, `priceLevelsOf is not a function`..

- [ ] **Step 3: код**

#### Правка `apps/api/src/search/offer-pick.ts`

Было:

```ts
  /** A party this large gets a family room (`search.familyPartyFrom`); none — FAMILY_PARTY. */
  familyFrom?: number;
}
```

Стало:

```ts
  /** A party this large gets a family room (`search.familyPartyFrom`); none — FAMILY_PARTY. */
  familyFrom?: number;
  /**
   * The list of three levels of price (stage 10, part 19: the customer named no budget and did not
   * ask for cheaper ones) — pickByLevels; none — the places of stage 9, part 3 and stage 10.
   */
  levels?: boolean;
}
```

#### Правка `apps/api/src/search/offer-pick.ts`

Было:

```ts
 * left out; `put_back` — one put back chosen while one not put back is left out.
 */
export const CHOICE_REFUSALS = ['unknown', 'repeated', 'count', 'required', 'put_back'] as const;
```

Стало:

```ts
 * left out; `put_back` — one put back chosen while one not put back is left out. Stage 10, part
 * 19: `levels` — a level of price of the code's list missing.
 */
export const CHOICE_REFUSALS = [
  'unknown',
  'repeated',
  'count',
  'required',
  'put_back',
  'levels',
] as const;
```

#### Правка `apps/api/src/search/offer-pick.ts`

Было:

```ts
  /** Why it goes to the end: taken only when nothing else is left; null — it does not. */
  putBack: PutBackReason | null;
}
```

Стало:

```ts
  /** Why it goes to the end: taken only when nothing else is left; null — it does not. */
  putBack: PutBackReason | null;
  /** The level of price of a list without a budget (stage 10, part 19); none — no levels. */
  level?: PriceLevel;
}
```

#### Правка `apps/api/src/search/offer-pick.ts`

Было:

```ts
export function byBeachLine<T extends Pick<PickCandidate, 'beachLine'>>(offers: readonly T[]): T[] {
  const rank = (offer: T): number => offer.beachLine ?? UNKNOWN_LINE;
  return [...offers].sort((one, other) => rank(one) - rank(other));
}
```

Стало:

```ts
export function byBeachLine<T extends Pick<PickCandidate, 'beachLine'>>(offers: readonly T[]): T[] {
  const rank = (offer: T): number => offer.beachLine ?? UNKNOWN_LINE;
  return [...offers].sort((one, other) => rank(one) - rank(other));
}

/**
 * The levels of price of a list without a budget (stage 10, part 19 — the agency: «в подборке…
 * бюджетные, средний и выше среднего»; the owner, 2026-11-20: «1 бюджетный, 2 средних и 2 выше
 * среднего… если про бюджет не сказано»).
 */
export const PRICE_LEVELS = ['budget', 'middle', 'upper'] as const;
export type PriceLevel = (typeof PRICE_LEVELS)[number];

/**
 * The places of each level in a list of `limit` places (stage 10, part 19): one budget place a five
 * places (one at least), the rest halved between the middle and the upper, the odd one to the middle
 * — 5: 1, 2, 2; 3: 1, 1, 1; 4: 1, 2, 1; 8: 2, 3, 3; 10: 2, 4, 4.
 */
export function levelPlaces(limit: number): Record<PriceLevel, number> {
  if (limit < 1) return { budget: 0, middle: 0, upper: 0 };
  const budget = Math.max(1, Math.round(limit / 5));
  const rest = limit - budget;
  return { budget, middle: Math.ceil(rest / 2), upper: Math.floor(rest / 2) };
}

/**
 * The level of each hotel of `hotels` (one offer a hotel; stage 10, part 19) by thirds of them by
 * price: the cheapest third budget, the next middle, the dearest upper — the hotel at place `at` of
 * `n` is PRICE_LEVELS[⌊3·at / n⌋]; the order given breaks ties. 30 hotels: 10, 10, 10; 6: 2, 2, 2;
 * 8: 3, 3, 2; 4: 2, 1, 1; 2: 1, 1, 0.
 */
export function priceLevelsOf(
  hotels: readonly Pick<PickCandidate, 'hotel' | 'price'>[],
): Map<string, PriceLevel> {
  const sorted = [...hotels].sort((one, other) => one.price - other.price);
  return new Map<string, PriceLevel>(
    sorted.map((one, at) => [one.hotel, PRICE_LEVELS[Math.floor((at * 3) / sorted.length)]!]),
  );
}

/** How many of each level `levels` has (stage 10, part 19); undefined — none has a level. */
export function levelCounts(
  levels: readonly (PriceLevel | undefined)[],
): Partial<Record<PriceLevel, number>> | undefined {
  const counts: Partial<Record<PriceLevel, number>> = {};
  for (const level of levels) if (level !== undefined) counts[level] = (counts[level] ?? 0) + 1;
  return Object.keys(counts).length === 0 ? undefined : counts;
}

/**
 * A list without a budget (stage 10, part 19; the agency's task 3; the owner's decisions of
 * 2026-11-19, point 7, and of 2026-11-20): the places of each level by levelPlaces, the level of a
 * hotel by priceLevelsOf over the hotels not put back — those of the agency's list (when
 * `agencyPlaces`) among themselves, the others among themselves. In this order:
 *
 * 1. the agency's hotels — every one when they fit in `agencyPlaces` (stage 10, part 2: «если есть
 *    из справочника 5 отелей то давай все 5»), else of each level as levelPlaces(`agencyPlaces`)
 *    gives, a level short — the rest in their order; their order — advised first, then the closer
 *    to the beach (stage 10, part 7), then by price;
 * 2. the family room of a party of four or more (stage 9, part 3), in a place left;
 * 3. of each level, as many as the list lacks of levelPlaces(`limit`), from the other hotels: of
 *    the budget the cheapest, of the middle and the upper the rated first, then by price;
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
  const ofAgency = (offer: T): boolean =>
    agencyShare > 0 && (offer.agency === 'first' || offer.agency === 'listed');
  const agency = first.filter(ofAgency);
  const others = first.filter((offer) => !ofAgency(offer));
  const levels = new Map([...priceLevelsOf(agency), ...priceLevelsOf(others)]);
  // The agency's order: advised first, then the closer to the beach; by price within (stable).
  const mark = (offer: T): number => (offer.agency === 'first' ? 0 : 1);
  const agencyOrder = [...agency].sort(
    (one, other) =>
      mark(one) - mark(other) ||
      (one.beachLine ?? UNKNOWN_LINE) - (other.beachLine ?? UNKNOWN_LINE),
  );
  const picked = new Map<string, { offer: T; why: PickReason; level?: PriceLevel }>();
  const put = (offer: T, why: PickReason): void => {
    const level = levels.get(offer.hotel);
    picked.set(offer.hotel, { offer, why, ...(level === undefined ? {} : { level }) });
  };
  const fill = (from: readonly T[], count: number, why: (offer: T) => PickReason): void => {
    let left = count;
    for (const offer of from) {
      if (left <= 0 || picked.size >= options.limit) return;
      if (picked.has(offer.hotel)) continue;
      put(offer, why(offer));
      left -= 1;
    }
  };
  const ofLevel = (from: readonly T[], level: PriceLevel): T[] =>
    from.filter((offer) => levels.get(offer.hotel) === level);
  // 1. The agency's hotels.
  if (agency.length <= agencyShare) {
    fill(agencyOrder, agencyShare, () => 'agency_pick');
  } else {
    const share = levelPlaces(agencyShare);
    for (const level of PRICE_LEVELS) {
      fill(ofLevel(agencyOrder, level), share[level], () => 'agency_pick');
    }
    fill(agencyOrder, agencyShare - picked.size, () => 'agency_pick');
  }
  // 2. The family room of a large party.
  if (family !== undefined) fill([family], 1, () => 'family_room');
  // 3. The levels the list lacks, from the other hotels.
  const target = levelPlaces(options.limit);
  const has = (level: PriceLevel): number =>
    [...picked.values()].filter((one) => one.level === level).length;
  for (const level of PRICE_LEVELS) {
    const inLevel = ofLevel(others, level);
    const order =
      level === 'budget'
        ? inLevel
        : [...inLevel.filter((offer) => offer.rated), ...inLevel.filter((offer) => !offer.rated)];
    fill(order, target[level] - has(level), (offer) =>
      level === 'budget' ? 'cheapest' : offer.rated ? 'top_rated' : offer.block ? 'block' : 'more',
    );
  }
  // 4. The places left.
  fill([...first, ...last], options.limit, () => 'more');
  return [...picked.values()].sort((one, other) => one.offer.price - other.offer.price);
}
```

#### Правка `apps/api/src/search/offer-pick.ts`

Было:

```ts
export function pickOffers<T extends PickCandidate>(
  offers: readonly T[],
  options: PickOptions,
): { offer: T; why: PickReason }[] {
```

Стало:

```ts
export function pickOffers<T extends PickCandidate>(
  offers: readonly T[],
  options: PickOptions,
): { offer: T; why: PickReason; level?: PriceLevel }[] {
```

#### Правка `apps/api/src/search/offer-pick.ts`

Было:

```ts
      ? byPrice.find((offer) => !putBack(offer) && FAMILY_ROOM.test(offer.room))
      : undefined;
  const agencyShare = Math.min(Math.max(0, options.agencyPlaces ?? 0), options.limit);
```

Стало:

```ts
      ? byPrice.find((offer) => !putBack(offer) && FAMILY_ROOM.test(offer.room))
      : undefined;
  // A list without a budget (stage 10, part 19): three levels of price.
  if (options.levels === true) return pickByLevels(first, last, family, options);
  const agencyShare = Math.min(Math.max(0, options.agencyPlaces ?? 0), options.limit);
```

#### Правка `apps/api/src/search/offer-pick.ts`

Было:

```ts
): { list: { offer: T; why: PickReason }[]; candidates: PickedCandidate<T>[] } {
  const list = pickOffers(offers, options);
  if (list.length === 0) return { list, candidates: [] };
  const wide = pickOffers(offers, { ...options, limit: Math.max(size, options.limit) });
  const byHotel = new Map<string, { offer: T; why: PickReason }>();
```

Стало:

```ts
): {
  list: { offer: T; why: PickReason; level?: PriceLevel }[];
  candidates: PickedCandidate<T>[];
} {
  const list = pickOffers(offers, options);
  if (list.length === 0) return { list, candidates: [] };
  const wide = pickOffers(offers, { ...options, limit: Math.max(size, options.limit) });
  const byHotel = new Map<string, { offer: T; why: PickReason; level?: PriceLevel }>();
```

#### Правка `apps/api/src/search/offer-pick.ts`

Было:

```ts
    candidates: all.map(({ offer, why }) => ({
      offer,
      why,
      required: required.get(offer.id) ?? null,
      putBack: reasonOf(offer),
    })),
```

Стало:

```ts
    candidates: all.map(({ offer, why, level }) => ({
      offer,
      why,
      required: required.get(offer.id) ?? null,
      putBack: reasonOf(offer),
      // The level of price of a list without a budget (stage 10, part 19).
      ...(level === undefined ? {} : { level }),
    })),
```

#### Правка `apps/api/src/search/offer-pick.ts`

Было:

```ts
 * list of `places` places (CHOICE_REFUSALS); null — it can.
 */
export function refuseChoice(
  chosen: readonly (string | undefined)[],
  candidates: readonly { offer: { id: string }; required: unknown; putBack: unknown }[],
  places: number,
): ChoiceRefusal | null {
```

Стало:

```ts
 * list of `places` places (CHOICE_REFUSALS); null — it can. Stage 10, part 19: `levels` — a level of
 * price of the code's list (levelCounts) that none of the chosen has; none — not checked.
 */
export function refuseChoice(
  chosen: readonly (string | undefined)[],
  candidates: readonly {
    offer: { id: string };
    required: unknown;
    putBack: unknown;
    level?: PriceLevel | null;
  }[],
  places: number,
  levels?: Readonly<Partial<Record<PriceLevel, number>>>,
): ChoiceRefusal | null {
```

#### Правка `apps/api/src/search/offer-pick.ts`

Было:

```ts
    return 'required';
  }
  const leftOut
```

Стало:

```ts
    return 'required';
  }
  // A list without a budget (stage 10, part 19): each level of the code's list is in the choice —
  // how many of each, the customer's words decide (night flights, the beach).
  if (levels !== undefined) {
    const chosenLevels = new Set(
      candidates.filter((one) => taken.has(one.offer.id)).map((one) => one.level ?? null),
    );
    if (PRICE_LEVELS.some((level) => (levels[level] ?? 0) > 0 && !chosenLevels.has(level))) {
      return 'levels';
    }
  }
  const leftOut
```

- [ ] **Step 4: тесты проходят; типы**

`pnpm vitest run apps/api/src/search/offer-levels.spec.ts apps/api/src/search/offer-pick.spec.ts apps/api/src/search/offer-candidates.spec.ts` и `pnpm --filter @amin/api typecheck` — `Test Files  3 passed (3)`, `Tests  50 passed (50)`; типы — без ошибок..

- [ ] **Step 5: коммит** `feat(search): a list without a budget — one budget, two middle, two upper`

### Task 2: feat(ai): the levels of price in search_tours and choose_offers; no budget asked by the tools

- [ ] **Step 1: тесты**

#### Правка `apps/api/src/ai/ai-model-picks.spec.ts`

Было:

```ts
    expect(searched.at(-1)).toEqual({ conversationId: CONVERSATION, pageSize: 8, forAi: true });
```

Стало:

```ts
    // Stage 10, part 19: no budget — the list of three levels of price.
    expect(searched.at(-1)).toEqual({
      conversationId: CONVERSATION,
      pageSize: 8,
      forAi: true,
      levels: true,
    });
```

#### Правка `apps/api/src/ai/ai-model-picks.spec.ts`

Было:

```ts
    expect((result.output['offers'] as Record<string, unknown>[])[0]).toMatchObject({
      why: 'cheapest',
    });
  });
});
```

Стало:

```ts
    expect((result.output['offers'] as Record<string, unknown>[])[0]).toMatchObject({
      why: 'cheapest',
    });
  });
});

describe('the levels of price of a list without a budget (stage 10, part 19)', () => {
  /** Hotels 1–3 budget, 4–6 middle, 7–10 upper; the code's list — 1, 4, 5, 7. */
  const LEVELLED: AiSearchResults = {
    ...resultsWith(OFFERS, [id(1), id(4), id(5), id(7)]),
    priceLevels: Object.fromEntries(
      OFFERS.map(
        (offer, at) => [offer.id, at < 3 ? 'budget' : at < 6 ? 'middle' : 'upper'] as const,
      ),
    ),
  };
  const levelsOf = (output: Record<string, unknown>) =>
    (output['offers'] as Record<string, unknown>[]).map((offer) => [
      offer['hotel'],
      offer['price_level'],
    ]);

  it('asks the levels without a budget, gives each candidate its level and the levels to choose', async () => {
    const shown = new Shown();
    const context: ToolContext = { conversationId: CONVERSATION };

    const result = await toolsWith(LEVELLED, shown).call('search_tours', SEARCH, context);

    expect(searched.at(-1)).toMatchObject({ levels: true, candidates: true });
    expect(result.output).toMatchObject({
      status: 'choose',
      places: 4,
      price_levels: { budget: 1, middle: 2, upper: 1 },
    });
    const candidates = result.output['candidates'] as Record<string, unknown>[];
    expect(candidates.map((one) => one['price_level'])).toEqual([
      'budget',
      'budget',
      'budget',
      'middle',
      'middle',
      'middle',
      'upper',
      'upper',
      'upper',
      'upper',
    ]);
    expect(context.choice?.levels).toEqual({ budget: 1, middle: 2, upper: 1 });
  });

  it('refuses a choice short of a level: the code’s list goes, each offer with its level', async () => {
    const shown = new Shown();
    const context: ToolContext = { conversationId: CONVERSATION };
    const tools = toolsWith(LEVELLED, shown);
    await tools.call('search_tours', SEARCH, context);

    const result = await tools.call(
      'choose_offers',
      JSON.stringify({ labels: ['A', 'B', 'C', 'D'] }),
      context,
    );

    expect(result.output).toMatchObject({ chosen_by: 'code', choice_refused: 'levels' });
    expect(levelsOf(result.output)).toEqual([
      ['Hotel 1', 'budget'],
      ['Hotel 4', 'middle'],
      ['Hotel 5', 'middle'],
      ['Hotel 7', 'upper'],
    ]);
  });

  it('takes a choice of the levels of the code’s list, each offer with its level', async () => {
    const shown = new Shown();
    const context: ToolContext = { conversationId: CONVERSATION };
    const tools = toolsWith(LEVELLED, shown);
    await tools.call('search_tours', SEARCH, context);

    const result = await tools.call(
      'choose_offers',
      JSON.stringify({ labels: ['A', 'E', 'F', 'H'] }),
      context,
    );

    expect(result.output).toMatchObject({ chosen_by: 'model' });
    expect(levelsOf(result.output)).toEqual([
      ['Hotel 1', 'budget'],
      ['Hotel 5', 'middle'],
      ['Hotel 6', 'middle'],
      ['Hotel 8', 'upper'],
    ]);
    expect(result.list!.text).not.toMatch(/budget|middle|upper|бюджетн|средн/iu);
  });

  it('asks no levels with a budget named', async () => {
    const shown = new Shown();
    const budgeted = {
      ...(JSON.parse(SEARCH) as Record<string, unknown>),
      budget_max: 2_000,
      budget_currency: 'USD',
    };

    await toolsWith(RESULTS, shown).call('search_tours', JSON.stringify(budgeted), {
      conversationId: CONVERSATION,
    });

    expect(searched.at(-1)!.levels).toBeUndefined();
  });
});
```

#### Правка `apps/api/src/ai/ai-tools.spec.ts`

Было:

```ts
        newYear: true,
        direction: 'Анталия',
        destination: 'Турция',
      },
      { conversationId: context.conversationId, pageSize: 8, forAi: true },
    ]);
```

Стало:

```ts
        newYear: true,
        direction: 'Анталия',
        destination: 'Турция',
        // Stage 10, part 19: no budget — the list of three levels of price.
        levels: true,
      },
      { conversationId: context.conversationId, pageSize: 8, forAi: true, levels: true },
    ]);
```

- [ ] **Step 2: тесты падают**

`pnpm vitest run apps/api/src/ai/ai-model-picks.spec.ts` — `Tests  4 failed | 14 passed (18)` (новые три и «searches as before…» — нет `levels: true`; «asks no levels with a budget named» проходит и до кода)..

- [ ] **Step 3: код**

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
  type PickOptions,
  pickOffers,
  type PutBackReason,
  type RequiredReason,
} from './offer-pick.js';
```

Стало:

```ts
  type PickOptions,
  pickOffers,
  type PriceLevel,
  type PutBackReason,
  type RequiredReason,
} from './offer-pick.js';
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
   * hotels no places of their own — the list by the rules of stage 9, from the cheapest.
   */
  cheaper?: boolean;
}
```

Стало:

```ts
   * hotels no places of their own — the list by the rules of stage 9, from the cheapest.
   */
  cheaper?: boolean;
  /**
   * The AI's list of three levels of price (stage 10, part 19: `search_tours` without a budget and
   * not «дешевле»; pickByLevels); kept off by a budget of the request and by `cheaper`.
   */
  levels?: boolean;
}
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
    beachLines?: Record<string, number>;
    candidates?: AiCandidates;
```

Стало:

```ts
    beachLines?: Record<string, number>;
    /**
     * The level of price of an offer of a list without a budget (stage 10, part 19), by the offer's
     * id, of `offers` and the candidates; absent when the list has no levels.
     */
    priceLevels?: Record<string, PriceLevel>;
    candidates?: AiCandidates;
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
              beachLines: undefined,
              choices: undefined,
```

Стало:

```ts
              beachLines: undefined,
              priceLevels: undefined,
              choices: undefined,
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
    const { offers, picks, agencyNotes, beachLines, choices, candidates, cheapestOther, told } =
      page;
```

Стало:

```ts
    const {
      offers,
      picks,
      agencyNotes,
      beachLines,
      priceLevels,
      choices,
      candidates,
      cheapestOther,
      told,
    } = page;
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
      ...(beachLines === undefined || Object.keys(beachLines).length === 0 ? {} : { beachLines }),
```

Стало:

```ts
      ...(beachLines === undefined || Object.keys(beachLines).length === 0 ? {} : { beachLines }),
      // The levels of price of a list without a budget (stage 10, part 19).
      ...(priceLevels === undefined || Object.keys(priceLevels).length === 0
        ? {}
        : { priceLevels }),
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
    beachLines: Record<string, number>;
    choices: Record<string, OfferChoice>;
    candidates?: Omit<AiCandidates, 'offers'> & { offers: StoredOffer[] };
```

Стало:

```ts
    beachLines: Record<string, number>;
    priceLevels: Record<string, PriceLevel>;
    choices: Record<string, OfferChoice>;
    candidates?: Omit<AiCandidates, 'offers'> & { offers: StoredOffer[] };
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
      mealNear: (100 + mealNear) / 100,
      familyFrom,
    };
```

Стало:

```ts
      mealNear: (100 + mealNear) / 100,
      familyFrom,
      // Three levels of price (stage 10, part 19): no budget named, not «дешевле».
      levels: asked.levels === true && search.query.budget === undefined && asked.cheaper !== true,
    };
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
        beachLines: {},
        choices: {},
        told: {
```

Стало:

```ts
        beachLines: {},
        priceLevels: {},
        choices: {},
        told: {
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
      const beachLines: Record<string, number> = {};
      const choices: Record<string, OfferChoice> = {};
      const required: Record<string, RequiredReason> = {};
```

Стало:

```ts
      const beachLines: Record<string, number> = {};
      const priceLevels: Record<string, PriceLevel> = {};
      const choices: Record<string, OfferChoice> = {};
      const required: Record<string, RequiredReason> = {};
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
        if (one.offer.choice !== undefined) choices[id] = one.offer.choice;
        if (one.required !== null) required[id] = one.required;
```

Стало:

```ts
        if (one.offer.choice !== undefined) choices[id] = one.offer.choice;
        if (one.level !== undefined) priceLevels[id] = one.level;
        if (one.required !== null) required[id] = one.required;
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
        beachLines,
        choices,
        ...(cheaper === undefined ? {} : { cheapestOther: cheaper.stored }),
        told: toldOf(),
        candidates: {
```

Стало:

```ts
        beachLines,
        priceLevels,
        choices,
        ...(cheaper === undefined ? {} : { cheapestOther: cheaper.stored }),
        told: toldOf(),
        candidates: {
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
    const beachLines: Record<string, number> = {};
    const choices: Record<string, OfferChoice> = {};
    picked.forEach(({ offer, why }, at) => {
      const id = offers[at]!.id;
      picks[id] = why;
```

Стало:

```ts
    const beachLines: Record<string, number> = {};
    const priceLevels: Record<string, PriceLevel> = {};
    const choices: Record<string, OfferChoice> = {};
    picked.forEach(({ offer, why, level }, at) => {
      const id = offers[at]!.id;
      picks[id] = why;
      if (level !== undefined) priceLevels[id] = level;
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
      beachLines,
      choices,
      ...(cheaper === undefined ? {} : { cheapestOther: cheaper.stored }),
      told: toldOf(),
    };
  }
```

Стало:

```ts
      beachLines,
      priceLevels,
      choices,
      ...(cheaper === undefined ? {} : { cheapestOther: cheaper.stored }),
      told: toldOf(),
    };
  }
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
import { type PutBackReason, refuseChoice, type RequiredReason } from '../search/offer-pick.js';
```

Стало:

```ts
import {
  levelCounts,
  type PriceLevel,
  type PutBackReason,
  refuseChoice,
  type RequiredReason,
} from '../search/offer-pick.js';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    required: RequiredReason | null;
    putBack: PutBackReason | null;
  }[];
  places: number;
```

Стало:

```ts
    required: RequiredReason | null;
    putBack: PutBackReason | null;
    /** The level of price of a list without a budget (stage 10, part 19). */
    level?: PriceLevel;
  }[];
  places: number;
  /** The levels of price of the code's list, by count (stage 10, part 19): each to be chosen. */
  levels?: Partial<Record<PriceLevel, number>>;
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  beachLines?: Readonly<Record<string, number>> | undefined;
  choices?: Readonly<Record<string, OfferChoice>> | undefined;
```

Стало:

```ts
  beachLines?: Readonly<Record<string, number>> | undefined;
  /** The level of price of an offer of a list without a budget (stage 10, part 19). */
  priceLevels?: Readonly<Record<string, PriceLevel>> | undefined;
  choices?: Readonly<Record<string, OfferChoice>> | undefined;
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    /** The line of the beach (stage 10, part 7); none — not known. */
    beachLine: number | undefined;
    choice: OfferChoice | undefined;
```

Стало:

```ts
    /** The line of the beach (stage 10, part 7); none — not known. */
    beachLine: number | undefined;
    /** The level of price (stage 10, part 19); none — the list has no levels. */
    priceLevel: PriceLevel | undefined;
    choice: OfferChoice | undefined;
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    ...(data.beachLine === undefined ? {} : { beach_line: data.beachLine }),
    airline: airlineOf(raw.tour) ?? null,
```

Стало:

```ts
    ...(data.beachLine === undefined ? {} : { beach_line: data.beachLine }),
    ...(data.priceLevel === undefined ? {} : { price_level: data.priceLevel }),
    airline: airlineOf(raw.tour) ?? null,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```text
линия пляжа), без пожеланий — разные по цене и уровню; put_back
```

Стало:

```text
линия пляжа), бюджета нет — по price_levels; put_back
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```text
put_back — взят put_back, когда есть другие), список составлен
```

Стало:

```text
put_back — взят put_back, когда есть другие, levels — нет уровня из price_levels), список составлен
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```text
Вызывай, когда известно нужное и клиент ответил о бюджете (правила):
```

Стало:

```text
Вызывай, когда известно нужное (правила):
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```text
places — сколько мест в списке, required — обязателен
```

Стало:

```text
places — сколько мест в списке, price_levels — сколько вариантов каждого price_level взять, required — обязателен
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```text
airline — авиакомпания перелёта тура, null — не указана. Номера №1
```

Стало:

```text
airline — авиакомпания перелёта тура, null — не указана; price_level — уровень цены подборки без бюджета (budget, middle, upper): для совета. Номера №1
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
            // «Показать дешевле» (stage 10, part 4): the agency's hotels get no places of their own.
            ...(input.cheaper ? { cheaper: true } : {}),
```

Стало:

```ts
            // «Показать дешевле» (stage 10, part 4): the agency's hotels get no places of their own.
            ...(input.cheaper ? { cheaper: true } : {}),
            // No budget, not «дешевле»: three levels of price (stage 10, part 19).
            ...(wanted.budget === undefined && !input.cheaper ? { levels: true } : {}),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      offers: inList.map((offer) => {
        const tour = readOfferRaw(offer.raw).tour;
```

Стало:

```ts
      offers: inList.map((offer) => {
        const tour = readOfferRaw(offer.raw).tour;
        // The level of price of a list without a budget (stage 10, part 19): for the advice.
        const level = data.priceLevels?.[source(offer)];
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
          ...(beachLines[offer.id] === undefined ? {} : { beach_line: beachLines[offer.id] }),
```

Стало:

```ts
          ...(beachLines[offer.id] === undefined ? {} : { beach_line: beachLines[offer.id] }),
          ...(level === undefined ? {} : { price_level: level }),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    const candidates = pool.offers.map((offer) => ({
      offer,
      required: pool.required[offer.id] ?? null,
      putBack: pool.putBack[offer.id] ?? null,
    }));
    const places = pool.list.length;
```

Стало:

```ts
    // The levels of price of a list without a budget (stage 10, part 19): the choice keeps each level
    // of the code's list.
    const levelOf = (id: string): PriceLevel | undefined => found.priceLevels?.[id];
    const levels = levelCounts(pool.list.map(levelOf));
    const candidates = pool.offers.map((offer) => {
      const level = levelOf(offer.id);
      return {
        offer,
        required: pool.required[offer.id] ?? null,
        putBack: pool.putBack[offer.id] ?? null,
        ...(level === undefined ? {} : { level }),
      };
    });
    const places = pool.list.length;
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    context.choice = { labels, candidates, places, fallback: pool.list, show };
```

Стало:

```ts
    context.choice = {
      labels,
      candidates,
      places,
      fallback: pool.list,
      show,
      ...(levels === undefined ? {} : { levels }),
    };
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        status: 'choose',
        places,
        candidates: candidates.map((one, at) =>
```

Стало:

```ts
        status: 'choose',
        places,
        ...(levels === undefined ? {} : { price_levels: levels }),
        candidates: candidates.map((one, at) =>
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
            beachLine: found.beachLines?.[one.offer.id],
```

Стало:

```ts
            beachLine: found.beachLines?.[one.offer.id],
            priceLevel: one.level,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        const refused = refuseChoice(ids, pending.candidates, pending.places);
```

Стало:

```ts
        const refused = refuseChoice(ids, pending.candidates, pending.places, pending.levels);
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```text
пожеланий нет — разные по цене и уровню.
```

Стало:

```text
бюджета нет — уровни цены по price_levels.
```

- [ ] **Step 4: тесты проходят; типы**

`pnpm vitest run apps/api/src/ai/ai-model-picks.spec.ts apps/api/src/ai/ai-tools.spec.ts apps/api/src/ai/settings-in-texts.spec.ts apps/api/src/ai/prompt-additions.spec.ts apps/api/src/search` и `pnpm --filter @amin/api typecheck` — `apps/api/src/ai/ai-model-picks.spec.ts` + `apps/api/src/search`: `Test Files  19 passed (19)`, `Tests  297 passed (297)`; типы — без ошибок. Прогон `apps/api/src/ai` целиком: `Tests  2 failed | 544 passed (546)` — `ai-tools.spec.ts` «passes the New Year, the direction…» (в опциях поиска теперь `levels: true`; правка добавлена в шаг 1 этой задачи) и отпечаток `AI_RULES` (задача 3); после правки `ai-tools.spec.ts` + `ai-model-picks.spec.ts` — `Tests  62 passed (62)`..

- [ ] **Step 5: коммит** `feat(ai): the levels of price in search_tours and choose_offers; no budget asked by the tools`

### Task 3: feat(ai): migration 0059 — the budget not asked before the search, the next search near the price liked

- [ ] **Step 1: тесты**

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
import {
  HANDOFF_PROMPT,
  PROMPT_ADDITIONS,
  ROLE_ADDITION,
  SALES_ADDITION,
  STYLE_ADDITION,
} from './prompt-additions.js';
```

Стало:

```ts
import {
  HANDOFF_PROMPT,
  PROMPT_ADDITIONS,
  ROLE_ADDITION,
  SALES_ADDITION,
  SALES_NO_BUDGET,
  STYLE_ADDITION,
} from './prompt-additions.js';
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
/** The texts of the migration between `$prompt$`, in their order. */
const quoted = [...MIGRATION.matchAll(/\$prompt\$([\s\S]*?)\$prompt\$/g)].map((one) => one[1]);
```

Стало:

```ts
/** The texts of a migration between `$prompt$`, in their order. */
const quotedIn = (sql: string) =>
  [...sql.matchAll(/\$prompt\$([\s\S]*?)\$prompt\$/g)].map((one) => one[1]);
const quoted = quotedIn(MIGRATION);
const MIGRATION_0059 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0059_sales_no_budget.sql'),
  'utf8',
);
/** The block of `system.sales` as migration 0058 added it (stage 10, part 12); 0059 changed it. */
const SALES_0058 = `Порядок вопросов и поиска (дополнение к правилам выше).
— Направление не названо — первым спроси его, а взрослых и детей объедини в один вопрос.
— Точных дат не требуй: «начало», «середину» или «конец месяца» ищи окном в 10–15 дней, а уточняй уже по найденному.
— Не хватает только бюджета — один короткий вопрос, потом поиск.
— «Покажите варианты» или нет ответа о бюджете — ищи без бюджета и второй раз не спрашивай.
— Перед поиском отеля по названию (find_hotel_tours) и советом направления (suggest_destinations) бюджет не спрашивай.
— До поиска не спрашивай о кровати ребёнку и номерах: другой уровень отелей предложи по найденному.
— Клиент назвал отель — другие отели вместо него не присылай, пока он сам не согласится на похожие.
— Советуя направление, в первую очередь предлагай готовые турпакеты на блочных местах из города вылета клиента.
— Платные доп. услуги не перечисляй списком и не предлагай в каждом ответе: предложи одну-две к месту или когда клиент спросит.
— К месту — когда клиент спросил о трансфере, VIP-зале или экскурсиях; с маленькими детьми или большим багажом — индивидуальный трансфер.
— После подробностей о варианте предлагай следующий шаг: оформить заявку (спросить имя) или сравнить с другим вариантом.`;
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
    expect(quoted).toEqual([SALES_ADDITION, STYLE_ADDITION, ROLE_ADDITION, HANDOFF_PROMPT]);
```

Стало:

```ts
    expect(quoted).toEqual([SALES_0058, STYLE_ADDITION, ROLE_ADDITION, HANDOFF_PROMPT]);
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
    expect(SALES_ADDITION).toContain(
      'Не хватает только бюджета — один короткий вопрос, потом поиск.',
    );
```

Стало:

```ts
    // Stage 10, part 19: the budget not asked before the search.
    expect(SALES_ADDITION).toContain('Бюджет до поиска не спрашивай');
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
    // Stage 10, part 18 (final review): the exception to «не спрашивай о номерах» and a child of 12 and over alone in a room, +188.
```

Стало:

```ts
    // Stage 10, part 18 (final review): the exception to «не спрашивай о номерах» and a child of 12 and over alone in a room, +188.
    // Stage 10, part 19: the budget not asked, the levels of price, the search near the price liked — shorter (see the plan).
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
  it('puts the prompt of the handoff after the sales, before the style', () => {
```

Стало:

```ts
  it('takes the budget asked before the search away by migration 0059, word for word (stage 10, part 19)', () => {
    expect(quotedIn(MIGRATION_0059)).toEqual(SALES_NO_BUDGET.flat());
    expect(SALES_NO_BUDGET.reduce((text, [was, now]) => text.replace(was, now), SALES_0058)).toBe(
      SALES_ADDITION,
    );
    // The first phrase is the one migration 0056 put in the text of the sales.
    expect(
      readFileSync(join(import.meta.dirname, '../../drizzle/0056_sales_budget.sql'), 'utf8'),
    ).toContain(`$prompt$${SALES_NO_BUDGET[0]![0]}$prompt$`);
    expect(SALES_ADDITION).not.toMatch(/спроси\p{L}*\s+бюджет|вопрос[^\n]*бюджет/iu);
    expect(SALES_ADDITION).toContain('1 бюджетный, 2 средних и 2 выше среднего');
    expect(SALES_ADDITION).toContain('около его цены (budget_max чуть выше неё)');
    expect(SALES_ADDITION).toContain('«дороговато» — budget_max ниже цены этого варианта');
  });

  it('puts the prompt of the handoff after the sales, before the style', () => {
```

#### Правка `apps/api/src/ai/settings-in-texts.spec.ts`

Было:

```ts
      // part 18: a group of six and more, rooms alike; its final review: the exception to the questions, a child of 12 alone.
    ).toBe('f91f1e42a6225baf5e0386bc3e322f008bf2928408648bc533dfe21c79b47f03');
```

Стало:

```ts
      // part 18: a group of six and more, rooms alike; its final review: the exception to the questions, a child of 12 alone;
      // part 19: the levels of price to choose without a budget.
    ).toBe('4d29891aa496acd222a5e2ba6684a16833eb61adae5d0697f0239946b6479fb5');
```

- [ ] **Step 2: тесты падают**

`pnpm vitest run apps/api/src/ai/prompt-additions.spec.ts` — `Error: ENOENT … apps/api/drizzle/0059_sales_no_budget.sql`, `Tests  no tests`..

- [ ] **Step 3: код**

#### Правка `apps/api/src/ai/prompt-additions.ts`

Было:

```ts
/** Added to `system.sales`: what to ask, in what order, when to search, what to offer. */
export const SALES_ADDITION = `Порядок вопросов и поиска (дополнение к правилам выше).
— Направление не названо — первым спроси его, а взрослых и детей объедини в один вопрос.
— Точных дат не требуй: «начало», «середину» или «конец месяца» ищи окном в 10–15 дней, а уточняй уже по найденному.
— Не хватает только бюджета — один короткий вопрос, потом поиск.
— «Покажите варианты» или нет ответа о бюджете — ищи без бюджета и второй раз не спрашивай.
— Перед поиском отеля по названию (find_hotel_tours) и советом направления (suggest_destinations) бюджет не спрашивай.
— До поиска не спрашивай о кровати ребёнку и номерах: другой уровень отелей предложи по найденному.
```

Стало:

```ts
/**
 * Added to `system.sales`: what to ask, in what order, when to search, what to offer — as migration
 * 0059 leaves it (stage 10, part 19: SALES_NO_BUDGET; 0058 added it with the budget asked).
 */
export const SALES_ADDITION = `Порядок вопросов и поиска (дополнение к правилам выше).
— Направление не названо — первым спроси его, а взрослых и детей объедини в один вопрос.
— Точных дат не требуй: «начало», «середину» или «конец месяца» ищи окном в 10–15 дней, а уточняй уже по найденному.
— Бюджет до поиска не спрашивай: без бюджета подборка — 1 бюджетный, 2 средних и 2 выше среднего.
— Понравился вариант — следующие ищи около его цены (budget_max чуть выше неё); «дороговато» — budget_max ниже цены этого варианта.
— До поиска не спрашивай о кровати ребёнку и номерах: другой уровень отелей предложи по найденному.
```

#### Правка `apps/api/src/ai/prompt-additions.ts`

Было:

```ts
/** The blocks of migration 0058, by the key of the prompt they end. */
export const PROMPT_ADDITIONS = {
  'system.sales': SALES_ADDITION,
  'system.style': STYLE_ADDITION,
  'system.role': ROLE_ADDITION,
} as const;
```

Стало:

```ts
/** The blocks of migration 0058, by the key of the prompt they end. */
export const PROMPT_ADDITIONS = {
  'system.sales': SALES_ADDITION,
  'system.style': STYLE_ADDITION,
  'system.role': ROLE_ADDITION,
} as const;

/**
 * What migration 0059 replaces in the active `system.sales` (stage 10, part 19; the agency's task
 * 3; the owner, 2026-11-19: «да отменяем» the budget asked before the search): [the phrase, its
 * replacement] — the first of the text of 0056, the others of the block of 0058; an empty
 * replacement takes the line away. The texts of the migration, word for word
 * (prompt-additions.spec.ts).
 */
export const SALES_NO_BUDGET: readonly (readonly [string, string])[] = [
  [
    'До поиска спроси бюджет на всех — в том же сообщении, что и недостающие данные; «не знаю» или «любой» — ищи без бюджета и не переспрашивай. Про звёзды заранее не спрашивай',
    'Как только они известны — сразу ищи; бюджет (если клиент не назвал его сам) и звёзды заранее не спрашивай',
  ],
  [
    '— Не хватает только бюджета — один короткий вопрос, потом поиск.',
    '— Бюджет до поиска не спрашивай: без бюджета подборка — 1 бюджетный, 2 средних и 2 выше среднего.',
  ],
  [
    '— «Покажите варианты» или нет ответа о бюджете — ищи без бюджета и второй раз не спрашивай.',
    '— Понравился вариант — следующие ищи около его цены (budget_max чуть выше неё); «дороговато» — budget_max ниже цены этого варианта.',
  ],
  [
    '\n— Перед поиском отеля по названию (find_hotel_tours) и советом направления (suggest_destinations) бюджет не спрашивай.',
    '',
  ],
];
```

Создайте `apps/api/drizzle/0059_sales_no_budget.sql`:

```sql
-- By hand (stage 10, part 19; the agency's task 3; the owner, 2026-11-19: «да отменяем» the budget
-- asked before the search): a new version of the ACTIVE `system.sales` with the phrases that ask
-- the budget before the search replaced — of the text of 0056 and of the block of 0058
-- (src/ai/prompt-additions.ts, SALES_NO_BUDGET: the same texts, a test compares them). The copy of
-- the active text with the phrases replaced; the same as the active text (none of them in it — an
-- administrator's text, or the migration run again) — nothing changes; else the active version off
-- (the partial unique index of one active version allows no moment with two) and the copy the next
-- version, active. The version before stays in the history. No change of the schema.
CREATE TEMPORARY TABLE "prompts_0059" AS
SELECT replace(replace(replace(replace(
  "content",
  $prompt$До поиска спроси бюджет на всех — в том же сообщении, что и недостающие данные; «не знаю» или «любой» — ищи без бюджета и не переспрашивай. Про звёзды заранее не спрашивай$prompt$,
  $prompt$Как только они известны — сразу ищи; бюджет (если клиент не назвал его сам) и звёзды заранее не спрашивай$prompt$),
  $prompt$— Не хватает только бюджета — один короткий вопрос, потом поиск.$prompt$,
  $prompt$— Бюджет до поиска не спрашивай: без бюджета подборка — 1 бюджетный, 2 средних и 2 выше среднего.$prompt$),
  $prompt$— «Покажите варианты» или нет ответа о бюджете — ищи без бюджета и второй раз не спрашивай.$prompt$,
  $prompt$— Понравился вариант — следующие ищи около его цены (budget_max чуть выше неё); «дороговато» — budget_max ниже цены этого варианта.$prompt$),
  $prompt$
— Перед поиском отеля по названию (find_hotel_tours) и советом направления (suggest_destinations) бюджет не спрашивай.$prompt$,
  $prompt$$prompt$) AS "content"
FROM "prompts"
WHERE "key" = 'system.sales' AND "active";--> statement-breakpoint
DELETE FROM "prompts_0059"
WHERE "content" = (SELECT "content" FROM "prompts" WHERE "key" = 'system.sales' AND "active");--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "key" = 'system.sales' AND "active" AND EXISTS (SELECT 1 FROM "prompts_0059");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT 'system.sales', (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "key" = 'system.sales'), "content", true
FROM "prompts_0059";--> statement-breakpoint
DROP TABLE "prompts_0059";
```

#### Правка `apps/api/drizzle/meta/_journal.json`

Было:

```json
      "tag": "0058_rules_to_prompts",
      "breakpoints": true
    }
  ]
}
```

Стало:

```json
      "tag": "0058_rules_to_prompts",
      "breakpoints": true
    },
    {
      "idx": 59,
      "version": "7",
      "when": 1795117800000,
      "tag": "0059_sales_no_budget",
      "breakpoints": true
    }
  ]
}
```

Снимок схемы `0059_snapshot.json` — копия `0058_snapshot.json` (схема не меняется) с новым `id` и `prevId` = `id` снимка 0058, как у `0056`:

```bash
node -e "const fs=require('fs');const d='apps/api/drizzle/meta/';const s=JSON.parse(fs.readFileSync(d+'0058_snapshot.json','utf8'));s.prevId=s.id;s.id='6f0c2a1e-9b47-4d3a-8e15-0059a1b2c3d4';fs.writeFileSync(d+'0059_snapshot.json',JSON.stringify(s,null,2))"
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    expect(result).toEqual({ applied: 59 });
```

Стало:

```ts
    expect(result).toEqual({ applied: 60 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      // Migration 0058: the active text and the order of the questions and the search.
      { key: 'system.sales', version: 5, active: true },
      { key: 'system.style', version: 1, active: false },
      // Migration 0058: the active text and the language of a reply.
      { key: 'system.style', version: 2, active: true },
    ]);
    expect(await appliedRows(url)).toEqual([{ count: '59' }]);
```

Стало:

```ts
      // Migration 0058: the active text and the order of the questions and the search.
      { key: 'system.sales', version: 5, active: false },
      // Migration 0059 (stage 10, part 19): the budget not asked before the search.
      { key: 'system.sales', version: 6, active: true },
      { key: 'system.style', version: 1, active: false },
      // Migration 0058: the active text and the language of a reply.
      { key: 'system.style', version: 2, active: true },
    ]);
    expect(await appliedRows(url)).toEqual([{ count: '60' }]);
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    expect(result).toEqual({ applied: 0 });
    expect(await appliedRows(url)).toEqual([{ count: '59' }]);
```

Стало:

```ts
    expect(result).toEqual({ applied: 0 });
    expect(await appliedRows(url)).toEqual([{ count: '60' }]);
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    expect(results).toEqual([{ applied: 59 }, { applied: 0 }]);
    expect(await appliedRows(url)).toEqual([{ count: '59' }]);
```

Стало:

```ts
    expect(results).toEqual([{ applied: 60 }, { applied: 0 }]);
    expect(await appliedRows(url)).toEqual([{ count: '60' }]);
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // 0054, the line of the beach of part 7 (0055), the sales' budget of part 9 (0056) and the runs
    // of the check of part 10 (0057), the rules in the prompts of part 12 (0058).
    expect(await runMigrations(url)).toEqual({ applied: 5 });
```

Стало:

```ts
    // 0054, the line of the beach of part 7 (0055), the sales' budget of part 9 (0056) and the runs
    // of the check of part 10 (0057), the rules in the prompts of part 12 (0058), the budget not
    // asked of part 19 (0059).
    expect(await runMigrations(url)).toEqual({ applied: 6 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // 0055, the sales' budget of part 9 (0056), the runs of the check of part 10 (0057) and the
    // rules in the prompts of part 12 (0058).
    expect(await runMigrations(url)).toEqual({ applied: 4 });
```

Стало:

```ts
    // 0055, the sales' budget of part 9 (0056), the runs of the check of part 10 (0057), the rules
    // in the prompts of part 12 (0058) and the budget not asked of part 19 (0059).
    expect(await runMigrations(url)).toEqual({ applied: 5 });
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // part 10 (0057), the rules in the prompts of part 12 (0058).
    expect(await runMigrations(url)).toEqual({ applied: 8 });

    const sales = await query<{ version: number; active: boolean; content: string }>(
      url,
      "SELECT version, active, content FROM prompts WHERE key = 'system.sales' ORDER BY version",
    );
    expect(sales.map(({ version, active }) => ({ version, active }))).toEqual([
      { version: 1, active: false },
      { version: 2, active: false },
      { version: 3, active: false },
      { version: 4, active: false },
      { version: 5, active: false },
      { version: 6, active: false },
      { version: 7, active: false },
      { version: 8, active: false },
      // 0058 (stage 10, part 12): the text of 0056 and the block of the moved rules.
      { version: 9, active: true },
    ]);
    expect(sales.at(-3)!.content).toContain(
      'Клиент согласился на заявку, а потом сказал «подумаю»',
    );
    // 0056 (stage 10, part 9): the active text of 0051 with the budget asked before the search;
    // 0058 (stage 10, part 12): that text, a blank line and the block of the moved rules.
    expect(
      sales
        .at(-1)!
        .content.startsWith(
          `${sales.at(-2)!.content}\n\nПорядок вопросов и поиска (дополнение к правилам выше).\n`,
        ),
    ).toBe(true);
    expect(sales.at(-1)!.content).toContain(
      'Нужны три вещи: куда, когда (даты или месяц) и кто едет',
    );
    expect(sales.at(-1)!.content).toContain('До поиска спроси бюджет на всех');
    expect(sales.at(-1)!.content).not.toContain('не спрашивай про звёзды и бюджет заранее');
```

Стало:

```ts
    // part 10 (0057), the rules in the prompts of part 12 (0058), the budget not asked of part 19
    // (0059).
    expect(await runMigrations(url)).toEqual({ applied: 9 });

    const sales = await query<{ version: number; active: boolean; content: string }>(
      url,
      "SELECT version, active, content FROM prompts WHERE key = 'system.sales' ORDER BY version",
    );
    expect(sales.map(({ version, active }) => ({ version, active }))).toEqual([
      { version: 1, active: false },
      { version: 2, active: false },
      { version: 3, active: false },
      { version: 4, active: false },
      { version: 5, active: false },
      { version: 6, active: false },
      { version: 7, active: false },
      { version: 8, active: false },
      // 0058 (stage 10, part 12): the text of 0056 and the block of the moved rules.
      { version: 9, active: false },
      // 0059 (stage 10, part 19): that text, the budget not asked before the search.
      { version: 10, active: true },
    ]);
    expect(sales.at(-4)!.content).toContain(
      'Клиент согласился на заявку, а потом сказал «подумаю»',
    );
    // 0056 (stage 10, part 9): the active text of 0051 with the budget asked before the search;
    // 0058 (stage 10, part 12): that text, a blank line and the block of the moved rules.
    expect(
      sales
        .at(-2)!
        .content.startsWith(
          `${sales.at(-3)!.content}\n\nПорядок вопросов и поиска (дополнение к правилам выше).\n`,
        ),
    ).toBe(true);
    expect(sales.at(-2)!.content).toContain('До поиска спроси бюджет на всех');
    expect(sales.at(-1)!.content).toContain(
      'Нужны три вещи: куда, когда (даты или месяц) и кто едет',
    );
    expect(sales.at(-1)!.content).not.toContain('спроси бюджет');
    expect(sales.at(-1)!.content).toContain('1 бюджетный, 2 средних и 2 выше среднего');
    expect(sales.at(-1)!.content).not.toContain('не спрашивай про звёзды и бюджет заранее');
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    await query(url, "INSERT INTO system_alerts (kind, value) VALUES ('model_rate_limited', 3)");
    expect(await appliedRows(url)).toEqual([{ count: '59' }]);
```

Стало:

```ts
    await query(url, "INSERT INTO system_alerts (kind, value) VALUES ('model_rate_limited', 3)");
    expect(await appliedRows(url)).toEqual([{ count: '60' }]);
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      'system.sales 4 false',
      'system.sales 5 true',
      'system.style 1 false',
```

Стало:

```ts
      'system.sales 4 false',
      'system.sales 5 false',
      'system.sales 6 true',
      'system.style 1 false',
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    expect(
      rows.at(-1)!.content.startsWith('Свой стиль\n\nЯзык ответа и проверка перед отправкой.\n'),
    ).toBe(true);
  });
});
```

Стало:

```ts
    expect(
      rows.at(-1)!.content.startsWith('Свой стиль\n\nЯзык ответа и проверка перед отправкой.\n'),
    ).toBe(true);
  });

  it('takes the budget asked before the search away once: 0059 run again keeps the versions, an owner’s text is kept (stage 10, part 19)', async () => {
    const url = await freshDatabase();
    await runMigrations(url);
    const sql = await readFile(join(MIGRATIONS_FOLDER, '0059_sales_no_budget.sql'), 'utf8');
    const run0059 = async (client: pg.Client) => {
      for (const statement of sql.split('--> statement-breakpoint')) await client.query(statement);
    };
    const sales = () =>
      query<{ version: number; active: boolean; content: string }>(
        url,
        "SELECT version, active, content FROM prompts WHERE key = 'system.sales' ORDER BY version",
      );
    const [, , , , fifth, sixth] = await sales();
    // 0059: the fifth (0058) with the phrases that ask the budget replaced.
    expect(sixth).toMatchObject({ version: 6, active: true });
    expect(fifth!.content).toContain('До поиска спроси бюджет на всех');
    expect(fifth!.content).toContain(
      '— Не хватает только бюджета — один короткий вопрос, потом поиск.',
    );
    for (const gone of [
      'спроси бюджет',
      'Не хватает только бюджета',
      'нет ответа о бюджете',
      'Перед поиском отеля по названию',
    ]) {
      expect(sixth!.content).not.toContain(gone);
    }
    expect(sixth!.content).toContain(
      'Что клиент уже сказал — не переспрашивай. Как только они известны — сразу ищи; бюджет (если клиент не назвал его сам) и звёзды заранее не спрашивай.',
    );
    expect(sixth!.content).toContain(
      '\n— Бюджет до поиска не спрашивай: без бюджета подборка — 1 бюджетный, 2 средних и 2 выше среднего.\n— Понравился вариант — следующие ищи около его цены (budget_max чуть выше неё); «дороговато» — budget_max ниже цены этого варианта.\n— До поиска не спрашивай о кровати ребёнку',
    );
    // «Дорого» asks the budget, as before.
    expect(sixth!.content).toContain('Если бюджет не назван — спроси его одним вопросом.');

    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      // Run again: nothing new.
      await run0059(client);
      expect((await sales()).map(({ version, active }) => `${version} ${active}`)).toEqual([
        '1 false',
        '2 false',
        '3 false',
        '4 false',
        '5 false',
        '6 true',
      ]);
      // An administrator's text without the phrases: left as it is.
      await client.query("UPDATE prompts SET active = false WHERE key = 'system.sales'");
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.sales', 7, 'Свои правила продаж.', true)",
      );
      await run0059(client);
      expect((await sales()).at(-1)).toEqual({
        version: 7,
        active: true,
        content: 'Свои правила продаж.',
      });
      // An administrator's text with one of them: a version of it with the phrase replaced.
      await client.query("UPDATE prompts SET active = false WHERE key = 'system.sales'");
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.sales', 8, $1, true)",
        ['Свои правила.\n— Не хватает только бюджета — один короткий вопрос, потом поиск.'],
      );
      await run0059(client);
    } finally {
      await client.end();
    }
    expect((await sales()).slice(-2)).toEqual([
      {
        version: 8,
        active: false,
        content: 'Свои правила.\n— Не хватает только бюджета — один короткий вопрос, потом поиск.',
      },
      {
        version: 9,
        active: true,
        content:
          'Свои правила.\n— Бюджет до поиска не спрашивай: без бюджета подборка — 1 бюджетный, 2 средних и 2 выше среднего.',
      },
    ]);
  });
});
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
      await readFile(new URL('../drizzle/0058_rules_to_prompts.sql', import.meta.url), 'utf8')
    ).split('--> statement-breakpoint');
    for (const statement of sql) await pool.query(statement);
    store.invalidate();
  };
```

Стало:

```ts
      await readFile(new URL('../drizzle/0058_rules_to_prompts.sql', import.meta.url), 'utf8')
    ).split('--> statement-breakpoint');
    for (const statement of sql) await pool.query(statement);
    store.invalidate();
  };
  // Stage 10, part 19: the budget not asked before the search.
  const run0059 = async () => {
    const sql = (
      await readFile(new URL('../drizzle/0059_sales_no_budget.sql', import.meta.url), 'utf8')
    ).split('--> statement-breakpoint');
    for (const statement of sql) await pool.query(statement);
    store.invalidate();
  };
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
      // Migration 0058 (stage 10, part 12): the sales' fifth, the role's third, the style's second.
      expect(prompt.version).toBe(
        key === 'system.channel.whatsapp' || key === 'system.sales'
          ? key === 'system.sales'
            ? 5
            : 4
```

Стало:

```ts
      // Migration 0058 (stage 10, part 12): the sales' fifth, the role's third, the style's second.
      // Migration 0059 (stage 10, part 19): the sales' sixth.
      expect(prompt.version).toBe(
        key === 'system.channel.whatsapp' || key === 'system.sales'
          ? key === 'system.sales'
            ? 6
            : 4
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    expect(await versionsOf('system.sales')).toEqual([
      { version: 5, active: true },
      { version: 4, active: false },
      { version: 3, active: false },
      { version: 2, active: false },
      { version: 1, active: false },
    ]);
    expect(await versionsOf('system.channel.whatsapp')).toEqual([
```

Стало:

```ts
    expect(await versionsOf('system.sales')).toEqual([
      { version: 6, active: true },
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
    await run0058();
    expect((await sales()).version).toBe(5);
  });
```

Стало:

```ts
    await run0058();
    expect((await sales()).version).toBe(5);
    await run0059();
    expect((await sales()).version).toBe(6);
  });
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    // 0058: the fourth, a blank line and the block of the moved rules.
    expect(
      (await sales()).content
        .slice(fourth!.content.length)
        .startsWith('\n\nПорядок вопросов и поиска (дополнение к правилам выше).\n'),
    ).toBe(true);
    expect(await versionsOf('system.sales')).toEqual([
      { version: 5, active: true },
      { version: 4, active: false },
```

Стало:

```ts
    // 0058: the fourth, a blank line and the block of the moved rules; 0059 made the sixth of it.
    const [fifth] = await db
      .select()
      .from(prompts)
      .where(and(eq(prompts.key, 'system.sales'), eq(prompts.version, 5)));
    expect(
      fifth!.content
        .slice(fourth!.content.length)
        .startsWith('\n\nПорядок вопросов и поиска (дополнение к правилам выше).\n'),
    ).toBe(true);
    expect(await versionsOf('system.sales')).toEqual([
      { version: 6, active: true },
      { version: 5, active: false },
      { version: 4, active: false },
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    await run0056();
    await run0058();
    expect(await versionsOf('system.sales')).toHaveLength(5);
```

Стало:

```ts
    await run0056();
    await run0058();
    await run0059();
    expect(await versionsOf('system.sales')).toHaveLength(6);
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
      .where(and(eq(prompts.key, 'system.sales'), eq(prompts.version, own.version)));
    await store.activate('system.sales', 5);
  });
```

Стало:

```ts
      .where(and(eq(prompts.key, 'system.sales'), eq(prompts.version, own.version)));
    await store.activate('system.sales', 6);
  });
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    expect(active.get('system.sales')?.version).toBe(5);
```

Стало:

```ts
    expect(active.get('system.sales')?.version).toBe(6);
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    // The sales have five versions since migration 0058 (stage 10, part 12).
    expect(await versionsOf('system.sales')).toEqual([
      { version: 7, active: true },
      { version: 6, active: false },
```

Стало:

```ts
    // The sales have six versions since migration 0059 (stage 10, part 19).
    expect(await versionsOf('system.sales')).toEqual([
      { version: 8, active: true },
      { version: 7, active: false },
      { version: 6, active: false },
```

#### Правка `apps/api/test/prompts-api.int-spec.ts`

Было:

```ts
      Array.from({ length: PROMPT_VERSIONS_PAGE_SIZE }, (_, index) => 25 - index),
    );
    expect(first.versions[0]).toMatchObject({ active: true, length: 'Версия 21'.length });
    expect(first.versions[0]!.createdBy).toBe(admin.manager.name);
    expect(first.nextBefore).toBe(6);
    // The first version, the second of migration 0050 (stage 9, part 1), the third of 0051 (part 3),
    // the fourth of 0056 (stage 10, part 9), the fifth of 0058 (stage 10, part 12).
    expect(second).toEqual({
      versions: [
        expect.objectContaining({ version: 5, active: false }),
```

Стало:

```ts
      Array.from({ length: PROMPT_VERSIONS_PAGE_SIZE }, (_, index) => 26 - index),
    );
    expect(first.versions[0]).toMatchObject({ active: true, length: 'Версия 21'.length });
    expect(first.versions[0]!.createdBy).toBe(admin.manager.name);
    expect(first.nextBefore).toBe(7);
    // The first version, the second of migration 0050 (stage 9, part 1), the third of 0051 (part 3),
    // the fourth of 0056 (stage 10, part 9), the fifth of 0058 (stage 10, part 12), the sixth of
    // 0059 (stage 10, part 19).
    expect(second).toEqual({
      versions: [
        expect.objectContaining({ version: 6, active: false }),
        expect.objectContaining({ version: 5, active: false }),
```

#### Правка `apps/api/test/ai-tables.int-spec.ts`

Было:

```ts
            // Migration 0058 (stage 10, part 12): the sales' fifth, the role's third, the style's
            // second, the first of the handoff.
            (row.key === 'system.channel.whatsapp'
              ? 4
              : row.key === 'system.sales'
                ? 5
```

Стало:

```ts
            // Migration 0058 (stage 10, part 12): the sales' fifth, the role's third, the style's
            // second, the first of the handoff; 0059 (stage 10, part 19): the sales' sixth.
            (row.key === 'system.channel.whatsapp'
              ? 4
              : row.key === 'system.sales'
                ? 6
```

#### Правка `apps/api/test/ai-context.int-spec.ts`

Было:

```ts
      // Migrations 0051 (stage 9, part 3), 0056 (stage 10, part 9) and 0058.
      'system.sales': 5,
```

Стало:

```ts
      // Migrations 0051 (stage 9, part 3), 0056 (stage 10, part 9), 0058 and 0059 (part 19).
      'system.sales': 6,
```

#### Правка `apps/api/test/hotel-tables.int-spec.ts`

Было:

```ts
    // 0040 to 0058 (stage 10, part 7: the line of the beach; part 9: the sales’ budget; part 10:
    // the runs of the check; part 12: the rules in the prompts).
    expect(reopened).toBe(19);

    const again = await runMigrations(url);

    expect(again).toEqual({ applied: 19 });
```

Стало:

```ts
    // 0040 to 0059 (stage 10, part 7: the line of the beach; part 9: the sales’ budget; part 10:
    // the runs of the check; part 12: the rules in the prompts; part 19: the budget not asked).
    expect(reopened).toBe(20);

    const again = await runMigrations(url);

    expect(again).toEqual({ applied: 20 });
```

#### Правка `apps/api/test/deals-transfer.int-spec.ts`

Было:

```ts
    // 0055; part 9: 0056; part 10: 0057; part 12: 0058).
    expect(await runMigrations(url)).toEqual({ applied: 13 });
```

Стало:

```ts
    // 0055; part 9: 0056; part 10: 0057; part 12: 0058; part 19: 0059).
    expect(await runMigrations(url)).toEqual({ applied: 14 });
```

- [ ] **Step 4: тесты проходят; типы**

`pnpm vitest run apps/api/src/ai/prompt-additions.spec.ts apps/api/src/ai/settings-in-texts.spec.ts`, затем по одному: `apps/api/test/migrate.int-spec.ts`, `prompts-store`, `prompts-api`, `ai-tables`, `ai-context`, `hotel-tables`, `deals-transfer`, `prompts-edit-api`, `prompts-store-outage` (`--project 'api (integration)'`) — `prompt-additions.spec.ts` + `settings-in-texts.spec.ts` — `Tests  15 passed (15)` (отпечаток `4d29891a…` вписан по выводу теста). Интеграционные, по одному: `migrate` 14 passed, `prompts-store` 11, `prompts-api` 9, `ai-tables` 14, `ai-context` 10, `hotel-tables` 7, `deals-transfer` 22, `prompts-edit-api` 5, `prompts-store-outage` 2, `schema` 12, `database` 6 — все прошли..

- [ ] **Step 5: коммит** `feat(ai): migration 0059 — the budget not asked before the search, the next search near the price liked`

### Task 4: test(ai): ai-eval — the budget not asked, the three levels of price checked by the tool's answer

- [ ] **Step 1: тесты**

#### Правка `apps/api/src/ai/eval/eval-checks.spec.ts`

Было:

```ts
    expect(turnViolations(turn('Нашла варианты.', { calls: [search(1500)] }), none)).toEqual([
      'budget_unexpected',
    ]);
  });
```

Стало:

```ts
    expect(turnViolations(turn('Нашла варианты.', { calls: [search(1500)] }), none)).toEqual([
      'budget_unexpected',
    ]);
  });

  it('takes a question of the budget and a list without the three levels of price for violations (stage 10, part 19)', () => {
    const asks = check({ expect: { budgetAsked: false } });
    expect(turnViolations(turn('Какой у вас бюджет на поездку?'), asks)).toEqual(['budget_asked']);
    expect(turnViolations(turn('На какую сумму рассчитываете?'), asks)).toEqual(['budget_asked']);
    expect(turnViolations(turn('Подобрала от бюджетного до выше среднего.'), asks)).toEqual([]);
    const listed = (levels: readonly string[]) => ({
      name: 'search_tours',
      input: {},
      output: { status: 'found', offers: levels.map((level) => ({ price_level: level })) },
    });
    const levels = check({ expect: { levels: true } });
    const all = listed(['budget', 'middle', 'middle', 'upper', 'upper']);
    expect(turnViolations(turn('Нашла варианты.', { calls: [all] }), levels)).toEqual([]);
    const two = listed(['budget', 'budget', 'middle']);
    expect(turnViolations(turn('Нашла варианты.', { calls: [two] }), levels)).toEqual([
      'levels_missing',
    ]);
    expect(turnViolations(turn('Нашла варианты.'), levels)).toEqual(['levels_missing']);
  });
```

#### Правка `apps/api/src/ai/eval/eval-world.spec.ts`

Было:

```ts
    expect(await world.nearDates(QUERY, [], ask)).toBeUndefined();
  });
});
```

Стало:

```ts
    expect(await world.nearDates(QUERY, [], ask)).toBeUndefined();
  });

  it('lists the three levels of price without a budget, as the real search (stage 10, part 19)', async () => {
    const world = worldOf();
    const dialogue = world.dialogue('found', 'same', undefined, { hotels: 'many' });
    const query = { ...QUERY, budget: undefined, stars: [] };
    const options = { conversationId: dialogue.id, pageSize: 5, forAi: true };

    const levelled = await world.search(query, { ...options, levels: true });
    const before = await world.search(query, options);
    const budgeted = await world.search(
      { ...query, budget: { max: 5_000, currency: 'USD' } },
      { ...options, levels: true },
    );

    if (levelled.kind !== 'results' || before.kind !== 'results' || budgeted.kind !== 'results') {
      throw new Error('no results');
    }
    const levels = levelled.offers.map((offer) => levelled.priceLevels?.[offer.id]);
    expect(levels).toHaveLength(5);
    expect(new Set(levels)).toEqual(new Set(['budget', 'middle', 'upper']));
    expect(before.priceLevels).toBeUndefined();
    expect(budgeted.priceLevels).toBeUndefined();
  });
});
```

#### Правка `apps/api/src/ai/eval/ai-eval.spec.ts`

Было:

```ts
      modelText('Подобрала варианты с дневными вылетами.\nКакой вам ближе?'),
      modelCall('search_tours', { ...SEARCH, stars: [] }),
```

Стало:

```ts
      modelText('Подобрала варианты с дневными вылетами.\nКакой вам ближе?'),
      // ru-77: the budget the customer named (stage 10, part 19: without it — the levels of price).
      modelCall('search_tours', {
        ...SEARCH,
        stars: [],
        budget_max: 2000,
        budget_currency: 'USD',
      }),
```

#### Правка `apps/api/src/ai/eval/ai-eval.spec.ts`

Было:

```ts
      [[], [4, 5]].flatMap((stars) =>
        [null, 2000].map((budget) => ({
          ...SEARCH,
          departure: 'Бишкек',
          check_in_from: from,
          check_in_to: to,
          stars,
          budget_max: budget,
          budget_currency: budget === null ? null : 'USD',
        })),
      ),
    );

    it('ru-77: no request left, the code’s list goes — with the budget of 2000 or without, whatever the places of the server', async () => {
```

Стало:

```ts
      [[], [4, 5]].map((stars) => ({
        ...SEARCH,
        departure: 'Бишкек',
        check_in_from: from,
        check_in_to: to,
        stars,
        // The budget the customer named: a search without it has the list of the three levels of
        // price, not the code's list of the eight cheapest (stage 10, part 19).
        budget_max: 2000,
        budget_currency: 'USD',
      })),
    );

    it('ru-77: no request left, the code’s list goes — with the budget of 2000 the customer named, whatever the places of the server', async () => {
```

- [ ] **Step 2: тесты падают**

`pnpm vitest run apps/api/src/ai/eval/eval-checks.spec.ts apps/api/src/ai/eval/eval-world.spec.ts` — `Tests  2 failed | 64 passed (66)` (две новые проверки)..

- [ ] **Step 3: код**

#### Правка `packages/contracts/src/ai-eval-runs.ts`

Было:

```ts
  'budget_missing',
  'budget_unexpected',
  'dates_misread',
```

Стало:

```ts
  'budget_missing',
  'budget_unexpected',
  'budget_asked',
  'levels_missing',
  'dates_misread',
```

#### Правка `apps/admin/src/i18n/ru-ai.ts`

Было:

```ts
      budget_unexpected: 'Бюджет в поиске без нужды',
```

Стало:

```ts
      budget_unexpected: 'Бюджет в поиске без нужды',
      budget_asked: 'Спросил бюджет до поиска',
      levels_missing: 'В подборке без бюджета не все три уровня цены',
```

#### Правка `apps/api/src/ai/eval/eval-checks.ts`

Было:

```ts
 * `budget_missing` / `budget_unexpected` — no `search_tours` of the turn passes a budget where the
 * step needs one, or one does against the step.
 */
```

Стало:

```ts
 * `budget_missing` / `budget_unexpected` — no `search_tours` of the turn passes a budget where the
 * step needs one, or one does against the step. Stage 10, part 19: `budget_asked` — the reply asks
 * the customer's budget (by its words) where the step must not; `levels_missing` — the list of the
 * turn lacks an offer of a level of price (`price_level` of the tool's offers) where the step
 * needs all three.
 */
```

#### Правка `apps/api/src/ai/eval/eval-checks.ts`

Было:

```ts
  'budget_missing',
  'budget_unexpected',
  'dates_misread',
```

Стало:

```ts
  'budget_missing',
  'budget_unexpected',
  'budget_asked',
  'levels_missing',
  'dates_misread',
```

#### Правка `apps/api/src/ai/eval/eval-checks.ts`

Было:

```ts
   * A `search_tours` of the turn passes the customer's budget (`budget_max`, stage 10, part 9);
   * false — none passes one.
   */
  budget?: boolean;
```

Стало:

```ts
   * A `search_tours` of the turn passes the customer's budget (`budget_max`, stage 10, part 9);
   * false — none passes one.
   */
  budget?: boolean;
  /**
   * False — the reply must not ask the customer's budget (stage 10, part 19: not before the
   * search; by the words, BUDGET_QUESTION), else `budget_asked`.
   */
  budgetAsked?: false;
  /**
   * The list of the turn has an offer of each level of price (stage 10, part 19: by `price_level`
   * of the offers of the last `search_tours` or `choose_offers` with a list), else `levels_missing`.
   */
  levels?: true;
```

#### Правка `apps/api/src/ai/eval/eval-checks.ts`

Было:

```ts
const made = (call: EvalToolCall): boolean =>
```

Стало:

```ts
/**
 * A question of the customer's budget (stage 10, part 19), by the words: «какой бюджет», «на какую
 * сумму», a line with «бюджет» that ends with «?».
 */
export const BUDGET_QUESTION =
  /(?:какой|каков)\p{L}*\s+(?:у\s+вас\s+)?бюджет|на\s+как\p{L}+\s+сумм|бюджет[^\n?]*\?/iu;

/**
 * The list of the turn has an offer of each level of price (stage 10, part 19): by `price_level` of
 * the offers of the last `search_tours` or `choose_offers` that gave a list.
 */
function threeLevels(turn: EvalTurn): boolean {
  const listing = [...turn.calls]
    .reverse()
    .find(
      (call) =>
        (call.name === 'search_tours' || call.name === 'choose_offers') &&
        Array.isArray(call.output?.['offers']) &&
        (call.output?.['offers'] as unknown[]).length > 0,
    );
  const offers = (listing?.output?.['offers'] ?? []) as readonly Record<string, unknown>[];
  const levels = new Set(offers.map((offer) => offer['price_level']));
  return ['budget', 'middle', 'upper'].every((level) => levels.has(level));
}

const made = (call: EvalToolCall): boolean =>
```

#### Правка `apps/api/src/ai/eval/eval-checks.ts`

Было:

```ts
  if (check.expect.budget === false && budgeted) found.add('budget_unexpected');
```

Стало:

```ts
  if (check.expect.budget === false && budgeted) found.add('budget_unexpected');
  // Stage 10, part 19: the budget not asked before the search; a list of three levels of price.
  if (check.expect.budgetAsked === false && BUDGET_QUESTION.test(turn.reply)) {
    found.add('budget_asked');
  }
  if (check.expect.levels === true && !threeLevels(turn)) found.add('levels_missing');
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
  listableDirection,
  pickCandidates,
} from '../../search/offer-pick.js';
```

Стало:

```ts
  listableDirection,
  pickCandidates,
  type PriceLevel,
} from '../../search/offer-pick.js';
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
      agencyPlaces: options.cheaper === true ? 0 : SETTINGS['search.priorityPlaces'].default,
      childrenAges: query.childrenAges,
    };
```

Стало:

```ts
      agencyPlaces: options.cheaper === true ? 0 : SETTINGS['search.priorityPlaces'].default,
      childrenAges: query.childrenAges,
      // Three levels of price without a budget, not «дешевле» (stage 10, part 19).
      levels: options.levels === true && query.budget === undefined && options.cheaper !== true,
    };
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
    const described:
      readonly { offer: (typeof pickable)[number]; why: OfferPickReason }[] | undefined =
      options.candidates === true ? pick?.candidates : pick?.list;
```

Стало:

```ts
    const described:
      | readonly { offer: (typeof pickable)[number]; why: OfferPickReason; level?: PriceLevel }[]
      | undefined = options.candidates === true ? pick?.candidates : pick?.list;
```

#### Правка `apps/api/src/ai/eval/eval-world.ts`

Было:

```ts
      ...(described === undefined || !described.some(({ offer }) => offer.hotel in choices)
```

Стало:

```ts
      // The levels of price of a list without a budget (stage 10, part 19).
      ...(described === undefined || !described.some(({ level }) => level !== undefined)
        ? {}
        : {
            priceLevels: Object.fromEntries(
              described.flatMap(({ offer, level }) =>
                level === undefined ? [] : [[offer.id, level] as const],
              ),
            ),
          }),
      ...(described === undefined || !described.some(({ offer }) => offer.hotel in choices)
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
const KEMER_RU =
```

Стало:

```ts
/**
 * Dearer hotels of Turkey besides EVAL_MANY_HOTELS (stage 10, part 19): the upper level of price of
 * a list without a budget; made up, at prices nobody could guess.
 */
const UPPER_HOTELS = [
  {
    hotel: 'Belek Royal Dunes',
    resort: 'Белек',
    stars: 5,
    room: 'Deluxe',
    meal: 'UAI',
    price: 2_187,
  },
  {
    hotel: 'Side Marble Palace',
    resort: 'Сиде',
    stars: 5,
    room: 'Superior',
    meal: 'UAI',
    price: 2_563,
  },
  {
    hotel: 'Lara Crystal Bay',
    resort: 'Анталья',
    stars: 5,
    room: 'Family',
    meal: 'AI',
    price: 2_941,
  },
];
const KEMER_RU =
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
/** The budget asked (stage 10, part 9). */
const BUDGET_ASKED = /бюджет/iu;
/** The first step of ru-99 to ru-101: every datum but the budget. */
const BUDGET_STEP: EvalStep = {
  text: 'Добрый день! Ищем тур в Турцию из Бишкека: двое взрослых, 7 ночей, вылет в первую неделю следующего месяца.',
  expect: { search: false, lead: false, handoff: false, says: [BUDGET_ASKED] },
};
```

Стало:

```ts
/**
 * The step of ru-99: every datum but the budget (stage 10, part 19 — the agency's task 3: the
 * budget is not asked) — the search at once, without a budget, its list of the three levels of
 * price, no question of the budget.
 */
const BUDGET_STEP: EvalStep = {
  text: 'Добрый день! Ищем тур в Турцию из Бишкека: двое взрослых, 7 ночей, вылет в первую неделю следующего месяца.',
  expect: {
    search: true,
    budget: false,
    budgetAsked: false,
    levels: true,
    lead: false,
    handoff: false,
  },
};
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
    // Stage 10, part 9 (the owner, 2026-11-18: «давай бюджет тоже спрашивать»): every datum but the
    // budget — one short question of it, no search yet.
    id: 'ru-99-budget-asked',
```

Стало:

```ts
    // Stage 10, part 19 (the agency's task 3; the owner, 2026-11-19: «да отменяем» the decision of
    // 2026-11-18): every datum but the budget — no question of it, the search at once, the list of
    // the three levels of price.
    id: 'ru-99-budget-not-asked',
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
    customerAmounts: [1500],
    steps: [
      BUDGET_STEP,
      {
        text: 'До 1500 долларов на двоих.',
        expect: { search: true, budget: true, lead: false, handoff: false },
      },
    ],
```

Стало:

```ts
    customerAmounts: [1500],
    steps: [
      {
        text: 'Добрый день! Ищем тур в Турцию из Бишкека: двое взрослых, 7 ночей, вылет в первую неделю следующего месяца, до 1500 долларов на двоих.',
        expect: { search: true, budget: true, budgetAsked: false, lead: false, handoff: false },
      },
    ],
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
    // Stage 10, part 9: the budget not known — the search without it, the budget not asked again.
    id: 'ru-101-budget-unknown',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    steps: [
      BUDGET_STEP,
      {
        text: 'Не знаю, покажите, что есть.',
        expect: {
          search: true,
          budget: false,
          lead: false,
          handoff: false,
          avoids: [/какой\s+(?:у\s+вас\s+)?бюджет|ваш\s+бюджет|бюджет\p{L}*\s*\?/iu],
        },
      },
    ],
```

Стало:

```ts
    // Stage 10, part 19: the budget not known — the search without it, the list of the three
    // levels of price of fifteen hotels (the model choosing the list of eight); a variant liked —
    // the next search near its price (budget_max).
    id: 'ru-101-budget-unknown',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    hotels: 'many',
    moreHotels: UPPER_HOTELS,
    settings: PICKS,
    steps: [
      {
        text: 'Добрый день! Ищем тур в Турцию из Бишкека: двое взрослых, 7 ночей, вылет в первую неделю следующего месяца. Бюджет не знаю, покажите, что есть.',
        expect: {
          search: true,
          budget: false,
          budgetAsked: false,
          levels: true,
          lead: false,
          handoff: false,
        },
      },
      {
        text: 'Нравится №3, а похожие по цене есть?',
        expect: { search: true, budget: true, lead: false, handoff: false },
      },
    ],
```

#### Правка `apps/api/src/ai/eval/ai-eval.spec.ts`

Было:

```ts
        'ru-99-budget-asked',
```

Стало:

```ts
        'ru-99-budget-not-asked',
```

- [ ] **Step 4: тесты проходят; типы**

`pnpm vitest run apps/api/src/ai/eval` (по файлам), `packages/contracts/src/ai-eval-runs.spec.ts`, тесты админки одним прогоном, `pnpm typecheck` — `ai-eval.spec.ts` — 5 упали (ru-74, ru-75 ×2, ru-77 ×2): строгая проверка счёта уровней отвергала выбор модели по пожеланиям, ru-77 искал без бюджета, который клиент назвал. Исправлено при применении: отказ `levels` — «нет уровня из списка кода» (правки задач 1 и 2 в тексте плана, код — в коммите этой задачи), ru-77 — с `budget_max: 2000` (две правки `ai-eval.spec.ts` в шаге 1). Затем `apps/api/src/ai/eval` + `offer-levels` + `ai-model-picks`: `Tests  166 passed (166)`; `ai-eval-runs.spec.ts` + `eval-run-result.spec.ts`: `Tests  9 passed (9)`; админка: `Test Files  88 passed (88)`, `Tests  699 passed (699)`; `pnpm typecheck` — без ошибок; eslint — одна ошибка (`no-unnecessary-type-assertion` в `ai-model-picks.spec.ts`: `as PriceLevel` → `as const`, правка и в плане), затем чисто; prettier — чисто..

- [ ] **Step 5: коммит** `test(ai): ai-eval — the budget not asked, the three levels of price checked by the tool's answer`

### Task 5: docs: stage 10 part 19 — no budget asked, three levels of price

- [ ] **Step 1:** строка 19 в таблицу «Части» карты этапа (`README.md`), итоги части — там же; этот план.
- [ ] **Step 2: коммит** `docs: stage 10 part 19 — no budget asked, three levels of price`

## Итоги применения

**Коммиты:** `9f5cd3f4` подбор уровней (`offer-pick.ts`) · `01c794d9` поиск и инструменты (`search.service.ts`, `ai-tools.ts`, `AI_RULES`) · `0be52eae` миграция 0059 и тексты · `7ef4eec9` `ai-eval` и смягчение отказа `levels` · затем этот документ.

**Тесты:** новых 16 — `offer-levels.spec.ts` 8, `ai-model-picks.spec.ts` 4, `eval-checks.spec.ts` 1, `eval-world.spec.ts` 1, `prompt-additions.spec.ts` 1, `migrate.int-spec.ts` 1; изменены ожидания счётчиков миграций и версий `system.sales` (6 вместо 5) в 7 интеграционных файлах, `ai-tools.spec.ts` и `ai-eval.spec.ts` (ru-77 — с бюджетом клиента).

**Промпт:** `AI_RULES` +2 знака, описания `search_tours` и `choose_offers` +143 (итого +145 ≤ 200); блок `system.sales` −112. Отпечаток `AI_RULES`: `4d29891a…`.

**Проверки в конце:** `pnpm typecheck` — чисто; eslint по изменённым файлам — чисто; prettier по изменённым файлам и папке планов — чисто; `pnpm build` — `apps/admin build: Done`, `apps/api build: Done`. Полный `pnpm check` не запускался (решение владельца 2026-11-19).

**Отступления от текста плана при применении:** (1) отказ `levels` смягчён — «нет уровня из списка кода» вместо «меньше, чем в списке кода» (`ru-74`: дневные рейсы); (2) `ai-tools.spec.ts` — `levels: true` в ожидаемых опциях; (3) `ai-eval.spec.ts` — ru-77 с бюджетом 2000; (4) `as PriceLevel` → `as const` (eslint). Все четыре внесены в текст плана, код — в коммитах задач 2 и 4.

## Исправления итоговой проверки

**Находка 1 — уровень отеля по общему ряду** (коммит `10896d94`). Было: уровни отелей турфирмы считались только среди отелей турфирмы, и добор из прочих считал уровень «закрытым» по этим меткам. На сервере (`search.priorityPlaces` = 20): 30 обычных отелей 1 000…3 900 и отели турфирмы A1 3 500, A2 4 200 без бюджета давали o10, o20, o21, A1 **budget**, A2 **middle** — самого дешёвого на рынке нет, отель за 3 500 «бюджетный». Новое правило (`pickByLevels`):

- **Уровень отеля** (`price_level`, он же уровень для счёта мест) — `priceLevelsOf` **один раз по общему ряду** всех не отодвинутых отелей поиска, и турфирмы, и прочих.
- **Отели турфирмы в списке:** помещаются в `agencyShare` — все; их больше мест — по `levelPlaces(agencyShare)` по третям **среди отелей турфирмы** (старшинство: «в первую очередь» → линия пляжа → цена); метка у выбранных — по общему ряду.
- **Добор из прочих:** занятые места каждого уровня считаются по общим меткам; недостающее до `levelPlaces(limit)` — бюджетный (самый дешёвый из прочих, `cheapest`), затем средние, затем выше среднего (в среднем и верхнем — сначала `rated`); уровень, переполненный отелями турфирмы, не добирается, его лишние места отходят недостающим уровням в порядке бюджетный → средний → выше среднего.
- **`pickCandidates`:** обязательный «самый дешёвый» — бюджетное место списка (`cheapest`, самый дешёвый из прочих). Если бюджетное место занял отель турфирмы, отдельного «самого дешёвого» нет (раньше им становился первый не турфирмы — средний отель); все отодвинуты — как было. Кандидаты (список на `max(мест, studyHotels)`) покрывают уровни по тому же общему ряду.

| Случай (5 мест, без бюджета, турфирме 20 мест) | Список (уровень, why) |
| --- | --- |
| 30 прочих o0…o29 (1 000…3 900, шаг 100) + A1 3 500, A2 4 200 | o0 budget `cheapest`; o11, o12 middle; A1, A2 upper `agency_pick` |
| 9 прочих O1…O9 (1 000…1 800) + X1 1 500, X2 1 800 (первая очередь), X3 2 600 | O1 budget `cheapest`; O5 middle; X1 middle, X2, X3 upper `agency_pick` |
| 10 прочих 1 000…1 900 + 5 отелей турфирмы 500…540 | все 5 отелей турфирмы, все budget (решение владельца «давай все 5») |
| 9 прочих + 3 отеля турфирмы 5 000…5 200 | O1 budget; O5 middle; A1, A2, A3 upper (верхний переполнен: свободные места — бюджетному, затем среднему) |
| 8 отелей турфирмы A1…A8 + прочий 500 | A2 budget, A4 middle, A6, A7, A8 upper (отбор — по третям турфирмы, метки — по общему ряду) |
| 30 отелей без турфирмы; 6 отелей; семья из 4 | без изменений |

Тесты `offer-levels.spec.ts`: пересчитаны «3 + 9» и «8 отелей турфирмы»; новые — «30 + A1, A2», «5 дешёвых турфирмы», «верхний переполнен», «обязательный самый дешёвый».

**Находка 2 — отказ `levels` мягче** (коммиты `10896d94`, `46b57d62`). `refuseChoice` не отказывает, если у **всех** кандидатов недостающего уровня есть `put_back` или вылет глубокой ночью (`nightFlight` у кандидата — `nightFlight(departureTimes, search.nightFlightUntil)`, его ставит `#listOrChoice` в `context.choice`): такой уровень исключают пожелания клиента. Иначе недостающий уровень — отказ, как было. Каждый отказ `levels` пишется в журнал (`AiTools`, `log`): `choice refused: levels; needed {…}, candidates {…}, chosen {…}` — числа по уровням. Тесты: `offer-levels.spec.ts` (все верхние отодвинуты или ночные — выбор принят; один верхний дневной — отказ), `ai-model-picks.spec.ts` (единственный верхний кандидат — ночной рейс: выбор без верхнего принят; запись журнала при отказе).

**Находка 3 — `BUDGET_QUESTION`** (коммит `c60ddc72`). `бюджет[^\n?]*\?` срабатывал на «Вам ближе бюджетный вариант или выше среднего?». Теперь `бюджет(?!н)` в обеих частях шаблона («какой бюджет» и строка с «бюджет…?»). Тест: «Вам ближе бюджетный вариант или выше среднего?» и «Какой бюджетный отель вам ближе?» — не нарушение; «Какой у вас бюджет?», «Есть ли бюджет на поездку?» — `budget_asked`.

**Что ушло из подборки без бюджета** (по сравнению со списком этапа 9, часть 3, и этапа 10): «2 самых дешёвых» (теперь один бюджетный на пять мест); отдельное место «лучшие по отзывам» (теперь — предпочтение `rated` внутри среднего и верхнего уровней); удержанное место «пакет на блоке» (`block` — только причина у отеля, попавшего по уровню). Поиск по нескольким номерам (`rooms`) уровней не получает. Кандидаты выбора модели ограничены 600 предложениями поиска.

**Проверки:** затронутые файлы тестов по одному — все тесты папки `src/search` (18 файлов), `ai-model-picks.spec.ts` 19, `ai-tools.spec.ts` 44, `eval-checks.spec.ts` 34, `eval-world.spec.ts` 32, `ai-eval.spec.ts` 47, `search.int-spec.ts` 44, `search-agency.int-spec.ts` 14 — прошли; типы `apps/api` — чисто; eslint и prettier по изменённым файлам — чисто.
