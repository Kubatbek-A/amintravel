import { randomBytes } from 'node:crypto';
import type { INestApplicationContext } from '@nestjs/common';
import { eq, inArray } from 'drizzle-orm';
import type { PgBoss } from 'pg-boss';
import { afterAll, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import { LOGIN_WINDOW_MS } from '../src/auth/login-attempts.service.js';
import { hashPassword } from '../src/auth/password.js';
import { SESSION_ABSOLUTE_MS, SESSION_IDLE_MS } from '../src/auth/sessions.service.js';
import { loadConfig } from '../src/config/config.js';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { loginAttempts, managers, managerSessions } from '../src/db/schema.js';
import { QUEUE, QueueService } from '../src/queue/queue.module.js';
import { APP_SCHEDULES, CLEANUP_CRON, CLEANUP_QUEUE, cleanupQueue } from '../src/queue/queues.js';
import { CleanupService } from '../src/worker/cleanup.service.js';
import { createWorkerApp } from '../src/worker/create-worker-app.js';
import { createLogCapture } from './support/log-capture.js';

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const runId = randomBytes(3).toString('hex');
const username = (tag: string): string => `cleanup-${runId}-${tag}`;

describe('cleanup job', () => {
  const capture = createLogCapture();
  let app: INestApplicationContext;
  let db: Db;
  let boss: PgBoss;
  let cleanup: CleanupService;

  beforeAll(async () => {
    const config = loadConfig({
      NODE_ENV: 'test',
      LOG_LEVEL: 'info',
      DATABASE_URL: inject('databaseUrl'),
    });
    app = await createWorkerApp(config, {
      logDestination: capture.destination,
      queuePollSeconds: 0.5,
    });
    db = app.get<Db>(DATABASE);
    boss = app.get<PgBoss>(QUEUE);
    cleanup = app.get(CleanupService);
  });

  afterAll(async () => {
    await app.close();
  });

  const seedManager = async (tag: string, active = true): Promise<string> => {
    const [manager] = await db
      .insert(managers)
      .values({
        username: username(tag),
        name: tag,
        passwordHash: await hashPassword('irrelevant-password-1'),
        role: 'manager',
        active,
      })
      .returning({ id: managers.id });
    return manager!.id;
  };
  const seedSession = async (
    managerId: string,
    fields: { expiresAt: Date; createdAt?: Date },
  ): Promise<string> => {
    const [session] = await db
      .insert(managerSessions)
      .values({
        managerId,
        tokenHash: randomBytes(32).toString('hex'),
        expiresAt: fields.expiresAt,
        ...(fields.createdAt === undefined ? {} : { createdAt: fields.createdAt }),
      })
      .returning({ id: managerSessions.id });
    return session!.id;
  };

  it('removes old login attempts and expired, overaged or orphaned sessions, and keeps the rest', async () => {
    const now = new Date();
    const activeManager = await seedManager('active');
    const inactiveManager = await seedManager('inactive', false);
    await db.insert(loginAttempts).values([
      {
        username: username('old'),
        ip: '192.0.2.1',
        succeeded: false,
        createdAt: new Date(now.getTime() - LOGIN_WINDOW_MS - MINUTE_MS),
      },
      {
        username: username('fresh'),
        ip: '192.0.2.2',
        succeeded: false,
        createdAt: new Date(now.getTime() - MINUTE_MS),
      },
    ]);
    const expired = await seedSession(activeManager, {
      expiresAt: new Date(now.getTime() - MINUTE_MS),
    });
    const overaged = await seedSession(activeManager, {
      expiresAt: new Date(now.getTime() + DAY_MS),
      createdAt: new Date(now.getTime() - SESSION_ABSOLUTE_MS - DAY_MS),
    });
    const orphaned = await seedSession(inactiveManager, {
      expiresAt: new Date(now.getTime() + DAY_MS),
    });
    const kept = await seedSession(activeManager, {
      expiresAt: new Date(now.getTime() + SESSION_IDLE_MS),
    });

    // The persisted `*/15` schedule may run a cleanup between seeding and this call, so the
    // returned counts are not asserted: the rows below are what the test checks.
    await cleanup.run(now);

    const attempts = await db
      .select({ username: loginAttempts.username })
      .from(loginAttempts)
      .where(inArray(loginAttempts.username, [username('old'), username('fresh')]));
    expect(attempts.map((row) => row.username)).toEqual([username('fresh')]);
    const sessions = await db
      .select({ id: managerSessions.id })
      .from(managerSessions)
      .where(inArray(managerSessions.id, [expired, overaged, orphaned, kept]));
    expect(sessions.map((row) => row.id)).toEqual([kept]);
    const done = capture.entries().filter((entry) => entry['msg'] === 'cleanup done');
    expect(done.length).toBeGreaterThanOrEqual(1);
    expect(done.at(-1)).toMatchObject({ level: 30, context: 'CleanupService' });
    expect(typeof done.at(-1)!['loginAttempts']).toBe('number');
    expect(typeof done.at(-1)!['sessions']).toBe('number');
  });

  it('is registered as a scheduled job of the queue', async () => {
    const schedules = await boss.getSchedules(CLEANUP_QUEUE);

    expect(schedules).toHaveLength(1);
    expect(schedules[0]).toMatchObject({
      name: CLEANUP_QUEUE,
      cron: CLEANUP_CRON,
      timezone: 'UTC',
    });
    expect(APP_SCHEDULES).toContainEqual({ queue: CLEANUP_QUEUE, cron: CLEANUP_CRON });
    const ensured = capture.entries().filter((entry) => entry['msg'] === 'schedules ensured');
    expect(ensured).toHaveLength(1);
  });

  it('runs through the queue like any other job', async () => {
    const id = await app.get(QueueService).enqueue(cleanupQueue, {});

    await vi.waitFor(
      () => {
        const completed = capture
          .entries()
          .filter((entry) => entry['msg'] === 'job completed' && entry['jobId'] === id);
        expect(completed).toHaveLength(1);
        expect(completed[0]).toMatchObject({ queue: CLEANUP_QUEUE });
      },
      { timeout: 5_000, interval: 100 },
    );
    const [job] = await boss.findJobs(CLEANUP_QUEUE, { id: id! });
    expect(job?.state).toBe('completed');
    const inactive = await db
      .select()
      .from(managers)
      .where(eq(managers.username, username('inactive')));
    expect(inactive).toHaveLength(1);
  });
});
