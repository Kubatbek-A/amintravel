import { randomBytes } from 'node:crypto';
import {
  ApiErrorSchema,
  DeadLetterJobsResponseSchema,
  DeleteDeadLetterJobResponseSchema,
  ErrorLogSummarySchema,
  RedriveResponseSchema,
  SupplierErrorsResponseSchema,
} from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, sql } from 'drizzle-orm';
import type { PgBoss } from 'pg-boss';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { suppliers } from '../src/db/schema.js';
import { QUEUE } from '../src/queue/queue.module.js';
import { DEAD_LETTER_QUEUE } from '../src/queue/queues.js';
import { SupplierErrorStore } from '../src/suppliers/supplier-error-store.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { createLogCapture } from './support/log-capture.js';

type Method = 'GET' | 'POST' | 'DELETE';

const runId = randomBytes(3).toString('hex');
/** A queue of this file only, whose failed jobs land in the dead-letter queue. */
const QUEUE_NAME = `test.errors-api-${runId}`;
const MISSING = '0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';
const HOUR_MS = 60 * 60 * 1000;

describe('the «Ошибки» routes', () => {
  const log = createLogCapture();
  let app: NestFastifyApplication;
  let db: Db;
  let boss: PgBoss;
  let admin: SignedInManager;
  let supplierId: string;

  const call = (method: Method, url: string, cookie: string | undefined) =>
    app.inject({
      method,
      url: `/api${url}`,
      headers: cookie === undefined ? {} : { cookie },
    });
  const errorOf = (res: { json: () => unknown }) => ApiErrorSchema.parse(res.json());
  /** A job of the test queue that failed for good; its id in the dead-letter queue. */
  const deadLetter = async (data: object): Promise<string> => {
    const sourceId = await boss.send(QUEUE_NAME, data);
    const [job] = await boss.fetch(QUEUE_NAME);
    await boss.fail(QUEUE_NAME, job!.id, { name: 'Error', message: 'it broke' });
    const { rows } = await db.execute<{ id: string }>(
      sql`SELECT id FROM pgboss.job WHERE name = ${DEAD_LETTER_QUEUE} AND source_id = ${sourceId}::uuid`,
    );
    return rows[0]!.id;
  };

  beforeAll(async () => {
    app = await createTestApp({ logLevel: 'info', logDestination: log.destination });
    db = app.get<Db>(DATABASE);
    boss = app.get<PgBoss>(QUEUE);
    admin = await signIn(app, { role: 'admin' });
    const [row] = await db
      .insert(suppliers)
      .values({ code: 'test-errors-api', name: 'Test Errors API', adapter: 'samo', envIndex: 9 })
      .returning({ id: suppliers.id });
    supplierId = row!.id;
    const now = Date.now();
    await app.get(SupplierErrorStore).insert(
      [3, 2, 1].map((hoursAgo, index) => ({
        supplierId,
        action: 'SearchTour_PRICES',
        code: index === 2 ? ('auth' as const) : ('timeout' as const),
        samoCode: null,
        httpStatus: index === 2 ? 403 : null,
        detail: null,
        durationMs: 100,
        occurredAt: new Date(now - hoursAgo * HOUR_MS),
      })),
    );
    await boss.createQueue(QUEUE_NAME, { retryLimit: 0, deadLetter: DEAD_LETTER_QUEUE });
  });

  afterAll(async () => {
    await db.delete(suppliers).where(eq(suppliers.code, 'test-errors-api'));
    await db.execute(
      sql`DELETE FROM pgboss.job WHERE name = ${DEAD_LETTER_QUEUE} AND source_name = ${QUEUE_NAME}`,
    );
    await boss.deleteQueue(QUEUE_NAME);
    await app.close();
  });

  describe('access', () => {
    const routes: [Method, string][] = [
      ['GET', '/errors/summary'],
      ['GET', '/errors/suppliers'],
      ['GET', '/errors/jobs'],
      ['POST', `/errors/jobs/${MISSING}/redrive`],
      ['DELETE', `/errors/jobs/${MISSING}`],
    ];

    it.each(routes)('%s %s needs a session', async (method, url) => {
      const res = await call(method, url, undefined);

      expect(res.statusCode).toBe(401);
    });

    it.each(routes)('%s %s is refused to a manager without the admin role', async (method, url) => {
      const manager = await signIn(app, { role: 'manager' });

      const res = await call(method, url, manager.cookie);

      expect(res.statusCode).toBe(403);
      expect(errorOf(res).code).toBe('FORBIDDEN');
    });

    it('refuses a redrive sent from another site', async () => {
      const id = await deadLetter({ attempt: 'cross-site' });

      const res = await app.inject({
        method: 'POST',
        url: `/api/errors/jobs/${id}/redrive`,
        headers: { cookie: admin.cookie, origin: 'https://evil.example' },
      });

      expect(res.statusCode).toBe(403);
      expect(errorOf(res).code).toBe('CROSS_SITE_REQUEST');
      const left = DeadLetterJobsResponseSchema.parse(
        (await call('GET', `/errors/jobs?source=${QUEUE_NAME}`, admin.cookie)).json(),
      );
      expect(left.jobs.map((job) => job.id)).toContain(id);
    });

    it('refuses a delete sent from another site', async () => {
      const id = await deadLetter({ attempt: 'cross-site-delete' });

      const res = await app.inject({
        method: 'DELETE',
        url: `/api/errors/jobs/${id}`,
        headers: { cookie: admin.cookie, origin: 'https://evil.example' },
      });

      expect(res.statusCode).toBe(403);
      expect(errorOf(res).code).toBe('CROSS_SITE_REQUEST');
      const left = DeadLetterJobsResponseSchema.parse(
        (await call('GET', `/errors/jobs?source=${QUEUE_NAME}`, admin.cookie)).json(),
      );
      expect(left.jobs.map((job) => job.id)).toContain(id);
    });
  });

  it('GET /api/errors/summary counts the failures of each supplier and the waiting jobs', async () => {
    await deadLetter({ attempt: 'summary' });

    const res = await call('GET', '/errors/summary', admin.cookie);

    expect(res.statusCode).toBe(200);
    const summary = ErrorLogSummarySchema.parse(res.json());
    expect(summary.suppliers.find((entry) => entry.supplierId === supplierId)).toMatchObject({
      code: 'test-errors-api',
      lastDay: 3,
      latest: { code: 'auth', action: 'SearchTour_PRICES' },
    });
    const source = summary.jobs.sources.find((entry) => entry.name === QUEUE_NAME);
    expect(source?.count).toBeGreaterThanOrEqual(1);
    expect(summary.jobs.total).toBe(
      summary.jobs.sources.reduce((sum, entry) => sum + entry.count, 0),
    );
  });

  it('GET /api/errors/suppliers lists the failures newest first, a page at a time', async () => {
    const first = SupplierErrorsResponseSchema.parse(
      (
        await call('GET', `/errors/suppliers?supplierId=${supplierId}&limit=2`, admin.cookie)
      ).json(),
    );
    const second = SupplierErrorsResponseSchema.parse(
      (
        await call(
          'GET',
          `/errors/suppliers?supplierId=${supplierId}&limit=2&before=${first.nextBefore}`,
          admin.cookie,
        )
      ).json(),
    );
    const auth = SupplierErrorsResponseSchema.parse(
      (
        await call('GET', `/errors/suppliers?supplierId=${supplierId}&code=auth`, admin.cookie)
      ).json(),
    );

    expect(first.entries.map((entry) => entry.code)).toEqual(['auth', 'timeout']);
    expect(first.entries[0]).toMatchObject({ supplierName: 'Test Errors API', httpStatus: 403 });
    expect(second.entries.map((entry) => entry.code)).toEqual(['timeout']);
    expect(second.nextBefore).toBeNull();
    expect(auth.entries).toHaveLength(1);
  });

  it.each([
    ['a page of nothing', '?limit=0', ['limit']],
    ['an empty answer as a code', '?code=no_results', ['code']],
    ['a cursor of its own making', '?before=yesterday', ['before']],
    ['a supplier by its name', '?supplierId=kompas', ['supplierId']],
  ])('GET /api/errors/suppliers refuses %s', async (_case, query, path) => {
    const res = await call('GET', `/errors/suppliers${query}`, admin.cookie);

    expect(res.statusCode).toBe(400);
    const error = errorOf(res);
    expect(error.code).toBe('VALIDATION_FAILED');
    expect(error.issues?.map((issue) => issue.path)).toContainEqual(path);
  });

  it('GET /api/errors/jobs lists the jobs of a queue that failed for good', async () => {
    const id = await deadLetter({ attempt: 'list' });

    const res = await call('GET', `/errors/jobs?source=${QUEUE_NAME}&limit=1`, admin.cookie);

    expect(res.statusCode).toBe(200);
    const page = DeadLetterJobsResponseSchema.parse(res.json());
    expect(page.jobs).toEqual([
      expect.objectContaining({
        id,
        source: QUEUE_NAME,
        error: { name: 'Error', message: 'it broke' },
        data: [{ key: 'attempt', value: null, label: null }],
      }),
    ]);
    expect(page.nextBefore).not.toBeNull();
  });

  it('POST /api/errors/jobs/:id/redrive sends the job back once, and says who did it', async () => {
    const id = await deadLetter({ attempt: 'redrive' });

    const first = await call('POST', `/errors/jobs/${id}/redrive`, admin.cookie);
    const again = await call('POST', `/errors/jobs/${id}/redrive`, admin.cookie);

    expect(first.statusCode).toBe(200);
    expect(RedriveResponseSchema.parse(first.json())).toEqual({ outcome: 'redriven' });
    expect(RedriveResponseSchema.parse(again.json())).toEqual({ outcome: 'gone' });
    const waiting = await boss.findJobs(QUEUE_NAME, { data: { attempt: 'redrive' }, queued: true });
    expect(waiting).toHaveLength(1);
    const line = log
      .entries()
      .find((entry) => entry['msg'] === 'dead-letter job redriven' && entry['jobId'] === id);
    expect(line).toMatchObject({
      level: 30,
      queue: QUEUE_NAME,
      outcome: 'redriven',
      managerId: admin.manager.id,
    });
    await boss.deleteJob(QUEUE_NAME, waiting[0]!.id);
  });

  it('DELETE /api/errors/jobs/:id deletes the job once', async () => {
    const id = await deadLetter({ attempt: 'delete' });

    const first = await call('DELETE', `/errors/jobs/${id}`, admin.cookie);
    const again = await call('DELETE', `/errors/jobs/${id}`, admin.cookie);

    expect(first.statusCode).toBe(200);
    expect(DeleteDeadLetterJobResponseSchema.parse(first.json())).toEqual({ deleted: true });
    expect(DeleteDeadLetterJobResponseSchema.parse(again.json())).toEqual({ deleted: false });
  });

  it.each([
    ['POST', '/errors/jobs/42/redrive'],
    ['DELETE', '/errors/jobs/42'],
  ] as const)('%s %s refuses an id that is not a UUID', async (method, url) => {
    const res = await call(method, url, admin.cookie);

    expect(res.statusCode).toBe(400);
    expect(errorOf(res).code).toBe('VALIDATION_FAILED');
  });
});
