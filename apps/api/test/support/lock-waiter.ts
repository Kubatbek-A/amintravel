import type pg from 'pg';
import { MANAGER_ACCESS_LOCK_KEY_SQL } from '../../src/managers/manager-accounts.service.js';

/**
 * Resolves once another connection to this database waits for the manager-access advisory lock (the key the app computes, split into
 * `classid`/`objid` as pg_locks shows a bigint key): the request a
 * test sent has passed the guards and waits for the access lock the test holds. Waiters of other
 * databases do not count — the server is shared with other test runs (another checkout, a CI job
 * on the same machine), and one of theirs would end the wait before this request reached the lock.
 */
export async function waitForLockWaiter(client: pg.PoolClient): Promise<void> {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const { rows } = await client.query<{ waiting: number }>(
      `SELECT count(*)::int AS waiting FROM pg_locks
        WHERE locktype = 'advisory' AND NOT granted
          AND database = (SELECT oid FROM pg_database WHERE datname = current_database())
          AND objsubid = 1
          AND classid::text::bigint = (${MANAGER_ACCESS_LOCK_KEY_SQL} >> 32) & 4294967295
          AND objid::text::bigint = ${MANAGER_ACCESS_LOCK_KEY_SQL} & 4294967295`,
    );
    if (rows[0]!.waiting > 0) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error('No request waited for the access lock');
}
