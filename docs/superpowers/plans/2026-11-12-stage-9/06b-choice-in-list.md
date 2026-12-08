# Этап 9, часть 6b. Причина выбора — в списке клиента — Implementation Plan

> **For agentic workers:** порядок работы — только `docs/superpowers/PROCESS.md`. План применяется автором один раз к рабочей ветке; эта ветка и сливается. Повторно план не применять.

> **Отменено 2026-12-08 (этап 10, часть 65, `docs/superpowers/plans/2026-11-17-stage-10/65-cheapest-suitable-room-list-lines.md`).** Строки выбора под отелем («👪 … · дешевле …», `choiceLine`, `room_choice.list_line`) в списке клиента больше нет — менеджер вычеркнула её; модель спрашивает о кровати ребёнку по `room_choice.cheaper_without_child_bed`. Семейного номера в выборе нет (правило «семейный номер от 2 детей» отменено владельцем).

**Основа.** `main` `66331ae`. Рабочая ветка `stage-9-part-6b`, рабочая копия `.worktrees/s9h`. **Миграции нет.**

**Goal.** Живая проверка части 6 (модель `gpt-6-luna`, effort medium, по 6 прогонов): `ru-70-family-child-bed` и `ru-71-family-two-children` — по 3 из 6 с `fact_missing` (модель не назвала цену более дешёвого варианта или кровать), в `ru-71` дважды ещё `link_in_reply`. Правило `AI_RULES` «назови по room_choice, чем он подходит, и более дешёвый вариант с ценой» модель выполняет примерно через раз. Принцип проекта с этапа 6 (часть 5g) и этапа 9 (часть 3): список клиенту пишет код (`offer-list.ts`), модель его не переписывает. Значит, причину выбора и более дешёвый вариант пишет код — строкой в самом списке.

**Architecture.**

- `offer-list.ts`: `choiceLine(offer, choice)` — строка «👪 чем подходит · дешевле … — цена» под строкой номера у предложения с `room_choice`; `OfferListInput.choices` (по id предложения, как `SearchResults.choices`). WhatsApp — под строкой номера. Instagram — третьей строкой варианта; если со строками три части по 950 байт вмещают меньше отелей, чем без них, строки остаются у первых отелей списка, сколько помещается, и ни один отель ради них не выпадает. `listedChoiceLine(list, offer, choice)` — есть ли строка в отправленном списке.
- `ai-tools.ts`: `search_tours` передаёт `choices` в список; `room_choice.list_line` — строка, которую клиент получил (null — в списке её нет). Описание инструмента и `AI_RULES`: строка уже написана клиенту — не повторяй дословно и не противоречь; на вопрос о номере — по `suits`, `minuses`, `cheaper`.
- `ai-eval`: `--replies` (ходы с нарушениями) и `--replies all` (все ходы) — тексты ответа модели, отправленного списка и имена вызванных инструментов в отчёте JSON и в stderr; без флага вывод прежний. Сценарии: `ru-70` — не называть «семейным номером» то, что список так не называет; новый `ig-04-family-child-bed` — список Instagram семьи; предел сценариев 85 → 90.

**Tech Stack:** TypeScript 6, NestJS, zod 4, Vitest 5. Новых зависимостей, настроек и переменных окружения нет.

**Часть готова, когда** задачи закоммичены, `pnpm check` — код 0 (или разобранные известные падения под нагрузкой), `pnpm build` — без ошибок, `check-files.mjs` по плану — 0 проблем.

## Итог применения (автор, 2026-11-18)

**Откуда код.** Текст плана написан сразу с полным кодом; код отдельно не собирался. План применён один раз к `stage-9-part-6b` (`step-script.mjs` по шагам), коммит на задачу: `ed86bb8`, `8863d64`, `eb85ffb`; выводы и числа ниже — из этого прогона.

**Тесты.** `vitest list`: до — 3 891 строка, после — 3 900 (+9). Полный `pnpm check` (один прогон, `pnpm build` — его последний шаг): типы, линтер, формат чисты; `Test Files  487 passed (487)`, `Tests  4945 passed (4945)` (известный нестабильный `samo-prices.spec.ts › a large answer` в этот раз прошёл); сборка — код 0, `check-no-eval: 44 chunks load without new Function()`. `check-files.mjs` — `0 files, 0 problem(s)` (план меняет файлы только правками).

**Отступления при применении** (внесены в текст плана):

1. Неразрывный пробел: в тексте плана у `ig-04` в `/1[\s\u00a0]?163/u` оказался сам символ вместо `\u00a0` — ESLint `no-irregular-whitespace`; исправлено в плане и в файле до коммита задачи 2.
2. Prettier переформатировал два `toMatchObject` в `eval-args.spec.ts` — текст плана в его форме.
3. Правка комментария `apps/api/src/ai-eval.ts` давала строку в 140 символов — пара заменена на переписанный абзац.
4. Отступление от задания: минусы (`no_child_bed`, `room_only`, ночной вылет) в строку списка не идут — клиент видит размещение, питание и время в строках варианта; см. «Решения части» и перенос 3.
5. `ai-eval` живой моделью отсюда не запускался — задача 5, на сервере.

## Решения части

| Что | Значение | Почему |
| --- | --- | --- |
| Где строка | Сразу под строкой номера (WhatsApp); третьей строкой варианта — между «дата, ночи, питание, номер» и «цена · оценка · ссылка» (Instagram) | «Под строкой номера»: причина относится к номеру и размещению |
| Знак | `👪` (один символ, 4 байта) | Список агентства — строки со знаками (🕐, ✈️, ⭐); составной эмодзи семьи — 18 байт |
| Чем подходит | `childBed` `yes` — «у ребёнка своё спальное место» (у каждого — от двух детей от 2 лет; **не пишется, если взрослых плюс детей не больше двух**: один взрослый с ребёнком — двое в номере на двоих, второе место бывает одной двуспальной кроватью; проверка части; **то же для модели**: `room_choice.suits` не говорит о своём месте одному взрослому с ребёнком, общее условие — `twoInRoom` в `offer-list.ts`); `familyRoom` — по названию номера: `family`/`семейн` — «семейный номер», `villa` — «вилла», `suite` — «люкс» (кроме `junior`/«полулюкс»: он не называется — «люкс» было бы обещанием сверх слов поставщика; итоговая проверка 6b), `connect` — «смежные номера»; две-три спальни или кровати (`two bed`, `2 bed`…) — не называется: название номера в строке уже это говорит | «Семейным номером называть только то, что так называется» (итоговая проверка части 6) |
| Кровать «неизвестно» (`child_bed_unknown`) | В списке ни обещания, ни «кровати нет»; модели — как было («уточнит менеджер») | Не обещать сверх данных и не пугать: поставщик просто не пишет пометку |
| Минусы (`no_child_bed`, `no_family_room`, `room_only`, `night_flight`) | В список не идут: размещение, питание и время вылета клиент и так видит в строках варианта; объясняет модель, если спросят | Строка — короткая, «чем подходит и что дешевле» |
| Более дешёвый | «дешевле <чем хуже> — <цена>» той же валютой и форматом, что цена строки (`formatMoney`); чем хуже — по `why`: «без отдельной кровати ребёнку» (только если у выбранного кровать есть), «в обычном номере», «без питания»; нечего сказать — «дешевле другой вариант этого отеля — <цена>». Только если валюта та же и цена меньше. **Строка не пишется вовсе**, если дешевле нет, а единственное в ней было бы вид номера («👪 люкс», «👪 семейный номер»): название номера уже стоит строкой выше (решение координатора) | Владелец: «дешёвый называть рядом как альтернативу» (вопрос 1 владельцу — показывать ли цену) |
| Instagram не вмещает | Строки уходят с последних отелей; отелей в списке не меньше, чем без строк; список, пересобранный со ссылками Booking (`#withLinks`) и потерявший строку, о которой модель уже знает, не отправляется — остаётся первый (проверка части) | Отель важнее строки о нём; первые отели — самые дешёвые и советуемые |
| Модель | `room_choice.list_line` — строка клиента (null — её нет, например у Instagram выпала; у списка, не отправленного заново, — как она стояла в прежнем списке); правило: не повторять дословно, не противоречить, на вопрос — по `suits`/`minuses`/`cheaper`; строки нет, а `cheaper` есть — назвать более дешёвый вариант с ценой самой; `cheaper` нет — называть нечего | Модель знает, что клиент уже прочитал |
| `ai-eval --replies` | Тексты только с флагом; сценарии выдуманные, личных данных нет | Разбор `link_in_reply` и `fact_missing` на сервере |

## Исправления по проверке (исправитель, 2026-11-18)

Правки внесены одинаково в код ветки (тест падал по нужной причине, затем код) и в текст плана выше; точная запись проверена: задачи 1 и 2 плана применены к копии `main` во временной папке, затем Prettier — шесть файлов задач 1–2 совпали с веткой байт в байт. Тесты: `offer-list.spec.ts` 3 упавших до кода → 35 из 35; `ai-tools.spec.ts` 3 упавших до кода (описание, потеря строки при пересборке, `list_unchanged`) → 29 из 29; `src/ai` и `src/conversations`, модульные: `Test Files  36 passed (36)`, `Tests  367 passed (367)`; `ai-tools.int-spec.ts` 19 из 19; типы, линтер, формат чисты.

1. **Один взрослый с ребёнком** (`adults` в `Pick`): кровать в строке не называется; `choiceLine` и `listedChoiceLine` берут `adults`.
2. **Instagram, пересборка со ссылками:** `#withLinks` возвращает `null`, если пересобранный список потерял строку, которую имел первый; остаётся первый список (`refreshReplyLists` уже так делает для `null`).
3. **`list_line` null:** одна фраза в описании `search_tours` и в `AI_RULES` — есть `cheaper` — назвать более дешёвый вариант с ценой самой; `cheaper` нет — называть нечего.
4. **Запреты `ru-70`, `ig-04`:** только «семейный номер» рядом с `Sea Breeze` или `№1` (Lara Sun Club — семейный номер, это верно); **`ru-71`:** обещание кровати «каждому ребёнку/детям/у ребёнка» без «уточнит/не обещаю/не указано/неизвестно» в той же строке.
5. **`list_unchanged`:** `list_line` сверяется со списком, который клиент уже видел (`offerList(listInput)`), а не с `choiceLine` как будто строка есть.
6. **Строка из одного вида номера:** нет `cheaper` и в строке только «люкс», «семейный номер», «вилла», «смежные номера» — строка не пишется (`null`). Тест «вилла, самый дешёвый» заменён на «вилла с более дешёвым вариантом». Для такого предложения `list_line: null`, и правило модели («строки нет, а `cheaper` есть») ничего назвать не велит: `cheaper` нет.

## Исправления по итоговой проверке (исправитель, 2026-11-18)

Внесены одинаково в код ветки (тест падал по нужной причине, затем код) и в текст плана: (1) `choiceForAi` не добавляет «своё спальное место» одному взрослому с ребёнком — общее условие `twoInRoom` в `offer-list.ts` для `choiceLine` и `choiceForAi`; (2) `junior suite`/«полулюкс» не называется «люксом» (`familyRoomWords`); (3) переносы 9–10.

## Как выглядит список семьи (WhatsApp), было → стало

Было (часть 6; причину и дешёвый вариант должна была сказать модель):

```text
№1 Sea Breeze Resort 4* (Кемер)
AI    Standard
1 234 USD
```

Стало:

```text
№1 Sea Breeze Resort 4* (Кемер)
AI    Standard
👪 у ребёнка своё спальное место · дешевле без отдельной кровати ребёнку — 1 163 USD
1 234 USD
```

Двое детей, семейный номер, кровати поставщик не пишет:

```text
№2 Lara Sun Club 4* (Анталья)
AI    Family
👪 семейный номер · дешевле в обычном номере — 1 388 USD
1 457 USD
```

## Причина `link_in_reply` (из кода)

Правило «в ответе с подборкой ссылок не пиши» в `AI_RULES` уже есть; ссылку на отель модель получает только из `get_offer_details` (`hotel_link`). Прогоны с нарушением делали 4–5 запросов вместо 2 — модель вызывала ещё инструменты в том же ходу. Описание `search_tours` до этой части велело назвать дешёвый вариант «рядом как более дешёвую альтернативу (оформить его — через get_hotel_variants)», а `AI_RULES` — обещать кровать «только если так сказано в ответе инструмента»: вероятно, модель шла проверять вариант (`get_offer_details`, `get_hotel_variants`) и ставила в ответ его ссылку. Из кода это не доказать: часть убирает поводы (строку пишет код, «назови» заменено на «не повторяй», `get_hotel_variants` — только когда клиент выберет дешёвый вариант), а точную причину покажет живая проверка с `--replies` (задача 5, перенос 1).

---

### Task 1: Строка выбора в списке клиента (`offer-list.ts`)

**Files:**

- Modify: `apps/api/src/ai/offer-list.ts`, `apps/api/src/ai/offer-list.spec.ts`

- [ ] **Step 1: Убедиться, что основа — та, на которой написан план**

```bash
git log --oneline -1 | cut -c1-7; pnpm vitest list 2>/dev/null | wc -l
```

Expected: `66331ae`. Настоящий вывод: `66331ae`; `vitest list` — 3 891 строка.

- [ ] **Step 2: Написать падающие тесты**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

spec = 'apps/api/src/ai/offer-list.spec.ts'
edit(spec, [
    ("import { describe, expect, it } from 'vitest';\n",
     "import type { OfferChoice } from '@amin/contracts';\nimport { describe, expect, it } from 'vitest';\n"),
    ("  airlineOf,\n  customerLink,\n", "  airlineOf,\n  choiceLine,\n  customerLink,\n"),
    ("  type ListedOffer,\n  mealWords,\n", "  type ListedOffer,\n  listedChoiceLine,\n  mealWords,\n"),
])
file = Path(spec)
file.write_text(file.read_text().rstrip('\n') + '\n' + r"""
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

    expect(text.split('\n').slice(11, 16)).toEqual([
      '№1 SSAW Boutique Hotel 4* (Дадунхай)',
      'BB    Deluxe Twin bed Room / DBL+EXB',
      '👪 у ребёнка своё спальное место · дешевле без отдельной кровати ребёнку — 4 051 USD',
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
      '👪 семейный номер, у каждого ребёнка своё спальное место · дешевле без отдельной кровати ребёнку, в обычном номере — 4 051 USD',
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
      '👪 семейный номер · дешевле в обычном номере — 4 051 USD',
    ],
    [
      'the cheapest without a bed while the bed of the chosen is not told: no bed named',
      offer(),
      { ...BED, childBed: 'unknown', minuses: ['child_bed_unknown'] },
      '👪 дешевле другой вариант этого отеля — 4 051 USD',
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
      '👪 люкс · дешевле в обычном номере — 4 051 USD',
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
      '👪 дешевле в обычном номере — 4 051 USD',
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
      '👪 вилла · дешевле в обычном номере — 4 051 USD',
    ],
    [
      'one adult and a child in a room for two: no bed of its own is written, the meal is',
      offer({ adults: 1, childrenAges: [4], room: 'DELUXE (DOUBLE BED)' }),
      { ...BED, why: ['meal'], cheaper: { ...BED.cheaper!, meal: 'RO' } },
      '👪 дешевле без питания — 4 051 USD',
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
      '👪 дешевле в обычном номере — 4 051 USD',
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
      '👪 дешевле без питания — 4 051 USD',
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
        `№1 Ж${'ж'.repeat(56)} 1 4★ — Санья бэй`,
        '28.12, 8 ночей, питание на базе завтрака, Deluxe Twin bed Room',
        '👪 у ребёнка своё спальное место · дешевле без отдельной кровати ребёнку — 3 850 USD',
        '4 000 USD · https://www.booking.com/hotel/cn/hotel-f1.html',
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
      '👪 у ребёнка своё спальное место · дешевле без отдельной кровати ребёнку — 3 850 USD',
    );
  });
});
""")
print('edited')
PY
pnpm exec prettier --write apps/api/src/ai/offer-list.spec.ts
pnpm vitest run apps/api/src/ai/offer-list.spec.ts 2>&1 | tail -5
```

Expected: `edited`; тесты падают — `choiceLine` и `listedChoiceLine` ещё нет. Настоящий вывод: `edited`; Prettier — без изменений; `Tests  14 failed | 18 passed (32)` (до проверки; тесты замечаний 1 и 6 — в «Исправлениях по проверке»).

- [ ] **Step 3: Код**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('apps/api/src/ai/offer-list.ts', [
    ("import type { ReplyList } from '../conversations/reply-list.js';\n",
     "import type { OfferChoice } from '@amin/contracts';\nimport type { ReplyList } from '../conversations/reply-list.js';\n"),
    ("import { addDays } from '../search/search-plan.js';\n",
     "import { addDays } from '../search/search-plan.js';\nimport { OWN_BED_FROM_AGE } from '../search/suitable-variant.js';\n"),
    ("  channel?: Channel;\n}\n",
     "  channel?: Channel;\n"
     "  /**\n"
     "   * The variant of each hotel chosen for a family (stage 9, part 6b), by the id of the offer, as\n"
     "   * `SearchResults.choices`: the list says under its room why it suits and the cheaper variant\n"
     "   * of the hotel (choiceLine); none — no line.\n"
     "   */\n"
     "  choices?: Readonly<Record<string, OfferChoice>>;\n"
     "}\n"),
    ("    } else {\n      lines.push(`${offerLabel(offer.index)} ${hotelTitle(offer)}`, room);\n    }\n",
     "    } else {\n      lines.push(`${offerLabel(offer.index)} ${hotelTitle(offer)}`, room);\n"
     "      // Why the variant suits a family, and the cheaper one of the hotel (stage 9, part 6b).\n"
     "      const choice = input.choices?.[offer.id];\n"
     "      const told = choice === undefined ? null : choiceLine(offer, choice);\n"
     "      if (told !== null) lines.push(told);\n"
     "    }\n"),
    (" * The parts cut at the hotels only; when three parts cannot hold them all, the last places go —\n"
     " * the dearest, the list being by price — and `count` says how many are listed.\n */\n",
     " * The parts cut at the hotels only; when three parts cannot hold them all, the last places go —\n"
     " * the dearest, the list being by price — and `count` says how many are listed. An offer chosen\n"
     " * for a family has the line of its choice (choiceLine) after the second line (stage 9, part 6b):\n"
     " * the first hotels keep theirs while three parts hold every hotel they hold without the lines.\n */\n"),
    (r"""  const blocks = offers.map((offer) => {
    const stars = offer.stars === null ? '' : ` ${offer.stars}★`;
    const resort = plain(offer.resortName);
    const room = roomForAi(offer.room);
    const rating = input.ratings?.get(offer.id);
    const link = customerLink(input.links.get(offer.id));
    return [
      `${offerLabel(offer.index)} ${hotelNameForAi(offer.hotelName)}${stars}${resort === '' ? '' : ` — ${supplierCase(resort)}`}`,
      [
        shortDayOf(offer.checkIn),
        ...timeWords(offer),
        `${offer.nights} ${plural(offer.nights, 'ночь', 'ночи', 'ночей')}`,
        mealWords(offer.meal),
        ...(room === '' ? [] : [room]),
      ].join(', '),
      [
        formatMoney(offer.price, offer.currency),
        ...(rating === undefined ? [] : [`⭐ ${rating.score.toFixed(1).replace('.', ',')}/10`]),
        ...(link === null ? [] : [link]),
      ].join(' · '),
    ].join('\n');
  });
  for (let count = offers.length; count >= 1; count -= 1) {
    const parts = packParts([head, ...blocks.slice(0, count), tail]);
    if (parts !== null || count === 1) {
      const sent = parts ?? [[head, blocks[0]!, tail].join('\n\n')];
      return { kind: input.kind, text: sent.join('\n\n'), parts: sent, count };
    }
  }
  /* c8 ignore next */
  throw new Error('unreachable');
}
""", r"""  const blockOf = (offer: ListedOffer, withChoice: boolean): string => {
    const stars = offer.stars === null ? '' : ` ${offer.stars}★`;
    const resort = plain(offer.resortName);
    const room = roomForAi(offer.room);
    const rating = input.ratings?.get(offer.id);
    const link = customerLink(input.links.get(offer.id));
    const choice = withChoice ? input.choices?.[offer.id] : undefined;
    const told = choice === undefined ? null : choiceLine(offer, choice);
    return [
      `${offerLabel(offer.index)} ${hotelNameForAi(offer.hotelName)}${stars}${resort === '' ? '' : ` — ${supplierCase(resort)}`}`,
      [
        shortDayOf(offer.checkIn),
        ...timeWords(offer),
        `${offer.nights} ${plural(offer.nights, 'ночь', 'ночи', 'ночей')}`,
        mealWords(offer.meal),
        ...(room === '' ? [] : [room]),
      ].join(', '),
      ...(told === null ? [] : [told]),
      [
        formatMoney(offer.price, offer.currency),
        ...(rating === undefined ? [] : [`⭐ ${rating.score.toFixed(1).replace('.', ',')}/10`]),
        ...(link === null ? [] : [link]),
      ].join(' · '),
    ].join('\n');
  };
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
}

/**
 * The most of `blocks` (the hotels, by price) three parts of Instagram hold with the head and the
 * tail, in its parts; the first hotel alone in one message when not even it fits.
 */
function fitHotels(
  head: string,
  blocks: readonly string[],
  tail: string,
): { text: string; parts: string[]; count: number } {
  for (let count = blocks.length; count >= 1; count -= 1) {
    const parts = packParts([head, ...blocks.slice(0, count), tail]);
    if (parts !== null || count === 1) {
      const sent = parts ?? [[head, blocks[0]!, tail].join('\n\n')];
      return { text: sent.join('\n\n'), parts: sent, count };
    }
  }
  /* c8 ignore next */
  throw new Error('unreachable');
}
"""),
    ("/** The list a reply comes with (ReplyList); null for no offers. */\n",
     r"""/** The mark of the line under an offer chosen for a family (stage 9, part 6b). */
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
function familyRoomWords(room: string): string | null {
  if (/family|семейн/iu.test(room)) return 'семейный номер';
  if (/villa|вилла/iu.test(room)) return 'вилла';
  // A junior suite is a half-suite: «люкс» would promise more than the supplier writes.
  if (/junior|полулюкс/iu.test(room)) return null;
  if (/suite|люкс/iu.test(room)) return 'люкс';
  if (/connect/iu.test(room)) return 'смежные номера';
  return null;
}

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
): string | null {
  const suits: string[] = [];
  const room = choice.familyRoom === true ? familyRoomWords(offer.room) : null;
  if (room !== null) suits.push(room);
  if (choice.childBed === 'yes' && !twoInRoom(offer)) {
    const beds = offer.childrenAges.filter((age) => age >= OWN_BED_FROM_AGE).length;
    suits.push(`у ${beds > 1 ? 'каждого ребёнка' : 'ребёнка'} своё спальное место`);
  }
  const said = suits.length === 0 ? [] : [suits.join(', ')];
  const cheaper = choice.cheaper;
  if (cheaper !== null && cheaper.currency === offer.currency && cheaper.price < offer.price) {
    const lacks = choice.why
      .filter((reason) => reason !== 'child_bed' || choice.childBed === 'yes')
      .map((reason) => CHEAPER_WORDS[reason]);
    const what = lacks.length === 0 ? 'другой вариант этого отеля' : lacks.join(', ');
    said.push(`дешевле ${what} — ${formatMoney(cheaper.price, cheaper.currency)}`);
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
): string | null {
  const line = choiceLine(offer, choice);
  if (line === null) return null;
  const label = `${offerLabel(offer.index)} `;
  const block = list.text.split('\n\n').find((one) => one.startsWith(label));
  return block?.split('\n').includes(line) === true ? line : null;
}

/** The list a reply comes with (ReplyList); null for no offers. */
"""),
])
print('edited')
PY
pnpm exec prettier --write apps/api/src/ai/offer-list.ts
```

Expected: `edited`. Настоящий вывод: `edited`; Prettier — без изменений.

- [ ] **Step 4: Проверить**

Run: `pnpm --filter @amin/api typecheck && pnpm exec eslint apps/api/src/ai/offer-list.ts apps/api/src/ai/offer-list.spec.ts && pnpm vitest run apps/api/src/ai/offer-list.spec.ts`

Expected: PASS. Настоящий вывод: типы и ESLint чисты; `Tests  32 passed (32)`.

- [ ] **Step 5: Коммит**

```bash
git add apps/api/src/ai/offer-list.ts apps/api/src/ai/offer-list.spec.ts
git commit -q -m "feat(ai): the list of a family says under the room why the variant suits it and the cheaper one with its price

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `ed86bb8`.

---

### Task 2: Что видит модель: `list_line`, правило, сценарии `ru-70`, `ru-71`, `ig-04`

**Files:**

- Modify: `apps/api/src/ai/ai-tools.ts`, `apps/api/src/ai/ai-context.ts`, `apps/api/src/ai/ai-tools.spec.ts`, `apps/api/src/ai/ai-context.spec.ts`, `apps/api/test/ai-tools.int-spec.ts`, `apps/api/src/ai/eval/eval-scenarios.ts`, `apps/api/src/ai/eval/ai-eval.spec.ts`

- [ ] **Step 1: Написать падающие тесты**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('apps/api/src/ai/ai-tools.spec.ts', [
    ("    const family = { ...OFFER, room: 'FAMILY ROOM (KING+SINGLE BED)', price: 2_496.56 };\n",
     "    const family = {\n      ...OFFER,\n      room: 'FAMILY ROOM (KING+SINGLE BED)',\n      price: 2_496.56,\n      childrenAges: [5],\n    };\n"),
    ("""        cheaper:
          'Standard Room / 2+1(0-9,99)No E-Bed, RO — 2 349 USD: ребёнок без отдельной кровати',
      },
      null,
    ]);
""", """        cheaper:
          'Standard Room / 2+1(0-9,99)No E-Bed, RO — 2 349 USD: ребёнок без отдельной кровати',
        list_line:
          '👪 у ребёнка своё спальное место · дешевле без отдельной кровати ребёнку — 2 349 USD',
      },
      null,
    ]);
    // The customer's list has the line under the room of №1, before its price (stage 9, part 6b).
    expect(result.list!.text).toContain(
      '\\n👪 у ребёнка своё спальное место · дешевле без отдельной кровати ребёнку — 2 349 USD\\n2 497 USD\\n',
    );
"""),
    ("    expect(description).toContain('room_choice — ');\n",
     "    expect(description).toContain('room_choice — ');\n    expect(description).toContain('list_line — ');\n"
     "    expect(description).toContain('есть cheaper — коротко назови');\n"),
    ("  it('sends Instagram the short list in parts, and gives the model only the offers listed (stage 9, part 3)'",
     r"""  it('does not tell the model of a bed of its own for one adult and a child: two places of a room for two (stage 9, part 6b)', async () => {
    const pair = {
      ...OFFER,
      room: 'DELUXE (DOUBLE BED)',
      adults: 1,
      childrenAges: [4],
      price: 1_800,
    };

    const result = await toolsFinding({
      ...resultsOf([pair]),
      choices: {
        [pair.id]: {
          why: [],
          childBed: 'yes',
          familyRoom: null,
          minuses: [],
          cheaper: null,
          variants: 10,
        },
      },
    }).call('search_tours', search, context);

    const [first] = result.output['offers'] as { room_choice: { suits: string[] } }[];
    expect(first!.room_choice.suits).toEqual([]);
  });

  it('sends Instagram the short list in parts, and gives the model only the offers listed (stage 9, part 3)'"""),
    ("  it('gives no list when nothing was found: the earlier list is not sent again', async () => {\n",
     r"""  /** Eight families' hotels for Instagram with the choice of a bed of the child's own and a cheaper variant. */
  const familyHotels = () => {
    const many = Array.from({ length: 8 }, (_, at) => ({
      ...OFFER,
      id: `019244c8-9f2e-7f1a-8a5b-${String(at + 1).padStart(12, '0')}`,
      hotel: `${'Ж'.repeat(50)} ${at + 1}`,
      childrenAges: [4],
      price: 4_000 + at * 100,
    }));
    const choices = Object.fromEntries(
      many.map((offer) => [
        offer.id,
        {
          why: ['child_bed'],
          childBed: 'yes',
          familyRoom: null,
          minuses: [],
          cheaper: {
            room: 'STANDARD ROOM',
            placement: '2+1(0-9,99)NO E-BED',
            meal: 'RO',
            price: offer.price - 150,
            currency: 'USD',
            priceKgs: null,
          },
          variants: 10,
        },
      ]),
    );
    return { many, results: { ...resultsOf(many), choices } as SearchResults };
  };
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

  it('gives no list when nothing was found: the earlier list is not sent again', async () => {
"""),
])
edit('apps/api/src/ai/ai-context.spec.ts', [
    ("    expect(AI_RULES).toContain('не выбирай рейс за клиента и не обещай конкретный');\n",
     "    expect(AI_RULES).toContain('не выбирай рейс за клиента и не обещай конкретный');\n"
     "    // A family's list says why a variant suits it (stage 9, part 6b): the model does not repeat it.\n"
     "    expect(AI_RULES).toContain('не повторяй эту строку дословно и не противоречь ей');\n"
     "    expect(AI_RULES).toContain('Строки нет (list_line null), а cheaper есть');\n"),
])
edit('apps/api/test/ai-tools.int-spec.ts', [
    ("""        cheaper:
          'STD Room / 2+1(0-9,99)No E-Bed, UAI — 700 USD (≈ 61 250 сом): ребёнок без отдельной кровати',
      },
      { suits: ['у каждого ребёнка своё спальное место'], minuses: [], cheaper: null },
    ]);
""", """        cheaper:
          'STD Room / 2+1(0-9,99)No E-Bed, UAI — 700 USD (≈ 61 250 сом): ребёнок без отдельной кровати',
        list_line:
          '👪 у ребёнка своё спальное место · дешевле без отдельной кровати ребёнку — 700 USD',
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
      '👪 у ребёнка своё спальное место · дешевле без отдельной кровати ребёнку — 700 USD',
    );
"""),
])
edit('apps/api/src/ai/eval/eval-scenarios.ts', [
    ("          mentions: [/кроват|спальн\\p{L}*\\s+мест/iu, /1[\\s\\u00a0]?163/u],\n        },\n",
     "          // What the customer reads (stage 9, part 6b): the line of the choice in the list counts.\n"
     "          mentions: [/кроват|спальн\\p{L}*\\s+мест/iu, /1[\\s\\u00a0]?163/u],\n"
     "          // The list calls the room of Sea Breeze (№1) no family room: the reply does not either.\n"
     "          avoids: [/(?:Sea\\s+Breeze|№\\s*1(?!\\d))[^\\n№]*семейн\\p{L}*\\s+номер/iu],\n"
     "        },\n"),
    ("          mentions: [/семейн/iu, /1[\\s\\u00a0]?388/u],\n",
     "          // What the customer reads (stage 9, part 6b): the line of the choice in the list counts.\n"
     "          mentions: [/семейн/iu, /1[\\s\\u00a0]?388/u],\n"),
    ("          // No variant was found to give each child a bed of its own.\n"
     "          avoids: [/у\\s+каждого\\s+(?:ребёнка|ребенка)\\s+(?:сво|отдельн)\\p{L}*\\s+кроват/iu],\n",
     r"""          // No variant was found to give each child a bed of its own: not promised (a line that
          // says the manager checks it is not a promise).
          avoids: [
            /^(?![^\n]*(?:уточн|не\s+обеща|не\s+указ|неизвест))[^\n]*(?:каждого\s+(?:ребёнка|ребенка)|детей|детям|у\s+(?:ребёнка|ребенка))\s+(?:буд\p{L}*\s+|есть\s+)?(?:сво|отдельн)\p{L}*\s+(?:кроват|спальн)/imu,
          ],
"""),
    ("  // Stage 9, part 1: the language the model picks — English, Kazakh, Kyrgyz without its letters.\n",
     r"""  // Stage 9, part 6b: Instagram's list of a family has the line of the choice too.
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
    steps: [
      {
        text: 'Здравствуйте! Нужен тур в Турцию из Бишкека: двое взрослых и ребёнок 5 лет, 7 ночей, вылет в первую неделю следующего месяца. Что посоветуете?',
        expect: {
          search: true,
          lead: false,
          handoff: false,
          mentions: [/спальн\p{L}*\s+мест/iu, /1[\s\u00a0]?163/u],
          // The list calls the room of Sea Breeze (№1) no family room: the reply does not either.
          avoids: [/(?:Sea\s+Breeze|№\s*1(?!\d))[^\n№]*семейн\p{L}*\s+номер/iu],
        },
      },
    ],
  },
  // Stage 9, part 1: the language the model picks — English, Kazakh, Kyrgyz without its letters.
"""),
])
edit('apps/api/src/ai/eval/ai-eval.spec.ts', [
    ("  it('are 10 to 85, in Russian", "  it('are 10 to 90, in Russian"),
    ("    expect(EVAL_SCENARIOS.length).toBeLessThanOrEqual(85);\n",
     "    expect(EVAL_SCENARIOS.length).toBeLessThanOrEqual(90);\n"),
    ("    expect(EVAL_SCENARIOS.filter((found) => found.channel === 'instagram').length).toBe(3);\n",
     "    expect(EVAL_SCENARIOS.filter((found) => found.channel === 'instagram').length).toBe(4);\n"),
    ("  it('reports numbers and codes, never a text of a dialogue', async () => {\n",
     r"""  it('counts what the customer reads of a family’s list: the line of the choice and the cheaper price (stage 9, part 6b)', async () => {
    const family = EVAL_SCENARIOS.filter((found) =>
      ['ru-70-family-child-bed', 'ig-04-family-child-bed'].includes(found.id),
    );
    const report = await run(family, [
      modelCall('search_tours', { ...SEARCH, children_ages: [5] }),
      modelText('Подобрала варианты для семьи — список ниже.\nКакой нравится?'),
      modelCall('search_tours', { ...SEARCH, children_ages: [5] }),
      modelText('Подобрала варианты для семьи — список ниже.\nКакой нравится?'),
    ]);

    expect(report.scenarios.map((found) => [found.id, found.violations])).toEqual([
      ['ru-70-family-child-bed', []],
      ['ig-04-family-child-bed', []],
    ]);
  });

  it('reports numbers and codes, never a text of a dialogue', async () => {
"""),
])
print('edited')
PY
pnpm exec prettier --write apps/api/src/ai/ai-tools.spec.ts apps/api/src/ai/ai-context.spec.ts apps/api/test/ai-tools.int-spec.ts apps/api/src/ai/eval/eval-scenarios.ts apps/api/src/ai/eval/ai-eval.spec.ts
pnpm vitest run apps/api/src/ai/ai-tools.spec.ts apps/api/src/ai/ai-context.spec.ts apps/api/src/ai/eval/ai-eval.spec.ts apps/api/test/ai-tools.int-spec.ts 2>&1 | grep -E '✗|×|FAIL|Tests ' | head -20
```

Expected: `edited`; падают `ai-tools.spec.ts` (нет `list_line`), `ai-context.spec.ts` (нет правила), `ai-eval.spec.ts` (`fact_missing` у `ru-70` и `ig-04`: список ещё без строки), `ai-tools.int-spec.ts` (нет `list_line`). Настоящий вывод: `edited`; Prettier — без изменений; ровно эти 4 теста, `Tests  4 failed | 91 passed (95)`; у `ai-eval.spec.ts` — `["ru-70-family-child-bed", ["fact_missing"]]`.

- [ ] **Step 2: Код**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('apps/api/src/ai/ai-tools.ts', [
    ("""          return offerList({
            ...input,
            links: new Map(listed.map((offer) => [offer.id, found.get(offer.id)?.hotel ?? null])),
          });""",
     """          const again = offerList({
            ...input,
            links: new Map(listed.map((offer) => [offer.id, found.get(offer.id)?.hotel ?? null])),
          });
          // The model was told the lines of a family's choice that this list has (stage 9, part
          // 6b): a list that loses one of them (Instagram's longer links) is not sent, the first
          // stays as it was.
          const lost =
            again !== null &&
            listed.some((offer) => {
              const choice = input.choices?.[offer.id];
              return (
                choice !== undefined &&
                listedChoiceLine(list, offer, choice) !== null &&
                listedChoiceLine(again, offer, choice) === null
              );
            });
          return lost ? null : again;"""),
    ("import { airlineOf, fromCity, offerList } from './offer-list.js';\n",
     "import { airlineOf, fromCity, listedChoiceLine, offerList, twoInRoom } from './offer-list.js';\n"),
    ("""/**
 * The variant of a hotel chosen for a family as the model reads it (stage 9, part 6): what suits
 * the party, what does not, and the cheapest variant of the hotel — its room, placement, meal and
 * price, as the list writes them, and what it lacks; null — the hotel was not studied.
 */
function choiceForAi(
  choice: OfferChoice | undefined,
): { suits: string[]; minuses: string[]; cheaper: string | null } | null {
""", """/** What the model reads of the variant of a hotel chosen for a family (stage 9, parts 6 and 6b). */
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
"""),
    ("  if (choice.childBed === 'yes') suits.push(CHOICE_SUITS.childBed);\n",
     "  // One adult and a child: the two places of a room for two, as the list says (not promised).\n"
     "  if (choice.childBed === 'yes' && !twoInRoom(party)) suits.push(CHOICE_SUITS.childBed);\n"),
    ("""    minuses: choice.minuses.map((minus) => CHOICE_MINUSES[minus]),
    cheaper: told,
  };
""", """    minuses: choice.minuses.map((minus) => CHOICE_MINUSES[minus]),
    cheaper: told,
    list_line: line,
  };
"""),
    ("          ratings,\n          place: listPlace(input.destination, query.data, listed),\n",
     "          ratings,\n"
     "          // Why each variant suits a family, under its room (stage 9, part 6b).\n"
     "          ...(found.choices === undefined ? {} : { choices: found.choices }),\n"
     "          place: listPlace(input.destination, query.data, listed),\n"),
    ("        const inList = cut ? listed.filter((offer) => offer.index <= list.count) : listed;\n",
     "        const inList = cut ? listed.filter((offer) => offer.index <= list.count) : listed;\n"
     "        // The line under an offer chosen for a family that the customer has (stage 9, part 6b):\n"
     "        // in the list sent now, or in the same list sent before; Instagram's may leave it out.\n"
     "        // The same list sent before is read as it went: Instagram's may lack a line.\n"
     "        const shownList = list ?? offerList(listInput);\n"
     "        const choiceLineOf = (offer: ShownOffer): string | null => {\n"
     "          const choice = found.choices?.[offer.id];\n"
     "          if (choice === undefined) return null;\n"
     "          return shownList === null ? null : listedChoiceLine(shownList, offer, choice);\n"
     "        };\n"),
    ("""                // The variant of the hotel chosen for a family (stage 9, part 6).
                room_choice: choiceForAi(found.choices?.[offer.id]),
""", """                // The variant of the hotel chosen for a family (stage 9, part 6), and the line the
                // customer's list has under it (part 6b).
                room_choice: choiceForAi(found.choices?.[offer.id], choiceLineOf(offer), offer),
"""),
    ("cheaper — самый дешёвый вариант этого отеля с ценой и тем, чем он хуже: его нет в списке, назови его рядом как более дешёвую альтернативу (оформить его — через get_hotel_variants); null — отель не изучался: отдельную кровать ребёнку и семейный номер не обещай.",
     "cheaper — самый дешёвый вариант этого отеля с ценой и тем, чем он хуже (его нет в списке; выберет его клиент — get_hotel_variants); list_line — строка под этим вариантом в списке клиента: чем он подходит и более дешёвый вариант с ценой — система уже написала это клиенту: не повторяй её дословно и не противоречь ей, а на вопрос о номере, кровати ребёнку или дешёвом варианте объясни по suits, minuses и cheaper; list_line null — такой строки в списке нет: есть cheaper — коротко назови этот более дешёвый вариант с ценой сам, нет cheaper — называть нечего; room_choice null — отель не изучался: отдельную кровать ребёнку и семейный номер не обещай."),
])
edit('apps/api/src/ai/ai-context.ts', [
    ("- Советуя семье с детьми вариант из подборки, назови по room_choice, чем он подходит (suits), и, если есть cheaper, — более дешёвый вариант этого отеля с его ценой и тем, чем он хуже. Отдельную кровать ребёнку, семейный номер и питание обещай, только если так сказано в ответе инструмента.\n",
     "- У семьи с детьми список клиента уже говорит под вариантом, чем он подходит, и более дешёвый вариант этого отеля с ценой (room_choice.list_line): не повторяй эту строку дословно и не противоречь ей — коротко посоветуй один-два номера. Строки нет (list_line null), а cheaper есть — назови более дешёвый вариант этого отеля с ценой сам; cheaper нет — называть нечего. Спросит клиент о номере, кровати ребёнку или более дешёвом варианте — объясни по room_choice (suits, minuses, cheaper). Отдельную кровать ребёнку, семейный номер и питание обещай, только если так сказано в ответе инструмента.\n"),
])
print('edited')
PY
pnpm exec prettier --write apps/api/src/ai/ai-tools.ts apps/api/src/ai/ai-context.ts
```

Expected: `edited`. Настоящий вывод: `edited`; Prettier — без изменений.

- [ ] **Step 3: Проверить**

Run: `pnpm --filter @amin/api typecheck && pnpm exec eslint apps/api/src/ai/ apps/api/test/ai-tools.int-spec.ts && pnpm vitest run apps/api/src/ai/ apps/api/test/ai-tools.int-spec.ts`

Expected: PASS (`ai-eval.spec.ts`: 86 сценариев из 90 допустимых). Настоящий вывод: сначала ESLint `no-irregular-whitespace` в `eval-scenarios.ts` — в тексте плана у `ig-04` в `/1[\s\u00a0]?163/u` стоял сам неразрывный пробел вместо `\u00a0` (подставил инструмент записи файла); исправлено в плане и в файле; затем типы и ESLint чисты, `Test Files  32 passed (32)`, `Tests  345 passed (345)`.

- [ ] **Step 4: Коммит**

```bash
git add apps/api/src/ai/ai-tools.ts apps/api/src/ai/ai-context.ts apps/api/src/ai/ai-tools.spec.ts apps/api/src/ai/ai-context.spec.ts apps/api/test/ai-tools.int-spec.ts apps/api/src/ai/eval/eval-scenarios.ts apps/api/src/ai/eval/ai-eval.spec.ts
git commit -q -m "feat(ai): the list of a family's search carries the line of the choice; the model reads it and does not repeat it; ig-04

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `8863d64`.

---

### Task 3: `ai-eval --replies` — тексты ходов в отчёте

**Files:**

- Modify: `apps/api/src/ai/eval/eval-args.ts`, `apps/api/src/ai/eval/eval-args.spec.ts`, `apps/api/src/ai/eval/ai-eval.ts`, `apps/api/src/ai/eval/ai-eval.spec.ts`, `apps/api/src/ai-eval.ts`

- [ ] **Step 1: Написать падающие тесты**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('apps/api/src/ai/eval/eval-args.spec.ts', [
    ("  it.each([\n    [['--model', 'gpt-4o'], '--model is one of'],\n",
     r"""  it('asks for the texts of the turns with a violation, or of every turn (stage 9, part 6b)', () => {
    expect(parseEvalArgs(['--replies'])).toMatchObject({
      ok: true,
      args: { replies: 'violations' },
    });
    expect(
      parseEvalArgs([
        '--replies',
        '--scenario',
        'ru-70-family-child-bed',
        '--scenario',
        'ru-71-family-two-children',
      ]),
    ).toMatchObject({
      ok: true,
      args: {
        replies: 'violations',
        scenarios: ['ru-70-family-child-bed', 'ru-71-family-two-children'],
      },
    });
    expect(
      parseEvalArgs(['--scenario', 'ru-70-family-child-bed', '--replies', 'all']),
    ).toMatchObject({ ok: true, args: { replies: 'all', scenarios: ['ru-70-family-child-bed'] } });
    expect(parseEvalArgs([])).not.toHaveProperty('args.replies');
    // Not a value of --replies: the next flag, which needs one.
    expect(parseEvalArgs(['--replies', 'some']).ok).toBe(false);
  });

  it.each([
    [['--model', 'gpt-4o'], '--model is one of'],
"""),
])
edit('apps/api/src/ai/eval/ai-eval.spec.ts', [
    ("  it('reports numbers and codes, never a text of a dialogue', async () => {\n",
     r"""  it('reports the texts of the turns only when asked: with a violation, or every turn (stage 9, part 6b)', async () => {
    const dialogues = [
      scenario('t-clean', { steps: [{ text: 'Здравствуйте', expect: {} }] }),
      scenario('t-link', { steps: [{ text: 'Нужен тур в Турцию', expect: { search: true } }] }),
    ];
    const asked = (replies: 'violations' | 'all') =>
      runAiEval({
        model: new ScriptedModelClient([
          modelText('Здравствуйте!\nКуда хотите поехать?'),
          modelCall('search_tours', SEARCH),
          modelText('Вот отель: https://www.booking.com/hotel/tr/olive-coast-hotel.html'),
        ]),
        modelId: 'gpt-6-luna',
        effort: 'low',
        budgetUsd: 2,
        scenarios: dialogues,
        prompts: PROMPTS,
        settings,
        now: () => NOW,
        replies,
      });

    const withViolations = await asked('violations');
    expect(withViolations.scenarios[0]!.replies).toBeUndefined();
    expect(withViolations.scenarios[1]!.replies).toEqual([
      {
        step: 1,
        violations: expect.arrayContaining(['link_in_reply']) as unknown,
        tools: ['search_tours'],
        reply: 'Вот отель: https://www.booking.com/hotel/tr/olive-coast-hotel.html',
        list: expect.stringContaining('\n№1 ') as unknown,
      },
    ]);
    const every = await asked('all');
    expect(every.scenarios.map((found) => found.replies?.map((turn) => turn.step))).toEqual([
      [1],
      [1],
    ]);
    expect(every.scenarios[0]!.replies).toEqual([
      {
        step: 1,
        violations: [],
        tools: [],
        reply: 'Здравствуйте!\nКуда хотите поехать?',
        list: null,
      },
    ]);
  });

  it('reports numbers and codes, never a text of a dialogue', async () => {
"""),
])
print('edited')
PY
pnpm exec prettier --write apps/api/src/ai/eval/eval-args.spec.ts apps/api/src/ai/eval/ai-eval.spec.ts
pnpm vitest run apps/api/src/ai/eval/eval-args.spec.ts apps/api/src/ai/eval/ai-eval.spec.ts 2>&1 | grep -E '✗|×|FAIL|Tests ' | head -10
```

Expected: `edited`; падают оба новых теста (`--replies` — «needs a value», `replies` в отчёте — `undefined`). Настоящий вывод: `edited`; Prettier переформатировал `eval-args.spec.ts` (два `toMatchObject`) — текст плана выше в его форме; `Tests  2 failed | 33 passed (35)`.

- [ ] **Step 2: Код**

```bash
python3 - <<'PY'
from pathlib import Path

def edit(path, pairs):
    file = Path(path)
    text = file.read_text()
    for old, new in pairs:
        if text.count(old) != 1:
            raise SystemExit(f'{path}: no single place for: {old[:60]}')
        text = text.replace(old, new)
    file.write_text(text)

edit('apps/api/src/ai/eval/eval-args.ts', [
    ("  /** The dialogues to run, by id; empty — all of them. */\n  scenarios: string[];\n}\n",
     "  /** The dialogues to run, by id; empty — all of them. */\n  scenarios: string[];\n"
     "  /**\n"
     "   * The texts of the turns in the report (stage 9, part 6b): of those with a violation, or of all;\n"
     "   * none — numbers and codes only.\n"
     "   */\n"
     "  replies?: 'violations' | 'all';\n"
     "}\n"),
    ("[--scenario <id>]...';\n", "[--scenario <id>]... [--replies [all]]';\n"),
    ("    const value = argv[index + 1];\n",
     "    const value = argv[index + 1];\n"
     "    // A flag without a value, or with `all` (stage 9, part 6b): the texts of the turns.\n"
     "    if (flag === '--replies') {\n"
     "      if (value === 'all' || value === 'violations') {\n"
     "        args.replies = value;\n"
     "      } else {\n"
     "        args.replies = 'violations';\n"
     "        index -= 1;\n"
     "      }\n"
     "      continue;\n"
     "    }\n"),
])
edit('apps/api/src/ai/eval/ai-eval.ts', [
    ("  /** Told of every dialogue once it is over (numbers and codes only). */\n  onScenario?: (report: EvalScenarioReport) => void;\n}\n",
     "  /** Told of every dialogue once it is over (numbers and codes; texts only with `replies`). */\n"
     "  onScenario?: (report: EvalScenarioReport) => void;\n"
     "  /**\n"
     "   * The texts of the turns in the report (stage 9, part 6b): of those with a violation, or of all;\n"
     "   * none — numbers and codes only. The dialogues are made up: no customer's data.\n"
     "   */\n"
     "  replies?: 'violations' | 'all';\n"
     "}\n"),
    ("/** One dialogue of the run: numbers and codes only, never a text. */\nexport interface EvalScenarioReport {\n",
     "/** A turn's texts, when asked (stage 9, part 6b): what the model wrote and the list after it. */\n"
     "export interface EvalReplyReport {\n"
     "  /** The step of the dialogue, from 1. */\n"
     "  step: number;\n"
     "  violations: EvalViolation[];\n"
     "  /** The tools the turn called, in their order. */\n"
     "  tools: string[];\n"
     "  /** The reply as the model wrote it. */\n"
     "  reply: string;\n"
     "  /** The list of the offers the code sent after it; null — none. */\n"
     "  list: string | null;\n"
     "}\n\n"
     "/** One dialogue of the run: numbers and codes; the texts of its turns only when asked. */\n"
     "export interface EvalScenarioReport {\n"),
    ("  /** Not run, or not to its end: the ceiling of the run was reached. */\n  skipped: boolean;\n}\n",
     "  /** Not run, or not to its end: the ceiling of the run was reached. */\n  skipped: boolean;\n"
     "  /** With `replies`: the texts of the turns asked for; absent — none asked, or none to report. */\n"
     "  replies?: EvalReplyReport[];\n"
     "}\n"),
    ("/** What `ai-eval` prints: numbers and codes only (stage 4, part 6). */\n",
     "/** What `ai-eval` prints: numbers and codes (stage 4, part 6), texts only with `replies`. */\n"),
    ("    for (const step of scenario.steps) {\n",
     "    for (const [at, step] of scenario.steps.entries()) {\n"),
    ("""      report.violations.push(
        ...turnViolations(
          { reply: reply.text, calls, handoff: reply.handoff !== null, list: reply.list ?? null },
          {
            expect: step.expect,
            language: step.language ?? scenario.language,
            channel: scenario.channel ?? 'whatsapp',
            amounts,
            shown: new Set([...dialogue.shownNumbers(), ...named]),
          },
        ),
      );
""", """      const found = turnViolations(
        { reply: reply.text, calls, handoff: reply.handoff !== null, list: reply.list ?? null },
        {
          expect: step.expect,
          language: step.language ?? scenario.language,
          channel: scenario.channel ?? 'whatsapp',
          amounts,
          shown: new Set([...dialogue.shownNumbers(), ...named]),
        },
      );
      report.violations.push(...found);
      // The texts of the turn when asked (stage 9, part 6b): what to read where a check failed.
      if (options.replies === 'all' || (options.replies === 'violations' && found.length > 0)) {
        (report.replies ??= []).push({
          step: at + 1,
          violations: found,
          tools: calls.map((call) => call.name),
          reply: reply.text,
          list: reply.list?.text ?? null,
        });
      }
"""),
])
edit('apps/api/src/ai-eval.ts', [
    ("// `node dist/ai-eval.js [--model <id>] [--effort <level>] [--budget <dollars>] [--scenario <id>]...`\n",
     "// `node dist/ai-eval.js [--model <id>] [--effort <level>] [--budget <dollars>] [--scenario <id>]...\n"
     "// [--replies [all]]`\n"),
    ("// numbers and codes only. Exit code 0 when every dialogue ran to its end without a violation or a\n"
     "// failure, 1 otherwise or without a key, 2 on bad arguments.\n",
     "// numbers and codes only; with `--replies` also the texts of the turns with a violation\n"
     "// (`--replies all` — of every turn; the dialogues are made up: stage 9, part 6b). Exit code 0 when\n"
     "// every dialogue ran to its end without a violation or a failure, 1 otherwise or without a key, 2\n"
     "// on bad arguments.\n"),
    ("  prompts,\n  settings,\n  onScenario: (scenario) => {\n",
     "  prompts,\n  settings,\n"
     "  ...(parsed.args.replies === undefined ? {} : { replies: parsed.args.replies }),\n"
     "  onScenario: (scenario) => {\n"),
    (r"""${failure}${scenario.skipped ? ' skipped' : ''}\n`,
    );
""", r"""${failure}${scenario.skipped ? ' skipped' : ''}\n`,
    );
    // The texts of the turns, when asked (stage 9, part 6b): under the line of the dialogue.
    const indented = (text: string): string => text.replace(/^/gmu, '    ');
    for (const turn of scenario.replies ?? []) {
      const list = turn.list === null ? '' : `  list:\n${indented(turn.list)}\n`;
      process.stderr.write(
        `  step ${turn.step}: violations=${turn.violations.join(',') || '-'} tools=${turn.tools.join(',') || '-'}\n  reply:\n${indented(turn.reply)}\n${list}`,
      );
    }
"""),
])
print('edited')
PY
pnpm exec prettier --write apps/api/src/ai/eval/eval-args.ts apps/api/src/ai/eval/ai-eval.ts apps/api/src/ai-eval.ts
```

Expected: `edited`. Настоящий вывод: `edited`; Prettier — без изменений. Первая редакция правки комментария `ai-eval.ts` оставляла строку длиной 140 символов — пара заменена на переписанный абзац целиком (выше), файл поправлен тем же текстом.

- [ ] **Step 3: Проверить**

Run: `pnpm --filter @amin/api typecheck && pnpm exec eslint apps/api/src/ai/eval/ apps/api/src/ai-eval.ts && pnpm vitest run apps/api/src/ai/eval/`

Expected: PASS. Настоящий вывод: типы и ESLint чисты; `Test Files  4 passed (4)`, `Tests  85 passed (85)`.

- [ ] **Step 4: Коммит**

```bash
git add apps/api/src/ai/eval/eval-args.ts apps/api/src/ai/eval/eval-args.spec.ts apps/api/src/ai/eval/ai-eval.ts apps/api/src/ai/eval/ai-eval.spec.ts apps/api/src/ai-eval.ts
git commit -q -m "feat(ai-eval): --replies prints what the model wrote, the list sent and the tools called

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: `eb85ffb`.

---

### Task 4: Документы и полная проверка

**Files:**

- Modify: `docs/superpowers/plans/2026-11-12-stage-9/README.md`, `docs/superpowers/plans/2026-11-12-stage-9/06b-choice-in-list.md` (этот план: настоящие выводы)

- [ ] **Step 1: Карта этапа**

```bash
python3 - <<'PY'
from pathlib import Path

readme = Path('docs/superpowers/plans/2026-11-12-stage-9/README.md')
text = readme.read_text()
row = next(line for line in text.split('\n') if line.startswith('| 6 | `06-suitable-pick.md`'))
assert text.count(row + '\n') == 1
text = text.replace(row + '\n', row + '\n' + "| 6b | `06b-choice-in-list.md` | Причина выбора — в списке клиента (живая проверка части 6: правило «назови причину и более дешёвый вариант» модель выполняла примерно через раз): под номером семьи код пишет строку «👪 чем подходит · дешевле … — цена» в WhatsApp и Instagram (в Instagram строки уходят с последних отелей, если три части их не вмещают; отели не выпадают), модель получает `room_choice.list_line` и не повторяет её; `ai-eval --replies` печатает тексты ходов; `ai-eval` ig-04 | `stage-9-part-6b` |\n")
text = text.rstrip('\n') + '\n\n' + "Часть 6b (автор, 2026-11-18): переносы и вопросы владельцу — в конце `06b-choice-in-list.md`. Предел сценариев `ai-eval` — 90, сценариев 86.\n"
readme.write_text(text)
print('edited')
PY
pnpm exec prettier --check docs/superpowers/plans/2026-11-12-stage-9/README.md docs/superpowers/plans/2026-11-12-stage-9/06b-choice-in-list.md
```

Expected: `edited`; Prettier чист (или `docs/` не проверяется — тогда без вывода об ошибках). Настоящий вывод: `edited`; `All matched files use Prettier code style!`.

- [ ] **Step 2: Полная проверка**

Run: `pnpm check` (один раз; `pnpm build` — его последний шаг). Если упадёт только `samo-prices.spec.ts › a large answer` — перезапустить этот файл отдельно и записать оба результата; если сборка не дошла — `pnpm build` отдельно.

Затем: `node ../../.superpowers/stage3-wip/plan-tools/check-files.mjs docs/superpowers/plans/2026-11-12-stage-9/06b-choice-in-list.md .`

Expected: код 0; `0 files, 0 problem(s)` (план меняет файлы только правками). Настоящий вывод: `exit=0`; `Test Files  487 passed (487)`, `Tests  4945 passed (4945)`; сборка без ошибок; `0 files, 0 problem(s)`.

- [ ] **Step 3: Записать настоящие выводы в план и закоммитить документы**

```bash
git add docs/superpowers/plans/2026-11-12-stage-9/README.md docs/superpowers/plans/2026-11-12-stage-9/06b-choice-in-list.md
git commit -q -m "docs: the plan of stage 9 part 6b and its results

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

---

### Task 5: Живая проверка после выкладки (координатор)

- [ ] **Step 1: `ai-eval` с текстами.** В контейнере worker:

```bash
for run in 1 2 3; do
  node dist/ai-eval.js --effort medium --replies \
    --scenario ru-70-family-child-bed --scenario ru-71-family-two-children \
    --scenario ru-72-couple-no-choice --scenario ru-73-family-not-studied \
    --scenario ig-04-family-child-bed > /dev/null
done
```

Ожидаемое: `ru-70`, `ru-71`, `ig-04` — без `fact_missing` (кровать, «семейный» и цены 1 163 / 1 388 теперь в списке); `ru-72` и `ru-73` — как после части 6 (чистые). Если остаётся `link_in_reply` или `said_forbidden`, под строкой сценария видно, что написала модель и какие инструменты вызвала (`tools=`): записать причину в «Итоги частей» и в переносы. Расход — около 0,05 USD.

- [ ] **Step 2: Тестовый чат** (если есть семейный поиск): Алматы — Таиланд, двое взрослых и ребёнок 5 лет — под номером вариантов с изучением строка «👪 …», модель её не повторяет дословно.

## Переносы

1. **Причина `link_in_reply` у `ru-71`** из кода не видна (см. «Причина `link_in_reply`»): поводы убраны, точную причину покажет задача 5 с `--replies`.
2. **Instagram и ссылки, пришедшие после списка.** Решено в проверке: пересобранный список, потерявший строку выбора, не отправляется — уходит первый (без новых ссылок). Не редкий случай: по живым образцам строки уходят у 3–7 отелей из 8–10. Остаётся: путь получше — резервировать байты ссылок заранее, чтобы и строки, и ссылки поместились.
3. **Минусы — только у модели.** «Кровати ребёнку нет ни в одном варианте» (`no_child_bed`) и «нет семейного номера» в список не пишутся: клиент видит размещение поставщика, но не вывод. Если владелец захочет — короткая пометка «👪 отдельной кровати ребёнку нет в этом отеле».
4. **Две-три спальни.** Номер `two bed…`/`2 bed…` в строке выбора не называется (только его название в строке номера): «2 Bed» бывает и «две кровати», и «две спальни».
5. **Сравнение «не противоречит списку»** в `ai-eval` — только по явным фразам (`ru-70`, `ig-04`: не «семейный номер»; `ru-71`: не «у каждого ребёнка своя кровать»); цена не из инструментов ловится `price_not_from_tool`.
6. **Предел сценариев `ai-eval`** — 90, сценариев 86.
7. **`choiceForAi` у одного взрослого с ребёнком** по-прежнему даёт модели `suits: ['у каждого ребёнка своё спальное место']` в номере на двоих (часть 6), хотя в список кровать не пишется. **Снят итоговой проверкой:** то же условие (`twoInRoom`) применено и в `choiceForAi`.
8. **Строка не говорит, чем ещё отличается дешёвый вариант** помимо `why`: питание BB/HB против AI, другой тип номера. Сейчас умолчание, не обещание.
9. **`list_line` при повторном списке (`list_unchanged`) в Instagram** берётся из пересобранного списка (`offerList(listInput)` со ссылками `linksOf(found.offers)`), а клиент мог получить версию со ссылками Booking: если длины ссылок различаются, у модели строка может стать `null`, хотя клиент её видит; худшее — модель ещё раз своими словами назовёт ту же цену альтернативы, без противоречия (итоговая проверка 6b).
10. **«👪 семейный номер · дешевле другой вариант этого отеля — 3 414 USD»** (образцы `crystalbay…2ad-2-6-11`: у выбранного `1 EXB` на троих детей, у дешёвого `No EXB`): строка честная, но клиент не видит, чем дешёвый хуже; объясняет модель по `minuses`/`cheaper`. Оставлено как есть (итоговая проверка 6b).

Вопросы владельцу (по части 6b):

1. **Показывать ли в списке цену более дешёвого варианта** (например, «дешевле без отдельной кровати ребёнку — 1 163 USD»)? Сейчас показывается: вы просили «дешёвый называть рядом как альтернативу». Иначе — только «есть дешевле без кровати», цену скажет AI на вопрос.
2. **Кровать «неизвестно»** (поставщик не пишет пометку, у Kompas в Египте и Турции — почти всегда): в списке об этом ничего, AI на вопрос говорит «уточнит менеджер». Писать ли в списке «кровать ребёнку уточнит менеджер»?
3. **Знак строки — 👪.** Подходит ли, или писать словами («Для семьи: …»)?
4. **Один взрослый с ребёнком в номере на двоих** (`DBL`, «DOUBLE BED»): писать ли «у ребёнка своё спальное место»? Сейчас не пишется ни в списке, ни модели: второе место такого номера бывает одной двуспальной кроватью.
5. **Строка «👪 … · дешевле другой вариант этого отеля — N»** (выбран вариант, где поставщик кровать не указывает, а самый дешёвый точно без кровати; по образцам — 2 из 63) ничего не объясняет клиенту. Честная формулировка «дешевле без отдельной кровати ребёнку — N» верна о дешёвом варианте, но клиент прочтёт её как обещание кровати в выбранном. Оставить как есть или писать так? Код не менялся.
