import { setTimeout as sleep } from 'node:timers/promises';
import type { INestApplicationContext } from '@nestjs/common';
import pg from 'pg';
import type { PgBoss } from 'pg-boss';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { QUEUE, QueueService } from '../src/queue/queue.module.js';
import { defineQueue } from '../src/queue/queues.js';
import { createWorkerApp } from '../src/worker/create-worker-app.js';
import { jobHandler } from '../src/worker/job-runner.js';
import { createLogCapture } from './support/log-capture.js';

const POLL_SECONDS = 0.5;

/** A queue that exists only in this test file. */
const probe = defineQueue<Record<string, never>>('test.release-check', { retryLimit: 0 });

/**
 * The candidate worker of a deployment (`AMIN_RELEASE_CHECK=1`) runs next to the live one: it must
 * start its queue and register, but take no job and leave the schedules as the live worker wrote
 * them.
 */
describe('worker in a release check', () => {
  const capture = createLogCapture();
  const handled: string[] = [];
  let admin: pg.Client;
  let app: INestApplicationContext;

  beforeAll(async () => {
    admin = new pg.Client({ connectionString: inject('databaseUrl') });
    await admin.connect();
    // What the live worker wrote; the candidate must neither add to it nor change it.
    await admin.query('DELETE FROM pgboss.schedule');
    const config = loadConfig({
      NODE_ENV: 'test',
      LOG_LEVEL: 'debug',
      DATABASE_URL: inject('databaseUrl'),
      AMIN_RELEASE_CHECK: '1',
    });
    app = await createWorkerApp(config, {
      logDestination: capture.destination,
      queuePollSeconds: POLL_SECONDS,
      extraJobHandlers: [
        jobHandler(probe, (job) => {
          handled.push(job.id);
          return Promise.resolve();
        }),
      ],
    });
    await app.get<PgBoss>(QUEUE).createQueue(probe.name, probe.options);
  });

  afterAll(async () => {
    await app.close();
    await admin.end();
  });

  it('says once that it takes no jobs, naming the queues it leaves alone', () => {
    const lines = capture
      .entries()
      .filter((entry) => entry['msg'] === 'release check: no jobs taken and no schedules written');

    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ level: 30, context: 'JobRunner' });
    expect(lines[0]!['queues']).toContain(probe.name);
    // The alerts of the platform are the running release's too (stage 6, part 2).
    expect(lines[0]!['queues']).toContain('system.watch');
    // The stages of the deals too (stage 8, part 2).
    expect(lines[0]!['queues']).toContain('deal.sweep');
    const messages = capture.entries().map((entry) => entry['msg']);
    expect(messages).toContain('queue started');
    expect(messages).not.toContain('job handlers registered');
    expect(messages).not.toContain('schedules ensured');
  });

  it('registers its instance under a name of its own', async () => {
    const instances = await admin.query<{ name: string }>(
      'SELECT name FROM pgboss.instance WHERE stopped_on IS NULL ORDER BY name',
    );

    expect(instances.rows.map((row) => row.name)).toContain('amin-worker-release-check');
  });

  it('takes no job', async () => {
    const id = await app.get(QueueService).enqueue(probe, {});

    // Many poll intervals: a worker that polled this queue would have taken the job by now.
    await sleep(POLL_SECONDS * 1_000 * 4);

    expect(handled).toEqual([]);
    const [job] = await app.get<PgBoss>(QUEUE).findJobs(probe.name, { id: id! });
    expect(job?.state).toBe('created');
  });

  it('writes no schedule', async () => {
    const schedules = await admin.query('SELECT name FROM pgboss.schedule');

    expect(schedules.rows).toEqual([]);
  });
});
