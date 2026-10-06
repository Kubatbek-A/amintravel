import type pg from 'pg';
import { PgBoss } from 'pg-boss';
import { MIGRATE_CONNECT_TIMEOUT_MS } from '../db/migrate.js';
import { PGBOSS_SCHEMA } from './pgboss-sql.js';
import { APP_QUEUES, type QueueDefinition, type QueueSettings } from './queues.js';

export { PGBOSS_SCHEMA, PGBOSS_SCHEMA_VERSION } from './pgboss-sql.js';
/** Between polls of a queue with no work, in seconds. */
export const QUEUE_POLL_SECONDS = 2;

export type QueueRole = 'web' | 'worker';

export interface BossOptions {
  /** The application pool: pg-boss runs its statements on it and opens no connections of its own. */
  pool: pg.Pool;
  /** web only sends; worker also runs maintenance, schedules and the jobs themselves. */
  role: QueueRole;
}

/**
 * One pg-boss instance per process, on the application pool. Nothing is created or migrated at
 * start: the schema comes from the migrations, the queues from `ensureQueues` in the migrate step.
 */
export function createBoss(options: BossOptions): PgBoss {
  const worker = options.role === 'worker';
  return new PgBoss({
    db: { executeSql: (text, values) => options.pool.query(text, values) },
    schema: PGBOSS_SCHEMA,
    migrate: false,
    createSchema: false,
    supervise: worker,
    schedule: worker,
    // The registry row and its heartbeat belong to a started instance; web never starts one.
    registerInstance: worker,
    instanceName: `amin-${options.role}`,
  });
}

/**
 * Creates every queue of the list and brings an existing one up to its options: `createQueue`
 * alone keeps the options a queue was first created with. `policy` and `partition` are fixed at
 * creation — pg-boss refuses to update them even to the same value — so changing either means a
 * queue under a new name. A queue must come after the dead-letter queue it names (foreign key).
 */
export async function ensureQueues(
  boss: PgBoss,
  queues: readonly QueueDefinition[] = APP_QUEUES,
): Promise<number> {
  for (const queue of queues) {
    await boss.createQueue(queue.name, queue.options);
    const updatable: QueueSettings = { ...queue.options };
    delete updatable.policy;
    delete updatable.partition;
    if (Object.keys(updatable).length > 0) await boss.updateQueue(queue.name, updatable);
  }
  return queues.length;
}

/**
 * The migrate step has no pool: a short-lived pg-boss on one connection creates the queues and
 * leaves. Runs after the SQL migrations, on a database that already has the pg-boss schema.
 */
export async function ensureQueuesAt(connectionString: string): Promise<number> {
  const boss = new PgBoss({
    connectionString,
    application_name: 'amin-migrate',
    max: 1,
    schema: PGBOSS_SCHEMA,
    migrate: false,
    createSchema: false,
    supervise: false,
    schedule: false,
    registerInstance: false,
    connectionTimeoutMillis: MIGRATE_CONNECT_TIMEOUT_MS,
  });
  try {
    await boss.start();
    return await ensureQueues(boss);
  } finally {
    // Also when start() failed (schema missing, server down): close the connection, so the
    // migrate step exits at once instead of after the pool's idle timeout.
    await boss.stop({ graceful: false, close: true }).catch(() => undefined);
  }
}
