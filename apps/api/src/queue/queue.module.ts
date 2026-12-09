import {
  type DynamicModule,
  Global,
  Inject,
  Injectable,
  Module,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { fromDrizzle, type JobOptions, type PgBoss } from 'pg-boss';
import type { AppConfig } from '../config/config.js';
import { APP_CONFIG } from '../config/config.module.js';
import type { Tx } from '../db/client.js';
import { DATABASE_POOL } from '../db/database.module.js';
import { createBoss, type QueueRole } from './pg-boss.js';
import type { QueueDefinition } from './queues.js';

/** The pg-boss instance of this process. Application code goes through `QueueService`. */
export const QUEUE = Symbol('QUEUE');
export const QUEUE_ROLE = Symbol('QUEUE_ROLE');
/**
 * How long shutdown waits for the jobs this process is running. Below the container's stop
 * grace period (20 s, part 7): a job that outlives this is released and retried elsewhere.
 */
export const QUEUE_STOP_TIMEOUT_MS = 15_000;
/** Log context of the queue's own lines; the module class is declared further down. */
const QUEUE_LOG_CONTEXT = 'QueueModule';

/** A job not finished yet: waiting for a worker, running, or waiting for its next attempt. */
export interface PendingJob {
  id: string;
  state: 'created' | 'active' | 'retry';
  /** When it was put in the queue. */
  createdOn: Date;
  /** With `retry`: when the next attempt may start. */
  startAfter: Date;
  /** With `active`: when it started (stage 10, part 82); null — not said. */
  startedOn?: Date | null;
}

const PENDING_STATES: readonly string[] = ['created', 'active', 'retry'];
const isPending = (state: string): state is PendingJob['state'] => PENDING_STATES.includes(state);

/** A job as pg-boss keeps it, finished or not: what its result is read from. */
export interface KeptJob {
  id: string;
  state: 'created' | 'active' | 'retry' | 'completed' | 'cancelled' | 'failed';
  createdOn: Date;
  /** What the handler gave back (JobHandler) once completed; the error once failed; else null. */
  output: object | null;
}

const keptOf = (job: {
  id: string;
  state: KeptJob['state'];
  createdOn: Date;
  output: object | null | undefined;
}): KeptJob => ({
  id: job.id,
  state: job.state,
  createdOn: job.createdOn,
  output: job.output ?? null,
});

export interface EnqueueOptions extends JobOptions {
  /**
   * The transaction the job belongs to: it is committed or rolled back together with whatever
   * else that transaction writes. Without it the job is sent on its own.
   */
  tx?: Tx;
}

/**
 * Puts jobs in queues. Executing them is the worker role's business (`JobRunner`).
 *
 * The first job a process sends to a queue makes pg-boss read that queue's settings on a second
 * pool connection; with `tx` the transaction holds one connection meanwhile. Harmless with the
 * pool limits of this project, but a pool saturated by such transactions would wait for itself.
 */
@Injectable()
export class QueueService {
  constructor(@Inject(QUEUE) private readonly boss: PgBoss) {}

  /**
   * Returns the job id, or null when the queue's policy suppressed the job (a singleton that
   * already exists). Throws when the queue does not exist: queues are created by the migrate
   * step, never on the fly.
   */
  async enqueue<TData extends object>(
    queue: QueueDefinition<TData>,
    data: TData,
    options: EnqueueOptions = {},
  ): Promise<string | null> {
    const { tx, ...jobOptions } = options;
    return this.boss.send(queue.name, data, {
      ...jobOptions,
      ...(tx === undefined ? {} : { db: fromDrizzle(tx, sql) }),
    });
  }

  /**
   * The unfinished job of `queue` with this `singletonKey`, the oldest when there are several;
   * undefined when there is none. Reads every job of the key that pg-boss still keeps (finished
   * ones until their retention ends): a handful for a key such as a supplier's id.
   */
  async findPending(queue: QueueDefinition, key: string): Promise<PendingJob | undefined> {
    const jobs = await this.boss.findJobs(queue.name, { key });
    const oldestFirst = jobs.sort(
      (one, other) => one.createdOn.getTime() - other.createdOn.getTime(),
    );
    for (const job of oldestFirst) {
      if (!isPending(job.state)) continue;
      return {
        id: job.id,
        state: job.state,
        createdOn: job.createdOn,
        startAfter: job.startAfter,
        startedOn: job.startedOn ?? null,
      };
    }
    return undefined;
  }

  /** The job of `queue` with this id, as long as pg-boss keeps it. */
  async findJob(queue: QueueDefinition, id: string): Promise<KeptJob | undefined> {
    const [job] = await this.boss.findJobs(queue.name, { id });
    return job === undefined ? undefined : keptOf(job);
  }

  /**
   * The newest job of `queue` with this `singletonKey` that pg-boss still keeps, finished or not;
   * undefined when there is none. Reads every job of the key it keeps: a handful.
   */
  async findLatest(queue: QueueDefinition, key: string): Promise<KeptJob | undefined> {
    const jobs = await this.boss.findJobs(queue.name, { key });
    const newest = jobs.sort((one, other) => other.createdOn.getTime() - one.createdOn.getTime());
    return newest[0] === undefined ? undefined : keptOf(newest[0]);
  }
}

/**
 * The worker starts the boss with the application (maintenance, schedules, and later the jobs)
 * and stops it before the pool closes. The order is not set by the dependency on `DATABASE_POOL`:
 * NestJS gives every global module the same distance, so `DatabaseModule` and `QueueModule`
 * bootstrap in the order they are listed in the root module's `imports` and shut down in reverse.
 * `QueueModule` is listed after `DatabaseModule`, so this hook runs before `DatabaseLifecycle`'s.
 *
 * The web role never starts it: `send` needs only the database, and a started boss would make
 * the web process fail to boot while the database is down — which part 2 promised it never does
 * (the pool connects lazily, readiness answers 503).
 */
@Injectable()
export class QueueLifecycle implements OnApplicationBootstrap, OnApplicationShutdown {
  constructor(
    @Inject(QUEUE) private readonly boss: PgBoss,
    @Inject(QUEUE_ROLE) private readonly role: QueueRole,
    @InjectPinoLogger(QUEUE_LOG_CONTEXT) private readonly logger: PinoLogger,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (this.role !== 'worker') {
      this.logger.info({ role: this.role }, 'queue ready');
      return;
    }
    // pg-boss reports failures of its own background work (maintenance, schedules) as events;
    // without a listener an 'error' event ends the process.
    this.boss.on('error', (error) => {
      this.logger.error({ err: error }, 'queue error');
    });
    this.boss.on('warning', (warning) => {
      this.logger.warn({ warning: warning.message }, 'queue warning');
    });
    await this.boss.start();
    this.logger.info({ role: this.role }, 'queue started');
  }

  async onApplicationShutdown(): Promise<void> {
    if (this.role !== 'worker') return;
    const started = performance.now();
    // graceful: lets the jobs in flight finish, up to the timeout. close: false — the pool is
    // the application's, DatabaseLifecycle closes it.
    await this.boss.stop({ graceful: true, timeout: QUEUE_STOP_TIMEOUT_MS, close: false });
    this.logger.info({ ms: Math.round(performance.now() - started) }, 'queue stopped');
  }
}

/** One pg-boss instance per process on the application pool, shared by every module. */
@Global()
@Module({})
export class QueueModule {
  static forRoot(role: QueueRole): DynamicModule {
    return {
      module: QueueModule,
      providers: [
        { provide: QUEUE_ROLE, useValue: role },
        {
          provide: QUEUE,
          inject: [DATABASE_POOL, APP_CONFIG],
          useFactory: (pool: pg.Pool, config: AppConfig): PgBoss =>
            createBoss({ pool, role, releaseCheck: config.AMIN_RELEASE_CHECK }),
        },
        QueueService,
        QueueLifecycle,
      ],
      exports: [QUEUE, QueueService],
    };
  }
}
