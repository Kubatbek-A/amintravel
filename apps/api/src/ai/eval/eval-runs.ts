import {
  EVAL_RUN_WAIT_MS,
  EVAL_RUNS_KEPT,
  type EvalRun,
  type EvalRunList,
  type EvalRunStart,
  type EvalRunStarted,
  EvalRunSummarySchema,
  type EvalScenarioList,
} from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, gt, inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import { type Db, withTransaction } from '../../db/client.js';
import { DATABASE_POOL, InjectDb } from '../../db/database.module.js';
import { type AiEvalRun, aiEvalRuns, managers } from '../../db/schema.js';
import { QueueService } from '../../queue/queue.module.js';
import { aiEvalRunQueue } from '../../queue/queues.js';
import { scenarioInfos } from './eval-run-result.js';
import { EVAL_SCENARIOS } from './eval-scenarios.js';

/** A run is under way (younger than EVAL_RUN_WAIT_MS). */
export class EvalRunBusyError extends Error {
  override readonly name = 'EvalRunBusyError';

  constructor() {
    super('A run of the test dialogues is under way');
  }
}

/** A dialogue asked for is not in the set. */
export class EvalRunScenarioError extends Error {
  override readonly name = 'EvalRunScenarioError';

  constructor() {
    super('No such test dialogue');
  }
}

/**
 * The run as the panel reads it. One left `queued` or `running` longer than EVAL_RUN_WAIT_MS — a
 * worker stopped under it — reads as `failed` with `timeout`. The draft's text is not given back:
 * its key only.
 */
export function evalRunView(row: AiEvalRun, startedBy: string | null, now = new Date()): EvalRun {
  const unfinished = row.status === 'queued' || row.status === 'running';
  const late = unfinished && now.getTime() - row.createdAt.getTime() > EVAL_RUN_WAIT_MS;
  return {
    id: row.id,
    status: late ? 'failed' : row.status,
    startedBy,
    scenarioIds: row.scenarioIds,
    budgetUsd: row.budgetUsd,
    draftKey: row.prompt?.key ?? null,
    model: row.model,
    effort: row.effort,
    total: row.total,
    done: row.done,
    clean: row.clean,
    costUsd: row.costUsd,
    error: late ? 'timeout' : row.error,
    results: row.results,
    createdAt: row.createdAt.toISOString(),
    startedAt: row.startedAt?.toISOString() ?? null,
    finishedAt: row.finishedAt?.toISOString() ?? null,
  };
}

/**
 * The runs of the check of the AI as the web role handles them (stage 10, part 10): `start` checks
 * the dialogues asked for, then — under one lock for every administrator — refuses while a run is
 * under way, removes all but the newest EVAL_RUNS_KEPT − 1 runs, and writes the row and its job
 * `ai.eval-run` in one transaction (the worker runs it: EvalRunRunner); `list`, `get` and
 * `scenarios` read.
 */
@Injectable()
export class EvalRuns {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    private readonly queue: QueueService,
  ) {}

  async start(managerId: string, request: EvalRunStart, now = new Date()): Promise<EvalRunStarted> {
    const known = new Set(EVAL_SCENARIOS.map((scenario) => scenario.id));
    if (request.scenarios.some((id) => !known.has(id))) throw new EvalRunScenarioError();
    return withTransaction(this.pool, async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('amin.eval-run'))`);
      const since = new Date(now.getTime() - EVAL_RUN_WAIT_MS);
      const [busy] = await tx
        .select({ id: aiEvalRuns.id })
        .from(aiEvalRuns)
        .where(
          and(inArray(aiEvalRuns.status, ['queued', 'running']), gt(aiEvalRuns.createdAt, since)),
        )
        .limit(1);
      if (busy !== undefined) throw new EvalRunBusyError();
      await tx.execute(
        sql`DELETE FROM ai_eval_runs WHERE id NOT IN (SELECT id FROM ai_eval_runs ORDER BY created_at DESC, id DESC LIMIT ${EVAL_RUNS_KEPT - 1})`,
      );
      const [row] = await tx
        .insert(aiEvalRuns)
        .values({
          managerId,
          scenarioIds: request.scenarios,
          budgetUsd: request.budgetUsd,
          prompt: request.prompt ?? null,
          total: request.scenarios.length === 0 ? EVAL_SCENARIOS.length : request.scenarios.length,
        })
        .returning({ id: aiEvalRuns.id });
      await this.queue.enqueue(aiEvalRunQueue, { runId: row!.id }, { tx, singletonKey: row!.id });
      return { id: row!.id, status: 'queued' };
    });
  }

  /** The kept runs, newest first, without their dialogues. */
  async list(now = new Date()): Promise<EvalRunList> {
    const rows = await this.db
      .select({ run: aiEvalRuns, startedBy: managers.name })
      .from(aiEvalRuns)
      .leftJoin(managers, eq(managers.id, aiEvalRuns.managerId))
      .orderBy(desc(aiEvalRuns.createdAt), desc(aiEvalRuns.id))
      .limit(EVAL_RUNS_KEPT);
    return {
      runs: rows.map((row) => EvalRunSummarySchema.parse(evalRunView(row.run, row.startedBy, now))),
    };
  }

  /** The run `id` with its dialogues; undefined for none. */
  async get(id: string, now = new Date()): Promise<EvalRun | undefined> {
    const [row] = await this.db
      .select({ run: aiEvalRuns, startedBy: managers.name })
      .from(aiEvalRuns)
      .leftJoin(managers, eq(managers.id, aiEvalRuns.managerId))
      .where(eq(aiEvalRuns.id, id));
    return row === undefined ? undefined : evalRunView(row.run, row.startedBy, now);
  }

  /** The dialogues of the set. */
  scenarios(): EvalScenarioList {
    return { scenarios: scenarioInfos(EVAL_SCENARIOS) };
  }
}
