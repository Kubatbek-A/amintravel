import { lt } from 'drizzle-orm';
import type { Db } from '../../db/client.js';
import { aiTestTurns } from '../../db/schema.js';

/**
 * A turn of the test chat is kept this long (stage 6, part 5b): the row holds the administrator's
 * test — its messages and the reply — and the panel keeps the history itself while the tab is
 * open. The pass (`ai_runs`, the cost) stays for good, its calls 90 days, as a customer's.
 */
export const TEST_CHAT_RETENTION_HOURS = 24;

/** Removes the turns of the test chat made more than TEST_CHAT_RETENTION_HOURS ago; how many went. */
export async function removeOldTestChatTurns(db: Db, now: Date): Promise<number> {
  const before = new Date(now.getTime() - TEST_CHAT_RETENTION_HOURS * 3_600_000);
  // Counted from the command tag; by `ai_test_turns_created_at_idx`. A few rows a day: no batches.
  const result = await db.delete(aiTestTurns).where(lt(aiTestTurns.createdAt, before));
  return result.rowCount ?? 0;
}
