import { type SettingKey, type SettingValue, settingDefinition } from '@amin/contracts';
import type { SettingsService } from './settings.service.js';

/**
 * A value of the setting `key` as its schema reads it; a value not of its form (a stub of a test, a
 * value an older release stored) — its default (stage 10, part 11: the numbers and the texts the
 * code had are read so, and a wrong one never reaches the search or the AI).
 */
export function valueOr<K extends SettingKey>(key: K, value: unknown): SettingValue<K> {
  const setting = settingDefinition(key);
  const parsed = setting.schema.safeParse(value);
  return (parsed.success ? parsed.data : setting.default) as SettingValue<K>;
}

/** The value of the setting `key` now (SettingsService), or its default (valueOr). */
export async function settingOf<K extends SettingKey>(
  settings: Pick<SettingsService, 'get'>,
  key: K,
): Promise<SettingValue<K>> {
  return valueOr(key, await settings.get(key));
}
