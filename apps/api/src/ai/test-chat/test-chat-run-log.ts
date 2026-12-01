import type { AiModel } from '@amin/contracts';
import type { ResponseUsage } from 'openai/resources/responses/responses';
import type { Db } from '../../db/client.js';
import { aiToolTraces, toolCalls } from '../../db/schema.js';
import type { AiRunLog, RunStart, RunUsage, ToolCallRecord } from '../ai-run-log.js';
import type { AiTurnRunLog } from '../ai-turn.js';
import { spentSince } from '../daily-spend.js';
import { traceParams, traceResult } from '../tool-trace.js';

/** The longest error code `tool_calls` keeps (its check). */
const TOOL_ERROR_MAX = 200;

/**
 * The record of a pass of the test chat (stage 6, part 5b): the pass goes into `ai_runs` as any
 * other, but with `source` `test_chat` and no turn or conversation (AiRunLog, the same statements);
 * its calls of tools into `tool_calls` directly (AiRunLog.addToolCall reads the customer of the
 * pass — the test has none). What was recorded is kept here too, for the report of the turn:
 * the requests, the tokens, the cost and every call. The daily limit is the platform's
 * (`spentSince`): a turn of the test spends it like a customer's.
 */
export class TestChatRunLog implements AiTurnRunLog {
  /** The pass (`ai_runs`), once started. */
  runId: string | undefined;
  /** What the pass was started with: the model, the effort and the versions of the prompts. */
  started: RunStart | undefined;
  readonly calls: ToolCallRecord[] = [];
  readonly usage: RunUsage = {
    inputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    outputTokens: 0,
    reasoningTokens: 0,
  };
  /** Requests to the model. */
  steps = 0;
  costUsd = 0;

  constructor(
    private readonly db: Db,
    private readonly runs: Pick<AiRunLog, 'start' | 'addResponse' | 'replied' | 'fail'>,
  ) {}

  async start(run: RunStart): Promise<string> {
    this.started = run;
    this.runId = await this.runs.start({
      ...run,
      turnId: null,
      conversationId: null,
      // The messages of the test are not rows of `messages` (their ids are made in memory).
      triggerMessageId: null,
      source: 'test_chat',
    });
    return this.runId;
  }

  spentSince(since: Date): Promise<number> {
    return spentSince(this.db, since);
  }

  async addResponse(
    runId: string,
    model: AiModel,
    usage: ResponseUsage | undefined,
  ): Promise<RunUsage & { costUsd: number }> {
    const counted = await this.runs.addResponse(runId, model, usage);
    this.steps += 1;
    this.usage.inputTokens += counted.inputTokens;
    this.usage.cacheReadTokens += counted.cacheReadTokens;
    this.usage.cacheWriteTokens += counted.cacheWriteTokens;
    this.usage.outputTokens += counted.outputTokens;
    this.usage.reasoningTokens += counted.reasoningTokens;
    this.costUsd += counted.costUsd;
    return counted;
  }

  async addToolCall(call: ToolCallRecord): Promise<void> {
    this.calls.push(call);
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
    // The trace without the customer's data, as AiRunLog writes it (stage 10, part 49).
    await this.db.insert(aiToolTraces).values({
      aiRunId: call.aiRunId,
      step: call.step,
      name: call.name,
      params: traceParams(call.input),
      result: traceResult(call.output),
      status: call.error === undefined ? 'ok' : 'error',
      error: call.error === undefined ? null : call.error.slice(0, TOOL_ERROR_MAX),
      durationMs: Math.max(0, Math.round(call.durationMs)),
    });
  }

  replied(runId: string, durationMs: number): Promise<void> {
    return this.runs.replied(runId, durationMs);
  }

  fail(
    runId: string,
    status: 'failed' | 'interrupted',
    error: string | null,
    durationMs: number,
  ): Promise<void> {
    return this.runs.fail(runId, status, error, durationMs);
  }
}
