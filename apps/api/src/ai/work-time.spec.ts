import type { SettingValue } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { workTimeBetween } from './work-hours.js';

/** Monday to Saturday, 09:00–18:00: the sums below are of these hours, whatever the default. */
const HOURS: SettingValue<'business.workHours'> = {
  days: [1, 2, 3, 4, 5, 6],
  from: '09:00',
  to: '18:00',
};
const HOUR = 60 * 60_000;
/** A moment in Bishkek (UTC+6): `2026-10-19T10:00` is Monday 10:00 there. */
const bishkek = (local: string) => new Date(`${local}:00+06:00`);

/** The time of work between two moments (stage 6, part 5: the silence of the watchdog). */
describe('the time of work between two moments', () => {
  it('counts the hours of work of one day only', () => {
    expect(workTimeBetween(HOURS, bishkek('2026-10-19T08:00'), bishkek('2026-10-19T12:00'))).toBe(
      3 * HOUR,
    );
    expect(workTimeBetween(HOURS, bishkek('2026-10-19T19:00'), bishkek('2026-10-19T23:00'))).toBe(
      0,
    );
  });

  it('leaves out the night and the days off', () => {
    // Saturday 17:00 to Monday 10:00: an hour on Saturday, none on Sunday, an hour on Monday.
    expect(workTimeBetween(HOURS, bishkek('2026-10-17T17:00'), bishkek('2026-10-19T10:00'))).toBe(
      2 * HOUR,
    );
    expect(workTimeBetween(HOURS, bishkek('2026-10-18T00:00'), bishkek('2026-10-18T23:59'))).toBe(
      0,
    );
  });

  it('counts a whole week as six days of nine hours', () => {
    expect(workTimeBetween(HOURS, bishkek('2026-10-19T00:00'), bishkek('2026-10-26T00:00'))).toBe(
      54 * HOUR,
    );
  });

  it('is nothing for a moment that is not later', () => {
    const at = bishkek('2026-10-19T12:00');

    expect(workTimeBetween(HOURS, at, at)).toBe(0);
    expect(workTimeBetween(HOURS, at, bishkek('2026-10-19T11:00'))).toBe(0);
  });

  it('reads the days in Bishkek, not in UTC', () => {
    const night = { days: [1], from: '00:00', to: '01:00' };

    // Sunday 18:00 UTC is Monday 00:00 in Bishkek.
    expect(
      workTimeBetween(night, new Date('2026-10-18T17:00:00Z'), new Date('2026-10-18T20:00:00Z')),
    ).toBe(HOUR);
  });
});
