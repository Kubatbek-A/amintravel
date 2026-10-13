import { type AiModel, aiCostUsd, type AiUsage } from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { and, eq, gte, sql } from 'drizzle-orm';
import type { ResponseUsage } from 'openai/resources/responses/responses';
import type { Db, Tx } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { aiRuns, type PromptKey, toolCalls } from '../db/schema.js';

/** The daily limit of the AI's spending begins at midnight of this zone (the owner's: Bishkek). */
const LIMIT_TIME_ZONE = 'Asia/Bishkek';
const LIMIT_TIME_ZONE_OFFSET = '+06:00';

/** Midnight in Bishkek of the day `now` falls on: the start of the daily limit. */
export function bishkekDayStart(now: Date): Date {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: LIMIT_TIME_ZONE }).format(now);
  return new Date(`${day}T00:00:00${LIMIT_TIME_ZONE_OFFSET}`);
}

/** The longest error code `ai_runs` keeps (its check). */
const RUN_ERROR_MAX = 100;
const TOOL_ERROR_MAX = 200;

/** The tokens of one response as `ai_runs` counts them, the reasoning's apart. */
export interface RunUsage extends AiUsage {
  reasoningTokens: number;
}

/** The tokens of a response's `usage`; none counted when it has none. */
export function usageOf(usage: ResponseUsage | undefined): RunUsage {
  return {
    inputTokens: usage?.input_tokens ?? 0,
    cacheReadTokens: usage?.input_tokens_details?.cached_tokens ?? 0,
    cacheWriteTokens: usage?.input_tokens_details?.cache_write_tokens ?? 0,
    outputTokens: usage?.output_tokens ?? 0,
    reasoningTokens: usage?.output_tokens_details?.reasoning_tokens ?? 0,
  };
}

/** A pass that begins. */
export interface RunStart {
  turnId: string;
  conversationId: string;
  triggerMessageId: string | null;
  model: string;
  effort: string;
  promptVersions: Partial<Record<PromptKey, number>>;
}

/** One call of a tool, as the model saw it. */
export interface ToolCallRecord {
  aiRunId: string;
  step: number;
  name: string;
  input: Record<string, unknown>;
  output: Record<string, unknown> | null;
  /** The code of a failure: ours, never a supplier's text or the model's input. */
  error?: string;
  durationMs: number;
}

/**
 * The record of a pass of a turn (`ai_runs`) and of its calls of tools (`tool_calls`): counts,
 * codes and the cost, written as the pass goes (spec, section 7, step 5). Each response of the model
 * adds a step, its tokens and its cost (by AI_MODELS: aiCostUsd per response) in one statement. A
 * pass that ends with a reply stays `running` with its time: the job that queues the reply finishes
 * it in the same transaction (`finish`, part 4); a failed one ends here (`fail`).
 */
@Injectable()
export class AiRunLog {
  constructor(@InjectDb() private readonly db: Db) {}

  /** Starts the record of a pass; its id. */
  async start(run: RunStart): Promise<string> {
    const [row] = await this.db
      .insert(aiRuns)
      .values({
        turnId: run.turnId,
        conversationId: run.conversationId,
        triggerMessageId: run.triggerMessageId,
        model: run.model,
        effort: run.effort,
        promptVersions: run.promptVersions,
      })
      .returning({ id: aiRuns.id });
    return row!.id;
  }

  /** What the AI cost since `since`, in US dollars (by `ai_runs_created_at_idx`). */
  async spentSince(since: Date): Promise<number> {
    const [row] = await this.db
      .select({ spent: sql<string>`coalesce(sum(${aiRuns.costUsd}), 0)` })
      .from(aiRuns)
      .where(gte(aiRuns.createdAt, since));
    return Number(row?.spent ?? 0);
  }

  /** Adds one response of `model` to the pass: a step, its tokens and what it cost. */
  async addResponse(
    runId: string,
    model: AiModel,
    usage: ResponseUsage | undefined,
  ): Promise<RunUsage & { costUsd: number }> {
    const counted = usageOf(usage);
    const costUsd = aiCostUsd(model, counted);
    await this.db
      .update(aiRuns)
      .set({
        steps: sql`${aiRuns.steps} + 1`,
        inputTokens: sql`${aiRuns.inputTokens} + ${counted.inputTokens}`,
        cacheReadTokens: sql`${aiRuns.cacheReadTokens} + ${counted.cacheReadTokens}`,
        cacheWriteTokens: sql`${aiRuns.cacheWriteTokens} + ${counted.cacheWriteTokens}`,
        outputTokens: sql`${aiRuns.outputTokens} + ${counted.outputTokens}`,
        reasoningTokens: sql`${aiRuns.reasoningTokens} + ${counted.reasoningTokens}`,
        costUsd: sql`${aiRuns.costUsd} + ${costUsd}`,
      })
      .where(eq(aiRuns.id, runId));
    return { ...counted, costUsd };
  }

  async addToolCall(call: ToolCallRecord): Promise<void> {
    await this.db.insert(toolCalls).values({
      aiRunId: call.aiRunId,
      step: call.step,
      name: call.name,
      input: call.input,
      output: call.output,
      status: call.error === undefined ? 'ok' : 'error',
      error: call.error === undefined ? null : call.error.slice(0, TOOL_ERROR_MAX),
      durationMs: Math.max(0, Math.round(call.durationMs)),
    });
  }

  /** The pass has its reply after `durationMs`; it stays `running` until `finish`. */
  async replied(runId: string, durationMs: number): Promise<void> {
    await this.db
      .update(aiRuns)
      .set({ durationMs: Math.max(0, Math.round(durationMs)) })
      .where(and(eq(aiRuns.id, runId), eq(aiRuns.status, 'running')));
  }

  /** The pass ended without a reply: `failed` (with its code) or `interrupted` (the worker stops). */
  async fail(
    runId: string,
    status: 'failed' | 'interrupted',
    error: string | null,
    durationMs: number,
  ): Promise<void> {
    await this.db
      .update(aiRuns)
      .set({
        status,
        error: error === null ? null : error.slice(0, RUN_ERROR_MAX),
        durationMs: Math.max(0, Math.round(durationMs)),
        finishedAt: new Date(),
      })
      .where(and(eq(aiRuns.id, runId), eq(aiRuns.status, 'running')));
  }

  /**
   * Ends a pass that has its reply, in the caller's transaction: `replied` with the message queued,
   * or `superseded` (the customer wrote meanwhile). False when the pass is no longer running.
   */
  async finish(
    executor: Db | Tx,
    runId: string,
    status: 'replied' | 'superseded',
    replyMessageId: string | null,
  ): Promise<boolean> {
    const result = await executor
      .update(aiRuns)
      .set({ status, replyMessageId, finishedAt: new Date() })
      .where(and(eq(aiRuns.id, runId), eq(aiRuns.status, 'running')));
    return (result.rowCount ?? 0) > 0;
  }
}
