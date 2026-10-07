import { describe, expect, it } from 'vitest';
import * as z from 'zod';
import {
  samoBoolean,
  samoDate,
  samoDecimal,
  samoInteger,
  samoList,
  samoOptional,
  samoOptionalBoolean,
} from './samo-codecs.js';

/**
 * Values below are taken from the examples of the SAMO documentation
 * (docs/discovery/samples/samo-docs/); the file each comes from is named in the test.
 */
describe('samoBoolean', () => {
  it('reads the older JSON form: "1" is yes, "" is no (SearchTour_PRICES, release 2025.09 "before")', () => {
    const before = { momentConfirm: '1', stats: '1', stopSale: '', stopSpog: '1', bron: '' };

    expect(z.record(z.string(), samoBoolean).parse(before)).toEqual({
      momentConfirm: true,
      stats: true,
      stopSale: false,
      stopSpog: true,
      bron: false,
    });
  });

  it('reads true/false (SearchTour_PRICES, release 2025.09 "after"; SearchTour_ALL, 2025.11)', () => {
    expect(samoBoolean.parse(true)).toBe(true);
    expect(samoBoolean.parse(false)).toBe(false);
  });

  it('reads 1/0 as numbers and "0" as a string (the XML form, carried over to JSON)', () => {
    expect(samoBoolean.parse(1)).toBe(true);
    expect(samoBoolean.parse(0)).toBe(false);
    expect(samoBoolean.parse('0')).toBe(false);
  });

  it.each([2, '2', 'true', 'yes', null, undefined, {}])('rejects %j', (value) => {
    expect(samoBoolean.safeParse(value).success).toBe(false);
  });

  it('encodes a flag for a request as 1 or 0 (FREIGHT=1)', () => {
    expect(z.encode(samoBoolean, true)).toBe(1);
    expect(z.encode(samoBoolean, false)).toBe(0);
  });
});

describe('samoOptionalBoolean', () => {
  it('reads an absent or null flag as undefined and still reads "" as no', () => {
    const schema = z.object({ selected: samoOptionalBoolean });

    expect(schema.parse({})).toEqual({ selected: undefined });
    expect(schema.parse({ selected: null })).toEqual({ selected: undefined });
    expect(schema.parse({ selected: '' })).toEqual({ selected: false });
    expect(schema.parse({ selected: '1' })).toEqual({ selected: true });
  });
});

describe('samoInteger', () => {
  it('reads a string of digits (SearchTour_TOWNFROMS: "id":"2") and a number (PRICES_COMPACT: "hotelKey": 30542)', () => {
    expect(samoInteger.parse('2')).toBe(2);
    expect(samoInteger.parse('1895')).toBe(1895);
    expect(samoInteger.parse(30542)).toBe(30542);
    expect(samoInteger.parse('-1')).toBe(-1);
  });

  it.each(['', ' 2', '2.5', 2.5, '1e3', '0x10', '9007199254740993', Number.NaN, null, true])(
    'rejects %j',
    (value) => {
      expect(samoInteger.safeParse(value).success).toBe(false);
    },
  );
});

describe('samoDecimal', () => {
  it('reads a number (PRICES_COMPACT: "price": 2753.72) and a numeric string (PRICES: externalCancelPenalty "800")', () => {
    expect(samoDecimal.parse(2753.72)).toBe(2753.72);
    expect(samoDecimal.parse('800')).toBe(800);
    expect(samoDecimal.parse('601.50')).toBe(601.5);
    expect(samoDecimal.parse(0)).toBe(0);
  });

  it.each(['', '18030 RUB', '601,50', '.5', '1e3', Number.POSITIVE_INFINITY, null])(
    'rejects %j',
    (value) => {
      expect(samoDecimal.safeParse(value).success).toBe(false);
    },
  );
});

describe('samoDate', () => {
  it('reads YYYYMMDD as an ISO date (PRICES_COMPACT: "checkIn": "20260417")', () => {
    expect(samoDate.parse('20260417')).toBe('2026-04-17');
    expect(samoDate.parse('20140215')).toBe('2014-02-15');
  });

  it('knows the calendar: 29 February only in a leap year', () => {
    expect(samoDate.parse('20280229')).toBe('2028-02-29');
    expect(samoDate.safeParse('20260229').success).toBe(false);
  });

  it.each(['20260230', '20261301', '20260400', '20260431', '2026-04-17', '260417', '', 20260417])(
    'rejects %j',
    (value) => {
      expect(samoDate.safeParse(value).success).toBe(false);
    },
  );

  it('encodes an ISO date for a request (CHECKIN_BEG=20140214)', () => {
    expect(z.encode(samoDate, '2014-02-14')).toBe('20140214');
  });

  it('refuses to encode a date that is not in the calendar', () => {
    expect(() => z.encode(samoDate, '2026-02-30')).toThrow();
  });
});

describe('samoOptional', () => {
  it('reads absent, null and an empty string as undefined (<latitude></latitude>)', () => {
    const schema = z.object({ latitude: samoOptional(samoDecimal) });

    expect(schema.parse({})).toEqual({ latitude: undefined });
    expect(schema.parse({ latitude: null })).toEqual({ latitude: undefined });
    expect(schema.parse({ latitude: '' })).toEqual({ latitude: undefined });
    expect(schema.parse({ latitude: '42.87' })).toEqual({ latitude: 42.87 });
  });

  it('still rejects a value of the wrong form', () => {
    expect(samoOptional(samoDate).safeParse('2026-04-17').success).toBe(false);
  });
});

describe('samoList', () => {
  it('reads the documented JSON list: an array right under the method name (SearchTour_TOWNFROMS)', () => {
    const answer = {
      SearchTour_TOWNFROMS: [
        { id: '2', name: 'Moscow', nameAlt: 'Москва', stateKey: '1895', selected: '1' },
        {
          id: '16',
          name: 'St. Peterburg',
          nameAlt: 'Санкт-Петербург',
          stateKey: '1867',
          selected: '',
        },
      ],
    };
    const item = z.object({ id: samoInteger, name: z.string(), selected: samoOptionalBoolean });

    expect(samoList(item).parse(answer.SearchTour_TOWNFROMS)).toEqual([
      { id: 2, name: 'Moscow', selected: true },
      { id: 16, name: 'St. Peterburg', selected: false },
    ]);
  });

  it('names the path of a bad element', () => {
    const result = samoList(z.object({ id: samoInteger })).safeParse([{ id: '2' }, { id: 'x' }]);

    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual([1, 'id']);
  });

  it('rejects the XML-style wrapper, which no JSON example shows', () => {
    expect(samoList(z.object({ id: samoInteger })).safeParse({ items: [] }).success).toBe(false);
  });
});
