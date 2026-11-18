import {
  aiModel,
  DEFAULT_AI_MODEL,
  effortFor,
  EVAL_RUN_WAIT_MS,
  type EvalRunScenario,
} from '@amin/contracts';
import { Inject, Injectable, type OnApplicationBootstrap, Optional } from '@nestjs/common';
import { and, eq, gt, lt, lte, not, or, sql } from 'drizzle-orm';
import { InjectPinoLogger } from 'nestjs-pino';
import type { AppConfig } from '../../config/config.js';
import { APP_CONFIG } from '../../config/config.module.js';
import type { Db } from '../../db/client.js';
import { InjectDb } from '../../db/database.module.js';
import { aiEvalRuns } from '../../db/schema.js';
import { PGBOSS_SCHEMA } from '../../queue/pgboss-sql.js';
import { AI_EVAL_RUN_QUEUE } from '../../queue/queues.js';
import { SettingsService } from '../../settings/settings.service.js';
import type { AiTurnLogger } from '../ai-turn.js';
import { MODEL_CLIENT, type ModelClient } from '../model-client.js';
import { PromptsStore } from '../prompts-store.js';
import { runAiEval } from './ai-eval.js';
import { scenarioResult, withDraft } from './eval-run-result.js';
import { EVAL_SCENARIOS, type EvalScenario } from './eval-scenarios.js';

/** When this process started: a run started before it was left by another (stage 10, part 11). */
export function processStartedAt(): Date {
  return new Date(Date.now() - process.uptime() * 1000);
}

/** The jobs of pg-boss. */
const JOB_TABLE = sql.raw(`${PGBOSS_SCHEMA}.job`);

/** What a job of ai.eval-run came to: a code, kept as the job's output. */
export interface EvalRunOutcome {
  outcome: string;
}

/**
 * The job `ai.eval-run` (stage 10, part 10): a run of the test dialogues of the AI started from the
 * panel. The row of `ai_eval_runs` is taken (`queued` → `running`; another status — the job is a
 * repeat and does nothing), and the dialogues it names (none — the whole set) run through
 * `runAiEval`, the function of the command `ai-eval`: the worker's own turn and tools with the
 * worker's model, over the made-up world of EvalWorld — no table of the platform is written, no
 * supplier is asked, nothing is sent to WhatsApp or Instagram, and its passes are counted in its
 * own log (EvalRunLog), not in the AI's daily spending, as the command's. The prompts are the
 * active ones, one of them the run's draft when it has one; the model and the effort are the
 * settings'. The progress is written after every dialogue, the outcome at the end: `done`,
 * `stopped` at its ceiling, or `failed` with a code. The log names the run, codes and numbers.
 * Stage 10, part 11: a run whose job comes later than EVAL_RUN_WAIT_MS after it was asked is not
 * started — `failed`/`timeout`; at the start of the worker the runs a restart left (a release
 * during a run) are `failed`/`cancelled` (releaseAbandoned), not `running` for two hours.
 */
@Injectable()
export class EvalRunRunner implements OnApplicationBootstrap {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(SettingsService) private readonly settings: Pick<SettingsService, 'get'>,
    @Inject(PromptsStore) private readonly prompts: Pick<PromptsStore, 'active'>,
    @Inject(MODEL_CLIENT) private readonly model: ModelClient,
    @InjectPinoLogger(EvalRunRunner.name) private readonly logger: AiTurnLogger,
    @Optional()
    @Inject(APP_CONFIG)
    private readonly config?: Pick<AppConfig, 'AMIN_RELEASE_CHECK'>,
  ) {}

  /**
   * The worker starts (stage 10, part 11): the runs a restart left are over. Not in the release
   * check — the worker of the running release may be in the middle of a run.
   */
  async onApplicationBootstrap(): Promise<void> {
    if (this.config?.AMIN_RELEASE_CHECK === true) return;
    try {
      await this.releaseAbandoned(processStartedAt());
    } catch (error) {
      this.logger.warn(
        { error: error instanceof Error ? error.name : 'unknown' },
        'eval runs left by a restart were not released',
      );
    }
  }

  /**
   * The runs a restart of the worker left, `failed`/`cancelled`: `running` since before `startedAt`
   * (the worker runs one job of the queue at a time, and this process none of them yet), and
   * `queued` before it whose job is no longer waiting or running in pg-boss (a job that waits
   * still runs, and is the row's). How many.
   */
  async releaseAbandoned(startedAt: Date): Promise<number> {
    const live = sql`exists (select 1 from ${JOB_TABLE} j where j.name = ${AI_EVAL_RUN_QUEUE} and j.data->>'runId' = ${aiEvalRuns.id}::text and j.state in ('created', 'retry', 'active'))`;
    const released = await this.db
      .update(aiEvalRuns)
      .set({ status: 'failed', error: 'cancelled', finishedAt: new Date() })
      .where(
        or(
          and(eq(aiEvalRuns.status, 'running'), lt(aiEvalRuns.startedAt, startedAt)),
          and(eq(aiEvalRuns.status, 'queued'), lt(aiEvalRuns.createdAt, startedAt), not(live)),
        ),
      )
      .returning({ id: aiEvalRuns.id });
    if (released.length > 0) {
      this.logger.warn(
        { runIds: released.map((one) => one.id) },
        'eval runs left by a restart released',
      );
    }
    return released.length;
  }

  async run(
    runId: string,
    signal?: AbortSignal,
    scenarios: readonly EvalScenario[] = EVAL_SCENARIOS,
  ): Promise<EvalRunOutcome> {
    // A run asked longer ago than the panel waits is not started (stage 10, part 11).
    const fresh = new Date(Date.now() - EVAL_RUN_WAIT_MS);
    const [taken] = await this.db
      .update(aiEvalRuns)
      .set({ status: 'running', startedAt: new Date() })
      .where(
        and(
          eq(aiEvalRuns.id, runId),
          eq(aiEvalRuns.status, 'queued'),
          gt(aiEvalRuns.createdAt, fresh),
        ),
      )
      .returning({
        scenarioIds: aiEvalRuns.scenarioIds,
        budgetUsd: aiEvalRuns.budgetUsd,
        prompt: aiEvalRuns.prompt,
      });
    if (taken === undefined) {
      const [late] = await this.db
        .update(aiEvalRuns)
        .set({ status: 'failed', error: 'timeout', finishedAt: new Date() })
        .where(
          and(
            eq(aiEvalRuns.id, runId),
            eq(aiEvalRuns.status, 'queued'),
            lte(aiEvalRuns.createdAt, fresh),
          ),
        )
        .returning({ id: aiEvalRuns.id });
      if (late === undefined) return { outcome: 'skipped' };
      this.logger.warn({ runId, code: 'timeout' }, 'eval run failed');
      return { outcome: 'failed:timeout' };
    }
    const chosen =
      taken.scenarioIds.length === 0
        ? scenarios
        : scenarios.filter((scenario) => taken.scenarioIds.includes(scenario.id));
    const byId = new Map(chosen.map((scenario) => [scenario.id, scenario]));
    const where = eq(aiEvalRuns.id, runId);
    let progress: Promise<unknown> = Promise.resolve();
    try {
      const [modelId, effortSetting, active] = await Promise.all([
        this.settings.get('ai.model'),
        this.settings.get('ai.effort'),
        this.prompts.active(),
      ]);
      const model = aiModel(modelId) ?? aiModel(DEFAULT_AI_MODEL)!;
      const effort = effortFor(model, effortSetting);
      await this.db
        .update(aiEvalRuns)
        .set({ model: modelId, effort, total: chosen.length })
        .where(where);
      const results: EvalRunScenario[] = [];
      let spent = 0;
      const report = await runAiEval({
        model: this.model,
        modelId,
        effort,
        budgetUsd: taken.budgetUsd,
        scenarios: chosen,
        prompts: withDraft(active, taken.prompt),
        settings: this.settings,
        replies: 'violations',
        ...(signal === undefined ? {} : { signal }),
        onScenario: (scenario) => {
          results.push(scenarioResult(scenario, byId.get(scenario.id)));
          spent += scenario.costUsd;
          const values = { done: results.length, results: [...results], costUsd: spent };
          // One write after another, in the order of the dialogues; the end waits for them.
          progress = progress.then(() => this.db.update(aiEvalRuns).set(values).where(where));
        },
      });
      await progress;
      const status = report.stoppedByBudget ? 'stopped' : 'done';
      const all = report.scenarios.map((scenario) =>
        scenarioResult(scenario, byId.get(scenario.id)),
      );
      await this.db
        .update(aiEvalRuns)
        .set({
          status,
          done: all.filter((scenario) => !scenario.skipped).length,
          clean: report.totals.clean,
          costUsd: report.spentUsd,
          results: all,
          finishedAt: new Date(),
        })
        .where(where);
      this.logger.info(
        {
          runId,
          status,
          scenarios: report.totals.scenarios,
          clean: report.totals.clean,
          costUsd: report.spentUsd,
        },
        'eval run over',
      );
      return { outcome: status };
    } catch (error) {
      await progress.catch(() => undefined);
      const code = signal?.aborted === true ? 'cancelled' : 'internal';
      await this.db
        .update(aiEvalRuns)
        .set({ status: 'failed', error: code, finishedAt: new Date() })
        .where(where);
      this.logger.warn(
        { runId, code, error: error instanceof Error ? error.name : 'unknown' },
        'eval run failed',
      );
      return { outcome: `failed:${code}` };
    }
  }
}
