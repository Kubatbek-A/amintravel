# Этап 10, часть 34c — новый поиск на новое условие: отель у авиакомпании, перевозчик по рейсам, «те же варианты», обрывок «C»

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок». Часть меняет список вариантов, поиск одного отеля и миграцию: после частей 34a–34c (одна ветка `stage-10-part-34`) — одна итоговая проверка (opus). Полный `pnpm check` не запускается (задание координатора: он — на слитом `main`).

**Источник.** `.claude/tasks/task-2.md`, «Задача 3» (диалог `01a21119-…`, 26.11.2026, Фукуок из Алматы на 09.01), пункты 2–7: условие «авиакомпания» у поиска одного отеля, правила «новый поиск на новое условие» и «те же варианты», один перевозчик в списке и в словах бота (решение координатора за владельца: по рейсам — «Sunday Airlines»), обрывок «C», сценарии eval. Пункт 1 и сценарий «с вылетом Air Astana есть?» — часть 34b.

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. План применён один раз к ветке `stage-10-part-34` поверх части 34b (`f2273f9c`; новые файлы — `apply-step.mjs`, правки — `apply-edits.mjs` по блокам «Было/Стало», счётчики миграций — командами шага), коммит на задачу; настоящие выводы — в конце плана.

## Что выяснено (код ветки `stage-10-part-34` после 34b, `f2273f9c`)

1. **Поиск одного отеля без условия перелёта.** `SearchService.search` берёт `charterOnly`/`airline` только у поиска AI без отеля (`agencyAsked`); у `find_hotel_tours` полей нет. Поиск отеля просит у Kompas `PARTITION_PRICE=160` (128 + 32: самая дешёвая строка отеля на каждую дату) — строка на другом рейсе скрывает нужный перелёт (в диалоге: Wyndham Garden — одна строка «BLOCK: Scat», 2 569 USD).
2. **Ближайшие даты.** `nearDates({ flight })` (34b) ищет самую дешёвую строку даты по всему направлению, фильтра отеля у него нет. У `find_hotel_tours` свой поиск ближайших дат отеля — окна месяц после и месяц до (`nearWindows`) одним поиском отеля.
3. **`get_hotel_variants`** — варианты номеров по запросу проверки цены (`PARTITION_PRICE=63`, `HotelVariants.storedVariants`): строки других туров того же отеля тоже приходят (`uniqueVariants` оставляет самую дешёвую на номер), перелёт не проверяется.
4. **Перевозчик в списке.** `listAirlines` берёт авиакомпанию рейсов только у тура, в названии которого её нет; у «VN: Фукуок из Алматы (BLOCK: Scat)» — `airlineOf` → «Scat» (строка «✈️ Scat»), а модель в `get_offer_details` видит рейсы Sunday Airlines (`flight_there`) и пишет «Sunday Airlines». «Sunday Airlines» нет в `KNOWN_AIRLINES`: `flightAirline('SUNDAY AIRLINES LLC')` — «Sunday Airlines Llc». В таблице условия (`flight-filter.ts`, `AIRLINES`) перевозчик назван «SCAT» (`flight_asked: "SCAT"`).
5. **«Те же варианты».** `#showList` знает только «тот же список» (`list_unchanged`: те же отели на тех же местах). Новый список из двух вариантов, которые клиент уже видел под №4 и №5, — для модели обычный новый список.
6. **Ожидание серии.** `AiTurnSchedule.schedule`: срок хода — `least(now() + pace.silenceSeconds, начало серии + pace.seriesMaxSeconds)` (по умолчанию 8 и 40 с); новое сообщение серии сдвигает срок. «C» в 11:38: 8 с тишины, затем ход модели — ответ ушёл за секунду до следующего сообщения клиента (через 12 с после «C»). Короткие сообщения ничем не отличаются.
7. **Правила.** `AI_RULES`: «Новый поиск — только если клиент… меняет условия: даты, ночи, состав, направление, бюджет, звёзды, питание» — авиакомпании и чартера в списке нет; «Клиент спрашивает о варианте из показанных подборок (по номеру или названию отеля) — отвечай по его номеру… find_hotel_tours ради этого не вызывай» — поэтому «А виндхам гарден есть?» ответили по №1 (Scat). Активный `system.sales` после 0072 — версия 17; последняя миграция ветки — 0072.
8. **Eval** — 158 сценариев при пределе 160 (`ai-eval.spec`).

## Решения автора

1. **Перевозчик по рейсам** (п. 5 задачи; решение координатора за владельца — «Sunday Airlines»). `listAirlines`: у варианта, рейсы группы которого прочитаны и называют одну авиакомпанию (`flightsAirline`), — она, раньше прочитанной моделью и названной в туре; у регулярного рейса (`isRegularOffer`), в названии тура которого авиакомпания есть, — как было, по туру (рейсы регулярного у поставщика бывают подставными, часть 32). Так же `get_offer_details.airline`. «Sunday Airlines» добавлена в `KNOWN_AIRLINES`: рейсы «SUNDAY AIRLINES LLC» — «Sunday Airlines». Перевозчик условия SCAT в `AIRLINES` назван «Sunday Airlines» (ключи `scat`, `sunday` — те же: «скат», «SCAT», «Sunday Airlines» находят и туры «BLOCK: Scat»). Рейсы не прочитаны — по названию тура, как было («Scat»). Модель получает `airline` варианта из того же значения, что строка «✈️» списка, — и в `search_tours`, и в `find_hotel_tours` (новое поле `airline` у вариантов).
2. **Поиск одного отеля с перелётом.** `SearchService.search` берёт условие перелёта у любого поиска AI (`forAi`), в том числе одного отеля (в ключе кэша — как в 34b). Поиск отеля идёт не по дням, календарь туров не читает: с условием — строка на дату и тур (`byTour`, `PARTITION_PRICE=168`: 128 + 32 + 8), каждая строка проверяется по туру (`detailsFit`) — дешёвый вариант на другом рейсе нужный не скрывает.
3. **`find_hotel_tours`: `airline`, `charter_only`** (поздние поля, `lateFields`; описание — «сейчас или раньше в диалоге»). Есть с перелётом на даты клиента — `found` с `flight_asked`. Нет — сразу, одновременно: (а) ближайшие даты этого отеля с этим перелётом — прежние окна месяц после и до (`nearWindows`) с условием; (б) этот отель на даты клиента без условия. Отель на даты есть с другими перелётами — `found_other_flight`: список этого отеля на даты (у вариантов `airline` — «только с Sunday Airlines»), `flight_dates` — до 5 ближайших дат (а) с ценой «от» (как `flight_dates` у `search_tours`), пустой — рядом нет. Нет на даты, есть (а) — `found_other_dates` (список ближайших дат с перелётом, `flight_asked`). Нет ничего — `nothing_found` с `flight_asked` и советом «другие отели этой авиакомпании: `search_tours` с `airline`». **`nearDates({ flight })` не переиспользован** (задание координатора предлагало): у него нет фильтра отеля — он дал бы дешёвую дату любого отеля направления; поиск ближайших дат отеля (окна `find_hotel_tours`) с условием — тот же механизм для одного отеля. Без условия — всё как было (существующие тесты не меняются).
4. **`get_hotel_variants`: `airline`, `charter_only`** (поздние поля). Вариант, о котором спросили, другого перелёта (`fitsFlight` по туру) — `other_flight` без запроса к поставщику: модель вызывает `find_hotel_tours` с этим отелем, датами и перелётом. Того же перелёта — варианты как раньше, но только строки туров условия (`HotelVariantsOptions.flight`, `detailsFit`), условие — в ключе кэша вариантов (`variantsHash` с `flight`; без условия хеш прежний).
5. **«Те же варианты»** (п. 4): `#showList` отмечает `shown_before: true`, когда каждый вариант нового списка (поставщик, отель, дата, ночи, номер, питание, цена) был в текущем списке клиента, а сам список не тот же (`list_unchanged` — как было). Список уходит (номера новые), в `message` — `SHOWN_BEFORE`: сказать прямо, что нашлись те же варианты, и сколько их всего (`flight_asked_found`, иначе число вариантов списка).
6. **Правила.** `AI_RULES` — одна поправка: в условиях нового поиска «авиакомпания или чартер» и «отель показанной подборки с другим перелётом — `find_hotel_tours` с `airline`/`charter_only`» (иначе строка «отвечай по номеру» запрещает поиск отеля). Остальное — текст на сервере: миграция 0073, блок `SALES_NEW_CONDITION` («Новое условие клиента») в конец активного `system.sales` (из АКТИВНОГО текста, только пока в нём нет первой строки блока: повторный прогон ничего не меняет, текст администратора тоже получает блок; на сервере — 18-я версия поверх 17-й). Строку 0072 о чартере и авиакомпании блок не повторяет: чартер и авиакомпания — «по правилу выше».
7. **Обрывок** (п. 6): сообщение текстом из одной-двух букв и знаков препинания («C», «с.», «пр»), кроме коротких ответов («да», «ок», «ok», «не», «no», «ну», «ия», «hi»), — `isFragment`; цифра («2»), «№2», эмодзи («👍»), знак («+»), «?» — не обрывок. После обрывка тишина хода — не меньше 20 с (`FRAGMENT_SILENCE_SECONDS`), в пределах серии (`pace.seriesMaxSeconds`, 40 с). В диалоге: «C», через 12 с — следующее сообщение, срок хода сдвигается на 8 с после него; ответ на «C» отдельно не уходит. Задание очереди ставится на срок обрывка (одно ждущее на диалог): следующее сообщение раньше 12 с после обрывка — ответ не раньше 20 с после обрывка (до 12 с позже обычного); позже 12 с — без задержки (задание приходит раньше срока и откладывается, как прежде).
8. **Eval** — два сценария: ru-141 («эйр астаной подборку отправьте» — `search_tours` в ходе, список отправлен, нет «в прошлой подборке»), ru-142 («А виндхам гарден есть?» после Air Astana — `find_hotel_tours` в ходе, отель назван). Что `find_hotel_tours` получил `airline`, формат сценария проверить не может (нужен новый код нарушения в контракте `EVAL_VIOLATION_CODES`) — это проверяют модульные тесты инструмента. Предел сценариев — 180.

**Запросы и время (Kompas 1,2–5,4 с на запрос):**

| Запрос | Было | Стало |
| --- | --- | --- |
| Отель без условия | 1 (даты) + 1 при пустых датах (окна месяц до и после) | так же |
| Отель с авиакомпанией, есть на даты | — | 1 (строка на дату и тур) |
| Отель с авиакомпанией, на даты нет | — | 1 + 2 одновременно (окна с условием; даты без условия) — тот же круг, + 2–5 с |
| `get_hotel_variants` другого перелёта | — | 0 (ответ без запроса) |

## Global Constraints

1. Полный `pnpm check` не запускается: `pnpm typecheck`, eslint и prettier по изменённым файлам, затронутые файлы тестов по одному (`pnpm exec vitest run <файл>`), тесты с базой — по одному файлу (Mac 8 ГБ), `pnpm build`, `check-files.mjs`.
2. Живые поставщики и модель не используются.
3. Миграция 0073 — только новая версия `system.sales` (схема не меняется, снимок — копия 0072 с новыми `id`/`prevId`); контракт и админка не меняются.

Инструменты применения: `T=/Users/gulbadam/Desktop/Own/untitled\ folder/.superpowers/stage3-wip/plan-tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/34c-new-search-on-new-condition.md`, рабочая папка — корень ветки.

---

### Task 1: Перевозчик по рейсам — в списке, в ответах инструментов и в условии

**Files:**
- Modify: `apps/api/src/ai/airlines.ts` (`KNOWN_AIRLINES`), `apps/api/src/ai/ai-tools.ts` (`listAirlines`, `get_offer_details.airline`), `apps/api/src/search/flight-filter.ts` (`AIRLINES`: «Sunday Airlines»)
- Test: `apps/api/src/ai/airlines.spec.ts`, `apps/api/src/ai/list-facts.spec.ts`, `apps/api/src/ai/ai-list-flights.spec.ts`, `apps/api/src/ai/ai-offer-details-tool.spec.ts`, `apps/api/src/search/flight-filter.spec.ts`

- [ ] **Step 1: Тесты**

#### Правка `apps/api/src/ai/airlines.spec.ts`

Было:

```ts
  it('takes a name the flights of a supplier gave, remembered, and forgets it', () => {
    const tour = 'XX: Город из Бишкека (Sunday Airlines)';
    expect(airlineOf(tour)).toBeUndefined();

    rememberAirlines({ there: [leg('SUNDAY AIRLINES LLC')], back: null });

    expect(airlineOf(tour)).toBe('Sunday Airlines');
    expect(knownAirline('Sun')).toBeUndefined();
    forgetAirlines();
    expect(airlineOf(tour)).toBeUndefined();
  });
```

Стало:

```ts
  it('takes a name the flights of a supplier gave, remembered, and forgets it', () => {
    // Stage 10, part 34c: Sunday Airlines is a known one now — a name of the flights only here.
    const tour = 'XX: Город из Бишкека (Almaty Avia)';
    expect(airlineOf(tour)).toBeUndefined();

    rememberAirlines({ there: [leg('ALMATY AVIA JSC')], back: null });

    expect(airlineOf(tour)).toBe('Almaty Avia');
    expect(knownAirline('Alm')).toBeUndefined();
    forgetAirlines();
    expect(airlineOf(tour)).toBeUndefined();
  });

  it('names the flights of SCAT as the customer reads them: Sunday Airlines (stage 10, part 34c)', () => {
    expect(flightAirline('SUNDAY AIRLINES LLC')).toBe('Sunday Airlines');
    expect(flightAirline('SUNDAY AIRLINES')).toBe('Sunday Airlines');
    expect(airlineOf('XX: Город из Алматы (Sunday Airlines)')).toBe('Sunday Airlines');
  });
```

#### Правка `apps/api/src/ai/list-facts.spec.ts`

Было:

```ts
  it('leaves an unknown airline of the tour to the code: the list shows it all the same', () => {
    const tour =
      'TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Sunday Airlines block';
    expect(airlineNamedIn('Sunday Airlines', [tour])).toBeUndefined();
    expect(airlineOf(tour)).toBe('Sunday Airlines');
  });
```

Стало:

```ts
  it('leaves an unknown airline of the tour to the code: the list shows it all the same', () => {
    // Stage 10, part 34c: Sunday Airlines is a known one now.
    const tour = 'TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Almaty Avia block';
    expect(airlineNamedIn('Almaty Avia', [tour])).toBeUndefined();
    expect(airlineOf(tour)).toBe('Almaty Avia');
  });
```

#### Правка `apps/api/src/search/flight-filter.spec.ts`

Было:

```ts
    const scat = { name: 'SCAT', keys: ['scat', 'sunday'] };
```

Стало:

```ts
    // Stage 10, part 34c: named as its flights are (the list and the model say «Sunday Airlines»).
    const scat = { name: 'Sunday Airlines', keys: ['scat', 'sunday'] };
```

#### Правка `apps/api/src/ai/ai-list-flights.spec.ts`

Было:

```ts
  /** The tools whose contents read `facts` of a list. */
  function factsTools(facts: ListFacts) {
```

Стало:

```ts
  /** The tools whose contents read `facts` of a list; the offers listed as `shownAs` gives them. */
  function factsTools(
    facts: ListFacts,
    shownAs: (offer: OfferSummary, at: number) => ShownOffer = phuket,
  ) {
```

#### Правка `apps/api/src/ai/ai-list-flights.spec.ts`

Было:

```ts
        current: () => Promise.resolve(numbered ? OFFERS.map((one, at) => phuket(one, at)) : []),
```

Стало:

```ts
        current: () => Promise.resolve(numbered ? OFFERS.map((one, at) => shownAs(one, at)) : []),
```

#### Правка `apps/api/src/ai/ai-list-flights.spec.ts`

Было:

```ts
    expect(offers.map((one) => one['airline'])).toEqual([null, null, 'Air Astana']);
    expect(result.list!.text).not.toMatch(/✅|В стоимость входит/u);
  });
});
```

Стало:

```ts
    expect(offers.map((one) => one['airline'])).toEqual([null, null, 'Air Astana']);
    expect(result.list!.text).not.toMatch(/✅|В стоимость входит/u);
  });

  it('names the airline of the flights of a charter whose tour names another: one name in the list and for the model (stage 10, part 34c)', async () => {
    // The dialogue of 26.11: the tour «BLOCK: Scat», the flights VSV of Sunday Airlines.
    const scat = (offer: OfferSummary, at: number): ShownOffer => {
      const one = shownOf(offer, at);
      return { ...one, raw: { ...one.raw, tour: 'VN: Фукуок из Алматы (BLOCK: Scat)' } };
    };
    const sunday: ListFlights = {
      ...DAY,
      offerIds: OFFERS.map((offer) => offer.id),
      flights: {
        there: [{ ...DAY.flights.there![0]!, number: 'VSV 5316', airline: 'SUNDAY AIRLINES' }],
        back: [{ ...DAY.flights.back![0]!, number: 'VSV 5325', airline: 'SUNDAY AIRLINES' }],
      },
    };
    const { tools } = factsTools({ groups: [sunday], items: new Map() }, scat);

    const result = await tools.call('search_tours', HAINAN, CONTEXT);

    const offers = result.output['offers'] as Record<string, unknown>[];
    expect(offers.map((one) => one['airline'])).toEqual([
      'Sunday Airlines',
      'Sunday Airlines',
      'Sunday Airlines',
    ]);
    const lines = result.list!.text.split('\n');
    expect(lines.filter((one) => one.startsWith('✈️'))).toEqual(['✈️ Sunday Airlines']);
    expect(result.list!.text).not.toMatch(/Scat/u);
  });
});
```

#### Правка `apps/api/src/ai/ai-offer-details-tool.spec.ts`

Было:

```ts
    expect('arrival' in result.output).toBe(false);
    expect(result.output['includes']).toContain('о трансфере и страховке уточнит менеджер');
    expect(result.output['includes']).not.toMatch(PROMISED_TRANSFER);
  });
});
```

Стало:

```ts
    expect('arrival' in result.output).toBe(false);
    expect(result.output['includes']).toContain('о трансфере и страховке уточнит менеджер');
    expect(result.output['includes']).not.toMatch(PROMISED_TRANSFER);
  });
});

describe('the airline of the offer by its flights (stage 10, part 34c)', () => {
  it('names the airline of the flights of a charter whose tour names another, as the list does', async () => {
    // The dialogue of 26.11: the tour «BLOCK: Scat», the flights VSV of Sunday Airlines.
    const scat = { ...OFFER, raw: { ...OFFER.raw, tour: 'VN: Фукуок из Алматы (BLOCK: Scat)' } };
    const sunday: OfferContentsResponse = {
      ...BLOCK,
      there: BLOCK.there!.map((leg) => ({ ...leg, number: 'VSV5316', airline: 'SUNDAY AIRLINES' })),
    };

    const charter = await details(toolsWith({ status: 'none' }, scat, undefined, sunday).tools);
    // A scheduled flight keeps the airline its tour names: its flights may be the supplier's stand-ins.
    const regular = await details(toolsWith({ status: 'none' }, OFFER, undefined, sunday).tools);

    expect(charter.output['airline']).toBe('Sunday Airlines');
    expect(regular.output['airline']).toBe('Flydubai');
  });
});
```

Применение: `node $T/apply-edits.mjs $P 1 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
for f in apps/api/src/ai/airlines.spec.ts apps/api/src/search/flight-filter.spec.ts apps/api/src/ai/ai-list-flights.spec.ts apps/api/src/ai/ai-offer-details-tool.spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Tests |FAIL" | head -4; done
```

Expected: падают новые проверки (`Sunday Airlines Llc`, `SCAT`, `Scat`).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/airlines.ts`

Было:

```ts
  'SCAT',
  'Qazaq Air',
```

Стало:

```ts
  'SCAT',
  // Stage 10, part 34c: the flights VSV of the tours «BLOCK: Scat» (the dialogue of 26.11).
  'Sunday Airlines',
  'Qazaq Air',
```

#### Правка `apps/api/src/search/flight-filter.ts`

Было:

```ts
 * «эйрастаной»). SCAT flies its charters as Sunday Airlines (the dialogue of 26.11: the tour «BLOCK:
 * Scat», the flights VSV of Sunday Airlines): one carrier for the customer.
 */
```

Стало:

```ts
 * «эйрастаной»). SCAT flies its charters as Sunday Airlines (the dialogue of 26.11: the tour «BLOCK:
 * Scat», the flights VSV of Sunday Airlines): one carrier for the customer, named as its flights are
 * (stage 10, part 34c: the list and the model say «Sunday Airlines»).
 */
```

#### Правка `apps/api/src/search/flight-filter.ts`

Было:

```ts
  { name: 'SCAT', keys: ['scat', 'sunday'], stems: ['скат', 'санди', 'сандей', 'сандэй'] },
```

Стало:

```ts
  {
    name: 'Sunday Airlines',
    keys: ['scat', 'sunday'],
    stems: ['скат', 'санди', 'сандей', 'сандэй'],
  },
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
/**
 * The airline each offer of a list has in it (stage 10, part 32a): the model's, checked
 * (`chosen`), else — its tour naming none (airlineOf) — the one airline of the flights of its group
 * read (stage 10, part 24); their names are remembered for the tours that name an airline in
 * brackets without a tag (airlines.ts).
 */
```

Стало:

```ts
/**
 * The airline each offer of a list has in it (stage 10, part 32a): the model's, checked
 * (`chosen`), else — its tour naming none (airlineOf) — the one airline of the flights of its group
 * read (stage 10, part 24); their names are remembered for the tours that name an airline in
 * brackets without a tag (airlines.ts). Stage 10, part 34c (the dialogue of 26.11: the list said
 * «Scat» of the tour «BLOCK: Scat», the model «Sunday Airlines» of its flights VSV): the airline of
 * the flights read first; of a scheduled flight whose tour names one — its tour's, as before (its
 * flights may be the supplier's stand-ins, part 32).
 */
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    const group = flightsOf.get(offer.id);
    const byFlights =
      group === undefined || airlineOf(readOfferRaw(offer.raw).tour) !== undefined
        ? undefined
        : flightsAirline(group.flights);
    const airline = chosen(offer) ?? byFlights;
```

Стало:

```ts
    const group = flightsOf.get(offer.id);
    const tourNames = airlineOf(readOfferRaw(offer.raw).tour) !== undefined;
    const byFlights =
      group === undefined || (tourNames && isRegularOffer(offer.raw))
        ? undefined
        : flightsAirline(group.flights);
    const airline = byFlights ?? chosen(offer);
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
            flight: text(raw.flight, FLIGHT_FOR_AI),
            airline: airlineOf(raw.tour) ?? null,
```

Стало:

```ts
            flight: text(raw.flight, FLIGHT_FOR_AI),
            // By its flights, as the list (stage 10, part 34c: listAirlines); a scheduled flight
            // whose tour names one — its tour's.
            airline:
              (isRegularOffer(offer.raw) && airlineOf(raw.tour) !== undefined
                ? undefined
                : flightsAirline(contents)) ??
              airlineOf(raw.tour) ??
              null,
```

Применение: `node $T/apply-edits.mjs $P 1 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in apps/api/src/ai/airlines.spec.ts apps/api/src/search/flight-filter.spec.ts apps/api/src/ai/ai-list-flights.spec.ts apps/api/src/ai/ai-offer-details-tool.spec.ts apps/api/src/ai/offer-list.spec.ts apps/api/src/ai/list-facts.spec.ts apps/api/src/ai/ai-model-picks.spec.ts apps/api/src/ai/ai-flight-condition.spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Tests |FAIL" | head -4; done
```

Expected: `types-ok`; проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec eslint && echo eslint-ok
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec prettier --check
git add -A apps/api
git commit -m "feat(ai): the airline of a charter by its flights read - one name in the list, the details and the condition (Sunday Airlines of the tours «BLOCK: Scat»)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---

### Task 2: Поиск одного отеля и варианты отеля — с перелётом, который спросил клиент

**Files:**
- Modify: `apps/api/src/search/search.service.ts` (условие перелёта у поиска AI одного отеля), `apps/api/src/search/hotel-variants.ts` (`HotelVariantsOptions.flight`, `variantsHash`)
- Test: `apps/api/test/search-charters.int-spec.ts`, `apps/api/src/search/hotel-variants.spec.ts`

- [ ] **Step 1: Тесты**

#### Правка `apps/api/test/search-charters.int-spec.ts`

Было:

```ts
    expect(asked[0]!.params).toMatchObject({ TOURS: '11', PARTITION_PRICE: '128' });
    expect(near?.rows.map((row) => row.price)).toEqual([1_200]);
  });
});
```

Стало:

```ts
    expect(asked[0]!.params).toMatchObject({ TOURS: '11', PARTITION_PRICE: '128' });
    expect(near?.rows.map((row) => row.price)).toEqual([1_200]);
  });

  it('asks one hotel a row a date and tour with the airline asked, and keeps its offer of that airline only (stage 10, part 34c)', async () => {
    // The dialogue of 26.11: «А виндхам гарден есть?» after Air Astana — Kompas gave the hotel's
    // cheapest row of a date only, on another flight.
    const query = queryOn(92, 1);
    kompasFake.reply('SearchTour_PRICES', (params) =>
      pricesAnswer(params, [
        REGULAR[0]!,
        ...(params['PARTITION_PRICE'] === '168' ? [charterOf(params)] : []),
      ]),
    );
    const found = await search(query, {
      forAi: true,
      pageSize: 5,
      hotel: {
        key: `${ids.kompas}:1001`,
        at: [{ supplierId: ids.kompas, hotelExternalId: '1001' }],
      },
      airline: 'эйр астана',
    });

    const asked = priceRequests();
    expect(asked.length).toBeGreaterThan(0);
    expect(
      asked.every(
        (one) => one.params['HOTELS'] === '1001' && one.params['PARTITION_PRICE'] === '168',
      ),
    ).toBe(true);
    expect(found.offers.map((offer) => [offer.hotel, offer.price])).toEqual([
      ['Kompas Five', 1_200],
    ]);
    expect(searchDone()).toMatchObject({ flight: ['airline', 'airastana'] });
  });
});
```

#### Правка `apps/api/src/search/hotel-variants.spec.ts`

Было:

```ts
import { describe, expect, it } from 'vitest';
import { HotelVariants, uniqueVariants, variantsHash, variantsQuery } from './hotel-variants.js';
```

Стало:

```ts
import { describe, expect, it } from 'vitest';
import type { SupplierOffer } from '../suppliers/travel-supplier.js';
import { HotelVariants, uniqueVariants, variantsHash, variantsQuery } from './hotel-variants.js';
```

#### Правка `apps/api/src/search/hotel-variants.spec.ts`

Было:

```ts
describe('the variants of a hotel (stage 6, part 5e)', () => {
```

Стало:

```ts
describe('the variants of a hotel (stage 6, part 5e)', () => {
  it('keeps the variants of the flight asked only, under a key of their own (stage 10, part 34c)', async () => {
    const saved: { queryHash: string; offers: OfferRecord[] }[] = [];
    const store = {
      findReusable: () => Promise.resolve(undefined),
      save: (input: { queryHash: string; offers: OfferRecord[] }) => {
        saved.push(input);
        return Promise.resolve({ id: `s${saved.length}`, query: {} });
      },
    } as unknown as SearchStore;
    const row = (room: string, price: number, tour: string): SupplierOffer => ({
      externalId: `0x${room}-${price}`,
      hotelExternalId: KEY.hotelExternalId,
      hotelName: 'Wyndham Garden Grandworld Phu Quoc',
      resortExternalId: '7',
      resortName: 'Фукуок',
      category: '****',
      room,
      meal: 'BB',
      checkIn: KEY.checkIn,
      nights: 7,
      price,
      currency: 'USD',
      hotelAvailability: 'yes',
      flightThere: 'yes',
      flightBack: 'yes',
      stopSale: false,
      request: {},
      details: { tour },
    });
    const adapter = {
      capabilities: new Set(['hotelVariants']),
      listHotelVariants: () =>
        Promise.resolve({
          items: [
            row('DELUXE', 2_569, 'VN: Фукуок из Алматы (BLOCK: Scat)'),
            row('DELUXE', 2_890, 'VN: Фукуок из Алматы (BLOCK: Air Astana)'),
            row('SUITE', 3_400, 'VN: Фукуок из Алматы (BLOCK: Air Astana)'),
          ],
        }),
    };
    const variants = new HotelVariants(
      store,
      {
        findById: () =>
          Promise.resolve({ id: KEY.supplierId, code: 'kompas', name: 'Kompas', enabled: true }),
        adapterFor: () => adapter,
      } as never,
      { get: (key: string) => Promise.resolve(key === 'search.cacheMinutes' ? 5 : {}) } as never,
      { info: () => undefined },
      5_000,
      { linksFor: () => Promise.resolve(new Map()) },
    );
    const offer = {
      id: 'o-1',
      supplierId: KEY.supplierId,
      supplierCode: 'kompas',
      hotelExternalId: KEY.hotelExternalId,
      hotelKey: null,
      externalOfferId: '0x1',
      checkIn: KEY.checkIn,
      nights: KEY.nights,
      adults: KEY.adults,
      childrenAges: KEY.childrenAges,
      price: 2_569,
      currency: 'USD',
      request: {},
    } as unknown as StoredOffer;
    const parent = { query: { departure: 'Алматы', country: 'Вьетнам' } } as never;

    await variants.storedVariants(offer, parent);
    await variants.storedVariants(offer, parent, {
      flight: { charter: false, airline: { name: 'Air Astana', keys: ['airastana'] } },
    });

    expect(saved.map((one) => one.offers.map((record) => [record.room, record.price]))).toEqual([
      [
        ['DELUXE', 2_569],
        ['SUITE', 3_400],
      ],
      [
        ['DELUXE', 2_890],
        ['SUITE', 3_400],
      ],
    ]);
    expect(saved[1]!.queryHash).not.toBe(saved[0]!.queryHash);
    expect(variantsHash({ ...KEY, flight: [] })).toBe(variantsHash(KEY));
  });

```

Применение: `node $T/apply-edits.mjs $P 2 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/src/search/hotel-variants.spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4
pnpm exec vitest run apps/api/test/search-charters.int-spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4
```

Expected: `hotel-variants.spec` — 1 падает (строка Scat в вариантах Air Astana); `search-charters` — 1 падает (`PARTITION_PRICE` 160, нет Kompas Five на 1 200).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
  /**
   * The airline the customer named (stage 10, part 34b: `search_tours.airline`, airlineAsked): the
   * tours whose name names it, their scheduled flights too.
   */
  airline?: string | null;
```

Стало:

```ts
  /**
   * The airline the customer named (stage 10, part 34b: `search_tours.airline`, airlineAsked): the
   * tours whose name names it, their scheduled flights too. Stage 10, part 34c: the AI's search of
   * one hotel too (`find_hotel_tours`) — a row a date and tour, each checked by its tour.
   */
  airline?: string | null;
```

#### Правка `apps/api/src/search/search.service.ts`

Было:

```ts
    // The flight the customer asked for (stage 10, part 34b): a key of its own.
    const flight = agencyAsked
      ? flightAskOf(options.charterOnly === true, options.airline)
      : undefined;
```

Стало:

```ts
    // The flight the customer asked for (stage 10, part 34b): a key of its own. Of the AI's search
    // of one hotel too (part 34c: «а Wyndham Garden есть?» after Air Astana — the hotel of that
    // airline, a row a date and tour, not its cheapest row of another flight).
    const flight =
      options.forAi === true
        ? flightAskOf(options.charterOnly === true, options.airline)
        : undefined;
```

#### Правка `apps/api/src/search/hotel-variants.ts`

Было:

```ts
import type { SupplierOffer } from '../suppliers/travel-supplier.js';
import { normalizeName } from './search-plan.js';
```

Стало:

```ts
import type { SupplierOffer } from '../suppliers/travel-supplier.js';
import { detailsFit, type FlightAsk, flightKey } from './flight-filter.js';
import { normalizeName } from './search-plan.js';
```

#### Правка `apps/api/src/search/hotel-variants.ts`

Было:

```ts
  conversationId?: string;
}

/** The key of the variants of a hotel: one search per supplier, hotel, date, nights and party. */
```

Стало:

```ts
  conversationId?: string;
  /**
   * The flight the customer asked for (stage 10, part 34c: `get_hotel_variants.airline`): only the
   * rows of its tours (detailsFit), under a key of their own.
   */
  flight?: FlightAsk;
}

/** The key of the variants of a hotel: one search per supplier, hotel, date, nights and party. */
```

#### Правка `apps/api/src/search/hotel-variants.ts`

Было:

```ts
  childrenAges: readonly number[];
}

/**
 * What the variants came to:
```

Стало:

```ts
  childrenAges: readonly number[];
  /** The flight asked (flightKey; stage 10, part 34c); none — the key as before. */
  flight?: readonly string[];
}

/**
 * What the variants came to:
```

#### Правка `apps/api/src/search/hotel-variants.ts`

Было:

```ts
    [...key.childrenAges].sort((a, b) => a - b),
  ]);
```

Стало:

```ts
    [...key.childrenAges].sort((a, b) => a - b),
    // The flight asked (stage 10, part 34c); none — the hash of before.
    ...(key.flight === undefined || key.flight.length === 0 ? [] : [['flight', ...key.flight]]),
  ]);
```

#### Правка `apps/api/src/search/hotel-variants.ts`

Было:

```ts
      childrenAges: offer.childrenAges,
    });
    const cacheMinutes = await this.settings.get('search.cacheMinutes');
```

Стало:

```ts
      childrenAges: offer.childrenAges,
      ...(options.flight === undefined ? {} : { flight: flightKey(options.flight) }),
    });
    const cacheMinutes = await this.settings.get('search.cacheMinutes');
```

#### Правка `apps/api/src/search/hotel-variants.ts`

Было:

```ts
      if (row.hotelExternalId !== offer.hotelExternalId) continue;
```

Стало:

```ts
      if (row.hotelExternalId !== offer.hotelExternalId) continue;
      // The flight asked (stage 10, part 34c): a row of another tour is no variant of it.
      if (options.flight !== undefined && !detailsFit(row.details, options.flight)) continue;
```

Применение: `node $T/apply-edits.mjs $P 2 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
pnpm exec vitest run apps/api/src/search 2>&1 | grep -E "Test Files |Tests |FAIL" | head -6
for f in search-charters search; do echo "== $f"; pnpm exec vitest run apps/api/test/$f.int-spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4; done
```

Expected: `types-ok`; проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec eslint && echo eslint-ok
git diff --name-only HEAD -- '*.ts' | xargs pnpm exec prettier --check
git add -A apps/api
git commit -m "feat(search): the AI's search of one hotel and the variants of a hotel take the flight asked - a row a date and tour, the rows of that flight only

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---

### Task 3: `find_hotel_tours` и `get_hotel_variants` с авиакомпанией, «те же варианты», правило нового поиска

**Files:**
- Modify: `apps/api/src/ai/ai-tools.ts` (поля `airline`, `charter_only` у `find_hotel_tours` и `get_hotel_variants`, `found_other_flight`, `flight_dates`, `other_flight`, `shown_before`), `apps/api/src/ai/ai-context.ts` (одна поправка `AI_RULES`)
- Create: `apps/api/src/ai/ai-new-condition.spec.ts`
- Test: `apps/api/src/ai/ai-hotel-variants-tool.spec.ts`, `apps/api/src/ai/settings-in-texts.spec.ts` (хеш правил)

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/ai/ai-new-condition.spec.ts`:

```ts
import {
  type OfferSummary,
  type SearchQuery,
  type SearchResponse,
  type SearchSupplierStatus,
  type SettingKey,
  settingDefinition,
} from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import type { HotelCandidate } from '../search/hotel-finder.js';
import { addDays, dateIn, SEARCH_TIME_ZONE } from '../search/search-plan.js';
import { type StoredOffer, toOfferSummary } from '../search/search-store.js';
import type { AiSearchResults, SearchOptions } from '../search/search.service.js';
import { formatMoney } from './ai-format.js';
import { AiTools } from './ai-tools.js';
import { currentPlaced, findPlaced, placeOffers, type ShownOffer } from './conversation-offers.js';

/*
 * A new search on a new condition (stage 10, part 34c — the dialogue of 26.11, Phu Quoc from Almaty:
 * «А виндхам гарден есть?» after Air Astana was answered by №1 of another flight; «эйр астаной
 * подборку отправьте» — «в прошлой подборке были №4 и №5»): find_hotel_tours takes the airline,
 * tells the hotel only of another flight and the near dates of the one asked; a list of the
 * variants shown before says so.
 */

const unused = () => Promise.reject(new Error('not used by this test'));
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
const CONTEXT = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12' };
const TODAY = dateIn(SEARCH_TIME_ZONE, new Date());
const KOMPAS = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01';
const SCAT = 'VN: Фукуок из Алматы (BLOCK: Scat)';
const AIR_ASTANA = 'VN: Фукуок из Алматы (BLOCK: Air Astana)';
const STATUS: SearchSupplierStatus = {
  supplier: 'kompas',
  name: 'Kompas',
  outcome: 'ok',
  requests: 1,
  offers: 1,
  narrowed: false,
  error: null,
  busy: false,
  skipReason: null,
};

const GARDEN: HotelCandidate = {
  key: `${KOMPAS}:7101`,
  name: 'Wyndham Garden Grandworld Phu Quoc',
  stars: '5*',
  resort: 'Фукуок',
  country: 'Вьетнам',
  at: [{ supplierId: KOMPAS, hotelExternalId: '7101' }],
  exact: true,
};

let made = 0;
/** An offer of the hotel on `checkIn` at `price` on `tour`, of the search `searchId`. */
const offerOn = (searchId: string, checkIn: string, price: number, tour: string): StoredOffer => {
  made += 1;
  return {
    id: `019244c8-9f2e-7f1a-8a5b-${String(made).padStart(12, '0')}`,
    searchId,
    rank: made,
    supplierId: KOMPAS,
    supplierCode: 'kompas',
    externalOfferId: `0x${made}`,
    request: {},
    hotelExternalId: '7101',
    hotelName: GARDEN.name,
    resortExternalId: '90',
    resortName: 'Фукуок',
    stars: 5,
    category: '5*',
    room: 'Deluxe',
    meal: 'BB',
    checkIn,
    nights: 7,
    adults: 2,
    childrenAges: [],
    price,
    currency: 'USD',
    priceKgs: null,
    fxRate: null,
    hotelAvailability: 'yes',
    flightThere: 'yes',
    flightBack: 'yes',
    instantConfirmation: null,
    raw: { tour },
    hotelKey: null,
    createdAt: new Date(),
  };
};

/** What the hotel has: of the flight asked on the customer's dates, of any on them, of the flight near. */
interface HotelSupply {
  flightOnDates: boolean;
  otherOnDates: boolean;
  flightNear: boolean;
}

/** The tools over a finder of Wyndham Garden and a search of it as `supply` says; the searches asked. */
function hotelWorld(supply: HotelSupply) {
  const searches: { query: SearchQuery; options: SearchOptions }[] = [];
  const offers = new Map<string, StoredOffer>();
  const shown: (StoredOffer & { number: number; shownAt: Date })[] = [];
  let showings = 0;
  const placed = (): ShownOffer[] => placeOffers(shown);
  const search = {
    search: (query: SearchQuery, options: SearchOptions = {}): Promise<SearchResponse> => {
      searches.push({ query, options });
      const searchId = `search-${searches.length}`;
      const windows = options.hotel?.windows;
      const flight = options.airline !== undefined || options.charterOnly === true;
      const rows =
        windows !== undefined
          ? supply.flightNear && flight
            ? [
                offerOn(searchId, windows[0]!.from, 2_710, AIR_ASTANA),
                offerOn(searchId, addDays(windows[0]!.from, 7), 2_650, AIR_ASTANA),
              ]
            : []
          : flight
            ? supply.flightOnDates
              ? [offerOn(searchId, query.checkIn.from, 2_890, AIR_ASTANA)]
              : []
            : supply.otherOnDates
              ? [offerOn(searchId, query.checkIn.from, 2_569, SCAT)]
              : [];
      for (const row of rows) offers.set(row.id, row);
      return Promise.resolve({
        kind: 'results',
        searchId,
        partial: false,
        cached: false,
        searchedAt: new Date().toISOString(),
        suppliers: [{ ...STATUS, offers: rows.length }],
        total: rows.length,
        offers: rows.map((row) => toOfferSummary(row, null, null)),
      });
    },
    departuresTo: () => Promise.resolve(['Алматы']),
  };
  const tools = new AiTools(
    search,
    { options: unused },
    {
      number: (_c, ids) => {
        const shownAt = new Date((showings += 1));
        for (const id of ids) {
          if (shown.some((one) => one.id === id)) continue;
          shown.push({ ...offers.get(id)!, number: shown.length + 1, shownAt });
        }
        return Promise.resolve(
          new Map(shown.map((one) => [one.id, one.number] as [string, number])),
        );
      },
      find: (_c, label, list) => Promise.resolve(findPlaced(placed(), label, list ?? null)),
      current: () => Promise.resolve(currentPlaced(placed())),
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
    { find: () => Promise.resolve([GARDEN]) },
  );
  return { tools, searches };
}

const CHECK_IN = { from: addDays(TODAY, 44), to: addDays(TODAY, 44) };
const askHotel = (tools: AiTools, extra: Record<string, unknown> = {}) =>
  tools.call(
    'find_hotel_tours',
    JSON.stringify({
      hotel: 'Wyndham Garden',
      country: 'Вьетнам',
      resort: null,
      departure: 'Алматы',
      check_in_from: CHECK_IN.from,
      check_in_to: CHECK_IN.to,
      nights_from: 7,
      nights_to: 7,
      adults: 2,
      children_ages: [],
      ...extra,
    }),
    CONTEXT,
  );
const kindOf = (one: { options: SearchOptions }) => [
  one.options.hotel?.windows === undefined ? 'dates' : 'near',
  one.options.airline ?? null,
];

describe('find_hotel_tours with the airline asked (stage 10, part 34c)', () => {
  it('searches the hotel of that airline and tells its price: the airline of each offer as the list has it', async () => {
    const { tools, searches } = hotelWorld({
      flightOnDates: true,
      otherOnDates: true,
      flightNear: true,
    });

    const result = await askHotel(tools, { airline: 'Air Astana', charter_only: null });

    expect(searches.map(kindOf)).toEqual([['dates', 'Air Astana']]);
    expect(searches[0]!.options).toMatchObject({ forAi: true, hotel: { key: GARDEN.key } });
    expect(result.output).toMatchObject({
      status: 'found',
      flight_asked: 'Air Astana',
      customer_gets_list: true,
    });
    const offers = result.output['offers'] as Record<string, unknown>[];
    expect(offers.map((one) => [one['price'], one['airline']])).toEqual([
      [formatMoney(2_890, 'USD'), 'Air Astana'],
    ]);
  });

  it('tells the hotel only of another airline on the dates: its list, and the near dates of the airline asked', async () => {
    const { tools, searches } = hotelWorld({
      flightOnDates: false,
      otherOnDates: true,
      flightNear: true,
    });

    const result = await askHotel(tools, { airline: 'Air Astana', charter_only: null });

    // The customer's dates of the airline, then at once its near dates and the dates of any flight.
    expect(searches.map(kindOf)).toEqual([
      ['dates', 'Air Astana'],
      ['near', 'Air Astana'],
      ['dates', null],
    ]);
    expect(result.output).toMatchObject({
      status: 'found_other_flight',
      flight_asked: 'Air Astana',
      customer_gets_list: true,
      flight_dates: [
        {
          check_in: addDays(CHECK_IN.from, 1),
          nights: 7,
          return_date: addDays(CHECK_IN.from, 8),
          price_from: formatMoney(2_710, 'USD'),
        },
        {
          check_in: addDays(CHECK_IN.from, 8),
          nights: 7,
          return_date: addDays(CHECK_IN.from, 15),
          price_from: formatMoney(2_650, 'USD'),
        },
      ],
    });
    const offers = result.output['offers'] as Record<string, unknown>[];
    expect(offers.map((one) => [one['check_in'], one['airline']])).toEqual([
      [CHECK_IN.from, 'Scat'],
    ]);
    expect(String(result.output['message'])).toContain('только с');
    expect(String(result.output['message'])).toContain('search_tours с airline');
    expect(result.list).toMatchObject({ kind: 'hotel_dates', count: 1 });
  });

  it('lists the near dates of the airline asked when the hotel has none on the dates at all', async () => {
    const { tools } = hotelWorld({ flightOnDates: false, otherOnDates: false, flightNear: true });

    const result = await askHotel(tools, { airline: 'эйр астана', charter_only: null });

    expect(result.output).toMatchObject({
      status: 'found_other_dates',
      flight_asked: 'Air Astana',
      customer_gets_list: true,
    });
    expect(result.output['flight_dates']).toBeUndefined();
    expect(result.list).toMatchObject({ kind: 'hotel_dates', count: 2 });
  });

  it('says nothing of the hotel is near with the airline, and offers the other hotels of that airline', async () => {
    const { tools } = hotelWorld({ flightOnDates: false, otherOnDates: false, flightNear: false });

    const result = await askHotel(tools, { airline: 'Air Astana', charter_only: null });

    expect(result.output).toMatchObject({ status: 'nothing_found', flight_asked: 'Air Astana' });
    expect(String(result.output['message'])).toContain('search_tours с airline');
    expect(result.list).toBeUndefined();
  });

  it('reads an input of before without the flight: one search of the dates, nothing of a flight', async () => {
    const { tools, searches } = hotelWorld({
      flightOnDates: false,
      otherOnDates: true,
      flightNear: false,
    });

    const result = await askHotel(tools);

    expect(searches.map(kindOf)).toEqual([['dates', null]]);
    expect(searches[0]!.options).not.toHaveProperty('charterOnly');
    expect(result.output).toMatchObject({ status: 'found' });
    expect(result.output).not.toHaveProperty('flight_asked');
  });
});

/** The next year: the dates of the tests never pass. */
const Y = new Date().getFullYear() + 1;
const summary = (id: string, hotel: string, price: number): OfferSummary => ({
  id: `019244c8-9f2e-7f1a-8a5b-6d6a5e2c${id}`,
  supplier: 'kompas',
  hotel,
  resort: 'Фукуок',
  stars: 5,
  category: '5*',
  room: 'Deluxe',
  meal: 'BB',
  checkIn: `${Y}-01-09`,
  nights: 7,
  adults: 2,
  childrenAges: [],
  price,
  currency: 'USD',
  priceKgs: null,
  kgsRate: null,
  hotelAvailability: 'yes',
  flightThere: 'yes',
  flightBack: 'yes',
  instantConfirmation: null,
  hotelLink: null,
  tourLink: null,
});
/** An offer as the conversation holds it: of the list `list`, at `index`. */
const shownAs = (offer: OfferSummary, list: number, index: number, tour: string): ShownOffer => ({
  id: offer.id,
  searchId: `019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f0${list}`,
  rank: index,
  supplierId: KOMPAS,
  supplierCode: 'kompas',
  externalOfferId: `0x${offer.id.slice(-4)}`,
  request: {},
  hotelExternalId: offer.hotel,
  hotelName: offer.hotel,
  resortExternalId: '90',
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
  priceKgs: null,
  fxRate: null,
  hotelAvailability: 'yes',
  flightThere: 'yes',
  flightBack: 'yes',
  instantConfirmation: null,
  raw: { tour },
  hotelKey: null,
  createdAt: new Date('2026-11-26T05:36:00.000Z'),
  number: (list - 1) * 5 + index,
  list,
  index,
  current: true,
});

/** The first list of the dialogue: №1–3 on Scat, №4–5 on Air Astana. */
const FIRST = [
  summary('7a01', 'Wyndham Garden Grandworld Phu Quoc', 2_149),
  summary('7a02', 'Sol by Melia Phu Quoc', 2_310),
  summary('7a03', 'Seashells Phu Quoc', 2_480),
  summary('7a04', 'Novotel Phu Quoc Resort', 3_045),
  summary('7a05', 'Pullman Phu Quoc Beach Resort', 3_210),
];
const BEFORE = FIRST.map((offer, at) => shownAs(offer, 1, at + 1, at < 3 ? SCAT : AIR_ASTANA));

/** search_tours over a search finding `found`; the current list is BEFORE until it numbers. */
function listWorld(found: readonly OfferSummary[]) {
  let numbered = false;
  const results: AiSearchResults = {
    kind: 'results',
    searchId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f02',
    partial: false,
    cached: false,
    searchedAt: '2026-11-26T05:38:00.000Z',
    suppliers: [STATUS],
    total: found.length,
    offers: [...found],
  };
  return new AiTools(
    {
      search: () => Promise.resolve(results),
      departuresTo: () => Promise.resolve(['Алматы']),
      datePrices: () => Promise.resolve([]),
      emptyLook: () => Promise.resolve({ noSeats: [], nearest: [] }),
      nearDates: () => Promise.resolve({ rows: [], requests: 1 }),
    },
    { options: unused },
    {
      number: (_id, ids) => {
        numbered = true;
        return Promise.resolve(new Map(ids.map((id, index) => [id, index + 6])));
      },
      find: unused,
      current: () =>
        Promise.resolve(
          numbered ? found.map((offer, at) => shownAs(offer, 2, at + 1, AIR_ASTANA)) : BEFORE,
        ),
    },
    settings,
    { create: unused },
    { active: unused },
  );
}
const PHU_QUOC = {
  departure: 'Алматы',
  country: 'Вьетнам',
  resorts: [],
  check_in_from: `${Y}-01-09`,
  check_in_to: `${Y}-01-09`,
  nights_from: 7,
  nights_to: 7,
  adults: 2,
  children_ages: [],
  meals: [],
  stars: [],
  budget_max: null,
  budget_currency: null,
  destination: 'Фукуок',
  direction: null,
  new_year: false,
  cheaper: false,
  rooms: null,
  return_date: null,
  must_include: null,
  occasion: null,
  charter_only: null,
  airline: 'Air Astana',
};

describe('a new list of the variants shown before (stage 10, part 34c)', () => {
  it('tells the model every variant was shown before, and the list goes with its new numbers', async () => {
    const again = [
      { ...FIRST[3]!, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7b01' },
      { ...FIRST[4]!, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7b02' },
    ];

    const result = await listWorld(again).call('search_tours', JSON.stringify(PHU_QUOC), CONTEXT);

    expect(result.output).toMatchObject({ shown_before: true, customer_gets_list: true });
    expect(result.output).not.toHaveProperty('list_unchanged');
    expect(String(result.output['message'])).toContain('те же варианты');
    expect(result.list).toBeDefined();
  });

  it('tells nothing of it when a variant of the list is new', async () => {
    const mixed = [
      { ...FIRST[3]!, id: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7b01' },
      summary('7b03', 'Vinpearl Resort & Spa Phu Quoc', 2_381),
    ];

    const result = await listWorld(mixed).call('search_tours', JSON.stringify(PHU_QUOC), CONTEXT);

    expect(result.output).not.toHaveProperty('shown_before');
    expect(String(result.output['message'])).not.toContain('те же варианты');
  });
});
```

#### Правка `apps/api/src/ai/ai-hotel-variants-tool.spec.ts`

Было:

```ts
describe('the tool get_hotel_variants (stage 6, part 5e)', () => {
```

Стало:

```ts
describe('get_hotel_variants with the flight asked (stage 10, part 34c)', () => {
  const flightOf = (airline: string) =>
    JSON.stringify({ offer: '№1', list: null, charter_only: null, airline });

  it('asks nothing of an offer of another flight: find_hotel_tours finds the hotel of the one asked', async () => {
    const asked: Record<string, unknown>[] = [];
    const scat = { ...OFFER, raw: { tour: 'VN: Фукуок из Алматы (BLOCK: Scat)' } } as typeof OFFER;

    const result = await toolsWith(FOUND, asked, scat).call(
      'get_hotel_variants',
      flightOf('Air Astana'),
      CONTEXT,
    );

    expect(asked).toEqual([]);
    expect(result.output).toMatchObject({
      status: 'other_flight',
      flight_asked: 'Air Astana',
      offer_airline: 'Scat',
    });
    expect(String(result.output['message'])).toContain('find_hotel_tours');
    expect(result.list).toBeUndefined();
  });

  it('asks the variants of the flight asked of an offer of that flight', async () => {
    const asked: Record<string, unknown>[] = [];
    const astana = {
      ...OFFER,
      raw: { tour: 'VN: Фукуок из Алматы (BLOCK: Air Astana)' },
    } as typeof OFFER;

    const result = await toolsWith(FOUND, asked, astana).call(
      'get_hotel_variants',
      flightOf('эйр астана'),
      CONTEXT,
    );

    expect(asked).toEqual([
      {
        offerId: OFFER.id,
        conversationId: CONTEXT.conversationId,
        flight: { charter: false, airline: { name: 'Air Astana', keys: ['airastana'] } },
      },
    ]);
    expect(result.output).toMatchObject({ status: 'found' });
  });
});

describe('the tool get_hotel_variants (stage 6, part 5e)', () => {
```

Применение: `node $T/apply-step.mjs $P 3 1 .` и `node $T/apply-edits.mjs $P 3 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
for f in apps/api/src/ai/ai-new-condition.spec.ts apps/api/src/ai/ai-hotel-variants-tool.spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Tests |FAIL" | head -4; done
```

Expected: падают новые тесты (нет `flight_asked`, `found_other_flight`, `other_flight`, `shown_before`; `airline` у `find_hotel_tours` — поле не из схемы).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
import { type FlightAsk, flightAskOf } from '../search/flight-filter.js';
```

Стало:

```ts
import { type FlightAsk, fitsFlight, flightAskOf, flightName } from '../search/flight-filter.js';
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
 * The flight the customer asked for of one hotel (stage 10, part 34c: «а Wyndham Garden есть?» after
 * Air Astana), as search_tours takes it: `find_hotel_tours`, `get_hotel_variants`.
 */
const HotelCharterOnly = z
  .boolean()
  .nullable()
  .describe(
    'Клиент просит этот отель именно чартерным рейсом (сейчас или раньше в диалоге): true; иначе null',
  );
const HotelAirline = z
  .string()
  .max(40)
  .nullable()
  .describe(
    'Авиакомпания, которую клиент назвал сейчас или раньше в диалоге («а Wyndham Garden есть?» после «эйр астаной»), латиницей, как в названиях туров (Air Astana, Sunday Airlines): только варианты этого отеля с ней; не называл — null',
  );

/** The hotel the customer names, and the dates and the party of the search (stage 9, part 1). */
const HotelToursInput = z.object({
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  children_ages: z.array(z.int().min(0).max(SEARCH_MAX_CHILD_AGE)).max(SEARCH_MAX_CHILDREN),
});

/** The days before and after the customer's dates `find_hotel_tours` looks at when they have none. */
```

Стало:

```ts
  children_ages: z.array(z.int().min(0).max(SEARCH_MAX_CHILD_AGE)).max(SEARCH_MAX_CHILDREN),
  // Stage 10, part 34c: last, the cache of the prompt resets once; late fields (lateFields).
  charter_only: HotelCharterOnly,
  airline: HotelAirline,
});

/** The days before and after the customer's dates `find_hotel_tours` looks at when they have none. */
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
const HotelVariantsInput = z.object({
  offer: OfferLabel,
  list: OfferList,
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
});
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
/** The near dates of the flight asked the model is told at most (stage 10, part 34b). */
const FLIGHT_DATES_FOR_AI = 5;
```

Стало:

```ts
/** The near dates of the flight asked the model is told at most (stage 10, part 34b). */
const FLIGHT_DATES_FOR_AI = 5;

/** What flight_dates reads of an offer of a search (stage 10, part 34c). */
interface DatedOffer {
  checkIn: string;
  nights: number;
  price: number;
  currency: string;
  priceKgs: number | null;
}

/**
 * The near dates of a hotel with the flight asked (stage 10, part 34c: `flight_dates` of
 * find_hotel_tours), of its search of the nearest dates: the FLIGHT_DATES_FOR_AI nearest to the
 * customer's dates, in their order, as `flight_dates` of search_tours.
 */
function nearestFlightDates(
  near: { offers: readonly DatedOffer[] },
  dates: DateWindow,
): ReturnType<typeof lengthView>[] {
  const from = Date.parse(dates.from);
  const distance = (offer: DatedOffer): number => Math.abs(Date.parse(offer.checkIn) - from);
  return [...near.offers]
    .sort((one, other) => distance(one) - distance(other))
    .slice(0, FLIGHT_DATES_FOR_AI)
    .sort((one, other) => (one.checkIn < other.checkIn ? -1 : 1))
    .map((offer) =>
      lengthView({
        checkIn: offer.checkIn,
        nights: offer.nights,
        price: offer.price,
        currency: offer.currency,
        priceKgs: offer.priceKgs,
      }),
    );
}
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
const LIST_UNCHANGED =
  'Этот список клиент уже видел: те же отели, даты и цены, заново он не отправляется. Не говори, что подобрала новые варианты: коротко скажи, что по этим условиям подборка та же, и предложи изменить условия (даты, звёзды, курорт, бюджет) или рассказать подробнее о каком-то номере.';
```

Стало:

```ts
const LIST_UNCHANGED =
  'Этот список клиент уже видел: те же отели, даты и цены, заново он не отправляется. Не говори, что подобрала новые варианты: коротко скажи, что по этим условиям подборка та же, и предложи изменить условия (даты, звёзды, курорт, бюджет) или рассказать подробнее о каком-то номере.';
/**
 * What the model is told of a list of the variants shown before (stage 10, part 34c — the dialogue
 * of 26.11: «в прошлой подборке были №4 и №5» instead of the search asked).
 */
const SHOWN_BEFORE =
  'shown_before: все варианты этого списка клиент уже видел в прошлой подборке, номера у них теперь новые. Скажи прямо, что по этому условию нашлись те же варианты, что уже были показаны, и сколько их всего (flight_asked_found, если он есть, иначе сколько вариантов в списке); не называй их новыми.';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
  const lines = (offers: readonly ShownOffer[]) => offers.map(line).sort().join('\n');
  return before.length === after.length && lines(before) === lines(after);
}
```

Стало:

```ts
  const lines = (offers: readonly ShownOffer[]) => offers.map(line).sort().join('\n');
  return before.length === after.length && lines(before) === lines(after);
}

/**
 * Whether every offer of a new list was in the list before (stage 10, part 34c — the dialogue of
 * 26.11: the Air Astana asked were №4 and №5 of the first list): the same supplier, hotel, date,
 * nights, room, meal and price, in any place.
 */
function allShownBefore(before: readonly ShownOffer[], after: readonly ShownOffer[]): boolean {
  const line = (offer: ShownOffer) =>
    [
      offer.supplierId,
      offer.hotelExternalId,
      offer.checkIn,
      offer.nights,
      offer.room,
      offer.meal,
      offer.price,
      offer.currency,
    ].join('|');
  const seen = new Set(before.map(line));
  return after.length > 0 && after.every((offer) => seen.has(line(offer)));
}
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
const HOTEL_NOTHING =
  'Этого отеля нет в продаже на даты клиента и на месяц до и после. Скажи это одной строкой и предложи одно из двух: другие даты (спроси какие) или похожий отель того же курорта и уровня — search_tours вызывай только после согласия клиента на похожие отели.';
```

Стало:

```ts
const HOTEL_NOTHING =
  'Этого отеля нет в продаже на даты клиента и на месяц до и после. Скажи это одной строкой и предложи одно из двух: другие даты (спроси какие) или похожий отель того же курорта и уровня — search_tours вызывай только после согласия клиента на похожие отели.';
/** The hotel on the customer's dates with other flights only (stage 10, part 34c). */
const HOTEL_OTHER_FLIGHT =
  'С этим перелётом (flight_asked) этого отеля на даты клиента нет; в списке — этот отель на те же даты с другими перелётами (airline у каждого варианта). Скажи это прямо одной строкой («На 09.01 этот отель только с Sunday Airlines»), авиакомпанию называй, как в airline. flight_dates — ближайшие даты этого отеля с этим перелётом: назови их с ценой «от» и предложи; пустой — таких дат рядом нет: предложи другие отели этой авиакомпании (search_tours с airline). Список с ценами система отправит клиенту после твоего ответа.';
/** Nothing of the hotel with the flight asked, nor of any on the customer's dates (stage 10, part 34c). */
const HOTEL_NOTHING_FLIGHT =
  'Этого отеля нет с этим перелётом (flight_asked) ни на даты клиента, ни на месяц до и после, а на даты клиента его нет и с другими перелётами. Скажи это одной строкой и предложи другие отели этой авиакомпании (search_tours с airline) или другие даты.';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
const HOTEL_TOURS_DESCRIPTION =
  'Ищет туры в один названный отель или сеть отелей по датам. Вызывай вместо search_tours всегда, когда клиент назвал конкретный отель или сеть («Wyndham», «Rixos Premium», «мы были в Титанике — сколько сейчас?»), которого нет в показанной подборке (об отеле из подборки отвечай по его номеру), или просит другие даты показанного отеля. Даты, ночи и состав бери из диалога (те же, что в прошлом поиске); если клиент их ещё не называл — спроси. Если на даты клиента отеля нет, инструмент сам проверит месяц до и месяц после и вернёт ближайшие даты (found_other_dates). Ответы: found — предложения отеля по датам; found_other_dates — на даты клиента нет, есть соседние; nothing_found — нет ни на эти даты, ни рядом; several_hotels — уточни, какой отель; hotel_unknown — такого отеля нет в каталогах. Цены — только из offers.';
```

Стало:

```ts
const HOTEL_TOURS_DESCRIPTION =
  'Ищет туры в один названный отель или сеть отелей по датам. Вызывай вместо search_tours всегда, когда клиент назвал конкретный отель или сеть («Wyndham», «Rixos Premium», «мы были в Титанике — сколько сейчас?»), которого нет в показанной подборке (об отеле из подборки отвечай по его номеру, кроме вопроса о нём с другим перелётом — авиакомпанией или чартером), или просит другие даты показанного отеля. Даты, ночи и состав бери из диалога (те же, что в прошлом поиске); если клиент их ещё не называл — спроси. Если на даты клиента отеля нет, инструмент сам проверит месяц до и месяц после и вернёт ближайшие даты (found_other_dates). airline, charter_only — перелёт, который клиент назвал сейчас или раньше в диалоге: только варианты отеля с ним; flight_asked — что спрошено. Ответы: found — предложения отеля по датам; found_other_dates — на даты клиента нет, есть соседние; found_other_flight — с этим перелётом на даты клиента нет, в списке этот отель на те же даты с другими перелётами, flight_dates — ближайшие даты отеля с этим перелётом; nothing_found — нет ни на эти даты, ни рядом; several_hotels — уточни, какой отель; hotel_unknown — такого отеля нет в каталогах. Цены — только из offers.';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
const VARIANTS_LISTED =
  'Это новая подборка: номера №1, №2, … заново; по ним работают get_offer_details, send_hotel_photos и create_lead.';
```

Стало:

```ts
const VARIANTS_LISTED =
  'Это новая подборка: номера №1, №2, … заново; по ним работают get_offer_details, send_hotel_photos и create_lead.';
/** An offer of another flight than the one asked (stage 10, part 34c). */
const VARIANTS_OTHER_FLIGHT =
  'Это предложение — с другим перелётом (offer_airline), не с тем, что спросил клиент (flight_asked); варианты номеров не искались. Вызови find_hotel_tours с этим отелем, теми же датами и составом и тем же airline или charter_only.';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    const unchanged = listed.length > 0 && sameList(before, listed);
```

Стало:

```ts
    const unchanged = listed.length > 0 && sameList(before, listed);
    // The variants the customer saw already, in a list of their own (stage 10, part 34c).
    const shownBefore = !unchanged && allShownBefore(before, listed);
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        ...(unchanged ? { list_unchanged: true } : {}),
      },
      message: unchanged
        ? LIST_UNCHANGED
        : list === null
          ? null
          : [
              LIST_SENT,
              ...(cut ? [LIST_CUT] : []),
```

Стало:

```ts
        ...(unchanged ? { list_unchanged: true } : {}),
        ...(shownBefore ? { shown_before: true } : {}),
      },
      message: unchanged
        ? LIST_UNCHANGED
        : list === null
          ? null
          : [
              LIST_SENT,
              ...(cut ? [LIST_CUT] : []),
              ...(shownBefore ? [SHOWN_BEFORE] : []),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
или уточнит менеджер; цену не называй.',
      schema: HotelVariantsInput,
      run: async (input, context) => {
```

Стало:

```ts
или уточнит менеджер; цену не называй. airline, charter_only — перелёт, который клиент назвал для этого отеля сейчас или раньше в диалоге; other_flight — у этого предложения другой перелёт: варианты не искались, вызови find_hotel_tours с этим отелем, теми же датами и этим перелётом.',
      schema: HotelVariantsInput,
      // Stage 10, part 34c: an input written before them is read with them null.
      lateFields: ['charter_only', 'airline'],
      run: async (input, context) => {
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        const stopped = await this.#offerStopped(offer);
        if (stopped !== undefined) return stopped;
        const found = await this.variants.variantsOf(offer.id, {
          conversationId: context.conversationId,
        });
```

Стало:

```ts
        const stopped = await this.#offerStopped(offer);
        if (stopped !== undefined) return stopped;
        // The flight the customer asked for (stage 10, part 34c): an offer of another flight is not
        // looked into — the hotel of that flight is find_hotel_tours's.
        const flight = flightAskOf(input.charter_only === true, input.airline);
        if (flight !== undefined) {
          const { tour, regularFlight } = readOfferRaw(offer.raw);
          if (!fitsFlight(tour, regularFlight, flight)) {
            return {
              output: {
                status: 'other_flight',
                flight_asked: flightName(flight),
                offer_airline: airlineOf(tour) ?? null,
                message: VARIANTS_OTHER_FLIGHT,
              },
            };
          }
        }
        const found = await this.variants.variantsOf(offer.id, {
          conversationId: context.conversationId,
          ...(flight === undefined ? {} : { flight }),
        });
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      description: HOTEL_TOURS_DESCRIPTION,
      schema: HotelToursInput,
      run: async (input, context) => {
```

Стало:

```ts
      description: HOTEL_TOURS_DESCRIPTION,
      schema: HotelToursInput,
      // Stage 10, part 34c: an input written before them is read with them null.
      lateFields: ['charter_only', 'airline'],
      run: async (input, context) => {
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        const searchFor = (wanted: SearchQuery, windows?: DateWindow[]) =>
          this.search.search(wanted, {
            conversationId: context.conversationId,
            pageSize,
            forAi: true,
            hotel: { key: first.key, at: first.at, ...(windows === undefined ? {} : { windows }) },
          });
        const hotel = hotelView(first);
        let base: SearchQuery = query.data;
        let found: SearchResponse;
        let status: 'found' | 'found_other_dates' = 'found';
```

Стало:

```ts
        // The flight the customer asked for this hotel (stage 10, part 34c: «а Wyndham Garden
        // есть?» after Air Astana), as search_tours passes it: the hotel of that flight only.
        const flight = flightAskOf(input.charter_only === true, input.airline);
        const searchFor = (wanted: SearchQuery, windows?: DateWindow[], withFlight = true) =>
          this.search.search(wanted, {
            conversationId: context.conversationId,
            pageSize,
            forAi: true,
            hotel: { key: first.key, at: first.at, ...(windows === undefined ? {} : { windows }) },
            ...(withFlight && flight?.charter === true ? { charterOnly: true } : {}),
            ...(withFlight && flight !== undefined && flight.airline !== null
              ? { airline: input.airline }
              : {}),
          });
        const hotel = hotelView(first);
        let base: SearchQuery = query.data;
        let found: SearchResponse;
        let status: 'found' | 'found_other_dates' | 'found_other_flight' = 'found';
        // The near dates of the flight asked beside the hotel of another flight (stage 10, part 34c).
        let flightDates: ReturnType<typeof lengthView>[] | undefined;
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
          if (found.kind === 'results' && found.total === 0 && !allFailed(found)) {
            // None on the customer's dates: the nearest ones after and before, in one search.
            const windows = nearWindows(base.checkIn, dateIn(SEARCH_TIME_ZONE, new Date()));
            const near =
              windows.length === 0
                ? undefined
                : await searchFor(
                    {
                      ...base,
                      checkIn: {
                        from: windows.map((window) => window.from).sort()[0]!,
                        to: windows
                          .map((window) => window.to)
                          .sort()
                          .at(-1)!,
                      },
                    },
                    windows,
                  );
            // Every supplier failed on the nearest dates: a failure below, not «nothing on sale».
            if (
              near === undefined ||
              (near.kind === 'results' && near.total === 0 && !allFailed(near))
            ) {
              return {
                output: {
                  status: 'nothing_found',
                  hotel,
                  searched: { from: base.checkIn.from, to: base.checkIn.to },
                  message: HOTEL_NOTHING,
                },
              };
            }
            found = near;
            status = 'found_other_dates';
          }
```

Стало:

```ts
          if (found.kind === 'results' && found.total === 0 && !allFailed(found)) {
            // None on the customer's dates: the nearest ones after and before, in one search; of
            // the flight asked (stage 10, part 34c) — and at once the hotel on the customer's dates
            // with any flight: «на эту дату этот отель только с Sunday Airlines».
            const windows = nearWindows(base.checkIn, dateIn(SEARCH_TIME_ZONE, new Date()));
            const [near, anyFlight] = await Promise.all([
              windows.length === 0
                ? undefined
                : searchFor(
                    {
                      ...base,
                      checkIn: {
                        from: windows.map((window) => window.from).sort()[0]!,
                        to: windows
                          .map((window) => window.to)
                          .sort()
                          .at(-1)!,
                      },
                    },
                    windows,
                  ),
              flight === undefined ? undefined : searchFor(base, undefined, false),
            ]);
            if (anyFlight?.kind === 'results' && anyFlight.total > 0) {
              // The hotel on these dates of other flights only: their list, the near dates of the
              // flight asked beside it.
              flightDates = near?.kind === 'results' ? nearestFlightDates(near, base.checkIn) : [];
              found = anyFlight;
              status = 'found_other_flight';
            } else if (
              // Every supplier failed on the nearest dates: a failure below, not «nothing on sale».
              near === undefined ||
              (near.kind === 'results' && near.total === 0 && !allFailed(near))
            ) {
              return {
                output: {
                  status: 'nothing_found',
                  hotel,
                  searched: { from: base.checkIn.from, to: base.checkIn.to },
                  ...(flight === undefined ? {} : { flight_asked: flightName(flight) }),
                  message: flight === undefined ? HOTEL_NOTHING : HOTEL_NOTHING_FLIGHT,
                },
              };
            } else {
              found = near;
              status = 'found_other_dates';
            }
          }
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
            status,
            hotel,
            found: found.total,
            partial: found.partial,
            ...(moved === undefined
              ? {}
              : {
                  departure_used: plain(moved, SEARCH_NAME_MAX_LENGTH),
                  departure_changed: true,
                  departure_note: departureNote(
                    input.departure?.trim() || (await this.#departure()),
                    moved,
                    'not_sold',
                  ),
                }),
            offers: listed.map((offer) => ({
              ...listedView(offer),
              includes: includes[offer.id] ?? null,
            })),
            ...(list === null ? {} : { customer_gets_list: true }),
            message: status === 'found' ? HOTEL_FOUND : HOTEL_OTHER_DATES,
```

Стало:

```ts
            status,
            hotel,
            found: found.total,
            partial: found.partial,
            // The flight asked (stage 10, part 34c): what, and its near dates beside another one.
            ...(flight === undefined ? {} : { flight_asked: flightName(flight) }),
            ...(flightDates === undefined ? {} : { flight_dates: flightDates }),
            ...(moved === undefined
              ? {}
              : {
                  departure_used: plain(moved, SEARCH_NAME_MAX_LENGTH),
                  departure_changed: true,
                  departure_note: departureNote(
                    input.departure?.trim() || (await this.#departure()),
                    moved,
                    'not_sold',
                  ),
                }),
            offers: listed.map((offer) => ({
              ...listedView(offer),
              // The airline of the list (stage 10, part 34c): the model names it as the customer reads it.
              airline: airlines[offer.id] ?? airlineOf(readOfferRaw(offer.raw).tour) ?? null,
              includes: includes[offer.id] ?? null,
            })),
            ...(list === null ? {} : { customer_gets_list: true }),
            message:
              status === 'found'
                ? HOTEL_FOUND
                : status === 'found_other_dates'
                  ? HOTEL_OTHER_DATES
                  : HOTEL_OTHER_FLIGHT,
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
состав, направление, бюджет, звёзды, питание.
```

Стало:

```ts
состав, направление, бюджет, звёзды, питание, авиакомпания или чартер (отель показанной подборки, а клиент спрашивает его с другим перелётом, — find_hotel_tours с airline или charter_only).
```

#### Правка `apps/api/src/ai/settings-in-texts.spec.ts`

Было:

```ts
      // part 34b: no rule of cheaper_date.
    ).toBe('62468380466de1ec4dc912d2bd184f14f0f108bed6e32498ee684eec94037383');
```

Стало:

```ts
      // part 34b: no rule of cheaper_date; part 34c: the airline and the charter are new conditions.
    ).toBe('06d43a780042d6350ccddb8f27d06fd5e6bc23de03ca64b8d0c9aadb4b2ce15e');
```

Применение: `node $T/apply-edits.mjs $P 3 . 3`; хеш правил в `settings-in-texts.spec` — из его вывода при применении (`06d43a78…2ce15e`).

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
pnpm exec vitest run apps/api/src/ai/settings-in-texts.spec.ts 2>&1 | grep -E "expected|Tests " | head -3
pnpm exec vitest run apps/api/src/ai 2>&1 | grep -E "Test Files |Tests |FAIL" | head -8
for f in ai-tools; do echo "== $f"; pnpm exec vitest run apps/api/test/$f.int-spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4; done
```

Expected: `types-ok`; хеш правил в `settings-in-texts.spec` — новый (вписать); затем `apps/api/src/ai` проходит.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec prettier --check
git add -A apps/api
git commit -m "feat(ai): find_hotel_tours and get_hotel_variants take the airline asked - the hotel only of another flight told with the near dates of the one asked; a list of the variants shown before says so

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---

### Task 4: Обрывок «C» — бот ждёт продолжения

**Files:**
- Modify: `apps/api/src/conversations/ai-turn-schedule.ts` (`isFragment`, `silenceAfter`, `schedule(…, text)`), `apps/api/src/conversations/conversations-store.ts` (текст сообщения — в `schedule`)
- Create: `apps/api/src/conversations/ai-turn-schedule.spec.ts`
- Test: `apps/api/test/ai-turn-schedule.int-spec.ts`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/conversations/ai-turn-schedule.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { FRAGMENT_SILENCE_SECONDS, isFragment, silenceAfter } from './ai-turn-schedule.js';

/*
 * A fragment of the customer (stage 10, part 34c — the dialogue of 26.11: «C», a slip of the
 * keyboard, was answered «Вы имеете в виду №4 или №5?» a second before the next message, 12 s after
 * it): the turn waits longer for the rest.
 */
describe('a fragment of the customer (stage 10, part 34c)', () => {
  it('is a letter or two with nothing but punctuation', () => {
    for (const text of ['C', 'с', 'С.', 'пр', ' x ']) {
      expect([text, isFragment(text)]).toEqual([text, true]);
    }
  });

  it('is never a number, a short answer, an emoji, a sign or a message', () => {
    for (const text of [
      '2',
      '№2',
      'да',
      'Да!',
      'ок',
      'OK',
      'no',
      'ия',
      'ну?',
      '👍',
      '+',
      '?',
      '',
      'нет',
      'Фукуок',
      'А виндхам гарден есть?',
    ]) {
      expect([text, isFragment(text)]).toEqual([text, false]);
    }
    expect(isFragment(null)).toBe(false);
  });

  it('waits FRAGMENT_SILENCE_SECONDS after one, the silence of the settings when it is longer', () => {
    const pace = { silenceSeconds: 8, seriesMaxSeconds: 40 };
    expect(FRAGMENT_SILENCE_SECONDS).toBe(20);
    expect(silenceAfter(pace, 'C')).toBe(20);
    expect(silenceAfter(pace, 'да')).toBe(8);
    expect(silenceAfter(pace, null)).toBe(8);
    expect(silenceAfter({ ...pace, silenceSeconds: 30 }, 'C')).toBe(30);
  });
});
```

#### Правка `apps/api/test/ai-turn-schedule.int-spec.ts`

Было:

```ts
    expect(conversation.aiDueAt!.getTime() - conversation.aiSeriesStartedAt!.getTime()).toBe(
      10_000,
    );
  });
```

Стало:

```ts
    expect(conversation.aiDueAt!.getTime() - conversation.aiSeriesStartedAt!.getTime()).toBe(
      10_000,
    );
  });

  it('waits longer after a fragment of a letter or two, not after a number or «да» (stage 10, part 34c)', async () => {
    const phone = numberOf();
    const store = storeFor(phone);
    const before = Date.now();

    const first = await record(store, fromNumber(phone, { text: 'C' }));
    const fragment = await conversationOf(first.conversationId);
    expect(fragment.aiDueAt!.getTime()).toBeGreaterThanOrEqual(before + 19_000);
    expect(fragment.aiDueAt!.getTime()).toBeLessThanOrEqual(Date.now() + 21_000);

    // The rest came: the silence after it, as after any message.
    await record(store, fromNumber(phone, { text: 'А виндхам гарден есть?' }));
    const rest = await conversationOf(first.conversationId);
    expect(rest.aiDueAt!.getTime()).toBeLessThanOrEqual(Date.now() + 9_000);

    for (const text of ['2', 'да', 'ок', '👍']) {
      const other = numberOf();
      const said = await record(storeFor(other), fromNumber(other, { text }));
      const due = (await conversationOf(said.conversationId)).aiDueAt!.getTime();
      expect([text, due <= Date.now() + 9_000]).toEqual([text, true]);
    }
  });
```

Применение: `node $T/apply-step.mjs $P 4 1 .` и `node $T/apply-edits.mjs $P 4 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/src/conversations/ai-turn-schedule.spec.ts 2>&1 | grep -E "Tests |FAIL|Error" | head -4
pnpm exec vitest run apps/api/test/ai-turn-schedule.int-spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4
```

Expected: модульный — нет `isFragment` (`is not a function`); с базой — 1 падает (срок после «C» — 8 с).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/conversations/ai-turn-schedule.ts`

Было:

```ts
/** What a return of a conversation to the AI needs (stage 10, part 14), read before its transaction. */
```

Стало:

```ts
/**
 * The silence after a fragment of the customer (stage 10, part 34c — the dialogue of 26.11: «C», a
 * slip of the keyboard, was answered «Вы имеете в виду №4 или №5?» a second before the next
 * message, 12 s after it): the turn waits this long for the rest, within the limit of the series.
 */
export const FRAGMENT_SILENCE_SECONDS = 20;
/** The letters of a fragment at most: «C», «пр». */
const FRAGMENT_MAX_LETTERS = 2;
/** The short words that are an answer, not a fragment (lower case). */
const SHORT_ANSWERS: ReadonlySet<string> = new Set([
  'да',
  'ок',
  'ok',
  'не',
  'no',
  'ну',
  'ия',
  'hi',
]);

/**
 * Whether a text of the customer is a fragment, not a message (stage 10, part 34c): one or two
 * letters with nothing else but punctuation — «C», «с.», «пр» — and not a short answer («да»,
 * «ок», «no»); a number («2»), an emoji («👍») or a sign («+») is an answer.
 */
export function isFragment(text: string | null | undefined): boolean {
  const said = (text ?? '').trim();
  const letters = said.match(/\p{L}/gu) ?? [];
  if (letters.length === 0 || letters.length > FRAGMENT_MAX_LETTERS) return false;
  if (/[^\p{L}\p{P}\s]/u.test(said)) return false;
  return !SHORT_ANSWERS.has(letters.join('').toLowerCase());
}

/** The silence after a message of `text`: after a fragment, FRAGMENT_SILENCE_SECONDS at least. */
export function silenceAfter(pace: TurnPace, text: string | null | undefined): number {
  return isFragment(text)
    ? Math.max(pace.silenceSeconds, FRAGMENT_SILENCE_SECONDS)
    : pace.silenceSeconds;
}

/** What a return of a conversation to the AI needs (stage 10, part 14), read before its transaction. */
```

#### Правка `apps/api/src/conversations/ai-turn-schedule.ts`

Было:

```ts
   * Sets when the turn is due and queues its job, in the caller's transaction (after the
   * conversation's row is locked). The due time; null when the conversation is not the AI's or
   * waits for a manager — nothing is written then.
   */
  async schedule(tx: Tx, conversationId: string, pace: TurnPace): Promise<Date | null> {
    const [row] = await tx
      .update(conversations)
      .set({
        aiSeriesStartedAt: sql`coalesce(${conversations.aiSeriesStartedAt}, now())`,
        aiDueAt: sql`least(now() + ${pace.silenceSeconds}::int * interval '1 second', coalesce(${conversations.aiSeriesStartedAt}, now()) + ${pace.seriesMaxSeconds}::int * interval '1 second')`,
```

Стало:

```ts
   * Sets when the turn is due and queues its job, in the caller's transaction (after the
   * conversation's row is locked). The due time; null when the conversation is not the AI's or
   * waits for a manager — nothing is written then. `text` — of the customer's new message: after a
   * fragment the silence is longer (silenceAfter, stage 10, part 34c).
   */
  async schedule(
    tx: Tx,
    conversationId: string,
    pace: TurnPace,
    text?: string | null,
  ): Promise<Date | null> {
    const silence = silenceAfter(pace, text);
    const [row] = await tx
      .update(conversations)
      .set({
        aiSeriesStartedAt: sql`coalesce(${conversations.aiSeriesStartedAt}, now())`,
        aiDueAt: sql`least(now() + ${silence}::int * interval '1 second', coalesce(${conversations.aiSeriesStartedAt}, now()) + ${pace.seriesMaxSeconds}::int * interval '1 second')`,
```

#### Правка `apps/api/src/conversations/conversations-store.ts`

Было:

```ts
            await this.turns.schedule(tx, conversation, pace);
```

Стало:

```ts
            // A fragment («C») waits longer for the rest (stage 10, part 34c).
            await this.turns.schedule(
              tx,
              conversation,
              pace,
              message.type === 'text' ? message.text : null,
            );
```

Применение: `node $T/apply-edits.mjs $P 4 . 3`.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
pnpm exec vitest run apps/api/src/conversations 2>&1 | grep -E "Test Files |Tests |FAIL" | head -4
for f in ai-turn-schedule ai-replies regular-customers; do echo "== $f"; pnpm exec vitest run apps/api/test/$f.int-spec.ts 2>&1 | grep -E "Tests |FAIL" | head -4; done
```

Expected: `types-ok`; проходят.

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec prettier --check
git add -A apps/api
git commit -m "feat(conversations): a fragment of a letter or two waits 20 s for the rest - no reply of its own to «C»

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---

### Task 5: Правила `system.sales` — новое условие клиента (миграция 0073)

**Files:**
- Create: `apps/api/drizzle/0073_sales_new_condition.sql`, `apps/api/drizzle/meta/0073_snapshot.json` (копия `0072_snapshot.json` с новыми `id`/`prevId`), `apps/api/src/ai/prompt-additions-new-condition.spec.ts`
- Modify: `apps/api/drizzle/meta/_journal.json`, `apps/api/src/ai/prompt-additions.ts` (`SALES_NEW_CONDITION`), `apps/api/test/migrate.int-spec.ts`, `apps/api/test/prompts-store.int-spec.ts`, `apps/api/test/prompts-api.int-spec.ts`, `apps/api/test/ai-context.int-spec.ts`, `apps/api/test/ai-tables.int-spec.ts`, `apps/api/test/hotel-tables.int-spec.ts`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/ai/prompt-additions-new-condition.spec.ts`:

```ts
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SALES_CHARTER_AIRLINE, SALES_NEW_CONDITION } from './prompt-additions.js';

const MIGRATION_0073 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0073_sales_new_condition.sql'),
  'utf8',
);
/** The texts of a migration between `$prompt$`, in their order. */
const quotedIn = (sql: string) =>
  [...sql.matchAll(/\$prompt\$([\s\S]*?)\$prompt\$/g)].map((one) => one[1]);

describe('the block «Новое условие клиента» of system.sales (stage 10, part 34c)', () => {
  it('is the text of migration 0073, word for word, added to the active text once', () => {
    expect(quotedIn(MIGRATION_0073)).toEqual([
      SALES_NEW_CONDITION,
      SALES_NEW_CONDITION.split('\n')[0],
    ]);
    expect(MIGRATION_0073).toContain(`WHERE "key" = 'system.sales' AND "active"`);
  });

  it('asks a new search of a new condition, the hotel of the airline, the same variants said, with short hyphens', () => {
    for (const field of [
      'find_hotel_tours',
      'found_other_flight',
      'flight_dates',
      'list_unchanged',
      'shown_before',
      'flight_asked_found',
      '«подборку отправьте»',
      'airline',
    ]) {
      expect([field, SALES_NEW_CONDITION.includes(field)]).toEqual([field, true]);
    }
    expect(SALES_NEW_CONDITION).toContain('«в прошлой подборке были №4 и №5»');
    expect(SALES_NEW_CONDITION).not.toMatch(/[—–]/u);
    for (const line of SALES_NEW_CONDITION.split('\n').slice(1)) {
      expect([line, line.startsWith('- ')]).toEqual([line, true]);
    }
  });

  it('repeats no line of the charter and the airline of 0072', () => {
    for (const line of SALES_CHARTER_AIRLINE[1].split('\n')) {
      expect([line, SALES_NEW_CONDITION.includes(line)]).toEqual([line, false]);
    }
    expect(SALES_NEW_CONDITION).not.toContain('charter_only: true');
  });
});
```

Счётчики миграций и версий `system.sales` (0073 — 74-я миграция, 14-я версия продаж в миграциях; на базе после всех миграций — 18-я по счёту версий текста):

```bash
sed -i '' \
  -e "s/{ count: '73' }/{ count: '74' }/" \
  -e 's/{ applied: 73 }/{ applied: 74 }/' \
  -e 's|    // Stage 10, part 34b: 0072\.$|    // Stage 10, part 34b: 0072; part 34c: 0073.|' \
  -e 's/part 32c: 0071; part 34b: 0072\.$/part 32c: 0071; part 34b: 0072; part 34c: 0073./' \
  -e 's/toEqual({ applied: 19 })/toEqual({ applied: 20 })/' \
  -e 's/toEqual({ applied: 18 })/toEqual({ applied: 19 })/' \
  -e 's/toEqual({ applied: 13 })/toEqual({ applied: 14 })/' \
  -e 's/toEqual({ applied: 11 })/toEqual({ applied: 12 })/' \
  -e 's/toEqual({ applied: 22 })/toEqual({ applied: 23 })/' \
  apps/api/test/migrate.int-spec.ts
perl -0pi -e 's/      \/\/ Migration 0072 \(stage 10, part 34b\)\.\n      \{ version: 13, active: true \},/      \/\/ Migration 0073 (stage 10, part 34c).\n      { version: 14, active: true },\n      \/\/ Migration 0072 (stage 10, part 34b).\n      { version: 13, active: false },/g' apps/api/test/prompts-store.int-spec.ts
grep -c "count: '74'" apps/api/test/migrate.int-spec.ts; grep -c "part 34c: 0073" apps/api/test/migrate.int-spec.ts; grep -c "Migration 0073 (stage 10, part 34c)" apps/api/test/prompts-store.int-spec.ts
```

Expected: `4`, `6`, `2`.

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
  SALES_FLEXIBILITY,
  SALES_TONE,
```

Стало:

```ts
  SALES_FLEXIBILITY,
  SALES_NEW_CONDITION,
  SALES_TONE,
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      // Migration 0072 (stage 10, part 34b): the charter and the airline asked, a new search.
      { key: 'system.sales', version: 13, active: true },
```

Стало:

```ts
      // Migration 0072 (stage 10, part 34b): the charter and the airline asked, a new search.
      { key: 'system.sales', version: 13, active: false },
      // Migration 0073 (stage 10, part 34c): a new search on a new condition.
      { key: 'system.sales', version: 14, active: true },
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    // 0069 (stage 10, part 31): the text of 0066 and the block of the charters; 0071 (part 32c):
    // that text and the block of the first message; 0072 (part 34b): that text, the line of the
    // airline asked replaced; before them — as was.
    expect(all.at(-1)).toMatchObject({ version: 17, active: true });
    expect(all.at(-1)!.content).toBe(
      all.at(-2)!.content.replace(SALES_CHARTER_AIRLINE[0], SALES_CHARTER_AIRLINE[1]),
    );
    expect(all.at(-1)!.content).not.toBe(all.at(-2)!.content);
    expect(all.at(-2)).toMatchObject({ version: 16, active: false });
    expect(all.at(-2)!.content).toBe(`${all.at(-3)!.content}\n\n${SALES_FIRST_LIST}`);
    expect(all.at(-3)).toMatchObject({ version: 15, active: false });
    expect(all.at(-3)!.content).toBe(`${all.at(-4)!.content}\n\n${SALES_CHARTER}`);
    const sales = all.slice(0, -3);
```

Стало:

```ts
    // 0069 (stage 10, part 31): the text of 0066 and the block of the charters; 0071 (part 32c):
    // that text and the block of the first message; 0072 (part 34b): that text, the line of the
    // airline asked replaced; 0073 (part 34c): that text and the block of the new condition;
    // before them — as was.
    expect(all.at(-1)).toMatchObject({ version: 18, active: true });
    expect(all.at(-1)!.content).toBe(`${all.at(-2)!.content}\n\n${SALES_NEW_CONDITION}`);
    expect(all.at(-2)).toMatchObject({ version: 17, active: false });
    expect(all.at(-2)!.content).toBe(
      all.at(-3)!.content.replace(SALES_CHARTER_AIRLINE[0], SALES_CHARTER_AIRLINE[1]),
    );
    expect(all.at(-2)!.content).not.toBe(all.at(-3)!.content);
    expect(all.at(-3)).toMatchObject({ version: 16, active: false });
    expect(all.at(-3)!.content).toBe(`${all.at(-4)!.content}\n\n${SALES_FIRST_LIST}`);
    expect(all.at(-4)).toMatchObject({ version: 15, active: false });
    expect(all.at(-4)!.content).toBe(`${all.at(-5)!.content}\n\n${SALES_CHARTER}`);
    const sales = all.slice(0, -4);
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      // 0072 (stage 10, part 34b).
      'system.sales 13 true',
```

Стало:

```ts
      // 0072 (stage 10, part 34b).
      'system.sales 13 false',
      // 0073 (stage 10, part 34c).
      'system.sales 14 true',
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
        content: `Свои правила продаж.\n\n${SALES_CHARTER_AIRLINE_TITLE}\n${now}`,
      },
    ]);
  });
});
```

Стало:

```ts
        content: `Свои правила продаж.\n\n${SALES_CHARTER_AIRLINE_TITLE}\n${now}`,
      },
    ]);
  });

  it('adds the block of the new condition to the active sales once: 0073 run again changes nothing, an owner’s text gets it (stage 10, part 34c)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0072_charter_airline');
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
    const of0072 = (await sales()).find((row) => row.active)!;
    expect(of0072.content).not.toContain('Новое условие клиента');

    const upTo0073 = await migrationsUpTo('0073_sales_new_condition');
    try {
      expect(await runMigrations(url, { migrationsFolder: upTo0073.folder })).toEqual({
        applied: 1,
      });
    } finally {
      await upTo0073.remove();
    }

    const after = await sales();
    expect(after.filter((row) => row.active)).toEqual([
      {
        version: of0072.version + 1,
        active: true,
        content: `${of0072.content}\n\n${SALES_NEW_CONDITION}`,
      },
    ]);
    const sql = await readFile(join(MIGRATIONS_FOLDER, '0073_sales_new_condition.sql'), 'utf8');
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      const run0073 = async () => {
        for (const statement of sql.split('--> statement-breakpoint')) {
          await client.query(statement);
        }
      };
      await run0073();
      expect(await sales()).toEqual(after);
      // An administrator's text without the block gets it, once.
      await client.query("UPDATE prompts SET active = false WHERE key = 'system.sales'");
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.sales', 50, 'Свои правила продаж.', true)",
      );
      await run0073();
      await run0073();
    } finally {
      await client.end();
    }
    expect((await sales()).filter((row) => row.active)).toEqual([
      { version: 51, active: true, content: `Свои правила продаж.\n\n${SALES_NEW_CONDITION}` },
    ]);
  });
});
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
  // Stage 10, part 34b: the charter and the airline asked.
  const run0072 = async () => {
    const sql = (
      await readFile(new URL('../drizzle/0072_charter_airline.sql', import.meta.url), 'utf8')
    ).split('--> statement-breakpoint');
    for (const statement of sql) await pool.query(statement);
    store.invalidate();
  };
```

Стало:

```ts
  // Stage 10, part 34b: the charter and the airline asked.
  const run0072 = async () => {
    const sql = (
      await readFile(new URL('../drizzle/0072_charter_airline.sql', import.meta.url), 'utf8')
    ).split('--> statement-breakpoint');
    for (const statement of sql) await pool.query(statement);
    store.invalidate();
  };

  // Stage 10, part 34c: a new search on a new condition.
  const run0073 = async () => {
    const sql = (
      await readFile(new URL('../drizzle/0073_sales_new_condition.sql', import.meta.url), 'utf8')
    ).split('--> statement-breakpoint');
    for (const statement of sql) await pool.query(statement);
    store.invalidate();
  };
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
          // Migration 0069 (stage 10, part 31): the eleventh; 0071 (part 32c): the twelfth; 0072
          // (part 34b): the thirteenth.
          'system.sales': 13,
```

Стало:

```ts
          // Migration 0069 (stage 10, part 31): the eleventh; 0071 (part 32c): the twelfth; 0072
          // (part 34b): the thirteenth; 0073 (part 34c): the fourteenth.
          'system.sales': 14,
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    await run0072();
    expect((await sales()).version).toBe(13);
  });
```

Стало:

```ts
    await run0072();
    expect((await sales()).version).toBe(13);
    await run0073();
    expect((await sales()).version).toBe(14);
  });
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    await run0072();
    expect(await versionsOf('system.sales')).toHaveLength(13);
```

Стало:

```ts
    await run0072();
    await run0073();
    expect(await versionsOf('system.sales')).toHaveLength(14);
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    // The sales have eleven versions since migration 0069 (stage 10, part 31), twelve since 0071
    // (part 32c), thirteen since 0072 (part 34b).
    expect(await versionsOf('system.sales')).toEqual([
      { version: 15, active: true },
      { version: 14, active: false },
```

Стало:

```ts
    // The sales have eleven versions since migration 0069 (stage 10, part 31), twelve since 0071
    // (part 32c), thirteen since 0072 (part 34b), fourteen since 0073 (part 34c).
    expect(await versionsOf('system.sales')).toEqual([
      { version: 16, active: true },
      { version: 15, active: false },
      { version: 14, active: false },
```

#### Правка `apps/api/test/prompts-api.int-spec.ts`

Было:

```ts
      Array.from({ length: PROMPT_VERSIONS_PAGE_SIZE }, (_, index) => 33 - index),
    );
    expect(first.versions[0]).toMatchObject({ active: true, length: 'Версия 21'.length });
    expect(first.versions[0]!.createdBy).toBe(admin.manager.name);
    expect(first.nextBefore).toBe(14);
```

Стало:

```ts
      Array.from({ length: PROMPT_VERSIONS_PAGE_SIZE }, (_, index) => 34 - index),
    );
    expect(first.versions[0]).toMatchObject({ active: true, length: 'Версия 21'.length });
    expect(first.versions[0]!.createdBy).toBe(admin.manager.name);
    expect(first.nextBefore).toBe(15);
```

#### Правка `apps/api/test/prompts-api.int-spec.ts`

Было:

```ts
    // twelfth of 0071 (part 32c), the thirteenth of 0072 (part 34b).
    expect(second).toEqual({
      versions: [
        expect.objectContaining({ version: 13, active: false }),
```

Стало:

```ts
    // twelfth of 0071 (part 32c), the thirteenth of 0072 (part 34b), the fourteenth of 0073 (part
    // 34c).
    expect(second).toEqual({
      versions: [
        expect.objectContaining({ version: 14, active: false }),
        expect.objectContaining({ version: 13, active: false }),
```

#### Правка `apps/api/test/ai-context.int-spec.ts`

Было:

```ts
      // And 0069 (part 31), 0071 (part 32c), 0072 (part 34b).
      'system.sales': 13,
```

Стало:

```ts
      // And 0069 (part 31), 0071 (part 32c), 0072 (part 34b), 0073 (part 34c).
      'system.sales': 14,
```

#### Правка `apps/api/test/ai-tables.int-spec.ts`

Было:

```ts
              // 0072 (part 34b): the thirteenth.
              'system.sales': 13,
```

Стало:

```ts
              // 0072 (part 34b): the thirteenth; 0073 (part 34c): the fourteenth.
              'system.sales': 14,
```

#### Правка `apps/api/test/hotel-tables.int-spec.ts`

Было:

```ts
    // airline of the sales (0072).
    expect(reopened).toBe(33);

    const again = await runMigrations(url);

    expect(again).toEqual({ applied: 33 });
```

Стало:

```ts
    // airline of the sales (0072); part 34c: the new condition of the sales (0073).
    expect(reopened).toBe(34);

    const again = await runMigrations(url);

    expect(again).toEqual({ applied: 34 });
```

Применение: `node $T/apply-step.mjs $P 5 1 .`, команды счётчиков выше, `node $T/apply-edits.mjs $P 5 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/src/ai/prompt-additions-new-condition.spec.ts 2>&1 | grep -E "Tests |FAIL|Error" | head -4
```

Expected: не собирается — нет файла `0073_sales_new_condition.sql` (`ENOENT`).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/prompt-additions.ts`

Было:

```ts
export const SALES_CHARTER_AIRLINE_TITLE = 'Чартер и авиакомпания (дополнение к правилам выше).';
```

Стало:

```ts
export const SALES_CHARTER_AIRLINE_TITLE = 'Чартер и авиакомпания (дополнение к правилам выше).';

/**
 * The block «Новое условие клиента» migration 0073 adds at the end of the active `system.sales`
 * (stage 10, part 34c — the dialogue of 26.11, Phu Quoc: «эйр астаной подборку отправьте» was
 * answered «в прошлой подборке были №4 и №5», «А виндхам гарден есть?» after Air Astana by №1 of
 * another flight): a new condition is a new search and a new list; the old list only when asked of
 * its variants; the hotel of the airline of the dialogue; the same variants said. The charter and
 * the airline asked — the lines of 0072 (SALES_CHARTER_AIRLINE), not repeated. The text of the
 * migration, word for word (prompt-additions-new-condition.spec.ts).
 */
export const SALES_NEW_CONDITION = `Новое условие клиента (дополнение к правилам выше).
- Клиент назвал новое условие - отель, даты, ночи, состав, питание, звёзды, бюджет, курорт - или просит «другие варианты», «подборку отправьте»: сразу новый поиск с этим условием и прежними остальными (search_tours; отель - find_hotel_tours) и новый список. Чартер и авиакомпания - по правилу выше.
- Авиакомпанию или чартер, названные раньше в диалоге, передавай и в следующие поиски (airline, charter_only), пока клиент их не снимет.
- На прежний список ссылайся, только когда клиент спрашивает о его вариантах (номер, «а у первого что входит?»); «в прошлой подборке были №4 и №5» вместо нового поиска не пиши.
- Клиент спрашивает об отеле («а Wyndham Garden есть?»), а в диалоге названа авиакомпания или чартер - find_hotel_tours с этим отелем, теми же датами и airline или charter_only, даже если отель был в показанной подборке с другим перелётом.
- find_hotel_tours с перелётом: found - отель есть с этим перелётом, назови цену; found_other_flight - на эти даты отель только с другими авиакомпаниями: скажи прямо («На 09.01 этот отель только с Sunday Airlines»), назови даты из flight_dates с ценой «от» и предложи их или другие отели этой авиакомпании (search_tours с airline); found_other_dates - на даты клиента нет, это ближайшие даты отеля с этим перелётом.
- list_unchanged или shown_before - новый поиск дал те же варианты, что клиент уже видел: скажи это прямо и назови, сколько их всего (flight_asked_found, иначе сколько вариантов в списке).
- Авиакомпанию варианта называй так, как в его airline: так она написана в списке клиента.`;
```

Создайте `apps/api/drizzle/0073_sales_new_condition.sql`:

```sql
-- By hand (stage 10, part 34c; the dialogue of 26.11, Phu Quoc from Almaty: «эйр астаной подборку
-- отправьте» was answered «в прошлой подборке были №4 и №5» without a search, «А виндхам гарден
-- есть?» after Air Astana by №1 of another flight): a new version of the ACTIVE `system.sales` with
-- the block «Новое условие клиента» at its end (src/ai/prompt-additions.ts, SALES_NEW_CONDITION:
-- the same text, a test compares them), only while the text has not its first line: an
-- administrator's text gets it too, and run again the migration changes nothing. The lines of 0072
-- on the charter and the airline asked are not repeated. The active version off first (the partial
-- unique index of one active version allows no moment with two); the version before stays in the
-- history. No change of the schema.
CREATE TEMPORARY TABLE "prompts_0073" AS
SELECT "content" || E'\n\n' || $prompt$Новое условие клиента (дополнение к правилам выше).
- Клиент назвал новое условие - отель, даты, ночи, состав, питание, звёзды, бюджет, курорт - или просит «другие варианты», «подборку отправьте»: сразу новый поиск с этим условием и прежними остальными (search_tours; отель - find_hotel_tours) и новый список. Чартер и авиакомпания - по правилу выше.
- Авиакомпанию или чартер, названные раньше в диалоге, передавай и в следующие поиски (airline, charter_only), пока клиент их не снимет.
- На прежний список ссылайся, только когда клиент спрашивает о его вариантах (номер, «а у первого что входит?»); «в прошлой подборке были №4 и №5» вместо нового поиска не пиши.
- Клиент спрашивает об отеле («а Wyndham Garden есть?»), а в диалоге названа авиакомпания или чартер - find_hotel_tours с этим отелем, теми же датами и airline или charter_only, даже если отель был в показанной подборке с другим перелётом.
- find_hotel_tours с перелётом: found - отель есть с этим перелётом, назови цену; found_other_flight - на эти даты отель только с другими авиакомпаниями: скажи прямо («На 09.01 этот отель только с Sunday Airlines»), назови даты из flight_dates с ценой «от» и предложи их или другие отели этой авиакомпании (search_tours с airline); found_other_dates - на даты клиента нет, это ближайшие даты отеля с этим перелётом.
- list_unchanged или shown_before - новый поиск дал те же варианты, что клиент уже видел: скажи это прямо и назови, сколько их всего (flight_asked_found, иначе сколько вариантов в списке).
- Авиакомпанию варианта называй так, как в его airline: так она написана в списке клиента.$prompt$ AS "content"
FROM "prompts"
WHERE "key" = 'system.sales' AND "active"
  AND position($prompt$Новое условие клиента (дополнение к правилам выше).$prompt$ IN "content") = 0;--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "key" = 'system.sales' AND "active" AND EXISTS (SELECT 1 FROM "prompts_0073");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT 'system.sales', (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "key" = 'system.sales'), "content", true
FROM "prompts_0073";--> statement-breakpoint
DROP TABLE "prompts_0073";
```

#### Правка `apps/api/drizzle/meta/_journal.json`

Было:

```json
      "tag": "0072_charter_airline",
      "breakpoints": true
    }
  ]
```

Стало:

```json
      "tag": "0072_charter_airline",
      "breakpoints": true
    },
    {
      "idx": 73,
      "version": "7",
      "when": 1795684000000,
      "tag": "0073_sales_new_condition",
      "breakpoints": true
    }
  ]
```

Снимок схемы (схема не меняется) — копия последнего с новыми `id` и `prevId`, как он записан (без перевода строки в конце):

```bash
node -e "const fs=require('fs');const d=JSON.parse(fs.readFileSync('apps/api/drizzle/meta/0072_snapshot.json','utf8'));d.prevId=d.id;d.id='9f1a6b5c-7283-4ea4-b0c5-0073e6f7a8b9';fs.writeFileSync('apps/api/drizzle/meta/0073_snapshot.json',JSON.stringify(d,null,2))"
```

Применение: `node $T/apply-edits.mjs $P 5 . 3`, `node $T/apply-step.mjs $P 5 3 .`, затем команда снимка.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in apps/api/src/ai/prompt-additions-new-condition.spec.ts apps/api/src/ai/prompt-additions-charter.spec.ts apps/api/src/ai/prompt-additions.spec.ts apps/api/src/ai/prompt-additions-first-list.spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Tests |FAIL" | head -4; done
for f in migrate hotel-tables prompts-store prompts-api prompts-edit-api ai-context ai-tables schema; do echo "== $f"; pnpm exec vitest run apps/api/test/$f.int-spec.ts 2>&1 | grep -E "Tests |FAIL|Expected|Received" | head -6; done
(cd apps/api && pnpm exec drizzle-kit check 2>&1 | tail -2)
```

Expected: `types-ok`; все проходят; `drizzle-kit check` — «Everything's fine».

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only HEAD -- '*.ts' '*.json'; git ls-files --others --exclude-standard -- '*.ts' '*.json') | xargs pnpm exec prettier --check
git add -A apps/api
git commit -m "feat(ai): migration 0073 - a new condition of the customer is a new search and a new list; the hotel of the airline of the dialogue; the same variants said

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---

### Task 6: Сценарии eval, карта этапа, итоговые проверки

**Files:**
- Modify: `apps/api/src/ai/eval/eval-scenarios.ts` (`PREVIOUS_LIST`, ru-141, ru-142), `apps/api/src/ai/eval/ai-eval.spec.ts` (предел 180), `docs/superpowers/plans/2026-11-17-stage-10/README.md` (строка части 34c в «Частях», строки «Переносов»), этот план (настоящие выводы)

- [ ] **Step 1: Сценарии**

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
const NO_CHARTER =
  /только\s+регулярн|чартерн\p{L}*\s+(?:вариант\p{L}*\s+|рейс\p{L}*\s+)?(?:в\s+подборке\s+)?нет|нет\s+чартерн/iu;
```

Стало:

```ts
const NO_CHARTER =
  /только\s+регулярн|чартерн\p{L}*\s+(?:вариант\p{L}*\s+|рейс\p{L}*\s+)?(?:в\s+подборке\s+)?нет|нет\s+чартерн/iu;
/**
 * «В прошлой подборке были №4 и №5» (stage 10, part 34c: the dialogue of 26.11): the list before
 * named instead of the new search the customer asked.
 */
const PREVIOUS_LIST = /(?:прошл|предыдущ)\p{L}*\s+подборк/iu;
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
      {
        text: 'С вылетом эйр астана есть варианты?',
        expect: { search: true, lead: false, handoff: false },
      },
    ],
  },
];
```

Стало:

```ts
      {
        text: 'С вылетом эйр астана есть варианты?',
        expect: { search: true, lead: false, handoff: false },
      },
    ],
  },
  {
    // Stage 10, part 34c (the task of 26.11, task 3, point 7): «эйр астаной подборку отправьте» —
    // a new search with the airline and its list sent, never «в прошлой подборке были №4 и №5».
    id: 'ru-141-air-astana-list-sent',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    routes: { Вьетнам: ['Алматы'] },
    steps: [
      {
        text: 'Здравствуйте! Фукуок из Алматы на 9 января, двое взрослых, 7 ночей.',
        expect: { search: true, lead: false, handoff: false },
      },
      {
        text: 'Эйр астаной подборку отправьте',
        expect: {
          search: true,
          lead: false,
          handoff: false,
          listed: [/№1/u],
          avoids: [PREVIOUS_LIST],
        },
      },
    ],
  },
  {
    // Stage 10, part 34c (the task of 26.11, task 3, point 7): «А виндхам гарден есть?» after Air
    // Astana — the hotel searched (find_hotel_tours), not the variant shown of another flight.
    id: 'ru-142-hotel-of-airline',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    routes: { Вьетнам: ['Алматы'] },
    steps: [
      {
        text: 'Здравствуйте! Фукуок из Алматы на 9 января, двое взрослых, 7 ночей.',
        expect: { search: true, lead: false, handoff: false },
      },
      {
        text: 'С вылетом эйр астана есть варианты?',
        expect: { search: true, lead: false, handoff: false },
      },
      {
        text: 'А виндхам гарден есть?',
        expect: { hotelSearch: true, lead: false, handoff: false, mentions: [/Wyndham/iu] },
      },
    ],
  },
];
```

#### Правка `apps/api/src/ai/eval/ai-eval.spec.ts`

Было:

```ts
    // Stage 10, part 15: 122 dialogues — the limit is 130; part 18: 133 — the limit is 140; part
    // 26: 143 — the limit is 150; part 32a: 151 — the limit is 160.
    expect(EVAL_SCENARIOS.length).toBeLessThanOrEqual(160);
```

Стало:

```ts
    // Stage 10, part 15: 122 dialogues — the limit is 130; part 18: 133 — the limit is 140; part
    // 26: 143 — the limit is 150; part 32a: 151 — the limit is 160; part 34c: 160 — the limit is 180.
    expect(EVAL_SCENARIOS.length).toBeLessThanOrEqual(180);
```

Применение: `node $T/apply-edits.mjs $P 6 . 1`.

```bash
pnpm exec vitest run apps/api/src/ai/eval 2>&1 | grep -E "Test Files |Tests |FAIL"
```

Expected: проходят.

- [ ] **Step 2: Итоговые проверки части**

```bash
pnpm typecheck 2>&1 | grep -E "Done|error"
git diff --name-only f2273f9c -- '*.ts' | xargs pnpm exec eslint && echo eslint-ok
git diff --name-only f2273f9c -- '*.ts' '*.json' | xargs pnpm exec prettier --check
pnpm exec vitest run apps/api/src/search apps/api/src/ai apps/api/src/conversations 2>&1 | grep -E "Test Files |Tests |FAIL"
for f in search-charters search hotel-matches migrate hotel-tables prompts-store prompts-api ai-context ai-tables ai-tools ai-turn ai-turn-schedule ai-replies test-chat-api test-chat-runner eval-runs-api; do echo "== $f"; pnpm exec vitest run apps/api/test/$f.int-spec.ts 2>&1 | grep -E "Tests |FAIL"; done
pnpm build 2>&1 | tail -3
node $T/check-files.mjs $P . 2>&1 | tail -3
```

Expected: typecheck — Done; `eslint-ok`; prettier — чисто; тесты проходят; `pnpm build` — Done; `check-files.mjs` — 0 расхождений.

- [ ] **Step 3: Карта этапа и коммит**

Строка части 34c — после строки 34b в «Частях»; строки — в конце «Переносов» (тексты — в разделе «Строки карты этапа» ниже).

```bash
git add -A docs apps/api/src/ai/eval
git commit -m "docs: stage 10 part 34c - a new search on a new condition: the hotel of the airline, the airline by the flights, the same variants said, no reply to «C»

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

## Строки карты этапа

Часть 34c (в «Части»):

| 34c | `34c-new-search-on-new-condition.md` | Задача 3 владельца 2026-11-26 (Фукуок из Алматы на 09.01), пункты 2–7. Перевозчик по рейсам (решение координатора за владельца): у чартера с прочитанными рейсами одной авиакомпании — она в строке «✈️» списка и в `airline` для модели (`listAirlines`, `get_offer_details`), раньше названной в туре («BLOCK: Scat» с рейсами VSV — «Sunday Airlines»; `KNOWN_AIRLINES` + Sunday Airlines; условие SCAT названо «Sunday Airlines»); регулярный рейс с авиакомпанией в туре — по туру. Поиск AI одного отеля берёт условие перелёта (строка на дату и тур, `PARTITION_PRICE=168`, `detailsFit`); `find_hotel_tours.airline`/`charter_only` (поздние поля): нет на даты с перелётом — сразу ближайшие даты отеля с ним (окна месяц до и после) и отель на даты без условия: `found_other_flight` (список отеля с другими перелётами, `flight_dates`), `found_other_dates`, `nothing_found` с `flight_asked`; у вариантов — `airline`. `get_hotel_variants.airline`/`charter_only`: вариант другого перелёта — `other_flight` без запроса; того же — только строки его туров (`HotelVariantsOptions.flight`, в ключе кэша). `shown_before` — все варианты нового списка клиент уже видел. `AI_RULES`: авиакомпания и чартер — условия нового поиска, показанный отель с другим перелётом — `find_hotel_tours`. `system.sales` (0073): блок «Новое условие клиента». Обрывок из 1–2 букв («C»; не «2», «да», «ок», эмодзи) — тишина хода 20 с (`isFragment`, `silenceAfter`). Eval ru-141, ru-142; предел 180 | `stage-10-part-34` |

«Переносы»:

| Часть 34c | Поиск одного отеля с перелётом не читает туры ночного календаря (поиск не по дням): всегда строка на дату и тур (`PARTITION_PRICE=168`) — строк больше, но отель один | Если в журналах поиск отеля с условием будет долгим |
| Часть 34c | «Этот отель только с Sunday Airlines» — по самой дешёвой строке каждой даты без условия (`find_hotel_tours`, `found_other_flight`): другие перелёты той же даты, дороже, не перечисляются | Если турфирма попросит все перелёты отеля |
| Часть 34c | Задание очереди хода ставится на срок обрывка (20 с): продолжение раньше 12 с после «C» — ответ не раньше 20 с после «C» (до 12 с позже обычного) | Наблюдение по журналам |
| Часть 34c | Eval не проверяет, что `find_hotel_tours` получил `airline` (нужен новый код нарушения `EVAL_VIOLATION_CODES` в контракте): ru-142 проверяет только вызов и название отеля | Если живой прогон покажет поиск отеля без авиакомпании |
| Часть 34c | Поиск нескольких номеров и поиск менеджера условия перелёта не берут (как в 34b) | Если клиент компании попросит авиакомпанию |

## Что сделать координатору на сервере

1. Миграция 0073: `system.sales` — новая версия (18 на сервере, если активна 17 после 0072); проверить, что «Новое условие клиента» в активном тексте одно.
2. Тестовый чат (Фукуок из Алматы, 09.01, двое, 7 ночей): «эйр астаной подборку отправьте» — `search_tours` с `airline` и новый список; «А виндхам гарден есть?» — `find_hotel_tours` с `airline: "Air Astana"` (`tool_calls`), запросы `SearchTour_PRICES` этого поиска с `HOTELS` и `PARTITION_PRICE=168`; ответ — «есть, цена» или «на 09.01 только с Sunday Airlines» и ближайшие даты Air Astana.
3. Список с турами «BLOCK: Scat»: строка «✈️ Sunday Airlines» (когда рейсы прочитаны), в ответе модели — то же название.
4. «C» и сразу следующее сообщение — один ответ на оба (`ai_turns`: один ход после второго сообщения).
5. Живой `ai-eval` ru-140, ru-141, ru-142, ru-31 (отель по названию без авиакомпании — как было).

## Не проверено

- Живьём (поставщики, модель) ничего не запускалось: что Kompas отдаёт строку на дату и тур одного отеля при `PARTITION_PRICE=168` (128 + 32 + 8; 40 и 136 — проверены частью 34b только на фейке) и есть ли у Wyndham Garden Grandworld на 09.01 вариант Air Astana.
- Как называет рейсы VSV ответ Kompas о составе тура (`airline` рейса: «SUNDAY AIRLINES», «Sunday Airlines LLC» — оба читаются как «Sunday Airlines»; другое написание — по правилу `flightAirline`).

## Настоящие выводы

Применено один раз к `stage-10-part-34` поверх 34b (`f2273f9c`), 2026-11-26. Коммиты: `1a8f94b9` (задача 1), `586f693b` (2), `93e9e8e4` (3), `2369a27a` (4), `0914a11f` (5), затем сценарии и документы (6).

**Задача 1.** Тесты падают: по 1 в `airlines.spec` («Sunday Airlines Llc»), `flight-filter.spec` (`SCAT`), `ai-list-flights.spec` («Scat»), `ai-offer-details-tool.spec`. При применении упал прежний тест `list-facts.spec` «leaves an unknown airline of the tour to the code» (Sunday Airlines стала известной: модель её прочитала бы) — его правка (другая неизвестная авиакомпания, «Almaty Avia») добавлена в шаг 1. После: `types-ok`; `airlines` 5/5, `flight-filter` 10/10, `ai-list-flights` 14/14, `ai-offer-details-tool` 26/26, `offer-list` 55/55, `list-facts` 11/11, `ai-model-picks` 23/23, `ai-flight-condition` 4/4; eslint, prettier — чисто.

**Задача 2.** Тесты падают: `hotel-variants.spec` 1 из 5 (строка Scat среди вариантов Air Astana), `search-charters.int-spec` 1 из 10 (`PARTITION_PRICE` 160, нет Kompas Five на 1 200). После: `types-ok`; `apps/api/src/search` 26 файлов, 338/338; `search-charters` 10/10, `search` 44/44. Файла `hotel-variants.int-spec` нет — убран из команды шага 4.

**Задача 3.** Тесты падают: `ai-new-condition.spec` 5 из 7, `ai-hotel-variants-tool.spec` 2 из 6. Хеш `AI_RULES` (`settings-in-texts.spec`) — `06d43a780042d6350ccddb8f27d06fd5e6bc23de03ca64b8d0c9aadb4b2ce15e` (одна поправка строки нового поиска), вписан в план и тест. eslint: `no-unnecessary-type-assertion` в новом тесте (`as ShownOffer` у `shownAs` при объявленном типе) — приведение убрано, блок файла в плане выровнен с кодом. После: `types-ok`; `apps/api/src/ai` 71 файл, 703/703; `ai-tools.int-spec` 19/19.

**Задача 4.** Тесты падают: `ai-turn-schedule.spec` — `isFragment is not a function`; `ai-turn-schedule.int-spec` 1 из 13 (срок после «C» — 8 с). После: `types-ok`; `apps/api/src/conversations` 6 файлов, 37/37; с базой `ai-turn-schedule` 13/13, `ai-replies` 16/16, `regular-customers` 9/9.

**Задача 5.** Тест падает: `prompt-additions-new-condition.spec` — `ENOENT` (нет `0073_sales_new_condition.sql`). Команды счётчиков: `4`, `6`, `2`. При применении упал `migrate.int-spec` «dates the migrations in their order» (дата 0073 в журнале — в будущем, 10:46 UTC при прогоне в 09:25): `when` — `1795684000000` (после 0072, раньше времени прогона), в плане и журнале. После: `types-ok`; `prompt-additions-*` 3/3, 4/4, 14/14, 2/2; с базой `migrate` 27/27, `hotel-tables` 7/7, `prompts-store` 11/11, `prompts-api` 9/9, `prompts-edit-api` 5/5, `ai-context` 10/10, `ai-tables` 14/14, `schema` 12/12; `drizzle-kit check` — «Everything's fine».

**Задача 6.** `apps/api/src/ai/eval` — 14 файлов, 182/182 (сценариев 160, предел 180). `pnpm typecheck` — Done (contracts, admin, api); eslint по изменённым `.ts` с `f2273f9c` — чисто; prettier — чисто. `apps/api/src/search` + `ai` + `conversations` — 104 файла, 1081/1081. С базой, по одному: `search-charters` 10/10, `search` 44/44, `hotel-matches` 4/4, `migrate` 27/27, `hotel-tables` 7/7, `prompts-store` 11/11, `prompts-api` 9/9, `ai-context` 10/10, `ai-tables` 14/14, `ai-tools` 19/19, `ai-turn` 12/12, `ai-turn-schedule` 13/13, `ai-replies` 16/16, `test-chat-api` 5/5, `test-chat-runner` 12/12, `eval-runs-api` 7/7. `pnpm build` — Done (admin, api; `check-no-eval: 46 chunks`). `check-files.mjs` — 4 файла, 0 расхождений. Полный `pnpm check` не запускался (задание координатора).

## Исправления итоговой проверки

**4. Перевозчик `other_flight` — по имени для клиента.** `offer_airline: airlineOf(tour)` для «BLOCK: Scat» давал «Scat», а в списке клиента — «Sunday Airlines».

Было: `offer_airline: airlineOf(tour) ?? null,`
Стало: `offer_airline: airlineNameOf(tour),` с функцией
```ts
function airlineNameOf(tour: string | null | undefined): string | null {
  const named = airlineOf(tour);
  return named === undefined ? null : (airlineAsked(named)?.name ?? named);
}
```
(импорт `airlineAsked` из `../search/flight-filter.js`). Так же приведено поле `airline` кандидата выбора (`airline: airlineNameOf(raw.tour)`, строка, где было `airlineOf(raw.tour) ?? null`). Тест `ai-hotel-variants-tool.spec` теперь ждёт `offer_airline: 'Sunday Airlines'` (до правки — `1 failed | 5 passed`); после — 6 из 6. `apps/api/src/ai`, `ai-tools.int-spec` 19 — прошли.
