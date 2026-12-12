import { describe, expect, it } from 'vitest';
import { readSchedule } from './schedule-text.js';

/** The schedule a manager pastes (stage 10, part 97): «02.01.2027 - 599», a line or «;» each. */
describe('the schedule pasted', () => {
  it('reads a date and a price a line or by «;», the currency of the line or the one chosen', () => {
    expect(
      readSchedule(
        '26.12.2026 - 499\n02/01/2027 - 599$; 04.01.27 – 1 099 USD\n\n  30.01.2027 529 €  \n• 13.02.2027 - 529',
        'USD',
      ),
    ).toEqual({
      dates: [
        { departsOn: '2026-12-26', price: 499, currency: 'USD' },
        { departsOn: '2027-01-02', price: 599, currency: 'USD' },
        { departsOn: '2027-01-04', price: 1099, currency: 'USD' },
        { departsOn: '2027-01-30', price: 529, currency: 'EUR' },
        { departsOn: '2027-02-13', price: 529, currency: 'USD' },
      ],
      errors: [],
    });
    expect(readSchedule('02.01.2027 - 45 000 сом', 'USD').dates).toEqual([
      { departsOn: '2027-01-02', price: 45000, currency: 'KGS' },
    ]);
  });

  it('never guesses a year left out: the line is an error; so is no date, no day, no price, a day twice', () => {
    expect(
      readSchedule(
        '02.01.2027 - 599; 04.01 - 599\nВеликолепный век\n30.02.2027 - 529\n13.02.2027 - 0\n02.01.2027 - 650',
        'USD',
      ),
    ).toEqual({
      dates: [{ departsOn: '2027-01-02', price: 599, currency: 'USD' }],
      errors: [
        { text: '04.01 - 599', error: 'no_year' },
        { text: 'Великолепный век', error: 'format' },
        { text: '30.02.2027 - 529', error: 'no_day' },
        { text: '13.02.2027 - 0', error: 'price' },
        { text: '02.01.2027 - 650', error: 'twice' },
      ],
    });
    expect(readSchedule('  \n ; ', 'USD')).toEqual({ dates: [], errors: [] });
  });
});
