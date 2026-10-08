import { eq, inArray } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { supplierErrors, suppliers } from '../src/db/schema.js';
import {
  removeOldSupplierErrors,
  SUPPLIER_ERROR_RETENTION_BATCH,
  SUPPLIER_ERROR_RETENTION_DAYS,
  SUPPLIER_ERROR_RETENTION_MAX_BATCHES,
} from '../src/suppliers/supplier-error-retention.js';
import { CleanupService } from '../src/worker/cleanup.service.js';

const DAY_MS = 24 * 60 * 60 * 1000;

describe('the retention of supplier errors', () => {
  let pool: pg.Pool;
  let db: Db;
  let supplierId: string;

  /** A failure of the test's supplier `daysAgo` days before `now`; returns its id. */
  const seed = async (now: Date, daysAgo: number): Promise<string> => {
    const [row] = await db
      .insert(supplierErrors)
      .values({
        supplierId,
        action: 'SearchTour_PRICES',
        code: 'timeout',
        durationMs: 15_000,
        occurredAt: new Date(now.getTime() - daysAgo * DAY_MS),
      })
      .returning({ id: supplierErrors.id });
    return row!.id;
  };
  const left = async (ids: string[]) =>
    (
      await db
        .select({ id: supplierErrors.id })
        .from(supplierErrors)
        .where(inArray(supplierErrors.id, ids))
    ).map((row) => row.id);

  beforeAll(() => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
  });

  beforeEach(async () => {
    const [row] = await db
      .insert(suppliers)
      .values({ code: 'test-retention', name: 'Test Retention', adapter: 'samo', envIndex: 9 })
      .returning({ id: suppliers.id });
    supplierId = row!.id;
  });

  // The supplier's errors go with it (ON DELETE CASCADE).
  afterEach(async () => {
    await db.delete(suppliers).where(eq(suppliers.code, 'test-retention'));
  });

  afterAll(async () => {
    await pool.end();
  });

  it('removes the failures older than 30 days and keeps the rest', async () => {
    const now = new Date();
    const old = await seed(now, SUPPLIER_ERROR_RETENTION_DAYS + 1);
    const older = await seed(now, SUPPLIER_ERROR_RETENTION_DAYS + 40);
    const kept = await seed(now, SUPPLIER_ERROR_RETENTION_DAYS - 1);
    const fresh = await seed(now, 0);

    const removed = await removeOldSupplierErrors(db, now);

    expect(removed).toBe(2);
    expect((await left([old, older, kept, fresh])).sort()).toEqual([kept, fresh].sort());
  });

  it('removes them in batches, oldest first, and no more batches than a run allows', async () => {
    const now = new Date();
    const ids: string[] = [];
    for (let day = 0; day < 5; day += 1) {
      ids.push(await seed(now, SUPPLIER_ERROR_RETENTION_DAYS + 10 - day));
    }

    expect(await removeOldSupplierErrors(db, now, { batch: 2, maxBatches: 2 })).toBe(4);
    // The newest of the five is the one left for the next run.
    expect(await left(ids)).toEqual([ids[4]]);
    expect(await removeOldSupplierErrors(db, now, { batch: 2, maxBatches: 2 })).toBe(1);
    expect(await left(ids)).toEqual([]);
  });

  it('keeps each run bounded: 5 000 rows a statement, twenty statements a run', () => {
    expect(SUPPLIER_ERROR_RETENTION_BATCH).toBe(5_000);
    expect(SUPPLIER_ERROR_RETENTION_MAX_BATCHES).toBe(20);
  });

  it('is part of the cleanup job', async () => {
    const now = new Date();
    const old = await seed(now, SUPPLIER_ERROR_RETENTION_DAYS + 1);
    const lines: { fields: unknown; message: string }[] = [];
    const logger = {
      info: (fields: unknown, message: string) => lines.push({ fields, message }),
    } as unknown as PinoLogger;

    const result = await new CleanupService(db, logger).run(now);

    expect(await left([old])).toEqual([]);
    expect(result.supplierErrors).toBeGreaterThanOrEqual(1);
    expect(lines).toEqual([{ fields: result, message: 'cleanup done' }]);
  });
});
