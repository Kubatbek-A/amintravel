import { describe, expect, it } from 'vitest';
import {
  isSettingKey,
  KGS_RATE_CURRENCIES,
  SETTING_GROUPS,
  SETTING_KEYS,
  SETTINGS,
  settingDefinition,
} from './settings.js';

describe('the settings registry', () => {
  it('starts from the values of the stage plan', () => {
    expect(
      Object.fromEntries(SETTING_KEYS.map((key) => [key, settingDefinition(key).default])),
    ).toEqual({
      'search.supplierTimeoutSeconds': 15,
      'search.supplierConcurrency': 2,
      'search.supplierMaxResponseMebibytes': 32,
      'search.maxRequestsPerSearch': 6,
      'search.cacheMinutes': 5,
      'search.offersForAi': 8,
      'business.kgsRates': {},
    });
    expect(Object.isFrozen(SETTING_KEYS)).toBe(true);
  });

  it.each(SETTING_KEYS)('names %s after its group and accepts its own default', (key) => {
    const definition = settingDefinition(key);

    expect(key.startsWith(`${definition.group}.`)).toBe(true);
    expect(definition.schema.safeParse(definition.default)).toEqual({
      success: true,
      data: definition.default,
    });
  });

  it('has a setting in every group, and lists the groups in the order of the section', () => {
    expect(SETTING_GROUPS).toEqual(['search', 'business']);
    for (const group of SETTING_GROUPS) {
      expect(SETTING_KEYS.some((key) => SETTINGS[key].group === group)).toBe(true);
    }
  });

  it('pins the input of every setting, and its schema takes exactly that range', () => {
    // The ranges reach the live suppliers: changing one is a decision, not an edit in passing.
    expect(Object.fromEntries(SETTING_KEYS.map((key) => [key, SETTINGS[key].input]))).toEqual({
      'search.supplierTimeoutSeconds': { kind: 'integer', min: 3, max: 120, unit: 'seconds' },
      'search.supplierConcurrency': { kind: 'integer', min: 1, max: 10, unit: 'count' },
      'search.supplierMaxResponseMebibytes': {
        kind: 'integer',
        min: 1,
        max: 256,
        unit: 'mebibytes',
      },
      'search.maxRequestsPerSearch': { kind: 'integer', min: 1, max: 30, unit: 'count' },
      'search.cacheMinutes': { kind: 'integer', min: 0, max: 60, unit: 'minutes' },
      'search.offersForAi': { kind: 'integer', min: 1, max: 20, unit: 'count' },
      'business.kgsRates': {
        kind: 'rates',
        currencies: [...KGS_RATE_CURRENCIES],
        min: 0.0001,
        max: 10_000,
        fractionDigits: 4,
      },
    });

    for (const key of SETTING_KEYS) {
      const { schema, input } = settingDefinition(key);
      // The value the schema sees: a number, or a map of one rate for every currency.
      const value = (n: number) =>
        input.kind === 'integer'
          ? n
          : Object.fromEntries(input.currencies.map((currency) => [currency, n]));
      const step = input.kind === 'integer' ? 1 : 10 ** -input.fractionDigits;
      const accepts = (n: number) => schema.safeParse(value(n)).success;

      expect(input.min, key).toBeLessThanOrEqual(input.max);
      expect([accepts(input.min), accepts(input.max)], key).toEqual([true, true]);
      expect([accepts(input.min - step), accepts(input.max + step)], key).toEqual([false, false]);
      // Nothing finer than the step the input offers.
      expect(accepts(input.min + step / 2), key).toBe(false);
    }
  });

  it('gives an integer setting the range of its schema as its input', () => {
    const { schema, input } = SETTINGS['search.supplierTimeoutSeconds'];

    expect(input).toEqual({ kind: 'integer', min: 3, max: 120, unit: 'seconds' });
    expect(schema.safeParse(3).success).toBe(true);
    expect(schema.safeParse(120).success).toBe(true);
  });

  it.each([
    ['below the range', 2],
    ['above the range', 121],
    ['a fraction', 15.5],
    ['a string', '15'],
    ['null', null],
    ['nothing', undefined],
  ])('refuses %s for an integer setting', (_name, value) => {
    expect(SETTINGS['search.supplierTimeoutSeconds'].schema.safeParse(value).success).toBe(false);
  });

  it('allows switching the search cache off, and nothing below that', () => {
    const { schema } = SETTINGS['search.cacheMinutes'];

    expect(schema.safeParse(0).success).toBe(true);
    expect(schema.safeParse(-1).success).toBe(false);
  });

  it('takes som rates for some or all of the currencies, with up to four decimals', () => {
    const { schema, input } = SETTINGS['business.kgsRates'];

    expect(input).toEqual({
      kind: 'rates',
      currencies: [...KGS_RATE_CURRENCIES],
      min: 0.0001,
      max: 10_000,
      fractionDigits: 4,
    });
    expect(schema.parse({ USD: 87.45, KZT: 0.1727 })).toEqual({ USD: 87.45, KZT: 0.1727 });
    expect(schema.parse({ USD: 87.45, EUR: 101.2, RUB: 1.08, KZT: 0.1727 })).toEqual({
      USD: 87.45,
      EUR: 101.2,
      RUB: 1.08,
      KZT: 0.1727,
    });
    expect(schema.parse({ EUR: 10_000, RUB: 0.0001 })).toEqual({ EUR: 10_000, RUB: 0.0001 });
    expect(Object.isFrozen(SETTINGS['business.kgsRates'].default)).toBe(true);
  });

  it.each([
    ['a currency outside the list', { USD: 87.45, GBP: 110 }],
    ['a lower-case code', { usd: 87.45 }],
    ['zero', { USD: 0 }],
    ['a negative rate', { USD: -1 }],
    ['a rate over the cap', { USD: 10_000.01 }],
    ['five decimals', { KZT: 0.17271 }],
    ['a rate as a string', { USD: '87.45' }],
    ['a list instead of a map', [87.45]],
    ['null', null],
  ])('refuses som rates with %s', (_name, value) => {
    expect(SETTINGS['business.kgsRates'].schema.safeParse(value).success).toBe(false);
  });

  it.each([
    ['search.supplierTimeoutSeconds', true],
    ['business.kgsRates', true],
    ['search', false],
    ['search.unknown', false],
    ['toString', false],
    ['__proto__', false],
    ['constructor', false],
  ])('knows whether %s is a setting', (key, known) => {
    expect(isSettingKey(key)).toBe(known);
  });
});
