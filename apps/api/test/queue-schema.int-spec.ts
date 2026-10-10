import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { sql } from 'drizzle-orm';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE, DATABASE_POOL } from '../src/db/database.module.js';
import {
  createBoss,
  ensureQueues,
  PGBOSS_SCHEMA,
  PGBOSS_SCHEMA_VERSION,
} from '../src/queue/pg-boss.js';
import {
  APP_QUEUES,
  CLEANUP_QUEUE,
  DEAD_LETTER_QUEUE,
  DEAD_LETTER_RETENTION_SECONDS,
  QUEUE_DEFAULTS,
} from '../src/queue/queues.js';
import { createTestApp } from './support/create-test-app.js';

describe('queue storage', () => {
  let app: NestFastifyApplication;
  let db: Db;
  let pool: pg.Pool;

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get<Db>(DATABASE);
    pool = app.get<pg.Pool>(DATABASE_POOL);
  });

  afterAll(async () => {
    await app.close();
  });

  it('is installed by the migrations, at the version this pg-boss expects', async () => {
    const version = await db.execute<{ version: number }>(
      sql`SELECT version FROM ${sql.identifier(PGBOSS_SCHEMA)}.version`,
    );

    expect(version.rows[0]?.version).toBe(PGBOSS_SCHEMA_VERSION);
  });

  it('starts a boss over the application pool without migrating', async () => {
    const boss = createBoss({ pool, role: 'web' });

    await boss.start();
    try {
      await expect(boss.isInstalled()).resolves.toBe(true);
      await expect(boss.schemaVersion()).resolves.toBe(PGBOSS_SCHEMA_VERSION);
    } finally {
      await boss.stop({ graceful: true, close: false });
    }
  });

  it('creates every queue of the registry with its options, and again without changing them', async () => {
    const boss = createBoss({ pool, role: 'web' });
    await boss.start();
    try {
      await ensureQueues(boss);
      await ensureQueues(boss);

      // Other test files create queues of their own in the shared run database: the registry's
      // queues must all be there, whatever else is.
      const queues = await boss.getQueues();
      const names = queues.map((queue) => queue.name);
      for (const queue of APP_QUEUES) expect(names).toContain(queue.name);
      const cleanup = queues.find((queue) => queue.name === CLEANUP_QUEUE);
      expect(cleanup).toMatchObject({
        retryLimit: QUEUE_DEFAULTS.retryLimit,
        retryDelay: QUEUE_DEFAULTS.retryDelay,
        retryBackoff: QUEUE_DEFAULTS.retryBackoff,
        expireInSeconds: QUEUE_DEFAULTS.expireInSeconds,
        deadLetter: QUEUE_DEFAULTS.deadLetter,
      });
    } finally {
      await boss.stop({ graceful: true, close: false });
    }
  });

  it('brings an existing queue up to the registry options', async () => {
    const boss = createBoss({ pool, role: 'web' });
    await boss.start();
    try {
      await boss.updateQueue(CLEANUP_QUEUE, { retryLimit: 9 });

      await ensureQueues(boss);

      const cleanup = await boss.getQueue(CLEANUP_QUEUE);
      expect(cleanup?.retryLimit).toBe(QUEUE_DEFAULTS.retryLimit);
    } finally {
      await boss.stop({ graceful: true, close: false });
    }
  });

  it('keeps failed jobs in the dead-letter queue for a year, not the default two weeks', async () => {
    const boss = createBoss({ pool, role: 'web' });
    await boss.start();
    try {
      const deadLetter = await boss.getQueue(DEAD_LETTER_QUEUE);
      expect(deadLetter).toMatchObject({
        retryLimit: 0,
        retentionSeconds: DEAD_LETTER_RETENTION_SECONDS,
      });
    } finally {
      await boss.stop({ graceful: true, close: false });
    }
  });

  it('ensures a queue with a creation-only policy again without failing', async () => {
    const boss = createBoss({ pool, role: 'web' });
    await boss.start();
    try {
      const singleton = { name: 'test.singleton', options: { policy: 'singleton' as const } };

      await ensureQueues(boss, [singleton]);
      await ensureQueues(boss, [singleton]);

      expect((await boss.getQueue('test.singleton'))?.policy).toBe('singleton');
    } finally {
      await boss.stop({ graceful: true, close: false });
    }
  });

  it('creates a queue again whose policy changed, when its definition allows it', async () => {
    const boss = createBoss({ pool, role: 'web' });
    await boss.start();
    try {
      const name = 'test.recreated';
      await ensureQueues(boss, [{ name, options: { policy: 'exclusive' } }]);
      await boss.schedule(name, '*/10 * * * *', null, { tz: 'UTC' });
      await boss.send(name, {});

      await ensureQueues(boss, [
        { name, options: { policy: 'stately' }, recreateOnPolicyChange: true },
      ]);

      expect((await boss.getQueue(name))?.policy).toBe('stately');
      // Its jobs and schedules went with the old queue; the worker writes its schedules again.
      expect(await boss.getSchedules(name)).toEqual([]);
      expect((await boss.getQueue(name))?.queuedCount).toBe(0);
    } finally {
      await boss.deleteQueue('test.recreated');
      await boss.stop({ graceful: true, close: false });
    }
  });

  it('refuses to migrate a queue whose policy changed under the same name otherwise', async () => {
    const boss = createBoss({ pool, role: 'web' });
    await boss.start();
    try {
      const name = 'test.renamed';
      await ensureQueues(boss, [{ name, options: { policy: 'exclusive' } }]);

      await expect(ensureQueues(boss, [{ name, options: { policy: 'stately' } }])).rejects.toThrow(
        'the policy of the queue test.renamed changed from exclusive to stately: give the queue a new name',
      );
      expect((await boss.getQueue(name))?.policy).toBe('exclusive');
    } finally {
      await boss.deleteQueue('test.renamed');
      await boss.stop({ graceful: true, close: false });
    }
  });

  it('opens no connection of its own: pg-boss works through the application pool', async () => {
    const boss = createBoss({ pool, role: 'web' });
    await boss.start();
    await boss.stop({ graceful: true, close: false });

    // pg-boss names the connections of a pool it creates itself `pgboss…`; there must be none.
    const own = await pool.query<{ count: string }>(
      "SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND application_name LIKE 'pgboss%'",
    );
    expect(own.rows[0]!.count).toBe('0');
  });
});
