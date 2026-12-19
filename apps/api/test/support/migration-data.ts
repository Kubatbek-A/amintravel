import pg from 'pg';

/**
 * The rows the migrations write for the server, deleted from a database of the tests: the excursion
 * tours of 0128 (stage 10, part 98; their dates with them, ON DELETE CASCADE); stage 10, part 110 —
 * the article «Виза в ОАЭ», the two settings of 0134 and the history of the settings (a clean
 * database had none of them before it). For the run database (global-setup.ts) and the tests that
 * migrate a database of their own and read its articles.
 */
export async function dropMigrationData(url: string): Promise<void> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query('DELETE FROM excursion_tours');
    await client.query('DELETE FROM knowledge_articles');
    await client.query(
      "DELETE FROM settings WHERE key IN ('suppliers.nightlySync', 'search.countryDepartures')",
    );
    await client.query('DELETE FROM settings_history');
  } finally {
    await client.end();
  }
}
