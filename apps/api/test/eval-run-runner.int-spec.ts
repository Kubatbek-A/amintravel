import { EVAL_RUN_WAIT_MS, settingDefinition } from '@amin/contracts';
import type { TestingModule } from '@nestjs/testing';
import { count, eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { EvalScenario } from '../src/ai/eval/eval-scenarios.js';
import { EvalRunRunner } from '../src/ai/eval/eval-run-runner.js';
import type { ActivePrompts } from '../src/ai/prompts-store.js';
import { modelText, ScriptedModelClient } from '../src/ai/scripted-model-client.js';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import {
  aiEvalRuns,
  aiRuns,
  conversations,
  customers,
  leads,
  managers,
  messages,
  searches,
  toolCalls,
} from '../src/db/schema.js';
import type { SettingsService } from '../src/settings/settings.service.js';
import { createWorkerTestModule, settingsStub } from './support/worker-test-module.js';

const QUIET = { info: () => undefined, warn: () => undefined };
const PROMPTS: ActivePrompts = new Map([
  ['system.role', { version: 1, content: 'Ты ассистент турфирмы.' }],
  ['system.agency', { version: 3, content: 'Офис в Бишкеке.' }],
]);
const scenario = (id: string, text: string, search: boolean): EvalScenario => ({
  id,
  language: 'ru',
  supply: 'found',
  recheck: 'same',
  steps: [{ text, expect: { search } }],
});
const SCENARIOS = [
  scenario('t-clean', 'Здравствуйте', false),
  scenario('t-search', 'Нужен тур в Турцию на неделю', true),
];

/**
 * The job of a run of the check from the panel (stage 10, part 10): the command's own runAiEval with
 * the scripted model (no request reaches OpenAI) over made-up dialogues, and the real table of the
 * runs; nothing of a customer, a conversation or a supplier is written.
 */
describe('the run of the check from the panel (worker)', () => {
  const model = new ScriptedModelClient();
  let moduleRef: TestingModule;
  let db: Db;
  let managerId: string;

  const runner = (settings: Pick<SettingsService, 'get'> = settingsStub({})) =>
    new EvalRunRunner(db, settings, { active: () => Promise.resolve(PROMPTS) }, model, QUIET);
  const queued = async (values: Partial<typeof aiEvalRuns.$inferInsert> = {}) => {
    const [made] = await db
      .insert(aiEvalRuns)
      .values({ managerId, budgetUsd: 2, total: 2, ...values })
      .returning({ id: aiEvalRuns.id });
    return made!.id;
  };
  const row = async (id: string) =>
    (await db.select().from(aiEvalRuns).where(eq(aiEvalRuns.id, id)))[0]!;
  /** The rows of the tables a customer's turn writes to. */
  const theirRows = () =>
    Promise.all(
      [conversations, messages, customers, leads, aiRuns, toolCalls, searches].map(
        async (table) => (await db.select({ n: count() }).from(table))[0]!.n,
      ),
    );

  beforeAll(async () => {
    moduleRef = await createWorkerTestModule({ imports: [] });
    db = moduleRef.get<Db>(DATABASE);
    const [manager] = await db
      .insert(managers)
      .values({
        email: `eval-${Date.now()}@example.test`,
        name: 'Eval',
        passwordHash: 'x',
        role: 'admin',
      })
      .returning({ id: managers.id });
    managerId = manager!.id;
  });

  afterAll(async () => {
    await db.delete(aiEvalRuns).where(eq(aiEvalRuns.managerId, managerId));
    await db.delete(managers).where(inArray(managers.id, [managerId]));
    await moduleRef.close();
  });

  it('runs the chosen dialogues over the made-up world and keeps the outcome by dialogue, writing nothing of a customer', async () => {
    const before = await theirRows();
    model.script(
      modelText('Здравствуйте, куда хотите поехать?'),
      modelText('Куда именно в Турции?'),
    );
    const id = await queued({ scenarioIds: ['t-search', 't-clean'] });

    const outcome = await runner().run(id, undefined, [
      ...SCENARIOS,
      scenario('t-other', 'Не этот', false),
    ]);

    expect(outcome).toEqual({ outcome: 'done' });
    expect(model.remaining).toBe(0);
    const done = await row(id);
    expect(done).toMatchObject({
      status: 'done',
      model: settingDefinition('ai.model').default,
      total: 2,
      done: 2,
      clean: 1,
      error: null,
    });
    expect(done.effort).not.toBeNull();
    expect(done.startedAt).not.toBeNull();
    expect(done.finishedAt).not.toBeNull();
    expect(done.costUsd).toBeGreaterThan(0);
    expect(done.results).toEqual([
      {
        id: 't-clean',
        clean: true,
        violations: [],
        failure: null,
        skipped: false,
        costUsd: 0.00016,
        turns: 1,
        steps: [],
      },
      {
        id: 't-search',
        clean: false,
        violations: ['search_missing'],
        failure: null,
        skipped: false,
        costUsd: 0.00016,
        turns: 1,
        steps: [
          {
            step: 1,
            violations: ['search_missing'],
            customer: 'Нужен тур в Турцию на неделю',
            reply: 'Куда именно в Турции?',
          },
        ],
      },
    ]);
    expect(await theirRows()).toEqual(before);
  });

  it('stops at its ceiling: the dialogues after it are not run', async () => {
    model.script(modelText('Здравствуйте, куда хотите поехать?'));
    const id = await queued({ budgetUsd: 0.0001 });

    expect(await runner().run(id, undefined, SCENARIOS)).toEqual({ outcome: 'stopped' });

    const stopped = await row(id);
    expect(model.remaining).toBe(0);
    expect(stopped).toMatchObject({ status: 'stopped', total: 2, done: 1, clean: 1 });
    expect(stopped.results.map((result) => [result.id, result.skipped])).toEqual([
      ['t-clean', false],
      ['t-search', true],
    ]);
  });

  it('runs with the draft of a prompt in place of its active text', async () => {
    let request = '';
    model.script((seen) => {
      request = JSON.stringify(seen);
      return modelText('Здравствуйте, куда хотите поехать?');
    });
    const id = await queued({
      scenarioIds: ['t-clean'],
      prompt: { key: 'system.role', content: 'Черновик роли: ты продавец туров.' },
    });

    expect(await runner().run(id, undefined, SCENARIOS)).toEqual({ outcome: 'done' });

    expect(request).toContain('Черновик роли: ты продавец туров.');
    expect(request).not.toContain('Ты ассистент турфирмы.');
    expect(request).toContain('Офис в Бишкеке.');
  });

  it('does nothing with a run taken already, writes its own failure as `failed`, and a stop as `cancelled`', async () => {
    const taken = await queued({ status: 'running' });
    expect(await runner().run(taken, undefined, SCENARIOS)).toEqual({ outcome: 'skipped' });
    expect((await row(taken)).status).toBe('running');

    const broken = await queued();
    const failing = { get: () => Promise.reject(new Error('settings are gone')) };
    expect(await runner(failing).run(broken, undefined, SCENARIOS)).toEqual({
      outcome: 'failed:internal',
    });
    expect(await row(broken)).toMatchObject({ status: 'failed', error: 'internal' });
    expect((await row(broken)).finishedAt).not.toBeNull();

    const stopped = await queued();
    const controller = new AbortController();
    controller.abort();
    expect(await runner().run(stopped, controller.signal, SCENARIOS)).toEqual({
      outcome: 'failed:cancelled',
    });
    expect(await row(stopped)).toMatchObject({ status: 'failed', error: 'cancelled' });
  });

  it('does not start a run whose job comes later than the panel waits (stage 10, part 11)', async () => {
    const late = await queued({ createdAt: new Date(Date.now() - EVAL_RUN_WAIT_MS - 60_000) });
    expect(await runner().run(late, undefined, SCENARIOS)).toEqual({ outcome: 'failed:timeout' });
    expect(await row(late)).toMatchObject({ status: 'failed', error: 'timeout', startedAt: null });
    expect((await row(late)).finishedAt).not.toBeNull();
    // Taken already: nothing to do, as before.
    expect(await runner().run(late, undefined, SCENARIOS)).toEqual({ outcome: 'skipped' });
  });

  it('releases at the start of the worker the runs a restart left (stage 10, part 11)', async () => {
    const started = new Date();
    const before = new Date(started.getTime() - 60_000);
    const after = new Date(started.getTime() + 60_000);
    const running = await queued({ status: 'running', createdAt: before, startedAt: before });
    const waiting = await queued({ createdAt: before });
    const ownRun = await queued({ status: 'running', createdAt: before, startedAt: after });
    const newer = await queued({ createdAt: after });
    const over = await queued({
      status: 'done',
      createdAt: before,
      startedAt: before,
      finishedAt: before,
    });

    expect(await runner().releaseAbandoned(started)).toBeGreaterThanOrEqual(2);

    expect(await row(running)).toMatchObject({ status: 'failed', error: 'cancelled' });
    expect(await row(waiting)).toMatchObject({ status: 'failed', error: 'cancelled' });
    expect((await row(running)).finishedAt).not.toBeNull();
    expect((await row(ownRun)).status).toBe('running');
    expect((await row(newer)).status).toBe('queued');
    expect((await row(over)).status).toBe('done');
    // The release check of a new release leaves the runs of the running one alone.
    const checked = new EvalRunRunner(
      db,
      settingsStub({}),
      { active: () => Promise.resolve(PROMPTS) },
      model,
      QUIET,
      { AMIN_RELEASE_CHECK: true },
    );
    await checked.onApplicationBootstrap();
    expect((await row(newer)).status).toBe('queued');
  });
});
