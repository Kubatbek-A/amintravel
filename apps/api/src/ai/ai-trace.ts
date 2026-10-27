import {
  AI_TRACE_CALLS_MAX,
  AI_TRACE_RUNS_MAX,
  type AiRunView,
  type AiToolCallView,
  type AiTrace,
} from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { desc, eq, getTableColumns, inArray, sql } from 'drizzle-orm';
import { withoutCustomerData } from '../conversations/data-error.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { aiRuns, aiTurns, toolCalls } from '../db/schema.js';
import { TOOL_CALL_RETENTION_DAYS } from './tool-call-retention.js';

/**
 * The trace of the AI's turn behind one of its replies (spec, section 9, `GET /messages/:id/trace`;
 * stage 4, part 5). The reply names its pass (`ai_runs.reply_message_id`, a unique index); the
 * trace is every pass of that turn — the ones the customer's new messages superseded too — the
 * latest AI_TRACE_RUNS_MAX of them, oldest first, each with its calls of tools in order: the latest
 * AI_TRACE_CALLS_MAX calls of them all, so a turn of many passes loses the oldest calls, never those
 * of the pass that replied (stage 4, part 6). Three queries by indexes, none of them over the
 * table. A pass the database still calls `running` whose
 * turn is over, or whose lease ran out, was left behind by a worker that stopped: it shows as
 * `interrupted` (stage 4 plan, «Переносы из части 4»). A reply whose turn the cleanup removed
 * (older than 180 days, stage 6, part 3) shows its own pass alone. Errors carry no customer's data.
 */
@Injectable()
export class AiTraces {
  constructor(@InjectDb() private readonly db: Db) {}

  /** The trace of the reply `messageId`; undefined when no pass of the AI queued it. */
  async ofReply(messageId: string): Promise<AiTrace | undefined> {
    return withoutCustomerData('read a trace of the AI', async () => {
      const [replied] = await this.db
        .select({ id: aiRuns.id, turnId: aiRuns.turnId, conversationId: aiRuns.conversationId })
        .from(aiRuns)
        .where(eq(aiRuns.replyMessageId, messageId));
      // A pass of the test chat (stage 6, part 5b) has no conversation and never a reply.
      if (replied === undefined || replied.conversationId === null) return undefined;
      const ofTurn =
        replied.turnId === null ? eq(aiRuns.id, replied.id) : eq(aiRuns.turnId, replied.turnId);
      const runs = (
        await this.db
          .select({
            ...getTableColumns(aiRuns),
            leftBehind: sql<boolean>`(${aiTurns.id} is null or ${aiTurns.status} <> 'running' or ${aiTurns.leaseUntil} < now())`,
            toolCallsRemoved: sql<boolean>`(${aiRuns.createdAt} < now() - make_interval(days => ${sql.raw(String(TOOL_CALL_RETENTION_DAYS))}))`,
          })
          .from(aiRuns)
          .leftJoin(aiTurns, eq(aiTurns.id, aiRuns.turnId))
          .where(ofTurn)
          .orderBy(desc(aiRuns.createdAt), desc(aiRuns.id))
          .limit(AI_TRACE_RUNS_MAX)
      ).reverse();
      // The newest calls first (the ids of the passes are uuidv7: they grow with the time they
      // were written), then back in their order for the trace.
      const calls = (
        await this.db
          .select()
          .from(toolCalls)
          .where(
            inArray(
              toolCalls.aiRunId,
              runs.map((run) => run.id),
            ),
          )
          .orderBy(desc(toolCalls.aiRunId), desc(toolCalls.step), desc(toolCalls.createdAt))
          .limit(AI_TRACE_CALLS_MAX)
      ).reverse();
      const callsOf = Map.groupBy(calls, (call) => call.aiRunId);
      return {
        messageId,
        conversationId: replied.conversationId,
        runs: runs.map((run): AiRunView => ({
          id: run.id,
          status: run.status === 'running' && run.leftBehind ? 'interrupted' : run.status,
          model: run.model,
          effort: run.effort,
          promptVersions: run.promptVersions,
          steps: run.steps,
          inputTokens: run.inputTokens,
          cacheReadTokens: run.cacheReadTokens,
          cacheWriteTokens: run.cacheWriteTokens,
          outputTokens: run.outputTokens,
          reasoningTokens: run.reasoningTokens,
          costUsd: run.costUsd,
          durationMs: run.durationMs,
          error: run.error,
          createdAt: run.createdAt.toISOString(),
          finishedAt: run.finishedAt?.toISOString() ?? null,
          reply: run.id === replied.id,
          toolCallsRemoved: run.toolCallsRemoved,
          toolCalls: (callsOf.get(run.id) ?? []).map((call): AiToolCallView => ({
            id: call.id,
            step: call.step,
            name: call.name,
            input: call.input,
            output: call.output,
            status: call.status,
            error: call.error,
            durationMs: call.durationMs,
            createdAt: call.createdAt.toISOString(),
          })),
        })),
      };
    });
  }
}
