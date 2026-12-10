import { describe, expect, it } from 'vitest';
import {
  bishkekDate,
  departureAskOf,
  departurePartyOf,
  formDayText,
  formErrorsOf,
  firstErrorField,
  initialSearchForm,
  parseFormDay,
  parseTypedDay,
  plusDays,
  serverErrorsAfter,
  type SearchFormValues,
  toPanelRequest,
  toSearchQuery,
} from './search-form-values.js';

/** 00:30 on 7 October in Bishkek: already the 7th there, still the 6th in UTC. */
const NOW = new Date('2026-10-06T18:30:00Z');
/** That day in Bishkek: the first date of a search may be no earlier (stage 10, part 91). */
const TODAY = '2026-10-07';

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

describe('the dates of the date fields (stage 10, part 74)', () => {
  it('writes a date as the field shows it', () => {
    expect(formDayText('2026-12-18')).toBe('18.12.2026');
    expect(formDayText('2027-01-08')).toBe('08.01.2027');
  });

  it('reads a date typed into the field: whole dates of the calendar only', () => {
    expect(parseFormDay('18.12.2026')).toBe('2026-12-18');
    expect(parseFormDay(' 8.1.2027 ')).toBe('2027-01-08');
    expect(parseFormDay('18/12/2026')).toBe('2026-12-18');
    expect(parseFormDay('18-12-2026')).toBe('2026-12-18');
    expect(parseFormDay('2026-12-18')).toBe('2026-12-18');
    expect(parseFormDay('29.02.2028')).toBe('2028-02-29');
    // Typed so far, or not a day of the calendar: the value stays.
    expect(parseFormDay('18.12.202')).toBeNull();
    expect(parseFormDay('31.02.2027')).toBeNull();
    expect(parseFormDay('29.02.2027')).toBeNull();
    expect(parseFormDay('18.13.2026')).toBeNull();
    expect(parseFormDay('')).toBeNull();
    expect(parseFormDay('завтра')).toBeNull();
  });
});

describe('a date typed by hand (stage 10, part 91)', () => {
  it('reads a whole date as before, and a day and a month alone as the nearest such day from today', () => {
    expect(parseTypedDay('18.12.2026', '2026-12-10')).toBe('2026-12-18');
    expect(parseTypedDay('18.12', '2026-12-10')).toBe('2026-12-18');
    expect(parseTypedDay(' 10.12 ', '2026-12-10')).toBe('2026-12-10');
    // Passed this year: the next one.
    expect(parseTypedDay('9.12', '2026-12-10')).toBe('2027-12-09');
    expect(parseTypedDay('05/01', '2026-12-10')).toBe('2027-01-05');
    // 29 February: the next year that has it.
    expect(parseTypedDay('29.02', '2026-12-10')).toBe('2028-02-29');
    expect(parseTypedDay('31.04', '2026-12-10')).toBeNull();
    expect(parseTypedDay('18', '2026-12-10')).toBeNull();
    expect(parseTypedDay('', '2026-12-10')).toBeNull();
  });

  it('counts days on from a date', () => {
    expect(plusDays('2026-12-10', 30)).toBe('2027-01-09');
    expect(plusDays('2026-03-01', -1)).toBe('2026-02-28');
  });
});

describe('the party of the calendar of the dates (stage 10, part 75)', () => {
  it('is the adults and how many children of the form; two adults while the field holds no count the search takes', () => {
    expect(departurePartyOf({ adults: '3', childrenAges: ['5', ''] })).toEqual({
      adults: 3,
      children: 2,
    });
    expect(departurePartyOf({ adults: '2', childrenAges: [] })).toEqual({ adults: 2, children: 0 });
    expect(departurePartyOf({ adults: '', childrenAges: ['7'] })).toEqual({
      adults: 2,
      children: 1,
    });
    expect(departurePartyOf({ adults: '0', childrenAges: [] })).toEqual({ adults: 2, children: 0 });
    expect(departurePartyOf({ adults: '12', childrenAges: [] })).toEqual({
      adults: 2,
      children: 0,
    });
  });
});

describe('the conditions of the prices of the calendar (stage 10, part 77)', () => {
  const FORM = { adults: '2', childrenAges: [], nightsFrom: '7', nightsTo: '10' };

  it('are the adults, the ages chosen and the nights of the form', () => {
    expect(departureAskOf(FORM)).toEqual({ adults: 2, ages: [], nightsFrom: 7, nightsTo: 10 });
    expect(
      departureAskOf({ adults: '3', childrenAges: ['5', '12'], nightsFrom: '9', nightsTo: '12' }),
    ).toEqual({ adults: 3, ages: [5, 12], nightsFrom: 9, nightsTo: 12 });
  });

  it('count a child once its age is chosen, and take 7 to 10 nights while the fields hold none the search takes', () => {
    expect(departureAskOf({ ...FORM, childrenAges: ['', '6'] }).ages).toEqual([6]);
    expect(departureAskOf({ ...FORM, childrenAges: ['18'] }).ages).toEqual([]);
    for (const nights of [
      { nightsFrom: '', nightsTo: '10' },
      { nightsFrom: '10', nightsTo: '7' },
      { nightsFrom: '0', nightsTo: '7' },
      { nightsFrom: '7', nightsTo: '31' },
      { nightsFrom: 'семь', nightsTo: '10' },
    ]) {
      expect(departureAskOf({ ...FORM, ...nights }), JSON.stringify(nights)).toMatchObject({
        nightsFrom: 7,
        nightsTo: 10,
      });
    }
    expect(departureAskOf({ ...FORM, adults: '' }).adults).toBe(2);
  });
});

describe('toSearchQuery', () => {
  it('starts with departures from tomorrow for a week, 7 to 10 nights and two adults', () => {
    expect(toSearchQuery(FILLED, TODAY)).toEqual({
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
    const result = toSearchQuery(
      {
        ...FILLED,
        resorts: ['Кемер'],
        childrenAges: ['0', '12'],
        meals: ['AI'],
        stars: ['4', '5'],
        budget: '1500,50',
        budgetCurrency: 'EUR',
      },
      TODAY,
    );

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

  // Stage 10, part 91: each field its own message, the rules those of the request's schema.
  it.each<[string, Partial<SearchFormValues>, ReturnType<typeof formErrorsOf>]>([
    [
      'no city and no country',
      { departure: null, country: null },
      { departure: 'departure', country: 'country' },
    ],
    ['the last date before the first', { checkInTo: '2026-10-01' }, { checkInTo: 'checkInOrder' }],
    [
      'more days of departure than a search takes',
      { checkInTo: '2026-11-08' },
      { checkInTo: 'checkInLong' },
    ],
    ['a cleared first date', { checkInFrom: '' }, { checkInFrom: 'checkInFrom' }],
    ['a cleared last date', { checkInTo: '' }, { checkInTo: 'checkInTo' }],
    [
      'a first date that has passed',
      { checkInFrom: '2026-10-06' },
      { checkInFrom: 'checkInPassed' },
    ],
    [
      'a first date more than 18 months ahead',
      { checkInFrom: '2028-04-08', checkInTo: '2028-04-09' },
      { checkInFrom: 'checkInTooFar' },
    ],
    ['more nights first than last', { nightsFrom: '12' }, { nightsTo: 'nightsOrder' }],
    ['nights that are not a number', { nightsTo: 'десять' }, { nightsTo: 'nightsTo' }],
    ['first nights that are not a number', { nightsFrom: '' }, { nightsFrom: 'nightsFrom' }],
    ['no nights', { nightsFrom: '0' }, { nightsFrom: 'nightsFrom' }],
    ['more nights than a search takes', { nightsTo: '31' }, { nightsTo: 'nightsTo' }],
    ['no adults', { adults: '0' }, { adults: 'adults' }],
    ['a child without an age', { childrenAges: ['5', ''] }, { childAge1: 'childAge' }],
    ['a child too old', { childrenAges: ['18'] }, { childAge0: 'childAgeRange' }],
    ['four children', { childrenAges: ['1', '2', '3', '4'] }, { children: 'children' }],
    ['a budget of zero', { budget: '0' }, { budget: 'budget' }],
    ['a budget past the most', { budget: '100000001' }, { budget: 'budgetTooBig' }],
    // Thousands apart (`1 000`) are a number since stage 4, part 7; digits apart otherwise are not.
    ['a budget that is not a number', { budget: '10 00' }, { budget: 'budget' }],
  ])('refuses %s', (_name, change, errors) => {
    expect(toSearchQuery({ ...FILLED, ...change }, TODAY)).toEqual({ errors });
  });

  it('takes today as the first date, and the last day of the most a search takes', () => {
    expect(
      toSearchQuery({ ...FILLED, checkInFrom: TODAY, checkInTo: plusDays(TODAY, 30) }, TODAY),
    ).toMatchObject({ query: { checkIn: { from: TODAY, to: '2026-11-06' } } });
  });
});

describe('formErrorsOf', () => {
  it('names the first date that has passed or is too far ahead, as the server says', () => {
    expect(formErrorsOf([{ path: ['checkIn', 'from'], code: 'too_small' }])).toEqual({
      checkInFrom: 'checkInPassed',
    });
    expect(formErrorsOf([{ path: ['checkIn', 'from'], code: 'too_big' }])).toEqual({
      checkInFrom: 'checkInTooFar',
    });
  });

  it('puts each issue of the server at its field: the order and the most days apart', () => {
    expect(
      formErrorsOf([
        { path: ['checkIn', 'to'], code: 'too_big' },
        { path: ['nights', 'to'], code: 'custom' },
        { path: ['childrenAges', 2], code: 'too_big' },
        { path: ['adults'], code: 'too_small' },
      ]),
    ).toEqual({
      checkInTo: 'checkInLong',
      nightsTo: 'nightsOrder',
      childAge2: 'childAgeRange',
      adults: 'adults',
    });
    expect(formErrorsOf([{ path: ['checkIn', 'to'], code: 'custom' }])).toEqual({
      checkInTo: 'checkInOrder',
    });
  });

  it('keeps the first issue of a field and puts what it does not know under «other»', () => {
    expect(
      formErrorsOf([
        { path: ['nights', 'to'], code: 'custom' },
        { path: ['nights', 'to'], code: 'too_big' },
        { path: ['resorts'], code: 'too_big' },
      ]),
    ).toEqual({ nightsTo: 'nightsOrder', other: 'other' });
  });

  it('names the first field with an error in the order of the form', () => {
    expect(firstErrorField({ budget: 'budget', childAge1: 'childAge', nightsTo: 'nightsTo' })).toBe(
      'nightsTo',
    );
    expect(firstErrorField({ other: 'other' })).toBeUndefined();
    expect(firstErrorField({})).toBeUndefined();
  });
});

describe('the refusals of the server once the form changes (stage 10, part 91)', () => {
  const ERRORS = {
    checkInTo: 'checkInLong',
    nightsTo: 'nightsOrder',
    childAge1: 'childAgeRange',
    budget: 'budget',
    other: 'other',
  } as const;

  it('go with the fields changed, «other» with any change; the rest stay', () => {
    expect(serverErrorsAfter(ERRORS, { checkInFrom: '2026-12-18' })).toEqual({
      nightsTo: 'nightsOrder',
      childAge1: 'childAgeRange',
      budget: 'budget',
    });
    expect(serverErrorsAfter(ERRORS, { childrenAges: ['5', '7'] })).toEqual({
      checkInTo: 'checkInLong',
      nightsTo: 'nightsOrder',
      budget: 'budget',
    });
    expect(serverErrorsAfter(ERRORS, { budgetCurrency: 'EUR', nightsFrom: '5' })).toEqual({
      checkInTo: 'checkInLong',
      childAge1: 'childAgeRange',
    });
    expect(serverErrorsAfter({ country: 'country' }, { departure: 'Ош' })).toEqual({});
  });
});

describe('toPanelRequest (stage 10, part 45)', () => {
  const PROGRESS = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7f00';
  const query = () => {
    const made = toSearchQuery(FILLED, TODAY);
    if (!('query' in made)) throw new Error('the form is filled');
    return made.query;
  };
  const HOTEL = {
    key: 'k:1002',
    name: 'Kompas Four',
    at: [{ supplierId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7e01', hotelExternalId: '1002' }],
  };

  it('names nothing more than the request and the id of its progress by default', () => {
    expect(toPanelRequest(query(), FILLED, ['kompas', 'crystalbay'], PROGRESS)).toEqual({
      ...query(),
      progressId: PROGRESS,
    });
  });

  it('names the meal level, the hotels and the suppliers left ticked', () => {
    expect(
      toPanelRequest(
        query(),
        { mealFrom: 'breakfast', hotels: [HOTEL], skippedSuppliers: ['crystalbay'] },
        ['kompas', 'crystalbay'],
        PROGRESS,
      ),
    ).toEqual({
      ...query(),
      mealFrom: 'breakfast',
      hotels: [HOTEL],
      suppliers: ['kompas'],
      progressId: PROGRESS,
    });
  });

  it('names no suppliers when the one unticked is gone from the list', () => {
    expect(
      toPanelRequest(query(), { ...FILLED, skippedSuppliers: ['voyager'] }, ['kompas'], PROGRESS),
    ).not.toHaveProperty('suppliers');
  });
});
