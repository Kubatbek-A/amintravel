import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { runMigrations } from '../src/db/migrate.js';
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
 * The descriptions of hotels and the switch of a supplier (migration 0033, stage 5, part 6). A
 * database of its own, migrated: no row of these tests reaches another file.
 */
describe('the table of the descriptions of hotels', () => {
  const created: string[] = [];
  let url: string;
  let client: pg.Client;
  let kompas: string;
  /** The hotel of the next refused row: each one its own. */
  let next = 2_000;

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    created.push(database.name);
    url = database.url;
    await runMigrations(url);
    client = new pg.Client({ connectionString: url });
    await client.connect();
    const { rows } = await client.query<{ id: string }>(
      "SELECT id FROM suppliers WHERE code = 'kompas'",
    );
    kompas = rows[0]!.id;
  });

  afterAll(async () => {
    await client.end();
    await Promise.all(created.map((name) => dropDatabase(inject('adminUrl'), name)));
  });

  /** A row written straight into the table: a description of hotel `externalId` by default. */
  const insert = (externalId: string, columns: Record<string, unknown> = {}) => {
    const row = { status: 'found', description: 'У моря.', photos: '[]', ...columns };
    return client.query(
      `INSERT INTO supplier_hotel_details (supplier_id, external_id, status, description, photos)
       VALUES ($1, $2, $3, $4, $5::jsonb)`,
      [kompas, externalId, row.status, row.description, row.photos],
    );
  };

  it('has the descriptions switched off for every supplier until an administrator switches them on', async () => {
    const { rows } = await client.query<{ code: string; hotel_details: boolean }>(
      'SELECT code, hotel_details FROM suppliers ORDER BY env_index',
    );

    expect(rows).toEqual([
      { code: 'kompas', hotel_details: false },
      { code: 'crystalbay', hotel_details: false },
    ]);
  });

  it('keeps a description with its photos, and when the supplier gave it', async () => {
    await insert('1001', {
      photos: JSON.stringify([{ url: 'https://img.example/1.jpg', note: 'Корпус' }]),
    });

    const { rows } = await client.query<{ photos: unknown; fresh: boolean }>(
      "SELECT photos, fetched_at > now() - interval '1 minute' AS fresh FROM supplier_hotel_details WHERE external_id = '1001'",
    );

    expect(rows).toEqual([
      { photos: [{ url: 'https://img.example/1.jpg', note: 'Корпус' }], fresh: true },
    ]);
  });

  it('holds one row per hotel of a supplier', async () => {
    await insert('1002');

    expect(await brokenConstraint(insert('1002'))).toBe(
      'supplier_hotel_details_supplier_id_external_id_key',
    );
  });

  it.each([
    [
      'a status it does not know',
      { status: 'maybe', description: null },
      'supplier_hotel_details_status_check',
    ],
    [
      'a text longer than 3 000 characters',
      { description: 'а'.repeat(3_001) },
      'supplier_hotel_details_texts_check',
    ],
    [
      'more than 30 photos',
      {
        photos: JSON.stringify(Array.from({ length: 31 }, () => ({ url: 'https://i.example/a' }))),
      },
      'supplier_hotel_details_photos_check',
    ],
    ['photos that are not a list', { photos: '{}' }, 'supplier_hotel_details_photos_check'],
    [
      '«none» with a text',
      { status: 'none', description: 'текст' },
      'supplier_hotel_details_none_check',
    ],
  ])('refuses %s', async (_case, columns, constraint) => {
    next += 1;
    expect(await brokenConstraint(insert(String(next), columns))).toBe(constraint);
  });

  it('takes «none» without texts and photos, and 3 000 characters of a text', async () => {
    expect(await brokenConstraint(insert('1003', { status: 'none', description: null }))).toBe(
      undefined,
    );
    expect(await brokenConstraint(insert('1004', { description: 'а'.repeat(3_000) }))).toBe(
      undefined,
    );
  });

  it('goes with its supplier', async () => {
    const { rows } = await client.query<{ delete_rule: string }>(
      "SELECT delete_rule FROM information_schema.referential_constraints WHERE constraint_name = 'supplier_hotel_details_supplier_id_suppliers_id_fk'",
    );

    expect(rows).toEqual([{ delete_rule: 'CASCADE' }]);
  });

  it('runs again over itself without losing a row or the switch', async () => {
    await client.query("UPDATE suppliers SET hotel_details = true WHERE code = 'kompas'");
    const count = async () =>
      (await client.query<{ count: string }>('SELECT count(*) FROM supplier_hotel_details')).rows;
    const before = await count();

    const reopened = await reopenMigrationsFrom(client, '0033_hotel_details');

    expect(reopened).toBeGreaterThanOrEqual(1);
    expect(await runMigrations(url)).toEqual({ applied: reopened });
    expect(await count()).toEqual(before);
    const { rows } = await client.query<{ hotel_details: boolean }>(
      "SELECT hotel_details FROM suppliers WHERE code = 'kompas'",
    );
    expect(rows).toEqual([{ hotel_details: true }]);
  });
});
