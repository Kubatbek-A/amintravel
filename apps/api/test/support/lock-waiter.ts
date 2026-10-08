import type pg from 'pg';

/**
 * Resolves once another connection to this database waits for an advisory lock: the request a
 * test sent has passed the guards and waits for the access lock the test holds. Waiters of other
 * databases do not count — the server is shared with other test runs (another checkout, a CI job
 * on the same machine), and one of theirs would end the wait before this request reached the lock.
 */
export async function waitForLockWaiter(client: pg.PoolClient): Promise<void> {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    const { rows } = await client.query<{ waiting: number }>(
      `SELECT count(*)::int AS waiting FROM pg_locks
        WHERE locktype = 'advisory' AND NOT granted
          AND database = (SELECT oid FROM pg_database WHERE datname = current_database())`,
    );
    if (rows[0]!.waiting > 0) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error('No request waited for the access lock');
}
