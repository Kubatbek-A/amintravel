import { randomBytes } from 'node:crypto';
import { asc, eq, inArray, like, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { type Manager, managers, settings, settingsHistory } from '../src/db/schema.js';
import { ActorNotAdminError } from '../src/managers/manager-accounts.service.js';
import { SettingsStore } from '../src/settings/settings-store.js';

/**
 * Keys of this file only: the store takes any key, and the settings of the application must not
 * change under other files. Every row of these keys is removed after each test.
 */
const KEY_PREFIX = 'test.settings-store.';
const runId = randomBytes(3).toString('hex');
let counter = 0;
const freshKey = (): string => `${KEY_PREFIX}${runId}.${(counter += 1)}`;

describe('SettingsStore', () => {
  let pool: pg.Pool;
  let db: Db;
  let store: SettingsStore;
  let admin: Manager;
  const created: string[] = [];

  async function createManager(fields: Partial<typeof managers.$inferInsert>): Promise<Manager> {
    const [manager] = await db
      .insert(managers)
      .values({
        email: `settings-store-${runId}-${(counter += 1)}@example.com`,
        name: `Админ ${counter}`,
        passwordHash: 'not-a-hash',
        role: 'admin',
        ...fields,
      })
      .returning();
    created.push(manager!.id);
    return manager!;
  }

  const historyOf = (key: string) =>
    db
      .select()
      .from(settingsHistory)
      .where(eq(settingsHistory.key, key))
      .orderBy(asc(settingsHistory.id));
  const storedOf = async (key: string) =>
    (await db.select().from(settings).where(eq(settings.key, key)))[0];

  beforeAll(async () => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    store = new SettingsStore(db, pool);
    admin = await createManager({ name: 'Айгуль' });
  });

  afterEach(async () => {
    await db.delete(settings).where(like(settings.key, `${KEY_PREFIX}%`));
    await db.delete(settingsHistory).where(like(settingsHistory.key, `${KEY_PREFIX}%`));
  });

  afterAll(async () => {
    await db.delete(managers).where(inArray(managers.id, created));
    await pool.end();
  });

  it('stores a value and records the change, with nothing stored before', async () => {
    const key = freshKey();

    expect(await store.write(admin.id, { key, value: { USD: 87.45 }, defaultValue: {} })).toBe(
      true,
    );

    expect(await store.load()).toContainEqual({ key, value: { USD: 87.45 } });
    expect(await storedOf(key)).toMatchObject({ value: { USD: 87.45 }, updatedBy: admin.id });
    expect(await historyOf(key)).toMatchObject([
      { key, oldValue: null, newValue: { USD: 87.45 }, managerId: admin.id },
    ]);
  });

  it('writes nothing when the value in force stays the same', async () => {
    const key = freshKey();

    // The default where nothing is stored, and a reset where nothing is stored.
    expect(await store.write(admin.id, { key, value: 6, defaultValue: 6 })).toBe(false);
    expect(await store.write(admin.id, { key, value: undefined, defaultValue: 6 })).toBe(false);
    expect(await storedOf(key)).toBeUndefined();

    // The same map again, its keys in another order.
    await store.write(admin.id, { key, value: { USD: 87.45, EUR: 101.2 }, defaultValue: {} });
    expect(
      await store.write(admin.id, { key, value: { EUR: 101.2, USD: 87.45 }, defaultValue: {} }),
    ).toBe(false);

    expect(await historyOf(key)).toHaveLength(1);
  });

  it('replaces a stored value, moving its updated_at and updated_by', async () => {
    const key = freshKey();
    const other = await createManager({ name: 'Бакыт' });
    await store.write(admin.id, { key, value: 10, defaultValue: 6 });
    const earlier = new Date(Date.now() - 60_000);
    await db.execute(sql`UPDATE settings SET updated_at = ${earlier} WHERE key = ${key}`);

    expect(await store.write(other.id, { key, value: 12, defaultValue: 6 })).toBe(true);

    const stored = await storedOf(key);
    expect(stored).toMatchObject({ value: 12, updatedBy: other.id });
    expect(stored!.updatedAt.getTime()).toBeGreaterThan(earlier.getTime() + 30_000);
    expect(await store.findDetailed(key)).toEqual({
      key,
      value: 12,
      updatedAt: stored!.updatedAt,
      updatedByName: 'Бакыт',
    });
    expect(await historyOf(key)).toMatchObject([
      { oldValue: null, newValue: 10, managerId: admin.id },
      { oldValue: 10, newValue: 12, managerId: other.id },
    ]);
  });

  it('removes a stored value to go back to the default, and records that', async () => {
    const key = freshKey();
    await store.write(admin.id, { key, value: 10, defaultValue: 6 });

    expect(await store.write(admin.id, { key, value: undefined, defaultValue: 6 })).toBe(true);

    expect(await storedOf(key)).toBeUndefined();
    expect(await store.findDetailed(key)).toBeUndefined();
    expect(await historyOf(key)).toMatchObject([
      { oldValue: null, newValue: 10 },
      { oldValue: 10, newValue: null },
    ]);
  });

  it('keeps a value equal to the default once one is stored, as an administrator chose it', async () => {
    const key = freshKey();
    await store.write(admin.id, { key, value: 10, defaultValue: 6 });

    expect(await store.write(admin.id, { key, value: 6, defaultValue: 6 })).toBe(true);

    expect(await storedOf(key)).toMatchObject({ value: 6 });
  });

  it.each([
    ['a manager without the admin role', { role: 'manager' as const }],
    ['an administrator who has been switched off', { active: false }],
  ])('refuses %s and writes nothing', async (_name, fields) => {
    const key = freshKey();
    const actor = await createManager(fields);

    await expect(store.write(actor.id, { key, value: 10, defaultValue: 6 })).rejects.toBeInstanceOf(
      ActorNotAdminError,
    );

    expect(await storedOf(key)).toBeUndefined();
    expect(await historyOf(key)).toEqual([]);
  });

  it('writes changes made at the same time one after the other, losing none of them', async () => {
    const key = freshKey();
    const values = [1, 2, 3, 4, 5, 6, 7, 8];

    const results = await Promise.all(
      values.map((value) => store.write(admin.id, { key, value, defaultValue: 0 })),
    );

    expect(results).toEqual(values.map(() => true));
    const history = await historyOf(key);
    expect(history).toHaveLength(values.length);
    // Each change starts from what the one before it stored; the last one is what is stored.
    expect(history[0]!.oldValue).toBeNull();
    for (let index = 1; index < history.length; index += 1) {
      expect(history[index]!.oldValue).toEqual(history[index - 1]!.newValue);
    }
    expect(history.map((row) => Number(row.newValue)).sort((a, b) => a - b)).toEqual(values);
    expect((await storedOf(key))?.value).toEqual(history.at(-1)!.newValue);
  });

  it('gives the stored values with the name of who stored them', async () => {
    const key = freshKey();
    await store.write(admin.id, { key, value: 10, defaultValue: 6 });
    await db.insert(settings).values({ key: freshKey(), value: 'written by hand' });

    const detailed = (await store.loadDetailed()).filter((row) => row.key.startsWith(KEY_PREFIX));

    expect(detailed).toHaveLength(2);
    expect(detailed).toContainEqual({
      key,
      value: 10,
      updatedAt: expect.any(Date) as Date,
      updatedByName: 'Айгуль',
    });
    expect(detailed).toContainEqual(
      expect.objectContaining({ value: 'written by hand', updatedByName: null }),
    );
  });

  it('pages the history newest first, with the name of who made each change', async () => {
    const key = freshKey();
    for (const value of [1, 2, 3, 4, 5]) {
      await store.write(admin.id, { key, value, defaultValue: 0 });
    }
    // Other files' changes may be in the table too: only this key's are counted here.
    const ours = (entries: { key: string; newValue: unknown }[]) =>
      entries.filter((entry) => entry.key === key).map((entry) => entry.newValue);

    const first = await store.history({ limit: 2 });
    expect(ours(first.entries)).toEqual([5, 4]);
    expect(first.entries[0]).toMatchObject({
      key,
      oldValue: 4,
      newValue: 5,
      managerName: 'Айгуль',
      createdAt: expect.any(Date) as Date,
    });
    expect(first.nextBefore).toBe(first.entries[1]!.id);

    const second = await store.history({ before: first.nextBefore!, limit: 2 });
    expect(ours(second.entries)).toEqual([3, 2]);
    const third = await store.history({ before: second.nextBefore!, limit: 2 });
    expect(ours(third.entries)).toEqual([1]);
  });

  it('says there is no older page after the last change', async () => {
    const key = freshKey();
    await store.write(admin.id, { key, value: 1, defaultValue: 0 });
    const [newest] = (await store.history({ limit: 1 })).entries;

    const page = await store.history({ before: newest!.id, limit: 1_000 });

    expect(page.entries.every((entry) => entry.id < newest!.id)).toBe(true);
    expect(page.nextBefore).toBeNull();
  });
});
