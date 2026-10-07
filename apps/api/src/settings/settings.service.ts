import {
  isSettingKey,
  type SettingKey,
  type SettingValue,
  settingDefinition,
  SETTINGS,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import { SettingsStore, type StoredSetting } from './settings-store.js';

/**
 * How long a process reuses what it read without asking the database again (spec: up to 30
 * seconds). Values up to twice as old are still given at once while the next read runs in the
 * background; older ones make the caller wait for that read. So a change an administrator makes
 * reaches every call, in web and worker, made a minute or later after it.
 */
export const SETTINGS_CACHE_MS = 30_000;

/** Where SettingsService reads the stored values: SettingsStore, or a test's stand-in. */
export interface SettingsSource {
  load(): Promise<StoredSetting[]>;
}

/** Where SettingsService writes its lines. PinoLogger fits it. */
export interface SettingsLogger {
  warn(fields: Record<string, unknown>, message: string): void;
}

/**
 * The settings as the code uses them: `await settings.get('search.supplierConcurrency')` gives the
 * value in force — the stored one, or the default. One process reads the stored values at most once
 * per SETTINGS_CACHE_MS, all of them in one query. When the period is over, a call gets the values
 * read before at once and starts the next read in the background, as long as those values are less
 * than two periods old (a supplier request does not wait on a slow database); before the first
 * successful read, and after a quiet spell longer than that, callers wait — all for the same read —
 * so nobody gets a value an administrator replaced long ago. A read never fails: a stored value
 * that no longer passes its schema (the code changed under it) gives the default and is logged once
 * while it stays stored; a database that cannot be read leaves the values read before in force (the
 * defaults, before the first read) until the next attempt, one cache period later. Values are
 * frozen: every caller gets the same object.
 */
@Injectable()
export class SettingsService {
  /** The stored values that passed their schemas, as the schemas give them. */
  #values: ReadonlyMap<SettingKey, unknown> = new Map();
  /** When the values in #values were read (performance.now()); undefined: no read succeeded yet. */
  #loadedAt: number | undefined;
  /** When the database was last asked (performance.now()), with success or not; undefined: never. */
  #readAt: number | undefined;
  #reading: Promise<void> | undefined;
  /** The stored values reported as not passing their schema (key and value), while stored. */
  #reported = new Set<string>();

  constructor(
    @Inject(SettingsStore) private readonly source: SettingsSource,
    @InjectPinoLogger(SettingsService.name) private readonly logger: SettingsLogger,
  ) {}

  /** The value in force for `key`. */
  async get<K extends SettingKey>(key: K): Promise<SettingValue<K>> {
    const now = performance.now();
    if (this.#readAt === undefined || now - this.#readAt >= SETTINGS_CACHE_MS) {
      this.#reading ??= this.#read().finally(() => {
        this.#reading = undefined;
      });
      const tooOld = this.#loadedAt === undefined || now - this.#loadedAt >= 2 * SETTINGS_CACHE_MS;
      if (tooOld) await this.#reading;
    }
    const value = this.#values.has(key) ? this.#values.get(key) : SETTINGS[key].default;
    return value as SettingValue<K>;
  }

  async #read(): Promise<void> {
    const startedAt = performance.now();
    try {
      this.#values = this.#check(await this.source.load());
      this.#loadedAt = startedAt;
    } catch (error) {
      this.logger.warn(
        { err: error },
        'settings could not be read; the values read before stay in force',
      );
    }
    // Counted from the start of the read, and after a failure too: a database that is down is
    // asked again in a cache period, not on every call.
    this.#readAt = startedAt;
  }

  /** The stored values that pass their schemas; a key the code does not know is left out. */
  #check(rows: StoredSetting[]): Map<SettingKey, unknown> {
    const values = new Map<SettingKey, unknown>();
    const reported = new Set<string>();
    for (const row of rows) {
      if (!isSettingKey(row.key)) continue;
      const parsed = settingDefinition(row.key).schema.safeParse(row.value);
      if (parsed.success) {
        values.set(row.key, Object.freeze(parsed.data));
        continue;
      }
      const id = `${row.key}\n${JSON.stringify(row.value)}`;
      reported.add(id);
      if (this.#reported.has(id)) continue;
      const [issue] = parsed.error.issues;
      this.logger.warn(
        { key: row.key, path: issue?.path.map(String) ?? [], problem: issue?.code },
        'stored setting ignored: it does not pass its schema, the default is in force',
      );
    }
    // A value fixed and stored again later is reported again.
    this.#reported = reported;
    return values;
  }
}
