import { NOT_CUSTOMER_KINDS as CONTRACT_KINDS } from '@amin/contracts';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { runMigrations } from '../src/db/migrate.js';
import { NOT_CUSTOMER_KINDS, NOT_CUSTOMER_NOTE_MAX } from '../src/db/schema.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { migrationsUpTo, reopenMigrationsFrom } from './support/migrations.js';

/*
 * Migration 0132 (stage 10, part 106), in a database of its own that stands as before it: the mark
 * «Не клиент» of a customer — its kind, a manager's words, when and who — every customer there is a
 * customer still; a deal is lost by the reason of the system `not_customer`; the history records
 * the mark. The code before the part reads none of it. Run again, nothing changes.
 */

const CHECK_VIOLATION = '23514';

describe('migration 0132_not_customer', () => {
  let database: { name: string; url: string };
  let client: pg.Client;
  let customerId: string;
  let managerId: string;
  let dealId: string;

  /** The code of the error of a statement; null — it went through. */
  async function refusal(text: string, values: unknown[]): Promise<string | null> {
    try {
      await client.query('SAVEPOINT probe');
      await client.query(text, values);
      await client.query('RELEASE SAVEPOINT probe');
      return null;
    } catch (error) {
      await client.query('ROLLBACK TO SAVEPOINT probe');
      return (error as { code?: string }).code ?? 'unknown';
    }
  }

  beforeAll(async () => {
    database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    const before = await migrationsUpTo('0131_phone_answered_marks');
    try {
      await runMigrations(database.url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    client = new pg.Client({ connectionString: database.url });
    await client.connect();
    const { rows: managers } = await client.query<{ id: string }>(
      `INSERT INTO managers (username, name, password_hash, role)
       VALUES ('marks-106', 'Айпери', 'scrypt$placeholder', 'manager') RETURNING id`,
    );
    managerId = managers[0]!.id;
    const { rows: customers } = await client.query<{ id: string }>(
      "INSERT INTO customers (name) VALUES ('Водитель') RETURNING id",
    );
    customerId = customers[0]!.id;
    const { rows: deals } = await client.query<{ id: string }>(
      `INSERT INTO deals (customer_id, stage, facts_since) VALUES ($1, 'discovery', now())
       RETURNING id`,
      [customerId],
    );
    dealId = deals[0]!.id;
  });

  afterAll(async () => {
    await client.end();
    await dropDatabase(inject('adminUrl'), database.name);
  });

  it('adds the mark; every customer there is stays a customer', async () => {
    // 0132, 0133 of part 107 and 0134 of part 110.
    expect(await runMigrations(database.url)).toEqual({ applied: 3 });

    const { rows } = await client.query(
      `SELECT not_customer, not_customer_note, not_customer_at, not_customer_by
         FROM customers WHERE id = $1`,
      [customerId],
    );
    expect(rows).toEqual([
      { not_customer: null, not_customer_note: null, not_customer_at: null, not_customer_by: null },
    ]);
  });

  it('takes a kind with its time and words, and refuses what does not hold together', async () => {
    await client.query('BEGIN');
    try {
      const mark = (kind: string | null, at: string | null, note: string | null) =>
        refusal(
          `UPDATE customers SET not_customer = $2, not_customer_at = $3, not_customer_note = $4,
             not_customer_by = $5 WHERE id = $1`,
          [customerId, kind, at, note, managerId],
        );
      expect(await mark('partner', '2026-12-15T10:00:00Z', 'поставщик трансфера')).toBeNull();
      expect(await mark('spam', '2026-12-15T10:00:00Z', null)).toBeNull();
      expect(await mark('boss', '2026-12-15T10:00:00Z', null)).toBe(CHECK_VIOLATION);
      expect(await mark('spam', null, null)).toBe(CHECK_VIOLATION);
      expect(await mark(null, '2026-12-15T10:00:00Z', null)).toBe(CHECK_VIOLATION);
      expect(await mark(null, null, 'слова без отметки')).toBe(CHECK_VIOLATION);
      expect(await mark('other', '2026-12-15T10:00:00Z', '')).toBe(CHECK_VIOLATION);
      expect(
        await mark('other', '2026-12-15T10:00:00Z', 'я'.repeat(NOT_CUSTOMER_NOTE_MAX + 1)),
      ).toBe(CHECK_VIOLATION);
      // A manager deleted: who marked is forgotten, the mark stays.
      await client.query('UPDATE customers SET not_customer_by = NULL WHERE id = $1', [customerId]);
      const { rows } = await client.query(
        'SELECT not_customer, not_customer_note FROM customers WHERE id = $1',
        [customerId],
      );
      expect(rows).toEqual([{ not_customer: 'spam', not_customer_note: null }]);
    } finally {
      await client.query('ROLLBACK');
    }
  });

  it('closes a deal by the reason not_customer and records the mark in the history', async () => {
    await client.query('BEGIN');
    try {
      expect(
        await refusal(
          `UPDATE deals SET stage = 'lost', lost_reason = 'not_customer', lost_from_stage = 'discovery',
             closed_at = now() WHERE id = $1`,
          [dealId],
        ),
      ).toBeNull();
      expect(
        await refusal(
          `INSERT INTO customer_changes (customer_id, manager_id, field, before, after)
           VALUES ($1, $2, 'notCustomer', NULL, 'partner')`,
          [customerId, managerId],
        ),
      ).toBeNull();
      expect(
        await refusal("UPDATE deals SET lost_reason = 'not_a_reason' WHERE id = $1", [dealId]),
      ).toBe(CHECK_VIOLATION);
    } finally {
      await client.query('ROLLBACK');
    }
  });

  it('changes nothing when run again', async () => {
    const before = await client.query('SELECT * FROM customers WHERE id = $1', [customerId]);

    expect(await reopenMigrationsFrom(client, '0132_not_customer')).toBe(3);
    // 0132, 0133 of part 107 and 0134 of part 110.
    expect(await runMigrations(database.url)).toEqual({ applied: 3 });

    const after = await client.query('SELECT * FROM customers WHERE id = $1', [customerId]);
    expect(after.rows).toEqual(before.rows);
  });

  it('keeps the kinds of the schema and of the contracts the same', () => {
    expect([...NOT_CUSTOMER_KINDS]).toEqual([...CONTRACT_KINDS]);
  });
});
