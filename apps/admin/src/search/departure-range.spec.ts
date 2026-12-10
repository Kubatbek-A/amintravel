import { describe, expect, it } from 'vitest';
import {
  dayOpen,
  type DepartureRange,
  lastDayOf,
  pickDay,
  rangePresets,
  rangeShown,
} from './departure-range.js';

/*
 * The period of departure picked in one calendar (stage 10, part 91 — the owner, 2026-12-10: «Добавь
 * норм контроль датами, календарями в поиске туров а то сейчас неудобно»).
 */

const TODAY = '2026-12-10';
const RANGE: DepartureRange = { from: '2026-12-11', to: '2026-12-17' };

describe('a day picked in the calendar of the period', () => {
  it('sets «с», keeps «по» that still fits or makes it the same day, then waits for «по»', () => {
    expect(pickDay(RANGE, 'from', '2026-12-14')).toEqual({
      range: { from: '2026-12-14', to: '2026-12-17' },
      next: 'to',
    });
    // «по» before the new «с» or past the most days: the same day, not left wrong.
    expect(pickDay(RANGE, 'from', '2026-12-20')).toEqual({
      range: { from: '2026-12-20', to: '2026-12-20' },
      next: 'to',
    });
    expect(pickDay({ from: '2026-12-11', to: '2027-01-09' }, 'from', '2026-12-01')).toEqual({
      range: { from: '2026-12-01', to: '2026-12-01' },
      next: 'to',
    });
  });

  it('sets «по» and is done; a day before «с» starts the period again', () => {
    expect(pickDay(RANGE, 'to', '2026-12-25')).toEqual({
      range: { from: '2026-12-11', to: '2026-12-25' },
      next: null,
    });
    expect(pickDay(RANGE, 'to', '2026-12-11')).toEqual({
      range: { from: '2026-12-11', to: '2026-12-11' },
      next: null,
    });
    expect(pickDay(RANGE, 'to', '2026-12-10')).toEqual({
      range: { from: '2026-12-10', to: '2026-12-10' },
      next: 'to',
    });
    expect(pickDay({ from: '', to: '' }, 'to', '2026-12-20')).toEqual({
      range: { from: '2026-12-20', to: '2026-12-20' },
      next: 'to',
    });
  });
});

describe('the days that can be picked', () => {
  it('are from today on, «с» no further than the server takes, «по» within the most days of «с»', () => {
    expect(dayOpen('2026-12-09', 'from', RANGE, TODAY)).toBe(false);
    expect(dayOpen(TODAY, 'from', RANGE, TODAY)).toBe(true);
    // SEARCH_MAX_DAYS_AHEAD: 548 days.
    expect(dayOpen('2028-06-10', 'from', RANGE, TODAY)).toBe(true);
    expect(dayOpen('2028-06-11', 'from', RANGE, TODAY)).toBe(false);
    expect(lastDayOf('2026-12-11')).toBe('2027-01-10');
    expect(dayOpen('2027-01-10', 'to', RANGE, TODAY)).toBe(true);
    expect(dayOpen('2027-01-11', 'to', RANGE, TODAY)).toBe(false);
    // Before «с»: a new «с».
    expect(dayOpen(TODAY, 'to', RANGE, TODAY)).toBe(true);
    expect(dayOpen('2026-12-09', 'to', RANGE, TODAY)).toBe(false);
  });
});

describe('the periods of one click', () => {
  it('are three days either side of «с», this week, the rest of the month and the next month', () => {
    expect(rangePresets(TODAY, '2026-12-20')).toEqual([
      { key: 'around', day: '2026-12-20', range: { from: '2026-12-17', to: '2026-12-23' } },
      // Thursday: to Sunday.
      { key: 'week', range: { from: TODAY, to: '2026-12-13' } },
      { key: 'month', range: { from: TODAY, to: '2026-12-31' } },
      { key: 'next', month: '2027-01', range: { from: '2027-01-01', to: '2027-01-31' } },
    ]);
  });

  it('start no earlier than today, and without «с» have no days around it', () => {
    expect(rangePresets(TODAY, '2026-12-11')[0]).toEqual({
      key: 'around',
      day: '2026-12-11',
      range: { from: TODAY, to: '2026-12-14' },
    });
    expect(rangePresets('2026-12-13', '').map((preset) => preset.key)).toEqual([
      'week',
      'month',
      'next',
    ]);
    // Sunday: the week is the day itself.
    expect(rangePresets('2026-12-13', '')[0]!.range).toEqual({
      from: '2026-12-13',
      to: '2026-12-13',
    });
  });
});

describe('the months the calendar opens on', () => {
  it('is that of «с» with two months side by side, that of the field opened with one', () => {
    const late = { from: '2026-12-28', to: '2027-01-03' };
    expect(rangeShown(late, 'to', 2, TODAY)).toBe('2026-12');
    expect(rangeShown(late, 'to', 1, TODAY)).toBe('2027-01');
    expect(rangeShown(late, 'from', 1, TODAY)).toBe('2026-12');
    expect(rangeShown({ from: '', to: '' }, 'to', 1, TODAY)).toBe('2026-12');
  });
});
