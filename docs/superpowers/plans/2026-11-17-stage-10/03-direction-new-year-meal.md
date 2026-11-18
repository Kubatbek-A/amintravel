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
