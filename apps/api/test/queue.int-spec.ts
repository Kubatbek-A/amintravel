import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import type pg from 'pg';
import type { PgBoss } from 'pg-boss';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hashPassword } from '../src/auth/password.js';
import { type Db, withTransaction } from '../src/db/client.js';
import { DATABASE, DATABASE_POOL } from '../src/db/database.module.js';
import { managers } from '../src/db/schema.js';
import { QUEUE, QueueService } from '../src/queue/queue.module.js';
import { defineQueue } from '../src/queue/queues.js';
import { createTestApp } from './support/create-test-app.js';
import { createLogCapture } from './support/log-capture.js';

/** A queue that exists only in this test: created here, never in the registry. */
const greetings = defineQueue<{ to: string }>('test.greetings', { retryLimit: 0 });

describe('queue in the web role', () => {
  const log = createLogCapture();
  let app: NestFastifyApplication;
  let db: Db;
  let pool: pg.Pool;
  let boss: PgBoss;
  let queue: QueueService;
  let closed = false;

  beforeAll(async () => {
    app = await createTestApp({ logLevel: 'info', logDestination: log.destination });
    db = app.get<Db>(DATABASE);
    pool = app.get<pg.Pool>(DATABASE_POOL);
    boss = app.get<PgBoss>(QUEUE);
    queue = app.get(QueueService);
    await boss.createQueue(greetings.name, greetings.options);
  });

  afterAll(async () => {
    if (!closed) await app.close();
  });

  it('is ready without starting the boss: the web role only sends', async () => {
    const ready = log.entries().filter((entry) => entry['msg'] === 'queue ready');

    expect(ready).toHaveLength(1);
    expect(ready[0]).toMatchObject({ level: 30, context: 'QueueModule', role: 'web' });
    expect(log.entries().some((entry) => entry['msg'] === 'queue started')).toBe(false);
    // No instance registered, no maintenance running: nothing of this process in the registry.
    const instances = await pool.query<{ count: string }>(
      "SELECT count(*) FROM pgboss.instance WHERE name = 'amin-web' AND stopped_on IS NULL",
    );
    expect(instances.rows[0]!.count).toBe('0');
  });

  it('puts a job in the queue with its data', async () => {
    const id = await queue.enqueue(greetings, { to: 'Ana' });

    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    const [job] = await boss.findJobs<{ to: string }>(greetings.name, { id: id! });
    expect(job).toMatchObject({ name: greetings.name, data: { to: 'Ana' }, state: 'created' });
  });

  it('puts the job in the same transaction as the data: a rollback removes both', async () => {
    const username = `queued-${Date.now()}`;
    const passwordHash = await hashPassword('irrelevant-password-1');

    const failed = await withTransaction(pool, async (tx) => {
      await tx.insert(managers).values({ username, name: 'Queued', passwordHash, role: 'manager' });
      const id = await queue.enqueue(greetings, { to: username }, { tx });
      expect(id).toBeTruthy();
      throw new Error('rolled back on purpose');
    }).then(
      () => undefined,
      (error: unknown) => error,
    );

    expect((failed as Error).message).toBe('rolled back on purpose');
    expect(await db.select().from(managers).where(eq(managers.username, username))).toHaveLength(0);
    const jobs = await boss.findJobs<{ to: string }>(greetings.name);
    expect(jobs.filter((job) => job.data.to === username)).toHaveLength(0);
  });

  it('commits the job together with the data', async () => {
    const username = `committed-${Date.now()}`;
    const passwordHash = await hashPassword('irrelevant-password-1');

    await withTransaction(pool, async (tx) => {
      await tx
        .insert(managers)
        .values({ username, name: 'Committed', passwordHash, role: 'manager' });
      await queue.enqueue(greetings, { to: username }, { tx });
    });

    expect(await db.select().from(managers).where(eq(managers.username, username))).toHaveLength(1);
    const jobs = await boss.findJobs<{ to: string }>(greetings.name);
    expect(jobs.filter((job) => job.data.to === username)).toHaveLength(1);
  });

  it('refuses a job for a queue that does not exist', async () => {
    const ghost = defineQueue<Record<string, never>>('test.ghost', {});

    await expect(queue.enqueue(ghost, {})).rejects.toThrow(/does not exist/);
  });

  it('closes cleanly: nothing to stop in the web role, no error lines', async () => {
    await app.close();
    closed = true;

    const messages = log.entries().map((entry) => entry['msg']);
    expect(messages).not.toContain('queue stopped');
    expect(messages).toContain('database pool closed');
    expect(log.entries().filter((entry) => Number(entry['level']) >= 50)).toEqual([]);
  });
});
