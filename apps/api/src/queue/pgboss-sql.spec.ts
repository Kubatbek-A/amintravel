import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { pgbossInstallSql, withoutTransaction } from './pgboss-sql.js';

const MIGRATION = new URL('../../drizzle/0003_pgboss.sql', import.meta.url);

describe('pg-boss schema migration', () => {
  it('is exactly what the generator produces: nobody edited it by hand', async () => {
    expect(await readFile(MIGRATION, 'utf8')).toBe(pgbossInstallSql());
  });

  it('has no transaction control of its own: drizzle owns the transaction', () => {
    const sqlText = pgbossInstallSql();

    // plpgsql function bodies contain `BEGIN` without a semicolon; a statement has one.
    expect(sqlText).not.toMatch(/^\s*(BEGIN|COMMIT|ROLLBACK);\s*$/m);
    expect(sqlText).not.toMatch(/SET LOCAL/);
    expect(sqlText).toContain('CREATE SCHEMA IF NOT EXISTS pgboss;');
    expect(sqlText).toContain('pg_advisory_xact_lock');
  });

  it('refuses a plan whose shape it does not recognise, instead of passing it through', () => {
    expect(() => withoutTransaction('CREATE SCHEMA x;')).toThrow(/expected BEGIN/);
  });
});
