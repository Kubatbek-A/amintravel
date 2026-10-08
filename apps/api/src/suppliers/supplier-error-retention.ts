import { asc, inArray, lt } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { supplierErrors } from '../db/schema.js';

/** Failed requests to suppliers are kept this long (stage 2 plan, section 7). */
export const SUPPLIER_ERROR_RETENTION_DAYS = 30;

/**
 * How much one cleanup removes: SUPPLIER_ERROR_RETENTION_BATCH rows per statement, at most
 * SUPPLIER_ERROR_RETENTION_MAX_BATCHES statements per run (100 000 rows). The cleanup runs every
 * 15 minutes, so even a supplier failing every request for weeks is caught up within a few runs,
 * and no statement comes near the statement timeout.
 */
export const SUPPLIER_ERROR_RETENTION_BATCH = 5_000;
export const SUPPLIER_ERROR_RETENTION_MAX_BATCHES = 20;

export interface SupplierErrorRetentionLimits {
  batch: number;
  maxBatches: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Removes the failures older than SUPPLIER_ERROR_RETENTION_DAYS, oldest first, in bounded batches
 * picked by `supplier_errors_occurred_at_idx`. Returns how many rows went.
 */
export async function removeOldSupplierErrors(
  db: Db,
  now: Date,
  limits: SupplierErrorRetentionLimits = {
    batch: SUPPLIER_ERROR_RETENTION_BATCH,
    maxBatches: SUPPLIER_ERROR_RETENTION_MAX_BATCHES,
  },
): Promise<number> {
  const before = new Date(now.getTime() - SUPPLIER_ERROR_RETENTION_DAYS * DAY_MS);
  let removed = 0;
  for (let batch = 0; batch < limits.maxBatches; batch += 1) {
    const old = db
      .select({ id: supplierErrors.id })
      .from(supplierErrors)
      .where(lt(supplierErrors.occurredAt, before))
      .orderBy(asc(supplierErrors.occurredAt))
      .limit(limits.batch);
    // Counted from the command tag: RETURNING would ship every deleted id back just to count them.
    const result = await db.delete(supplierErrors).where(inArray(supplierErrors.id, old));
    const count = result.rowCount ?? 0;
    removed += count;
    if (count < limits.batch) break;
  }
  return removed;
}
