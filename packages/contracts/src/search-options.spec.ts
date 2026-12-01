import { describe, expect, it } from 'vitest';
import { SearchOptionsQuerySchema, SearchOptionsResponseSchema } from './search-options.js';
import { SEARCH_MAX_OPTIONS, SEARCH_NAME_MAX_LENGTH } from './search.js';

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

/** A list of the form as it was before stage 10, part 45: no suppliers. */
const EMPTY_OF_BEFORE = {
  departures: ['Бишкек'],
  countries: [],
  resorts: [],
  meals: [],
  stars: [],
  unavailable: null,
};

describe('SearchOptionsResponseSchema', () => {
  it('reads the lists of a departure city and a country', () => {
    const options = {
      departures: ['Бишкек', 'Ош'],
      countries: ['Египет', 'Турция'],
      resorts: ['Анталья', 'Кемер'],
      meals: ['AI', 'UAI'],
      stars: [4, 5],
      suppliers: [{ code: 'kompas', name: 'Kompas' }],
      unavailable: null,
    };

    expect(SearchOptionsResponseSchema.parse(options)).toEqual(options);
  });

  it('reads an answer without the suppliers as none of them (stage 10, part 45)', () => {
    expect(SearchOptionsResponseSchema.parse(EMPTY_OF_BEFORE)).toEqual({
      ...EMPTY_OF_BEFORE,
      suppliers: [],
    });
  });

  it('reads that nothing can be searched yet', () => {
    const options = {
      departures: [],
      countries: [],
      resorts: [],
      meals: [],
      stars: [],
      suppliers: [],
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

  const EMPTY = {
    departures: [],
    countries: [],
    resorts: [],
    meals: [],
    stars: [],
    unavailable: null,
  };

  it.each(['departures', 'countries', 'resorts', 'meals'])(
    'accepts %s up to SEARCH_MAX_OPTIONS and refuses more',
    (key) => {
      const name = (n: number) => `n${n}`;
      const full = Array.from({ length: SEARCH_MAX_OPTIONS }, (_, n) => name(n));
      expect(SearchOptionsResponseSchema.safeParse({ ...EMPTY, [key]: full }).success).toBe(true);
      expect(
        SearchOptionsResponseSchema.safeParse({ ...EMPTY, [key]: [...full, 'extra'] }).success,
      ).toBe(false);
    },
  );

  it('refuses more than five stars', () => {
    expect(
      SearchOptionsResponseSchema.safeParse({ ...EMPTY, stars: [1, 2, 3, 4, 5, 5] }).success,
    ).toBe(false);
  });
});
