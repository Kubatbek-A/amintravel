import { randomUUID } from 'node:crypto';
import { LOGGED_SUPPLIER_ERROR_CODES } from '@amin/contracts';
import { inArray } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { findPgError, PgErrorCode } from '../src/db/errors.js';
import { SUPPLIER_ERROR_LOG_CODES, supplierErrors, suppliers } from '../src/db/schema.js';
import {
  type SupplierErrorRecord,
  SupplierErrorStore,
} from '../src/suppliers/supplier-error-store.js';

const TEST_CODES = ['test-errors', 'test-errors-other'];
const HOUR_MS = 60 * 60 * 1000;

describe('SupplierErrorStore', () => {
  let pool: pg.Pool;
  let db: Db;
  let store: SupplierErrorStore;
  let supplierId: string;
  let otherId: string;

  /** A failure of the test's supplier `hoursAgo` hours before `now`. */
  const record = (
    now: Date,
    hoursAgo: number,
    overrides: Partial<SupplierErrorRecord> = {},
  ): SupplierErrorRecord => ({
    supplierId,
    action: 'SearchTour_PRICES',
    code: 'timeout',
    samoCode: null,
    httpStatus: null,
    detail: 'no complete answer within 15000 ms',
    durationMs: 15_000,
    occurredAt: new Date(now.getTime() - hoursAgo * HOUR_MS),
    ...overrides,
  });

  beforeAll(() => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    store = new SupplierErrorStore(db);
  });

  beforeEach(async () => {
    const rows = await db
      .insert(suppliers)
      .values([
        { code: 'test-errors', name: 'Test Errors', adapter: 'samo', envIndex: 9 },
        { code: 'test-errors-other', name: 'Other', adapter: 'samo', envIndex: 8 },
      ])
      .returning({ id: suppliers.id, code: suppliers.code });
    supplierId = rows.find((row) => row.code === 'test-errors')!.id;
    otherId = rows.find((row) => row.code === 'test-errors-other')!.id;
  });

  // The errors of the test suppliers go with them (ON DELETE CASCADE).
  afterEach(async () => {
    await db.delete(suppliers).where(inArray(suppliers.code, TEST_CODES));
  });

  afterAll(async () => {
    await pool.end();
  });

  it('records the codes of the contracts', () => {
    expect([...SUPPLIER_ERROR_LOG_CODES]).toEqual([...LOGGED_SUPPLIER_ERROR_CODES]);
  });

  it("writes a batch and reads it back newest first, with the supplier's name", async () => {
    const now = new Date();
    const written = await store.insert([
      record(now, 3),
      record(now, 1, {
        action: 'SearchTour_TOWNFROMS',
        code: 'auth',
        samoCode: null,
        httpStatus: 403,
        detail: 'blacklisted address 23.88.122.57',
        durationMs: 120,
      }),
      record(now, 2, { code: 'narrow_range', samoCode: 101, httpStatus: 200, detail: 'too wide' }),
    ]);

    const page = await store.page({ supplierId, limit: 50 });

    expect(written).toBe(3);
    expect(page.nextBefore).toBeNull();
    expect(page.entries.map((entry) => entry.code)).toEqual(['auth', 'narrow_range', 'timeout']);
    expect(page.entries[0]).toEqual({
      id: expect.any(String) as string,
      supplierId,
      supplierName: 'Test Errors',
      action: 'SearchTour_TOWNFROMS',
      code: 'auth',
      samoCode: null,
      httpStatus: 403,
      detail: 'blacklisted address 23.88.122.57',
      durationMs: 120,
      occurredAt: new Date(now.getTime() - HOUR_MS).toISOString(),
    });
    expect(page.entries[1]).toMatchObject({ samoCode: 101, httpStatus: 200, detail: 'too wide' });
  });

  it('leaves out a row whose supplier no longer exists, and writes the rest', async () => {
    const now = new Date();

    const written = await store.insert([
      record(now, 1, { supplierId: randomUUID() }),
      record(now, 1),
    ]);

    expect(written).toBe(1);
    expect((await store.page({ supplierId, limit: 50 })).entries).toHaveLength(1);
  });

  it('pages without gaps or repeats, also among failures of the same moment', async () => {
    const now = new Date();
    await store.insert([
      record(now, 0),
      record(now, 0),
      record(now, 0),
      record(now, 1),
      record(now, 2),
    ]);

    const seen: string[] = [];
    let before: string | undefined;
    for (let pages = 0; pages < 3; pages += 1) {
      const page = await store.page({ supplierId, limit: 2, before });
      seen.push(...page.entries.map((entry) => entry.id));
      before = page.nextBefore ?? undefined;
      if (pages < 2) expect(page.nextBefore).toMatch(/^\d+_[0-9a-f-]{36}$/);
      else expect(page.nextBefore).toBeNull();
    }

    expect(seen).toHaveLength(5);
    expect(new Set(seen).size).toBe(5);
    // The failures of the same moment come by their id, newest first.
    expect(seen.slice(0, 3)).toEqual([...seen.slice(0, 3)].sort().reverse());
  });

  it('lists one supplier or one code', async () => {
    const now = new Date();
    await store.insert([
      record(now, 1),
      record(now, 2, { code: 'auth' }),
      record(now, 3, { supplierId: otherId, code: 'auth' }),
    ]);

    const own = await store.page({ supplierId, limit: 50 });
    const other = await store.page({ supplierId: otherId, limit: 50 });
    const auth = await store.page({ code: 'auth', limit: 200 });
    const ownAuth = await store.page({ supplierId, code: 'auth', limit: 50 });

    expect(own.entries.map((entry) => entry.code)).toEqual(['timeout', 'auth']);
    expect(other.entries.map((entry) => entry.supplierName)).toEqual(['Other']);
    const testAuth = auth.entries.filter((entry) =>
      [supplierId, otherId].includes(entry.supplierId),
    );
    expect(testAuth.map((entry) => entry.supplierName)).toEqual(['Test Errors', 'Other']);
    expect(auth.entries.every((entry) => entry.code === 'auth')).toBe(true);
    expect(ownAuth.entries).toHaveLength(1);
  });

  it("counts each supplier's failures of the last day but a narrowed range, and keeps its latest", async () => {
    const now = new Date();
    await store.insert([
      record(now, 30),
      record(now, 20, { code: 'unavailable', action: 'SearchTour_STATES', detail: null }),
      record(now, 2),
      record(now, 25),
      // Narrowed by the search on its own: listed, but not counted.
      record(now, 3, { code: 'narrow_range', samoCode: 101 }),
    ]);

    const summary = await store.summary(now);

    const own = summary.find((entry) => entry.supplierId === supplierId);
    const other = summary.find((entry) => entry.supplierId === otherId);
    expect(own).toEqual({
      supplierId,
      code: 'test-errors',
      name: 'Test Errors',
      lastDay: 2,
      latest: {
        code: 'timeout',
        action: 'SearchTour_PRICES',
        detail: 'no complete answer within 15000 ms',
        occurredAt: new Date(now.getTime() - 2 * HOUR_MS).toISOString(),
      },
    });
    expect(other).toEqual({
      supplierId: otherId,
      code: 'test-errors-other',
      name: 'Other',
      lastDay: 0,
      latest: null,
    });
    // In the order of the environment numbers: Kompas (1) and Crystal Bay (2) first.
    expect(summary.slice(0, 2).map((entry) => entry.code)).toEqual(['kompas', 'crystalbay']);
  });

  it('refuses a code the log does not record', async () => {
    const error: unknown = await db
      .insert(supplierErrors)
      .values({
        supplierId,
        action: 'SearchTour_PRICES',
        // An empty answer is not a failure: the code is not in the table's list.
        code: 'no_results' as 'timeout',
        durationMs: 1,
        occurredAt: new Date(),
      })
      .then(
        () => undefined,
        (reason: unknown) => reason,
      );

    expect(findPgError(error)).toMatchObject({
      code: PgErrorCode.checkViolation,
      constraint: 'supplier_errors_code_check',
    });
  });
});
