import { type SettingKey, type SettingValue, settingDefinition } from '@amin/contracts';
import { eq } from 'drizzle-orm';
import type { Db, Tx } from '../db/client.js';
import { settings } from '../db/schema.js';

/**
 * The value in force of one setting as the database has it now — the stored one, or the default
 * (a stored one that no longer passes its schema gives the default, as SettingsService does) —
 * read through `executor`, the caller's transaction, never the cache of SettingsService: for a
 * switch that must act at once in code that has no SettingsService (stage 10, part 85: «AI
 * отвечает в Instagram», read by the store of messages, the turn, the modes and message.send).
 */
export async function storedSetting<K extends SettingKey>(
  executor: Db | Tx,
  key: K,
): Promise<SettingValue<K>> {
  const [row] = await executor
    .select({ value: settings.value })
    .from(settings)
    .where(eq(settings.key, key));
  const definition = settingDefinition(key);
  const parsed = row === undefined ? undefined : definition.schema.safeParse(row.value);
  return (parsed?.success === true ? parsed.data : definition.default) as SettingValue<K>;
}
