import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import type { INestApplicationContext } from '@nestjs/common';
import type { PgBoss } from 'pg-boss';
import { afterAll, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { QUEUE, QueueService } from '../src/queue/queue.module.js';
import { DEAD_LETTER_QUEUE, defineQueue } from '../src/queue/queues.js';
import { TerminalJobError } from '../src/queue/terminal-job-error.js';
import { createWorkerApp } from '../src/worker/create-worker-app.js';
import { type JobHandler, jobHandler } from '../src/worker/job-runner.js';
import { createLogCapture } from './support/log-capture.js';

const HEARTBEAT_MS = 50;
const POLL_SECONDS = 0.5;

/** Queues that exist only in this test file. */
const echo = defineQueue<{ secret: string }>('test.echo', { retryLimit: 0 });
const flaky = defineQueue<{ attempt: string }>('test.flaky', { retryLimit: 1, retryDelay: 0 });
const slow = defineQueue<{ ms: number }>('test.slow', { retryLimit: 0 });
const lasting = defineQueue<{ attempt: string }>('test.lasting', { retryLimit: 3, retryDelay: 0 });
const counting = defineQueue<{ n: number }>('test.counting', { retryLimit: 0 });

describe('worker role with the queue', () => {
  const capture = createLogCapture();
  const seen: string[] = [];
  let slowFinished = false;
  let app: INestApplicationContext;
  let boss: PgBoss;
  let queue: QueueService;
  let heartbeatFile: string;
  let closed = false;

  const handlers: JobHandler[] = [
    jobHandler(echo, (job) => {
      seen.push(job.data.secret);
      return Promise.resolve();
    }),
    jobHandler(flaky, () => Promise.reject(new Error('flaky failure'))),
    jobHandler(lasting, () =>
      Promise.reject(new TerminalJobError(new Error('the token was refused'))),
    ),
    jobHandler(counting, (job) => Promise.resolve({ counted: job.data.n })),
    jobHandler(slow, async (job) => {
      await sleep(job.data.ms);
      slowFinished = true;
    }),
  ];

  beforeAll(async () => {
    heartbeatFile = join(await mkdtemp(join(tmpdir(), 'amin-heartbeat-')), 'alive');
    const config = {
      ...loadConfig({
        NODE_ENV: 'test',
        LOG_LEVEL: 'debug',
        DATABASE_URL: inject('databaseUrl'),
        WORKER_HEARTBEAT_FILE: heartbeatFile,
      }),
      WORKER_HEARTBEAT_MS: HEARTBEAT_MS,
    };
    app = await createWorkerApp(config, {
      logDestination: capture.destination,
      extraJobHandlers: handlers,
      queuePollSeconds: POLL_SECONDS,
    });
    boss = app.get<PgBoss>(QUEUE);
    queue = app.get(QueueService);
    for (const definition of [echo, flaky, slow, lasting, counting]) {
      await boss.createQueue(definition.name, definition.options);
    }
  });

  afterAll(async () => {
    if (!closed) await app.close();
    await rm(dirname(heartbeatFile), { recursive: true, force: true });
  });

  const entries = (msg: string) => capture.entries().filter((entry) => entry['msg'] === msg);

  it('starts the queue after the database and announces the handlers', () => {
    const messages = capture.entries().map((entry) => entry['msg']);

    expect(messages.indexOf('queue started')).toBeGreaterThan(-1);
    const registered = entries('job handlers registered');
    expect(registered).toHaveLength(1);
    expect(registered[0]).toMatchObject({ level: 30, context: 'JobRunner' });
    expect((registered[0]!['queues'] as string[]).sort()).toEqual(
      [
        'catalog.sync',
        'catalog.sync-all',
        'cleanup.run',
        'webhook.process',
        'media.fetch',
        'media.transcribe',
        'media.describe',
        'message.send',
        'whatsapp.contacts',
        'channel.watchdog',
        'channel.reconcile',
        'conversation.refresh',
        'ai.reply',
        echo.name,
        flaky.name,
        slow.name,
        lasting.name,
        counting.name,
      ].sort(),
    );
  });

  it.each([
    ['channel.watchdog', '* * * * *'],
    ['whatsapp.contacts', '*/10 * * * *'],
  ])('writes the schedule of %s with the key of its jobs', async (name, cron) => {
    const [schedule] = await boss.getSchedules(name);

    expect(schedule).toMatchObject({
      name,
      cron,
      timezone: 'UTC',
      options: { singletonKey: 'whatsapp' },
    });
  });

  it('runs a job and logs its outcome without its data', async () => {
    const id = await queue.enqueue(echo, { secret: 'payload-must-not-be-logged' });

    await vi.waitFor(() => expect(seen).toContain('payload-must-not-be-logged'), {
      timeout: 5_000,
    });

    const completed = entries('job completed').filter((entry) => entry['jobId'] === id);
    expect(completed).toHaveLength(1);
    expect(completed[0]).toMatchObject({ level: 30, context: 'JobRunner', queue: echo.name });
    expect(typeof completed[0]!['ms']).toBe('number');
    expect(capture.text()).not.toContain('payload-must-not-be-logged');
  });

  it('keeps what a handler gives back as the output of its job, found by its id or its key', async () => {
    const id = await queue.enqueue(counting, { n: 3 }, { singletonKey: 'counted' });

    await vi.waitFor(
      async () => {
        expect(await queue.findJob(counting, id!)).toMatchObject({
          id,
          state: 'completed',
          output: { counted: 3 },
        });
      },
      { timeout: 5_000, interval: 100 },
    );
    expect(await queue.findLatest(counting, 'counted')).toMatchObject({ id, state: 'completed' });
    expect(await queue.findLatest(counting, 'no such key')).toBeUndefined();
    expect(await queue.findJob(echo, id!)).toBeUndefined();
  });

  it('retries a failing job and then moves it to the dead-letter queue', async () => {
    const id = await queue.enqueue(flaky, { attempt: 'x' });

    await vi.waitFor(
      async () => {
        const dead = await boss.findJobs<{ attempt: string }>(DEAD_LETTER_QUEUE);
        expect(dead.some((job) => job.sourceId === id)).toBe(true);
      },
      { timeout: 15_000, interval: 200 },
    );

    const [original] = await boss.findJobs(flaky.name, { id: id! });
    expect(original).toMatchObject({ state: 'failed', retryCount: flaky.options.retryLimit });
    const failures = entries('job failed').filter((entry) => entry['jobId'] === id);
    expect(failures).toHaveLength(flaky.options.retryLimit! + 1);
    expect(failures[0]).toMatchObject({ level: 40, attempt: 1, attempts: 2, queue: flaky.name });
    expect(failures[0]!['err']).toMatchObject({ message: 'flaky failure' });
    // The last attempt is an error: nothing will retry this job on its own.
    expect(failures[1]).toMatchObject({ level: 50, attempt: 2, attempts: 2 });
  });

  it('sends a job that fails for good to the dead-letter queue at once, without its retries', async () => {
    const id = await queue.enqueue(lasting, { attempt: 'x' });

    await vi.waitFor(
      async () => {
        const dead = await boss.findJobs<{ attempt: string }>(DEAD_LETTER_QUEUE);
        expect(dead.find((job) => job.sourceId === id)).toMatchObject({
          sourceName: lasting.name,
          data: { attempt: 'x' },
        });
      },
      { timeout: 10_000, interval: 200 },
    );

    const [original] = await boss.findJobs(lasting.name, { id: id! });
    expect(original).toMatchObject({ state: 'failed', retryCount: 0 });
    const failures = entries('job failed').filter((entry) => entry['jobId'] === id);
    expect(failures).toHaveLength(1);
    expect(failures[0]).toMatchObject({ level: 50, terminal: true, attempt: 1, attempts: 4 });
    expect(failures[0]!['err']).toMatchObject({ message: 'the token was refused' });
  });

  it('writes the heartbeat file on every beat', async () => {
    await vi.waitFor(async () => {
      const written = await readFile(heartbeatFile, 'utf8');
      expect(written).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    });
  });

  it('stops the queue after the running job and before the pool closes', async () => {
    await queue.enqueue(slow, { ms: 1_500 });
    await vi.waitFor(
      async () => {
        const [job] = await boss.findJobs(slow.name);
        expect(job?.state).toBe('active');
      },
      { timeout: 5_000, interval: 100 },
    );

    const started = performance.now();
    await app.close();
    closed = true;

    expect(slowFinished).toBe(true);
    expect(performance.now() - started).toBeGreaterThan(500);
    const messages = capture.entries().map((entry) => entry['msg']);
    const queueStopped = messages.indexOf('queue stopped');
    const poolClosed = messages.indexOf('database pool closed');
    expect(queueStopped).toBeGreaterThan(-1);
    expect(poolClosed).toBeGreaterThan(queueStopped);
    expect(messages.indexOf('worker stopped')).toBeLessThan(poolClosed);
  });
});
