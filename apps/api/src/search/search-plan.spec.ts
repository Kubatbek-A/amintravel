import type { SearchQuery } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import {
  addDays,
  AGENCY_WINDOW_DAYS,
  agencyGroups,
  canSpanNewYear,
  dateIn,
  narrowRange,
  newYearWindows,
  normalizeName,
  normalizeQuery,
  planRequests,
  panelKey,
  queryHash,
  SEARCH_TIME_ZONE,
  spansNewYear,
  splitDates,
  splitWindows,
  WINDOWS_PER_SLOT,
} from './search-plan.js';

const QUERY: SearchQuery = {
  departure: 'Бишкек',
  country: 'Турция',
  resorts: ['Кемер', 'Анталья'],
  checkIn: { from: '2026-11-01', to: '2026-11-07' },
  nights: { from: 7, to: 10 },
  adults: 2,
  childrenAges: [12, 3],
  meals: ['UAI', 'AI'],
  stars: [5, 4],
};

describe('normalizeName', () => {
  it.each([
    ['  Анталья ', 'анталья'],
    ['Шарм-Эль-Шейх', 'шарм-эль-шейх'],
    ['Алёнушка', 'аленушка'],
    ['Абу   Даби', 'абу даби'],
    ['Ｂｉｓｈｋｅｋ', 'bishkek'],
  ])('reads %j as %j', (name, normalized) => {
    expect(normalizeName(name)).toBe(normalized);
  });
});

describe('the key of the cache', () => {
  it('normalizes the names and puts the lists in order, without repeats', () => {
    expect(normalizeQuery({ ...QUERY, resorts: ['Кемер', 'кемер ', 'Анталья'] })).toEqual({
      departure: 'бишкек',
      country: 'турция',
      resorts: ['анталья', 'кемер'],
      checkIn: { from: '2026-11-01', to: '2026-11-07' },
      nights: { from: 7, to: 10 },
      adults: 2,
      childrenAges: [3, 12],
      meals: ['ai', 'uai'],
      stars: [4, 5],
    });
  });

  it('keeps the ages of two children of the same age', () => {
    expect(normalizeQuery({ ...QUERY, childrenAges: [5, 5] }).childrenAges).toEqual([5, 5]);
  });

  it('is the same for the same search written differently', () => {
    const same: SearchQuery = {
      ...QUERY,
      departure: ' бишкек',
      resorts: ['анталья', 'КЕМЕР'],
      childrenAges: [3, 12],
      meals: ['ai', 'UAI', 'AI'],
      stars: [4, 5, 5],
    };

    expect(queryHash(same)).toBe(queryHash(QUERY));
    expect(queryHash(QUERY)).toMatch(/^[0-9a-f]{64}$/);
  });

  it.each([
    ['another country', { country: 'Египет' }],
    ['other dates', { checkIn: { from: '2026-11-02', to: '2026-11-07' } }],
    ['other nights', { nights: { from: 7, to: 11 } }],
    ['another party', { adults: 3 }],
    ['other children', { childrenAges: [12, 4] }],
    ['no resorts', { resorts: [] }],
    ['other stars', { stars: [5] }],
    ['a budget', { budget: { max: 2000, currency: 'USD' as const } }],
  ])('differs for %s', (_case, change: Partial<SearchQuery>) => {
    expect(queryHash({ ...QUERY, ...change })).not.toBe(queryHash(QUERY));
  });

  it('differs for the same budget in another currency', () => {
    expect(queryHash({ ...QUERY, budget: { max: 2000, currency: 'USD' } })).not.toBe(
      queryHash({ ...QUERY, budget: { max: 2000, currency: 'EUR' } }),
    );
  });
});

describe('the key of the cache of a search of one hotel (stage 9, part 1)', () => {
  it('differs from the plain search, by the hotel and by the windows of dates', () => {
    const hotel = { key: 'kompas:1001' };
    const windows = [{ from: '2026-12-01', to: '2026-12-31' }];

    expect(queryHash(QUERY, hotel)).not.toBe(queryHash(QUERY));
    expect(queryHash(QUERY, hotel)).not.toBe(queryHash(QUERY, { key: 'kompas:1002' }));
    expect(queryHash(QUERY, { ...hotel, windows })).not.toBe(queryHash(QUERY, hotel));
    expect(queryHash(QUERY, { ...hotel, windows })).toBe(
      queryHash(QUERY, { key: 'kompas:1001', windows: [{ from: '2026-12-01', to: '2026-12-31' }] }),
    );
  });
});

describe('the key of the cache of what the panel asks besides the request (stage 10, part 45)', () => {
  it('is that of the plain search with nothing asked, its own with a meal level, suppliers or more pages', () => {
    const hash = (panel: Parameters<typeof panelKey>[0]) =>
      queryHash(QUERY, undefined, false, false, [], [], false, panelKey(panel));

    expect(hash(undefined)).toBe(queryHash(QUERY));
    expect(hash({})).toBe(queryHash(QUERY));
    expect(hash({ suppliers: [] })).toBe(queryHash(QUERY));
    expect(hash({ mealFrom: 'breakfast' })).not.toBe(queryHash(QUERY));
    expect(hash({ mealFrom: 'breakfast' })).not.toBe(hash({ mealFrom: 'all_inclusive' }));
    expect(hash({ suppliers: ['kompas', 'crystalbay'] })).toBe(
      hash({ suppliers: ['crystalbay', 'kompas'] }),
    );
    expect(hash({ suppliers: ['kompas'] })).not.toBe(hash({ suppliers: ['crystalbay'] }));
    expect(hash({ more: true })).not.toBe(queryHash(QUERY));
    expect(hash({ more: false })).toBe(queryHash(QUERY));
  });
});

describe('the key of the cache of the AI’s search with the agency’s hotels (stage 10, part 2)', () => {
  it('differs from the plain search of the same request, and is the same for the same request', () => {
    expect(queryHash(QUERY, undefined, true)).not.toBe(queryHash(QUERY));
    expect(queryHash(QUERY, undefined, false)).toBe(queryHash(QUERY));
    expect(queryHash({ ...QUERY }, undefined, true)).toBe(queryHash(QUERY, undefined, true));
  });
});

describe('the windows of the AI’s search over the New Year (stage 10, part 3)', () => {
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

  it('knows a range of dates that can hold the New Year in a trip of the nights asked', () => {
    // The customer said «на каникулы, начало января»: the departures are all after the 31st.
    expect(canSpanNewYear({ from: '2027-01-01', to: '2027-01-10' }, { to: 8 })).toBe(false);
    expect(canSpanNewYear({ from: '2026-12-24', to: '2026-12-31' }, { to: 8 })).toBe(true);
    expect(canSpanNewYear({ from: '2026-12-20', to: '2026-12-24' }, { to: 8 })).toBe(true);
    // The 20th–23rd for 6 nights back by the 29th at the latest.
    expect(canSpanNewYear({ from: '2026-12-20', to: '2026-12-23' }, { to: 6 })).toBe(false);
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
  it('tells a trip with the night of the New Year in it: the 31st of December before the return (stage 9, part 3)', () => {
    expect(spansNewYear('2026-12-25', 7)).toBe(true);
    expect(spansNewYear('2026-12-20', 7)).toBe(false);
    expect(spansNewYear('2026-12-31', 1)).toBe(true);
    // The return on the 31st: the New Year at home.
    expect(spansNewYear('2026-12-24', 7)).toBe(false);
    expect(spansNewYear('2027-01-01', 7)).toBe(false);
    expect(spansNewYear('2026-12-22', 10)).toBe(true);
  });

  it('takes today in Bishkek, six hours ahead of UTC', () => {
    expect(SEARCH_TIME_ZONE).toBe('Asia/Bishkek');
    expect(dateIn(SEARCH_TIME_ZONE, new Date('2026-10-07T18:30:00Z'))).toBe('2026-10-08');
    expect(dateIn(SEARCH_TIME_ZONE, new Date('2026-10-07T17:59:00Z'))).toBe('2026-10-07');
  });

  it('adds days across months and years', () => {
    expect(addDays('2026-11-28', 3)).toBe('2026-12-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2026-11-01', 0)).toBe('2026-11-01');
  });

  it('splits a range into windows that follow each other, the first ones a day longer', () => {
    expect(splitDates({ from: '2026-11-01', to: '2026-11-17' }, 3)).toEqual([
      { from: '2026-11-01', to: '2026-11-06' },
      { from: '2026-11-07', to: '2026-11-12' },
      { from: '2026-11-13', to: '2026-11-17' },
    ]);
  });

  it('never makes more windows than days, nor fewer than one', () => {
    expect(splitDates({ from: '2026-11-01', to: '2026-11-02' }, 3)).toEqual([
      { from: '2026-11-01', to: '2026-11-01' },
      { from: '2026-11-02', to: '2026-11-02' },
    ]);
    expect(splitDates({ from: '2026-11-01', to: '2026-11-01' }, 3)).toEqual([
      { from: '2026-11-01', to: '2026-11-01' },
    ]);
    expect(splitDates({ from: '2026-11-01', to: '2026-11-07' }, 0)).toEqual([
      { from: '2026-11-01', to: '2026-11-07' },
    ]);
  });
});

describe('planRequests', () => {
  const week = { from: '2026-11-01', to: '2026-11-07' };
  const month = { from: '2026-11-01', to: '2026-12-01' };

  it('asks each supplier one week-long window and keeps the rest for repeats', () => {
    expect(planRequests(week, 2, 6, 10)).toEqual({ windows: 1, suppliers: 2, spare: 4 });
  });

  it('asks for as many weeks as the dates need while the limit allows', () => {
    expect(planRequests({ from: '2026-11-01', to: '2026-11-15' }, 2, 6, 10)).toEqual({
      windows: 3,
      suppliers: 2,
      spare: 0,
    });
    expect(planRequests(month, 1, 30, 10)).toEqual({ windows: 5, suppliers: 1, spare: 25 });
  });

  it('makes the windows longer, not the requests more, when the limit is reached', () => {
    expect(planRequests(month, 2, 6, 10)).toEqual({ windows: 3, suppliers: 2, spare: 0 });
    expect(planRequests(month, 2, 7, 10)).toEqual({ windows: 3, suppliers: 2, spare: 1 });
  });

  it('gives a supplier no more windows than it takes requests at a time', () => {
    // Two at a time (the default): a third window would wait for a slot within its time limit.
    expect(planRequests(month, 2, 6, 2)).toEqual({ windows: 2, suppliers: 2, spare: 2 });
    expect(planRequests(month, 1, 30, 1)).toEqual({ windows: 1, suppliers: 1, spare: 29 });
  });

  it('asks only as many suppliers as the limit allows, one request each', () => {
    expect(planRequests(week, 3, 2, 10)).toEqual({ windows: 1, suppliers: 2, spare: 0 });
  });

  it('asks nobody without suppliers', () => {
    expect(planRequests(week, 0, 6, 10)).toEqual({ windows: 0, suppliers: 0, spare: 6 });
  });

  it('asks the AI a request a day while the limit and the slots allow (stage 10, part 31)', () => {
    const january = { from: '2027-01-01', to: '2027-01-31' };
    expect(WINDOWS_PER_SLOT).toBe(4);
    // The defaults: 80 requests, 8 at a time, a day a request — every day of the month.
    expect(planRequests(january, 1, 80, 8, 1, WINDOWS_PER_SLOT)).toEqual({
      windows: 31,
      suppliers: 1,
      spare: 49,
    });
    expect(planRequests(january, 2, 80, 8, 1, WINDOWS_PER_SLOT)).toEqual({
      windows: 31,
      suppliers: 2,
      spare: 18,
    });
    // Fewer slots or requests: longer windows, never a queue longer than four a slot.
    expect(planRequests(january, 1, 80, 2, 1, WINDOWS_PER_SLOT).windows).toBe(8);
    expect(planRequests(january, 2, 30, 8, 1, WINDOWS_PER_SLOT).windows).toBe(15);
    // Two days a request: 16 windows.
    expect(planRequests(january, 1, 80, 8, 2, WINDOWS_PER_SLOT).windows).toBe(16);
    // The panel's windows of a week, as before.
    expect(planRequests(january, 1, 80, 8)).toEqual({ windows: 5, suppliers: 1, spare: 75 });
  });
});

describe('splitWindows (stage 10, part 31)', () => {
  const eve = { from: '2026-12-24', to: '2026-12-31' };
  const before = { from: '2026-12-20', to: '2026-12-23' };

  it('splits each window into windows of the days asked while there is room', () => {
    expect(splitWindows([eve], 1, 32)).toHaveLength(8);
    expect(splitWindows([eve], 1, 32)[7]).toEqual({ from: '2026-12-31', to: '2026-12-31' });
    expect(splitWindows([before, eve], 3, 32)).toEqual([
      { from: '2026-12-20', to: '2026-12-21' },
      { from: '2026-12-22', to: '2026-12-23' },
      { from: '2026-12-24', to: '2026-12-26' },
      { from: '2026-12-27', to: '2026-12-29' },
      { from: '2026-12-30', to: '2026-12-31' },
    ]);
  });

  it('shares the room by the days of the windows when it is short, each window one at least', () => {
    expect(splitWindows([eve], 1, 4)).toEqual([
      { from: '2026-12-24', to: '2026-12-25' },
      { from: '2026-12-26', to: '2026-12-27' },
      { from: '2026-12-28', to: '2026-12-29' },
      { from: '2026-12-30', to: '2026-12-31' },
    ]);
    const shared = splitWindows([before, eve], 1, 6);
    expect(shared).toHaveLength(6);
    expect(shared.filter((one) => one.to <= before.to)).toHaveLength(2);
    expect(splitWindows([before, eve], 1, 1)).toEqual([before, eve]);
  });
});

describe('agencyGroups (stage 10, part 31)', () => {
  const day = (date: string) => ({ from: date, to: date });

  it('groups the days that follow each other into weeks', () => {
    expect(AGENCY_WINDOW_DAYS).toBe(7);
    const days = Array.from({ length: 10 }, (_, at) => day(addDays('2027-01-01', at)));
    expect(agencyGroups(days)).toEqual([days.slice(0, 7), days.slice(7)]);
  });

  it('keeps a window of a week or longer, and a window after a gap, a group of its own', () => {
    const weeks = [
      { from: '2027-01-01', to: '2027-01-08' },
      { from: '2027-01-09', to: '2027-01-15' },
    ];
    expect(agencyGroups(weeks)).toEqual([[weeks[0]], [weeks[1]]]);
    expect(agencyGroups([day('2027-01-01'), day('2027-01-03')])).toEqual([
      [day('2027-01-01')],
      [day('2027-01-03')],
    ]);
    expect(agencyGroups([])).toEqual([]);
  });
});

describe('narrowRange', () => {
  it('halves the dates and the nights, keeping their start', () => {
    expect(
      narrowRange({
        checkIn: { from: '2026-11-01', to: '2026-11-07' },
        nights: { from: 7, to: 10 },
      }),
    ).toEqual({ checkIn: { from: '2026-11-01', to: '2026-11-04' }, nights: { from: 7, to: 8 } });
  });

  it('narrows what can still be narrowed', () => {
    expect(
      narrowRange({
        checkIn: { from: '2026-11-01', to: '2026-11-01' },
        nights: { from: 7, to: 9 },
      }),
    ).toEqual({ checkIn: { from: '2026-11-01', to: '2026-11-01' }, nights: { from: 7, to: 8 } });
    expect(
      narrowRange({
        checkIn: { from: '2026-11-01', to: '2026-11-02' },
        nights: { from: 7, to: 7 },
      }),
    ).toEqual({ checkIn: { from: '2026-11-01', to: '2026-11-01' }, nights: { from: 7, to: 7 } });
  });

  it('has nothing to narrow in one date and one night', () => {
    expect(
      narrowRange({
        checkIn: { from: '2026-11-01', to: '2026-11-01' },
        nights: { from: 7, to: 7 },
      }),
    ).toBeUndefined();
  });
});
