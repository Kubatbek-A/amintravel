import type { PinoLogger } from 'nestjs-pino';
import type { JobResult, JobWithMetadata, PgBoss } from 'pg-boss';
import { describe, expect, it } from 'vitest';
import type { AppConfig } from '../config/config.js';
import { defineQueue, type QueueDefinition } from '../queue/queues.js';
import { inSentOrder, type JobHandler, jobHandler, JobRunner } from './job-runner.js';

type BatchHandler = (jobs: JobWithMetadata[]) => Promise<JobResult[]>;

/** A boss that records what each queue is worked with, and keeps the handler of each. */
function recordingBoss() {
  const works: { name: string; options: Record<string, unknown> }[] = [];
  const batches = new Map<string, BatchHandler>();
  const boss = {
    work: (name: string, options: Record<string, unknown>, handler: BatchHandler) => {
      works.push({ name, options });
      batches.set(name, handler);
      return Promise.resolve('worker');
    },
    schedule: () => Promise.resolve(),
  } as unknown as PgBoss;
  return { boss, works, batches };
}

const logger = {
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
} as unknown as PinoLogger;

async function started(boss: PgBoss, handlers: JobHandler[]): Promise<void> {
  await new JobRunner(
    boss,
    handlers,
    { queuePollSeconds: 1 },
    { AMIN_RELEASE_CHECK: false } as AppConfig,
    logger,
  ).onApplicationBootstrap();
}

/** A job of `queue` as pg-boss hands it over, sent at `second`, on its first attempt of four. */
const jobOf = (queue: string, id: string, second: number) =>
  ({
    id,
    name: queue,
    data: {},
    priority: 0,
    createdOn: new Date(Date.UTC(2026, 9, 15, 19, 35, second)),
    retryCount: 0,
    retryLimit: 3,
  }) as unknown as JobWithMetadata;

describe('the job runner', () => {
  it('works each queue with as many jobs at once as the queue allows, one by default', async () => {
    const { boss, works } = recordingBoss();
    const plain = defineQueue<object>('test.plain', {});
    const wide: QueueDefinition<object> = {
      ...defineQueue<object>('test.wide', {}),
      concurrency: 3,
    };

    await started(boss, [
      jobHandler(plain, () => Promise.resolve()),
      jobHandler(wide, () => Promise.resolve()),
    ]);

    expect(
      works.map(({ name, options }) => ({ name, localConcurrency: options['localConcurrency'] })),
    ).toEqual([
      { name: 'test.plain', localConcurrency: 1 },
      { name: 'test.wide', localConcurrency: 3 },
    ]);
  });

  it('fetches a queue in batches when it says so, and the next batch at once while they come full', async () => {
    const { boss, works } = recordingBoss();
    const plain = defineQueue<object>('test.plain', {});
    const batched: QueueDefinition<object> = {
      ...defineQueue<object>('test.batched', {}),
      batchSize: 25,
    };

    await started(boss, [
      jobHandler(plain, () => Promise.resolve()),
      jobHandler(batched, () => Promise.resolve()),
    ]);

    expect(
      works.map(({ name, options }) => ({
        name,
        batchSize: options['batchSize'],
        burstWhenBatchFull: options['burstWhenBatchFull'],
        perJobResults: options['perJobResults'],
      })),
    ).toEqual([
      { name: 'test.plain', batchSize: 1, burstWhenBatchFull: false, perJobResults: true },
      { name: 'test.batched', batchSize: 25, burstWhenBatchFull: true, perJobResults: true },
    ]);
  });

  it('runs a batch one job after another in the order sent, whatever order it came in; a failing job fails alone', async () => {
    const { boss, batches } = recordingBoss();
    const batched: QueueDefinition<object> = {
      ...defineQueue<object>('test.batched', {}),
      batchSize: 3,
    };
    const ran: string[] = [];
    const failure = new Error('the second fails');
    let running = 0;
    await started(boss, [
      jobHandler(batched, async (job) => {
        running += 1;
        expect(running).toBe(1);
        ran.push(job.id);
        await Promise.resolve();
        running -= 1;
        if (job.id === 'b') throw failure;
        return { done: job.id };
      }),
    ]);

    // pg-boss hands a batch over in the order its UPDATE returns the rows.
    const results = await batches.get('test.batched')!([
      jobOf('test.batched', 'c', 3),
      jobOf('test.batched', 'a', 1),
      jobOf('test.batched', 'b', 2),
    ]);

    expect(ran).toEqual(['a', 'b', 'c']);
    expect(results).toEqual([
      { id: 'a', status: 'completed', output: { done: 'a' } },
      { id: 'b', status: 'failed', output: failure },
      { id: 'c', status: 'completed', output: { done: 'c' } },
    ]);
  });

  it('stops a batch whose time is over: the rest are retried, and must not run beside the retries', async () => {
    const { boss, batches } = recordingBoss();
    const batched: QueueDefinition<object> = {
      ...defineQueue<object>('test.batched', {}),
      batchSize: 2,
    };
    const ran: string[] = [];
    await started(boss, [
      jobHandler(batched, (job) => {
        ran.push(job.id);
        return Promise.resolve({ done: job.id });
      }),
    ]);
    const expired = { ...jobOf('test.batched', 'b', 2), signal: AbortSignal.abort() };

    const results = await batches.get('test.batched')!([jobOf('test.batched', 'a', 1), expired]);

    expect(ran).toEqual(['a']);
    expect(results).toEqual([{ id: 'a', status: 'completed', output: { done: 'a' } }]);
  });

  it('orders a batch by priority, then by the time each job was sent', () => {
    const job = (id: string, priority: number, second: number) => ({
      id,
      priority,
      createdOn: new Date(Date.UTC(2026, 9, 15, 19, 35, second)),
    });

    expect(
      inSentOrder([job('late', 0, 9), job('urgent', 5, 9), job('early', 0, 1)]).map((j) => j.id),
    ).toEqual(['urgent', 'early', 'late']);
  });
});
