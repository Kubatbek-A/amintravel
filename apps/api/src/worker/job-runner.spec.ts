import type { PinoLogger } from 'nestjs-pino';
import type { PgBoss } from 'pg-boss';
import { describe, expect, it } from 'vitest';
import type { AppConfig } from '../config/config.js';
import { defineQueue, type QueueDefinition } from '../queue/queues.js';
import { jobHandler, JobRunner } from './job-runner.js';

describe('the job runner', () => {
  it('works each queue with as many jobs at once as the queue allows, one by default', async () => {
    const works: { name: string; localConcurrency: number }[] = [];
    const boss = {
      work: (name: string, options: { localConcurrency: number }) => {
        works.push({ name, localConcurrency: options.localConcurrency });
        return Promise.resolve('worker');
      },
      schedule: () => Promise.resolve(),
    } as unknown as PgBoss;
    const plain = defineQueue<object>('test.plain', {});
    const wide: QueueDefinition<object> = {
      ...defineQueue<object>('test.wide', {}),
      concurrency: 3,
    };
    const logger = {
      info: () => undefined,
      warn: () => undefined,
      error: () => undefined,
    } as unknown as PinoLogger;
    const runner = new JobRunner(
      boss,
      [jobHandler(plain, () => Promise.resolve()), jobHandler(wide, () => Promise.resolve())],
      { queuePollSeconds: 1 },
      { AMIN_RELEASE_CHECK: false } as AppConfig,
      logger,
    );

    await runner.onApplicationBootstrap();

    expect(works).toEqual([
      { name: 'test.plain', localConcurrency: 1 },
      { name: 'test.wide', localConcurrency: 3 },
    ]);
  });
});
