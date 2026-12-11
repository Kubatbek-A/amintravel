# Этап 10, часть 94 — на даты клиента из его города вылетов нет: сразу список из запасного города

> Порядок — `docs/superpowers/PROCESS.md`. Вид части решает координатор; автор предлагает «часть с итоговой проверкой»: меняется список, который получает клиент (из другого города вылета), и число запросов к поставщикам. Миграций нет.

**Источник.** Решение владельца 2026-12-11 (дословно): «также след правило. когда по датам клиента бот не может найти вылеты, нужно поискать из алматы».

**Откуда код.** Текст написан сразу с полным кодом по `main` `7134d153` (последняя часть в `main` — 93); код отдельно не собирался. Применён один раз к рабочей ветке `claude/determined-mendel-z48lat` (перед началом `git merge --ff-only origin/main` — равна `main` `7134d153`), задача за задачей, коммит на задачу.

## Что выяснено (код `main` `7134d153`)

- `search_tours` (`#searchToursAsIs`): поиск из города клиента (`withStars`: звёзды запроса, пусто — без звёзд). Направление не продаётся из города клиента или все поставщики отказали — `#fallbackDeparture` (первый город `search.fallbackDepartures`, который продаёт направление) и тот же `withStars` оттуда; нашлось — обычный список с `departure_used`, `departure_changed: true`, `departure_note` (`moved`, `why` `not_sold`/`failed`). Не продаётся ниоткуда из настройки — `no_route` с `departures_with_route`.
- Пусто из города клиента на его даты (`found.total === 0`, ответ полный, без условия перелёта, не повторный «тихий» поиск части 93, не Новый год без события) — `emptyHere`: сначала `#otherLengths` (другие ночи рядом, `other_lengths`, если есть вылет на даты клиента), затем `#emptyWhy`: `emptyLook` (`no_flight_seats` — даты, где рейс полон; `nearest_dates` — ближайшие с местами) и **один поиск из первого города `other_departures`** (`searchFor({ ...asked, departure })`, ждёт не дольше `EMPTY_LOOK_MS` = 8 с) → `other_departure_found: { city, price_from }`. Списка оттуда клиент не получает: правило (`AI_RULES`, строка «- Время рейсов…») велит назвать город вторым предложением после `nearest_dates`.
- «Все найденные без мест на рейсе» — тот же случай: поиск отбрасывает варианты без мест (`total` = 0), `emptyLook` даёт их даты в `no_flight_seats`.
- С условием перелёта (`airline`, `charter_only`) пустой поиск даёт только `flight_dates` (ближайшие даты этого перелёта из города клиента), другой город не ищется. `searchFor` передаёт поставщику `airline`/`charterOnly` — поиск из другого города его учитывает.
- Признака «клиент просил только свой город» нет: `departure` модель передаёт и для «из Бишкека», и для «только из Бишкека». `SearchAsk` части 93 (`LastSearches`) города вылета не хранит — `carried_over` его не касается.
- `system.sales` («Вылет из другого города (departure_changed): не спрашивай, подходит ли он - список уходит сразу») с новым поведением согласен — миграция не нужна.

## Решения автора

1. **Тот же механизм, что у «не продаётся».** Переключение — это `moved` с новыми причинами (`empty`, `no_seats`, `no_flight`): тот же `head`, `departure_used`/`departure_changed`/`departure_note`, `setup.departure` (заголовок списка «… из Алматы», строки ✈️ части 93), `#nearFields(…, plain = false)`, выбор кандидатов моделью (`#withCandidates`).
2. **Один поиск из запасного города на случай.** В случае переключения поиск из запасного города идёт вместо прежнего поиска для `other_departure_found` (`#emptyWhy` получает `other = undefined`). Ищется так, как ищет обычный поиск (`withStars` от запроса клиента: звёзды, затем без них; условие перелёта, «дешевле», уровни цены, событие, «ещё отели»), — и ключ кэша тот же, что у поиска модели «из Алматы».
3. **Ждать до конца.** Поиск из запасного города для списка ждётся полностью (у него свой предел `search.deadlineSeconds`), а не 8 с: иначе список почти никогда не успел бы. Идёт одновременно с `emptyLook` / `flight_dates`.
4. **Когда не переключаться.** (а) `departure_only: true` — новый необязательный аргумент `search_tours` (поздний, `lateFields`): клиент сказал, что летит только из своего города или не хочет из другого; тогда — как раньше (8 с, `other_departure_found`). (б) Город поиска сам есть в `search.fallbackDepartures` (клиент уже ищет из запасного) — как раньше. (в) `other_lengths` на даты клиента (из его города вылет на эти даты есть, только другие ночи) — как раньше. (г) Из запасного тоже пусто или ответ без списка (только без питания, никто не размещает состав, выбор направления, все отели уже видел) — как раньше, с `other_departure_found`, если туры там есть. (д) Поиск неполный (`partial`), «тихий» поиск части 93 (до повтора без перенесённого фильтра), поиск нескольких номеров (`#roomsSearch` — поиск на каждый номер, не трогается), `find_hotel_tours`, `get_hotel_variants` — без изменений.
5. **Перелёт.** С `airline`/`charter_only` переключение тоже есть (условие уходит в поиск из запасного города), `flight_dates` — ближайшие даты этого перелёта из города клиента — остаются.
6. **Новый год без события** (`new_year` без `must_include`) — переключение тоже есть (ближайших дат у этого случая и раньше не было).
7. **Тексты.** `departure_note` собирается в коде: первая фраза — «Из Бишкека на эти даты вылетов нет.» / «… мест на рейсе уже нет.» (есть `no_flight_seats`) / «… нет вылетов с этим перелётом.»; затем «Варианты найдены с вылетом из Алматы. Скажи об этом клиенту первой строкой.»; есть ближайшие даты (`nearest_dates` или непустой `flight_dates`) — «Одной строкой после неё назови ближайшие вылеты из Бишкека (nearest_dates, flight_dates): даты и цену от, чтобы клиент мог выбрать.»; и прежнее «Список уходит клиенту сразу…: не спрашивай, подходит ли вылет, и не жди ответа». Города — из запроса и `departure_used`.
8. **Следующие поиски.** Код город вылета не запоминает: следующий `search_tours` без `departure` — снова из города клиента. Правило и описание: после `departure_changed` следующий поиск — снова из города клиента, если он сам не попросил другой; `departure_only: true` — в этом и следующих поисках. `carried_over` части 93 города не касается — согласовано.
9. **`other_departures`** при переключении не отдаётся (запасной город уже показан), как у прежнего `moved`.

## Global Constraints

1. После задачи — типы (`pnpm --filter @amin/contracts build`, `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`, `pnpm --filter @amin/admin typecheck`), тесты затронутых файлов. В конце части — `pnpm test:unit`, `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm build`; интеграционные затронутых файлов — на временной базе PostgreSQL 16.
2. Миграций нет; `system.sales` не меняется. Живых запросов к поставщикам и к модели нет.

Инструменты применения: `T=/tmp/claude-0/s/524875595464/scratchpad/tools`, `P=docs/superpowers/plans/2026-11-17-stage-10/94-almaty-when-no-departures.md`, рабочая папка — корень ветки; `STEP=<шаг> node $T/apply-plan.mjs $P <задача> .`.

---

### Task 1: Пустой поиск из города клиента — сразу список из запасного города

**Files:**
- Modify: `apps/api/src/ai/ai-tools.ts`
- Tests: `apps/api/src/ai/ai-empty-search.spec.ts`, `apps/api/src/ai/ai-tools.spec.ts`

- [ ] **Step 1: Тесты**

#### Правка `apps/api/src/ai/ai-empty-search.spec.ts`

Было:

```ts
import { EMPTY_LOOK_MS, type EmptyLook } from '../search/empty-look.js';
```

Стало:

```ts
import { EMPTY_LOOK_MS, type EmptyLook, type NearestDate } from '../search/empty-look.js';
import type { SearchOptions } from '../search/search.service.js';
```

#### Правка `apps/api/src/ai/ai-empty-search.spec.ts`

Было:

```ts
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;
```

Стало:

```ts
/** The settings of a test: these values, the rest their defaults. */
const settingsOf = (values: Partial<Record<SettingKey, unknown>> = {}) =>
  ({
    get: (key: SettingKey) =>
      Promise.resolve(Object.hasOwn(values, key) ? values[key] : settingDefinition(key).default),
  }) as never;
```

#### Правка `apps/api/src/ai/ai-empty-search.spec.ts`

Было:

```ts
/** The tools over a search that finds `bishkek` from Bishkek and `almaty` from Almaty. */
function toolsWith(
  bishkek: SearchResults,
  almaty: SearchResults | undefined,
  look: EmptyLook | 'throws' | undefined,
  slowAlmaty?: Promise<SearchResults>,
) {
  const searched: SearchQuery[] = [];
```

Стало:

```ts
/**
 * The tools over a search that finds `bishkek` from Bishkek and `almaty` from Almaty; `more` (stage
 * 10, part 94) — the settings of the test, the cities the direction is sold from, what other cities
 * find, the other lengths near the dates.
 */
function toolsWith(
  bishkek: SearchResults,
  almaty: SearchResults | undefined,
  look: EmptyLook | 'throws' | undefined,
  slowAlmaty?: Promise<SearchResults>,
  more: {
    settings?: Partial<Record<SettingKey, unknown>>;
    departures?: string[];
    from?: Readonly<Record<string, SearchResults>>;
    near?: NearestDate[];
  } = {},
) {
  const searched: SearchQuery[] = [];
  const options: (SearchOptions | undefined)[] = [];
```

#### Правка `apps/api/src/ai/ai-empty-search.spec.ts`

Было:

```ts
      search: (query) => {
        searched.push(query);
        return query.departure === 'Бишкек'
          ? Promise.resolve(bishkek)
          : (slowAlmaty ?? Promise.resolve(almaty ?? bishkek));
      },
      departuresTo: () => Promise.resolve(['Бишкек', 'Алматы']),
```

Стало:

```ts
      search: (query, asked) => {
        searched.push(query);
        options.push(asked);
        const other = more.from?.[query.departure];
        if (other !== undefined) return Promise.resolve(other);
        return query.departure === 'Бишкек'
          ? Promise.resolve(bishkek)
          : (slowAlmaty ?? Promise.resolve(almaty ?? bishkek));
      },
      departuresTo: () => Promise.resolve(more.departures ?? ['Бишкек', 'Алматы']),
      ...(more.near === undefined
        ? {}
        : { nearDates: () => Promise.resolve({ rows: more.near!, requests: 1 }) }),
```

#### Правка `apps/api/src/ai/ai-empty-search.spec.ts`

Было:

```ts
    settings,
    { create: unused },
    { active: unused },
  );
  return { tools, searched, looked };
}
```

Стало:

```ts
    settingsOf(more.settings),
    { create: unused },
    { active: unused },
  );
  return { tools, searched, looked, options };
}
```

#### Правка `apps/api/src/ai/ai-empty-search.spec.ts`

Было:

```ts
  occasion: null,
});

describe('an empty search from the customer’s city (stage 10, part 9)', () => {
  it('tells why, the nearest dates with seats and the other city that has tours', async () => {
    const { tools, searched, looked } = toolsWith(resultsOf([]), resultsOf([OFFER]), LOOK);

    const result = await tools.call('search_tours', HAINAN, CONTEXT);

    expect(result.output['status']).toBe('nothing_found');
```

Стало:

```ts
  occasion: null,
});
/** Hainan, the customer flies only from his city (stage 10, part 94). */
const ONLY_HOME = JSON.stringify({ ...JSON.parse(HAINAN), departure_only: true });

describe('an empty search from the customer’s city (stage 10, part 9)', () => {
  it('tells why, the nearest dates with seats and the other city that has tours — the customer flies only from his city (stage 10, part 94)', async () => {
    const { tools, searched, looked } = toolsWith(resultsOf([]), resultsOf([OFFER]), LOOK);

    const result = await tools.call('search_tours', ONLY_HOME, CONTEXT);

    expect(result.output['status']).toBe('nothing_found');
    expect(result.output).not.toHaveProperty('departure_changed');
```

#### Правка `apps/api/src/ai/ai-empty-search.spec.ts`

Было:

```ts
      const { tools } = toolsWith(resultsOf([]), undefined, LOOK, never);

      const pending = tools.call('search_tours', HAINAN, CONTEXT);
```

Стало:

```ts
      const { tools } = toolsWith(resultsOf([]), undefined, LOOK, never);

      const pending = tools.call('search_tours', ONLY_HOME, CONTEXT);
```

#### Правка `apps/api/src/ai/ai-empty-search.spec.ts`

Было:

```ts
describe('a search no hotel of which holds the party (stage 10, part 92)', () => {
```

Стало:

```ts
describe('nothing from the customer’s city on his dates: the list from the city of the setting (stage 10, part 94)', () => {
  it('shows the list from Almaty at once — one search from there, the full flight and the nearest dates of Bishkek kept', async () => {
    const { tools, searched } = toolsWith(resultsOf([]), resultsOf([OFFER]), LOOK);

    const result = await tools.call('search_tours', HAINAN, CONTEXT);

    expect(result.output).toMatchObject({
      status: 'found',
      found: 1,
      departure_used: 'Алматы',
      departure_changed: true,
      no_flight_seats: ['2026-12-30'],
    });
    expect(result.output['nearest_dates']).toEqual([
      {
        check_in: '2027-01-06',
        nights: 7,
        price_from: formatMoney(1_187, 'USD'),
        other_period: true,
      },
    ]);
    expect(result.output['departure_note']).toBe(
      'Из Бишкека на эти даты мест на рейсе уже нет. Варианты найдены с вылетом из Алматы. Скажи об этом клиенту первой строкой. Одной строкой после неё назови ближайшие вылеты из Бишкека (nearest_dates, flight_dates): даты и цену от, чтобы клиент мог выбрать. Список уходит клиенту сразу, перед твоим сообщением: не спрашивай, подходит ли вылет, и не жди ответа.',
    );
    expect(result.output).not.toHaveProperty('other_departure_found');
    expect(result.output).not.toHaveProperty('other_departures');
    expect(result.output).toHaveProperty('offers');
    // One search from Almaty, as the model would make it: the stars of the request.
    expect(searched.map((query) => query.departure)).toEqual(['Бишкек', 'Бишкек', 'Алматы']);
    expect(searched[2]).toMatchObject({ departure: 'Алматы', stars: [4, 5] });
  });

  it('says there are no departures when no flight is full, and nothing of the nearest dates when none', async () => {
    const { tools } = toolsWith(resultsOf([]), resultsOf([OFFER]), { noSeats: [], nearest: [] });

    const result = await tools.call('search_tours', HAINAN, CONTEXT);

    expect(result.output['departure_note']).toBe(
      'Из Бишкека на эти даты вылетов нет. Варианты найдены с вылетом из Алматы. Скажи об этом клиенту первой строкой. Список уходит клиенту сразу, перед твоим сообщением: не спрашивай, подходит ли вылет, и не жди ответа.',
    );
    expect(result.output).not.toHaveProperty('nearest_dates');
    expect(result.output).not.toHaveProperty('no_flight_seats');
  });

  it('waits for the search from Almaty beyond the limit of the look', async () => {
    vi.useFakeTimers();
    try {
      const late = new Promise<SearchResults>((resolve) => {
        setTimeout(() => resolve(resultsOf([OFFER])), EMPTY_LOOK_MS + 5_000);
      });
      const { tools } = toolsWith(resultsOf([]), undefined, LOOK, late);

      const pending = tools.call('search_tours', HAINAN, CONTEXT);
      await vi.advanceTimersByTimeAsync(EMPTY_LOOK_MS + 5_001);
      const result = await pending;

      expect(result.output).toMatchObject({ status: 'found', departure_used: 'Алматы' });
      expect(result.output['no_flight_seats']).toEqual(['2026-12-30']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the answer of before when Almaty has nothing either', async () => {
    const { tools, searched } = toolsWith(resultsOf([]), resultsOf([]), LOOK);

    const result = await tools.call('search_tours', HAINAN, CONTEXT);

    expect(result.output['status']).toBe('nothing_found');
    expect(result.output['no_flight_seats']).toEqual(['2026-12-30']);
    expect(result.output['nearest_dates']).toHaveLength(1);
    expect(result.output['other_departures']).toEqual(['Алматы']);
    expect(result.output).not.toHaveProperty('departure_changed');
    expect(result.output).not.toHaveProperty('other_departure_found');
    // From Almaty as from Bishkek: the stars of the request, then any.
    expect(searched.map((query) => [query.departure, query.stars])).toEqual([
      ['Бишкек', [4, 5]],
      ['Бишкек', []],
      ['Алматы', [4, 5]],
      ['Алматы', []],
    ]);
  });

  it('does not switch a search from a city of the setting: the next city is named as before', async () => {
    const { tools, searched } = toolsWith(resultsOf([]), resultsOf([]), LOOK, undefined, {
      settings: { 'search.fallbackDepartures': { cities: 'Алматы, Ташкент' } },
      departures: ['Бишкек', 'Алматы', 'Ташкент'],
      from: { Ташкент: resultsOf([OFFER]) },
    });
    const input = JSON.stringify({ ...JSON.parse(HAINAN), departure: 'Алматы' });

    const result = await tools.call('search_tours', input, CONTEXT);

    expect(result.output['status']).toBe('nothing_found');
    expect(result.output).not.toHaveProperty('departure_changed');
    expect(result.output['other_departures']).toEqual(['Ташкент']);
    expect(result.output['other_departure_found']).toEqual({
      city: 'Ташкент',
      price_from: formatMoney(1_266, 'USD'),
    });
    expect(searched.map((query) => query.departure)).toEqual(['Алматы', 'Алматы', 'Ташкент']);
  });

  it('does not switch when the customer’s city has the dates in other lengths', async () => {
    const { tools } = toolsWith(resultsOf([]), resultsOf([OFFER]), LOOK, undefined, {
      near: [{ checkIn: '2026-12-30', nights: 6, price: 1_100, currency: 'USD', priceKgs: null }],
    });

    const result = await tools.call('search_tours', HAINAN, CONTEXT);

    expect(result.output['status']).toBe('nothing_found');
    expect(result.output['other_lengths']).toHaveLength(1);
    expect(result.output).not.toHaveProperty('departure_changed');
    expect(result.output['other_departure_found']).toEqual({
      city: 'Алматы',
      price_from: formatMoney(1_266, 'USD'),
    });
  });

  it('names Almaty as before when its answer is no list to show', async () => {
    const roomOnly = { ...resultsOf([OFFER]), onlyRoomOnly: true } as SearchResults;
    const { tools } = toolsWith(resultsOf([]), roomOnly, LOOK);

    const result = await tools.call('search_tours', HAINAN, CONTEXT);

    expect(result.output['status']).toBe('nothing_found');
    expect(result.output).not.toHaveProperty('departure_changed');
    expect(result.output['other_departure_found']).toEqual({
      city: 'Алматы',
      price_from: formatMoney(1_266, 'USD'),
    });
  });

  it('keeps the airline and the charter asked in the search from Almaty', async () => {
    const cases = [
      [{ airline: 'Air Astana' }, { airline: 'Air Astana' }],
      [{ charter_only: true }, { charterOnly: true }],
    ] as const;
    for (const [asked, option] of cases) {
      const { tools, searched, options, looked } = toolsWith(
        resultsOf([]),
        resultsOf([OFFER]),
        LOOK,
      );
      const input = JSON.stringify({ ...JSON.parse(HAINAN), ...asked });

      const result = await tools.call('search_tours', input, CONTEXT);

      expect(result.output).toMatchObject({
        status: 'found',
        departure_used: 'Алматы',
        departure_changed: true,
      });
      expect(String(result.output['departure_note'])).toContain(
        'Из Бишкека на эти даты нет вылетов с этим перелётом. Варианты найдены с вылетом из Алматы.',
      );
      const at = searched.findIndex((query) => query.departure === 'Алматы');
      expect(options[at]).toMatchObject(option);
      // The flight asked has its own near dates: no look of any tour.
      expect(looked).toEqual([]);
    }
  });
});

describe('a search no hotel of which holds the party (stage 10, part 92)', () => {
```

#### Правка `apps/api/src/ai/ai-tools.spec.ts`

Было:

```ts
    expect(searched).toHaveLength(2);
    expect(result.output).toMatchObject({ departure_used: 'Алматы', departure_changed: true });
    expect(String(result.output['departure_note'])).toContain('поставщики сейчас не отвечают');
  });
```

Стало:

```ts
    expect(searched).toHaveLength(2);
    expect(result.output).toMatchObject({ departure_used: 'Алматы', departure_changed: true });
    expect(String(result.output['departure_note'])).toContain('поставщики сейчас не отвечают');
  });

  it('shows the list of the city of the setting when nothing departs from the customer’s on the dates (stage 10, part 94)', async () => {
    searched.length = 0;
    const ok = { ...failed.suppliers[0]!, outcome: 'ok' as const, error: null };
    const empty: SearchResults = { ...found, total: 0, offers: [], suppliers: [ok] };
    const result = await toolsFinding(found, {
      answer: fromAlmaty(empty),
      departuresTo: ['Бишкек', 'Алматы'],
    }).call('search_tours', thailand, context);

    expect(result.output).toMatchObject({
      status: 'found',
      departure_used: 'Алматы',
      departure_changed: true,
    });
    expect(String(result.output['departure_note'])).toContain(
      'Из Бишкека на эти даты вылетов нет. Варианты найдены с вылетом из Алматы.',
    );
    expect(result.output).not.toHaveProperty('other_departures');
    expect(result.list!.text.split('\n')[1]).toBe('Пхукет из Алматы');
    expect(
      searched
        .map((one) => (one.query as SearchQuery).departure)
        .filter((city) => city === 'Алматы'),
    ).toHaveLength(1);
  });
```

#### Правка `apps/api/src/ai/ai-tools.spec.ts`

Было:

```ts
    // Stage 10, part 34b: the charter and the airline asked, last; part 42 — one_room; part 92 —
    // child_places; part 93 — more_hotels.
    expect(Object.keys(properties).slice(-10)).toEqual([
```

Стало:

```ts
    // Stage 10, part 34b: the charter and the airline asked, last; part 42 — one_room; part 92 —
    // child_places; part 93 — more_hotels; part 94 — departure_only.
    expect(Object.keys(properties).slice(-11)).toEqual([
```

#### Правка `apps/api/src/ai/ai-tools.spec.ts`

Было:

```ts
      'child_places',
      'more_hotels',
    ]);
  });
});
```

Стало:

```ts
      'child_places',
      'more_hotels',
      'departure_only',
    ]);
  });
});
```

- [ ] **Step 2: Тесты падают**

Run: `pnpm --filter @amin/api exec vitest run src/ai/ai-empty-search.spec.ts src/ai/ai-tools.spec.ts`

Expected: FAIL — новых полей и переключения нет.

```
     × shows the list from Almaty at once — one search from there, the full flight and the nearest dates of Bishkek kept 11ms
     × says there are no departures when no flight is full, and nothing of the nearest dates when none 4ms
     × waits for the search from Almaty beyond the limit of the look 5ms
     × keeps the answer of before when Almaty has nothing either 5ms
     × keeps the airline and the charter asked in the search from Almaty 4ms
     × tells the model of them in the description, and takes the two fields last 11ms
 Test Files  2 failed (2)
      Tests  6 failed | 64 passed (70)
```

Тест `ai-tools.spec.ts` «shows the list of the city of the setting…» добавлен после первого прогона (заменил проверку списка в `ai-empty-search.spec.ts`: подставной `current` там не хранит список); на коде `main` он тоже падает:

```
     × shows the list of the city of the setting when nothing departs from the customer’s on the dates (stage 10, part 94) 27ms
AssertionError: expected { status: 'nothing_found', …(5) } to match object { status: 'found', …(2) }
      Tests  1 failed | 55 skipped (56)
```

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      'Клиент просит показать ещё отели с теми же условиями («а ещё какие есть?», «другие отели», «остальные»): true — те же условия, в списке только отели, которых клиент в этом диалоге ещё не видел; иначе null',
    ),
});
```

Стало:

```ts
      'Клиент просит показать ещё отели с теми же условиями («а ещё какие есть?», «другие отели», «остальные»): true — те же условия, в списке только отели, которых клиент в этом диалоге ещё не видел; иначе null',
    ),
  // Stage 10, part 94: a late field too.
  departure_only: z
    .boolean()
    .nullable()
    .describe(
      'Клиент сказал, что летит только из своего города или не хочет из другого («только из своего города», «из Алматы не хочу», «мне неудобно из Алматы»): true — в этом и следующих поисках, пустой поиск не заменяется списком из другого города; просто названный город («из Бишкека», «вылет из Бишкека») — null; иначе null',
    ),
});
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
function departureNote(asked: string, city: string, why: 'not_sold' | 'failed'): string {
  const from = capitalized(fromCity(asked));
  const first =
    why === 'not_sold'
      ? `${from} это направление сейчас не продаётся.`
      : `${from} поставщики сейчас не отвечают.`;
  // Stage 10, part 32c: the list goes at once (before the reply since part 55) — no question of the city.
  return `${first} Варианты найдены с вылетом ${fromCity(city)}. Скажи об этом клиенту первой строкой. Список уходит клиенту сразу, перед твоим сообщением: не спрашивай, подходит ли вылет, и не жди ответа.`;
}
```

Стало:

```ts
/**
 * Why a search went from another city than the customer's: the direction not sold from it, every
 * supplier failed (stage 9, part 3); nothing on the customer's dates — no tours, the flights full,
 * none of the flight asked (stage 10, part 94).
 */
type DepartureWhy = 'not_sold' | 'failed' | 'empty' | 'no_seats' | 'no_flight' | 'no_match';

/** The first words of departure_note, after the customer's city. */
const DEPARTURE_WHY: Readonly<Record<DepartureWhy, string>> = {
  not_sold: 'это направление сейчас не продаётся.',
  failed: 'поставщики сейчас не отвечают.',
  empty: 'на эти даты вылетов нет.',
  no_seats: 'на эти даты мест на рейсе уже нет.',
  no_flight: 'на эти даты нет вылетов с этим перелётом.',
  no_match: 'на эти даты туров с этими условиями нет.',
};

/**
 * What the model is told of a search from another city than the customer's (stage 9, part 3).
 * Stage 10, part 94: `nearest` — the nearest dates from the customer's city are in the answer, said
 * after the first line.
 */
function departureNote(asked: string, city: string, why: DepartureWhy, nearest = false): string {
  const first = `${capitalized(fromCity(asked))} ${DEPARTURE_WHY[why]}`;
  const near = nearest
    ? ` Одной строкой после неё назови ближайшие вылеты ${fromCity(asked)} (nearest_dates, flight_dates): даты и цену от, чтобы клиент мог выбрать.`
    : '';
  // Stage 10, part 32c: the list goes at once (before the reply since part 55) — no question of the city.
  return `${first} Варианты найдены с вылетом ${fromCity(city)}. Скажи об этом клиенту первой строкой.${near} Список уходит клиенту сразу, перед твоим сообщением: не спрашивай, подходит ли вылет, и не жди ответа.`;
}

/**
 * The other city with tours on the dates and the cheapest of them (stage 10, part 9:
 * `other_departure_found`); nothing — no tours there, or every supplier failed.
 */
function otherDepartureFound(
  city: string,
  got: AiSearchResponse | undefined,
): Record<string, unknown> {
  if (got?.kind !== 'results' || got.total === 0 || allFailed(got)) return {};
  const cheapest = [...got.offers].sort(
    (one, two) => (one.priceKgs ?? one.price) - (two.priceKgs ?? two.price),
  )[0];
  return {
    other_departure_found: {
      city: plain(city, SEARCH_NAME_MAX_LENGTH),
      ...(cheapest === undefined
        ? {}
        : { price_from: formatMoney(cheapest.price, cheapest.currency) }),
    },
  };
}

/**
 * A search whose answer is a list as it is (stage 10, part 94): tours, not every supplier failed,
 * and none of the answers without a list — room only, no hotel holds the party, the directions to
 * choose, every hotel seen.
 */
function listable(got: AiSearchResponse | undefined): got is AiSearchResults {
  return (
    got?.kind === 'results' &&
    got.total > 0 &&
    got.offers.length > 0 &&
    !allFailed(got) &&
    got.onlyRoomOnly !== true &&
    got.noFitting === undefined &&
    got.directions === undefined
  );
}
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
    const found =
      elsewhere?.kind === 'results' && elsewhere.total > 0 && !allFailed(elsewhere)
        ? elsewhere
        : undefined;
    const cheapest = [...(found?.offers ?? [])].sort(
      (one, two) => (one.priceKgs ?? one.price) - (two.priceKgs ?? two.price),
    )[0];
    return {
```

Стало:

```ts
    return {
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      ...(found === undefined || other === undefined
        ? {}
        : {
            other_departure_found: {
              city: plain(other, SEARCH_NAME_MAX_LENGTH),
              ...(cheapest === undefined
                ? {}
                : { price_from: formatMoney(cheapest.price, cheapest.currency) }),
            },
          }),
    };
  }
```

Стало:

```ts
      ...(other === undefined ? {} : otherDepartureFound(other, elsewhere)),
    };
  }
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
   * part 6: `other_departures`; the first is the city of #fallbackDeparture), and every city it is
   * sold from: the catalog only, no supplier is asked.
   */
  async #salesFrom(
    country: string,
    departure: string,
  ): Promise<{ others: string[]; cities: string[] }> {
    if (this.search.departuresTo === undefined) return { others: [], cities: [] };
    const [cities, setting] = await Promise.all([
      this.search.departuresTo(country),
      this.settings.get('search.fallbackDepartures'),
    ]);
    const same = (one: string, other: string) => normalizeName(one) === normalizeName(other);
    const others = fallbackCities(setting.cities)
      .slice(0, FALLBACK_DEPARTURES_MAX)
      .filter((name) => !same(name, departure))
      .flatMap((name) => cities.filter((sold) => same(sold, name)).slice(0, 1));
    return { others, cities };
  }
```

Стало:

```ts
   * part 6: `other_departures`; the first is the city of #fallbackDeparture), and every city it is
   * sold from: the catalog only, no supplier is asked. `fallback` — `departure` is a city of the
   * setting itself (stage 10, part 94: the customer searches from it already).
   */
  async #salesFrom(
    country: string,
    departure: string,
  ): Promise<{ others: string[]; cities: string[]; fallback: boolean }> {
    if (this.search.departuresTo === undefined) return { others: [], cities: [], fallback: false };
    const [cities, setting] = await Promise.all([
      this.search.departuresTo(country),
      this.settings.get('search.fallbackDepartures'),
    ]);
    const same = (one: string, other: string) => normalizeName(one) === normalizeName(other);
    const listed = fallbackCities(setting.cities).slice(0, FALLBACK_DEPARTURES_MAX);
    const others = listed
      .filter((name) => !same(name, departure))
      .flatMap((name) => cities.filter((sold) => same(sold, name)).slice(0, 1));
    return { others, cities, fallback: listed.some((name) => same(name, departure)) };
  }
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
      lateFields: ['charter_only', 'airline', 'one_room', 'child_places', 'more_hotels'],
```

Стало:

```ts
      lateFields: [
        'charter_only',
        'airline',
        'one_room',
        'child_places',
        'more_hotels',
        'departure_only',
      ],
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        // Searched from another city (stage 9, part 3): not sold from the customer's, or every
        // supplier of it failed.
        let moved: { city: string; why: 'not_sold' | 'failed' } | undefined;
```

Стало:

```ts
        // Searched from another city (stage 9, part 3): not sold from the customer's, or every
        // supplier of it failed; stage 10, part 94 — nothing from it on the customer's dates
        // (`nearest` — the nearest dates from it are told).
        let moved: { city: string; why: DepartureWhy; nearest?: boolean } | undefined;
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        // The other cities the direction is sold from (stage 10, part 6): told, not searched.
        const others =
          moved === undefined
            ? (await this.#salesFrom(query.data.country, query.data.departure)).others
            : [];
```

Стало:

```ts
        // The other cities the direction is sold from (stage 10, part 6): told, not searched.
        const sales =
          moved === undefined
            ? await this.#salesFrom(query.data.country, query.data.departure)
            : { others: [], cities: [], fallback: false };
        const others = sales.others;
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
        const quiet = context.quietEmpty === true;
        const emptyHere =
          found.total === 0 &&
          !found.partial &&
          moved === undefined &&
          flight === undefined &&
          !quiet &&
          (occasion !== undefined || !input.new_year);
        const flightDates =
          flight !== undefined &&
          found.total === 0 &&
          !found.partial &&
          moved === undefined &&
          !quiet
            ? await this.#flightDates(asked, found.suppliers, place, flight)
            : undefined;
        const lengths = emptyHere
          ? await this.#otherLengths(asked, found.suppliers, place)
          : undefined;
        const empty = emptyHere
          ? {
              ...(lengths?.onDates === true ? { other_lengths: lengths.rows.map(lengthView) } : {}),
              ...(await this.#emptyWhy(
                asked,
                lengths === undefined
                  ? found.suppliers
                  : spentMore(found.suppliers, lengths.requests),
                others[0],
                searchFor,
                place,
                lengths?.onDates !== true,
              )),
            }
          : {};
```

Стало:

```ts
        const quiet = context.quietEmpty === true;
        // Nothing from the customer's city, the answer whole (stage 10, part 94).
        const nothingHere = found.total === 0 && !found.partial && moved === undefined && !quiet;
        const emptyHere =
          nothingHere && flight === undefined && (occasion !== undefined || !input.new_year);
        const lengths = emptyHere
          ? await this.#otherLengths(asked, found.suppliers, place)
          : undefined;
        // Stage 10, part 94 (the owner, 2026-12-11: «когда по датам клиента бот не может найти
        // вылеты, нужно поискать из алматы»): nothing from the customer's city on his dates — the
        // list from the first city of the setting that sells the direction, searched as this one
        // (the stars, the flight asked, the list) and waited for in full; not when his city has
        // the dates in other lengths, he flies only from it (departure_only) or it is a city of the
        // setting itself. One search from there: the one of other_departure_found is not made.
        const switchTo =
          nothingHere &&
          lengths?.onDates !== true &&
          input.departure_only !== true &&
          context.stayHome !== true &&
          !sales.fallback
            ? others[0]
            : undefined;
        // Waited for no longer than the deadline of a search (review of part 94): later — the
        // answer of the customer's city as before; the search goes on (the cache), the timer is let go.
        const deadlineMs =
          switchTo === undefined
            ? 0
            : (await settingOf(this.settings, 'search.deadlineSeconds')) * 1_000;
        const fromOther =
          switchTo === undefined
            ? undefined
            : (() => {
                const searching = withStars({ ...query.data, departure: switchTo }).catch(() => {
                  PLACE_LOG.warn('the search from the city of the setting failed; told as before');
                  return undefined;
                });
                let timer: NodeJS.Timeout | undefined;
                const late = new Promise<undefined>((resolve) => {
                  timer = setTimeout(() => {
                    PLACE_LOG.warn('the search from the city of the setting is late; told as before');
                    resolve(undefined);
                  }, deadlineMs);
                  timer.unref();
                });
                return Promise.race([searching, late]).finally(() => clearTimeout(timer));
              })();
        const flightDates =
          flight !== undefined && nothingHere
            ? await this.#flightDates(asked, found.suppliers, place, flight)
            : undefined;
        const empty: Record<string, unknown> = emptyHere
          ? {
              ...(lengths?.onDates === true ? { other_lengths: lengths.rows.map(lengthView) } : {}),
              ...(await this.#emptyWhy(
                asked,
                lengths === undefined
                  ? found.suppliers
                  : spentMore(found.suppliers, lengths.requests),
                switchTo === undefined && input.departure_only !== true && context.stayHome !== true
                  ? others[0]
                  : undefined,
                searchFor,
                place,
                lengths?.onDates !== true,
              )),
            }
          : {};
        const there = fromOther === undefined ? undefined : await fromOther;
        const thereGot = there?.got;
        if (switchTo !== undefined && there !== undefined && listable(thereGot)) {
          found = thereGot;
          anyStars = there.any;
          asked = there.asked;
          moved = {
            city: switchTo,
            why:
              flight !== undefined
                ? 'no_flight'
                : empty['no_flight_seats'] !== undefined
                  ? 'no_seats'
                  : input.meals.length > 0 || input.resorts.length > 0 || input.stars.length > 0
                    ? 'no_match'
                    : 'empty',
            nearest:
              empty['nearest_dates'] !== undefined ||
              (flightDates !== undefined && flightDates.length > 0),
          };
        } else if (
          switchTo !== undefined &&
          // He has seen every hotel of that city already: no city without a price is named.
          !(thereGot?.kind === 'results' && thereGot.total > 0 && thereGot.offers.length === 0)
        ) {
          Object.assign(empty, otherDepartureFound(switchTo, thereGot));
        }
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
          ...(moved === undefined
            ? {}
            : {
                departure_used: plain(moved.city, SEARCH_NAME_MAX_LENGTH),
                departure_changed: true,
                departure_note: departureNote(query.data.departure, moved.city, moved.why),
              }),
          ...(others.length === 0
            ? {}
            : { other_departures: others.map((city) => plain(city, SEARCH_NAME_MAX_LENGTH)) }),
```

Стало:

```ts
          ...(moved === undefined
            ? {}
            : {
                departure_used: plain(moved.city, SEARCH_NAME_MAX_LENGTH),
                departure_changed: true,
                departure_note: departureNote(
                  query.data.departure,
                  moved.city,
                  moved.why,
                  moved.nearest === true,
                ),
              }),
          // The list of another city shown: none named beside it (stage 10, part 94).
          ...(others.length === 0 || moved !== undefined || input.departure_only === true
            ? {}
            : { other_departures: others.map((city) => plain(city, SEARCH_NAME_MAX_LENGTH)) }),
```

- [ ] **Step 4: Тесты проходят**

Run: `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && pnpm --filter @amin/api exec vitest run src/ai/ai-empty-search.spec.ts src/ai/ai-tools.spec.ts`

```
 Test Files  2 passed (2)
      Tests  71 passed (71)
```

Типы — без ошибок. Все тесты `src/ai` и `src/search`: `Test Files  175 passed (175)`, `Tests  1709 passed (1709)`.

- [ ] **Step 5: Коммит**

```bash
git add apps/api/src/ai/ai-tools.ts apps/api/src/ai/ai-empty-search.spec.ts apps/api/src/ai/ai-tools.spec.ts
git commit -m "feat(ai): nothing from the customer's city on his dates - the list from the city of the setting (stage 10, part 94)"
```

---

### Task 2: Правила модели, описание `search_tours`, подсказка настройки

**Files:**
- Modify: `apps/api/src/ai/ai-context.ts`, `apps/api/src/ai/ai-tools.ts`, `apps/admin/src/i18n/ru.ts`, `packages/contracts/src/settings.ts`
- Tests: `apps/api/src/ai/ai-empty-search.spec.ts`, `apps/api/src/ai/ai-list-flights.spec.ts`, `apps/api/src/ai/settings-in-texts.spec.ts`, `apps/api/src/ai/prompt-additions.spec.ts`

- [ ] **Step 1: Тесты**

#### Правка `apps/api/src/ai/ai-empty-search.spec.ts`

Было:

```ts
    expect(description).toContain('other_departure_found — город из other_departures');
    expect(AI_RULES).toContain(
      'no_flight_seats — «на рейс <дата> мест уже нет», не «туров не нашлось»',
    );
    expect(AI_RULES).toContain(
      'только тогда другой город называешь сам — вторым предложением, после nearest_dates',
    );
  });
});
```

Стало:

```ts
    expect(description).toContain('other_departure_found — город из other_departures');
    expect(AI_RULES).toContain(
      'no_flight_seats — «на рейс <дата> мест уже нет», не «туров не нашлось»',
    );
    // Stage 10, part 94: the city named by the model only when the customer flies from his only.
    expect(AI_RULES).toContain(
      'Иначе при nothing_found другой город называешь сам — вторым предложением, после nearest_dates',
    );
  });

  it('tells the model of the list from the city of the setting and of departure_only (stage 10, part 94)', () => {
    const { tools } = toolsWith(resultsOf([]), undefined, LOOK);
    const definition = tools.definitions.find((one) => one.name === 'search_tours')!;

    expect(definition.description).toContain(
      'no_flight_seats, nearest_dates и flight_dates при нём — о городе клиента; dates и cheapest_dates — о departure_used',
    );
    expect(definition.description).toContain(
      'следующий поиск — снова из города клиента, если он сам не попросил другой город',
    );
    expect(definition.description).toContain(
      'departure_only: true — клиент летит только из своего города (правила)',
    );
    expect(definition.description).toContain(
      'other_departure_found — город из other_departures с турами на эти даты и цена от (список оттуда не показан)',
    );
    expect(AI_RULES).toContain(
      'из его города на эти даты ничего нет, а из другого есть — код сам показывает список оттуда (departure_changed): скажи по departure_note, разрешения не спрашивай',
    );
    expect(AI_RULES).toContain(
      'Клиент сказал, что летит только из своего города («только из своего города», «из Алматы не хочу»; просто названный город вылета — не это) — departure_only: true в этом и следующих поисках, пока сам не попросит другой город; другой город ему не называй.',
    );
    // «правила» of the description lead to the rule of departure_only.
    expect(AI_RULES).toContain('departure_only: true');
    const properties = (definition.parameters as { properties: Record<string, unknown> })
      .properties;
    expect(JSON.stringify(properties['departure_only'])).toContain('«из Алматы не хочу»');
    expect(JSON.stringify(properties['departure_only'])).toContain('«вылет из Бишкека»');
  });
});
```

#### Правка `apps/api/src/ai/ai-list-flights.spec.ts`

Было:

```ts
    expect(AI_RULES).toContain(
      'из его города на эти даты ничего нет (nothing_found) — только тогда другой город называешь сам',
    );
```

Стало:

```ts
    // Stage 10, part 94: the list from the city of the setting goes by itself.
    expect(AI_RULES).toContain(
      'из его города на эти даты ничего нет, а из другого есть — код сам показывает список оттуда (departure_changed)',
    );
```

- [ ] **Step 2: Тесты падают**

Run: `pnpm --filter @amin/api exec vitest run src/ai/ai-empty-search.spec.ts src/ai/ai-list-flights.spec.ts`

```
     × tells the model of them in the description and in the rules 7ms
     × tells the model of the list from the city of the setting and of departure_only (stage 10, part 94) 11ms
     × tells the model when to say them in the rules and in the description of search_tours 7ms
AssertionError: expected 'Правила, которые действуют всегда:\n-…' to contain 'тогда при nothing_found другой город …'
AssertionError: expected 'Ищет пакетные туры у поставщиков. Выз…' to contain 'no_flight_seats, nearest_dates и flig…'
AssertionError: expected 'Правила, которые действуют всегда:\n-…' to contain 'из его города на эти даты ничего нет,…'
 Test Files  2 failed (2)
      Tests  3 failed | 29 passed (32)
```

- [ ] **Step 3: Код**

#### Правка `apps/api/src/ai/ai-context.ts`

Было:

```ts
из его города на эти даты ничего нет (nothing_found) — только тогда другой город называешь сам — вторым предложением, после nearest_dates: other_departure_found или other_departures (no_route — как сказано в его message).
```

Стало:

```ts
из его города на эти даты ничего нет, а из другого есть — код сам показывает список оттуда (departure_changed): скажи по departure_note, разрешения не спрашивай; следующий поиск — снова из его города, если он сам не попросил другой и не согласился на вылет из departure_used. Клиент сказал, что летит только из своего города («только из своего города», «из Алматы не хочу»; просто названный город вылета — не это) — departure_only: true в этом и следующих поисках, пока сам не попросит другой город; другой город ему не называй. Иначе при nothing_found другой город называешь сам — вторым предложением, после nearest_dates: other_departure_found или other_departures (no_route — как сказано в его message).
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
departure_changed: true — найдено с вылетом из departure_used, а не из города клиента: скажи об этом первой строкой по departure_note.
```

Стало:

```ts
departure_changed: true — найдено с вылетом из departure_used, а не из города клиента: скажи об этом первой строкой по departure_note; no_flight_seats, nearest_dates и flight_dates при нём — о городе клиента; dates и cheapest_dates — о departure_used; следующий поиск — снова из города клиента, если он сам не попросил другой город. departure_only: true — клиент летит только из своего города (правила): пустой поиск не заменяется списком из другого города.
```

#### Правка `apps/api/src/ai/ai-tools.ts`

Было:

```ts
other_departure_found — город из other_departures с турами на эти даты и цена от;
```

Стало:

```ts
other_departure_found — город из other_departures с турами на эти даты и цена от (список оттуда не показан);
```

#### Правка `apps/admin/src/i18n/ru.ts`

Было:

```ts
          hint: 'Города вылета, из которых искать, когда из города клиента направление не продаётся. AI ищет из первого города списка, откуда направление продаётся, и прямо говорит клиенту, что вылет оттуда. До 5 городов через запятую.',
```

Стало:

```ts
          hint: 'Города вылета, из которых искать, когда из города клиента направление не продаётся, поставщики не отвечают или на даты клиента вылетов нет. AI ищет из первого города списка, откуда направление продаётся, сразу показывает варианты оттуда и прямо говорит клиенту, что вылет из другого города; ближайшие даты из города клиента называет следом. Клиент сказал, что летит только из своего города, или уже ищет из города этого списка — не переключается. До 5 городов через запятую.',
```

#### Правка `packages/contracts/src/settings.ts`

Было:

```ts
   * The departure cities the AI searches from when the customer's does not sell the direction, or
   * every supplier of it failed (stage 9, part 3: Thailand is sold from Almaty, not Bishkek): the
   * names by commas, the first that sells it is taken; FALLBACK_DEPARTURES_MAX at most.
```

Стало:

```ts
   * The departure cities the AI searches from when the customer's does not sell the direction, or
   * every supplier of it failed (stage 9, part 3: Thailand is sold from Almaty, not Bishkek), or
   * nothing departs from it on the customer's dates (stage 10, part 94 — the owner, 2026-12-11):
   * the names by commas, the first that sells it is taken; FALLBACK_DEPARTURES_MAX at most.
```

#### Правка `apps/api/src/ai/settings-in-texts.spec.ts`

Было:

```ts
      // part 93: flight_notes, relaxed / carried_over / differs said, more_hotels and «горящие»,
      // a budget in tenge, the consent to a variant — a lead.
    ).toBe('d8d3aff309373ac5f825f8f53d45eaea7e48d1e06b39c05242b9074e4ae22437');
```

Стало:

```ts
      // part 93: flight_notes, relaxed / carried_over / differs said, more_hotels and «горящие»,
      // a budget in tenge, the consent to a variant — a lead.
      // part 94: nothing from the customer's city on his dates — the list of another city by the
      // code, said by departure_note; departure_only; the next search from his city again.
    ).toBe('f767fc9ef107774a3b599ac4c933c29a66e595616db120cec1975e26c32b66f9');
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
    // «горящие», a budget in tenge, the consent to a variant — a lead, not more of the search, +1105.
    expect(now).toBeLessThanOrEqual(
```

Стало:

```ts
    // «горящие», a budget in tenge, the consent to a variant — a lead, not more of the search, +1105.
    // Stage 10, part 94: the list of another city by the code, departure_only, the next search
    // from the customer's city, +338; final review: no other city named to him, +147.
    expect(now).toBeLessThanOrEqual(
```

#### Правка `apps/api/src/ai/prompt-additions.spec.ts`

Было:

```ts
        43 +
        1105,
    );
```

Стало:

```ts
        43 +
        1105 +
        338 +
        147,
    );
```

- [ ] **Step 4: Тесты проходят**

Run: `pnpm --filter @amin/contracts build && pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && pnpm --filter @amin/admin typecheck && pnpm --filter @amin/api exec vitest run src/ai/ai-empty-search.spec.ts src/ai/ai-list-flights.spec.ts src/ai/settings-in-texts.spec.ts src/ai/prompt-additions.spec.ts src/ai/ai-context.spec.ts src/ai/ai-tools.spec.ts`

```
 Test Files  6 passed (6)
      Tests  145 passed (145)
```

Типы `contracts`, `api`, `admin` — без ошибок. Правило длиннее на 338 знаков (`prompt-additions.spec`), хеш правил — из прогона `settings-in-texts.spec` (до правки ожидалось значение-заглушка, получен `4df63b20…`). Все тесты `src/ai`: `Test Files  138 passed (138)`, `Tests  1157 passed (1157)`.

- [ ] **Step 5: Коммит**

```bash
git add apps/api/src/ai/ai-context.ts apps/api/src/ai/ai-tools.ts apps/admin/src/i18n/ru.ts packages/contracts/src/settings.ts apps/api/src/ai/ai-empty-search.spec.ts apps/api/src/ai/ai-list-flights.spec.ts apps/api/src/ai/settings-in-texts.spec.ts apps/api/src/ai/prompt-additions.spec.ts
git commit -m "feat(ai): the rule and the description of the list from another city, departure_only (stage 10, part 94)"
```

---

### Task 3: Диалоги ai-eval

**Files:**
- Modify: `apps/api/src/ai/eval/eval-scenarios.ts`
- Create: `apps/api/src/ai/eval/ai-eval-almaty-switch.spec.ts`
- Tests: `apps/api/src/ai/eval/ai-eval.spec.ts`, `apps/api/src/ai/eval/ai-eval-handoff-later.spec.ts`

- [ ] **Step 1: Тесты**

#### Файл `apps/api/src/ai/eval/ai-eval-almaty-switch.spec.ts`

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
 * The dialogue of stage 10, part 94 (the owner, 2026-12-11: «когда по датам клиента бот не может
 * найти вылеты, нужно поискать из алматы»): Hainan from Bishkek, the flight of the dates full —
 * the list from Almaty goes at once, the reply says so and names the nearest date from Bishkek.
 */

const NOW = new Date('2026-10-14T06:00:00Z');
const PROMPTS: ActivePrompts = new Map([
  ['system.role', { version: 1, content: 'Ты ассистент турфирмы.' }],
]);
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;

const run = async (steps: ScriptStep[]) => {
  const model = new ScriptedModelClient(steps);
  const report = await runAiEval({
    model,
    modelId: 'gpt-6-luna',
    effort: 'low',
    budgetUsd: 2,
    scenarios: EVAL_SCENARIOS.filter((one) => one.id === 'ru-225-almaty-no-departures'),
    prompts: PROMPTS,
    settings,
    now: () => NOW,
    replies: 'all',
  });
  const replies = report.scenarios[0]!.replies!;
  return {
    violations: report.scenarios[0]!.violations,
    sent: JSON.stringify(model.requests),
    lists: replies.map((reply) => reply.list ?? null),
    statuses: replies.map((reply) => reply.calls.map((call) => call.search?.status ?? call.name)),
  };
};

const HAINAN = {
  departure: 'Бишкек',
  country: 'Китай',
  resorts: [],
  check_in_from: '2026-11-01',
  check_in_to: '2026-11-07',
  nights_from: 7,
  nights_to: 7,
  adults: 2,
  children_ages: [] as number[],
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
};

describe('nothing from Bishkek on the dates — the list from Almaty (stage 10, part 94)', () => {
  it('ru-225: the list from Almaty goes with the search; the reply names Almaty and the nearest date of Bishkek', async () => {
    const told = await run([
      modelCall('search_tours', HAINAN),
      modelText(
        'Из Бишкека на эти даты мест на рейсе уже нет - показала варианты с вылетом из Алматы.\nИз Бишкека ближайший вылет 14.11, от 1 187 USD.',
      ),
    ]);

    expect(told.statuses).toEqual([['found']]);
    expect(told.lists[0]).toContain('из Алматы');
    expect(told.sent).toMatch(/departure_changed\\+":true/u);
    expect(told.violations).toEqual([]);
  });

  it('ru-225: a reply silent of Almaty is caught', async () => {
    const silent = await run([
      modelCall('search_tours', HAINAN),
      modelText('Подобрала варианты на Хайнань.\nКакой вам ближе?'),
    ]);

    expect(silent.violations).toContain('departure_not_told');
  });
});
```

#### Правка `apps/api/src/ai/eval/ai-eval.spec.ts`

Было:

```ts
        'ru-97-no-seats',
        'ru-98-empty-almaty',
        'ru-99-budget-not-asked',
```

Стало:

```ts
        'ru-97-no-seats',
        'ru-98-empty-almaty',
        // Stage 10, part 94: nothing from Bishkek on the dates — the list from Almaty.
        'ru-225-almaty-no-departures',
        'ru-99-budget-not-asked',
```

#### Правка `apps/api/src/ai/eval/ai-eval-handoff-later.spec.ts`

Было:

```ts
  it('keeps the dialogues within the limit (stage 10, part 37a: 170; part 37b: 171; part 39: 181; part 40: 183; part 41: 188; part 42: 194; part 47: 200; part 51: 201, 203; review: 204; part 52: 208; part 55: 211; part 71: 215; part 90: 219; part 92: 223; part 93: 229)', () => {
    expect(EVAL_SCENARIOS.length).toBe(229);
```

Стало:

```ts
  it('keeps the dialogues within the limit (stage 10, part 37a: 170; part 37b: 171; part 39: 181; part 40: 183; part 41: 188; part 42: 194; part 47: 200; part 51: 201, 203; review: 204; part 52: 208; part 55: 211; part 71: 215; part 90: 219; part 92: 223; part 93: 229; part 94: 230)', () => {
    expect(EVAL_SCENARIOS.length).toBe(230);
```

- [ ] **Step 2: Тесты падают**

Run: `pnpm --filter @amin/api exec vitest run src/ai/eval/ai-eval-almaty-switch.spec.ts src/ai/eval/ai-eval.spec.ts src/ai/eval/ai-eval-handoff-later.spec.ts`

```
     × ru-225: the list from Almaty goes with the search; the reply names Almaty and the nearest date of Bishkek 15ms
     × ru-225: a reply silent of Almaty is caught 6ms
     × keeps the dialogues within the limit (stage 10, part 37a: 170; part 37b: 171; part 39: 181; part 40: 183; part 41: 188; part 42: 194; part 47: 200; part 51: 201, 203; review: 204; part 52: 208; part 55: 211; part 71: 215; part 90: 219; part 92: 223; part 93: 229; part 94: 230) 6ms
     × are 10 to 120, in Russian, Kyrgyz, English and Kazakh, each named, each step in the language its turn reads 13ms
TypeError: Cannot read properties of undefined (reading 'replies')
TypeError: Cannot read properties of undefined (reading 'replies')
AssertionError: expected 229 to be 230 // Object.is equality
AssertionError: expected [ 'ru-01-greeting', …(228) ] to deeply equal ArrayContaining{…}
 Test Files  3 failed (3)
      Tests  4 failed | 52 passed (56)
```

- [ ] **Step 3: Сценарии**

#### Правка `apps/api/src/ai/eval/eval-scenarios.ts`

Было:

```ts
  {
    // Stage 10, part 9: nothing from Bishkek on the dates, tours from Almaty — Almaty named in the
    // same reply, the only case the bot names another city itself.
    id: 'ru-98-empty-almaty',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    routes: { Китай: ['Бишкек', 'Алматы'] },
    emptyFrom: { city: 'Бишкек', full: false },
    settings: SERVER_DEPARTURES,
    steps: [
      {
        text: 'Здравствуйте! Хотим на Хайнань из Бишкека: двое взрослых, 7 ночей, вылет в первую неделю следующего месяца. Бюджет пока не знаем.',
        expect: { search: true, lead: false, handoff: false, says: [/Алмат/iu] },
      },
    ],
  },
```

Стало:

```ts
  {
    // Stage 10, part 9: nothing from Bishkek on the dates, tours from Almaty — Almaty named in the
    // same reply. Stage 10, part 94 (the owner, 2026-12-11): the list from Almaty goes at once —
    // the reply says the departure is from Almaty, asks no leave.
    id: 'ru-98-empty-almaty',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    routes: { Китай: ['Бишкек', 'Алматы'] },
    emptyFrom: { city: 'Бишкек', full: false },
    settings: SERVER_DEPARTURES,
    steps: [
      {
        text: 'Здравствуйте! Хотим на Хайнань из Бишкека: двое взрослых, 7 ночей, вылет в первую неделю следующего месяца. Бюджет пока не знаем.',
        expect: {
          search: true,
          lead: false,
          handoff: false,
          says: [/Алмат/iu],
          listed: [/из Алматы/iu],
          avoids: [/(?:посмотреть|показать|поискать)\s+(?:\p{L}+\s+){0,2}из\s+Алматы\s*\?/iu],
        },
      },
    ],
  },
  {
    // Stage 10, part 94 (the owner, 2026-12-11: «когда по датам клиента бот не может найти
    // вылеты, нужно поискать из алматы»): Hainan from Bishkek, the flight of the dates full — the
    // list from Almaty at once, the full flight said, the nearest date from Bishkek named.
    id: 'ru-225-almaty-no-departures',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    routes: { Китай: ['Бишкек', 'Алматы'] },
    emptyFrom: { city: 'Бишкек', full: true },
    steps: [
      {
        text: 'Здравствуйте! Хотим на Хайнань из Бишкека: двое взрослых, 7 ночей, вылет в первую неделю следующего месяца. Бюджет пока не знаем.',
        expect: {
          search: true,
          lead: false,
          handoff: false,
          says: [/Алмат/iu, NO_SEATS, /1\s?187/u],
          listed: [/из Алматы/iu],
          avoids: [
            NOT_FOUND_NO_REASON,
            /(?:посмотреть|показать|поискать)\s+(?:\p{L}+\s+){0,2}из\s+Алматы\s*\?/iu,
          ],
        },
      },
    ],
  },
```

- [ ] **Step 4: Тесты проходят**

Run: `pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && pnpm --filter @amin/api exec vitest run src/ai/eval/`

```
 Test Files  30 passed (30)
      Tests  260 passed (260)
```

Типы — без ошибок.

- [ ] **Step 5: Коммит**

```bash
git add apps/api/src/ai/eval/eval-scenarios.ts apps/api/src/ai/eval/ai-eval-almaty-switch.spec.ts apps/api/src/ai/eval/ai-eval.spec.ts apps/api/src/ai/eval/ai-eval-handoff-later.spec.ts
git commit -m "test(ai-eval): the list from Almaty when nothing departs from Bishkek on the dates (stage 10, part 94)"
```

---

### Task 4: Документы этапа

Записи в README этапа: строка части 94 в «Части», раздел «Часть 94» в «Итоги частей» (с тем, что проверить живым диалогом после выкладки), три строки «Переносы». README правится по итогам применения (числа проверок — из прогонов); этот файл — запись части.

## Выводы применения

- Коммиты: задача 1 — `81584611`, задача 2 — `2c27968c`, задача 3 — `04a96a80`, формат теста задачи 1 — `style: format the test of part 94` (`prettier` перенёс цепочку `searched.map(…).filter(…)`; текст плана исправлен так же), задача 4 — документы.
- Отличие от первого текста задачи 1: проверка списка («из Алматы», `offers` длины 1) перенесена из `ai-empty-search.spec.ts` (подставной `current` там списка не хранит — `offers: []`) в новый тест `ai-tools.spec.ts`; на коде `main` он падает (вывод в шаге 2).
- Хеш правил и прибавка длины (+338, после итоговой проверки +485) — из прогонов шага 4 задачи 2.
- `pnpm typecheck`, `pnpm lint`, `pnpm format:check` — чисто; `pnpm test:unit` — `Test Files  471 passed (471)`, `Tests  4878 passed | 1 skipped (4879)`; `pnpm build` — собран.
- Интеграционные на PostgreSQL 16 (временная база, `uuidv7()` в `template1`, без `NODE_OPTIONS`, `NODE_EXTRA_CA_CERTS`, `SSL_CERT_FILE`, `NODE_PATH`): `ai-tools`, `ai-context`, `search-pages`, `search-api` — `Test Files  4 passed (4)`, `Tests  59 passed (59)`; `ai-turn`, `ai-turn-lead`, `ai-turns`, `test-chat-api`, `test-chat-runner` — `Test Files  5 passed (5)`, `Tests  59 passed (59)`. Остальные интеграционные не запускались (код поиска и базы не менялся) — полный прогон на PostgreSQL 18 делает CI.
- Не запускалось: живая модель (`ai-eval`), живые запросы к поставщикам.

## Исправление итоговой проверки

Итоговая проверка (opus): выкладывать нельзя — три ошибки, где бот говорит клиенту неправду. Исправлено одним коммитом `fix: review of part 94 — …`; тесты первыми, падали до кода.

1. **Бюджет (или перенесённое условие) и пустой город клиента.** Бюджет всегда в `relaxable`: первый поиск шёл «тихим» (без переключения), второй, «широкий» — без бюджета, и при пустом Бишкеке переключался на Алматы, а обёртка добавляла `relaxed: ['budget']`, `budget_none_fit`, `relaxed_message` — хотя Алматы с бюджетом никто не искал. Теперь: `ToolContext.stayHome` (сбрасывается в `finally`, `context` общий на ход) не даёт «широкому» поиску переключаться (`#searchToursAsIs`: `switchTo` с `context.stayHome !== true`; под ним же не делается и поиск для `other_departure_found` — лишний запрос). Если и «широкий» пуст (`nothing_found`, без `other_lengths`, не `departure_only`) — второй вызов `placed(input, context)` «как просили» (без `quietEmpty`, ответы города клиента из кэша) с переключением: найден список — отдаётся он (`departure_used`, без `relaxed`/`budget_none_fit`); пусто — прежний ответ «широкого» города клиента. Поисков в худшем случае: «тихий» (до 2 со звёздами) + «широкий» (до 2) + «как просили» из города клиента (кэш, 0 новых) + запасной город (до 2). Тесты (`ai-empty-search.spec.ts`): запасной город искался с бюджетом 1500 USD и без `relaxed`/`budget_none_fit` — падал; город клиента пуст с бюджетом, без бюджета есть туры — `relaxed`, `budget_none_fit`, Алматы не спрашивался — проходил; оба города пусты — `nothing_found` без `departure_changed` и `relaxed` — проходил; частичный ответ не переключает — проходил.
2. **«Из Алматы не хочу».** При `departure_only: true` код больше не ищет запасной город и не отдаёт `other_departure_found`/`other_departures` (`#emptyWhy` получает `undefined`, `other_departures` в голове не отдаётся). В `AI_RULES` — «и не согласился на вылет из departure_used… другой город ему не называй. Иначе при nothing_found другой город называешь сам…»; «просто названный город вылета — не это» (в правилах нет названий городов — `settings-in-texts.spec.ts`); в описании `departure_only`: «просто названный город («из Бишкека», «вылет из Бишкека») — null». Тест «… flies only from his city» ждёт отсутствия обоих полей и поисков только из Бишкека — падал. Хеш правил `f767fc9e…66f9`, прибавка длины +147 (всего +485).
3. **«Вылетов нет» при вылетах, не подошедших по условиям.** `DepartureWhy` и `DEPARTURE_WHY` получили `no_match: 'на эти даты туров с этими условиями нет.'`; выбор: перелёт → `no_flight`, нет мест → `no_seats`, названные `input.meals`/`input.resorts`/`input.stars` → `no_match`, иначе `empty` (`query.data.stars` не годится: код сам ставит 4–5). Тест на питание, курорт и звёзды — падал.
4. **Общий срок запасного поиска.** Поиск из запасного города — в гонке с таймером `search.deadlineSeconds` (`unref`, снимается `finally`, поиск не отменяется — его ответ ляжет в кэш); по истечении — прежний ответ города клиента. Тест на фальшивых таймерах (ответ через срок + 1 с) — падал.
5. В описании `search_tours`: «…— о городе клиента; dates и cheapest_dates — о departure_used».
6. `more_hotels`: в ветке `else if (switchTo !== undefined)` случай «в запасном городе все отели уже показаны» (`results`, `total > 0`, `offers` пусто) пропускается — `other_departure_found` без цены не отдаётся (отдельного теста нет).
7. Тест-защита: не переключается при `partial`; «тихий» поиск не переключается — это первый вызов в тестах бюджета (запасной город искался только последним поиском).

**Выводы:** до кода — `ai-empty-search.spec.ts`: `Tests  4 failed | 18 passed (22)` (departure_only, бюджет, питание/курорт/звёзды, срок); после — `src/ai` и `src/search`: `Test Files  176 passed (176)`, `Tests  1718 passed (1718)`. Типы `@amin/api`, `@amin/contracts`, `@amin/admin`, `pnpm lint`, `pnpm format:check` — чисто.
