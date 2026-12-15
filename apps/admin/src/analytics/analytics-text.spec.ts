import { describe, expect, it } from 'vitest';
import {
  biggestDrop,
  bishkekToday,
  changeOf,
  durationOf,
  monthName,
  percentOf,
} from './analytics-text.js';

describe('the words of «Аналитика»', () => {
  it('takes today by the clock of Bishkek', () => {
    // 19:00 UTC on 30 November is 1 December in Bishkek.
    expect(bishkekToday(new Date('2026-11-30T19:00:00Z'))).toBe('2026-12-01');
    expect(bishkekToday(new Date('2026-11-30T17:59:59Z'))).toBe('2026-11-30');
  });

  it('compares a number with the period before', () => {
    expect(changeOf({ current: 28, previous: 25 })).toEqual({ kind: 'up', percent: 12 });
    expect(changeOf({ current: 19, previous: 20 })).toEqual({ kind: 'down', percent: 5 });
    expect(changeOf({ current: 4, previous: 4 })).toEqual({ kind: 'same' });
    expect(changeOf({ current: 0, previous: 0 })).toEqual({ kind: 'same' });
    expect(changeOf({ current: 3, previous: 0 })).toEqual({ kind: 'fromZero' });
    expect(changeOf({ current: 0, previous: 7 })).toEqual({ kind: 'down', percent: 100 });
  });

  it('finds the biggest drop of the funnel', () => {
    expect(biggestDrop([10, 8, 2, 2, 1, 1, 1])).toBe(2);
    expect(biggestDrop([10, 10, 10])).toBeNull();
    expect(biggestDrop([0, 0, 0])).toBeNull();
    // Nothing after a step of none: the drop is where they were lost.
    expect(biggestDrop([4, 0, 0])).toBe(1);
    expect(percentOf(1, 3)).toBe(33);
    expect(percentOf(0, 0)).toBe(0);
  });

  it('tells a duration in seconds, minutes, hours and days', () => {
    expect(durationOf(null)).toEqual({ key: 'none' });
    expect(durationOf(45.4)).toEqual({ key: 'seconds', count: 45 });
    expect(durationOf(60)).toEqual({ key: 'minutes', count: 1 });
    expect(durationOf(1_200)).toEqual({ key: 'minutes', count: 20 });
    expect(durationOf(3_600)).toEqual({ key: 'hours', hours: 1 });
    expect(durationOf(11_100)).toEqual({ key: 'hoursMinutes', hours: 3, minutes: 5 });
    expect(durationOf(2 * 86_400)).toEqual({ key: 'days', days: 2 });
    expect(durationOf(2 * 86_400 + 4 * 3_600)).toEqual({ key: 'daysHours', days: 2, hours: 4 });
  });

  it('names a month of a trip', () => {
    expect(monthName('2027-01')).toBe('январь 2027 г.');
  });
});
