import { describe, expect, it } from 'vitest';
import { parseProbeArgs, probeToday } from './supplier-probe.js';

const TODAY = '2026-10-08';

describe('parseProbeArgs', () => {
  it('needs only the supplier: a week of dates two weeks ahead, 7 nights', () => {
    expect(parseProbeArgs(['--supplier', '1'], TODAY)).toEqual({
      ok: true,
      args: { supplier: 1, checkIn: { from: '2026-10-22', to: '2026-10-28' }, nights: 7 },
    });
  });

  it('takes how many hotels of the search get their details read (stage 5, part 6)', () => {
    expect(parseProbeArgs(['--supplier', '1', '--details', '3'], TODAY)).toEqual({
      ok: true,
      args: {
        supplier: 1,
        checkIn: { from: '2026-10-22', to: '2026-10-28' },
        nights: 7,
        details: 3,
      },
    });
  });

  it('takes how many offers of the search get their contents read (stage 9, part 5)', () => {
    expect(parseProbeArgs(['--supplier', '1', '--contents', '2'], TODAY)).toEqual({
      ok: true,
      args: {
        supplier: 1,
        checkIn: { from: '2026-10-22', to: '2026-10-28' },
        nights: 7,
        contents: 2,
      },
    });
  });

  it('takes the departure city, the country, the dates and the nights', () => {
    expect(
      parseProbeArgs(
        [
          '--supplier=2',
          '--departure',
          '912',
          '--country',
          '23',
          '--from',
          '2026-12-30',
          '--days',
          '3',
          '--nights',
          '10',
        ],
        TODAY,
      ),
    ).toEqual({
      ok: true,
      args: {
        supplier: 2,
        departureId: '912',
        countryId: '23',
        checkIn: { from: '2026-12-30', to: '2027-01-01' },
        nights: 10,
      },
    });
  });

  it.each([
    ['no supplier', [], 'supplier'],
    ['a supplier out of range', ['--supplier', '10'], 'must be one of 1, 2'],
    ['a departure city that is not an id', ['--supplier', '1', '--departure', 'Бишкек'], 'SAMO id'],
    ['a date out of the calendar', ['--supplier', '1', '--from', '2026-02-30'], 'from'],
    ['too many days', ['--supplier', '1', '--days', '32'], 'days'],
    ['no nights', ['--supplier', '1', '--nights', '0'], 'nights'],
    ['too many hotels for their details', ['--supplier', '1', '--details', '6'], 'details'],
    ['no hotel for their details', ['--supplier', '1', '--details', '0'], 'details'],
    ['too many offers for their contents', ['--supplier', '1', '--contents', '6'], 'contents'],
    ['an unknown option', ['--supplier', '1', '--token', 'x'], "Unknown option '--token'"],
    ['a positional argument', ['1'], 'Unexpected argument'],
  ])('refuses %s, with the usage', (_case, argv, says) => {
    const parsed = parseProbeArgs(argv, TODAY);

    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.message).toContain(says);
    expect(parsed.message).toContain('usage: supplier-probe --supplier <N>');
  });
});

describe('probeToday', () => {
  it('is the date in Bishkek', () => {
    // 20:00 UTC on the 8th is 02:00 on the 9th in Bishkek (UTC+6).
    expect(probeToday(new Date('2026-10-08T20:00:00Z'))).toBe('2026-10-09');
  });
});
