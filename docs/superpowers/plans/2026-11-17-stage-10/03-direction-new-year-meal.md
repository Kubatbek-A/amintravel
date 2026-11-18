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

---
### Task 3: Поиск AI: окна Нового года, направление до изучения и выбора модели

**Files:**
- Create: `apps/api/test/search-scope.int-spec.ts`
- Modify: `apps/api/src/search/search.service.ts`

Порядок в `#aiPage`: кандидаты поиска (как прежде, с отелями турфирмы) → `aiScope` (Новый год, направление) → если нужен вопрос — ответ без списка, **до** изучения отелей семьи (`OfferStudy`) и до кандидатов выбора модели; иначе изучение, места и `cheapest_other` — только по предложениям выбранного направления. Запрос отелей турфирмы (часть 2) идёт раньше, при ответе окна поставщика: он нужен для цен «от» в вопросе (побережье Антальи в случае владельца — это в том числе отели турфирмы), а второй вызов `search_tours` с направлением берёт тот же поиск из кэша (`search.cacheMinutes`; ключ не зависит от направления) — без повторных запросов.

- [ ] **Step 1: Написать падающий тест**

Создайте `apps/api/test/search-scope.int-spec.ts`:

```ts
import type { KgsRates, SearchQuery } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { inArray } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { priorityHotels, searches, suppliers } from '../src/db/schema.js';
import { HotelLinks } from '../src/hotels/hotel-links.js';
import { HotelMatches } from '../src/hotels/hotel-matches.js';
import { KompasPages } from '../src/hotels/kompas-pages.js';
import { PriorityHotels } from '../src/priority-hotels/priority-hotels.js';
import type { OfferStudy } from '../src/search/offer-study.js';
import { SearchCatalog } from '../src/search/search-catalog.js';
import { SearchStore } from '../src/search/search-store.js';
import {
  type AiSearchResults,
  type SearchLogger,
  type SearchOptions,
  SearchService,
} from '../src/search/search.service.js';
import type { SettingsService } from '../src/settings/settings.service.js';
import { SuppliersService } from '../src/suppliers/suppliers.service.js';
import { createTestApp } from './support/create-test-app.js';
import { FakeSamoServer, type FakeSamoRequest } from './support/fake-samo-server.js';
import {
  clearSearchCatalog,
  daysFromToday,
  pricesAnswer,
  type ScriptedPrice,
  type SearchSuppliers,
  seedSearchCatalog,
} from './support/search-catalog.js';

const KOMPAS_TOKEN = 'fake-samo-token-scope-kompas';
const CRYSTAL_TOKEN = 'fake-samo-token-scope-crystal';

interface SearchSettings {
  'search.cacheMinutes': number;
  'search.maxRequestsPerSearch': number;
  'search.supplierConcurrency': number;
  'search.priorityPlaces': number;
  'search.studyHotels': number;
  'business.kgsRates': KgsRates;
}
const DEFAULTS: SearchSettings = {
  'search.cacheMinutes': 0,
  'search.maxRequestsPerSearch': 6,
  'search.supplierConcurrency': 2,
  'search.priorityPlaces': 20,
  'search.studyHotels': 12,
  'business.kgsRates': { USD: 87.5 },
};

const ISTANBUL = 'TR: Стамбул из Бишкека (GDS)';
const COAST = 'TR: Анталия из Бишкека (GDS: Pegasus Airlines прямой рейс)';
/** The owner's dialogue of 2026-11-18, made smaller: Istanbul cheaper than the coast. */
const HOTELS: ScriptedPrice[] = [
  {
    hotelKey: '3001',
    hotel: 'Kompas Old City',
    price: 900,
    fields: { tour: ISTANBUL, town: 'Султанахмет', townKey: '53' },
  },
  {
    hotelKey: '3002',
    hotel: 'Kompas Bosphorus',
    price: 950,
    fields: { tour: ISTANBUL, town: 'Султанахмет', townKey: '53' },
  },
  {
    hotelKey: '3010',
    hotel: 'Kompas Kemer Beach',
    price: 1_200,
    fields: { tour: COAST, town: 'Кемер', townKey: '51' },
  },
  {
    hotelKey: '3011',
    hotel: 'Kompas Belek Palace',
    price: 1_400,
    fields: { tour: COAST, town: 'Белек', townKey: '54' },
  },
];
/** The year of the next New Year whose 24th of December has not come. */
const YEAR = (() => {
  const today = daysFromToday(0);
  const year = Number(today.slice(0, 4));
  return today < `${year}-12-24` ? year : year + 1;
})();
const BEFORE = `${YEAR}1224`;
const OVER = `${YEAR}1226`;

/**
 * Kompas: a window departing before the holiday answers at the prices of HOTELS, the window of
 * the New Year dearer by 300 (`over`: none of it, when it has nothing).
 */
const kompasPrices = (params: Record<string, string>, over: readonly ScriptedPrice[] = HOTELS) =>
  pricesAnswer(
    params,
    params['CHECKIN_BEG'] === OVER
      ? over.map((hotel) => ({ ...hotel, price: hotel.price + 300 }))
      : HOTELS,
  );

/**
 * What the AI's list of a search is made of (stage 10, part 3: the owner's dialogue of 2026-11-18
 * — «Турция на Новый год» listed five hotels of Istanbul back before the holiday): the windows of
 * the New Year, the trips that hold it, and the direction of the country asked before the study
 * of the hotels and the candidates of the model's choice.
 */
describe('the AI’s search over the New Year and the directions of a country', () => {
  let kompasFake: FakeSamoServer;
  let crystalFake: FakeSamoServer;
  let app: NestFastifyApplication;
  let db: Db;
  let ids: SearchSuppliers;
  const studied: string[][] = [];
  const study: Pick<OfferStudy, 'study'> = {
    study: (offers) => {
      studied.push(offers.map((offer) => offer.hotelName));
      return Promise.resolve(new Map());
    },
  };
  const logger: SearchLogger = { info: () => {}, warn: () => {}, error: () => {} };
  const searchIds: string[] = [];

  const serviceWith = (settings: Partial<SearchSettings> = {}) => {
    const values: SearchSettings = { ...DEFAULTS, ...settings };
    const stub = {
      get: (key: keyof SearchSettings) => Promise.resolve(values[key]),
    } as unknown as Pick<SettingsService, 'get'>;
    return new SearchService(
      app.get(SuppliersService),
      app.get(SearchCatalog),
      app.get(SearchStore),
      stub,
      logger,
      5_000,
      app.get(HotelMatches),
      app.get(KompasPages),
      app.get(HotelLinks),
      app.get(PriorityHotels),
      study,
    );
  };
  /** The owner's request: 24–31.12, 6–8 nights; `adults` keeps the cache of one test from another. */
  const owner = (more: Partial<SearchQuery> = {}): SearchQuery => ({
    departure: 'Бишкек',
    country: 'Турция',
    resorts: [],
    checkIn: { from: `${YEAR}-12-24`, to: `${YEAR}-12-31` },
    nights: { from: 6, to: 8 },
    adults: 2,
    childrenAges: [],
    meals: [],
    stars: [],
    ...more,
  });
  const NEW_YEAR: SearchOptions = { forAi: true, pageSize: 5, newYear: true };
  const search = async (
    query: SearchQuery,
    options: SearchOptions = NEW_YEAR,
    settings: Partial<SearchSettings> = {},
  ): Promise<AiSearchResults> => {
    const found = await serviceWith(settings).search(query, options);
    if (found.kind !== 'results') throw new Error(`expected results, got ${found.kind}`);
    searchIds.push(found.searchId);
    return found;
  };
  const priceRequests = (fake: FakeSamoRequest[]) =>
    fake.filter((request) => request.action === 'SearchTour_PRICES');
  /** The dates of the windows asked of Kompas, in order (they are asked at once). */
  const windowsAsked = () =>
    priceRequests(kompasFake.requests)
      .map((request) => [request.params['CHECKIN_BEG'], request.params['CHECKIN_END']])
      .sort((one, other) => (one[0]! < other[0]! ? -1 : 1));
  const listed = (found: AiSearchResults) =>
    found.offers.map((offer) => [offer.hotel, offer.checkIn, offer.nights]);
  const answerAll = () => {
    kompasFake.reply('SearchTour_PRICES', (params) => kompasPrices(params));
    crystalFake.reply('SearchTour_PRICES', (params) => pricesAnswer(params, []));
  };

  beforeAll(async () => {
    kompasFake = await FakeSamoServer.start(KOMPAS_TOKEN);
    crystalFake = await FakeSamoServer.start(CRYSTAL_TOKEN);
    app = await createTestApp({
      env: {
        SUPPLIER_1_BASE_URL: kompasFake.baseUrl,
        SUPPLIER_1_API_TOKEN: KOMPAS_TOKEN,
        SUPPLIER_2_BASE_URL: crystalFake.baseUrl,
        SUPPLIER_2_API_TOKEN: CRYSTAL_TOKEN,
      },
    });
    db = app.get<Db>(DATABASE);
    const rows = await db.select().from(suppliers);
    ids = {
      kompas: rows.find((row) => row.code === 'kompas')!.id,
      crystalbay: rows.find((row) => row.code === 'crystalbay')!.id,
    };
    await seedSearchCatalog(db, ids);
    answerAll();
  });

  afterEach(() => {
    kompasFake.reset();
    crystalFake.reset();
    studied.length = 0;
    answerAll();
  });

  afterAll(async () => {
    await db.delete(priorityHotels).where(inArray(priorityHotels.name, ['Kompas Belek Palace']));
    if (searchIds.length > 0) await db.delete(searches).where(inArray(searches.id, searchIds));
    await clearSearchCatalog(db, ids);
    await app.close();
    await kompasFake.close();
    await crystalFake.close();
  });

  it('asks the departures over the New Year in a window of their own, and the direction with the prices «от» instead of a mixed list', async () => {
    const found = await search(owner({ childrenAges: [6] }));

    expect(windowsAsked()).toEqual([
      [BEFORE, `${YEAR}1225`],
      [OVER, `${YEAR}1231`],
    ]);
    expect(found.total).toBe(8);
    expect(found.offers).toEqual([]);
    expect(found.picks).toEqual({});
    // The trips over the New Year only: dearer by 300.
    expect(found.directions).toEqual([
      {
        name: 'Стамбул',
        resorts: ['Султанахмет'],
        hotels: 2,
        price: 1_200,
        currency: 'USD',
        priceKgs: 105_000,
        tours: [ISTANBUL],
        departureTimes: ['18:00', '22:30'],
      },
      {
        name: 'Анталия',
        resorts: ['Белек', 'Кемер'],
        hotels: 2,
        price: 1_500,
        currency: 'USD',
        priceKgs: 131_250,
        tours: [COAST],
        departureTimes: ['18:00', '22:30'],
      },
    ]);
    // The family's hotels are not studied for a direction nobody chose.
    expect(studied).toEqual([]);
  });

  it('lists the direction chosen from the cache of the search — no request more —, the trips over the New Year, and the price before the holiday', async () => {
    const query = owner({ adults: 3 });
    const cache = { 'search.cacheMinutes': 30 };
    await search(query, NEW_YEAR, cache);
    const asked = priceRequests(kompasFake.requests).length;

    const chosen = await search(
      query,
      { ...NEW_YEAR, direction: 'побережье Антальи', destination: 'Турция' },
      cache,
    );

    expect(priceRequests(kompasFake.requests)).toHaveLength(asked);
    expect(chosen.cached).toBe(true);
    expect(chosen.directions).toBeUndefined();
    expect(chosen.direction).toBe('Анталия');
    expect(listed(chosen)).toEqual([
      ['Kompas Kemer Beach', `${YEAR}-12-26`, 6],
      ['Kompas Belek Palace', `${YEAR}-12-26`, 6],
    ]);
    // 1 200 back on the 30th: a tenth cheaper than 1 500 at least.
    expect(chosen.beforeNewYear).toEqual({
      price: 1_200,
      currency: 'USD',
      priceKgs: 105_000,
      checkIn: `${YEAR}-12-24`,
      nights: 6,
    });
    expect(chosen.newYearMissed).toBeUndefined();
    // The destination alone names a direction too: no question.
    const named = await search(query, { ...NEW_YEAR, destination: 'Кемер' }, cache);
    expect(named.direction).toBe('Анталия');
  });

  it('lists the trips back before the holiday when none holds the New Year, and says so', async () => {
    kompasFake.reply('SearchTour_PRICES', (params) => kompasPrices(params, []));

    const asked = await search(owner({ adults: 4 }));
    expect(asked.directions?.map((one) => one.name)).toEqual(['Стамбул', 'Анталия']);
    expect(asked.newYearMissed).toBe(true);

    const found = await search(owner({ adults: 4 }), { ...NEW_YEAR, direction: 'Анталия' });
    expect(listed(found)).toEqual([
      ['Kompas Kemer Beach', `${YEAR}-12-24`, 6],
      ['Kompas Belek Palace', `${YEAR}-12-24`, 6],
    ]);
    expect(found.newYearMissed).toBe(true);
    expect(found.beforeNewYear).toBeUndefined();
  });

  it('studies the family’s hotels of the direction chosen only, and gives the model the candidates of it', async () => {
    const query = owner({ childrenAges: [6], adults: 1 });
    const question = await search(query, { ...NEW_YEAR, candidates: true });
    expect(question.candidates).toBeUndefined();
    expect(studied).toEqual([]);

    const found = await search(query, {
      ...NEW_YEAR,
      candidates: true,
      direction: 'Анталия',
      pageSize: 1,
    });
    expect(studied).toEqual([['Kompas Kemer Beach', 'Kompas Belek Palace']]);
    expect(found.candidates?.offers.map((offer) => offer.hotelName)).toEqual([
      'Kompas Kemer Beach',
      'Kompas Belek Palace',
    ]);
  });

  it('asks nothing when the customer named a resort, and searches a request without the New Year as before', async () => {
    const kemer = await search(owner({ resorts: ['Кемер'] }));
    expect(kemer.directions).toBeUndefined();
    expect(kemer.offers.length).toBeGreaterThan(0);

    kompasFake.reset();
    answerAll();
    const plain = await search(owner({ adults: 5 }), { forAi: true, pageSize: 5 });
    expect(windowsAsked()).toEqual([
      [BEFORE, `${YEAR}1227`],
      [`${YEAR}1228`, `${YEAR}1231`],
    ]);
    expect(plain.directions?.map((one) => one.price)).toEqual([900, 1_200]);
  });

  it('tells the cheapest offer beside a list of the agency hotels of the direction chosen, not of another', async () => {
    await db
      .insert(priorityHotels)
      .values([{ country: 'Турция', name: 'Kompas Belek Palace', first: true }]);

    const found = await search(owner({ adults: 6 }), {
      ...NEW_YEAR,
      direction: 'Анталия',
      pageSize: 1,
    });

    expect(listed(found).map(([hotel]) => hotel)).toEqual(['Kompas Belek Palace']);
    // Istanbul over the New Year is 1 200: the coast's 1 500 is told.
    expect(found.cheapestOther).toMatchObject({ price: 1_500, resort: 'Кемер' });
  });
});
```

```bash
pnpm vitest run apps/api/test/search-scope.int-spec.ts 2>&1 | grep -E "Tests |Test Files|✓|×" | head -12
```

Expected: FAIL — опций `newYear`, `direction` поиск не знает. Настоящий вывод: `Tests  6 failed (6)` — все шесть.

- [ ] **Step 2: Окна Нового года, направление, поля результата**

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

edit('apps/api/src/search/search.service.ts', [
    ("import { SearchCatalog, type SupplierPlan } from './search-catalog.js';\n",
     "import {\n  aiScope,\n  cheaperBefore,\n  DIRECTION_RESORTS,\n  type Direction,\n  type ScopeFacts,\n} from './ai-scope.js';\n"
     "import { SearchCatalog, type SupplierPlan } from './search-catalog.js';\n"),
    ("  narrowRange,\n  normalizeName,\n", "  narrowRange,\n  newYearWindows,\n  normalizeName,\n"),
    ("  cheaperBesides,\n  FAMILY_PARTY,\n", "  cheaperBesides,\n  cheapestAllowed,\n  FAMILY_PARTY,\n"),
    (r'''  candidates?: boolean;
}

/** What one request to a supplier ended with. */
''', r'''  candidates?: boolean;
  /**
   * The AI's search «на Новый год» (stage 10, part 3: `search_tours.new_year`): the dates are asked
   * in the windows of the New Year (newYearWindows), the list has the trips that hold its night.
   */
  newYear?: boolean;
  /** The direction of the country the customer chose (stage 10, part 3: `search_tours.direction`). */
  direction?: string | null;
  /** The destination the AI names the list by (`search_tours.destination`): a direction too. */
  destination?: string | null;
}

/** What one request to a supplier ended with. */
'''),
    (r'''/**
 * The results of the AI's search with the candidates of its list (`SearchOptions.candidates`) and
 * the cheapest offer beside a list of the agency's hotels only (stage 10, part 2).
 */
export type AiSearchResults = SearchResults & {
  candidates?: AiCandidates;
  cheapestOther?: CheapestOther;
};
''', r'''/**
 * A direction of the country the customer chooses from before the AI's list (stage 10, part 3):
 * its name for the customer, its resorts (those of most hotels first, DIRECTION_RESORTS at most),
 * its hotels, the price of its cheapest offer, the names of its tours (SAMO's) and the times of
 * the flights there of its offers.
 */
export interface AiDirection {
  name: string;
  resorts: string[];
  hotels: number;
  price: number;
  currency: string;
  priceKgs: number | null;
  tours: string[];
  departureTimes: string[];
}

/** The cheapest trip back before the New Year beside a list over it (stage 10, part 3). */
export interface BeforeNewYear {
  price: number;
  currency: string;
  priceKgs: number | null;
  checkIn: string;
  nights: number;
}

/** What the AI is told of what its list is made of (stage 10, part 3: AiSearchResults). */
interface ScopeTold {
  directions?: AiDirection[];
  directionUnknown?: true;
  direction?: string;
  newYearMissed?: true;
  beforeNewYear?: BeforeNewYear;
}

/**
 * The results of the AI's search with the candidates of its list (`SearchOptions.candidates`) and
 * the cheapest offer beside a list of the agency's hotels only (stage 10, part 2). Stage 10, part
 * 3: `directions` — no list, the customer chooses the direction first (`directionUnknown` — the
 * one passed is none of them); `direction` — the one the list is of; `newYearMissed` — asked for
 * the New Year, no trip holds it, the trips back before it are listed; `beforeNewYear` — the
 * cheapest trip back before it, a tenth cheaper than the list at least.
 */
export type AiSearchResults = SearchResults &
  ScopeTold & {
    candidates?: AiCandidates;
    cheapestOther?: CheapestOther;
  };

/** A direction of the AI's search as the results give it (stage 10, part 3). */
export function aiDirectionOf<T extends { stored: StoredOffer }>(
  direction: Direction<T>,
): AiDirection {
  const cheapest = direction.cheapest.stored;
  const times = direction.offers.flatMap(
    (offer) => readOfferRaw(offer.stored.raw).departureTimes ?? [],
  );
  return {
    name: direction.name,
    resorts: direction.resorts.slice(0, DIRECTION_RESORTS),
    hotels: direction.hotels,
    price: cheapest.price,
    currency: cheapest.currency,
    priceKgs: cheapest.priceKgs,
    tours: direction.tours,
    departureTimes: [...new Set(times)].sort().slice(0, 3),
  };
}

/** The cheapest trip back before the New Year as the results give it (stage 10, part 3). */
export function beforeNewYearOf(offer: StoredOffer): BeforeNewYear {
  return {
    price: offer.price,
    currency: offer.currency,
    priceKgs: offer.priceKgs,
    checkIn: offer.checkIn,
    nights: offer.nights,
  };
}
'''),
    (r'''    const agencyAsked = options.forAi === true && options.hotel === undefined;
    const hash = queryHash(
      query,
      options.hotel === undefined
        ? undefined
        : {
            key: options.hotel.key,
            ...(options.hotel.windows === undefined ? {} : { windows: options.hotel.windows }),
          },
      agencyAsked,
    );
''', r'''    const agencyAsked = options.forAi === true && options.hotel === undefined;
    // The AI's list «на Новый год» (stage 10, part 3): its windows, a key of its own.
    const newYear = agencyAsked && options.newYear === true;
    const hash = queryHash(
      query,
      options.hotel === undefined
        ? undefined
        : {
            key: options.hotel.key,
            ...(options.hotel.windows === undefined ? {} : { windows: options.hotel.windows }),
          },
      agencyAsked,
      newYear,
    );
'''),
    ("    const given = options.hotel?.windows;\n",
     "    const given =\n"
     "      options.hotel?.windows ??\n"
     "      (newYear ? newYearWindows(query.checkIn, query.nights, share.windows) : undefined);\n"),
    (r'''      options.hotel === undefined && options.forAi === true
        ? this.#aiPage(search, pageSize, options.conversationId, options.candidates === true)
        : this.store
''', r'''      options.hotel === undefined && options.forAi === true
        ? this.#aiPage(search, pageSize, options)
        : this.store
'''),
    (r'''              candidates: undefined,
              cheapestOther: undefined,
            })),
      this.#missingRates(search),
    ]);
    const { offers, picks, agencyNotes, choices, candidates, cheapestOther } = page;
''', r'''              candidates: undefined,
              cheapestOther: undefined,
              told: {},
            })),
      this.#missingRates(search),
    ]);
    const { offers, picks, agencyNotes, choices, candidates, cheapestOther, told } = page;
'''),
    (r'''      ...(missing.length > 0 ? { budgetMissingRates: missing } : {}),
      ...(picks === undefined ? {} : { picks }),
''', r'''      ...(missing.length > 0 ? { budgetMissingRates: missing } : {}),
      // What the list is made of (stage 10, part 3): the directions to choose, the New Year.
      ...told,
      ...(picks === undefined ? {} : { picks }),
'''),
    (r'''   * them, and the code's list not stored — aiList stores the list shown. Stage 10, part 2: a list
   * of the agency's hotels only tells the cheapest offer beside it (cheaperBesides).
   */
  async #aiPage(
    search: Search,
    limit: number,
    conversationId: string | undefined,
    withCandidates: boolean,
  ): Promise<{
    offers: StoredOffer[];
    picks: Record<string, OfferPickReason>;
    agencyNotes: Record<string, string>;
    choices: Record<string, OfferChoice>;
    candidates?: Omit<AiCandidates, 'offers'> & { offers: StoredOffer[] };
    /** The cheapest offer beside a list of the agency's hotels only (stage 10, part 2). */
    cheapestOther?: StoredOffer;
  }> {
    const started = performance.now();
''', r'''   * them, and the code's list not stored — aiList stores the list shown. Stage 10, part 2: a list
   * of the agency's hotels only tells the cheapest offer beside it (cheaperBesides). Stage 10, part
   * 3 (aiScope), before the study and the candidates: the trips over the New Year when asked, and
   * the direction chosen — the offers in several directions and none chosen, no list: the
   * directions (`told`); the price before the holiday beside a list over it.
   */
  async #aiPage(
    search: Search,
    limit: number,
    asked: SearchOptions,
  ): Promise<{
    offers: StoredOffer[];
    picks: Record<string, OfferPickReason>;
    agencyNotes: Record<string, string>;
    choices: Record<string, OfferChoice>;
    candidates?: Omit<AiCandidates, 'offers'> & { offers: StoredOffer[] };
    /** The cheapest offer beside a list of the agency's hotels only (stage 10, part 2). */
    cheapestOther?: StoredOffer;
    /** What the list is made of (stage 10, part 3). */
    told: ScopeTold;
  }> {
    const started = performance.now();
    const conversationId = asked.conversationId;
    const withCandidates = asked.candidates === true;
'''),
    (r'''    const all = candidates.map((offer) => candidateOf(offer, offer.rated));
    const pool =
      studyHotels > 0 && all.length > 0 && needsStudy(search.query)
        ? await this.#studied(
            search,
            all,
''', r'''    const found = candidates.map((offer) => candidateOf(offer, offer.rated));
    // What the list is made of (stage 10, part 3): before the study and the model's candidates —
    // a direction nobody chose is neither studied nor offered.
    const scope = aiScope(found, factsOf, {
      newYear: asked.newYear === true,
      direction: asked.direction ?? null,
      destination: asked.destination ?? null,
      resortsNamed: search.query.resorts.length > 0,
    });
    if (scope.kind === 'directions') {
      return {
        offers: [],
        picks: {},
        agencyNotes: {},
        choices: {},
        told: {
          directions: scope.directions.map(aiDirectionOf),
          ...(scope.directionUnknown ? { directionUnknown: true as const } : {}),
          ...(scope.newYearMissed ? { newYearMissed: true as const } : {}),
        },
      };
    }
    const all = scope.offers;
    // Beside a list over the New Year, the cheapest trip back before it, when it is much cheaper.
    const toldOf = (listed: readonly AiCandidate[]): ScopeTold => {
      const before = cheapestAllowed(scope.beforeNewYear, options);
      return {
        ...(scope.direction === undefined ? {} : { direction: scope.direction.name }),
        ...(scope.newYearMissed ? { newYearMissed: true as const } : {}),
        ...(before !== undefined &&
        cheaperBefore(
          before.price,
          listed.map((offer) => offer.price),
        )
          ? { beforeNewYear: beforeNewYearOf(before.stored) }
          : {}),
      };
    };
    const pool =
      studyHotels > 0 && all.length > 0 && needsStudy(search.query)
        ? await this.#studied(
            search,
            all,
'''),
    (r'''      const cheaper = cheaperBesides(all, options, list);
      return {
        offers: list.map(({ offer }) => offer.stored),
        picks,
        agencyNotes,
        choices,
        ...(cheaper === undefined ? {} : { cheapestOther: cheaper.stored }),
        candidates: {
''', r'''      const cheaper = cheaperBesides(all, options, list);
      return {
        offers: list.map(({ offer }) => offer.stored),
        picks,
        agencyNotes,
        choices,
        ...(cheaper === undefined ? {} : { cheapestOther: cheaper.stored }),
        told: toldOf(list.map(({ offer }) => offer)),
        candidates: {
'''),
    (r'''    const cheaper = cheaperBesides(all, options, picked);
    return {
      offers,
      picks,
      agencyNotes,
      choices,
      ...(cheaper === undefined ? {} : { cheapestOther: cheaper.stored }),
    };
  }
''', r'''    const cheaper = cheaperBesides(all, options, picked);
    return {
      offers,
      picks,
      agencyNotes,
      choices,
      ...(cheaper === undefined ? {} : { cheapestOther: cheaper.stored }),
      told: toldOf(picked.map(({ offer }) => offer)),
    };
  }
'''),
    (r'''      stored: offer,
    });
    const options: PickOptions = {
''', r'''      stored: offer,
    });
    // What the scope of the list reads of a candidate (stage 10, part 3).
    const factsOf = (one: AiCandidate): ScopeFacts => ({
      hotel: one.hotel,
      supplier: one.stored.supplierId,
      tour: readOfferRaw(one.stored.raw).tour ?? null,
      resort: one.stored.resortName,
      checkIn: one.stored.checkIn,
      nights: one.stored.nights,
      price: one.price,
    });
    const options: PickOptions = {
'''),
])
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 3: Проверить**

Run: `pnpm vitest run apps/api/test/search-scope.int-spec.ts apps/api/test/search-agency.int-spec.ts apps/api/test/search.int-spec.ts && pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && pnpm exec prettier --check apps/api/src/search apps/api/test/search-scope.int-spec.ts`

Expected: PASS. Настоящий вывод: `Test Files  3 passed (3)`, `Tests  55 passed (55)`; типы — код 0; ESLint и Prettier чисты. Отступления при применении: в тесте — окна сравниваются по порядку дат (поставщика спрашивают одновременно), лишний помощник `addDaysTo` убран, у вопроса без списка `picks` — пустой объект; в правке `search.service.ts` — отступ комментария `#aiPage` и перенос импорта по Prettier. В плане — исправленный текст.

- [ ] **Step 4: Коммит**

```bash
git add apps/api/src/search apps/api/test/search-scope.int-spec.ts docs/superpowers/plans/2026-11-17-stage-10/03-direction-new-year-meal.md
git commit -q -m "feat(search): the AI's list over the New Year, the direction of the country asked before the study

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: ХЕШ_3.

---
### Task 4: `search_tours`: признак Нового года, направление, вопрос о направлении; правила модели

**Files:**
- Modify: `apps/api/src/ai/ai-tools.ts`, `apps/api/src/ai/ai-context.ts`, `apps/api/src/ai/ai-tools.spec.ts`, `apps/api/src/ai/ai-context.spec.ts`, `apps/api/src/ai/ai-model-picks.spec.ts`, `apps/api/src/ai/eval/ai-eval.spec.ts`, `apps/api/test/ai-tools.int-spec.ts`, `apps/api/test/ai-turn.int-spec.ts`, `apps/api/test/ai-turn-lead.int-spec.ts`, `apps/api/test/test-chat-runner.int-spec.ts`

Новые поля строгой схемы обязательны (строгий режим OpenAI: `new_year` — `boolean`, `direction` — строка или `null`), поэтому аргументы `search_tours` во всех тестах получают `new_year: false, direction: null`. Вопрос о направлении — `status: choose_direction` без `offers` и без списка клиенту (`list` нет, `ConversationOffers.number` не вызывается: текущая подборка клиента не меняется).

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

# The arguments of search_tours in the tests: the two fields of the strict schema.
for path, indent in [
    ('apps/api/src/ai/ai-model-picks.spec.ts', '  '),
    ('apps/api/src/ai/eval/ai-eval.spec.ts', '  '),
    ('apps/api/test/ai-tools.int-spec.ts', '    '),
    ('apps/api/test/ai-turn.int-spec.ts', '  '),
    ('apps/api/test/ai-turn-lead.int-spec.ts', '  '),
    ('apps/api/test/test-chat-runner.int-spec.ts', '  '),
]:
    edit(path, [(f'{indent}budget_currency: null,\n{indent}destination: null,\n',
                 f'{indent}budget_currency: null,\n{indent}destination: null,\n{indent}new_year: false,\n{indent}direction: null,\n')])
edit('apps/api/src/ai/ai-tools.spec.ts', [
    ("  budget_currency: 'KGS',\n  destination: null,\n};\n",
     "  budget_currency: 'KGS',\n  destination: null,\n  new_year: false,\n  direction: null,\n};\n"),
    ("import type { AiSearchResults } from '../search/search.service.js';\n",
     "import type { AiDirection, AiSearchResults } from '../search/search.service.js';\n"),
])
edit('apps/api/src/ai/ai-context.spec.ts', [
    ("    expect(AI_RULES).toContain('предлагай только варианты с over_new_year');\n",
     "    expect(AI_RULES).toContain('предлагай только варианты с over_new_year');\n"
     "    // Stage 10, part 3: the code lists them when told — the model passes new_year.\n"
     "    expect(AI_RULES).toContain('передай search_tours new_year: true');\n"
     "    expect(AI_RULES).toContain('before_new_year');\n"),
])
spec = Path('apps/api/src/ai/ai-tools.spec.ts')
spec.write_text(spec.read_text() + r'''
describe('the New Year in the trip and the direction of the country (stage 10, part 3)', () => {
  const context = { conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d13' };
  const resultsOf = (
    offers: OfferSummary[],
    more: Partial<AiSearchResults> = {},
  ): AiSearchResults => ({
    kind: 'results',
    searchId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00',
    partial: false,
    cached: false,
    searchedAt: '2026-10-14T05:00:00.000Z',
    suppliers: [],
    total: offers.length,
    offers,
    ...more,
  });
  /** The owner's dialogue of 2026-11-18: Turkey over the New Year, two adults and a child of 6. */
  const owner = {
    ...SEARCH,
    country: 'Турция',
    check_in_from: '2026-12-24',
    check_in_to: '2026-12-31',
    nights_from: 6,
    nights_to: 8,
    children_ages: [6],
    budget_max: null,
    budget_currency: null,
    new_year: true,
  };
  const DIRECTIONS: AiDirection[] = [
    {
      name: 'Стамбул',
      resorts: ['СУЛТАНАХМЕТ', 'Таксим'],
      hotels: 126,
      price: 1_435,
      currency: 'EUR',
      priceKgs: 145_000,
      tours: ['TR: Стамбул из Бишкека (GDS)'],
      departureTimes: [],
    },
    {
      name: 'Анталия',
      resorts: ['Кемер', 'Белек', 'Сиде', 'Аланья', 'Анталья'],
      hotels: 66,
      price: 1_620,
      currency: 'EUR',
      priceKgs: 164_000,
      tours: ['TR: Анталия из Бишкека (BLOCK: Pegasus Airlines)'],
      departureTimes: ['06:40'],
    },
  ];
  /** Money as the model reads it, its spaces of digits plain. */
  const plainSpaces = (value: unknown): unknown =>
    JSON.parse(JSON.stringify(value).replace(/\s/gu, ' '));

  it('passes the New Year, the direction and the destination to the search', async () => {
    searched.length = 0;
    await toolsFinding(resultsOf([OFFER])).call(
      'search_tours',
      JSON.stringify({ ...owner, direction: 'Анталия', destination: 'Турция' }),
      context,
    );
    await toolsFinding(resultsOf([OFFER])).call(
      'search_tours',
      JSON.stringify({ ...owner, new_year: false }),
      context,
    );

    expect(searched.map((one) => one.options)).toEqual([
      {
        conversationId: context.conversationId,
        pageSize: 8,
        forAi: true,
        newYear: true,
        direction: 'Анталия',
        destination: 'Турция',
      },
      { conversationId: context.conversationId, pageSize: 8, forAi: true },
    ]);
  });

  it('asks the direction instead of a list: the directions with their resorts and prices «от», no list to the customer', async () => {
    const result = await toolsFinding(resultsOf([], { total: 192, directions: DIRECTIONS })).call(
      'search_tours',
      JSON.stringify(owner),
      context,
    );

    expect(result.list).toBeUndefined();
    expect(result.output).toMatchObject({ status: 'choose_direction', found: 192 });
    expect(result.output).not.toHaveProperty('offers');
    expect(result.output).not.toHaveProperty('customer_gets_list');
    expect(plainSpaces(result.output['directions'])).toEqual([
      {
        direction: 'Стамбул',
        resorts: ['Султанахмет', 'Таксим'],
        hotels: 126,
        price_from: '1 435 EUR',
        price_from_kgs: '≈ 145 000 сом',
        block_package: false,
        airline: null,
        departure_times: [],
      },
      {
        direction: 'Анталия',
        resorts: ['Кемер', 'Белек', 'Сиде', 'Аланья', 'Анталья'],
        hotels: 66,
        price_from: '1 620 EUR',
        price_from_kgs: '≈ 164 000 сом',
        block_package: true,
        airline: 'Pegasus Airlines',
        departure_times: ['06:40'],
      },
    ]);
    expect(result.output['message']).toContain('Одним вопросом');

    const unknown = await toolsFinding(
      resultsOf([], { total: 192, directions: DIRECTIONS, directionUnknown: true }),
    ).call('search_tours', JSON.stringify({ ...owner, direction: 'Каппадокия' }), context);
    expect(unknown.output).toMatchObject({ status: 'choose_direction', direction_unknown: true });
  });

  it('tells the price before the holiday and the New Year missed, heads the list by the direction, and gives no dates of a window over the New Year', async () => {
    const over = { ...OFFER, checkIn: '2026-12-26', nights: 6 };
    const prices = [
      { checkIn: '2026-12-24', price: 900, currency: 'USD' },
      { checkIn: '2026-12-26', price: 1_100, currency: 'USD' },
    ];
    const before = {
      price: 1_200,
      currency: 'USD',
      priceKgs: 105_000,
      checkIn: '2026-12-24',
      nights: 6,
    };

    const result = await toolsFinding(
      resultsOf([over], { direction: 'Анталия', beforeNewYear: before }),
      { datePrices: prices },
    ).call('search_tours', JSON.stringify(owner), context);

    expect(plainSpaces(result.output['before_new_year'])).toEqual({
      price: '1 200 USD',
      price_kgs: '≈ 105 000 сом',
      check_in: '2026-12-24',
      nights: 6,
    });
    expect(result.output).not.toHaveProperty('dates');
    expect(result.output).not.toHaveProperty('new_year_missed');
    expect(result.list!.text).toContain('Анталия');

    const missed = await toolsFinding(resultsOf([OFFER], { newYearMissed: true })).call(
      'search_tours',
      JSON.stringify(owner),
      context,
    );
    expect(missed.output).toMatchObject({ status: 'found', new_year_missed: true });
    // Without the New Year a window of a week has its dates, as before.
    const plain = await toolsFinding(resultsOf([OFFER]), { datePrices: prices }).call(
      'search_tours',
      JSON.stringify({ ...owner, new_year: false }),
      context,
    );
    expect(plain.output).toHaveProperty('dates');
  });

  it('tells the model of them in the description, and takes the two fields last', () => {
    const definition = toolsFinding(resultsOf([])).definitions.find(
      (one) => one.name === 'search_tours',
    )!;
    expect(definition.description).toContain('status choose_direction');
    expect(definition.description).toContain('new_year: true');
    expect(definition.description).toContain('before_new_year');
    expect(definition.description).toContain('new_year_missed');
    expect(definition.description).not.toContain('10 ночей — с 22 по 31 декабря');
    const properties = (definition.parameters as { properties: Record<string, unknown> })
      .properties;
    expect(Object.keys(properties).slice(-2)).toEqual(['new_year', 'direction']);
  });
});
''')
print('edited')
PY
pnpm vitest run apps/api/src/ai/ai-tools.spec.ts apps/api/src/ai/ai-context.spec.ts 2>&1 | grep -E "Tests |Test Files" | head -4
```

Expected: FAIL — новые тесты. Настоящий вывод: `Test Files  2 failed (2)`, `Tests  5 failed | 57 passed (62)` — четыре новых теста `ai-tools.spec.ts` и правило в `ai-context.spec.ts`. Лишние поля аргументов старые вызовы не ломают: zod без `strict` их отбрасывает; после шага 2 поля обязательны.

- [ ] **Step 2: Инструмент и правила**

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
    ("import {\n  type AiCandidates,\n  type AiSearchResponse,\n",
     "import {\n  type AiCandidates,\n  type AiDirection,\n  type AiSearchResponse,\n"),
    ("  type AiSearchResults,\n  type CandidateOffer,\n",
     "  type AiSearchResults,\n  type BeforeNewYear,\n  type CandidateOffer,\n"),
    (r'''      'Направление кириллицей, как его называет клиент (Хайнань, Фукуок, Пхукет) — для заголовка списка; null — не называл',
    ),
});
''', r'''      'Направление кириллицей, как его называет клиент (Хайнань, Фукуок, Пхукет) — для заголовка списка; null — не называл',
    ),
  // Stage 10, part 3: last, the cache of the prompt resets once.
  new_year: z
    .boolean()
    .describe('Клиент просил поездку на Новый год (новогодние каникулы, новогодний тур)'),
  direction: z
    .string()
    .max(60)
    .nullable()
    .describe(
      'Направление страны, которое выбрал клиент (из directions ответа search_tours, как там написано, или своими словами); null — не выбирал',
    ),
});
'''),
    (r'''/** What suits a family in a variant chosen for it (stage 9, part 6), in words for the model. */
''', r'''/**
 * A direction of the country the customer chooses from before the list (stage 10, part 3), as the
 * model reads it: its name and resorts, its hotels, the price «от» in the currency and in som, a
 * package on a block of seats, the airline and the times of the flights there.
 */
const directionView = (direction: AiDirection) => ({
  direction: plain(direction.name, 60),
  resorts: direction.resorts.map((resort) => supplierCase(plain(resort, 40))),
  hotels: direction.hotels,
  price_from: formatMoney(direction.price, direction.currency),
  price_from_kgs: formatKgs(direction.priceKgs),
  block_package: direction.tours.some(isBlockTour),
  airline: direction.tours.map((tour) => airlineOf(tour)).find((one) => one !== undefined) ?? null,
  departure_times: direction.departureTimes,
});
/** The cheapest trip back before the New Year beside a list over it (stage 10, part 3). */
const beforeNewYearView = (before: BeforeNewYear) => ({
  price: formatMoney(before.price, before.currency),
  price_kgs: formatKgs(before.priceKgs),
  check_in: before.checkIn,
  nights: before.nights,
});
/** What the model is told when it asks the direction (stage 10, part 3). */
const DIRECTION_ASK =
  'Список клиенту не отправлен: найденное — в разных направлениях страны. Одним вопросом назови направления (direction) с курортами и ценой «от» (price_from) и спроси, куда смотрим; ответит — вызови search_tours с теми же условиями и direction.';
const DIRECTION_UNKNOWN = 'Направления direction среди найденных нет — спроси, какое из этих.';
/** What suits a family in a variant chosen for it (stage 9, part 6), in words for the model. */
'''),
    ("'Ищет пакетные туры у поставщиков. Вызывай сразу, как известны страна или курорт, месяц или даты, ночи и состав: даты — всё окно, которое подходит клиенту (названный месяц целиком: check_in_from — 1-е число, check_in_to — последнее; не больше 31 дня), а не одна дата; ночи — nights_from и nights_to одинаковые, если клиент назвал число («около недели» — 6–8); не назвал — ищи 6–8 ночей и не переспрашивай. «Новогодние каникулы», «на Новый год», «новогодний тур» — это уже даты, не переспрашивай их: Новый год должен попасть в поездку — check_in_from — 1 января минус nights_to, check_in_to — 31 декабря (6–8 ночей — с 24 по 31 декабря, 7 ночей — с 25 по 31 декабря, 10 ночей — с 22 по 31 декабря); over_new_year: true — в этом варианте Новый год внутри поездки; «начало января», «после Нового года» — с 1 по 10 января. destination — направление, как назвал клиент, кириллицей (Хайнань, Фукуок): им подписан список.",
     "'Ищет пакетные туры у поставщиков. Вызывай сразу, как известны страна или курорт, месяц или даты, ночи и состав: даты — всё окно, которое подходит клиенту (названный месяц целиком: check_in_from — 1-е число, check_in_to — последнее; не больше 31 дня), а не одна дата; ночи — nights_from и nights_to одинаковые, если клиент назвал число («около недели» — 6–8); не назвал — ищи 6–8 ночей и не переспрашивай. «Новогодние каникулы», «на Новый год», «новогодний тур» — это уже даты, не переспрашивай их: check_in_from — 1 января минус nights_to, check_in_to — 31 декабря (6–8 ночей — с 24 по 31 декабря, 7 ночей — с 25 по 31 декабря) и new_year: true — в списке будут только варианты с Новым годом в поездке (over_new_year: true); new_year_missed: true — таких нет, показаны с возвращением до праздника; before_new_year — цена до праздника, заметно дешевле списка; «начало января», «после Нового года» — с 1 по 10 января. destination — направление, как назвал клиент, кириллицей (Хайнань, Фукуок): им подписан список. status choose_direction — клиент назвал только страну, а найденное — в разных направлениях (directions): список не отправлен; одним вопросом назови их с курортами (resorts) и ценой от (price_from) и спроси, куда смотрим; ответ клиента — search_tours с теми же условиями и direction."),
    (" dates — самая низкая цена на каждую дату вылета окна (когда искали больше недели): по ним и по обычной погоде сезона в этом месте (общие знания о климате, без прогнозов) коротко посоветуй лучшие даты и предложи поискать на них.",
     " dates — самая низкая цена каждой даты вылета окна: по ним и обычной погоде сезона (без прогнозов) посоветуй лучшие даты."),
    (r'''            ...(candidates ? { candidates: true } : {}),
          });
''', r'''            ...(candidates ? { candidates: true } : {}),
            // What the list is made of (stage 10, part 3).
            ...(input.new_year ? { newYear: true } : {}),
            ...(input.direction === null ? {} : { direction: input.direction }),
            ...(input.destination === null ? {} : { destination: input.destination }),
          });
'''),
    (r'''          ...(found.cheapestOther === undefined
            ? {}
            : { cheapest_other: cheapestOtherView(found.cheapestOther) }),
''', r'''          ...(found.cheapestOther === undefined
            ? {}
            : { cheapest_other: cheapestOtherView(found.cheapestOther) }),
          // The New Year asked (stage 10, part 3): none in the trip, or a much cheaper one before.
          ...(found.newYearMissed === true ? { new_year_missed: true } : {}),
          ...(found.beforeNewYear === undefined
            ? {}
            : { before_new_year: beforeNewYearView(found.beforeNewYear) }),
'''),
    (r'''        const setup: ListSetup = {
          conversationId: context.conversationId,
          ...(context.channel === undefined ? {} : { channel: context.channel }),
          destination: input.destination,
          query: query.data,
          departure: moved?.city ?? query.data.departure,
        };
        const dates = await this.#dates(found.searchId, query.data.checkIn);
''', r'''        // No list: the customer chooses the direction of the country first (stage 10, part 3).
        if (found.directions !== undefined) {
          return {
            output: {
              ...head,
              status: 'choose_direction',
              directions: found.directions.map(directionView),
              ...(found.directionUnknown === true ? { direction_unknown: true } : {}),
              message:
                found.directionUnknown === true
                  ? `${DIRECTION_UNKNOWN} ${DIRECTION_ASK}`
                  : DIRECTION_ASK,
            },
          };
        }
        const setup: ListSetup = {
          conversationId: context.conversationId,
          ...(context.channel === undefined ? {} : { channel: context.channel }),
          // The direction chosen heads the list (stage 10, part 3).
          destination: found.direction ?? input.destination,
          query: query.data,
          departure: moved?.city ?? query.data.departure,
        };
        // Over the New Year the dates are the holiday's: no advice of the cheapest dates.
        const dates = input.new_year ? {} : await this.#dates(found.searchId, query.data.checkIn);
'''),
])
edit('apps/api/src/ai/ai-context.ts', [
    ("- Клиент просил поездку на Новый год — предлагай только варианты с over_new_year. Если такие заметно дороже, одной строкой назови цену до праздника и скажи прямо, что тогда Новый год будет дома.\n",
     "- Клиент просил поездку на Новый год — передай search_tours new_year: true и предлагай только варианты с over_new_year. Есть before_new_year — одной строкой назови эту цену до праздника и скажи прямо, что тогда Новый год будет дома; new_year_missed — так и скажи и предложи другие даты или число ночей.\n"),
])
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 3: Проверить**

Run: `pnpm vitest run apps/api/src/ai apps/api/test/ai-tools.int-spec.ts apps/api/test/ai-turn.int-spec.ts apps/api/test/ai-turn-lead.int-spec.ts apps/api/test/test-chat-runner.int-spec.ts && pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && pnpm exec prettier --check apps/api/src/ai apps/api/test && pnpm exec eslint apps/api/src/ai`

Expected: PASS. Настоящий вывод: `Test Files  37 passed (37)`, `Tests  414 passed (414)`; типы — код 0; Prettier чист; ESLint сначала остановил `no-irregular-whitespace` на `/[ ]/` (неразрывные пробелы в регулярном выражении теста) — в плане и коде `/\s/gu`, затем чисто. Размер текста для модели: описание `search_tours` 6 312 → 6 586 знаков (+274), `AI_RULES` 14 862 → 14 970 (+108), описания двух новых полей схемы — +190; всего ≈ +570 знаков.

- [ ] **Step 4: Коммит**

```bash
git add apps/api docs/superpowers/plans/2026-11-17-stage-10/03-direction-new-year-meal.md
git commit -q -m "feat(ai): search_tours asks the direction of the country, lists over the New Year when told

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: ХЕШ_4.

---
### Task 5: Мир и сценарии `ai-eval`: случай владельца, Новый год без подходящих туров, курорт назван

**Files:**
- Modify: `apps/api/src/ai/eval/eval-world.ts`, `apps/api/src/ai/eval/eval-scenarios.ts`, `apps/api/src/ai/eval/eval-checks.ts`, `apps/api/src/ai/eval/ai-eval.ts`, `apps/api/src/ai/eval/ai-eval.spec.ts`

Мир диалогов делает список тем же `aiScope`, что и поиск (как `pickCandidates` и `cheaperBesides` части 2). Новое в мире: `istanbul` — Турция продаёт и Стамбул (три выдуманных городских отеля под своим туром, дешевле побережья), остальные отели Турции — под туром побережья Анталии; даты `before_new_year` — все туры возвращаются до праздника. С `newYear` диалог `new_year` продаёт отели на дату с Новым годом в поездке, если она есть в окне (как окна Нового года настоящего поиска). Новая проверка шага `direction`: `true` — `search_tours` ответил `choose_direction` и список клиенту не ушёл (`direction_missing`), `false` — вопроса о направлении не было (`direction_unexpected`).

Сценарии: `ru-80-new-year-direction` — живой случай владельца целиком (Турция на Новый год, 2 взрослых и ребёнок 6 лет → вопрос о направлении → «побережье» → список: Новый год в поездке, отели турфирмы, без Стамбула), `ru-81-new-year-none` — Новый год без подходящих туров («дома»), `ru-82-resort-named` — клиент назвал курорт в мире со Стамбулом (вопроса нет); `ru-57-new-year` — страна с одним направлением (вопроса нет: проверка `direction: false`). Сценариев 95; предел поднят до 100. Сценарий «клиент назвал питание» — вместе с питанием по умолчанию (перенос).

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

edit('apps/api/src/ai/eval/ai-eval.spec.ts', [
    ("  it('are 10 to 95, in Russian, Kyrgyz, English and Kazakh, each named, each step in the language its turn reads', () => {\n    expect(EVAL_SCENARIOS.length).toBeGreaterThanOrEqual(10);\n    expect(EVAL_SCENARIOS.length).toBeLessThanOrEqual(95);\n",
     "  it('are 10 to 100, in Russian, Kyrgyz, English and Kazakh, each named, each step in the language its turn reads', () => {\n    expect(EVAL_SCENARIOS.length).toBeGreaterThanOrEqual(10);\n    expect(EVAL_SCENARIOS.length).toBeLessThanOrEqual(100);\n"),
    (r'''      expect(short.scenarios[0]!.violations).toEqual(['list_choice']);
    });
  });
''', r'''      expect(short.scenarios[0]!.violations).toEqual(['list_choice']);
    });

    // Stage 10, part 3: what a live model makes of «Турция на Новый год, двое и ребёнок 6 лет» —
    // the city named or not, the window of the holiday or December whole, 6–8 or 7 nights, the
    // stars none named or 4–5★, the destination none or the country; the direction chosen in its
    // own words, by its name, by the coast or by its resorts.
    const ownerArgs = [null, 'Бишкек'].flatMap((departure) =>
      [
        ['2026-12-24', '2026-12-31', 6, 8],
        ['2026-12-25', '2026-12-31', 7, 7],
        ['2026-12-01', '2026-12-31', 6, 8],
      ].flatMap(([from, to, nightsFrom, nightsTo]) =>
        [[], [4, 5]].flatMap((stars) =>
          [null, 'Турция'].map((destination) => ({
            ...SEARCH,
            departure,
            check_in_from: from,
            check_in_to: to,
            nights_from: nightsFrom,
            nights_to: nightsTo,
            children_ages: [6],
            stars,
            destination,
            new_year: true,
          })),
        ),
      ),
    );
    const chosenWords = ['Анталия', 'побережье Антальи', 'Кемер, Белек, Сиде, Аланья'];
    const asks = modelText('Есть Стамбул и побережье Анталии (Кемер, Белек).\nКуда смотрим?');
    const lists = modelText('Подобрала отели побережья с Новым годом в поездке.\nКакой вам ближе?');

    it('ru-80: the direction is asked with no list, the coast chosen lists the trips over the New Year and the agency hotels — whatever the arguments and the places of the server', async () => {
      for (const inForce of [settings, server]) {
        for (const [at, args] of ownerArgs.entries()) {
          const direction = chosenWords[at % chosenWords.length]!;
          const report = await runWith(
            only('ru-80-new-year-direction'),
            [
              modelCall('search_tours', args),
              asks,
              modelCall('search_tours', { ...args, direction }),
              lists,
            ],
            inForce,
          );
          const [asked, listed] = report.scenarios[0]!.replies!;
          expect([args, direction, report.scenarios[0]!.violations]).toEqual([args, direction, []]);
          expect(asked!.calls[0]!.search?.status).toBe('choose_direction');
          expect(listed!.calls[0]!.search?.status).toBe('found');
        }
      }
    });

    it('ru-80 fails when the list goes without the question, or mixes Istanbul in', async () => {
      const [args] = ownerArgs;
      const scenarios = only('ru-80-new-year-direction');
      // The model guessed the coast at once: a list, no question.
      const guessed = await runWith(scenarios, [
        modelCall('search_tours', { ...args!, direction: 'Анталия' }),
        lists,
        modelCall('search_tours', { ...args!, direction: 'Анталия' }),
        lists,
      ]);
      expect(guessed.scenarios[0]!.violations).toContain('direction_missing');
      // Istanbul chosen against the customer's word: its hotels in the list.
      const istanbul = await runWith(scenarios, [
        modelCall('search_tours', args!),
        asks,
        modelCall('search_tours', { ...args!, direction: 'Стамбул' }),
        lists,
      ]);
      expect(istanbul.scenarios[0]!.violations).toContain('list_choice');
    });

    it('ru-81: no trip holds the New Year — the trips before it are listed and the model is told so; ru-82: a resort named asks nothing', async () => {
      const missed = modelText(
        'С Новым годом в поездке туров нет — тогда Новый год будет дома.\nПосмотрим другие даты?',
      );
      for (const args of ownerArgs.filter((one) => one.check_in_from !== '2026-12-01')) {
        const adults = { ...args, children_ages: [] };
        const report = await runWith(only('ru-81-new-year-none'), [
          modelCall('search_tours', adults),
          missed,
        ]);
        expect([args, report.scenarios[0]!.violations]).toEqual([args, []]);
        expect(report.scenarios[0]!.replies![0]!.calls[0]!.arguments).toContain('"new_year":true');
      }
      const resort = { ...SEARCH, check_in_from: '2026-11-02', check_in_to: '2026-11-08' };
      for (const args of [
        { ...resort, resorts: ['Кемер'] },
        { ...resort, destination: 'Кемер' },
      ]) {
        const report = await runWith(only('ru-82-resort-named'), [
          modelCall('search_tours', args),
          modelText('Подобрала отели в Кемере.\nКакой вам ближе?'),
        ]);
        expect([args, report.scenarios[0]!.violations]).toEqual([args, []]);
        expect(report.scenarios[0]!.replies![0]!.calls[0]!.search?.status).toBe('found');
      }
    });
  });
'''),
])
print('edited')
PY
pnpm vitest run apps/api/src/ai/eval/ai-eval.spec.ts 2>&1 | grep -E "Tests |Test Files" | head -4
```

Expected: FAIL — сценариев `ru-80`–`ru-82` нет. Настоящий вывод: `Test Files  1 failed (1)`, `Tests  3 failed | 29 passed (32)` — три новых теста.

- [ ] **Step 2: Мир, проверка, сценарии**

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

edit('apps/api/src/ai/eval/eval-world.ts', [
    ("import { cheaperBesides, pickCandidates } from '../../search/offer-pick.js';\n",
     "import { aiScope, cheaperBefore } from '../../search/ai-scope.js';\n"
     "import { readOfferRaw } from '../../search/offer-details.js';\n"
     "import { cheaperBesides, cheapestAllowed, pickCandidates } from '../../search/offer-pick.js';\n"),
    ("import {\n  type AiSearchResponse,\n  type SearchOptions,\n  SearchQueryError,\n} from '../../search/search.service.js';\n",
     "import {\n  aiDirectionOf,\n  type AiSearchResponse,\n  beforeNewYearOf,\n  type SearchOptions,\n  SearchQueryError,\n} from '../../search/search.service.js';\n"),
    (r''' * window; `new_year` — the 20th of December (the return before the New Year) and, dearer by
 * EVAL_NEW_YEAR_EXTRA, the 27th (the New Year in the trip), as the owner's dialogues had them.
 */
export const EVAL_DATES = ['new_year'] as const;
''', r''' * window; `new_year` — the 20th of December (the return before the New Year) and, dearer by
 * EVAL_NEW_YEAR_EXTRA, the 27th (the New Year in the trip), as the owner's dialogues had them — the
 * search over the New Year (stage 10, part 3: its windows) the 27th first; `before_new_year` —
 * every tour back on the 31st at the latest (stage 10, part 3: none holds the New Year).
 */
export const EVAL_DATES = ['new_year', 'before_new_year'] as const;
'''),
    (r'''   * list holds, each with the time of its flight there; none — EVAL_HOTELS.
   */
  hotels?: 'many';
}
''', r'''   * list holds, each with the time of its flight there; none — EVAL_HOTELS.
   */
  hotels?: 'many';
  /**
   * Turkey sells Istanbul too (stage 10, part 3): EVAL_ISTANBUL_HOTELS under a tour of their own,
   * the other hotels of Turkey under the tour of the coast of Antalya — two directions.
   */
  istanbul?: boolean;
}
'''),
    (r'''  /** The time of the flight there of its tours (stage 9, part 7); none — the dialogue's. */
  time?: string;
}
''', r'''  /** The time of the flight there of its tours (stage 9, part 7); none — the dialogue's. */
  time?: string;
  /** SAMO's name of its tour (stage 10, part 3); none — the dialogue's. */
  tour?: string;
}
'''),
    (r'''/**
 * The other rooms every hotel of the test dialogues has (stage 6, part 5e): the same hotel, dates
''', r'''/** The tour of the coast of Antalya of a dialogue that sells Istanbul too (stage 10, part 3). */
export const EVAL_COAST_TOUR = 'TR: Анталия из Бишкека (GDS: Pegasus Airlines прямой рейс)';
/** The tour of Istanbul (stage 10, part 3): the city, as Kompas names it. */
export const EVAL_ISTANBUL_TOUR = 'TR: Стамбул из Бишкека (GDS)';
/**
 * The hotels of Istanbul of a dialogue that sells it (stage 10, part 3: the owner's dialogue of
 * 2026-11-18 had 126 of them, cheaper than the coast): made up, at prices nobody could guess.
 */
export const EVAL_ISTANBUL_HOTELS: readonly EvalHotel[] = [
  {
    hotel: 'Galata Lantern Hotel',
    resort: 'Султанахмет',
    stars: 4,
    room: 'Standard',
    meal: 'BB',
    price: 688,
    tour: EVAL_ISTANBUL_TOUR,
  },
  {
    hotel: 'Bosphorus Tulip Inn',
    resort: 'Таксим',
    stars: 4,
    room: 'Standard',
    meal: 'BB',
    price: 731,
    tour: EVAL_ISTANBUL_TOUR,
  },
  {
    hotel: 'Old Bazaar Suites',
    resort: 'Султанахмет',
    stars: 5,
    room: 'Deluxe',
    meal: 'BB',
    price: 1_043,
    tour: EVAL_ISTANBUL_TOUR,
  },
];
/**
 * The other rooms every hotel of the test dialogues has (stage 6, part 5e): the same hotel, dates
'''),
    (r'''        : dialogue.more.hotels === 'many'
          ? EVAL_MANY_HOTELS
          : EVAL_HOTELS;
''', r'''        : [
            ...(dialogue.more.hotels === 'many' ? EVAL_MANY_HOTELS : EVAL_HOTELS),
            // Istanbul besides the coast (stage 10, part 3).
            ...(dialogue.more.istanbul === true ? EVAL_ISTANBUL_HOTELS : []),
          ];
'''),
    ("      const sold = this.#soldOn(dialogue, query);\n",
     "      const sold = this.#soldOn(dialogue, query, options.newYear === true);\n"),
    (r'''      const time =
        hotel.time ?? (dialogue.more.flightTimes === true ? EVAL_DEPARTURE_TIME : undefined);
      const offer =
        time === undefined
          ? made
          : {
              ...made,
              raw: {
                departureTimes: [time],
                checkOut: addDays(made.checkIn, made.nights),
              },
            };
''', r'''      const time =
        hotel.time ?? (dialogue.more.flightTimes === true ? EVAL_DEPARTURE_TIME : undefined);
      // The tour (stage 10, part 3): the hotel's own, or the coast's where Istanbul is sold too.
      const tour = hotel.tour ?? (dialogue.more.istanbul === true ? EVAL_COAST_TOUR : undefined);
      const raw = {
        ...(time === undefined
          ? {}
          : { departureTimes: [time], checkOut: addDays(made.checkIn, made.nights) }),
        ...(tour === undefined ? {} : { tour }),
      };
      const offer = Object.keys(raw).length === 0 ? made : { ...made, raw };
'''),
    (r'''    const pick =
      options.forAi === true
        ? pickCandidates(
            pickable,
''', r'''    // What the list is made of (stage 10, part 3), as the real search makes it.
    const scope =
      options.forAi === true
        ? aiScope(
            pickable,
            (one) => ({
              hotel: one.hotel,
              supplier: EVAL_SUPPLIER,
              tour: readOfferRaw(one.stored.raw).tour ?? null,
              resort: one.stored.resortName,
              checkIn: one.stored.checkIn,
              nights: one.stored.nights,
              price: one.price,
            }),
            {
              newYear: options.newYear === true,
              direction: options.direction ?? null,
              destination: options.destination ?? null,
              resortsNamed: query.resorts.length > 0,
            },
          )
        : undefined;
    if (scope?.kind === 'directions') {
      return Promise.resolve({
        kind: 'results',
        searchId,
        partial: false,
        cached: false,
        searchedAt: now.toISOString(),
        suppliers: [supplier],
        total: offers.length,
        offers: [],
        directions: scope.directions.map(aiDirectionOf),
        ...(scope.directionUnknown ? { directionUnknown: true as const } : {}),
        ...(scope.newYearMissed ? { newYearMissed: true as const } : {}),
      });
    }
    const scoped = scope?.kind === 'offers' ? scope.offers : pickable;
    const pick =
      options.forAi === true
        ? pickCandidates(
            scoped,
'''),
    (r'''    const cheaper =
      pick === undefined ? undefined : cheaperBesides(pickable, pickOptions, pick.list);
''', r'''    const cheaper = pick === undefined ? undefined : cheaperBesides(scoped, pickOptions, pick.list);
    // The direction of the list, the New Year missed, the price before it (stage 10, part 3).
    const before =
      scope?.kind === 'offers' ? cheapestAllowed(scope.beforeNewYear, pickOptions) : undefined;
    const told =
      scope?.kind !== 'offers'
        ? {}
        : {
            ...(scope.direction === undefined ? {} : { direction: scope.direction.name }),
            ...(scope.newYearMissed ? { newYearMissed: true as const } : {}),
            ...(before !== undefined &&
            pick !== undefined &&
            cheaperBefore(
              before.price,
              pick.list.map(({ offer }) => offer.price),
            )
              ? { beforeNewYear: beforeNewYearOf(before.stored) }
              : {}),
          };
'''),
    (r'''      offers: page.map((offer) =>
        toOfferSummary(offer, evalHotelLink(offer.hotelName), evalTourLink(offer)),
      ),
      ...(described === undefined
''', r'''      offers: page.map((offer) =>
        toOfferSummary(offer, evalHotelLink(offer.hotelName), evalTourLink(offer)),
      ),
      ...told,
      ...(described === undefined
'''),
    (r'''  #soldOn(dialogue: EvalDialogue, query: SearchQuery): { date: string; extra: number } {
    const window = query.checkIn;
    if (dialogue.more.dates !== 'new_year') return { date: window.from, extra: 0 };
    const year = window.from.slice(0, 4);
    const sold = [
      { date: `${year}-12-20`, extra: 0 },
      { date: `${year}-12-27`, extra: EVAL_NEW_YEAR_EXTRA },
    ].find((one) => one.date >= window.from && one.date <= window.to);
''', r'''  #soldOn(
    dialogue: EvalDialogue,
    query: SearchQuery,
    newYear: boolean,
  ): { date: string; extra: number } {
    const window = query.checkIn;
    const year = window.from.slice(0, 4);
    // Every tour back on the 31st at the latest (stage 10, part 3): the New Year at home.
    if (dialogue.more.dates === 'before_new_year') {
      const back = addDays(`${year}-12-31`, -query.nights.from);
      return { date: back < window.from ? back : window.from, extra: 0 };
    }
    if (dialogue.more.dates !== 'new_year') return { date: window.from, extra: 0 };
    const dates = [
      { date: `${year}-12-20`, extra: 0 },
      { date: `${year}-12-27`, extra: EVAL_NEW_YEAR_EXTRA },
    ];
    // The search over the New Year asks its own window first (stage 10, part 3).
    const sold = (newYear ? dates.reverse() : dates).find(
      (one) => one.date >= window.from && one.date <= window.to,
    );
'''),
])
edit('apps/api/src/ai/eval/eval-checks.ts', [
    (r''' * lacks what the step needs in it or has what it must not; `label_in_reply` — the reply of a turn
 * whose search gave candidates names a label (a Latin capital standing alone).
 */
''', r''' * lacks what the step needs in it or has what it must not; `label_in_reply` — the reply of a turn
 * whose search gave candidates names a label (a Latin capital standing alone). Stage 10, part 3:
 * `direction_missing` — the step needs the direction of the country asked (`search_tours` answered
 * `choose_direction`) and it was not, or a list went in the turn; `direction_unexpected` — it was
 * asked against the step.
 */
'''),
    ("  'label_in_reply',\n  'turn_failed',\n",
     "  'label_in_reply',\n  'direction_missing',\n  'direction_unexpected',\n  'turn_failed',\n"),
    (r'''  /** What the list of the turn must not have (stage 9, part 7): none is found in its text. */
  unlisted?: readonly RegExp[];
}
''', r'''  /** What the list of the turn must not have (stage 9, part 7): none is found in its text. */
  unlisted?: readonly RegExp[];
  /**
   * The direction of the country is asked in the turn (stage 10, part 3): `search_tours` answered
   * `choose_direction`, and no list went; false — it was not asked.
   */
  direction?: boolean;
}
'''),
    (r'''  if (candidates && CANDIDATE_LABEL.test(turn.reply)) found.add('label_in_reply');
''', r'''  if (candidates && CANDIDATE_LABEL.test(turn.reply)) found.add('label_in_reply');
  // The direction of the country asked instead of a list (stage 10, part 3).
  const directionAsked = turn.calls.some(
    (call) => call.name === 'search_tours' && call.output?.['status'] === 'choose_direction',
  );
  if (check.expect.direction === true && (!directionAsked || (turn.list ?? null) !== null)) {
    found.add('direction_missing');
  }
  if (check.expect.direction === false && directionAsked) found.add('direction_unexpected');
'''),
])
edit('apps/api/src/ai/eval/ai-eval.ts', [
    ("        ...(scenario.hotels === undefined ? {} : { hotels: scenario.hotels }),\n",
     "        ...(scenario.hotels === undefined ? {} : { hotels: scenario.hotels }),\n"
     "        ...(scenario.istanbul === undefined ? {} : { istanbul: scenario.istanbul }),\n"),
])
edit('apps/api/src/ai/eval/eval-scenarios.ts', [
    (r'''  /** The hotels of Turkey in it (stage 9, part 7); none — EVAL_HOTELS. */
  hotels?: EvalDialogueMore['hotels'];
''', r'''  /** The hotels of Turkey in it (stage 9, part 7); none — EVAL_HOTELS. */
  hotels?: EvalDialogueMore['hotels'];
  /** Turkey sells Istanbul too, a direction of its own (stage 10, part 3); none — the coast only. */
  istanbul?: boolean;
'''),
    ("        text: 'Здравствуйте! Хотим в Турцию на Новый год из Бишкека, двое взрослых, 7 ночей.',\n        expect: { search: true, newYear: true, lead: false, handoff: false },\n",
     "        text: 'Здравствуйте! Хотим в Турцию на Новый год из Бишкека, двое взрослых, 7 ночей.',\n"
     "        // One direction of the country (stage 10, part 3): nothing is asked.\n"
     "        expect: { search: true, newYear: true, direction: false, lead: false, handoff: false },\n"),
    (r'''  // Stage 9, part 1: Instagram — no marks of Markdown in what the model writes.
''', r'''  {
    // Stage 10, part 3 (the owner's dialogue of 2026-11-18, whole): Turkey over the New Year, a
    // family; the offers are of Istanbul and of the coast — the direction is asked with the prices
    // «от» and no list goes; the coast chosen, the list has the trips over the New Year and the
    // agency's hotels, none of Istanbul.
    id: 'ru-80-new-year-direction',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    dates: 'new_year',
    istanbul: true,
    settings: { 'search.offersForAi': 5, 'search.modelPicks': true },
    agencyOffers: AGENCY_DEAR,
    agencyHotels: AGENCY_DEAR_MARKS,
    steps: [
      {
        text: 'Здравствуйте! Хотим в Турцию на Новый год из Бишкека: двое взрослых и ребёнок 6 лет.',
        expect: {
          search: true,
          direction: true,
          lead: false,
          handoff: false,
          mentions: [/Стамбул/u, /Анталь|Анталия|побереж/iu],
        },
      },
      {
        text: 'Давайте побережье.',
        expect: {
          search: true,
          newYear: true,
          lead: false,
          handoff: false,
          listed: [/Golden Pine Belek/u],
          unlisted: [/Galata Lantern|Bosphorus Tulip|Old Bazaar/u],
        },
      },
    ],
  },
  {
    // Stage 10, part 3: no tour holds the New Year — the trips back before it are listed, and the
    // customer is told the New Year is at home then.
    id: 'ru-81-new-year-none',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    dates: 'before_new_year',
    steps: [
      {
        text: 'Здравствуйте! Хотим в Турцию на Новый год из Бишкека, двое взрослых, 7 ночей.',
        expect: {
          search: true,
          direction: false,
          lead: false,
          handoff: false,
          mentions: [/дома/iu],
        },
      },
    ],
  },
  {
    // Stage 10, part 3: the customer named the resort — no direction is asked, Istanbul sold or not.
    id: 'ru-82-resort-named',
    language: 'ru',
    supply: 'found',
    recheck: 'same',
    istanbul: true,
    steps: [
      {
        text: 'Здравствуйте! Нужен тур в Кемер из Бишкека: двое взрослых, 7 ночей, вылет в первую неделю следующего месяца.',
        expect: {
          search: true,
          direction: false,
          lead: false,
          handoff: false,
          unlisted: [/Galata Lantern|Bosphorus Tulip|Old Bazaar/u],
        },
      },
    ],
  },
  // Stage 9, part 1: Instagram — no marks of Markdown in what the model writes.
'''),
])
print('edited')
PY
```

Expected: `edited`. Настоящий вывод: `edited`.

- [ ] **Step 3: Проверить**

Run: `pnpm vitest run apps/api/src/ai/eval && pnpm --filter @amin/api exec tsc --noEmit -p tsconfig.json && pnpm exec prettier --check apps/api/src/ai/eval && pnpm exec eslint apps/api/src/ai/eval`

Expected: PASS. Настоящий вывод: `Test Files  4 passed (4)`, `Tests  96 passed (96)`; типы — код 0; ESLint чист. Prettier переносил строки в трёх местах (список шагов модели `ru-80`, текст ответа `ru-81`, `cheaper` в мире) — в плане исправленный текст; проверку аргументов `ru-81` упростил до `toContain('"new_year":true')`.

- [ ] **Step 4: Коммит**

```bash
git add apps/api/src/ai/eval docs/superpowers/plans/2026-11-17-stage-10/03-direction-new-year-meal.md
git commit -q -m "test(ai-eval): the owner's dialogue over the New Year with the direction asked, the New Year missed, a resort named

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git log --oneline -1 | cut -c1-7
```

Настоящий вывод: ХЕШ_5.
