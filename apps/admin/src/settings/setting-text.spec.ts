import { SETTING_GROUPS, SETTING_KEYS, SETTING_UNITS, SETTINGS } from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { createI18n } from '../i18n/i18n.js';
import {
  formatHistoryValue,
  formatSettingValue,
  readPhoneLines,
  settingLabel,
} from './setting-text.js';

const i18n = createI18n();
const t = i18n.t;

describe('the texts of the settings', () => {
  it.each(SETTING_KEYS)('has a label and a hint for %s', (key) => {
    expect(i18n.exists(`settings.items.${key}.label`)).toBe(true);
    expect(i18n.exists(`settings.items.${key}.hint`)).toBe(true);
  });

  it('names every group and every unit', () => {
    for (const group of SETTING_GROUPS) expect(i18n.exists(`settings.groups.${group}`)).toBe(true);
    for (const unit of SETTING_UNITS) expect(i18n.exists(`settings.units.${unit}`)).toBe(true);
  });

  it('names a setting the panel does not know by its key', () => {
    expect(settingLabel('search.supplierTimeoutSeconds', t)).toBe('Время на запрос к поставщику');
    expect(settingLabel('search.removedLongAgo', t)).toBe('search.removedLongAgo');
  });

  it('shows a number with its unit', () => {
    expect(formatSettingValue(SETTINGS['search.supplierTimeoutSeconds'].input, 15, t)).toBe('15 с');
    expect(formatSettingValue(SETTINGS['search.cacheMinutes'].input, 5, t)).toBe('5 мин');
    expect(formatSettingValue(SETTINGS['search.supplierMaxResponseMebibytes'].input, 32, t)).toBe(
      '32 МиБ',
    );
    expect(formatSettingValue(SETTINGS['search.supplierConcurrency'].input, 2, t)).toBe('2');
  });

  it('shows the som rates in the order of the currencies, or that there are none', () => {
    const { input } = SETTINGS['business.kgsRates'];

    expect(formatSettingValue(input, { KZT: 0.1727, USD: 87.45 }, t)).toBe(
      'USD 87,45 · KZT 0,1727',
    );
    expect(formatSettingValue(input, {}, t)).toBe('не задан');
  });

  it('shows the allowed numbers with their plus sign, or that there are none', () => {
    const { input } = SETTINGS['whatsapp.allowedNumbers'];

    expect(formatSettingValue(input, ['996555123456', '77012345678'], t)).toBe(
      '+996555123456, +77012345678',
    );
    expect(formatSettingValue(input, [], t)).toBe('нет — ни один чат не обрабатывается');
    expect(formatSettingValue(input, [996555123456], t)).toBe('[996555123456]');
  });

  it('reads the numbers typed one per line, each once, skipping empty lines', () => {
    expect(readPhoneLines('+996 555 123 456\n\n  +7 (701) 234-56-78 \n996555123456\n')).toEqual({
      numbers: ['996555123456', '77012345678'],
    });
    expect(readPhoneLines('')).toEqual({ numbers: [] });
  });

  it('names the first line that is not a number', () => {
    expect(readPhoneLines('+996555123456\n\n0555 123 456\nabc')).toEqual({
      line: 3,
      text: '0555 123 456',
    });
  });

  it('shows a value of another shape as it is', () => {
    expect(formatSettingValue(SETTINGS['search.cacheMinutes'].input, 'soon', t)).toBe('"soon"');
    expect(formatSettingValue(SETTINGS['business.kgsRates'].input, { GBP: 110 }, t)).toBe(
      '{"GBP":110}',
    );
  });

  it('shows the values of the history, the default as such', () => {
    expect(formatHistoryValue('search.cacheMinutes', null, t)).toBe('по умолчанию');
    expect(formatHistoryValue('search.cacheMinutes', 10, t)).toBe('10 мин');
    expect(formatHistoryValue('search.removedLongAgo', 3, t)).toBe('3');
  });
});
