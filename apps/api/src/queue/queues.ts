import type { Queue } from 'pg-boss';

/** Options of a queue as `createQueue`/`updateQueue` take them: everything but the name. */
export type QueueSettings = Omit<Queue, 'name'>;

/**
 * A job that fails after all its retries is copied here, with the name of the queue it came from
 * (`sourceName`) and the error (`sourceOutput`). The admin panel shows this queue (part 6) and a
 * fixed job can be sent back with `redrive`.
 */
export const DEAD_LETTER_QUEUE = 'dead-letter';
/**
 * How long a job stays in the dead-letter queue. Nothing ever works that queue, so its jobs stay
 * `created` and pg-boss deletes them once `retentionSeconds` has passed (default 14 days, too
 * short to notice a failure over a holiday). `deleteAfterSeconds` applies to completed jobs only.
 */
export const DEAD_LETTER_RETENTION_SECONDS = 365 * 24 * 60 * 60;
/** Removes expired sessions and old login attempts; scheduled by the worker. */
export const CLEANUP_QUEUE = 'cleanup.run';
/** Every 15 minutes, UTC: as often as the login window, so the attempts table stays small. */
export const CLEANUP_CRON = '*/15 * * * *';

/**
 * What every application queue gets unless it says otherwise: three retries with growing,
 * randomised delays (5–10 s, 10–20 s, 20–40 s), a job that runs longer than five minutes is taken
 * back and retried, and whatever still fails lands in the dead-letter queue.
 */
export const QUEUE_DEFAULTS = {
  retryLimit: 3,
  retryDelay: 5,
  retryBackoff: true,
  expireInSeconds: 300,
  deadLetter: DEAD_LETTER_QUEUE,
} as const satisfies QueueSettings;

/**
 * A queue and the shape of its job data. `TData` is never stored at runtime: it is what
 * `QueueService.enqueue` and the worker's handler agree on at compile time.
 */
export interface QueueDefinition<TData extends object = object> {
  name: string;
  options: QueueSettings;
  /** Phantom marker for `TData`; always undefined. */
  readonly data?: TData;
}

/** Declares a queue with the defaults, overridden by whatever `options` names. */
export function defineQueue<TData extends object>(
  name: string,
  options: QueueSettings,
): QueueDefinition<TData> {
  return { name, options: { ...QUEUE_DEFAULTS, ...options } };
}

/** The cleanup job carries no data. */
export const cleanupQueue = defineQueue<Record<string, never>>(CLEANUP_QUEUE, {});

/**
 * Every queue the application uses, created by the migration step (`dist/migrate.js`) so that
 * neither role depends on the other having started first. A new queue is added here and nowhere
 * else; the next deployment creates it.
 */
export const APP_QUEUES: readonly QueueDefinition[] = [
  // Failed jobs are kept for inspection, never retried on their own and never dead-lettered again.
  // It comes first: every other queue names it as its dead-letter queue (a foreign key).
  {
    name: DEAD_LETTER_QUEUE,
    options: { retryLimit: 0, retentionSeconds: DEAD_LETTER_RETENTION_SECONDS },
  },
  cleanupQueue,
];

export interface ScheduleDefinition {
  queue: string;
  /** Cron expression, evaluated in UTC. */
  cron: string;
}

/**
 * Recurring jobs. The worker writes them into pg-boss's schedule table at start (an upsert, so
 * every worker may do it); pg-boss then creates a job per occurrence.
 */
export const APP_SCHEDULES: readonly ScheduleDefinition[] = [
  { queue: CLEANUP_QUEUE, cron: CLEANUP_CRON },
];

export function queueByName(name: string): QueueDefinition | undefined {
  return APP_QUEUES.find((queue) => queue.name === name);
}
