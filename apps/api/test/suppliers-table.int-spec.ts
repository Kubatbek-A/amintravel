import { asc, eq, inArray } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { findPgError, isUniqueViolation, PgErrorCode } from '../src/db/errors.js';
import { suppliers } from '../src/db/schema.js';

/** Codes of the rows this file adds; the seeded rows are never changed here. */
const TEST_CODES = ['test-one', 'test-two'];

/** Rejections are the subject here: returns what an insert threw. */
async function rejection(work: Promise<unknown>): Promise<unknown> {
  try {
    await work;
  } catch (error) {
    return error;
  }
  throw new Error('the database accepted the statement');
}

describe('suppliers table', () => {
  let pool: pg.Pool;
  let db: Db;

  beforeAll(() => {
    const config = loadConfig({ DATABASE_URL: inject('databaseUrl') });
    pool = createPool(config, 'amin-test', () => undefined);
    db = createDb(pool);
  });

  afterEach(async () => {
    await db.delete(suppliers).where(inArray(suppliers.code, TEST_CODES));
  });

  afterAll(async () => {
    await pool.end();
  });

  const newSupplier = (overrides: Partial<typeof suppliers.$inferInsert> = {}) => ({
    code: 'test-one',
    name: 'Test One',
    adapter: 'samo' as const,
    envIndex: 9,
    ...overrides,
  });

  it('holds the two suppliers of v1, both on the SAMO adapter and enabled', async () => {
    const rows = await db
      .select({
        code: suppliers.code,
        name: suppliers.name,
        adapter: suppliers.adapter,
        envIndex: suppliers.envIndex,
        enabled: suppliers.enabled,
        commissionPercent: suppliers.commissionPercent,
      })
      .from(suppliers)
      .where(inArray(suppliers.code, ['kompas', 'crystalbay']))
      .orderBy(asc(suppliers.envIndex));

    expect(rows).toEqual([
      {
        code: 'kompas',
        name: 'Kompas',
        adapter: 'samo',
        envIndex: 1,
        enabled: true,
        commissionPercent: null,
      },
      {
        code: 'crystalbay',
        name: 'Crystal Bay',
        adapter: 'samo',
        envIndex: 2,
        enabled: true,
        commissionPercent: null,
      },
    ]);
  });

  it('has no column for an address, a token or capabilities; only the sync state besides', async () => {
    const columns = await pool.query<{ column_name: string }>(
      "SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'suppliers' ORDER BY ordinal_position",
    );

    expect(columns.rows.map((row) => row.column_name)).toEqual([
      'id',
      'code',
      'name',
      'adapter',
      'env_index',
      'enabled',
      'commission_percent',
      'created_at',
      'updated_at',
      'last_sync_at',
      'last_sync_attempt_at',
      'last_sync_outcome',
      'last_sync_error',
      'last_sync_counts',
      'hotel_details',
    ]);
  });

  it('keeps the commission as an exact decimal with two places', async () => {
    const [row] = await db
      .insert(suppliers)
      .values(newSupplier({ commissionPercent: '12.5' }))
      .returning();

    expect(row?.commissionPercent).toBe('12.50');
  });

  it('rejects a second supplier with the same code or the same environment number', async () => {
    await db.insert(suppliers).values(newSupplier());

    const sameCode = await rejection(
      db.insert(suppliers).values(newSupplier({ code: 'test-one', envIndex: 8 })),
    );
    const sameIndex = await rejection(
      db.insert(suppliers).values(newSupplier({ code: 'test-two', envIndex: 9 })),
    );

    expect(isUniqueViolation(sameCode, 'suppliers_code_key')).toBe(true);
    expect(isUniqueViolation(sameIndex, 'suppliers_env_index_key')).toBe(true);
  });

  it('rejects an adapter the code does not have', async () => {
    const error = await rejection(
      db.insert(suppliers).values(newSupplier({ adapter: 'xmlgate' as 'samo' })),
    );

    expect(findPgError(error)).toMatchObject({
      code: PgErrorCode.checkViolation,
      constraint: 'suppliers_adapter_check',
    });
  });

  it.each([0, 10, -1])('rejects the environment number %d', async (envIndex) => {
    const error = await rejection(db.insert(suppliers).values(newSupplier({ envIndex })));

    expect(findPgError(error)).toMatchObject({
      code: PgErrorCode.checkViolation,
      constraint: 'suppliers_env_index_check',
    });
  });

  it.each(['-0.01', '100.01'])('rejects the commission %s percent', async (commissionPercent) => {
    const error = await rejection(db.insert(suppliers).values(newSupplier({ commissionPercent })));

    expect(findPgError(error)).toMatchObject({
      code: PgErrorCode.checkViolation,
      constraint: 'suppliers_commission_percent_check',
    });
  });

  it.each(['0', '100'])(
    'accepts the commission %s percent, the edge of the range',
    async (value) => {
      const [row] = await db
        .insert(suppliers)
        .values(newSupplier({ commissionPercent: value }))
        .returning();

      expect(Number(row?.commissionPercent)).toBe(Number(value));
    },
  );

  it('moves updated_at on a change and leaves it alone on a no-op update', async () => {
    // A minute in the past, so the comparison does not depend on the clock resolution.
    const earlier = new Date(Date.now() - 60_000);
    const [created] = await db
      .insert(suppliers)
      .values(newSupplier({ createdAt: earlier, updatedAt: earlier }))
      .returning();

    const [unchanged] = await db
      .update(suppliers)
      .set({ enabled: true })
      .where(eq(suppliers.id, created!.id))
      .returning();
    const [changed] = await db
      .update(suppliers)
      .set({ enabled: false })
      .where(eq(suppliers.id, created!.id))
      .returning();

    expect(unchanged?.updatedAt).toEqual(earlier);
    expect(changed!.updatedAt.getTime()).toBeGreaterThan(earlier.getTime() + 30_000);
  });
});
