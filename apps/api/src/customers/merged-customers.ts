import { eq } from 'drizzle-orm';
import type { Db, Tx } from '../db/client.js';
import { customerMerges } from '../db/schema.js';

/** Longer than any chain of merges of one person. */
const CHAIN_MAX = 20;

/** The record `id` lives on as (stage 8, part 9): itself, unless it was merged into another. */
export async function survivorOf(executor: Db | Tx, id: string): Promise<string> {
  let current = id;
  for (let step = 0; step < CHAIN_MAX; step += 1) {
    const [row] = await executor
      .select({ into: customerMerges.intoCustomerId })
      .from(customerMerges)
      .where(eq(customerMerges.mergedCustomerId, current));
    if (row === undefined) return current;
    current = row.into;
  }
  return current;
}
