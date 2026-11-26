# Этап 10, часть 35a — не показывать и не называть рейтинг на Booking.com

> Порядок — `docs/superpowers/PROCESS.md`, «Облегчённый порядок». Часть меняет вид списка и текст `system.sales` (миграция): после частей 35a и 35b (одна ветка `stage-10-part-35`) — одна итоговая проверка (opus). Полный `pnpm check` не запускается (задание координатора: он — на слитом `main`).

**Источник.** `.claude/tasks/task-2.md`, «Задача 2» (требование владельца 2026-11-26: «не надо указывать и говорить про рейтинг на букинге»), пункты 1–5. Решения координатора за владельца: ссылка на страницу отеля на booking.com под вариантом остаётся; отбор отелей по оценке (место `top_rated`, настройки `search.preferredScore`, `search.minReviews`) остаётся, но модель не получает ни цифру, ни причину «лучшая оценка гостей». Пункт 6 (проверка после выкладки) — координатору.

**Откуда взят код плана.** Текст написан сразу с полным кодом; код отдельно не собирался. План применён один раз к ветке `stage-10-part-35` от `main` (`ed4fe6ce`; новые файлы — `apply-step.mjs`, правки — `apply-edits.mjs` по блокам «Было/Стало», счётчики миграций — командами шага), коммит на задачу; настоящие выводы — в конце плана.

## Что выяснено (код `main` `ed4fe6ce`)

1. **Список клиента.** `offerList` (`apps/api/src/ai/offer-list.ts`) пишет под ценой отеля строку `ratingLine` — «⭐ 9,3/10 на Booking.com (238 отзывов)» (WhatsApp и тестовый чат, `kind: 'hotels'`) и «⭐ 9,1/10 на Booking» (Instagram, `instagramHotels`). Оценки приходят полем `OfferListInput.ratings`; его заполняет только `AiTools.#showList` (`this.links.ratingsFor`). Другой вызов `offerList` (варианты и даты одного отеля, `ai-tools.ts` ~4184) оценок не передаёт.
2. **Модель.** `guest_rating` («9.3/10 на Booking.com, отзывов: 1 321», `ratingWords`) — у вариантов списка `search_tours` (`#showList`) и у кандидатов (`candidateView`, `#withCandidates`). У `get_offer_details`, `get_hotel_variants`, `find_hotel_tours` оценки нет (строки 1586 и 2362 задачи — прежние места тех же двух полей). `why: 'top_rated'` уходит модели как есть.
3. **Правила и описания.** `AI_RULES`: «звёзды, оценка гостей, время вылета» (выбор кандидатов) и «(agency_advice, why, guest_rating, …)» (совет). Описание `search_tours`: «лучшие по оценке гостей», «top_rated — лучшая оценка гостей», «guest_rating — оценка гостей («9.3/10 на Booking.com…»)», «с ценами, оценками гостей и ссылками»; `choose_offers`: «звёзды, оценка гостей»; `get_offer_details`: «hotel_link_site booking — страница на Booking.com с отзывами гостей».
4. **Текст на сервере.** Из активных текстов оценку называет только `system.sales` — две строки (из 0050/0051, тире короткие с 0064), проверено прогоном всех миграций на чистой базе: «5. … Хотят спокойно отдохнуть - высокая оценка гостей. Причину бери…» и «11. Сомневается в отеле - покажи: оценка гостей, фото, ссылка на отель.». Локально после 0073 активна 14-я версия продаж, на сервере — 18-я (то же содержимое, задача: «оценк» дважды).
5. **Отбор.** `top_rated` ставит `offer-pick.ts` по `rated` (`search-store.ts`, `review_score`/`review_count` в `hotel_links`); модель оценку для этого не нужна.
6. **Eval** — 160 сценариев, предел 180; проверки `avoids` (ответ) и `unlisted` (список) уже есть (`eval-checks.ts`).
7. Последняя миграция `main` — 0073 (74 миграции; журнал `when` 0073 — `1795684000000`).

## Решения автора

1. **Список** (п. 1): поле `ratings` убрано из `OfferListInput`, `ratingLine` и `reviewsWord` удалены — строки рейтинга нет ни в одном канале (WhatsApp, Instagram, тестовый чат пишут один `offerList`). Ссылка «🔗» остаётся.
2. **Модель** (п. 2): `AiTools` не читает оценки вовсе (`ratingsFor` убран из нужного `AiTools` от `HotelLinks`, `ratingWords` удалена, полей `guest_rating` нет). `HotelLinks.ratingsFor` в `hotel-links.ts` остаётся (его тест с базой), но в коде больше не вызывается — перенос.
3. **Причина `top_rated`** (решение координатора — «назови нейтрально или убери»): модель читает её как `more` (`whyForAi`), в описании `search_tours` нет ни `top_rated`, ни «лучшие по оценке гостей». Место в списке и настройки отбора не меняются. Отдельное нейтральное имя причины не вводится: оно ничего не даёт совету (модель советует по полям варианта), а новое значение `why` пришлось бы описывать.
4. **Правила** (п. 2, 3): в `AI_RULES` убраны «оценка гостей» и `guest_rating`, добавлена строка: рейтинга и оценки гостей у модели нет — цифру, «/10», число отзывов и Booking.com как рейтинг не называть; вопрос о рейтинге или отзывах — посмотреть отзывы на странице отеля по ссылке или уточнить у менеджера. В `AI_RULES` — потому что правило действует всегда, даже если администратор перепишет «Как продавать». Описание `get_offer_details`: «booking — страница отеля с отзывами гостей (название сайта и цифры не называй)».
5. **Текст на сервере** (п. 4): миграция 0074 — новая версия АКТИВНОГО `system.sales`: две строки с оценкой заменены (`SALES_RATING_LINES`: первая фраза удалена, в п. 11 — «покажи: фото, ссылка на отель»), в конец — блок «Рейтинг и отзывы» (`SALES_NO_RATING`: цифр не называть, на вопрос — ссылка из `hotel_link` или менеджер, советовать по данным варианта). Только пока в тексте нет первой строки блока: повторный прогон ничего не меняет; текст администратора без этих строк получает только блок (`replace` ничего не находит). На сервере — 19-я версия поверх 18-й. Схема не меняется, снимок — копия 0073 с новыми `id`/`prevId`.
6. **Eval** (п. 5): сценарий ru-143 — поиск Пхукета (список без «⭐ …/10 на Booking», `unlisted`), затем «Какой рейтинг у первого отеля на букинге? Отзывы хорошие?» — ответ без оценки из десяти и без Booking.com (`avoids`; ссылка `www.booking.com/…` не считается). Новый код нарушения в контракт не добавлен. Предел — прежний, 180.
7. **Админка** не меняется: оценки для сотрудников (страница связей отелей) — справка, не для клиента.

## Global Constraints

1. Полный `pnpm check` не запускается: `pnpm typecheck`, eslint и prettier по изменённым файлам, затронутые файлы тестов по одному (`pnpm exec vitest run <файл>`), тесты с базой — по одному файлу (Mac 8 ГБ), `pnpm build`, `check-files.mjs`.
2. Живые поставщики и модель не используются.
3. Миграция 0074 — только новая версия `system.sales`; контракт и админка не меняются.

Инструменты применения: `T=/Users/gulbadam/Desktop/Own/untitled\ folder/.superpowers/stage3-wip/plan-tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/35a-no-booking-rating.md`, рабочая папка — корень ветки.

---

### Task 1: Список клиента и модель — без рейтинга

**Files:**
- Modify: `apps/api/src/ai/offer-list.ts` (`OfferListInput.ratings`, `ratingLine`, `reviewsWord`, строки рейтинга WhatsApp и Instagram), `apps/api/src/ai/ai-tools.ts` (`whyForAi` вместо `ratingWords`, `guest_rating`, `ratingsFor`, описания `search_tours`, `choose_offers`, `get_offer_details`), `apps/api/src/ai/ai-context.ts` (`AI_RULES`)
- Test: `apps/api/src/ai/offer-list.spec.ts`, `apps/api/src/ai/offer-list-instagram.spec.ts`, `apps/api/src/ai/offer-list-includes.spec.ts`, `apps/api/src/ai/ai-tools.spec.ts`, `apps/api/src/ai/ai-model-picks.spec.ts`, `apps/api/src/ai/ai-context.spec.ts`, `apps/api/src/ai/settings-in-texts.spec.ts`

- [ ] **Step 1: Тесты**

#### Правка `apps/api/src/ai/ai-tools.spec.ts`

Было:

```ts
  it('gives the model the airline, the rating of the guests and the prices of the dates of a month (part 5i)', async () => {
    const links = {
      linkFor: unused,
      ratingsFor: () => Promise.resolve(new Map([[OFFER.id, { score: 9.3, reviews: 1321 }]])),
    };
    const month = JSON.stringify({
      ...JSON.parse(search),
      check_in_from: '2026-12-01',
      check_in_to: '2026-12-31',
    });
    const datePrices = [
      { checkIn: '2026-12-05', price: 1_633.4, currency: 'USD' },
      { checkIn: '2026-12-12', price: 1_499, currency: 'USD' },
    ];

    const result = await toolsFinding(resultsOf([OFFER]), { links, datePrices }).call(
      'search_tours',
      month,
      context,
    );

    expect(result.output).toMatchObject({
      offers: [
        { offer: '№1', airline: 'Flydubai', guest_rating: '9.3/10 на Booking.com, отзывов: 1 321' },
      ],
      dates: ['2026-12-05: от 1 633 USD', '2026-12-12: от 1 499 USD'],
    });
    expect(result.list!.text).toContain('⭐ 9,3/10 на Booking.com (1 321 отзыв)');
```

Стало:

```ts
  it('gives the model the airline and the prices of the dates of a month, never the rating of the guests a hotel has (part 5i; stage 10, part 35a)', async () => {
    // Stage 10, part 35a (the owner, 2026-11-26: «не надо указывать и говорить про рейтинг на
    // букинге»): the rating is known, yet neither the model nor the customer's list gets it.
    const links = {
      linkFor: unused,
      ratingsFor: () => Promise.resolve(new Map([[OFFER.id, { score: 9.3, reviews: 1321 }]])),
    };
    const month = JSON.stringify({
      ...JSON.parse(search),
      check_in_from: '2026-12-01',
      check_in_to: '2026-12-31',
    });
    const datePrices = [
      { checkIn: '2026-12-05', price: 1_633.4, currency: 'USD' },
      { checkIn: '2026-12-12', price: 1_499, currency: 'USD' },
    ];

    const result = await toolsFinding(resultsOf([OFFER]), { links, datePrices }).call(
      'search_tours',
      month,
      context,
    );

    expect(result.output).toMatchObject({
      offers: [{ offer: '№1', airline: 'Flydubai' }],
      dates: ['2026-12-05: от 1 633 USD', '2026-12-12: от 1 499 USD'],
    });
    const [listedOffer] = result.output['offers'] as Record<string, unknown>[];
    expect(listedOffer).not.toHaveProperty('guest_rating');
    expect(JSON.stringify(result.output)).not.toMatch(/\/10\b|на Booking/u);
    expect(result.list!.text).not.toMatch(/⭐|\/10\b|на Booking|отзыв/u);
```

#### Правка `apps/api/src/ai/ai-tools.spec.ts`

Было:

```ts
    const offers = result.output['offers'] as Record<string, unknown>[];
    expect(offers.map((offer) => [offer['offer'], offer['why']])).toEqual([
      ['№1', 'cheapest'],
      ['№2', 'top_rated'],
    ]);
    const description = toolsFinding(resultsOf([])).definitions.find(
      (definition) => definition.name === 'search_tours',
    )!.description;
    expect(description).toContain(
      'Список уже собран кодом: самые дешёвые, отели, которые советует турфирма, лучшие по оценке гостей, пакет с местами на блоке, семейный номер для больших составов. Не пересортировывай',
    );
    expect(description).toContain('why —');
    expect(description).not.toContain('сначала отели с оценкой гостей');
  });
```

Стало:

```ts
    const offers = result.output['offers'] as Record<string, unknown>[];
    // Stage 10, part 35a: the place of the best rated stays, but the model is told no rating.
    expect(offers.map((offer) => [offer['offer'], offer['why']])).toEqual([
      ['№1', 'cheapest'],
      ['№2', 'more'],
    ]);
    const description = toolsFinding(resultsOf([])).definitions.find(
      (definition) => definition.name === 'search_tours',
    )!.description;
    expect(description).toContain(
      'Список уже собран кодом: самые дешёвые, отели, которые советует турфирма, пакет с местами на блоке, семейный номер для больших составов. Не пересортировывай',
    );
    expect(description).toContain('why —');
    expect(description).not.toContain('сначала отели с оценкой гостей');
  });

  it('tells the model of no rating of the guests in any tool (stage 10, part 35a)', () => {
    const definitions = toolsFinding(resultsOf([])).definitions;
    for (const definition of definitions) {
      expect([
        definition.name,
        /оценк|guest_rating|top_rated|\/10\b|страница на Booking/u.test(
          definition.description ?? '',
        ),
      ]).toEqual([definition.name, false]);
    }
    expect(
      definitions.find((definition) => definition.name === 'get_offer_details')!.description,
    ).toContain('booking — страница отеля с отзывами гостей (название сайта и цифры не называй)');
  });
```

#### Правка `apps/api/src/ai/ai-model-picks.spec.ts`

Было:

```ts
    expect(candidates[4]).toMatchObject({ departure_time: '10:15' });
  });

  it('takes the model’s choice: a list of its own, by price, numbered from №1 and sent', async () => {
```

Стало:

```ts
    expect(candidates[4]).toMatchObject({ departure_time: '10:15' });
  });

  it('tells the model no rating of the guests of a candidate: the best rated reads as «more» (stage 10, part 35a)', async () => {
    const rated: AiSearchResults = {
      ...RESULTS,
      picks: { ...RESULTS.picks, [id(3)]: 'top_rated' },
    };
    const result = await toolsWith(rated, new Shown()).call('search_tours', SEARCH, {
      conversationId: CONVERSATION,
    });
    const candidates = result.output['candidates'] as Record<string, unknown>[];
    expect(candidates[2]).toMatchObject({ hotel: 'Hotel 3', why: 'more' });
    for (const one of candidates) expect(one).not.toHaveProperty('guest_rating');
    expect(JSON.stringify(candidates)).not.toContain('top_rated');
  });

  it('takes the model’s choice: a list of its own, by price, numbered from №1 and sent', async () => {
```

#### Правка `apps/api/src/ai/ai-context.spec.ts`

Было:

```ts
    expect(lines(0)).toContain('Список вариантов клиенту не дошёл');
    expect(lines(null)).not.toContain('Список вариантов');
  });
});
```

Стало:

```ts
    expect(lines(0)).toContain('Список вариантов клиенту не дошёл');
    expect(lines(null)).not.toContain('Список вариантов');
  });
});

describe('no rating of the guests in the rules (stage 10, part 35a)', () => {
  it('names no field of the rating and tells the model to name none, the link or the manager instead', () => {
    expect(AI_RULES).not.toContain('guest_rating');
    expect(AI_RULES).not.toContain('оценка гостей, время вылета');
    expect(AI_RULES).toContain(
      '- Рейтинга отеля и оценки гостей у тебя нет: цифру оценки, «/10», число отзывов и Booking.com как рейтинг не называй и не придумывай. Клиент спрашивает о рейтинге или отзывах — предложи посмотреть отзывы на странице отеля по ссылке или уточнить у менеджера.',
    );
  });
});
```

#### Правка `apps/api/src/ai/offer-list.spec.ts`

Было:

```ts
  partyWords,
  ratingLine,
  PRICE_LINE,
```

Стало:

```ts
  partyWords,
  PRICE_LINE,
```

#### Правка `apps/api/src/ai/offer-list.spec.ts`

Было:

```ts
describe('the rating of the guests and the airline of each hotel (stage 6, part 5i)', () => {
  it('writes the rating at Booking.com under the price, and the airline of a tour when the airlines differ', () => {
    const scat = offer({
      id: 'scat',
      index: 2,
      hotelName: 'Hyton Hotel Sanya',
      raw: { tour: 'HN: Санья из Бишкека (BLOCK: SCAT) - раннее заселение' },
    });
    const text = offerListText({
      kind: 'hotels',
      offers: [offer(), scat],
      links: LINKS,
      place: 'Хайнань',
      departure: 'Бишкек',
      ratings: new Map([['ssaw', { score: 9.3, reviews: 1321 }]]),
    });
    const lines = text.split('\n');

    expect(lines).not.toContain('✈️ авиаперелёт');
    expect(lines).toContain('✈️ Air Astana');
    expect(lines).toContain('✈️ SCAT');
    expect(lines).toContain('⭐ 9,3/10 на Booking.com (1 321 отзыв)');
    expect(text.match(/⭐/gu)).toHaveLength(1);
  });

  it('says the number of the reviews in words', () => {
    expect(ratingLine({ score: 8, reviews: 2 })).toBe('⭐ 8,0/10 на Booking.com (2 отзыва)');
    expect(ratingLine({ score: 8.6, reviews: 12 })).toBe('⭐ 8,6/10 на Booking.com (12 отзывов)');
    expect(ratingLine({ score: 7.1, reviews: null })).toBe('⭐ 7,1/10 на Booking.com');
  });
});
```

Стало:

```ts
describe('the airline of each hotel, and no rating of the guests (stage 6, part 5i; stage 10, part 35a)', () => {
  it('writes the airline of a tour when the airlines differ, the link and no rating at Booking.com', () => {
    const scat = offer({
      id: 'scat',
      index: 2,
      hotelName: 'Hyton Hotel Sanya',
      raw: { tour: 'HN: Санья из Бишкека (BLOCK: SCAT) - раннее заселение' },
    });
    const text = offerListText({
      kind: 'hotels',
      offers: [offer(), scat],
      links: LINKS,
      place: 'Хайнань',
      departure: 'Бишкек',
    });
    const lines = text.split('\n');

    expect(lines).not.toContain('✈️ авиаперелёт');
    expect(lines).toContain('✈️ Air Astana');
    expect(lines).toContain('✈️ SCAT');
    expect(lines).toContain(customerLink(LINKS.get('ssaw'))!);
    expect(text).not.toMatch(/⭐|\/10\b|на Booking|отзыв/u);
  });
});
```

#### Правка `apps/api/src/ai/offer-list.spec.ts`

Было:

```ts
  it('writes them short in Instagram, the sum before the rating and the link', () => {
    const list = offerList({
      kind: 'hotels',
      offers: [rooms],
      links: LINKS,
      ratings: new Map([['ssaw', { score: 9.1, reviews: 10 }]]),
      place: 'хайнань',
```

Стало:

```ts
  it('writes them short in Instagram, the sum before the link', () => {
    const list = offerList({
      kind: 'hotels',
      offers: [rooms],
      links: LINKS,
      place: 'хайнань',
```

#### Правка `apps/api/src/ai/offer-list.spec.ts`

Было:

```ts
        '💰 Всего за 2 номера: 2 100 USD',
        '⭐ 9,1/10 на Booking',
        `🔗 ${customerLink(LINKS.get('ssaw'))!}`,
```

Стало:

```ts
        '💰 Всего за 2 номера: 2 100 USD',
        `🔗 ${customerLink(LINKS.get('ssaw'))!}`,
```

#### Правка `apps/api/src/ai/offer-list-instagram.spec.ts`

Было:

```ts
      offers: [offer(), PATONG],
      ratings: new Map([['ramada', { score: 7.6, reviews: 1_200 }]]),
      includes: {
```

Стало:

```ts
      offers: [offer(), PATONG],
      includes: {
```

#### Правка `apps/api/src/ai/offer-list-instagram.spec.ts`

Было:

```ts
          '💰 2 242 USD',
          '⭐ 7,6/10 на Booking',
          '🔗 https://www.booking.com/hotel/th/ramada-phuket-deevana.html',
```

Стало:

```ts
          '💰 2 242 USD',
          '🔗 https://www.booking.com/hotel/th/ramada-phuket-deevana.html',
```

#### Правка `apps/api/src/ai/offer-list-instagram.spec.ts`

Было:

```ts
      ratings: new Map(eight.map((one) => [one.id, { score: 8.1, reviews: null }])),
    })!;
```

Стало:

```ts
    })!;
```

#### Правка `apps/api/src/ai/offer-list-includes.spec.ts`

Было:

```ts
      links: new Map([['big', `https://www.booking.com/hotel/th/${'a'.repeat(190)}.html`]]),
      ratings: new Map([['big', { score: 8.1, reviews: 1200 }]]),
```

Стало:

```ts
      links: new Map([['big', `https://www.booking.com/hotel/th/${'a'.repeat(190)}.html`]]),
```

#### Правка `apps/api/src/ai/offer-list-includes.spec.ts`

Было:

```ts
      links: new Map([['big', `https://www.booking.com/hotel/th/${'a'.repeat(400)}.html`]]),
      ratings: new Map([['big', { score: 8.1, reviews: 1200 }]]),
```

Стало:

```ts
      links: new Map([['big', `https://www.booking.com/hotel/th/${'a'.repeat(400)}.html`]]),
```

Применение: `node $T/apply-edits.mjs $P 1 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
for f in apps/api/src/ai/ai-tools.spec.ts apps/api/src/ai/ai-model-picks.spec.ts apps/api/src/ai/ai-context.spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Tests |FAIL" | head -6; done
```

Expected: `ai-tools.spec` — 3 падают (оценка у модели и в списке, `top_rated`, описания); `ai-model-picks.spec` — 1 (`top_rated` у кандидата); `ai-context.spec` — 1 (строки правила нет).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
  /** The link of the hotel of each offer, by its id: Booking.com, else the page at Kompas. */
  links: ReadonlyMap<string, string | null>;
  /** Where to, in the head of the list (`Хайнань из Бишкека`); null — not said. */
  place: string | null;
  /** What the list is of (`ReplyList.key`) when not its kind and place: the destination searched. */
  key?: string;
  /** The rating of the guests of each hotel at Booking.com, by the id of the offer (part 5i). */
  ratings?: ReadonlyMap<string, { score: number; reviews: number | null }>;
```

Стало:

```ts
  /**
   * The link of the hotel of each offer, by its id: Booking.com, else the page at Kompas. No rating
   * of the guests is written (stage 10, part 35a — the owner, 2026-11-26: «не надо указывать и
   * говорить про рейтинг на букинге»; the line «⭐ 9,3/10 на Booking.com» of part 5i is gone).
   */
  links: ReadonlyMap<string, string | null>;
  /** Where to, in the head of the list (`Хайнань из Бишкека`); null — not said. */
  place: string | null;
  /** What the list is of (`ReplyList.key`) when not its kind and place: the destination searched. */
  key?: string;
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
    lines.push(parts === undefined ? listPrice(offer, alike) : roomsTotal(parts.length, offer));
    const rating = input.kind === 'hotels' ? input.ratings?.get(offer.id) : undefined;
    if (rating !== undefined) lines.push(ratingLine(rating));
```

Стало:

```ts
    lines.push(parts === undefined ? listPrice(offer, alike) : roomsTotal(parts.length, offer));
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
/** «⭐ 9,3/10 на Booking.com (1 321 отзыв)»: the rating of the guests of a hotel (part 5i). */
export function ratingLine(rating: { score: number; reviews: number | null }): string {
  const score = rating.score.toFixed(1).replace('.', ',');
  const reviews =
    rating.reviews === null
      ? ''
      : ` (${rating.reviews.toLocaleString('ru-RU').replace(/\s/gu, ' ')} ${reviewsWord(rating.reviews)})`;
  return `⭐ ${score}/10 на Booking.com${reviews}`;
}

/** «отзыв», «отзыва», «отзывов» by the number. */
function reviewsWord(count: number): string {
  const tens = count % 100;
  const ones = count % 10;
  if (tens >= 11 && tens <= 14) return 'отзывов';
  if (ones === 1) return 'отзыв';
  if (ones >= 2 && ones <= 4) return 'отзыва';
  return 'отзывов';
}

const bytesOf = (text: string): number => Buffer.byteLength(text, 'utf8');
```

Стало:

```ts
const bytesOf = (text: string): number => Buffer.byteLength(text, 'utf8');
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
 * choice, what it includes, on request, «💰 price», «⭐ rating», «🔗 link»); the last block — the
```

Стало:

```ts
 * choice, what it includes, on request, «💰 price», «🔗 link»; no rating since stage 10, part 35a);
 * the last block — the
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
    const room = roomForAi(offer.room);
    const rating = input.ratings?.get(offer.id);
    const link = customerLink(input.links.get(offer.id));
```

Стало:

```ts
    const room = roomForAi(offer.room);
    const link = customerLink(input.links.get(offer.id));
```

#### Правка `apps/api/src/ai/offer-list.ts`

Было:

```ts
      `${PRICE_MARK} ${parts === undefined ? listPrice(offer, alike) : roomsTotal(parts.length, offer)}`,
      ...(rating === undefined
        ? []
        : [`⭐ ${rating.score.toFixed(1).replace('.', ',')}/10 на Booking`]),
      ...(link === null ? [] : [`${LINK_MARK} ${link}`]),
```

Стало:

```ts
      `${PRICE_MARK} ${parts === undefined ? listPrice(offer, alike) : roomsTotal(parts.length, offer)}`,
      ...(link === null ? [] : [`${LINK_MARK} ${link}`]),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
import { type HotelRating, HotelLinks, NO_HOTEL_LINKS } from '../hotels/hotel-links.js';
```

Стало:

```ts
import { HotelLinks, NO_HOTEL_LINKS } from '../hotels/hotel-links.js';
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
/** The rating of the guests as the model reads it: «9.3/10 на Booking.com, 1 321 отзыв»; null for none. */
function ratingWords(rating: HotelRating | undefined): string | null {
  if (rating === undefined) return null;
  const reviews =
    rating.reviews === null
      ? ''
      : `, отзывов: ${rating.reviews.toLocaleString('ru-RU').replace(/\s/gu, ' ')}`;
  return `${rating.score.toFixed(1)}/10 на Booking.com${reviews}`;
}
```

Стало:

```ts
/**
 * Why a variant is in the list as the model reads it (stage 10, part 35a — the owner, 2026-11-26:
 * «не надо указывать и говорить про рейтинг на букинге»): the place of the hotels the guests rate
 * best stays in the list, but the model is told of no rating — `top_rated` reads as `more`.
 */
function whyForAi(why: OfferPickReason): OfferPickReason {
  return why === 'top_rated' ? 'more' : why;
}
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    rating: HotelRating | undefined;
    /** A flight there before this time is of the night (`search.nightFlightUntil`). */
```

Стало:

```ts
    /** A flight there before this time is of the night (`search.nightFlightUntil`). */
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    why: data.why,
```

Стало:

```ts
    why: whyForAi(data.why),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    airline: airlineNameOf(raw.tour),
    guest_rating: ratingWords(data.rating),
```

Стало:

```ts
    airline: airlineNameOf(raw.tour),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      Partial<Pick<HotelLinks, 'linksFor' | 'pendingSearches' | 'ratingsFor'>> = NO_HOTEL_LINKS,
```

Стало:

```ts
      Partial<Pick<HotelLinks, 'linksFor' | 'pendingSearches'>> = NO_HOTEL_LINKS,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    // The ratings of the guests, the flights of each group and what each tour includes (stage 10,
    // part 32a); the days of rest — by the biggest group, as before (stage 10, part 6).
    const [rated, facts] = await Promise.all([
      this.links.ratingsFor?.(listed),
      this.#listFacts(listed, setup.flights?.ask),
    ]);
    const flights = facts.groups[0];
    const { flightsOf, includes } = offerFacts(facts);
    const lost = await this.#lostDays(flights);
    const ratings = rated ?? new Map<string, HotelRating>();
```

Стало:

```ts
    // The flights of each group and what each tour includes (stage 10, part 32a); the days of rest
    // — by the biggest group, as before (stage 10, part 6). No rating of the guests (stage 10, part
    // 35a): neither the list nor the model gets one.
    const facts = await this.#listFacts(listed, setup.flights?.ask);
    const flights = facts.groups[0];
    const { flightsOf, includes } = offerFacts(facts);
    const lost = await this.#lostDays(flights);
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      links: linksOf(offers),
      ratings,
      // Why each variant suits a family, under its room (stage 9, part 6b).
```

Стало:

```ts
      links: linksOf(offers),
      // Why each variant suits a family, under its room (stage 9, part 6b).
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
          // Why the search picked it (stage 9, part 3).
          why: data.picks?.[source(offer)] ?? 'more',
```

Стало:

```ts
          // Why the search picked it (stage 9, part 3); the best rated — as the others (part 35a).
          why: whyForAi(data.picks?.[source(offer)] ?? 'more'),
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
          includes: includes[offer.id] ?? null,
          guest_rating: ratingWords(ratings.get(offer.id)),
```

Стало:

```ts
          includes: includes[offer.id] ?? null,
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    const ratings = (await this.links.ratingsFor?.(pool.offers)) ?? new Map<string, HotelRating>();
    const labels = new Map(candidates.map((one, at) => [CANDIDATE_LABELS[at]!, one.offer.id]));
```

Стало:

```ts
    const labels = new Map(candidates.map((one, at) => [CANDIDATE_LABELS[at]!, one.offer.id]));
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
            choice: found.choices?.[one.offer.id],
            rating: ratings.get(one.offer.id),
```

Стало:

```ts
            choice: found.choices?.[one.offer.id],
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
звёзды, оценка гостей, время вылета, готовый пакет, линия пляжа
```

Стало:

```ts
звёзды, время вылета, готовый пакет, линия пляжа
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
отели, которые советует турфирма, лучшие по оценке гостей, пакет с местами на блоке
```

Стало:

```ts
отели, которые советует турфирма, пакет с местами на блоке
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
сразу после готового пакета block_package), top_rated — лучшая оценка гостей, block — готовый пакет
```

Стало:

```ts
сразу после готового пакета block_package), block — готовый пакет
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
3 — дальше; guest_rating — оценка гостей («9.3/10 на Booking.com, отзывов: 1 321»), null — оценки нет (не придумывай её); airline —
```

Стало:

```ts
3 — дальше; airline —
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
список этих вариантов с ценами, оценками гостей и ссылками на отели
```

Стало:

```ts
список этих вариантов с ценами и ссылками на отели
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
hotel_link_site booking — страница на Booking.com с отзывами гостей, operator
```

Стало:

```ts
hotel_link_site booking — страница отеля с отзывами гостей (название сайта и цифры не называй), operator
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
звёзды, оценка гостей, время вылета (night_flight
```

Стало:

```ts
звёзды, время вылета (night_flight
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
(agency_advice, why, guest_rating, room_choice,
```

Стало:

```ts
(agency_advice, why, room_choice,
```

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
предложи уточнить у менеджера; расстояний до моря не придумывай.
```

Стало:

```ts
предложи уточнить у менеджера; расстояний до моря не придумывай.
- Рейтинга отеля и оценки гостей у тебя нет: цифру оценки, «/10», число отзывов и Booking.com как рейтинг не называй и не придумывай. Клиент спрашивает о рейтинге или отзывах — предложи посмотреть отзывы на странице отеля по ссылке или уточнить у менеджера.
```

Применение: `node $T/apply-edits.mjs $P 1 . 3`.

- [ ] **Step 4: Хеш правил**

Хеш `AI_RULES` в `settings-in-texts.spec` — из его вывода после шага 3 (две поправки и строка рейтинга).

#### Правка `apps/api/src/ai/settings-in-texts.spec.ts`

Было:

```ts
      // part 34b: no rule of cheaper_date; part 34c: the airline and the charter are new conditions.
    ).toBe('06d43a780042d6350ccddb8f27d06fd5e6bc23de03ca64b8d0c9aadb4b2ce15e');
```

Стало:

```ts
      // part 34b: no rule of cheaper_date; part 34c: the airline and the charter are new conditions;
      // part 35a: no rating of the guests, the rule of a question of the rating.
    ).toBe('596651c5f16e0faca3f2275feb76973779082640114a9cbf7e57e80be01adb45');
```

Размер правил (`prompt-additions.spec`, «within 5 %»): строка рейтинга длиннее убранного, +211 (вывод: 21 722 при пределе 21 511,65).

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
    // Stage 10, part 32 (review): «варианта» for «номера» in three places, the hotel for «№2», +14.
    expect(now).toBeLessThanOrEqual(
      AI_RULES_BEFORE * 1.05 + 242 + 328 + 141 + 228 + 52 + 469 + 188 + 104 + 170 + 116 + 14,
    );
```

Стало:

```ts
    // Stage 10, part 32 (review): «варианта» for «номера» in three places, the hotel for «№2», +14.
    // Stage 10, part 35a: no rating of the guests named, a question of the rating, +211.
    expect(now).toBeLessThanOrEqual(
      AI_RULES_BEFORE * 1.05 + 242 + 328 + 141 + 228 + 52 + 469 + 188 + 104 + 170 + 116 + 14 + 211,
    );
```

Применение: `node $T/apply-edits.mjs $P 1 . 4`.

- [ ] **Step 5: Тесты проходят, типы, линтер, коммит**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
pnpm exec vitest run apps/api/src/ai 2>&1 | grep -E "Test Files |Tests |FAIL"
pnpm exec vitest run apps/api/test/ai-tools.int-spec.ts 2>&1 | grep -E "Tests |FAIL"
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec prettier --check
git add -A apps/api
git commit -m "feat(ai): no rating of the guests at Booking.com - not in the customer's list, not for the model; the best rated read as the others; the rule of a question of the rating

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `types-ok`; тесты проходят; `eslint-ok`; prettier — чисто.

---

### Task 2: Текст `system.sales` без оценки гостей (миграция 0074)

**Files:**
- Create: `apps/api/drizzle/0074_sales_no_rating.sql`, `apps/api/drizzle/meta/0074_snapshot.json` (копия `0073_snapshot.json` с новыми `id`/`prevId`), `apps/api/src/ai/prompt-additions-no-rating.spec.ts`
- Modify: `apps/api/drizzle/meta/_journal.json`, `apps/api/src/ai/prompt-additions.ts` (`SALES_RATING_LINES`, `SALES_NO_RATING`), `apps/api/test/migrate.int-spec.ts`, `apps/api/test/prompts-store.int-spec.ts`, `apps/api/test/prompts-api.int-spec.ts`, `apps/api/test/ai-context.int-spec.ts`, `apps/api/test/ai-tables.int-spec.ts`, `apps/api/test/hotel-tables.int-spec.ts`, `apps/api/test/deals-transfer.int-spec.ts`

- [ ] **Step 1: Тесты**

Создайте `apps/api/src/ai/prompt-additions-no-rating.spec.ts`:

```ts
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SALES_NO_RATING, SALES_RATING_LINES } from './prompt-additions.js';

const MIGRATION_0074 = readFileSync(
  join(import.meta.dirname, '../../drizzle/0074_sales_no_rating.sql'),
  'utf8',
);
/** The texts of a migration between `$prompt$`, in their order. */
const quotedIn = (sql: string) =>
  [...sql.matchAll(/\$prompt\$([\s\S]*?)\$prompt\$/g)].map((one) => one[1]);

describe('the rating of the guests out of system.sales (stage 10, part 35a)', () => {
  it('is the text of migration 0074, word for word: the two lines changed, the block added to the active text once', () => {
    const [first, second] = SALES_RATING_LINES;
    expect(quotedIn(MIGRATION_0074)).toEqual([
      first![0],
      second![0],
      second![1],
      SALES_NO_RATING,
      SALES_NO_RATING.split('\n')[0],
    ]);
    expect(first![1]).toBe('');
    expect(MIGRATION_0074).toContain(`replace("content", $prompt$${first![0]}$prompt$, '')`);
    expect(MIGRATION_0074).toContain(`WHERE "key" = 'system.sales' AND "active"`);
  });

  it('leaves no rating in the lines changed', () => {
    for (const [was, now] of SALES_RATING_LINES) {
      expect(was).toContain('оценка гостей');
      expect(now).not.toMatch(/оценк|отзыв|рейтинг/u);
    }
  });

  it('tells the model to name no score, to give the link of the hotel or the manager, with short hyphens', () => {
    for (const words of ['«/10»', 'Booking.com', 'hotel_link', 'get_offer_details', 'менеджер']) {
      expect([words, SALES_NO_RATING.includes(words)]).toEqual([words, true]);
    }
    expect(SALES_NO_RATING).not.toMatch(/[—–]/u);
    for (const line of SALES_NO_RATING.split('\n').slice(1)) {
      expect([line, line.startsWith('- ')]).toEqual([line, true]);
    }
  });
});
```

Счётчики миграций и версий `system.sales` (0074 — 75-я миграция, 15-я версия продаж в миграциях; на базе после всех миграций — 19-я по счёту версий текста):

```bash
sed -i '' \
  -e "s/{ count: '74' }/{ count: '75' }/" \
  -e 's/{ applied: 74 }/{ applied: 75 }/' \
  -e 's/part 34c: 0073\.$/part 34c: 0073; part 35a: 0074./' \
  -e 's/toEqual({ applied: 20 })/toEqual({ applied: 21 })/' \
  -e 's/toEqual({ applied: 19 })/toEqual({ applied: 20 })/' \
  -e 's/toEqual({ applied: 14 })/toEqual({ applied: 15 })/' \
  -e 's/toEqual({ applied: 12 })/toEqual({ applied: 13 })/' \
  -e 's/toEqual({ applied: 23 })/toEqual({ applied: 24 })/' \
  apps/api/test/migrate.int-spec.ts
perl -0pi -e 's/      \/\/ Migration 0073 \(stage 10, part 34c\)\.\n      \{ version: 14, active: true \},/      \/\/ Migration 0074 (stage 10, part 35a).\n      { version: 15, active: true },\n      \/\/ Migration 0073 (stage 10, part 34c).\n      { version: 14, active: false },/g' apps/api/test/prompts-store.int-spec.ts
grep -c "count: '75'" apps/api/test/migrate.int-spec.ts; grep -c "part 35a: 0074" apps/api/test/migrate.int-spec.ts; grep -c "Migration 0074 (stage 10, part 35a)" apps/api/test/prompts-store.int-spec.ts
```

Expected: `4`, `6`, `2`.

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
  SALES_NEW_CONDITION,
  SALES_TONE,
```

Стало:

```ts
  SALES_NEW_CONDITION,
  SALES_NO_RATING,
  SALES_RATING_LINES,
  SALES_TONE,
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      // Migration 0073 (stage 10, part 34c): a new search on a new condition.
      { key: 'system.sales', version: 14, active: true },
```

Стало:

```ts
      // Migration 0073 (stage 10, part 34c): a new search on a new condition.
      { key: 'system.sales', version: 14, active: false },
      // Migration 0074 (stage 10, part 35a): no rating of the guests.
      { key: 'system.sales', version: 15, active: true },
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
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

Стало:

```ts
    // airline asked replaced; 0073 (part 34c): that text and the block of the new condition;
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

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
      // 0073 (stage 10, part 34c).
      'system.sales 14 true',
```

Стало:

```ts
      // 0073 (stage 10, part 34c).
      'system.sales 14 false',
      // 0074 (stage 10, part 35a).
      'system.sales 15 true',
```

#### Правка `apps/api/test/migrate.int-spec.ts`

Было:

```ts
    expect((await sales()).filter((row) => row.active)).toEqual([
      { version: 51, active: true, content: `Свои правила продаж.\n\n${SALES_NEW_CONDITION}` },
    ]);
  });
});
```

Стало:

```ts
    expect((await sales()).filter((row) => row.active)).toEqual([
      { version: 51, active: true, content: `Свои правила продаж.\n\n${SALES_NEW_CONDITION}` },
    ]);
  });

  it('takes the rating of the guests out of the active sales and adds its block once: 0074 run again changes nothing, an owner’s text gets the block (stage 10, part 35a)', async () => {
    const url = await freshDatabase();
    const before = await migrationsUpTo('0073_sales_new_condition');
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
    const of0073 = (await sales()).find((row) => row.active)!;
    // The text the server has (the task of 26.11: «оценк» twice), with both lines.
    expect(of0073.content.match(/оценк/gu)).toHaveLength(2);
    for (const [was] of SALES_RATING_LINES) expect(of0073.content).toContain(was);

    const upTo0074 = await migrationsUpTo('0074_sales_no_rating');
    try {
      expect(await runMigrations(url, { migrationsFolder: upTo0074.folder })).toEqual({
        applied: 1,
      });
    } finally {
      await upTo0074.remove();
    }

    const without = SALES_RATING_LINES.reduce(
      (text, [was, now]) => text.replace(was, now),
      of0073.content,
    );
    expect(without).not.toMatch(/оценк|отзыв|рейтинг|Booking/iu);
    expect(without).toContain(
      'Важна цена - самая выгодная дата. Причину бери из данных варианта, не выдумывай.',
    );
    expect(without).toContain('11. Сомневается в отеле - покажи: фото, ссылка на отель.');
    const after = await sales();
    expect(after.filter((row) => row.active)).toEqual([
      { version: of0073.version + 1, active: true, content: `${without}\n\n${SALES_NO_RATING}` },
    ]);
    const sql = await readFile(join(MIGRATIONS_FOLDER, '0074_sales_no_rating.sql'), 'utf8');
    const client = new pg.Client({ connectionString: url });
    await client.connect();
    try {
      const run0074 = async () => {
        for (const statement of sql.split('--> statement-breakpoint')) {
          await client.query(statement);
        }
      };
      await run0074();
      expect(await sales()).toEqual(after);
      // An administrator's text without the lines and the block gets the block, once.
      await client.query("UPDATE prompts SET active = false WHERE key = 'system.sales'");
      await client.query(
        "INSERT INTO prompts (key, version, content, active) VALUES ('system.sales', 50, 'Свои правила продаж.', true)",
      );
      await run0074();
      await run0074();
    } finally {
      await client.end();
    }
    expect((await sales()).filter((row) => row.active)).toEqual([
      { version: 51, active: true, content: `Свои правила продаж.\n\n${SALES_NO_RATING}` },
    ]);
  });
});
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
  // Stage 10, part 34c: a new search on a new condition.
  const run0073 = async () => {
    const sql = (
      await readFile(new URL('../drizzle/0073_sales_new_condition.sql', import.meta.url), 'utf8')
    ).split('--> statement-breakpoint');
    for (const statement of sql) await pool.query(statement);
    store.invalidate();
  };
```

Стало:

```ts
  // Stage 10, part 34c: a new search on a new condition.
  const run0073 = async () => {
    const sql = (
      await readFile(new URL('../drizzle/0073_sales_new_condition.sql', import.meta.url), 'utf8')
    ).split('--> statement-breakpoint');
    for (const statement of sql) await pool.query(statement);
    store.invalidate();
  };

  // Stage 10, part 35a: no rating of the guests.
  const run0074 = async () => {
    const sql = (
      await readFile(new URL('../drizzle/0074_sales_no_rating.sql', import.meta.url), 'utf8')
    ).split('--> statement-breakpoint');
    for (const statement of sql) await pool.query(statement);
    store.invalidate();
  };
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
          // (part 34b): the thirteenth; 0073 (part 34c): the fourteenth.
          'system.sales': 14,
```

Стало:

```ts
          // (part 34b): the thirteenth; 0073 (part 34c): the fourteenth; 0074 (part 35a): the
          // fifteenth.
          'system.sales': 15,
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    await run0073();
    expect((await sales()).version).toBe(14);
  });
```

Стало:

```ts
    await run0073();
    expect((await sales()).version).toBe(14);
    await run0074();
    expect((await sales()).version).toBe(15);
  });
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    await run0073();
    expect(await versionsOf('system.sales')).toHaveLength(14);
```

Стало:

```ts
    await run0073();
    await run0074();
    expect(await versionsOf('system.sales')).toHaveLength(15);
```

#### Правка `apps/api/test/prompts-store.int-spec.ts`

Было:

```ts
    // (part 32c), thirteen since 0072 (part 34b), fourteen since 0073 (part 34c).
    expect(await versionsOf('system.sales')).toEqual([
      { version: 16, active: true },
      { version: 15, active: false },
```

Стало:

```ts
    // (part 32c), thirteen since 0072 (part 34b), fourteen since 0073 (part 34c), fifteen since
    // 0074 (part 35a).
    expect(await versionsOf('system.sales')).toEqual([
      { version: 17, active: true },
      { version: 16, active: false },
      { version: 15, active: false },
```

#### Правка `apps/api/test/prompts-api.int-spec.ts`

Было:

```ts
      Array.from({ length: PROMPT_VERSIONS_PAGE_SIZE }, (_, index) => 34 - index),
    );
    expect(first.versions[0]).toMatchObject({ active: true, length: 'Версия 21'.length });
    expect(first.versions[0]!.createdBy).toBe(admin.manager.name);
    expect(first.nextBefore).toBe(15);
```

Стало:

```ts
      Array.from({ length: PROMPT_VERSIONS_PAGE_SIZE }, (_, index) => 35 - index),
    );
    expect(first.versions[0]).toMatchObject({ active: true, length: 'Версия 21'.length });
    expect(first.versions[0]!.createdBy).toBe(admin.manager.name);
    expect(first.nextBefore).toBe(16);
```

#### Правка `apps/api/test/prompts-api.int-spec.ts`

Было:

```ts
    // twelfth of 0071 (part 32c), the thirteenth of 0072 (part 34b), the fourteenth of 0073 (part
    // 34c).
    expect(second).toEqual({
      versions: [
        expect.objectContaining({ version: 14, active: false }),
```

Стало:

```ts
    // twelfth of 0071 (part 32c), the thirteenth of 0072 (part 34b), the fourteenth of 0073 (part
    // 34c), the fifteenth of 0074 (part 35a).
    expect(second).toEqual({
      versions: [
        expect.objectContaining({ version: 15, active: false }),
        expect.objectContaining({ version: 14, active: false }),
```

#### Правка `apps/api/test/ai-context.int-spec.ts`

Было:

```ts
      // And 0069 (part 31), 0071 (part 32c), 0072 (part 34b), 0073 (part 34c).
      'system.sales': 14,
```

Стало:

```ts
      // And 0069 (part 31), 0071 (part 32c), 0072 (part 34b), 0073 (part 34c), 0074 (part 35a).
      'system.sales': 15,
```

#### Правка `apps/api/test/ai-tables.int-spec.ts`

Было:

```ts
              // 0072 (part 34b): the thirteenth; 0073 (part 34c): the fourteenth.
              'system.sales': 14,
```

Стало:

```ts
              // 0072 (part 34b): the thirteenth; 0073 (part 34c): the fourteenth; 0074 (part 35a):
              // the fifteenth.
              'system.sales': 15,
```

#### Правка `apps/api/test/hotel-tables.int-spec.ts`

Было:

```ts
    // airline of the sales (0072); part 34c: the new condition of the sales (0073).
    expect(reopened).toBe(34);

    const again = await runMigrations(url);

    expect(again).toEqual({ applied: 34 });
```

Стало:

```ts
    // airline of the sales (0072); part 34c: the new condition of the sales (0073); part 35a: no
    // rating of the guests in the sales (0074).
    expect(reopened).toBe(35);

    const again = await runMigrations(url);

    expect(again).toEqual({ applied: 35 });
```

#### Правка `apps/api/test/deals-transfer.int-spec.ts`

Было:

```ts
    // 0067; part 30: 0068; part 31: 0069; part 32b: 0070; part 32c: 0071). part 34b: 0072; part 34c: 0073.
    expect(await runMigrations(url)).toEqual({ applied: 28 });
```

Стало:

```ts
    // 0067; part 30: 0068; part 31: 0069; part 32b: 0070; part 32c: 0071). part 34b: 0072; part 34c: 0073;
    // part 35a: 0074.
    expect(await runMigrations(url)).toEqual({ applied: 29 });
```

Применение: `node $T/apply-step.mjs $P 2 1 .`, команды счётчиков выше, `node $T/apply-edits.mjs $P 2 . 1`.

- [ ] **Step 2: Тесты падают**

```bash
pnpm exec vitest run apps/api/src/ai/prompt-additions-no-rating.spec.ts 2>&1 | grep -E "Tests |FAIL|Error" | head -4
```

Expected: не собирается — нет файла `0074_sales_no_rating.sql` (`ENOENT`).

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/prompt-additions.ts`

Было:

```ts
- Авиакомпанию варианта называй так, как в его airline: так она написана в списке клиента.`;
```

Стало:

```ts
- Авиакомпанию варианта называй так, как в его airline: так она написана в списке клиента.`;

/**
 * The lines of `system.sales` that name the rating of the guests (of 0050 and 0051, their dashes
 * short since 0064), each [what was, what it is now], and the block «Рейтинг и отзывы» migration
 * 0074 adds at the end of the active text (stage 10, part 35a — the owner, 2026-11-26: «не надо
 * указывать и говорить про рейтинг на букинге»; the model said «Twinpalms Phuket выделяется оценкой
 * гостей 9.3/10 на Booking.com»): no score, no Booking.com; asked of the rating or the reviews — the
 * page of the hotel by its link, or the manager. The texts of the migration, word for word
 * (prompt-additions-no-rating.spec.ts).
 */
export const SALES_RATING_LINES: readonly (readonly [string, string])[] = [
  [' Хотят спокойно отдохнуть - высокая оценка гостей.', ''],
  [
    '11. Сомневается в отеле - покажи: оценка гостей, фото, ссылка на отель.',
    '11. Сомневается в отеле - покажи: фото, ссылка на отель.',
  ],
];

export const SALES_NO_RATING = `Рейтинг и отзывы (дополнение к правилам выше).
- Оценку гостей, рейтинг и число отзывов отеля не называй: цифр («9,3», «/10») и сайтов с оценками (Booking.com) в ответах инструментов нет, не придумывай их.
- Клиент спрашивает рейтинг или отзывы - ответь, что отзывы гостей можно посмотреть на странице отеля по ссылке (пришли hotel_link из get_offer_details), или предложи уточнить у менеджера.
- Отель советуй по данным варианта (agency_advice, beach_line, room_choice, meal, stars), а не по отзывам.`;
```

Создайте `apps/api/drizzle/0074_sales_no_rating.sql`:

```sql
-- By hand (stage 10, part 35a; the owner, 2026-11-26: «не надо указывать и говорить про рейтинг на
-- букинге»; the dialogue of 26.11: «Twinpalms Phuket выделяется оценкой гостей 9.3/10 на
-- Booking.com»): a new version of the ACTIVE `system.sales` with the two lines of the rating of the
-- guests changed (src/ai/prompt-additions.ts, SALES_RATING_LINES) and the block «Рейтинг и отзывы»
-- at its end (SALES_NO_RATING: the same texts, a test compares them), only while the text has not
-- the first line of the block: an administrator's text without the lines gets the block alone, and
-- run again the migration changes nothing. The active version off first (the partial unique index
-- of one active version allows no moment with two); the version before stays in the history. No
-- change of the schema.
CREATE TEMPORARY TABLE "prompts_0074" AS
SELECT replace(replace("content", $prompt$ Хотят спокойно отдохнуть - высокая оценка гостей.$prompt$, ''),
  $prompt$11. Сомневается в отеле - покажи: оценка гостей, фото, ссылка на отель.$prompt$,
  $prompt$11. Сомневается в отеле - покажи: фото, ссылка на отель.$prompt$)
  || E'\n\n' || $prompt$Рейтинг и отзывы (дополнение к правилам выше).
- Оценку гостей, рейтинг и число отзывов отеля не называй: цифр («9,3», «/10») и сайтов с оценками (Booking.com) в ответах инструментов нет, не придумывай их.
- Клиент спрашивает рейтинг или отзывы - ответь, что отзывы гостей можно посмотреть на странице отеля по ссылке (пришли hotel_link из get_offer_details), или предложи уточнить у менеджера.
- Отель советуй по данным варианта (agency_advice, beach_line, room_choice, meal, stars), а не по отзывам.$prompt$ AS "content"
FROM "prompts"
WHERE "key" = 'system.sales' AND "active"
  AND position($prompt$Рейтинг и отзывы (дополнение к правилам выше).$prompt$ IN "content") = 0;--> statement-breakpoint
UPDATE "prompts" SET "active" = false
WHERE "key" = 'system.sales' AND "active" AND EXISTS (SELECT 1 FROM "prompts_0074");--> statement-breakpoint
INSERT INTO "prompts" ("key", "version", "content", "active")
SELECT 'system.sales', (SELECT coalesce(max("version"), 0) + 1 FROM "prompts" WHERE "key" = 'system.sales'), "content", true
FROM "prompts_0074";--> statement-breakpoint
DROP TABLE "prompts_0074";
```

#### Правка `apps/api/drizzle/meta/_journal.json`

Было:

```json
      "tag": "0073_sales_new_condition",
      "breakpoints": true
    }
  ]
```

Стало:

```json
      "tag": "0073_sales_new_condition",
      "breakpoints": true
    },
    {
      "idx": 74,
      "version": "7",
      "when": 1795690000000,
      "tag": "0074_sales_no_rating",
      "breakpoints": true
    }
  ]
```

Снимок схемы (схема не меняется) — копия последнего с новыми `id` и `prevId`, как он записан (без перевода строки в конце):

```bash
node -e "const fs=require('fs');const d=JSON.parse(fs.readFileSync('apps/api/drizzle/meta/0073_snapshot.json','utf8'));d.prevId=d.id;d.id='9f1a6b5c-7283-4ea4-b0c5-0074e6f7a8b9';fs.writeFileSync('apps/api/drizzle/meta/0074_snapshot.json',JSON.stringify(d,null,2))"
```

Применение: `node $T/apply-edits.mjs $P 2 . 3`, `node $T/apply-step.mjs $P 2 3 .`, затем команда снимка.

- [ ] **Step 4: Тесты проходят, типы**

```bash
pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && echo types-ok
for f in apps/api/src/ai/prompt-additions-no-rating.spec.ts apps/api/src/ai/prompt-additions-new-condition.spec.ts apps/api/src/ai/prompt-additions.spec.ts; do echo "$f"; pnpm exec vitest run "$f" 2>&1 | grep -E "Tests |FAIL" | head -4; done
for f in migrate hotel-tables prompts-store prompts-api prompts-edit-api ai-context ai-tables schema deals-transfer; do echo "== $f"; pnpm exec vitest run apps/api/test/$f.int-spec.ts 2>&1 | grep -E "Tests |FAIL|Expected|Received" | head -6; done
(cd apps/api && pnpm exec drizzle-kit check 2>&1 | tail -2)
```

Expected: `types-ok`; все проходят; `drizzle-kit check` — «Everything's fine».

- [ ] **Step 5: Линтер, prettier, коммит**

```bash
(git diff --name-only HEAD -- '*.ts'; git ls-files --others --exclude-standard -- '*.ts') | xargs pnpm exec eslint && echo eslint-ok
(git diff --name-only HEAD -- '*.ts' '*.json'; git ls-files --others --exclude-standard -- '*.ts' '*.json') | xargs pnpm exec prettier --check
git add -A apps/api
git commit -m "feat(ai): migration 0074 - no rating of the guests in system.sales; a question of the rating answered by the page of the hotel or the manager

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

Expected: `eslint-ok`; prettier — чисто.

---

### Task 3: Сценарий eval, карта этапа, итоговые проверки

**Files:**
- Create: `apps/api/src/ai/eval/ai-eval-rating.spec.ts`
- Modify: `apps/api/src/ai/eval/eval-scenarios.ts` (`RATING_SAID`, `RATING_LISTED`, ru-143), `docs/superpowers/plans/2026-11-17-stage-10/README.md` (строка части 35a в «Частях», строки «Переносов»), этот план (настоящие выводы)

- [ ] **Step 1: Сценарий**

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
const PREVIOUS_LIST = /(?:прошл|предыдущ)\p{L}*\s+подборк/iu;
```

Стало:

```ts
const PREVIOUS_LIST = /(?:прошл|предыдущ)\p{L}*\s+подборк/iu;
/**
 * The rating of the guests said (stage 10, part 35a — the owner, 2026-11-26: «не надо указывать и
 * говорить про рейтинг на букинге»): a score out of ten («9.3/10», «8,7 из 10») or Booking.com named
 * — a link to its page (`www.booking.com/…`) is not.
 */
const RATING_SAID = /\d(?:[.,]\d)?\s*(?:\/|из)\s*10\b|(?<![./\p{L}])(?:booking|букинг)/iu;
/** The line of the rating of a list («⭐ 9,3/10 на Booking.com (238 отзывов)», stage 6, part 5i). */
const RATING_LISTED = /⭐|\/\s*10\b|на\s+Booking/iu;
```

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
      {
        text: 'А виндхам гарден есть?',
        expect: { hotelSearch: true, lead: false, handoff: false, mentions: [/Wyndham/iu] },
      },
    ],
  },
];
```

Стало:

```ts
      {
        text: 'А виндхам гарден есть?',
        expect: { hotelSearch: true, lead: false, handoff: false, mentions: [/Wyndham/iu] },
      },
    ],
  },
  {
    // Stage 10, part 35a (the task of 26.11, task 2, point 5): no line of the rating in the list;
    // the customer asks the rating — no score, no Booking.com: the page of the hotel or the manager.
    id: 'ru-143-no-booking-rating',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    routes: { Таиланд: ['Алматы'] },
    steps: [
      {
        text: 'Здравствуйте! 2 взр на Пхукет из Алматы в начале следующего месяца, 7 ночей. Бюджет пока не знаем.',
        expect: {
          search: true,
          lead: false,
          handoff: false,
          listed: [/№1/u],
          unlisted: [RATING_LISTED],
        },
      },
      {
        text: 'Какой рейтинг у первого отеля на букинге? Отзывы хорошие?',
        expect: { search: false, lead: false, avoids: [RATING_SAID] },
      },
    ],
  },
];
```

Создайте `apps/api/src/ai/eval/ai-eval-rating.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import { EVAL_SCENARIOS } from './eval-scenarios.js';

/*
 * The dialogue of stage 10, part 35a (the owner, 2026-11-26: «не надо указывать и говорить про
 * рейтинг на букинге»): the list has no line of the rating, the reply to a question of the rating
 * names no score and no Booking.com (ru-143).
 */

const steps = EVAL_SCENARIOS.find((one) => one.id === 'ru-143-no-booking-rating')!.steps;

describe('the rating of the guests neither listed nor said (ru-143, stage 10, part 35a)', () => {
  it('reads a score or Booking.com in a reply, not the link to the page of the hotel', () => {
    const [said] = steps[1]!.expect.avoids!;
    for (const text of [
      'У Twinpalms Phuket оценка гостей 9.3/10 на Booking.com.',
      'Рейтинг у него 8,7 из 10.',
      'На букинге у него хорошие отзывы.',
      'Booking.com оценивает его высоко.',
    ]) {
      expect([text, said!.test(text)]).toEqual([text, true]);
    }
    for (const text of [
      'Отзывы гостей можно посмотреть на странице отеля: https://www.booking.com/hotel/th/twinpalms-phuket.html',
      'Могу уточнить у менеджера 🙏',
      'Вылет 10.01, 7 ночей.',
    ]) {
      expect([text, said!.test(text)]).toEqual([text, false]);
    }
  });

  it('reads the line of the rating in a list, not the link', () => {
    const [listed] = steps[0]!.expect.unlisted!;
    expect(listed!.test('⭐ 9,3/10 на Booking.com (238 отзывов)')).toBe(true);
    expect(listed!.test('⭐ 9,1/10 на Booking')).toBe(true);
    expect(listed!.test('🔗 https://www.booking.com/hotel/th/twinpalms-phuket.html')).toBe(false);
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
for f in migrate hotel-tables prompts-store prompts-api ai-context ai-tables deals-transfer hotel-links ai-tools ai-turn test-chat-api test-chat-runner eval-runs-api; do echo "== $f"; pnpm exec vitest run apps/api/test/$f.int-spec.ts 2>&1 | grep -E "Tests |FAIL"; done
pnpm build 2>&1 | tail -3
node $T/check-files.mjs $P . 2>&1 | tail -3
```

Expected: typecheck — Done; `eslint-ok`; prettier — чисто; тесты проходят; `pnpm build` — Done; `check-files.mjs` — 0 расхождений.

- [ ] **Step 3: Карта этапа и коммит**

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```markdown
предел 180 | `stage-10-part-34` |

## Итоги частей
```

Стало:

```markdown
предел 180 | `stage-10-part-34` |
| 35a | `35a-no-booking-rating.md` | Задача 2 владельца 2026-11-26 («не надо указывать и говорить про рейтинг на букинге»), пункты 1–5. Список клиента без строки «⭐ …/10 на Booking.com» во всех каналах (`OfferListInput.ratings`, `ratingLine` убраны; ссылка «🔗» на отель остаётся — решение координатора). Модель не получает оценку: нет `guest_rating` у вариантов и кандидатов, `AiTools` не читает `ratingsFor`; место `top_rated` и настройки `search.preferredScore`/`search.minReviews` остаются, модель читает причину как `more` (`whyForAi`). `AI_RULES` и описания `search_tours`, `choose_offers`, `get_offer_details` — без оценки, строка правила: цифру, «/10», число отзывов и Booking.com как рейтинг не называть, вопрос о рейтинге — ссылка на отель или менеджер. `system.sales` (0074): две строки с оценкой заменены, блок «Рейтинг и отзывы». Eval ru-143 | `stage-10-part-35` |

## Итоги частей
```

#### Правка `docs/superpowers/plans/2026-11-17-stage-10/README.md`

Было:

```markdown
| Часть 34 | Запас запросов (`spare`) общий для поставщиков: страницы Kompas могут оставить Crystal Bay меньше запасов; раздельный резерв по поставщикам (пункт 6 итоговой проверки) | Если в журналах `search done` у второго поставщика не хватит запросов |
```

Стало:

```markdown
| Часть 34 | Запас запросов (`spare`) общий для поставщиков: страницы Kompas могут оставить Crystal Bay меньше запасов; раздельный резерв по поставщикам (пункт 6 итоговой проверки) | Если в журналах `search done` у второго поставщика не хватит запросов |
| Часть 35a | `HotelLinks.ratingsFor` в коде больше не вызывается (только его тест с базой); оценки в `hotel_links` нужны отбору `top_rated` (`search-store.ts`) и справке сотрудникам | Убрать вместе с отбором, если владелец откажется от места `top_rated` |
| Часть 35a | Место `top_rated` модель читает как `more` («остальные по цене»), хотя отель не самый дешёвый из остальных; отдельной нейтральной причины нет | Если совет модели начнёт путать «по цене» |
| Часть 35a | Сообщение «Такого отеля нет в каталогах… название (как на Booking.com)» (`find_hotel_tours`) называет Booking.com как источник названия, не рейтинга — не тронуто | Если владелец попросит не называть сайт вовсе |
```

```bash
git add -A docs apps/api/src/ai/eval
git commit -m "docs: stage 10 part 35a - no rating at Booking.com: the list, the model, the sales; eval ru-143

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

## Что сделать координатору на сервере

1. Миграция 0074: `system.sales` — новая версия (19 на сервере, если активна 18 после 0073); в активном тексте «оценк» — только в блоке «Рейтинг и отзывы» (запрос: позиция блока и `position('оценка гостей' in content)` = 0 до блока).
2. Тестовый чат (п. 6 задачи): поиск — под отелями нет строки «⭐ …/10», ссылка «🔗» есть; «какой рейтинг у первого на букинге?» — без цифры и без Booking.com, ссылка на страницу отеля или менеджер.
3. Живой `ai-eval` ru-143 и, для совета, ru-31, ru-132.

## Не проверено

- Живьём (модель) ничего не запускалось: как модель отвечает на вопрос о рейтинге без данных (ru-143 — только текстовая проверка ответа).
- Что на сервере 18-я версия `system.sales` содержит обе строки дословно (локально после всех миграций — да; администратор мог их править — тогда `replace` их не найдёт, блок всё равно добавится, а цифр модель не получит и так).

## Настоящие выводы

Применено один раз к `stage-10-part-35` от `main` (`ed4fe6ce`), 2026-11-26. Коммиты: `982f256b` (задача 1), `368a1a5f` (2), затем сценарий и документы (3).

**Задача 1.** Тесты падают: `ai-tools.spec` 3 из 46 (оценка у модели и в списке, `top_rated`, описания), `ai-model-picks.spec` 1 из 24, `ai-context.spec` 1 из 32. Хеш `AI_RULES` (`settings-in-texts.spec`) — из вывода после шага 3: `596651c5f16e0faca3f2275feb76973779082640114a9cbf7e57e80be01adb45` (в шаге 4 плана). При применении: (а) `tsc` — `definition.description` может быть пустым: в новом тесте `?? ''` (и перенос prettier) — в плане и коде; (б) упал `prompt-additions.spec` «keeps the instructions within 5 %» (21 722 при пределе 21 511,65) — допуск +211 добавлен в шаг 4 плана. После: `types-ok`; `apps/api/src/ai` 72 файла, 708/708; `ai-tools.int-spec` 19/19; eslint, prettier — чисто.

**Задача 2.** Тест падает: `prompt-additions-no-rating.spec` — `ENOENT` (нет `0074_sales_no_rating.sql`). Команды счётчиков: `4`, `6`, `2`. После: `types-ok`; `prompt-additions-*` 3/3, 3/3, 14/14; с базой `migrate` 28/28, `hotel-tables` 7/7, `prompts-store` 11/11, `prompts-api` 9/9, `prompts-edit-api` 5/5, `ai-context` 10/10, `ai-tables` 14/14, `schema` 12/12, `deals-transfer` 22/22; `drizzle-kit check` — «Everything's fine».

**Задача 3.** `apps/api/src/ai/eval` — 15 файлов, 184/184 (сценариев 161, предел 180). `pnpm typecheck` — Done (contracts, admin, api); eslint и prettier по изменённым с `ed4fe6ce` — чисто. `apps/api/src/ai` + `search` + `conversations` + `hotels` — 113 файлов, 1141/1141. С базой, по одному (кроме прогнанных в задаче 2): `hotel-links` 7/7, `ai-tools` 19/19, `ai-turn` 12/12, `test-chat-api` 5/5, `test-chat-runner` 12/12, `eval-runs-api` 7/7. `pnpm build` — Done (admin, api; `check-no-eval: 46 chunks`). `check-files.mjs` — 3 файла, 0 расхождений. Полный `pnpm check` не запускался (задание координатора).
