import { cp, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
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
  // The rules of the sales short (stage 10, part 52): run again, each old migration of the prompts
  // adds its block once more, and the text of a fresh database comes over the 20 000 characters of
  // a prompt (`prompts_content_check`) — on a server no migration ever runs twice. A test that
  // reads the text of the sales after the run writes its own first.
  await client.query(
    "UPDATE prompts SET content = 'Свои правила продаж.' WHERE key = 'system.sales' AND active AND char_length(content) > 12000",
  );
  return removed.rowCount ?? 0;
}

/** The newest version of the text of the sales (stage 10, part 42: salesBackTo). */
export async function salesVersion(client: pg.Client): Promise<number> {
  const { rows } = await client.query<{ version: number }>(
    "SELECT max(version) AS version FROM prompts WHERE key = 'system.sales'",
  );
  return rows[0]!.version;
}

/**
 * The text of the sales put back to its version `version` (stage 10, part 42): run again from an
 * old migration, 0061 adds its block once more each time (its first line has the short hyphen of
 * 0064 since), and with the block of 0082 a second run comes over the 20 000 characters of a
 * prompt — a test that runs the migrations again puts the text back after the run.
 */
export async function salesBackTo(client: pg.Client, version: number): Promise<void> {
  await client.query("DELETE FROM prompts WHERE key = 'system.sales' AND version > $1", [version]);
  await client.query("UPDATE prompts SET active = (version = $1) WHERE key = 'system.sales'", [
    version,
  ]);
}

/**
 * A copy of the migrations that ends with `tag`: a database migrated from it stands as it stood
 * before the later ones, and a test can write rows of that time into it (stage 8, part 1). `remove`
 * deletes the copy.
 */
export async function migrationsUpTo(
  tag: string,
): Promise<{ folder: string; remove: () => Promise<void> }> {
  const folder = await mkdtemp(path.join(tmpdir(), 'amin-migrations-'));
  await cp(MIGRATIONS_FOLDER, folder, { recursive: true });
  const journalPath = path.join(folder, 'meta', '_journal.json');
  const journal = JSON.parse(await readFile(journalPath, 'utf8')) as {
    entries: { tag: string }[];
  };
  const last = journal.entries.findIndex((entry) => entry.tag === tag);
  if (last === -1) throw new Error(`No migration ${tag}`);
  const later = new Set(journal.entries.slice(last + 1).map((entry) => `${entry.tag}.sql`));
  journal.entries = journal.entries.slice(0, last + 1);
  await writeFile(journalPath, JSON.stringify(journal));
  for (const name of await readdir(folder)) {
    if (later.has(name)) await rm(path.join(folder, name));
  }
  return { folder, remove: () => rm(folder, { recursive: true, force: true }) };
}
