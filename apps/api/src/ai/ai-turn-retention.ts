import { and, asc, inArray, lt, ne } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { aiTurns } from '../db/schema.js';

/**
 * A turn of the AI is kept this long after it started (stage 6, part 3). It holds no text — a
 * conversation, a status, a lease and times — and its passes (`ai_runs`: counts, cost, codes) stay
 * for good: their turn_id is emptied (ON DELETE SET NULL), the trace of an old reply shows its own
 * pass alone.
 */
export const AI_TURN_RETENTION_DAYS = 180;

/**
 * How much one cleanup removes: AI_TURN_RETENTION_BATCH turns per statement, at most
 * AI_TURN_RETENTION_MAX_BATCHES statements per run (20 000 turns). The cleanup runs every 15
 * minutes; a working number makes a few hundred turns a day.
 */
export const AI_TURN_RETENTION_BATCH = 1_000;
export const AI_TURN_RETENTION_MAX_BATCHES = 20;

export interface AiTurnRetentionLimits {
  batch: number;
  maxBatches: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Removes the turns that started more than AI_TURN_RETENTION_DAYS ago and are over, oldest first,
 * in bounded batches picked by `ai_turns_created_at_idx`; a turn still `running` stays (its lease
 * is the business of `AiTurns`). Returns how many went.
 */
export async function removeOldAiTurns(
  db: Db,
  now: Date,
  limits: AiTurnRetentionLimits = {
    batch: AI_TURN_RETENTION_BATCH,
    maxBatches: AI_TURN_RETENTION_MAX_BATCHES,
  },
): Promise<number> {
  const before = new Date(now.getTime() - AI_TURN_RETENTION_DAYS * DAY_MS);
  let removed = 0;
  for (let batch = 0; batch < limits.maxBatches; batch += 1) {
    const old = db
      .select({ id: aiTurns.id })
      .from(aiTurns)
      .where(and(lt(aiTurns.createdAt, before), ne(aiTurns.status, 'running')))
      .orderBy(asc(aiTurns.createdAt))
      .limit(limits.batch);
    // Counted from the command tag: RETURNING would ship every deleted id back just to count them.
    const result = await db.delete(aiTurns).where(inArray(aiTurns.id, old));
    const count = result.rowCount ?? 0;
    removed += count;
    if (count < limits.batch) break;
  }
  return removed;
}
