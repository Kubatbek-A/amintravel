import { randomBytes, randomUUID } from 'node:crypto';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, sql } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type { PgBoss } from 'pg-boss';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { suppliers } from '../src/db/schema.js';
import { DeadLetterJobs } from '../src/queue/dead-letter-jobs.js';
import { QUEUE } from '../src/queue/queue.module.js';
import { DEAD_LETTER_QUEUE } from '../src/queue/queues.js';
import { createTestApp } from './support/create-test-app.js';

/** Queues of this file only: the database is shared by the files of a run. */
const runId = randomBytes(3).toString('hex');
const PLAIN = `test.dead-plain-${runId}`;
const SINGLE = `test.dead-single-${runId}`;
const GONE = `test.dead-gone-${runId}`;
const ACTOR = '0199a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b';
const PHONE = '+996555123456';

describe('DeadLetterJobs', () => {
  let app: NestFastifyApplication;
  let db: Db;
  let boss: PgBoss;
  let jobs: DeadLetterJobs;
  let kompasId: string;
  const lines: { fields: Record<string, unknown>; message: string }[] = [];

  /**
   * Puts a job in `queue`, takes it and fails it there: with no retries left, pg-boss copies it to
   * the dead-letter queue. Returns its id in the dead-letter queue.
   */
  const deadLetter = async (
    queue: string,
    data: object,
    error: object,
    options: { singletonKey?: string } = {},
  ): Promise<string> => {
    const sourceId = await boss.send(queue, data, options);
    const [job] = await boss.fetch(queue);
    expect(job?.id).toBe(sourceId);
    await boss.fail(queue, job!.id, error);
    const { rows } = await db.execute<{ id: string }>(
      sql`SELECT id FROM pgboss.job WHERE name = ${DEAD_LETTER_QUEUE} AND source_id = ${sourceId}::uuid`,
    );
    expect(rows).toHaveLength(1);
    return rows[0]!.id;
  };
  const listed = async (source: string) =>
    (await jobs.page({ source, limit: 200 })).jobs.map((job) => job.id);

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get<Db>(DATABASE);
    boss = app.get<PgBoss>(QUEUE);
    const logger = {
      info: (fields: Record<string, unknown>, message: string) => lines.push({ fields, message }),
    } as unknown as PinoLogger;
    jobs = new DeadLetterJobs(db, boss, logger);
    const [kompas] = await db.select().from(suppliers).where(eq(suppliers.code, 'kompas'));
    kompasId = kompas!.id;
    await boss.createQueue(PLAIN, { retryLimit: 0, deadLetter: DEAD_LETTER_QUEUE });
    await boss.createQueue(SINGLE, {
      retryLimit: 0,
      deadLetter: DEAD_LETTER_QUEUE,
      policy: 'exclusive',
    });
    await boss.createQueue(GONE, { retryLimit: 0, deadLetter: DEAD_LETTER_QUEUE });
  });

  afterAll(async () => {
    await db.execute(
      sql`DELETE FROM pgboss.job WHERE name = ${DEAD_LETTER_QUEUE} AND source_name IN (${PLAIN}, ${SINGLE}, ${GONE})`,
    );
    for (const queue of [PLAIN, SINGLE, GONE]) await boss.deleteQueue(queue);
    await app.close();
  });

  it('lists the jobs that failed for good, newest first, with their queue, error and attempts', async () => {
    const first = await deadLetter(
      PLAIN,
      { supplierId: kompasId },
      {
        name: 'SupplierError',
        message: 'supplier request failed: auth',
        stack: 'at sync (x.ts:1)',
      },
    );
    const second = await deadLetter(
      PLAIN,
      { supplierId: kompasId },
      { value: { message: 'job timed out' } },
    );

    const page = await jobs.page({ source: PLAIN, limit: 50 });

    expect(page.jobs.map((job) => job.id).slice(0, 2)).toEqual([second, first]);
    const [timedOut, refused] = page.jobs;
    expect(refused).toMatchObject({
      source: PLAIN,
      attempts: 1,
      error: { name: 'SupplierError', message: 'supplier request failed: auth' },
      data: [{ key: 'supplierId', value: kompasId, label: 'Kompas' }],
      moreFields: 0,
      redriveConflict: false,
    });
    expect(timedOut!.error).toEqual({ name: null, message: 'job timed out' });
    expect(Date.parse(refused!.failedAt)).toBeLessThanOrEqual(Date.parse(timedOut!.failedAt));
    expect(Date.parse(refused!.keepUntil)).toBeGreaterThan(Date.now() + 300 * 24 * 60 * 60 * 1000);
    expect(JSON.stringify(page)).not.toContain('at sync');
  });

  it('shows of the data only its keys and the values that are ids', async () => {
    const personal = await deadLetter(
      PLAIN,
      { phone: PHONE, text: 'Здравствуйте', count: 3, nested: { phone: PHONE }, messageId: ACTOR },
      { message: 'send failed' },
    );
    const wide = await deadLetter(
      PLAIN,
      Object.fromEntries(Array.from({ length: 12 }, (_, index) => [`k${index + 10}`, index])),
      { message: 'too wide' },
    );

    const page = await jobs.page({ source: PLAIN, limit: 50 });

    const shown = page.jobs.find((job) => job.id === personal)!;
    expect(shown.data).toEqual([
      { key: 'count', value: null, label: null },
      { key: 'messageId', value: ACTOR, label: null },
      { key: 'nested', value: null, label: null },
      { key: 'phone', value: null, label: null },
      { key: 'text', value: null, label: null },
    ]);
    expect(JSON.stringify(page)).not.toContain(PHONE);
    expect(JSON.stringify(page)).not.toContain('Здравствуйте');
    const cut = page.jobs.find((job) => job.id === wide)!;
    expect(cut.data.map((field) => field.key)).toEqual(
      Array.from({ length: 10 }, (_, index) => `k${index + 10}`),
    );
    expect(cut.moreFields).toBe(2);
  });

  it('pages with the cursor and lists one queue', async () => {
    const all = await listed(PLAIN);
    expect(all.length).toBeGreaterThanOrEqual(4);

    const seen: string[] = [];
    let before: string | undefined;
    do {
      const page = await jobs.page({ source: PLAIN, limit: 3, before });
      seen.push(...page.jobs.map((job) => job.id));
      before = page.nextBefore ?? undefined;
    } while (before !== undefined);

    expect(seen).toEqual(all);
    const everything = await jobs.page({ limit: 200 });
    expect(everything.jobs.some((job) => job.source === PLAIN)).toBe(true);
  });

  it('counts the jobs by the queue they came from', async () => {
    const sources = await jobs.sources();

    expect(sources).toContainEqual({ name: PLAIN, count: (await listed(PLAIN)).length });
    const counts = sources.map((source) => source.count);
    expect(counts).toEqual([...counts].sort((a, b) => b - a));
  });

  it('sends a job back to its queue as a new job, once', async () => {
    const data = { supplierId: kompasId, attempt: 'redrive' };
    const id = await deadLetter(PLAIN, data, { message: 'supplier down' });

    expect(await jobs.redrive(id, ACTOR)).toBe('redriven');
    expect(await jobs.redrive(id, ACTOR)).toBe('gone');

    expect(await listed(PLAIN)).not.toContain(id);
    const waiting = await boss.findJobs(PLAIN, { data, queued: true });
    expect(waiting).toHaveLength(1);
    expect(waiting[0]).toMatchObject({ state: 'created', data });
    expect(lines).toContainEqual({
      fields: { jobId: id, queue: PLAIN, outcome: 'redriven', managerId: ACTOR },
      message: 'dead-letter job redriven',
    });
    await boss.deleteJob(PLAIN, waiting[0]!.id);
  });

  it('sends a job back once when two redrives race', async () => {
    const data = { supplierId: kompasId, attempt: 'race' };
    const id = await deadLetter(PLAIN, data, { message: 'supplier down' });

    const outcomes = await Promise.all([jobs.redrive(id, ACTOR), jobs.redrive(id, ACTOR)]);

    expect([...outcomes].sort()).toEqual(['gone', 'redriven']);
    const waiting = await boss.findJobs(PLAIN, { data, queued: true });
    expect(waiting).toHaveLength(1);
    await boss.deleteJob(PLAIN, waiting[0]!.id);
  });

  it('leaves a job its queue may hold only once while it holds one, and sends it later', async () => {
    const id = await deadLetter(
      SINGLE,
      { supplierId: kompasId },
      { message: 'refused' },
      { singletonKey: kompasId },
    );
    const blocking = await boss.send(SINGLE, { supplierId: kompasId }, { singletonKey: kompasId });

    expect(await jobs.redrive(id, ACTOR)).toBe('conflict');
    const [held] = (await jobs.page({ source: SINGLE, limit: 50 })).jobs;
    expect(held).toMatchObject({ id, redriveConflict: true, error: { message: 'refused' } });

    await boss.deleteJob(SINGLE, blocking!);
    expect(await jobs.redrive(id, ACTOR)).toBe('redriven');
    expect(await listed(SINGLE)).toEqual([]);
    const waiting = await boss.findJobs(SINGLE, { key: kompasId, queued: true });
    expect(waiting).toHaveLength(1);
    await boss.deleteJob(SINGLE, waiting[0]!.id);
  });

  it('leaves a job whose queue no longer exists', async () => {
    const id = await deadLetter(GONE, {}, { message: 'lost' });
    await boss.deleteQueue(GONE);

    expect(await jobs.redrive(id, ACTOR)).toBe('unroutable');
    expect(await listed(GONE)).toEqual([id]);
    await boss.createQueue(GONE, { retryLimit: 0, deadLetter: DEAD_LETTER_QUEUE });
  });

  it('deletes a job for good, once', async () => {
    const id = await deadLetter(PLAIN, {}, { message: 'not needed' });

    expect(await jobs.remove(id, ACTOR)).toBe(true);
    expect(await jobs.remove(id, ACTOR)).toBe(false);

    expect(await listed(PLAIN)).not.toContain(id);
    expect(lines).toContainEqual({
      fields: { jobId: id, queue: PLAIN, deleted: true, managerId: ACTOR },
      message: 'dead-letter job deleted',
    });
  });

  it('has nothing to do with a job it does not have', async () => {
    const unknown = randomUUID();

    expect(await jobs.redrive(unknown, ACTOR)).toBe('gone');
    expect(await jobs.remove(unknown, ACTOR)).toBe(false);
  });
});
