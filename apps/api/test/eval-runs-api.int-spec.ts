import { randomUUID } from 'node:crypto';
import {
  ApiErrorSchema,
  EVAL_RUN_WAIT_MS,
  EVAL_RUNS_KEPT,
  EvalRunListSchema,
  EvalRunSchema,
  EvalRunStartedSchema,
  EvalScenarioListSchema,
} from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { asc, count, eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { stepText } from '../src/ai/eval/eval-run-result.js';
import { EVAL_SCENARIOS } from '../src/ai/eval/eval-scenarios.js';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { aiEvalRuns } from '../src/db/schema.js';
import { QueueService } from '../src/queue/queue.module.js';
import { aiEvalRunQueue } from '../src/queue/queues.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';

const RESULT = {
  id: 'ru-01',
  clean: false,
  violations: ['search_missing'],
  failure: null,
  skipped: false,
  costUsd: 0.001,
  turns: 1,
  steps: [{ step: 1, violations: ['search_missing'], customer: 'Тур', reply: 'Куда?' }],
};

/** `/api/eval-runs` (stage 10, part 10): the check of the AI from the panel. */
describe('the check of the AI from the panel (API)', () => {
  let app: NestFastifyApplication;
  let db: Db;
  let queue: QueueService;
  let admin: SignedInManager;
  let manager: SignedInManager;

  const call = (
    method: 'GET' | 'POST',
    url: string,
    as: SignedInManager | null = admin,
    payload?: object,
  ) =>
    app.inject({
      method,
      url: `/api${url}`,
      headers: as === null ? {} : { cookie: as.cookie },
      ...(payload === undefined ? {} : { payload }),
    });
  const rows = () => db.select().from(aiEvalRuns).orderBy(asc(aiEvalRuns.createdAt));
  /** A run over, written by the worker's hand. */
  const finished = async (
    createdAt: Date,
    values: Partial<typeof aiEvalRuns.$inferInsert> = {},
  ) => {
    const [made] = await db
      .insert(aiEvalRuns)
      .values({
        managerId: admin.manager.id,
        status: 'done',
        budgetUsd: 2,
        total: 2,
        done: 2,
        clean: 1,
        createdAt,
        finishedAt: createdAt,
        ...values,
      })
      .returning({ id: aiEvalRuns.id });
    return made!.id;
  };

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get<Db>(DATABASE);
    queue = app.get(QueueService);
    admin = await signIn(app, { role: 'admin' });
    manager = await signIn(app, { role: 'manager' });
  });

  beforeEach(async () => {
    await db.delete(aiEvalRuns);
  });

  afterAll(async () => {
    await db.delete(aiEvalRuns);
    await app.close();
  });

  it('is for administrators only', async () => {
    for (const [method, url] of [
      ['POST', '/eval-runs'],
      ['GET', '/eval-runs'],
      ['GET', '/eval-runs/scenarios'],
      ['GET', `/eval-runs/${randomUUID()}`],
    ] as const) {
      const refused = await call(method, url, manager, method === 'POST' ? {} : undefined);
      expect(refused.statusCode).toBe(403);
      expect(ApiErrorSchema.parse(refused.json()).code).toBe('FORBIDDEN');
      expect((await call(method, url, null, method === 'POST' ? {} : undefined)).statusCode).toBe(
        401,
      );
    }
    expect(await rows()).toEqual([]);
  });

  it('refuses a ceiling out of bounds, a dialogue named twice or not in the set, a bad draft and more', async () => {
    const id = EVAL_SCENARIOS[0]!.id;
    for (const body of [
      { budgetUsd: 0 },
      { budgetUsd: 10.5 },
      { budgetUsd: '2' },
      { scenarios: [id, id] },
      { prompt: { key: 'system.nope', content: 'x' } },
      { prompt: { key: 'system.sales', content: '   ' } },
      { extra: 1 },
    ]) {
      const res = await call('POST', '/eval-runs', admin, body);
      expect(res.statusCode).toBe(400);
      expect(ApiErrorSchema.parse(res.json()).code).toBe('VALIDATION_FAILED');
    }
    const unknown = await call('POST', '/eval-runs', admin, { scenarios: [id, 'no-such'] });
    expect(unknown.statusCode).toBe(400);
    expect(ApiErrorSchema.parse(unknown.json()).code).toBe('EVAL_RUN_UNKNOWN_SCENARIO');
    expect((await call('GET', '/eval-runs/nope')).statusCode).toBe(400);
    expect(await rows()).toEqual([]);
  });

  it('queues a run of the whole set with the default ceiling, its job carrying the id only, and refuses a second while it waits', async () => {
    const res = await call('POST', '/eval-runs', admin, {});
    expect(res.statusCode).toBe(202);
    const started = EvalRunStartedSchema.parse(res.json());

    const [row] = await rows();
    expect(row).toMatchObject({
      id: started.id,
      managerId: admin.manager.id,
      status: 'queued',
      scenarioIds: [],
      budgetUsd: 2,
      prompt: null,
      total: EVAL_SCENARIOS.length,
      done: 0,
    });
    expect(await queue.findLatest(aiEvalRunQueue, started.id)).toBeDefined();
    const jobs = await db.execute<{ data: unknown }>(
      sql`SELECT data FROM pgboss.job WHERE name = ${aiEvalRunQueue.name} AND singleton_key = ${started.id}`,
    );
    expect(jobs.rows).toEqual([{ data: { runId: started.id } }]);

    const second = await call('POST', '/eval-runs', admin, { scenarios: [EVAL_SCENARIOS[0]!.id] });
    expect(second.statusCode).toBe(409);
    expect(ApiErrorSchema.parse(second.json()).code).toBe('EVAL_RUN_BUSY');
    expect(await rows()).toHaveLength(1);
  });

  it('holds nothing back with a run a stopped worker left, which reads as failed, and keeps a draft without giving its text back', async () => {
    const left = await finished(new Date(Date.now() - EVAL_RUN_WAIT_MS - 60_000), {
      status: 'running',
      finishedAt: null,
      clean: null,
    });
    const late = EvalRunSchema.parse((await call('GET', `/eval-runs/${left}`)).json());
    expect(late).toMatchObject({ status: 'failed', error: 'timeout' });

    const id = EVAL_SCENARIOS[1]!.id;
    const res = await call('POST', '/eval-runs', admin, {
      scenarios: [id],
      budgetUsd: 0.5,
      prompt: { key: 'system.sales', content: 'Черновик продаж' },
    });
    expect(res.statusCode).toBe(202);
    const started = EvalRunStartedSchema.parse(res.json());
    const [, row] = await rows();
    expect(row).toMatchObject({
      id: started.id,
      scenarioIds: [id],
      budgetUsd: 0.5,
      total: 1,
      prompt: { key: 'system.sales', content: 'Черновик продаж' },
    });

    const list = await call('GET', '/eval-runs');
    expect(list.body).not.toContain('Черновик продаж');
    const { runs } = EvalRunListSchema.parse(list.json());
    expect(runs.map((run) => [run.id, run.draftKey])).toEqual([
      [started.id, 'system.sales'],
      [left, null],
    ]);
    expect((await call('GET', `/eval-runs/${started.id}`)).body).not.toContain('Черновик продаж');
  });

  it('keeps the newest fifty runs once a new one is made', async () => {
    const start = Date.now() - 3_600_000;
    const made: string[] = [];
    for (let at = 0; at < EVAL_RUNS_KEPT + 5; at += 1) {
      made.push(await finished(new Date(start + at * 1_000)));
    }

    expect((await call('POST', '/eval-runs', admin, {})).statusCode).toBe(202);

    const kept = await rows();
    expect(kept).toHaveLength(EVAL_RUNS_KEPT);
    expect(kept.slice(0, EVAL_RUNS_KEPT - 1).map((row) => row.id)).toEqual(made.slice(6));
    expect((await db.select({ n: count() }).from(aiEvalRuns))[0]!.n).toBe(EVAL_RUNS_KEPT);
  });

  it('lists the runs newest first with who started them, and gives one with its dialogues', async () => {
    const older = await finished(new Date(Date.now() - 60_000));
    const newer = await finished(new Date(), { results: [RESULT], costUsd: 0.001 });

    const { runs } = EvalRunListSchema.parse((await call('GET', '/eval-runs')).json());
    expect(runs.map((run) => run.id)).toEqual([newer, older]);
    expect(runs[0]).toMatchObject({ startedBy: admin.manager.name, clean: 1, total: 2 });
    expect(runs[0]).not.toHaveProperty('results');

    const one = EvalRunSchema.parse((await call('GET', `/eval-runs/${newer}`)).json());
    expect(one.results).toEqual([RESULT]);
    expect(one.costUsd).toBe(0.001);
    expect((await call('GET', `/eval-runs/${randomUUID()}`)).statusCode).toBe(404);
  });

  it('lists the dialogues of the set with their first message', async () => {
    const { scenarios } = EvalScenarioListSchema.parse(
      (await call('GET', '/eval-runs/scenarios')).json(),
    );
    expect(scenarios).toHaveLength(EVAL_SCENARIOS.length);
    const first = EVAL_SCENARIOS[0]!;
    expect(scenarios[0]).toEqual({
      id: first.id,
      language: first.language,
      channel: first.channel ?? 'whatsapp',
      steps: first.steps.length,
      first: stepText(first.steps[0]).slice(0, 160),
    });
    expect(
      await db.select({ n: count() }).from(aiEvalRuns).where(eq(aiEvalRuns.status, 'queued')),
    ).toEqual([{ n: 0 }]);
  });
});
