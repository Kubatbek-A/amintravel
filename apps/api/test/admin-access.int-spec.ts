import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE, DATABASE_POOL } from '../src/db/database.module.js';
import { managers } from '../src/db/schema.js';
import {
  ActorNotAdminError,
  MANAGER_ACCESS_LOCK_SQL,
  underAdminAccessLock,
} from '../src/managers/manager-accounts.service.js';
import { createTestManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { waitForLockWaiter } from './support/lock-waiter.js';

const UNKNOWN_ID = '0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';

/**
 * The helper every administrator's change goes through («Менеджеры», «Настройки», «Поставщики»).
 * The managers it creates stay: their addresses are unique to the run, and other files count
 * nobody's accounts but their own.
 */
describe('underAdminAccessLock', () => {
  let app: NestFastifyApplication;
  let db: Db;
  let pool: pg.Pool;

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get<Db>(DATABASE);
    pool = app.get<pg.Pool>(DATABASE_POOL);
  });

  afterAll(async () => {
    await app.close();
  });

  it('runs the work for an active administrator, holding the lock, and returns its result', async () => {
    const { manager: admin } = await createTestManager(app, { role: 'admin' });

    const held = await underAdminAccessLock(pool, admin.id, async (tx) => {
      const { rows } = await tx.execute<{ held: number }>(
        sql`SELECT count(*)::int AS held FROM pg_locks
          WHERE locktype = 'advisory' AND pid = pg_backend_pid() AND granted`,
      );
      return rows[0]?.held;
    });

    expect(held).toBe(1);
  });

  it.each([
    ['a manager without the admin role', { role: 'manager' as const }],
    ['an administrator who is switched off', { role: 'admin' as const, active: false }],
  ])('refuses %s without running the work', async (_name, options) => {
    const { manager } = await createTestManager(app, options);
    let ran = false;

    await expect(
      underAdminAccessLock(pool, manager.id, () => {
        ran = true;
        return Promise.resolve();
      }),
    ).rejects.toBeInstanceOf(ActorNotAdminError);
    expect(ran).toBe(false);
  });

  it('refuses an id that is no account', async () => {
    await expect(
      underAdminAccessLock(pool, UNKNOWN_ID, () => Promise.resolve('done')),
    ).rejects.toBeInstanceOf(ActorNotAdminError);
  });

  it('rolls the work back when it fails', async () => {
    const { manager: admin } = await createTestManager(app, { role: 'admin' });

    await expect(
      underAdminAccessLock(pool, admin.id, async (tx) => {
        await tx.update(managers).set({ name: 'Renamed' }).where(eq(managers.id, admin.id));
        throw new Error('the work failed');
      }),
    ).rejects.toThrow('the work failed');

    const [row] = await db.select().from(managers).where(eq(managers.id, admin.id));
    expect(row?.name).toBe(admin.name);
  });

  it('reads the actor after the lock: a demotion committed while it waited counts', async () => {
    const { manager: admin } = await createTestManager(app, { role: 'admin' });
    const other = await pool.connect();
    let committed = false;
    try {
      await other.query('BEGIN');
      await other.query(MANAGER_ACCESS_LOCK_SQL);
      await other.query(`UPDATE managers SET role = 'manager' WHERE id = $1`, [admin.id]);

      const pending = underAdminAccessLock(pool, admin.id, () => Promise.resolve('done'));
      await waitForLockWaiter(other);
      await other.query('COMMIT');
      committed = true;

      await expect(pending).rejects.toBeInstanceOf(ActorNotAdminError);
    } finally {
      // Never return a connection to the pool inside a transaction that holds the lock.
      if (!committed) await other.query('ROLLBACK').catch(() => undefined);
      other.release();
    }
  });
});
