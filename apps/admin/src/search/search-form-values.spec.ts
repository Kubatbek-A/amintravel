import { describe, expect, it } from 'vitest';
import {
  bishkekDate,
  formErrorsOf,
  initialSearchForm,
  type SearchFormValues,
  toSearchQuery,
} from './search-form-values.js';

/** 00:30 on 7 October in Bishkek: already the 7th there, still the 6th in UTC. */
const NOW = new Date('2026-10-06T18:30:00Z');

const FILLED: SearchFormValues = {
  ...initialSearchForm(NOW),
  departure: 'Бишкек',
  country: 'Турция',
};

describe('bishkekDate', () => {
  it('counts days from today in Bishkek', () => {
    expect(bishkekDate(0, NOW)).toBe('2026-10-07');
    expect(bishkekDate(1, NOW)).toBe('2026-10-08');
    expect(bishkekDate(30, NOW)).toBe('2026-11-06');
  });
});

describe('toSearchQuery', () => {
  it('starts with departures from tomorrow for a week, 7 to 10 nights and two adults', () => {
    expect(toSearchQuery(FILLED)).toEqual({
      query: {
        departure: 'Бишкек',
        country: 'Турция',
        resorts: [],
        checkIn: { from: '2026-10-08', to: '2026-10-14' },
        nights: { from: 7, to: 10 },
        adults: 2,
        childrenAges: [],
        meals: [],
        stars: [],
      },
    });
  });

  it('reads the numbers, the children, the stars and a budget with a comma', () => {
    const result = toSearchQuery({
      ...FILLED,
      resorts: ['Кемер'],
      childrenAges: ['0', '12'],
      meals: ['AI'],
      stars: ['4', '5'],
      budget: '1500,50',
      budgetCurrency: 'EUR',
    });

    expect(result).toMatchObject({
      query: {
        resorts: ['Кемер'],
        childrenAges: [0, 12],
        meals: ['AI'],
        stars: [4, 5],
        budget: { max: 1500.5, currency: 'EUR' },
      },
    });
  });

  it.each<[string, Partial<SearchFormValues>, ReturnType<typeof formErrorsOf>]>([
    [
      'no city and no country',
      { departure: null, country: null },
      { departure: 'departure', country: 'country' },
    ],
    ['the last date before the first', { checkInTo: '2026-10-01' }, { checkIn: 'checkIn' }],
    ['a cleared date', { checkInFrom: '' }, { checkIn: 'checkIn' }],
    ['more nights first than last', { nightsFrom: '12' }, { nights: 'nights' }],
    ['nights that are not a number', { nightsTo: 'десять' }, { nights: 'nights' }],
    ['a child without an age', { childrenAges: ['5', ''] }, { children: 'children' }],
    ['a budget of zero', { budget: '0' }, { budget: 'budget' }],
    // Thousands apart (`1 000`) are a number since stage 4, part 7; digits apart otherwise are not.
    ['a budget that is not a number', { budget: '10 00' }, { budget: 'budget' }],
  ])('refuses %s', (_name, change, errors) => {
    expect(toSearchQuery({ ...FILLED, ...change })).toEqual({ errors });
  });
});

describe('formErrorsOf', () => {
  it('names the first date that has passed or is too far ahead, as the server says', () => {
    expect(formErrorsOf([{ path: ['checkIn', 'from'], code: 'too_small' }])).toEqual({
      checkIn: 'checkInPassed',
    });
    expect(formErrorsOf([{ path: ['checkIn', 'from'], code: 'too_big' }])).toEqual({
      checkIn: 'checkInTooFar',
    });
  });

  it('keeps the first issue of a field and puts what it does not know under «other»', () => {
    expect(
      formErrorsOf([
        { path: ['nights', 'to'], code: 'custom' },
        { path: ['nights', 'from'], code: 'too_big' },
        { path: ['resorts'], code: 'too_big' },
      ]),
    ).toEqual({ nights: 'nights', other: 'other' });
  });
});
