import { describe, expect, it, vi } from 'vitest';
import { nearestDeparture, otherCity, within } from './nearest-departure.js';

/*
 * The nearest day with departures to the customer's dates (stage 10, part 102): of the dates with
 * seats of his city the nearest by days, else the first day of the night's calendar with its city.
 */

const WINDOW = { from: '2026-12-30', to: '2026-12-31' };

describe('the nearest day with departures (stage 10, part 102)', () => {
  it('takes the nearest date with seats by days, the earlier of two as near, from the customer’s city', () => {
    expect(
      nearestDeparture(
        [{ check_in: '2027-01-06' }, { check_in: '2026-12-27' }],
        undefined,
        WINDOW,
        'Бишкек',
      ),
    ).toEqual({ day: '2026-12-27', city: 'Бишкек' });
    expect(
      nearestDeparture(
        [{ check_in: '2027-01-03' }, { check_in: '2026-12-27' }],
        undefined,
        WINDOW,
        'Бишкек',
      ),
    ).toEqual({ day: '2026-12-27', city: 'Бишкек' });
  });

  it('takes the first day of the calendar with its city when no date with seats is near; none of either — none', () => {
    const later = { city: 'Алматы', dates: ['2027-01-10', '2027-01-17'] };
    expect(nearestDeparture(undefined, later, WINDOW, 'Бишкек')).toEqual({
      day: '2027-01-10',
      city: 'Алматы',
    });
    expect(nearestDeparture([], later, WINDOW, 'Бишкек')).toEqual({
      day: '2027-01-10',
      city: 'Алматы',
    });
    expect(nearestDeparture([], { city: 'Алматы', dates: [] }, WINDOW, 'Бишкек')).toBeUndefined();
    expect(nearestDeparture(undefined, undefined, WINDOW, 'Бишкек')).toBeUndefined();
  });

  it('tells another city than the customer’s', () => {
    expect(otherCity({ day: '2027-01-10', city: 'Алматы' }, 'Бишкек')).toBe(true);
    expect(otherCity({ day: '2027-01-10', city: 'бишкек' }, 'Бишкек')).toBe(false);
  });

  it('gives the value in time, `late` after the time', async () => {
    await expect(within(Promise.resolve(7), 1_000)).resolves.toBe(7);
    vi.useFakeTimers();
    try {
      const never = new Promise<number>(() => undefined);
      const pending = within(never, 1_000);
      await vi.advanceTimersByTimeAsync(1_001);
      await expect(pending).resolves.toBe('late');
    } finally {
      vi.useRealTimers();
    }
  });
});
