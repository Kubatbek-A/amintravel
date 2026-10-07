import path from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { KEEP_ALIVE_INITIAL_DELAY_MS } from './client.js';

/** `apps/api/drizzle`, next to `src` and `dist` alike. */
export const MIGRATIONS_FOLDER = path.resolve(import.meta.dirname, '../../drizzle');
export const MIGRATIONS_SCHEMA = 'drizzle';
export const MIGRATIONS_TABLE = '__drizzle_migrations';

/**
 * Drizzle's migrator takes no lock: it reads the last applied migration, then applies everything
 * newer in one transaction. Two runners started together (two deploys, a deploy and a manual run)
 * would both see "nothing applied" and both run the DDL. A session-level advisory lock, held on a
 * connection of its own for the whole run, makes the second runner wait (for as long as it takes)
 * and then find nothing left to apply.
 */
const LOCK_KEY = `hashtextextended('amin:drizzle-migrations', 0)`;

/** A deploy must not hang on a server that does not answer. */
export const MIGRATE_CONNECT_TIMEOUT_MS = 10_000;
/**
 * Longest a migration statement waits for a table lock held by running queries before it gives
 * up. Set only after the advisory lock is held: that wait must not be limited.
 */
export const MIGRATE_LOCK_TIMEOUT = '10s';

export interface MigrationsResult {
  /** How many migration files this run applied. */
  applied: number;
}

export interface RunMigrationsOptions {
  /** Called once the lock is held, before anything is applied (tests observe the ordering). */
  onLocked?: () => Promise<void> | void;
  /** Overrides MIGRATE_LOCK_TIMEOUT (PostgreSQL duration, e.g. `'200ms'`); tests use a short one. */
  lockTimeout?: string;
  /** Overrides MIGRATIONS_FOLDER; tests run a copy with an extra, failing migration. */
  migrationsFolder?: string;
}

/**
 * Applies the migrations in MIGRATIONS_FOLDER that the database has not seen yet.
 * Safe to run on every deploy and from several processes at once.
 */
export async function runMigrations(
  connectionString: string,
  options: RunMigrationsOptions = {},
): Promise<MigrationsResult> {
  // A dedicated client, not the application pool: the advisory lock is per session, and the
  // pool's statement timeout must not cut a long migration short.
  const client = new pg.Client({
    connectionString,
    application_name: 'amin-migrate',
    connectionTimeoutMillis: MIGRATE_CONNECT_TIMEOUT_MS,
    // A dead server is noticed (no query timeout here: a migration may legitimately be long).
    keepAlive: true,
    keepAliveInitialDelayMillis: KEEP_ALIVE_INITIAL_DELAY_MS,
  });
  // A connection lost mid-run fails the pending query; without this listener it would also be
  // an unhandled 'error' event that ends the process without the log line of the entrypoint.
  // The reason (e.g. "terminating connection due to administrator command") is kept as the cause.
  let connectionError: Error | undefined;
  client.on('error', (error) => {
    connectionError ??= error;
  });
  await client.connect();
  try {
    await client.query(`SELECT pg_advisory_lock(${LOCK_KEY})`);
    await client.query('SELECT set_config($1, $2, false)', [
      'lock_timeout',
      options.lockTimeout ?? MIGRATE_LOCK_TIMEOUT,
    ]);
    await options.onLocked?.();
    const before = await countApplied(client);
    await migrate(drizzle({ client }), {
      migrationsFolder: options.migrationsFolder ?? MIGRATIONS_FOLDER,
      migrationsSchema: MIGRATIONS_SCHEMA,
      migrationsTable: MIGRATIONS_TABLE,
    });
    return { applied: (await countApplied(client)) - before };
  } catch (error) {
    // pg may hand the very same Error to the query and to the 'error' event: never self-cause.
    if (
      connectionError !== undefined &&
      error instanceof Error &&
      error !== connectionError &&
      error.cause === undefined
    ) {
      error.cause = connectionError;
    }
    throw error;
  } finally {
    // Ending the session releases its advisory lock; an explicit unlock on a dead connection
    // would only replace the real error with its own.
    await client.end();
  }
}

/** Rows in the migrations table; 0 before the first run, when the table does not exist yet. */
async function countApplied(client: pg.Client): Promise<number> {
  const result = await client.query<{ count: string }>(
    `SELECT count(*) AS count FROM pg_tables WHERE schemaname = $1 AND tablename = $2`,
    [MIGRATIONS_SCHEMA, MIGRATIONS_TABLE],
  );
  if (result.rows[0]?.count === '0') return 0;
  const rows = await client.query<{ count: string }>(
    `SELECT count(*) AS count FROM ${MIGRATIONS_SCHEMA}.${MIGRATIONS_TABLE}`,
  );
  return Number(rows.rows[0]?.count ?? 0);
}
