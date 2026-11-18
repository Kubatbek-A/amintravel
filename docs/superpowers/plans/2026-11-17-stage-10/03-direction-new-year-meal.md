# Этап 10, часть 3. Новый год внутри поездки и направление внутри страны — Implementation Plan

> **For agentic workers:** порядок работы — только `docs/superpowers/PROCESS.md`. План применяется автором один раз к рабочей ветке; эта ветка и сливается. Повторно план не применять.

ШАПКА_ЧАСТИ

---
### Task 1: Окна дат поиска «на Новый год» и ключ кэша

**Files:**
- Modify: `apps/api/src/search/search-plan.ts`, `apps/api/src/search/search-plan.spec.ts`

- [ ] **Step 1: Убедиться, что основа — та, на которой написан план**

```bash
git log --oneline -1 | cut -c1-7; ls apps/api/drizzle/*.sql | tail -1
```

Expected: `aa264b8`, `apps/api/drizzle/0053_priority_hotels.sql`. Настоящий вывод: `aa264b8`, `apps/api/drizzle/0053_priority_hotels.sql`.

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

edit('apps/api/src/search/search-plan.spec.ts', [
    ("  narrowRange,\n  normalizeName,\n", "  narrowRange,\n  newYearWindows,\n  normalizeName,\n"),
    (r'''describe('dates', () => {
''', r'''describe('the windows of the AI’s search over the New Year (stage 10, part 3)', () => {
  it('asks the departures whose every stay of the nights asked has the 31st in it apart, the days before them in a window of their own', () => {
    // The owner's dialogue of 2026-11-18: 24–31.12, 6–8 nights.
    expect(newYearWindows({ from: '2026-12-24', to: '2026-12-31' }, { from: 6 }, 2)).toEqual([
      { from: '2026-12-24', to: '2026-12-25' },
      { from: '2026-12-26', to: '2026-12-31' },
    ]);
    // 7 nights from the 25th: every departure holds the New Year — one window.
    expect(newYearWindows({ from: '2026-12-25', to: '2026-12-31' }, { from: 7 }, 2)).toEqual([
      { from: '2026-12-25', to: '2026-12-31' },
    ]);
    // December asked whole: the days before in one window.
    expect(newYearWindows({ from: '2026-12-01', to: '2026-12-31' }, { from: 6 }, 2)).toEqual([
      { from: '2026-12-01', to: '2026-12-25' },
      { from: '2026-12-26', to: '2026-12-31' },
    ]);
    // One window allowed: the New Year's only; the days after the 31st are never asked.
    expect(newYearWindows({ from: '2026-12-01', to: '2027-01-05' }, { from: 6 }, 1)).toEqual([
      { from: '2026-12-26', to: '2026-12-31' },
    ]);
  });

  it('every stay of the window of the New Year holds the night of the 31st', () => {
    for (const nights of [6, 7, 8]) {
      const [, inTrip] = newYearWindows({ from: '2026-12-24', to: '2026-12-31' }, { from: 6 }, 2)!;
      for (let day = inTrip!.from; day <= inTrip!.to; day = addDays(day, 1)) {
        expect([day, nights, spansNewYear(day, nights)]).toEqual([day, nights, true]);
      }
    }
    // The window of the description of search_tours (24–31.12 for 6–8 nights) has departures that
    // return before the holiday: the 24th for 6 nights — the 30th.
    expect(spansNewYear('2026-12-24', 6)).toBe(false);
    expect(spansNewYear('2026-12-25', 6)).toBe(false);
  });

  it('leaves a range that has no such departure as it is', () => {
    expect(
      newYearWindows({ from: '2026-12-10', to: '2026-12-20' }, { from: 7 }, 2),
    ).toBeUndefined();
    expect(
      newYearWindows({ from: '2027-01-02', to: '2027-01-10' }, { from: 7 }, 2),
    ).toBeUndefined();
  });

  it('keys the AI’s search over the New Year apart in the cache', () => {
    expect(queryHash(QUERY, undefined, true, true)).not.toBe(queryHash(QUERY, undefined, true));
    expect(queryHash(QUERY, undefined, true, false)).toBe(queryHash(QUERY, undefined, true));
  });
});

describe('dates', () => {
'''),
])
print('edited')
PY
pnpm vitest run apps/api/src/search/search-plan.spec.ts 2>&1 | grep -E "Tests |FAIL|Error" | head -5
```

Expected: FAIL — `newYearWindows` нет. Настоящий вывод: `Failed Tests 4` — три теста `newYearWindows` (`TypeError: newYearWindows is not a function`) и ключ кэша (четвёртый аргумент `queryHash` не читается).

- [ ] **Step 3: Окна и ключ**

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

edit('apps/api/src/search/search-plan.ts', [
    (r''' * hotels of the agency's list are asked apart (`agency`, stage 10, part 2: the AI's search). Two
 * requests have one key exactly when they ask for the same search.
 */
export function queryHash(
  query: SearchQuery,
  hotel?: { key: string; windows?: readonly DateWindow[] },
  agency = false,
): string {
  const normalized = normalizeQuery(query);
  const canonical = JSON.stringify([
    // The AI's search that asks for the hotels of the agency's list apart (stage 10, part 2).
    ...(agency ? ['agency'] : []),
''', r''' * hotels of the agency's list are asked apart (`agency`, stage 10, part 2: the AI's search), and
 * whether the dates are asked in the windows of the New Year (`newYear`, stage 10, part 3:
 * newYearWindows). Two requests have one key exactly when they ask for the same search.
 */
export function queryHash(
  query: SearchQuery,
  hotel?: { key: string; windows?: readonly DateWindow[] },
  agency = false,
  newYear = false,
): string {
  const normalized = normalizeQuery(query);
  const canonical = JSON.stringify([
    // The AI's search that asks for the hotels of the agency's list apart (stage 10, part 2).
    ...(agency ? ['agency'] : []),
    // The AI's search «на Новый год»: its windows are not those of the same request (part 3).
    ...(newYear ? ['new_year'] : []),
'''),
    (r'''  return checkIn <= eve && eve < addDays(checkIn, nights);
}
''', r'''  return checkIn <= eve && eve < addDays(checkIn, nights);
}

/**
 * The windows of the dates of the AI's search «на Новый год» (stage 10, part 3; the owner's dialogue
 * of 2026-11-18: 24–31.12 for 6–8 nights listed the cheapest offer of each hotel — the departures of
 * the 24th and the 25th for 6 nights, back before the holiday). A page holds the cheapest offer of
 * each hotel of a window, so the departures whose every stay of the nights asked holds the night of
 * the 31st — from the 1st of January less `nights.from` to the 31st — are a window of their own;
 * the days before them are another when `count` allows two (their cheapest is the price «до
 * праздника»). Departures after the 31st never hold the New Year: not asked. Undefined — the range
 * has no such departure: it is searched as it is.
 */
export function newYearWindows(
  range: DateWindow,
  nights: { from: number },
  count: number,
): DateWindow[] | undefined {
  const eve = `${range.from.slice(0, 4)}-12-31`;
  const first = addDays(eve, 1 - nights.from);
  const from = range.from > first ? range.from : first;
  const to = range.to < eve ? range.to : eve;
  if (from > to) return undefined;
  const inTrip = { from, to };
  return count >= 2 && range.from < from
    ? [{ from: range.from, to: addDays(from, -1) }, inTrip]
    : [inTrip];
}
'''),
])
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 4: Проверить**

Run: `pnpm vitest run apps/api/src/search/search-plan.spec.ts && pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json`

Expected: PASS. Настоящий вывод: `Test Files  1 passed (1)`, `Tests  37 passed (37)`; типы — код 0. Prettier перенёс две строки `toBeUndefined` теста — в плане исправленный текст.

- [ ] **Step 5: Коммит**

```bash
git add apps/api/src/search docs/superpowers/plans/2026-11-17-stage-10/03-direction-new-year-meal.md
git commit -q -m "feat(search): the windows of the AI's search over the New Year, a key of its own

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: ХЕШ_1.

---
### Task 2: Из чего составляется список AI: Новый год в поездке и направление внутри страны

**Files:**
- Create: `apps/api/src/search/ai-scope.ts`, `apps/api/src/search/ai-scope.spec.ts`
- Modify: `apps/api/src/search/offer-pick.ts`, `apps/api/src/search/offer-pick.spec.ts`

Направление — тур поставщика (`offers.raw.tour`) вместе со всеми турами, с которыми у него есть общий отель (`hotel_key`: двойник у другого поставщика — тот же ключ), общий курорт (имя без регистра, `ё`/`е`, `ь`, «ия»/«я») или общее место тура («TR: Анталия из Бишкека (…)» и «TR: Анталия из Бишкека (BLOCK: …)» → «Анталия»). Связи считаются по всем предложениям поиска; вопрос задаётся по тем, что остались после фильтра Нового года.

- [ ] **Step 1: Написать падающие тесты**

Создайте `apps/api/src/search/ai-scope.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import {
  aiScope,
  cheaperBefore,
  directionsOf,
  matchDirection,
  type ScopeFacts,
  tourPlace,
} from './ai-scope.js';

type Offer = ScopeFacts & { id: string };
let made = 0;
const offer = (facts: Partial<ScopeFacts> & Pick<ScopeFacts, 'hotel' | 'price'>): Offer => {
  made += 1;
  return {
    id: `offer-${made}`,
    supplier: 'kompas',
    tour: null,
    resort: '',
    checkIn: '2026-12-28',
    nights: 6,
    ...facts,
  };
};
const facts = (one: Offer): ScopeFacts => one;

const ISTANBUL = 'TR: Стамбул из Бишкека (GDS)';
const ANTALYA = 'TR: Анталия из Бишкека (GDS: Pegasus Airlines прямой рейс)';
const ANTALYA_BLOCK = 'TR: Анталия из Бишкека (BLOCK: Southwind)';

/**
 * The owner's dialogue of 2026-11-18, made smaller: Istanbul (cheaper) and the coast of Antalya at
 * Kompas — two tours of the coast, one of them a block —, and a hotel of the coast at Crystal Bay
 * under a tour of another name (its twin at Kompas has the same key).
 */
const istanbulEarly = offer({
  hotel: 'k:1',
  tour: ISTANBUL,
  resort: 'Султанахмет',
  checkIn: '2026-12-24',
  price: 1_000,
});
const istanbulOver = offer({ hotel: 'k:1', tour: ISTANBUL, resort: 'Султанахмет', price: 1_100 });
const taksim = offer({ hotel: 'k:2', tour: ISTANBUL, resort: 'Таксим', price: 1_200 });
const kemerEarly = offer({
  hotel: 'k:10',
  tour: ANTALYA,
  resort: 'Кемер',
  checkIn: '2026-12-24',
  price: 1_300,
});
const kemerOver = offer({
  hotel: 'k:10',
  tour: ANTALYA,
  resort: 'Кемер',
  checkIn: '2026-12-27',
  nights: 7,
  price: 1_500,
});
const belek = offer({ hotel: 'k:11', tour: ANTALYA, resort: 'Белек', price: 1_700 });
const alanyaBlock = offer({
  hotel: 'k:12',
  tour: ANTALYA_BLOCK,
  resort: 'Аланья',
  checkIn: '2026-12-26',
  nights: 7,
  price: 1_600,
});
const belekCrystal = offer({
  hotel: 'k:11',
  supplier: 'crystalbay',
  tour: 'Antalya for online',
  resort: 'Belek',
  price: 1_650,
});
const OWNER = [
  istanbulEarly,
  istanbulOver,
  taksim,
  kemerEarly,
  kemerOver,
  belek,
  alanyaBlock,
  belekCrystal,
];
const OPTIONS = { newYear: false, direction: null, destination: null, resortsNamed: false };
const ids = (offers: readonly Offer[]) => offers.map((one) => one.id);

describe('the place of a tour, for the customer (stage 10, part 3)', () => {
  it.each([
    [ISTANBUL, 'Стамбул'],
    [ANTALYA, 'Анталия'],
    [ANTALYA_BLOCK, 'Анталия'],
    [
      'TH: Курорты Андаманского моря из Алматы (прилет Пхукет) а/к Sunday Airlines block',
      'Курорты Андаманского моря',
    ],
    ['VN: Фукуок из Бишкека (BLOCK)', 'Фукуок'],
    ['Dynamic Antalya', 'Antalya'],
    ['Antalya for online', 'Antalya for online'],
  ])('%s → %s', (tour, place) => {
    expect(tourPlace(tour)).toBe(place);
  });
});

describe('the directions of a search (stage 10, part 3)', () => {
  it('tells Istanbul from the coast, and makes one direction of the tours of the coast of both suppliers', () => {
    const directions = directionsOf(OWNER, facts);

    expect(
      directions.map((one) => [one.name, one.resorts, one.hotels, one.cheapest.id, one.tours]),
    ).toEqual([
      ['Стамбул', ['Султанахмет', 'Таксим'], 2, istanbulEarly.id, [ISTANBUL]],
      [
        'Анталия',
        // One hotel each, by name in code-unit order: the Latin first.
        ['Belek', 'Аланья', 'Белек', 'Кемер'],
        3,
        kemerEarly.id,
        [ANTALYA, 'Antalya for online', ANTALYA_BLOCK],
      ],
    ]);
  });

  it('names a direction without a tour in Russian by its resort of most hotels', () => {
    const latin = [
      offer({ hotel: 'c:1', tour: 'Bishkek Phu Quoc', resort: 'Фукуок', price: 900 }),
      offer({ hotel: 'c:2', tour: 'Bishkek Phu Quoc', resort: 'Фукуок', price: 950 }),
    ];
    expect(directionsOf(latin, facts).map((one) => one.name)).toEqual(['Фукуок']);
  });

  it('finds the direction the customer chose by its name, a resort or a word of them', () => {
    const directions = directionsOf(OWNER, facts);
    for (const said of [
      'Анталия',
      'Анталья',
      'побережье Антальи',
      'Кемер, Белек, Сиде, Аланья',
      'Алании',
    ]) {
      expect([said, matchDirection(directions, said)?.name]).toEqual([said, 'Анталия']);
    }
    expect(matchDirection(directions, 'в Стамбуле')?.name).toBe('Стамбул');
    expect(matchDirection(directions, 'Турция')).toBeUndefined();
    expect(matchDirection(directions, 'Каппадокия')).toBeUndefined();
  });
});

describe('what the AI’s list is made of (stage 10, part 3)', () => {
  it('asks the direction when the customer named only the country, by the trips over the New Year when asked', () => {
    const scope = aiScope(OWNER, facts, { ...OPTIONS, newYear: true });

    expect(scope.kind).toBe('directions');
    if (scope.kind !== 'directions') return;
    expect(
      scope.directions.map((one) => [one.name, one.cheapest.id, ids(one.offers), one.hotels]),
    ).toEqual([
      ['Стамбул', istanbulOver.id, ids([istanbulOver, taksim]), 2],
      ['Анталия', kemerOver.id, ids([kemerOver, belek, alanyaBlock, belekCrystal]), 3],
    ]);
    expect(scope.newYearMissed).toBe(false);
    expect(scope.directionUnknown).toBe(false);
  });

  it('lists the direction chosen, the trips over the New Year, and gives the departures before the holiday of it', () => {
    for (const asked of [
      { direction: 'Анталия' },
      { direction: 'побережье Антальи (Кемер, Белек)' },
      { destination: 'Анталья' },
      { direction: 'Каппадокия', destination: 'Анталья' },
    ]) {
      const scope = aiScope(OWNER, facts, { ...OPTIONS, newYear: true, ...asked });
      expect([asked, scope.kind]).toEqual([asked, 'offers']);
      if (scope.kind !== 'offers') continue;
      expect(ids(scope.offers)).toEqual(ids([kemerOver, belek, alanyaBlock, belekCrystal]));
      expect(scope.direction?.name).toBe('Анталия');
      expect(ids(scope.beforeNewYear)).toEqual([kemerEarly.id]);
    }
  });

  it('asks again when the direction passed is none of them, and never when the customer named resorts', () => {
    const unknown = aiScope(OWNER, facts, { ...OPTIONS, direction: 'Каппадокия' });
    expect(unknown.kind === 'directions' && unknown.directionUnknown).toBe(true);

    const named = aiScope(OWNER, facts, { ...OPTIONS, resortsNamed: true });
    expect(named.kind).toBe('offers');
    if (named.kind === 'offers') expect(ids(named.offers)).toEqual(ids(OWNER));
  });

  it('asks nothing in a country of one direction: every offer, as before', () => {
    const coast = [kemerEarly, kemerOver, belek, alanyaBlock, belekCrystal];
    const scope = aiScope(coast, facts, OPTIONS);

    expect(scope.kind).toBe('offers');
    if (scope.kind !== 'offers') return;
    expect(ids(scope.offers)).toEqual(ids(coast));
    expect(scope.direction).toBeUndefined();
    expect(scope.beforeNewYear).toEqual([]);
    // Offers without a tour (another kind of supplier): one direction.
    const plain = [
      offer({ hotel: 'x:1', price: 1 }),
      offer({ hotel: 'x:2', price: 2, resort: 'Кемер' }),
    ];
    expect(aiScope(plain, facts, OPTIONS).kind).toBe('offers');
  });

  it('lists the trips back before the holiday when none holds the New Year, and says so', () => {
    const early = [istanbulEarly, kemerEarly];
    const scope = aiScope(early, facts, { ...OPTIONS, newYear: true, direction: 'Кемер' });

    expect(scope.kind).toBe('offers');
    if (scope.kind !== 'offers') return;
    expect(scope.newYearMissed).toBe(true);
    expect(ids(scope.offers)).toEqual([kemerEarly.id]);
    expect(scope.beforeNewYear).toEqual([]);
  });

  it('tells the price before the holiday only when it is a tenth cheaper than the list at least', () => {
    expect(cheaperBefore(900, [1_000, 1_200])).toBe(true);
    expect(cheaperBefore(901, [1_000, 1_200])).toBe(false);
    expect(cheaperBefore(100, [])).toBe(false);
  });
});
```

В `apps/api/src/search/offer-pick.spec.ts` — тест самой дешёвой цены, которую список мог бы взять:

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

edit('apps/api/src/search/offer-pick.spec.ts', [
    ("import { cheaperBesides, type PickCandidate, pickOffers } from './offer-pick.js';\n",
     "import { cheaperBesides, cheapestAllowed, type PickCandidate, pickOffers } from './offer-pick.js';\n"),
    (r'''describe('the cheapest offer beside a list of the agency hotels only (stage 10, part 2)', () => {
''', r'''describe('the cheapest offer a list could have (stage 10, part 3: the price before the New Year)', () => {
  it('leaves out a hotel for adults only for a younger child and an offer put back', () => {
    const offers = [
      offer('Window', 700, { room: 'Standard NO WINDOW' }),
      offer('Adults', 750, { adultsFrom: 18 }),
      offer('Plain', 800),
      offer('Dear', 900),
    ];
    expect(cheapestAllowed(offers, { ...OPTIONS, childrenAges: [6] })?.hotel).toBe('Plain');
    expect(cheapestAllowed(offers, OPTIONS)?.hotel).toBe('Adults');
    expect(cheapestAllowed([], OPTIONS)).toBeUndefined();
  });
});

describe('the cheapest offer beside a list of the agency hotels only (stage 10, part 2)', () => {
'''),
])
print('edited')
PY
pnpm vitest run apps/api/src/search/ai-scope.spec.ts apps/api/src/search/offer-pick.spec.ts 2>&1 | grep -E "Tests |Test Files|Error:" | head -6
```

Expected: FAIL — нет `ai-scope.ts` и `cheapestAllowed`. Настоящий вывод: `Cannot find module './ai-scope.js'`, `TypeError: cheapestAllowed is not a function`; `Test Files  2 failed (2)`.

- [ ] **Step 2: Модуль и функция**

Создайте `apps/api/src/search/ai-scope.ts`:

```ts
import { normalizeName, spansNewYear } from './search-plan.js';

/*
 * What of a search the AI's list is made of (stage 10, part 3; the owner's dialogue of 2026-11-18:
 * «Турция на Новый год» listed five hotels of Istanbul back before the holiday). When the customer
 * asked for the New Year — the trips that hold its night; when the offers fall into several
 * directions of the country and the customer named none — none: the AI asks which, with the price
 * «от» of each, and no list goes. A direction is a tour of a supplier with every tour it shares a
 * hotel (`hotel_key`: a twin at another supplier is the same hotel), a resort or a place with — so
 * the tours of one coast of two suppliers are one, and Istanbul and the coast of Antalya are two.
 * Pure functions.
 */

/** What the scope reads of an offer. */
export interface ScopeFacts {
  /** The hotel: its `hotel_key` (a twin at another supplier has the same). */
  hotel: string;
  /** The supplier: a tour is its own. */
  supplier: string;
  /** SAMO's name of the tour (`offers.raw.tour`); null — none. */
  tour: string | null;
  resort: string;
  checkIn: string;
  nights: number;
  /** Comparable between the offers of one search (PickCandidate's price). */
  price: number;
}

/** A direction of a search: its offers and what the customer is told of it. */
export interface Direction<T> {
  /**
   * For the customer: the place of its tour of most hotels written in Russian («TR: Стамбул из
   * Бишкека (GDS)» → «Стамбул»), else its resort of most hotels.
   */
  name: string;
  /** Its resorts, those of most hotels first. */
  resorts: string[];
  /** The names of its tours, those of most hotels first. */
  tours: string[];
  /** How many hotels it has. */
  hotels: number;
  /** Its cheapest offer. */
  cheapest: T;
  /** Its offers, in their order. */
  offers: T[];
}

/** Options of the scope: what the customer asked for. */
export interface ScopeOptions {
  /** «На Новый год» (`search_tours.new_year`). */
  newYear: boolean;
  /** The direction the customer chose (`search_tours.direction`); null — none. */
  direction: string | null;
  /** The destination the model names the list by: a direction too, when it is one of them. */
  destination: string | null;
  /** The customer named resorts: the search asked only them, no direction is asked. */
  resortsNamed: boolean;
}

/**
 * The list's offers (`offers`): of the direction chosen (`direction`, none — every direction), the
 * trips over the New Year when asked, and the departures back before the holiday of that direction
 * (`beforeNewYear`: their cheapest may be told); `newYearMissed` — none holds the New Year, the
 * trips before it are listed. Or no list (`directions`): the directions the AI asks the customer
 * to choose from, cheapest first; `directionUnknown` — the direction passed is none of them.
 */
export type Scope<T> =
  | {
      kind: 'directions';
      directions: Direction<T>[];
      newYearMissed: boolean;
      directionUnknown: boolean;
    }
  | {
      kind: 'offers';
      offers: T[];
      direction: Direction<T> | undefined;
      newYearMissed: boolean;
      beforeNewYear: T[];
    };

/** The resorts of a direction the AI is told at most. */
export const DIRECTION_RESORTS = 6;
/** The price before the New Year is told when it is this share of the cheapest of the list at most. */
export const BEFORE_NEW_YEAR_SHARE = 0.9;

const CYRILLIC = /\p{Script=Cyrillic}/u;

/** A name of a place as compared: lower case, `ё` as `е`, no `ь`/`ъ`, «ия» as «я» (Анталия, Анталья). */
const loose = (name: string): string =>
  normalizeName(name).replace(/[ьъ]/gu, '').replace(/ия/gu, 'я');

/**
 * The place of a tour of SAMO, for the customer: without its country code, «Dynamic», the city of
 * the departure and what follows it, the brackets and the airline («TR: Анталия из Бишкека (GDS:
 * Pegasus Airlines прямой рейс)» → «Анталия»; «TH: Курорты Андаманского моря из Алматы (прилет
 * Пхукет) а/к Air Astana block» → «Курорты Андаманского моря»).
 */
export function tourPlace(tour: string): string {
  const named = tour
    .normalize('NFKC')
    .replace(/^\s*[A-Z]{2,4}\s*:\s*/u, '')
    .replace(/^Dynamic\s+/iu, '');
  return (named.split(/\s+из\s+|\s*\(|\s+[аa]\/[кk]\s+/iu)[0] ?? '').replace(/\s+/gu, ' ').trim();
}

const tourKey = (facts: ScopeFacts): string => `tour:${facts.supplier}\n${facts.tour ?? ''}`;

/**
 * The direction of each offer of `offers`, as a key: its tour joined with every tour it shares a
 * hotel, a resort or a place written in Russian with.
 */
export function directionKeys<T>(
  offers: readonly T[],
  factsOf: (offer: T) => ScopeFacts,
): (offer: T) => string {
  const parent = new Map<string, string>();
  const find = (key: string): string => {
    if (!parent.has(key)) parent.set(key, key);
    let at = key;
    while (parent.get(at) !== at) {
      const up = parent.get(parent.get(at)!)!;
      parent.set(at, up);
      at = up;
    }
    return at;
  };
  const join = (one: string, other: string): void => {
    const a = find(one);
    const b = find(other);
    if (a !== b) parent.set(b, a);
  };
  for (const offer of offers) {
    const facts = factsOf(offer);
    const tour = tourKey(facts);
    join(tour, `hotel:${facts.hotel}`);
    const resort = loose(facts.resort);
    if (resort !== '') join(tour, `resort:${resort}`);
    const place = facts.tour === null ? '' : tourPlace(facts.tour);
    if (CYRILLIC.test(place)) join(tour, `place:${loose(place)}`);
  }
  return (offer) => find(tourKey(factsOf(offer)));
}

/** The names of `entries`, each once (by `key`), those of most hotels first, then by name. */
function byHotels(
  entries: readonly { name: string; hotel: string }[],
  key: (name: string) => string,
): string[] {
  const groups = new Map<string, { name: string; hotels: Set<string> }>();
  for (const entry of entries) {
    const name = entry.name.trim();
    if (name === '') continue;
    const group = groups.get(key(name)) ?? { name, hotels: new Set<string>() };
    group.hotels.add(entry.hotel);
    groups.set(key(name), group);
  }
  return [...groups.values()]
    .sort(
      (one, other) =>
        other.hotels.size - one.hotels.size ||
        (one.name < other.name ? -1 : one.name > other.name ? 1 : 0),
    )
    .map((group) => group.name);
}

/**
 * The directions of `offers`, cheapest first (by the direction of each, `keyOf`: of these offers,
 * unless the keys of more offers are given).
 */
export function directionsOf<T>(
  offers: readonly T[],
  factsOf: (offer: T) => ScopeFacts,
  keyOf: (offer: T) => string = directionKeys(offers, factsOf),
): Direction<T>[] {
  const groups = new Map<string, T[]>();
  for (const offer of offers) {
    const key = keyOf(offer);
    groups.set(key, [...(groups.get(key) ?? []), offer]);
  }
  const directions = [...groups.values()].map((own): Direction<T> => {
    const all = own.map((offer) => ({ offer, facts: factsOf(offer) }));
    const resorts = byHotels(
      all.map(({ facts }) => ({ name: facts.resort, hotel: facts.hotel })),
      loose,
    );
    const tours = byHotels(
      all.map(({ facts }) => ({ name: facts.tour ?? '', hotel: facts.hotel })),
      (name) => name,
    );
    const place = tours.map(tourPlace).find((one) => CYRILLIC.test(one));
    let cheapest = all[0]!;
    for (const one of all) if (one.facts.price < cheapest.facts.price) cheapest = one;
    return {
      name: place ?? resorts[0] ?? tours[0] ?? '',
      resorts,
      tours,
      hotels: new Set(all.map(({ facts }) => facts.hotel)).size,
      cheapest: cheapest.offer,
      offers: own,
    };
  });
  return directions.sort(
    (one, other) =>
      factsOf(one.cheapest).price - factsOf(other.cheapest).price ||
      (one.name < other.name ? -1 : one.name > other.name ? 1 : 0),
  );
}

/** The words of a name as compared: four letters and more. */
const wordsOf = (text: string): string[] =>
  loose(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length >= 4);

/** Two words of one place: their start in common, endings aside («Антальи» — «Анталия»). */
function sameWord(one: string, other: string): boolean {
  const shorter = Math.min(one.length, other.length);
  let common = 0;
  while (common < shorter && one[common] === other[common]) common += 1;
  return common >= Math.max(4, shorter - 2);
}

/**
 * The direction the customer means by `said` (its name, a resort, the place of a tour, in any of
 * their forms): the one with most words of `said`; undefined — none has any.
 */
export function matchDirection<T>(
  directions: readonly Direction<T>[],
  said: string,
): Direction<T> | undefined {
  const asked = wordsOf(said);
  let best: Direction<T> | undefined;
  let most = 0;
  for (const direction of directions) {
    const own = [direction.name, ...direction.resorts, ...direction.tours.map(tourPlace)].flatMap(
      wordsOf,
    );
    const found = asked.filter((word) => own.some((one) => sameWord(word, one))).length;
    if (found > most) {
      best = direction;
      most = found;
    }
  }
  return best;
}

/**
 * What the AI's list of a search is made of (Scope): the trips over the New Year when asked (none
 * — every trip, `newYearMissed`); then the direction the customer chose (`direction`, else the
 * destination when it is a direction); none chosen, no resort named and the offers in two
 * directions or more — no list, the directions. The directions of every offer of the search.
 */
export function aiScope<T>(
  offers: readonly T[],
  factsOf: (offer: T) => ScopeFacts,
  options: ScopeOptions,
): Scope<T> {
  const spans = (offer: T): boolean => {
    const facts = factsOf(offer);
    return spansNewYear(facts.checkIn, facts.nights);
  };
  const inTrip = options.newYear ? offers.filter(spans) : [];
  const newYearMissed = options.newYear && inTrip.length === 0;
  const pool = options.newYear && !newYearMissed ? inTrip : [...offers];
  const keyOf = directionKeys(offers, factsOf);
  const directions = directionsOf(pool, factsOf, keyOf);
  const chosen =
    (options.direction === null ? undefined : matchDirection(directions, options.direction)) ??
    (options.destination === null ? undefined : matchDirection(directions, options.destination));
  if (chosen === undefined && !options.resortsNamed && directions.length >= 2) {
    return {
      kind: 'directions',
      directions,
      newYearMissed,
      directionUnknown: options.direction !== null,
    };
  }
  const key = chosen === undefined ? undefined : keyOf(chosen.cheapest);
  const ofChosen = (offer: T): boolean => key === undefined || keyOf(offer) === key;
  return {
    kind: 'offers',
    offers: chosen?.offers ?? pool,
    direction: chosen,
    newYearMissed,
    beforeNewYear:
      options.newYear && !newYearMissed
        ? offers.filter((offer) => !spans(offer) && ofChosen(offer))
        : [],
  };
}

/** Whether the price before the New Year is a tenth cheaper than the list at least. */
export function cheaperBefore(price: number, listed: readonly number[]): boolean {
  return listed.length > 0 && price <= Math.min(...listed) * BEFORE_NEW_YEAR_SHARE;
}
```

В `apps/api/src/search/offer-pick.ts` — самая дешёвая цена, которую список мог бы взять:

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

edit('apps/api/src/search/offer-pick.ts', [
    (r'''/**
 * Why the model's choice — the ids it chose (undefined: a label of no candidate) — cannot be the
''', r'''/**
 * The cheapest offer of `offers` a list could have (stage 10, part 3: the price before the holiday
 * of a search over the New Year): not of a hotel for adults only when a child is younger, not put
 * back; undefined — none.
 */
export function cheapestAllowed<T extends PickCandidate>(
  offers: readonly T[],
  options: Pick<PickOptions, 'starsAsked' | 'mealAsked' | 'childrenAges'>,
): T | undefined {
  const allowed = allowedOf(offers, options.childrenAges);
  const reasonOf = putBackOf(allowed, options);
  let cheapest: T | undefined;
  for (const offer of allowed) {
    if (reasonOf(offer) !== null) continue;
    if (cheapest === undefined || offer.price < cheapest.price) cheapest = offer;
  }
  return cheapest;
}

/**
 * Why the model's choice — the ids it chose (undefined: a label of no candidate) — cannot be the
'''),
])
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 3: Проверить**

Run: `pnpm vitest run apps/api/src/search/ai-scope.spec.ts apps/api/src/search/offer-pick.spec.ts && pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && pnpm exec prettier --check apps/api/src/search`

Expected: PASS. Настоящий вывод: `Test Files  2 passed (2)`, `Tests  36 passed (36)`; типы — код 0; Prettier чист. Отступления: ожидаемый порядок курортов направления исправлен на порядок `byHotels` (латинское «Belek» первым — при равном числе отелей по коду знака); Prettier переформатировал `ai-scope.ts`, `ai-scope.spec.ts` и импорт в `offer-pick.spec.ts` — в плане исправленный текст.

- [ ] **Step 4: Коммит**

```bash
git add apps/api/src/search docs/superpowers/plans/2026-11-17-stage-10/03-direction-new-year-meal.md
git commit -q -m "feat(search): what the AI's list is made of — the New Year in the trip, one direction of the country

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: ХЕШ_2.
