import { readFileSync } from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { MIGRATIONS_FOLDER, runMigrations } from '../src/db/migrate.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { migrationsUpTo } from './support/migrations.js';

const PREVIEW = path.resolve(
  import.meta.dirname,
  '../../../docs/superpowers/plans/2026-11-17-stage-10/56-usernames-preview.sql',
);

/** The migration just before 0113, whichever it is once other parts are merged. */
function tagBefore(tag: string): string {
  const journal = JSON.parse(
    readFileSync(path.join(MIGRATIONS_FOLDER, 'meta', '_journal.json'), 'utf8'),
  ) as { entries: { tag: string }[] };
  const index = journal.entries.findIndex((entry) => entry.tag === tag);
  return journal.entries[index - 1]!.tag;
}

/**
 * What migrations 0113 and 0114 (stage 10, part 56) do to accounts written while the email was the
 * name to sign in with: a database of its own that stands as before them.
 */
describe('migration 0113_manager_usernames', () => {
  let name: string;
  let url: string;
  let client: pg.Client;
  let preview: { role: string; username: string; taken_twice: boolean }[];
  const accounts: [string, string][] = [
    ['admin', 'Ana@Example.com'],
    ['manager', 'ana@other.kg'],
    ['manager', 'Иван.Petrov+tours@mail.kg'],
    ['manager', 'ab@mail.kg'],
    ['admin', '._Боб@mail.kg'],
    ['manager', `${'x'.repeat(40)}@mail.kg`],
    ['manager', `${'X'.repeat(40)}@mail.ru`],
  ];

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_usernames');
    name = database.name;
    url = database.url;
    const before = await migrationsUpTo(tagBefore('0113_manager_usernames'));
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    client = new pg.Client({ connectionString: url });
    await client.connect();
    for (const [index, [role, email]] of accounts.entries()) {
      await client.query(
        `INSERT INTO managers (email, name, password_hash, role, created_at)
         VALUES ($1, $2, $3, $4, now() + make_interval(secs => $5))`,
        [email, `Имя ${index}`, `hash-${index}`, role, index],
      );
    }
    await client.query(
      `INSERT INTO manager_sessions (manager_id, token_hash, expires_at)
       SELECT id, 'token-of-ana', now() + interval '1 day' FROM managers WHERE email = 'Ana@Example.com'`,
    );
    await client.query(
      "INSERT INTO login_attempts (email, ip, succeeded) VALUES ('ana', '1.2.3.4', false)",
    );
    preview = (await client.query(readFileSync(PREVIEW, 'utf8'))).rows as typeof preview;
    await runMigrations(url);
  });

  afterAll(async () => {
    await client.end();
    await dropDatabase(inject('adminUrl'), name);
  });

  const stored = async () =>
    (
      await client.query<{ role: string; username: string; name: string; password_hash: string }>(
        'SELECT role, username, name, password_hash FROM managers ORDER BY created_at, id',
      )
    ).rows;

  it('names each account by its email before «@», the same part twice with a digit at the end', async () => {
    expect((await stored()).map((row) => row.username)).toEqual([
      'ana',
      'ana2',
      'petrovtours',
      'user4',
      'user5',
      'x'.repeat(30),
      `${'x'.repeat(29)}2`,
    ]);
  });

  it('keeps the names, the roles, the passwords and the sessions', async () => {
    const rows = await stored();
    expect(rows.map((row) => [row.role, row.name, row.password_hash])).toEqual(
      accounts.map(([role], index) => [role, `Имя ${index}`, `hash-${index}`]),
    );
    const sessions = await client.query<{ username: string }>(
      'SELECT m.username FROM manager_sessions s JOIN managers m ON m.id = s.manager_id',
    );
    expect(sessions.rows).toEqual([{ username: 'ana' }]);
  });

  it('keeps the email columns as optional ones, drops the old attempts', async () => {
    const columns = await client.query<{
      table_name: string;
      column_name: string;
      is_nullable: string;
    }>(
      `SELECT table_name, column_name, is_nullable FROM information_schema.columns
       WHERE table_name IN ('managers', 'login_attempts') AND column_name IN ('email', 'username')
       ORDER BY table_name, column_name`,
    );
    expect(columns.rows).toEqual([
      { table_name: 'login_attempts', column_name: 'email', is_nullable: 'YES' },
      { table_name: 'login_attempts', column_name: 'username', is_nullable: 'NO' },
      { table_name: 'managers', column_name: 'email', is_nullable: 'YES' },
      { table_name: 'managers', column_name: 'username', is_nullable: 'NO' },
    ]);
    const attempts = await client.query('SELECT 1 FROM login_attempts');
    expect(attempts.rowCount).toBe(0);
  });

  it('leaves the row of a manager as the release before reads it - with the email', async () => {
    const rows = await client.query<{ email: string | null; password_hash: string }>(
      'SELECT * FROM managers ORDER BY created_at, id',
    );
    expect(rows.rows.map((row) => row.email)).toEqual(accounts.map(([, email]) => email));
    expect(rows.rows.map((row) => row.password_hash)).toEqual(accounts.map((_, i) => `hash-${i}`));
  });

  it('lets the release before write an attempt, and an account without an email be many', async () => {
    await client.query(
      "INSERT INTO login_attempts (email, ip, succeeded) VALUES ('a@b.kg', '1.1.1.1', false)",
    );
    for (const username of ['nomail1', 'nomail2']) {
      await client.query(
        "INSERT INTO managers (username, name, password_hash, role) VALUES ($1, 'x', 'h', 'manager')",
        [username],
      );
    }
    const nulls = await client.query('SELECT 1 FROM managers WHERE email IS NULL');
    expect(nulls.rowCount).toBe(2);
    await client.query('DELETE FROM managers WHERE email IS NULL');
    await client.query('DELETE FROM login_attempts');
  });

  it('was shown beforehand by the read-only preview, role by role', async () => {
    const rows = await stored();
    expect(preview).toEqual(
      rows.map((row) => ({ role: row.role, username: row.username, taken_twice: false })),
    );
  });

  it('refuses a username against the rule or taken in another case', async () => {
    await expect(
      client.query(
        "INSERT INTO managers (username, name, password_hash, role) VALUES ('Ana', 'x', 'h', 'manager')",
      ),
    ).rejects.toThrow(/managers_username_check/);
    await expect(
      client.query(
        "INSERT INTO managers (username, name, password_hash, role) VALUES ('ana', 'x', 'h', 'manager')",
      ),
    ).rejects.toThrow(/managers_username_key/);
  });
});
