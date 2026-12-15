import { setTimeout as sleep } from 'node:timers/promises';
import type { INestApplicationContext } from '@nestjs/common';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { runMigrations } from '../src/db/migrate.js';
import { ensureQueuesAt } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { DEAL_SWEEP_QUEUE, dealSweepQueue } from '../src/queue/queues.js';
import { createWorkerApp } from '../src/worker/create-worker-app.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { createLogCapture } from './support/log-capture.js';

/**
 * The worker runs deal.sweep (stage 8, part 2): the handler is registered, the schedule is written
 * every minute, and a job makes the deals. A database of its own: a sweep reads everything there is.
 */
describe('the job deal.sweep in the worker', () => {
  const capture = createLogCapture();
  let admin: pg.Client;
  let app: INestApplicationContext;
  let databaseName: string;

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    databaseName = database.name;
    await runMigrations(database.url);
    await ensureQueuesAt(database.url);
    admin = new pg.Client({ connectionString: database.url });
    await admin.connect();
    const config = loadConfig({
      NODE_ENV: 'test',
      LOG_LEVEL: 'info',
      DATABASE_URL: database.url,
    });
    app = await createWorkerApp(config, {
      logDestination: capture.destination,
      queuePollSeconds: 0.5,
      dealSweep: true,
      systemWatch: { pingKey: undefined, publicUrl: undefined },
    });
  });

  afterAll(async () => {
    await app.close();
    await admin.end();
    await dropDatabase(inject('adminUrl'), databaseName);
  });

  it('registers the handler and writes the schedule of every minute', async () => {
    const registered = capture
      .entries()
      .find((entry) => entry['msg'] === 'job handlers registered');
    expect(registered?.['queues']).toContain(DEAL_SWEEP_QUEUE);
    const { rows } = await admin.query<{ cron: string }>(
      `SELECT cron FROM pgboss.schedule WHERE name = $1`,
      [DEAL_SWEEP_QUEUE],
    );
    expect(rows).toEqual([{ cron: '* * * * *' }]);
  });

  it('runs a job: a conversation with a message gets a deal; counts are the output', async () => {
    const { rows: customer } = await admin.query<{ id: string }>(
      `INSERT INTO customers DEFAULT VALUES RETURNING id`,
    );
    const { rows: conversation } = await admin.query<{ id: string }>(
      `INSERT INTO conversations (customer_id, channel, mode, last_message_at, last_customer_message_at)
       VALUES ($1, 'whatsapp', 'ai', now(), now()) RETURNING id`,
      [customer[0]!.id],
    );
    await admin.query(
      `INSERT INTO messages (conversation_id, channel, direction, author, type, status, occurred_at)
       VALUES ($1, 'whatsapp', 'in', 'customer', 'text', 'received', now())`,
      [conversation[0]!.id],
    );

    const queue = app.get(QueueService);
    const id = await queue.enqueue(dealSweepQueue, {});
    expect(id).not.toBeNull();

    let job = await queue.findJob(dealSweepQueue, id!);
    for (let tries = 0; tries < 60 && job?.state !== 'completed'; tries += 1) {
      await sleep(250);
      job = await queue.findJob(dealSweepQueue, id!);
    }

    expect(job?.state).toBe('completed');
    // Stage 10, part 107: and the follow-ups the code keeps.
    expect(Object.keys(job?.output ?? {}).sort()).toEqual([
      'created',
      'failed',
      'followUps',
      'leads',
      'moved',
      'read',
      'stopped',
    ]);
    const { rows } = await admin.query('SELECT stage FROM deals WHERE conversation_id = $1', [
      conversation[0]!.id,
    ]);
    expect(rows).toEqual([{ stage: 'new_contact' }]);
  });
});
