import { describe, expect, it } from 'vitest';
import { heldRanks } from './holiday-direction.js';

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
