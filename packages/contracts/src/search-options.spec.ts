import { describe, expect, it } from 'vitest';
import { SearchOptionsQuerySchema, SearchOptionsResponseSchema } from './search-options.js';
import { SEARCH_NAME_MAX_LENGTH } from './search.js';

describe('SearchOptionsQuerySchema', () => {
  it.each([[{}], [{ departure: 'Бишкек' }], [{ departure: 'Бишкек', country: 'Турция' }]])(
    'accepts %j',
    (query) => {
      expect(SearchOptionsQuerySchema.parse(query)).toEqual(query);
    },
  );

  it('trims the names', () => {
    expect(SearchOptionsQuerySchema.parse({ departure: ' Бишкек ', country: 'Турция ' })).toEqual({
      departure: 'Бишкек',
      country: 'Турция',
    });
  });

  it('refuses a country without a departure city, at the country', () => {
    const result = SearchOptionsQuerySchema.safeParse({ country: 'Турция' });

    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path)).toEqual([['country']]);
  });

  it.each([
    ['an empty name', { departure: '' }],
    ['a blank name', { departure: '   ' }],
    ['a name over the limit', { departure: 'x'.repeat(SEARCH_NAME_MAX_LENGTH + 1) }],
  ])('refuses %s', (_name, query) => {
    expect(SearchOptionsQuerySchema.safeParse(query).success).toBe(false);
  });
});

describe('SearchOptionsResponseSchema', () => {
  it('reads the lists of a departure city and a country', () => {
    const options = {
      departures: ['Бишкек', 'Ош'],
      countries: ['Египет', 'Турция'],
      resorts: ['Анталья', 'Кемер'],
      meals: ['AI', 'UAI'],
      stars: [4, 5],
      unavailable: null,
    };

    expect(SearchOptionsResponseSchema.parse(options)).toEqual(options);
  });

  it('reads that nothing can be searched yet', () => {
    const options = {
      departures: [],
      countries: [],
      resorts: [],
      meals: [],
      stars: [],
      unavailable: 'no_catalog',
    };

    expect(SearchOptionsResponseSchema.parse(options)).toEqual(options);
  });

  it('refuses stars outside 1 to 5', () => {
    const options = {
      departures: [],
      countries: [],
      resorts: [],
      meals: [],
      stars: [0, 6],
      unavailable: null,
    };

    expect(SearchOptionsResponseSchema.safeParse(options).success).toBe(false);
  });
});
