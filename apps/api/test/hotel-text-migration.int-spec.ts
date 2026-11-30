import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { runMigrations } from '../src/db/migrate.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { reopenMigrationsFrom } from './support/migrations.js';

const ACTIVE_GREETING =
  "SELECT version, content FROM prompts WHERE key = 'service.greeting' AND active";
const OWNER_TEXT = 'Приветствие, которое владелец написал сам.';

interface GreetingRow {
  version: number;
  content: string;
}

/** What migration 0047 does (stage 6, part 5l), in a database of its own. */
describe('migration 0047_hotel_text', () => {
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

  /**
   * A second run of the migration over the rows the test wrote. The text of the sales is put back
   * after it (stage 10, part 41): run again, 0061 adds its block once more (its first line has the
   * short hyphen of 0064 since), and four runs came over the 20 000 characters of a prompt.
   */
  const runAgain = async () => {
    const { rows } = await client.query<{ version: number }>(
      "SELECT max(version) AS version FROM prompts WHERE key = 'system.sales'",
    );
    const last = rows[0]!.version;
    const reopened = await reopenMigrationsFrom(client, '0047_hotel_text');
    expect(await runMigrations(url)).toEqual({ applied: reopened });
    await client.query("DELETE FROM prompts WHERE key = 'system.sales' AND version > $1", [last]);
    await client.query("UPDATE prompts SET active = (version = $1) WHERE key = 'system.sales'", [
      last,
    ]);
  };

  it('replaces the draft greeting by a new version, in the owner’s words, and keeps the old one', async () => {
    const { rows } = await client.query<GreetingRow>(ACTIVE_GREETING);

    expect(rows).toHaveLength(1);
    expect(rows[0]!.version).toBeGreaterThan(1);
    expect(rows[0]!.content).toContain('На связи ассистент Амин Трэвел');
    expect(rows[0]!.content).toContain('буду рада помочь');
    expect(rows[0]!.content).toContain('Ваши сообщения используются только для подбора тура.');
    // The Kyrgyz phrase of 0047 made plain by 0068 (stage 10, part 30).
    expect(rows[0]!.content).toContain('Амин Трэвел ассистентимин, тур тандоого жардам берем.');

    const history = await client.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM prompts WHERE key = 'service.greeting' AND NOT active",
    );
    expect(history.rows[0]!.n).toBeGreaterThan(0);
  });

  it('replaces the text of the owner’s document, whitespace around it aside', async () => {
    const doc =
      'Это первый ответ клиенту. Начни его с приветствия: «Здравствуйте! 😊 Я ассистент Amin Travel, помогу подобрать тур. Ваши сообщения используются только для подбора тура.» Затем ответь на сообщение клиента. Если клиент написал по-кыргызски, поздоровайся по-кыргызски: «Саламатсызбы! 😊 Мен Amin Travel ассистентимин, тур тандоого жардам берем. Сиздин билдирүүлөрүңүз тур тандоо үчүн гана колдонулат.»';
    await client.query("UPDATE prompts SET active = false WHERE key = 'service.greeting'");
    await client.query(
      "INSERT INTO prompts (key, version, content, active) SELECT 'service.greeting', max(version) + 1, $1, true FROM prompts WHERE key = 'service.greeting'",
      [`  ${doc}\n`],
    );

    await runAgain();

    const { rows } = await client.query<GreetingRow>(ACTIVE_GREETING);
    expect(rows[0]!.content).toContain('На связи ассистент Амин Трэвел');
  });

  it('leaves a greeting the owner wrote himself', async () => {
    await client.query("UPDATE prompts SET active = false WHERE key = 'service.greeting'");
    await client.query(
      "INSERT INTO prompts (key, version, content, active) SELECT 'service.greeting', max(version) + 1, $1, true FROM prompts WHERE key = 'service.greeting'",
      [OWNER_TEXT],
    );

    await runAgain();

    const { rows } = await client.query<GreetingRow>(ACTIVE_GREETING);
    expect(rows[0]!.content).toBe(OWNER_TEXT);
  });

  it('keeps a description of up to 12 000 characters, marks the pages read before for reading again, and leaves the supplier’s rows', async () => {
    const { rows } = await client.query<{ id: string }>('SELECT id FROM suppliers LIMIT 1');
    const supplierId = rows[0]!.id;
    const insert = (externalId: string, source: string, fetchedAt: string) =>
      client.query(
        `INSERT INTO supplier_hotel_details (supplier_id, external_id, status, description, fetched_at, source)
         VALUES ($1, $2, 'found', $3, $4, $5)`,
        [supplierId, externalId, 'т'.repeat(12_000), fetchedAt, source],
      );
    await insert('page-1', 'page', new Date().toISOString());
    await insert('api-1', 'supplier', new Date().toISOString());

    await runAgain();

    const ages = await client.query(
      `SELECT external_id, fetched_at < now() - interval '30 days' AS stale FROM supplier_hotel_details WHERE external_id IN ('page-1', 'api-1') ORDER BY external_id`,
    );
    expect(ages.rows).toEqual([
      { external_id: 'api-1', stale: false },
      { external_id: 'page-1', stale: true },
    ]);
    await expect(
      client.query(
        `INSERT INTO supplier_hotel_details (supplier_id, external_id, status, description, fetched_at, source)
         VALUES ($1, 'too-long', 'found', $2, now(), 'page')`,
        [supplierId, 'т'.repeat(12_001)],
      ),
    ).rejects.toThrow(/supplier_hotel_details_texts_check/);
  });
});
