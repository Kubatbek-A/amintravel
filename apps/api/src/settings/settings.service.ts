import {
  isSettingKey,
  type SettingKey,
  type SettingValue,
  settingDefinition,
  SETTINGS,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { Db, Tx } from '../db/client.js';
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
  /** `executor`: the transaction to read in; omitted, the source's own connections. */
  load(executor?: Db | Tx): Promise<StoredSetting[]>;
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
  /** How many reads started, and which of them gave the values kept (the latest one so far). */
  #started = 0;
  #kept = 0;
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
      const reading = (this.#reading ??= this.#read().finally(() => {
        if (this.#reading === reading) this.#reading = undefined;
      }));
      const tooOld = this.#loadedAt === undefined || now - this.#loadedAt >= 2 * SETTINGS_CACHE_MS;
      if (tooOld) await reading;
    }
    return this.#valueOf(key);
  }

  /**
   * The value stored now, read from the database for this call — never one from the cache: for a
   * setting whose old value must not be used a moment longer than it is stored (the allow-list of
   * WhatsApp: a number taken off it gets nothing more). The cache takes what was read. A database
   * that cannot be read is an error here, not the values read before: the caller fails closed.
   *
   * `executor`: a caller inside a transaction reads through it (stage 3, part 6). Otherwise the read
   * would wait for a second connection of the pool while the transaction holds one — with a small
   * pool and several such callers at once, for ever. What is read through a transaction is not
   * kept: the transaction may still roll back.
   */
  async current<K extends SettingKey>(key: K, executor?: Db | Tx): Promise<SettingValue<K>> {
    const values =
      executor === undefined ? await this.#load() : this.#check(await this.source.load(executor));
    return (values.has(key) ? values.get(key) : SETTINGS[key].default) as SettingValue<K>;
  }

  /**
   * Forgets what was read: the next `get` waits for a new read, started after this call (a read
   * already under way may have missed the change). Called after this process changed a setting
   * (the «Настройки» section), so the change applies here at once and not within the cache period.
   * Another process sees it within its own period, or at once through `current`.
   */
  invalidate(): void {
    // A read already under way, even one that ends before the next `get`, is never kept.
    this.#kept = this.#started;
    this.#loadedAt = undefined;
    this.#readAt = undefined;
    this.#reading = undefined;
  }

  #valueOf<K extends SettingKey>(key: K): SettingValue<K> {
    const value = this.#values.has(key) ? this.#values.get(key) : SETTINGS[key].default;
    return value as SettingValue<K>;
  }

  /**
   * Reads the stored values and keeps them, unless a read started later was kept first: a slow
   * read never puts older values back. Throws when the database cannot be read.
   */
  async #load(): Promise<ReadonlyMap<SettingKey, unknown>> {
    const startedAt = performance.now();
    const sequence = ++this.#started;
    const values = this.#check(await this.source.load());
    if (sequence > this.#kept) {
      this.#kept = sequence;
      this.#values = values;
      this.#loadedAt = startedAt;
      this.#readAt = startedAt;
    }
    return values;
  }

  async #read(): Promise<void> {
    const startedAt = performance.now();
    try {
      await this.#load();
    } catch (error) {
      this.logger.warn(
        { err: error },
        'settings could not be read; the values read before stay in force',
      );
      // Counted from the start of the read after a failure too: a database that is down is asked
      // again in a cache period, not on every call.
      this.#readAt = startedAt;
    }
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
