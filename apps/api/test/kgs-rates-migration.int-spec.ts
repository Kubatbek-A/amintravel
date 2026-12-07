import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { MIGRATIONS_FOLDER, runMigrations } from '../src/db/migrate.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { migrationsUpTo, reopenMigrationsFrom } from './support/migrations.js';

/**
 * What migrations 0106 and 0107 do (stage 10, part 59), in a database of its own: the rates of
 * roubles and tenge go from the stored rates, those of dollars and euros become the first rows of
 * `kgs_rates` (set by hand); run again, nothing changes.
 */
/** The migrations after 0096 (the build of stage 10 runs the other parts' with them). */
const AFTER_0096 = (
  JSON.parse(readFileSync(join(MIGRATIONS_FOLDER, 'meta', '_journal.json'), 'utf8')) as {
    entries: { tag: string }[];
  }
).entries.filter((entry) => entry.tag > '0096_sales_no_other_dates').length;

describe('migrations 0106_kgs_rates_currencies and 0107_kgs_rates', () => {
  let name: string;
  let url: string;
  let client: pg.Client;

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    name = database.name;
    url = database.url;
    const before = await migrationsUpTo('0096_sales_no_other_dates');
    try {
      await runMigrations(url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    client = new pg.Client({ connectionString: url });
    await client.connect();
    // The value of the server on 2026-12-07.
    await client.query(
      `INSERT INTO settings (key, value) VALUES ('business.kgsRates', '{"USD": 87.5, "EUR": 100, "RUB": 1.4, "KZT": 0.2}')`,
    );
  });

  afterAll(async () => {
    await client.end();
    await dropDatabase(inject('adminUrl'), name);
  });

  const value = async () =>
    (
      await client.query<{ value: unknown }>(
        "SELECT value FROM settings WHERE key = 'business.kgsRates'",
      )
    ).rows[0]?.value;

  it('takes roubles and tenge out of the rates, records the change, and starts the rows by hand', async () => {
    expect(await runMigrations(url)).toEqual({ applied: AFTER_0096 });

    expect(await value()).toEqual({ USD: 87.5, EUR: 100 });
    const history = await client.query(
      "SELECT old_value, new_value, manager_id FROM settings_history WHERE key = 'business.kgsRates'",
    );
    expect(history.rows).toEqual([
      {
        old_value: { USD: 87.5, EUR: 100, RUB: 1.4, KZT: 0.2 },
        new_value: { USD: 87.5, EUR: 100 },
        manager_id: null,
      },
    ]);
    const rows = await client.query(
      'SELECT currency, rate, source, derived FROM kgs_rates ORDER BY currency',
    );
    expect(rows.rows).toEqual([
      { currency: 'EUR', rate: 100, source: 'manual', derived: false },
      { currency: 'USD', rate: 87.5, source: 'manual', derived: false },
    ]);
    // The alert of the rates is a kind of its own now.
    await client.query(
      "INSERT INTO system_alerts (kind, code, value) VALUES ('kgs_rate', 'stale', 2)",
    );
  });

  it('changes nothing when run again', async () => {
    const reopened = await reopenMigrationsFrom(client, '0106_kgs_rates_currencies');
    expect(await runMigrations(url)).toEqual({ applied: reopened });

    expect(await value()).toEqual({ USD: 87.5, EUR: 100 });
    const history = await client.query(
      "SELECT count(*)::int AS n FROM settings_history WHERE key = 'business.kgsRates'",
    );
    expect(history.rows[0]).toEqual({ n: 1 });
    const rows = await client.query('SELECT count(*)::int AS n FROM kgs_rates');
    expect(rows.rows[0]).toEqual({ n: 2 });
  });
});
