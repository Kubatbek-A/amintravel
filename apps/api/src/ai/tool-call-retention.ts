import { asc, inArray, lt } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { toolCalls } from '../db/schema.js';

/**
 * What the AI's tools were given and gave back is kept this long: `create_lead` is given the
 * customer's name (the owner's decision, stage 4 plan, question 6) and, since stage 10 part 26, the
 * phone the customer wrote; `handoff_to_human` too, since part 28. The runs themselves (`ai_runs`:
 * counts, cost, codes) stay.
 */
export const TOOL_CALL_RETENTION_DAYS = 90;

/**
 * How much one cleanup removes: TOOL_CALL_RETENTION_BATCH rows per statement, at most
 * TOOL_CALL_RETENTION_MAX_BATCHES statements per run (20 000 rows). The cleanup runs every 15
 * minutes; a few thousand turns a month call a few tools each.
 */
export const TOOL_CALL_RETENTION_BATCH = 1_000;
export const TOOL_CALL_RETENTION_MAX_BATCHES = 20;

export interface ToolCallRetentionLimits {
  batch: number;
  maxBatches: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Removes the calls of tools made more than TOOL_CALL_RETENTION_DAYS ago, oldest first, in bounded
 * batches picked by `tool_calls_created_at_idx`. Returns how many rows went.
 */
export async function removeOldToolCalls(
  db: Db,
  now: Date,
  limits: ToolCallRetentionLimits = {
    batch: TOOL_CALL_RETENTION_BATCH,
    maxBatches: TOOL_CALL_RETENTION_MAX_BATCHES,
  },
): Promise<number> {
  const before = new Date(now.getTime() - TOOL_CALL_RETENTION_DAYS * DAY_MS);
  let removed = 0;
  for (let batch = 0; batch < limits.maxBatches; batch += 1) {
    const old = db
      .select({ id: toolCalls.id })
      .from(toolCalls)
      .where(lt(toolCalls.createdAt, before))
      .orderBy(asc(toolCalls.createdAt))
      .limit(limits.batch);
    // Counted from the command tag: RETURNING would ship every deleted id back just to count them.
    const result = await db.delete(toolCalls).where(inArray(toolCalls.id, old));
    const count = result.rowCount ?? 0;
    removed += count;
    if (count < limits.batch) break;
  }
  return removed;
}
