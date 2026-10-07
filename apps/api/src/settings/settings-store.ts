import { isDeepStrictEqual } from 'node:util';
import { Inject, Injectable } from '@nestjs/common';
import { desc, eq, lt, sql } from 'drizzle-orm';
import type pg from 'pg';
import { type Db, type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import { managers, settings, settingsHistory } from '../db/schema.js';
import {
  ActorNotAdminError,
  MANAGER_ACCESS_LOCK_SQL,
} from '../managers/manager-accounts.service.js';

/** A stored value, as the database has it: not yet checked against the setting's schema. */
export interface StoredSetting {
  key: string;
  value: unknown;
}

/** A stored value with when and by whom it was stored: what the «Настройки» section shows. */
export interface StoredSettingDetail extends StoredSetting {
  updatedAt: Date;
  /** The administrator's name; null for a row written outside the admin panel. */
  updatedByName: string | null;
}

/** A change to store: a new value for `key`, or none (`value` undefined) — back to the default. */
export interface SettingChange {
  key: string;
  /** The checked value to store; undefined removes the stored value. */
  value: unknown;
  /** The setting's default: storing it where nothing is stored changes nothing. */
  defaultValue: unknown;
}

/** One change of the history. */
export interface SettingsHistoryEntry {
  id: string;
  key: string;
  /** The stored value before; null: none, the default was in force. */
  oldValue: unknown;
  /** The stored value after; null: removed, the default is in force. */
  newValue: unknown;
  /** The administrator's name; null when the change was not made in the admin panel. */
  managerName: string | null;
  createdAt: Date;
}

export interface SettingsHistoryPage {
  /** Newest first. */
  entries: SettingsHistoryEntry[];
  /** Pass as `before` for the next, older page; null when there is none. */
  nextBefore: string | null;
}

/**
 * The `settings` and `settings_history` tables. Every write is one short transaction under the
 * access lock of the «Менеджеры» section (MANAGER_ACCESS_LOCK_SQL): the administrator is checked
 * again under it (one demoted or switched off a moment ago changes nothing), and two changes of
 * settings, of the same key or not, are written one after the other — so the old value of each
 * history row is exactly what the change before it stored, and no change is lost. Changes of
 * settings are rare: one lock for them and for the accounts costs nothing and cannot deadlock.
 */
@Injectable()
export class SettingsStore {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
  ) {}

  /** Every stored value. A few dozen rows at most: read whole. */
  async load(): Promise<StoredSetting[]> {
    return this.db.select({ key: settings.key, value: settings.value }).from(settings);
  }

  /** Every stored value with when and by whom it was stored. */
  async loadDetailed(): Promise<StoredSettingDetail[]> {
    return this.db
      .select({
        key: settings.key,
        value: settings.value,
        updatedAt: settings.updatedAt,
        updatedByName: managers.name,
      })
      .from(settings)
      .leftJoin(managers, eq(managers.id, settings.updatedBy));
  }

  /** The stored value of one key with when and by whom it was stored; undefined when none. */
  async findDetailed(key: string): Promise<StoredSettingDetail | undefined> {
    const [row] = await this.db
      .select({
        key: settings.key,
        value: settings.value,
        updatedAt: settings.updatedAt,
        updatedByName: managers.name,
      })
      .from(settings)
      .leftJoin(managers, eq(managers.id, settings.updatedBy))
      .where(eq(settings.key, key))
      .limit(1);
    return row;
  }

  /**
   * Stores the change made by the administrator `actorId` and records it in the history, both or
   * neither. Returns false, writing nothing, when the value in force stays the same: the same
   * value again, the default where nothing is stored, a reset where nothing is stored. Throws
   * ActorNotAdminError when the actor is no longer an active administrator.
   */
  async write(actorId: string, change: SettingChange): Promise<boolean> {
    return withTransaction(this.pool, async (tx) => {
      await tx.execute(sql.raw(MANAGER_ACCESS_LOCK_SQL));
      await this.#checkActor(tx, actorId);
      const [current] = await tx
        .select({ value: settings.value })
        .from(settings)
        .where(eq(settings.key, change.key));
      const unchanged =
        change.value === undefined
          ? current === undefined
          : isDeepStrictEqual(
              current === undefined ? change.defaultValue : current.value,
              change.value,
            );
      if (unchanged) return false;
      if (change.value === undefined) {
        await tx.delete(settings).where(eq(settings.key, change.key));
      } else {
        await tx
          .insert(settings)
          .values({ key: change.key, value: change.value, updatedBy: actorId })
          .onConflictDoUpdate({
            target: settings.key,
            set: { value: change.value, updatedBy: actorId },
          });
      }
      await tx.insert(settingsHistory).values({
        key: change.key,
        oldValue: current?.value ?? null,
        newValue: change.value ?? null,
        managerId: actorId,
      });
      return true;
    });
  }

  /** A page of the history, newest first: `limit` changes older than the change `before`. */
  async history(options: { before?: string; limit: number }): Promise<SettingsHistoryPage> {
    const rows = await this.db
      .select({
        id: settingsHistory.id,
        key: settingsHistory.key,
        oldValue: settingsHistory.oldValue,
        newValue: settingsHistory.newValue,
        managerName: managers.name,
        createdAt: settingsHistory.createdAt,
      })
      .from(settingsHistory)
      .leftJoin(managers, eq(managers.id, settingsHistory.managerId))
      .where(options.before === undefined ? undefined : lt(settingsHistory.id, options.before))
      .orderBy(desc(settingsHistory.id))
      // One more than asked: whether an older page exists, without counting the table.
      .limit(options.limit + 1);
    const entries = rows.slice(0, options.limit);
    return {
      entries,
      nextBefore: rows.length > options.limit ? entries.at(-1)!.id : null,
    };
  }

  /** The actor, read again under the lock: still an active administrator, or the write stops. */
  async #checkActor(tx: Tx, actorId: string): Promise<void> {
    const [actor] = await tx
      .select({ role: managers.role, active: managers.active })
      .from(managers)
      .where(eq(managers.id, actorId));
    if (actor?.role !== 'admin' || !actor.active) throw new ActorNotAdminError();
  }
}
