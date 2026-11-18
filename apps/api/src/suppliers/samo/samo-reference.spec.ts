import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import * as z from 'zod';
import {
  HotelSchema,
  MealSchema,
  samoNames,
  StatesSchema,
  TownFromsSchema,
  TownSchema,
  unreadableRowsAllowed,
} from './samo-adapter.js';

/** The derived answers of the fake SAMO server (`apps/api/test/fixtures/samo`, see its README). */
const FIXTURES_DIR = path.resolve(import.meta.dirname, '../../../test/fixtures/samo');

function fixture(action: string): unknown {
  const body = JSON.parse(
    readFileSync(path.join(FIXTURES_DIR, `${action}.json`), 'utf8'),
  ) as Record<string, unknown>;
  return body[action];
}

const parse = <S extends z.ZodType>(schema: S, value: unknown): z.output<S> => schema.parse(value);
const rows = <S extends z.ZodType>(schema: S, value: unknown): z.output<S>[] =>
  z.array(schema).parse(value);

/** Each directory schema reads the example of its method page as the fixture carries it. */
describe('SAMO directory schemas on the documentation examples', () => {
  it('SearchTour_TOWNFROMS (onlinest:api)', () => {
    expect(parse(TownFromsSchema, fixture('SearchTour_TOWNFROMS'))).toEqual([
      { id: '2', name: 'Moscow', nameAlt: 'Москва' },
      { id: '16', name: 'St. Peterburg', nameAlt: 'Санкт-Петербург' },
    ]);
  });

  it('SearchTour_STATES (onlinest:api:searchtour:states): Russian name, no nameAlt', () => {
    expect(parse(StatesSchema, fixture('SearchTour_STATES'))).toEqual([
      { id: '1867', name: 'Таиланд' },
      { id: '6', name: 'Турция' },
    ]);
  });

  it('SearchTour_TOWNS (onlinest:api:searchtour:towns): the region of each town (stage 10, part 3)', () => {
    const region = (name: string, nameAlt: string, key: string) => ({
      region: name,
      regionAlt: nameAlt,
      regionKey: key,
    });
    expect(rows(TownSchema, fixture('SearchTour_TOWNS'))).toEqual([
      {
        id: '14',
        name: 'Abu-Dhabi',
        nameAlt: 'Абу Даби',
        ...region('Abu-Dhabi', 'Абу Даби', '14'),
      },
      { id: '5', name: 'Antalya', nameAlt: 'Анталия', ...region('Antalya', 'Анталия', '6') },
      { id: '4302', name: 'Belek', nameAlt: 'Белек', ...region('Antalya', 'Анталия', '6') },
      { id: '6', name: 'Kemer', nameAlt: 'Кемер', ...region('Kemer', 'Кемер', '7') },
    ]);
  });

  it('SearchTour_MEALS (onlinest:api:searchtour:meals): meal groups', () => {
    expect(rows(MealSchema, fixture('SearchTour_MEALS'))).toEqual([
      { id: '126', name: 'AI', nameAlt: 'AI' },
      { id: '2', name: 'BB', nameAlt: 'BB' },
      { id: '3', name: 'FB', nameAlt: 'FB' },
      { id: '124', name: 'HB', nameAlt: 'HB' },
    ]);
  });

  it('SearchTour_HOTELS (onlinest:api:searchtour:hotels): empty coordinates are absent', () => {
    expect(rows(HotelSchema, fixture('SearchTour_HOTELS'))).toEqual([
      {
        id: '16531',
        name: 'Adora Golf Resort',
        nameAlt: 'Adora Golf Resort',
        townKey: '4302',
        star: '*****',
        starKey: '5',
        starGroupList: ['484'],
        latitude: 36.574455,
        longitude: 30.582117,
      },
      {
        id: '4',
        name: "C'Rystal Admiral Resort (A) Super Mega Club Beach Extra Hotel",
        nameAlt: "C'Rystal Admiral Resort (A) Super Mega Club Beach Extra Hotel",
        townKey: '5',
        star: 'HV-1',
        starKey: '6',
        starGroupList: ['14'],
      },
      {
        id: '7',
        name: 'La Perla Beldibi (Kem)',
        nameAlt: 'La Perla Beldibi (Kem)',
        townKey: '6',
        star: '****',
        starKey: '4',
        starGroupList: ['4'],
      },
      {
        id: '5',
        name: 'Lara World (Ant)',
        nameAlt: 'Lara World (Ant)',
        townKey: '5',
        star: '****',
        starKey: '4',
        starGroupList: ['4'],
      },
    ]);
  });
});

describe('samoNames: the Russian name to show and the Latin one', () => {
  it.each([
    [
      'the live form: Russian name, Latin nameAlt',
      'Бишкек',
      'BISHKEK',
      { name: 'Бишкек', latinName: 'BISHKEK' },
    ],
    [
      'the documented form: Latin name, Russian nameAlt',
      'Moscow',
      'Москва',
      { name: 'Москва', latinName: 'Moscow' },
    ],
    ['the same text in both', 'Гянджа', 'Гянджа', { name: 'Гянджа' }],
    ['the same Latin text in both', 'AMATA PATONG', 'AMATA PATONG', { name: 'AMATA PATONG' }],
    ['no nameAlt', 'Турция', undefined, { name: 'Турция' }],
    ['an empty nameAlt', 'Турция', '', { name: 'Турция' }],
    ['two Latin names', 'Turkiye', 'Turkey', { name: 'Turkiye', latinName: 'Turkey' }],
    ['two different Russian names', 'Анталия', 'Анталья', { name: 'Анталия' }],
  ])('%s', (_case, name, nameAlt, expected) => {
    expect(samoNames({ name, nameAlt })).toEqual(expected);
  });
});

describe('the departure cities and the countries are read strictly', () => {
  it.each([
    ['a negative id', { id: '-1', name: 'Москва' }],
    ['an id that is not a number', { id: 'two', name: 'Москва' }],
    ['an empty name', { id: '2', name: ' ' }],
  ])('refuses %s', (_case, item) => {
    expect(TownFromsSchema.safeParse([item]).success).toBe(false);
    expect(StatesSchema.safeParse([item]).success).toBe(false);
  });
});

describe('a SearchTour_HOTELS row', () => {
  const hotel = { id: '1', name: 'Hotel', townKey: '5' };

  it('needs only the id, the name and the resort', () => {
    expect(parse(HotelSchema, hotel)).toEqual({
      id: '1',
      name: 'Hotel',
      townKey: '5',
      starGroupList: [],
    });
  });

  it('takes the strict types of newer versions: numbers for ids and coordinates', () => {
    expect(
      parse(HotelSchema, {
        id: 1,
        name: 'Hotel',
        townKey: 5,
        starKey: 4,
        starGroupList: 4,
        latitude: 36.5,
        longitude: 30,
      }),
    ).toEqual({
      id: '1',
      name: 'Hotel',
      townKey: '5',
      starKey: '4',
      starGroupList: ['4'],
      latitude: 36.5,
      longitude: 30,
    });
  });

  it('reads null, empty and malformed optional fields as absent', () => {
    expect(
      parse(HotelSchema, {
        ...hotel,
        nameAlt: 7,
        star: '',
        starKey: '-4',
        starGroupList: null,
        latitude: '43,123',
        longitude: { degrees: 30 },
      }),
    ).toEqual({ id: '1', name: 'Hotel', townKey: '5', starGroupList: [] });
  });

  it.each([
    ['484', ['484']],
    ['4,14', ['4', '14']],
    ['4,14,', ['4', '14']],
    [' 4; 14 ', ['4', '14']],
    ['14,4,4', ['4', '14']],
    ['', []],
  ])('reads the category groups %j as %j', (list, keys) => {
    expect(parse(HotelSchema, { ...hotel, starGroupList: list }).starGroupList).toEqual(keys);
  });

  it.each([
    ['a resort that is not a number', { ...hotel, townKey: 'Belek' }, ['townKey']],
    ['a missing resort', { id: '1', name: 'Hotel' }, ['townKey']],
    ['a negative id', { ...hotel, id: -1 }, ['id']],
    ['an empty name', { ...hotel, name: ' ' }, ['name']],
  ])('refuses %s', (_case, item, where) => {
    const result = HotelSchema.safeParse(item);

    expect(result.success).toBe(false);
    expect(result.error!.issues[0]!.path).toEqual(where);
  });
});

describe('unreadableRowsAllowed', () => {
  it.each([
    [0, 1],
    [15, 1],
    [250, 2],
    [2_000, 20],
    [5_000, 50],
    [100_000, 50],
  ])('lets %d rows have %d unreadable', (rowCount, allowed) => {
    expect(unreadableRowsAllowed(rowCount)).toBe(allowed);
  });
});
