import { setTimeout as sleep } from 'node:timers/promises';
import type { INestApplicationContext } from '@nestjs/common';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { QueueService } from '../src/queue/queue.module.js';
import { SYSTEM_WATCH_QUEUE, systemWatchQueue } from '../src/queue/queues.js';
import { SystemWatch } from '../src/system/system-watch.js';
import { createWorkerApp } from '../src/worker/create-worker-app.js';
import { createLogCapture } from './support/log-capture.js';

/**
 * The worker runs system.watch (stage 6, part 2): the handler is registered, the schedule is
 * written every minute, and a job ends with the counts of its run.
 */
describe('the job system.watch in the worker', () => {
  const capture = createLogCapture();
  let admin: pg.Client;
  let app: INestApplicationContext;

  beforeAll(async () => {
    admin = new pg.Client({ connectionString: inject('databaseUrl') });
    await admin.connect();
    const config = loadConfig({
      NODE_ENV: 'test',
      LOG_LEVEL: 'info',
      DATABASE_URL: inject('databaseUrl'),
    });
    app = await createWorkerApp(config, {
      logDestination: capture.destination,
      queuePollSeconds: 0.5,
      // Nothing outside the machine: no monitor, no domain.
      systemWatch: { pingKey: undefined, publicUrl: undefined },
    });
  });

  afterAll(async () => {
    await app.close();
    // An alert a run opened over the rows of other files is not theirs to see.
    await admin.query('DELETE FROM system_alerts');
    await admin.end();
  });

  it('registers the handler and writes the schedule of every minute', async () => {
    const registered = capture
      .entries()
      .find((entry) => entry['msg'] === 'job handlers registered');
    expect(registered?.['queues']).toContain(SYSTEM_WATCH_QUEUE);
    const { rows } = await admin.query<{ cron: string }>(
      `SELECT cron FROM pgboss.schedule WHERE name = $1`,
      [SYSTEM_WATCH_QUEUE],
    );
    expect(rows).toEqual([{ cron: '* * * * *' }]);
    expect(app.get(SystemWatch)).toBeInstanceOf(SystemWatch);
  });

  it('runs a job and keeps the counts of its run as the output', async () => {
    const queue = app.get(QueueService);
    // Without the key of the schedule: a job the schedule put in meanwhile does not refuse it.
    const id = await queue.enqueue(systemWatchQueue, {});
    expect(id).not.toBeNull();

    let job = await queue.findJob(systemWatchQueue, id!);
    for (let tries = 0; tries < 60 && job?.state !== 'completed'; tries += 1) {
      await sleep(250);
      job = await queue.findJob(systemWatchQueue, id!);
    }

    expect(job?.state).toBe('completed');
    // Whatever the other files of the run left in the shared database: counts only.
    expect(Object.keys(job?.output ?? {}).sort()).toEqual(['open', 'opened', 'resolved', 'unread']);
    expect(job?.output).toMatchObject({ unread: 0 });
  });
});
