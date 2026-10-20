import { asc, eq, inArray, sql } from 'drizzle-orm';
import type { Db, Tx } from '../db/client.js';
import { customers, fileRemovals } from '../db/schema.js';
import type { FileStorage } from './file-storage.js';

/** The most queued files one run of the cleanup removes. */
export const FILE_REMOVALS_PER_RUN = 500;

/** What a removal of queued files did: files removed (or gone already), and failures left queued. */
export interface FileRemovalOutcome {
  removed: number;
  failed: number;
}

/**
 * Queues the files of `keys` for removal (stage 6, part 4), in the transaction that lets them go:
 * the file is removed after the commit (removeQueuedFiles), so no file is lost before its row
 * changed, and a failure between them leaves the key here for the next cleanup. A key queued twice
 * is queued once.
 */
export async function queueFileRemovals(executor: Db | Tx, keys: readonly string[]): Promise<void> {
  const unique = [...new Set(keys)];
  if (unique.length === 0) return;
  await executor
    .insert(fileRemovals)
    .values(unique.map((storageKey) => ({ storageKey })))
    .onConflictDoNothing();
}

/**
 * Removes the queued files — `keys` only, or the oldest `limit` of them — then their keys: a file
 * gone already counts as removed (the worker stopped between the two). A key a customer refers to
 * again (`customers.avatar_key`: the profile wrote the picture again since it was queued) leaves the
 * queue without its file. A file that cannot be removed stays queued for the next run; its key is
 * not logged here (the caller logs counts). Without a storage nothing is removed and nothing leaves
 * the queue.
 */
export async function removeQueuedFiles(
  db: Db,
  storage: FileStorage | null,
  options: { keys?: readonly string[]; limit?: number } = {},
): Promise<FileRemovalOutcome> {
  const outcome: FileRemovalOutcome = { removed: 0, failed: 0 };
  if (storage === null || options.keys?.length === 0) return outcome;
  const rows = await db
    .select({
      storageKey: fileRemovals.storageKey,
      inUse: sql<boolean>`exists (select 1 from ${customers} c where c.avatar_key = ${fileRemovals.storageKey})`,
    })
    .from(fileRemovals)
    .where(
      options.keys === undefined ? undefined : inArray(fileRemovals.storageKey, [...options.keys]),
    )
    .orderBy(asc(fileRemovals.createdAt), asc(fileRemovals.storageKey))
    .limit(options.limit ?? FILE_REMOVALS_PER_RUN);
  for (const row of rows) {
    try {
      if (!row.inUse) await storage.remove(row.storageKey);
      await db.delete(fileRemovals).where(eq(fileRemovals.storageKey, row.storageKey));
      if (!row.inUse) outcome.removed += 1;
    } catch {
      outcome.failed += 1;
    }
  }
  return outcome;
}
