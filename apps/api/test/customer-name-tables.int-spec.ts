import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { runMigrations } from '../src/db/migrate.js';
import { CUSTOMER_MANUAL_NAME_MAX } from '../src/db/schema.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { reopenMigrationsFrom } from './support/migrations.js';

/** The constraint a statement broke; undefined when it went through. */
async function brokenConstraint(work: Promise<unknown>): Promise<string | undefined> {
  try {
    await work;
    return undefined;
  } catch (error) {
    if (error instanceof pg.DatabaseError) return error.constraint;
    throw error;
  }
}

/**
 * The name a manager gives a customer and the index of the unread conversations (migration 0035,
 * stage 5, part 6c). A database of its own, migrated: no row of these tests reaches another file.
 */
describe('the name of a customer and the unread conversations in the tables', () => {
  const created: string[] = [];
  let url: string;
  let client: pg.Client;

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    created.push(database.name);
    url = database.url;
    await runMigrations(url);
    client = new pg.Client({ connectionString: url });
    await client.connect();
  });

  afterAll(async () => {
    await client.end();
    await Promise.all(created.map((name) => dropDatabase(inject('adminUrl'), name)));
  });

  const customer = (manualName: string | null) =>
    client.query<{ id: string }>('INSERT INTO customers (manual_name) VALUES ($1) RETURNING id', [
      manualName,
    ]);

  it('keeps a name of one to 100 characters, or none', async () => {
    expect(CUSTOMER_MANUAL_NAME_MAX).toBe(100);
    expect(await brokenConstraint(customer(null))).toBeUndefined();
    expect(await brokenConstraint(customer('Айгуль (Анталья)'))).toBeUndefined();
    expect(await brokenConstraint(customer('а'.repeat(100)))).toBeUndefined();
    expect(await brokenConstraint(customer(''))).toBe('customers_manual_name_check');
    expect(await brokenConstraint(customer('а'.repeat(101)))).toBe('customers_manual_name_check');
  });

  it('indexes only the conversations with unread messages', async () => {
    const { rows } = await client.query<{ indexdef: string }>(
      "SELECT indexdef FROM pg_indexes WHERE indexname = 'conversations_unread_idx'",
    );

    expect(rows).toHaveLength(1);
    expect(rows[0]!.indexdef).toContain('(last_message_at)');
    expect(rows[0]!.indexdef).toContain('WHERE (unread_count > 0)');
  });

  it('runs 0035 again over itself, keeping the names', async () => {
    const { rows } = await customer('Айгуль');

    const reopened = await reopenMigrationsFrom(client, '0035_customer_name');

    expect(reopened).toBeGreaterThanOrEqual(5);
    expect(await runMigrations(url)).toEqual({ applied: reopened });
    const kept = await client.query<{ manual_name: string }>(
      'SELECT manual_name FROM customers WHERE id = $1',
      [rows[0]!.id],
    );
    expect(kept.rows).toEqual([{ manual_name: 'Айгуль' }]);
    expect(await brokenConstraint(customer(''))).toBe('customers_manual_name_check');
  });
});
