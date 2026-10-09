import {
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
 * A value as the section shows it: a number with its unit, the som rates of the currencies that
 * have one, the phone numbers with their plus sign. A value of another shape (stored by an older
 * release) is shown as it is.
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
