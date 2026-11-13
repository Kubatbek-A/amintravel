import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type { JobResult, JobWithMetadata, PgBoss } from 'pg-boss';
import type { AppConfig } from '../config/config.js';
import { InjectConfig } from '../config/config.module.js';
import { PGBOSS_SCHEMA } from '../queue/pgboss-sql.js';
import { QUEUE } from '../queue/queue.module.js';
import { APP_SCHEDULES, type QueueDefinition } from '../queue/queues.js';
import { TerminalJobError } from '../queue/terminal-job-error.js';

/**
 * The code behind one queue: receives one job at a time; throwing fails the attempt (a
 * TerminalJobError fails the job for good and dead-letters it). What it gives back, an object, is
 * kept as the output of the completed job (QueueService.findJob): counts, never personal data. A job that runs longer than its
 * queue's `expireInSeconds` is failed and retried while this call may still be running: long work
 * checks `job.signal` (aborted at that moment) and stops. Every handler must be idempotent — a
 * retry, or a job that outlived the worker's shutdown, runs it again.
 */
export interface JobHandler<TData extends object = object> {
  queue: QueueDefinition<TData>;
  // A method, not a function-typed property: a handler of a specific data type must be
  // assignable to the list of handlers of any data type.
  handle(job: JobWithMetadata<TData>): Promise<unknown>;
}

/** Pairs a queue with its code, keeping the job data typed as the queue declares it. */
export function jobHandler<TData extends object>(
  queue: QueueDefinition<TData>,
  handle: (job: JobWithMetadata<TData>) => Promise<unknown>,
): JobHandler<TData> {
  return { queue, handle };
}

/**
 * Whether no retry follows if this attempt fails: the handler then records the failure where the
 * user sees it (a message `failed`) before the job goes to the dead-letter queue.
 */
export function isLastAttempt(job: { retryCount: number; retryLimit: number }): boolean {
  return job.retryCount >= job.retryLimit;
}

/**
 * The jobs of a batch in the order pg-boss picks them — higher priority first, then the older one
 * first (`created_on`): it picks the oldest, but hands a batch over in the order its UPDATE returns
 * the rows, which is none in particular (stage 5, part 6c: twelve jobs came 0, 2, 3, 1, 4, 9, …). A
 * retried job is older than the rest and comes first, as pg-boss would fetch it.
 */
export function inSentOrder<T extends { priority: number; createdOn: Date }>(
  jobs: readonly T[],
): T[] {
  return [...jobs].sort(
    (a, b) => b.priority - a.priority || a.createdOn.getTime() - b.createdOn.getTime(),
  );
}

/** The handlers this worker process runs: the application's, plus a test's own. */
export const JOB_HANDLERS = Symbol('JOB_HANDLERS');
export const JOB_RUNNER_OPTIONS = Symbol('JOB_RUNNER_OPTIONS');

/**
 * What `work()` gets. The literal `true`s give the handler `JobWithMetadata` and make it answer one
 * `JobResult` per job, which is how a job goes to the dead-letter queue without its retries — and
 * how one job of a batch fails alone.
 */
interface JobRunnerWorkOptions {
  pollingIntervalSeconds: number;
  localConcurrency: number;
  batchSize: number;
  burstWhenBatchFull: boolean;
  includeMetadata: true;
  perJobResults: true;
}

export interface JobRunnerOptions {
  /** Between polls of an idle queue, in seconds. Tests shorten it. */
  queuePollSeconds: number;
}

/**
 * Registers every handler with the boss once the queue has started (QueueModule is global, and
 * NestJS bootstraps global modules before the others, in their `imports` order), then the
 * recurring schedules. Logs each job's outcome with its id, queue and attempt — never its data,
 * which may hold personal information.
 *
 * A queue that says so (`QueueDefinition.batchSize`, stage 5, part 6c) is fetched in batches: the
 * jobs of a batch run one after another, in the order they were sent (inSentOrder), and while
 * batches come full the next is fetched at once (`burstWhenBatchFull`), not after the pause of an
 * idle queue. A job that fails fails alone: the others of its batch complete, and only it is
 * retried.
 *
 * In a release check (`AMIN_RELEASE_CHECK=1`, the candidate worker of `deploy.sh`) it does
 * neither: the running release keeps doing the work and keeps its schedules, and the candidate
 * only proves that it starts, reaches the database and starts its queue.
 */
@Injectable()
export class JobRunner implements OnApplicationBootstrap {
  constructor(
    @Inject(QUEUE) private readonly boss: PgBoss,
    @Inject(JOB_HANDLERS) private readonly handlers: readonly JobHandler[],
    @Inject(JOB_RUNNER_OPTIONS) private readonly options: JobRunnerOptions,
    @InjectConfig() private readonly config: AppConfig,
    @InjectPinoLogger(JobRunner.name) private readonly logger: PinoLogger,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (this.config.AMIN_RELEASE_CHECK) {
      this.logger.info(
        { queues: this.handlers.map((handler) => handler.queue.name) },
        'release check: no jobs taken and no schedules written',
      );
      return;
    }
    for (const handler of this.handlers) {
      const batchSize = handler.queue.batchSize ?? 1;
      await this.boss.work<object, void, JobRunnerWorkOptions>(
        handler.queue.name,
        {
          pollingIntervalSeconds: this.options.queuePollSeconds,
          // One at a time, unless the queue says more (the AI's turns: QueueDefinition.concurrency).
          localConcurrency: handler.queue.concurrency ?? 1,
          // One job a fetch, unless the queue says more (the channel's events): a full batch means
          // more are waiting, and the next is fetched at once.
          batchSize,
          burstWhenBatchFull: batchSize > 1,
          // The job's own retry limit (copied when it was sent), not the registry's current one.
          includeMetadata: true,
          perJobResults: true,
        },
        async (jobs: JobWithMetadata[]) => {
          // In the order they were sent, one after another: the next waits for the one before.
          const results: JobResult[] = [];
          for (const job of await this.sentOrderOf(handler.queue.name, jobs)) {
            // The batch outlived its time: pg-boss failed it already and retries its jobs — the rest
            // must not run beside those retries.
            if (job.signal?.aborted === true) break;
            results.push(await this.run(handler, job));
          }
          return results;
        },
      );
    }
    this.logger.info(
      { queues: this.handlers.map((handler) => handler.queue.name) },
      'job handlers registered',
    );
    // An upsert in pg-boss's schedule table: the last worker to start writes it. A schedule removed
    // from APP_SCHEDULES stays in the table until someone calls `unschedule`.
    for (const schedule of APP_SCHEDULES) {
      await this.boss.schedule(schedule.queue, schedule.cron, null, {
        tz: 'UTC',
        ...(schedule.key === undefined ? {} : { singletonKey: schedule.key }),
      });
    }
    this.logger.info({ schedules: APP_SCHEDULES.map((s) => s.queue) }, 'schedules ensured');
  }

  /**
   * The jobs of a batch in the order they were sent (inSentOrder). pg-boss gives `createdOn` in
   * milliseconds, and two jobs sent one after another often fall within one (a round trip to a
   * local database takes less): then the order is read from the database, in microseconds — the
   * order of its fetch (stage 9, part 3: of twelve jobs, 11 ran before 10 on CI).
   */
  private async sentOrderOf(name: string, jobs: JobWithMetadata[]): Promise<JobWithMetadata[]> {
    const ordered = inSentOrder(jobs);
    const tied = ordered.some(
      (job, index) =>
        index > 0 &&
        job.priority === ordered[index - 1]!.priority &&
        job.createdOn.getTime() === ordered[index - 1]!.createdOn.getTime(),
    );
    if (!tied) return ordered;
    const { rows } = await this.boss
      .getDb()
      .executeSql(
        `SELECT id FROM ${PGBOSS_SCHEMA}.job WHERE name = $1 AND id = ANY($2::uuid[]) ORDER BY priority DESC, created_on`,
        [name, ordered.map((job) => job.id)],
      );
    const rank = new Map((rows as { id: string }[]).map((row, index) => [row.id, index]));
    // A job no longer read (it cannot be: the batch holds it) keeps its place at the end.
    return [...ordered].sort(
      (a, b) => (rank.get(a.id) ?? rows.length) - (rank.get(b.id) ?? rows.length),
    );
  }

  /**
   * Runs one job and says how it ended: completed; dead-lettered at once (TerminalJobError); or
   * failed — pg-boss keeps the error as the job's output, as for a thrown one, and retries the job
   * while it can. A failure is answered, not thrown: a throw would fail every job of the batch.
   */
  private async run(handler: JobHandler, job: JobWithMetadata): Promise<JobResult> {
    const started = performance.now();
    // How many times pg-boss will run this job at most: the first run plus the retries.
    const attempts = job.retryLimit + 1;
    const attempt = job.retryCount + 1;
    const fields = { queue: job.name, jobId: job.id, attempt, attempts };
    try {
      const output = await handler.handle(job);
      this.logger.info({ ...fields, ms: Math.round(performance.now() - started) }, 'job completed');
      return typeof output === 'object' && output !== null
        ? { id: job.id, status: 'completed', output }
        : { id: job.id, status: 'completed' };
    } catch (error) {
      const ms = Math.round(performance.now() - started);
      if (error instanceof TerminalJobError) {
        // Nothing will retry it: it is an error, and it waits in the dead-letter queue.
        this.logger.error({ ...fields, err: error.reason, ms, terminal: true }, 'job failed');
        return {
          id: job.id,
          status: 'deadletter',
          output: { name: error.reason.name, message: error.message },
        };
      }
      // The last attempt is an error: nothing will retry this job on its own (it goes to the
      // dead-letter queue). Earlier attempts are warnings: pg-boss retries them.
      const line = { ...fields, err: error, ms };
      if (attempt >= attempts) this.logger.error(line, 'job failed');
      else this.logger.warn(line, 'job failed');
      return { id: job.id, status: 'failed', output: error };
    }
  }
}
