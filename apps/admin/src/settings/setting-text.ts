import {
  AI_EFFORTS,
  aiModel,
  formatPhoneNumber,
  isSettingKey,
  KGS_RATE_FRACTION_DIGITS,
  normalizePhoneNumber,
  type SettingGroup,
  type SettingInput,
  type SettingKey,
  settingDefinition,
} from '@amin/contracts';
import type { TFunction } from 'i18next';

// As many decimals as a rate may have: fewer would show a stored rate rounded.
const numberFormat = new Intl.NumberFormat('ru-RU', {
  maximumFractionDigits: KGS_RATE_FRACTION_DIGITS,
});

/** `87.45` → `87,45`, `10000` → `10 000`. */
export function formatNumber(value: number): string {
  return numberFormat.format(value);
}

/** The name of a group of settings. */
export function groupLabel(group: SettingGroup, t: TFunction): string {
  return t(`settings.groups.${group}`);
}

/** The name of a setting; the key itself for one the panel does not know (an old history row). */
export function settingLabel(key: string, t: TFunction): string {
  return isSettingKey(key) ? t(`settings.items.${key}.label`) : key;
}

/** What a setting is for, in a sentence or two. */
export function settingHint(key: SettingKey, t: TFunction): string {
  return t(`settings.items.${key}.hint`);
}

/**
 * The name of an option of a choice, for its list in the dialog: a model by its name and id, a
 * level of reasoning in words, anything else as it is.
 */
export function choiceLabel(key: SettingKey, option: string, t: TFunction): string {
  if (key === 'ai.model') {
    const model = aiModel(option);
    return model === undefined ? option : `${model.name} (${option})`;
  }
  const effort = AI_EFFORTS.find((candidate) => candidate === option);
  if (key === 'ai.effort' && effort !== undefined) return t(`settings.efforts.${effort}`);
  return option;
}

// The names of the days of the week: 2024-01-01 was a Monday, ISO day 1.
const weekdayFormat = new Intl.DateTimeFormat('ru-RU', { weekday: 'short', timeZone: 'UTC' });
const weekdayName = (day: number): string => weekdayFormat.format(Date.UTC(2024, 0, day));
const weekdayLongFormat = new Intl.DateTimeFormat('ru-RU', { weekday: 'long', timeZone: 'UTC' });

/** `1` → `понедельник`: the label of a day in the field of the hours of work. */
export function weekdayLabel(day: number): string {
  return weekdayLongFormat.format(Date.UTC(2024, 0, day));
}

/** `[1, 2, 3, 4, 5, 6]` → `пн–сб`, `[1, 3, 5]` → `пн, ср, пт`: three days in a row and more go as a range. */
export function formatWeekdays(days: readonly number[]): string {
  const runs: number[][] = [];
  for (const day of days) {
    const run = runs.at(-1);
    if (run !== undefined && run.at(-1) === day - 1) run.push(day);
    else runs.push([day]);
  }
  return runs
    .map((run) => {
      const names = run.map(weekdayName);
      return names.length > 2 ? `${names[0]}–${names.at(-1)}` : names.join(', ');
    })
    .join(', ');
}

/** True for an object (not a list, not null). */
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * A value as the section shows it: a number with its unit, the som rates of the currencies that
 * have one, the phone numbers with their plus sign, on or off, the choice itself, the days and the
 * hours of work, the texts in the order of their fields. A value of another shape (stored by an
 * older release) is shown as it is.
 */
export function formatSettingValue(input: SettingInput, value: unknown, t: TFunction): string {
  if (input.kind === 'integer' && typeof value === 'number') {
    return t(`settings.units.${input.unit}`, { value: formatNumber(value) });
  }
  if (input.kind === 'rates' && typeof value === 'object' && value !== null) {
    const rates = value as Record<string, unknown>;
    const parts = input.currencies.flatMap((currency) => {
      const rate = rates[currency];
      return typeof rate === 'number' ? [`${currency} ${formatNumber(rate)}`] : [];
    });
    if (parts.length === Object.keys(rates).length) {
      return parts.length === 0 ? t('settings.noRates') : parts.join(' · ');
    }
  }
  if (
    input.kind === 'phones' &&
    Array.isArray(value) &&
    value.every((item) => typeof item === 'string')
  ) {
    return value.length === 0 ? t('settings.noNumbers') : value.map(formatPhoneNumber).join(', ');
  }
  if (input.kind === 'switch' && typeof value === 'boolean') {
    return t(value ? 'settings.switchOn' : 'settings.switchOff');
  }
  if (input.kind === 'choice' && typeof value === 'string' && input.options.includes(value)) {
    return value;
  }
  if (input.kind === 'workHours' && isRecord(value)) {
    const { days, from, to } = value;
    if (
      Array.isArray(days) &&
      days.every((day): day is number => typeof day === 'number') &&
      typeof from === 'string' &&
      typeof to === 'string'
    ) {
      return `${formatWeekdays(days)}, ${from}–${to}`;
    }
  }
  if (input.kind === 'texts' && isRecord(value)) {
    const texts = input.fields.map((field) => value[field]);
    // An empty field (the agency's details not given yet) shows as a dash.
    if (texts.every((text): text is string => typeof text === 'string')) {
      return texts.map((text) => (text.trim() === '' ? '—' : text)).join(' · ');
    }
  }
  return JSON.stringify(value);
}

/**
 * A value of the history: null is "no stored value", the default; a key the panel no longer knows
 * shows its value as it is.
 */
export function formatHistoryValue(key: string, value: unknown, t: TFunction): string {
  if (value === null) return t('settings.history.default');
  if (!isSettingKey(key)) return JSON.stringify(value);
  return formatSettingValue(settingDefinition(key).input, value, t);
}

/**
 * The numbers of a list typed one per line, in the stored form, each once, in the order typed;
 * empty lines are skipped. The first line that is not a number is returned instead, with its
 * number from 1, for the message.
 */
export function readPhoneLines(
  text: string,
): { numbers: string[] } | { line: number; text: string } {
  const numbers: string[] = [];
  const lines = text.split('\n');
  for (const [index, line] of lines.entries()) {
    if (line.trim() === '') continue;
    const number = normalizePhoneNumber(line);
    if (number === undefined) return { line: index + 1, text: line.trim() };
    if (!numbers.includes(number)) numbers.push(number);
  }
  return { numbers };
}
