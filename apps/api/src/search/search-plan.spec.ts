import type { SearchQuery } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import {
  addDays,
  dateIn,
  narrowRange,
  normalizeName,
  normalizeQuery,
  planRequests,
  queryHash,
  SEARCH_TIME_ZONE,
  spansNewYear,
  splitDates,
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

describe('the key of the cache of the AI’s search with the agency’s hotels (stage 10, part 2)', () => {
  it('differs from the plain search of the same request, and is the same for the same request', () => {
    expect(queryHash(QUERY, undefined, true)).not.toBe(queryHash(QUERY));
    expect(queryHash(QUERY, undefined, false)).toBe(queryHash(QUERY));
    expect(queryHash({ ...QUERY }, undefined, true)).toBe(queryHash(QUERY, undefined, true));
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
