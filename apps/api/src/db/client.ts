import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import type { AppConfig } from '../config/config.js';
import { findPgError } from './errors.js';
import * as schema from './schema.js';

export type Schema = typeof schema;
/** The typed query builder: `db.query.managers.findFirst(...)`, `db.insert(managers)...`. */
export type Db = NodePgDatabase<Schema>;
/** What a transaction callback receives: `withTransaction(pool, async (tx) => ...)`. */
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/** Longest a single statement of the application may run; the migrator does not use the pool. */
export const STATEMENT_TIMEOUT_MS = 15_000;
/** How long `pool.connect()` waits for a connection before failing instead of waiting forever. */
export const CONNECTION_TIMEOUT_MS = 5_000;
/** Idle connections are closed after this, so a quiet process does not hold its whole pool. */
export const IDLE_TIMEOUT_MS = 30_000;
/**
 * How long the client waits for any answer to a query. `statement_timeout` is enforced by the
 * server, so it cannot help when the server stops answering (a stalled disk, a connection half-open
 * after a network event): this bound does. A little longer than the server's own limit, so a slow
 * statement still ends with the server's error, not this one.
 */
export const QUERY_TIMEOUT_MS = STATEMENT_TIMEOUT_MS + 5_000;
/** TCP keep-alive probes start after this much silence, so a dead peer is noticed. */
export const KEEP_ALIVE_INITIAL_DELAY_MS = 10_000;

/**
 * Every pool option spelled out, so nothing depends on a library default. `statement_timeout`
 * and `application_name` are sent at connection start and so apply to every session of the pool.
 */
export function poolConfig(config: AppConfig, applicationName: string): pg.PoolConfig {
  return {
    connectionString: config.DATABASE_URL,
    application_name: applicationName,
    max: config.DATABASE_POOL_MAX,
    idleTimeoutMillis: IDLE_TIMEOUT_MS,
    connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
    statement_timeout: STATEMENT_TIMEOUT_MS,
    query_timeout: QUERY_TIMEOUT_MS,
    keepAlive: true,
    keepAliveInitialDelayMillis: KEEP_ALIVE_INITIAL_DELAY_MS,
  };
}

/**
 * One pool per process. `onError` receives errors of idle connections (a server restart, for
 * example); without a listener such an error would crash the process.
 */
export function createPool(
  config: AppConfig,
  applicationName: string,
  onError: (error: Error) => void,
): pg.Pool {
  const pool = new pg.Pool(poolConfig(config, applicationName));
  pool.on('error', onError);
  // A connection that fails while checked out (inside a transaction, for example) reports the
  // error to the pending query. Without a listener of its own it would also be an unhandled
  // 'error' event, which ends the process. The pool discards the broken connection on release.
  pool.on('connect', (client) => {
    client.on('error', () => undefined);
  });
  return pool;
}

export function createDb(pool: pg.Pool): Db {
  return drizzle({ client: pool, schema });
}

/**
 * Runs `work` in one transaction and always returns the connection to the pool.
 *
 * Use this instead of `db.transaction()`: drizzle-orm 0.45 checks a connection out of the pool
 * and sends `BEGIN` before its own try/finally, so a connection that fails at that moment (a
 * server restart during traffic) is never released and the pool shrinks for good. Here the
 * connection is taken explicitly and released in every case; the pool discards a broken one.
 */
export async function withTransaction<T>(pool: pg.Pool, work: (tx: Tx) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  let workError: unknown;
  let failure: unknown;
  try {
    return await drizzle({ client, schema }).transaction(async (tx) => {
      try {
        return await work(tx);
      } catch (error) {
        workError = error;
        throw error;
      }
    });
  } catch (error) {
    failure = error;
    throw error;
  } finally {
    // The connection stays usable after an error of `work` itself (Drizzle rolled back and
    // rethrew it) or after an error PostgreSQL answered (a constraint violation). After anything
    // else — a lost connection most of all — it may not be, and the pool only learns that from
    // the release: a dead connection handed out again would fail one more query.
    const usable = failure === undefined || failure === workError || connectionStillUsable(failure);
    client.release(usable ? undefined : toError(failure));
  }
}

/** True for errors PostgreSQL answered over a working connection, i.e. not connection failures. */
export function connectionStillUsable(error: unknown): boolean {
  const code = findPgError(error)?.code;
  return code !== undefined && !code.startsWith('08') && !code.startsWith('57P');
}

const toError = (value: unknown): Error =>
  value instanceof Error ? value : new Error(String(value));
