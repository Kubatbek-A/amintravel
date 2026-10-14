import { readFileSync } from 'node:fs';
import path from 'node:path';
import type pg from 'pg';
import { MIGRATIONS_FOLDER, MIGRATIONS_SCHEMA, MIGRATIONS_TABLE } from '../../src/db/migrate.js';

/**
 * Makes the migration `tag` (`0028_message_repair`) and every later one pending again: their rows
 * go, and the next run applies them once more (drizzle applies every migration newer than the
 * newest row — removing only the newest row would run the newest migration, whichever it is). A
 * test that runs a migration over rows written as an older release wrote them stays right when
 * later migrations come (stage 5, part 1). Returns how many migrations the next run applies.
 */
export async function reopenMigrationsFrom(client: pg.Client, tag: string): Promise<number> {
  const journal = JSON.parse(
    readFileSync(path.join(MIGRATIONS_FOLDER, 'meta', '_journal.json'), 'utf8'),
  ) as { entries: { tag: string; when: number }[] };
  const entry = journal.entries.find((found) => found.tag === tag);
  if (entry === undefined) throw new Error(`No migration ${tag}`);
  const removed = await client.query(
    `DELETE FROM ${MIGRATIONS_SCHEMA}.${MIGRATIONS_TABLE} WHERE created_at >= $1`,
    [entry.when],
  );
  return removed.rowCount ?? 0;
}
