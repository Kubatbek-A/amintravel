import type { SearchQuery } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { heldRanks, resortsBeyondDirection, townsKey } from './holiday-direction.js';
import { queryHash } from './search-plan.js';

const trip = (rank: number, hotel: string, checkIn: string, nights = 6) => ({
  rank,
  hotel,
  checkIn,
  nights,
});

describe('the trips of a holiday among the candidates (stage 10, part 34a)', () => {
  it('takes the cheapest trips of each hotel that hold the New Year, however many are cheaper before it', () => {
    const trips = [
      trip(1, 'a', '2026-12-17'),
      trip(2, 'a', '2026-12-18'),
      trip(3, 'b', '2026-12-17'),
      trip(4, 'a', '2026-12-19'),
      trip(5, 'a', '2026-12-26'),
      trip(6, 'b', '2026-12-27'),
      trip(7, 'a', '2026-12-27'),
      trip(8, 'a', '2026-12-28'),
      trip(9, 'a', '2026-12-29'),
      // Back on the 31st: the New Year at home.
      trip(10, 'b', '2026-12-25'),
    ];
    expect(heldRanks(trips, null, 3)).toEqual([5, 6, 7, 8]);
    expect(heldRanks(trips, null, 1)).toEqual([5, 6]);
  });

  it('takes those that hold the days of an occasion, in the order of their price whatever the order given', () => {
    const may = { from: '2027-05-01', to: '2027-05-09' };
    const trips = [
      trip(3, 'b', '2027-05-03'),
      trip(2, 'a', '2027-04-25'),
      trip(1, 'a', '2027-05-02'),
    ];
    expect(heldRanks(trips, may, 3)).toEqual([1, 3]);
  });
});

describe('the resorts beside the direction chosen (stage 10, part 34a)', () => {
  it('drops the direction itself from the resorts, by its name or a supplier’s name of it', () => {
    expect(resortsBeyondDirection(['Пхукет'], 'Пхукет', [])).toEqual([]);
    expect(resortsBeyondDirection(['пхукет', 'Патонг'], 'Пхукет', [])).toEqual(['Патонг']);
    expect(
      resortsBeyondDirection(['Phu Quoc'], 'Фукуок', [
        { supplier: 'Phu Quoc', customer: 'Фукуок' },
      ]),
    ).toEqual([]);
  });

  it('keeps the resorts of a search without a direction', () => {
    expect(resortsBeyondDirection(['Пхукет'], null, [])).toEqual(['Пхукет']);
    expect(resortsBeyondDirection(['Пхукет'], '  ', [])).toEqual(['Пхукет']);
  });
});

describe('the towns of the direction in the key of the cache (stage 10, part 34a)', () => {
  const QUERY: SearchQuery = {
    departure: 'Алматы',
    country: 'Таиланд',
    resorts: [],
    checkIn: { from: '2027-01-07', to: '2027-01-07' },
    nights: { from: 6, to: 7 },
    adults: 2,
    childrenAges: [],
    meals: [],
    stars: [],
  };

  it('writes the towns of each supplier in order, and makes them a part of the key', () => {
    const towns = new Map([
      ['s2', ['9', '10']],
      ['s1', ['5']],
    ]);
    expect(townsKey(towns)).toEqual(['s1:5', 's2:10,9']);
    expect(townsKey(new Map())).toEqual([]);
    expect(queryHash(QUERY, undefined, true, false, townsKey(towns))).not.toBe(
      queryHash(QUERY, undefined, true),
    );
    expect(queryHash(QUERY, undefined, true, false, [])).toBe(queryHash(QUERY, undefined, true));
  });
});
