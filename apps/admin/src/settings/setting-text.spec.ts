import {
  AI_EFFORTS,
  SETTING_GROUPS,
  SETTING_KEYS,
  SETTING_UNITS,
  SETTINGS,
  WEEKDAYS,
} from '@amin/contracts';
import { describe, expect, it } from 'vitest';
import { createI18n } from '../i18n/i18n.js';
import {
  choiceLabel,
  formatHistoryValue,
  formatSettingValue,
  formatWeekdays,
  readPhoneLines,
  settingLabel,
  weekdayLabel,
} from './setting-text.js';

const i18n = createI18n();
const t = i18n.t;

describe('the texts of the settings', () => {
  it.each(SETTING_KEYS)('has a label and a hint for %s', (key) => {
    expect(i18n.exists(`settings.items.${key}.label`)).toBe(true);
    expect(i18n.exists(`settings.items.${key}.hint`)).toBe(true);
  });

  it('says the pace is of every channel, and the photos go to any channel (stage 9, part 3)', () => {
    for (const key of [
      'whatsapp.sendsPerMinute',
      'whatsapp.sendsPerContactHour',
      'whatsapp.pauseSeconds',
      'whatsapp.pauseJitterSeconds',
      'whatsapp.typingMinSeconds',
      'whatsapp.typingMaxSeconds',
    ] as const) {
      expect([key, t(`settings.items.${key}.hint`)]).toEqual([
        key,
        expect.stringContaining('действует на все каналы'),
      ]);
    }
    expect(t('settings.items.hotels.sendPhotos.hint')).not.toContain('WhatsApp');
    expect(t('settings.items.business.replyPromise.hint')).toContain('после 10:00');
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

  it('shows the settings of the AI: on or off, the choice, the dollars', () => {
    expect(formatSettingValue(SETTINGS['ai.enabled'].input, false, t)).toBe('выключено');
    expect(formatSettingValue(SETTINGS['ai.enabled'].input, true, t)).toBe('включено');
    expect(formatSettingValue(SETTINGS['ai.model'].input, 'gpt-6-luna', t)).toBe('gpt-6-luna');
    expect(formatSettingValue(SETTINGS['ai.model'].input, 'claude-haiku-4-5', t)).toBe(
      '"claude-haiku-4-5"',
    );
    expect(formatSettingValue(SETTINGS['ai.dailyBudgetUsd'].input, 5, t)).toBe('5 $');
  });

  it('shows the days of work, those in a row as a range, and the hours', () => {
    const { input, default: hours } = SETTINGS['business.workHours'];

    expect(formatSettingValue(input, hours, t)).toBe('пн–сб, 10:00–18:00');
    expect(formatWeekdays([1, 3, 5])).toBe('пн, ср, пт');
    expect(formatWeekdays([1, 2, 4, 5, 6, 7])).toBe('пн, вт, чт–вс');
    expect(formatSettingValue(input, { days: ['пн'], from: '09:00', to: '18:00' }, t)).toBe(
      '{"days":["пн"],"from":"09:00","to":"18:00"}',
    );
  });

  it('shows the texts of the reply promise in the order of their fields', () => {
    const { input } = SETTINGS['business.replyPromise'];

    expect(formatSettingValue(input, { offHours: 'Утром.', workHours: 'За час.' }, t)).toBe(
      'За час. · Утром.',
    );
    expect(formatSettingValue(input, { workHours: 'За час.' }, t)).toBe('{"workHours":"За час."}');
  });

  it('names the options of a choice: a model by its name, a level of reasoning in words', () => {
    expect(choiceLabel('ai.model', 'gpt-6-luna', t)).toBe('GPT-6 Luna (gpt-6-luna)');
    expect(choiceLabel('ai.model', 'gpt-0', t)).toBe('gpt-0');
    expect(choiceLabel('ai.effort', 'low', t)).toBe('низкий');
    for (const effort of AI_EFFORTS) expect(i18n.exists(`settings.efforts.${effort}`)).toBe(true);
  });

  it('names every day of the week in full', () => {
    expect(WEEKDAYS.map(weekdayLabel)).toEqual([
      'понедельник',
      'вторник',
      'среда',
      'четверг',
      'пятница',
      'суббота',
      'воскресенье',
    ]);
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
