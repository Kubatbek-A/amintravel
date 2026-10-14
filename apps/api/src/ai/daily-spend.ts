import { sql } from 'drizzle-orm';
import type { Db, Tx } from '../db/client.js';
import { aiRuns, mediaRuns } from '../db/schema.js';

/**
 * What the AI cost since `since`, in US dollars: the passes of its turns (`ai_runs`) and the requests
 * about the customers' files (`media_runs`, stage 5, part 4) — the daily limit `ai.dailyBudgetUsd`
 * counts both (the map of stage 5, question 11). One statement; each table by its index on time.
 */
export async function spentSince(executor: Db | Tx, since: Date): Promise<number> {
  const at = since.toISOString();
  const result = await executor.execute<{ spent: string }>(
    sql`SELECT (SELECT coalesce(sum(${aiRuns.costUsd}), 0) FROM ${aiRuns} WHERE ${aiRuns.createdAt} >= ${at}::timestamptz) + (SELECT coalesce(sum(${mediaRuns.costUsd}), 0) FROM ${mediaRuns} WHERE ${mediaRuns.createdAt} >= ${at}::timestamptz) AS spent`,
  );
  return Number(result.rows[0]?.spent ?? 0);
}

/**
 * One reader of the spending at a time, until the end of its transaction: a take of a turn and a
 * reservation of a transcription never both find the last cents free.
 */
export async function lockDailyBudget(tx: Tx): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended('ai.daily-budget', 0))`);
}
