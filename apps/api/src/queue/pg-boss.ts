import type pg from 'pg';
import { type ConstructorOptions, PgBoss } from 'pg-boss';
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
  /**
   * The candidate worker of a deployment (`AMIN_RELEASE_CHECK=1`): it starts and registers its
   * instance, so the check proves the queue works with the new release, but it neither creates
   * jobs from the schedules nor (JobRunner) takes jobs or writes schedules.
   */
  releaseCheck?: boolean;
}

/**
 * The options of the process's pg-boss instance: what each role (and the release check) runs.
 * A function of its own, so a test can read what an instance would do without starting one.
 */
export function bossOptions(options: BossOptions): ConstructorOptions {
  const worker = options.role === 'worker';
  const releaseCheck = worker && options.releaseCheck === true;
  return {
    db: { executeSql: (text, values) => options.pool.query(text, values) },
    schema: PGBOSS_SCHEMA,
    migrate: false,
    createSchema: false,
    supervise: worker,
    // The running release's worker turns its schedules into jobs; the candidate leaves them alone.
    schedule: worker && !releaseCheck,
    // The registry row and its heartbeat belong to a started instance; web never starts one.
    registerInstance: worker,
    instanceName: releaseCheck ? 'amin-worker-release-check' : `amin-${options.role}`,
  };
}

/**
 * One pg-boss instance per process, on the application pool. Nothing is created or migrated at
 * start: the schema comes from the migrations, the queues from `ensureQueues` in the migrate step.
 */
export function createBoss(options: BossOptions): PgBoss {
  return new PgBoss(bossOptions(options));
}

/**
 * Creates every queue of the list and brings an existing one up to its options: `createQueue`
 * alone keeps the options a queue was first created with. `policy` and `partition` are fixed at
 * creation — pg-boss refuses to update them even to the same value. A queue whose policy changed is
 * deleted with its jobs and schedules and created again when its definition allows it
 * (`recreateOnPolicyChange`: its jobs carry nothing a run of its schedule does not bring back);
 * any other refuses the migration: such a change means a queue under a new name. A queue must come
 * after the dead-letter queue it names (foreign key).
 */
export async function ensureQueues(
  boss: PgBoss,
  queues: readonly QueueDefinition[] = APP_QUEUES,
): Promise<number> {
  for (const queue of queues) {
    const existing = await boss.getQueue(queue.name);
    const policy = queue.options.policy ?? 'standard';
    if (existing !== null && (existing.policy ?? 'standard') !== policy) {
      if (queue.recreateOnPolicyChange !== true) {
        throw new Error(
          `the policy of the queue ${queue.name} changed from ${existing.policy ?? 'standard'} to ${policy}: give the queue a new name`,
        );
      }
      await boss.deleteQueue(queue.name);
    }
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
