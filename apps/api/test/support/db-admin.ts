import { randomBytes } from 'node:crypto';
import pg from 'pg';

/** The maintenance database of the development server; tests create their own databases next to it. */
export const DEFAULT_ADMIN_URL = 'postgres://amin:amin@127.0.0.1:55432/postgres';

/** The same server and credentials as `adminUrl`, pointed at another database. */
export function databaseUrlFor(adminUrl: string, database: string): string {
  const url = new URL(adminUrl);
  url.pathname = `/${database}`;
  return url.toString();
}

async function withAdmin<T>(adminUrl: string, work: (client: pg.Client) => Promise<T>): Promise<T> {
  const admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();
  try {
    return await work(admin);
  } finally {
    await admin.end();
  }
}

/** Creates an empty database named `<prefix>_<unix ms>_<6 hex>` and returns its name and URL. */
export async function createDatabase(
  adminUrl: string,
  prefix: string,
): Promise<{ name: string; url: string }> {
  const name = `${prefix}_${Date.now()}_${randomBytes(3).toString('hex')}`;
  await withAdmin(adminUrl, (admin) => admin.query(`CREATE DATABASE ${pg.escapeIdentifier(name)}`));
  return { name, url: databaseUrlFor(adminUrl, name) };
}

/** Drops the database, closing whatever connections are still open to it. */
export async function dropDatabase(adminUrl: string, name: string): Promise<void> {
  await withAdmin(adminUrl, (admin) =>
    admin.query(`DROP DATABASE IF EXISTS ${pg.escapeIdentifier(name)} WITH (FORCE)`),
  );
}

/**
 * Drops the databases a killed run left behind: those named exactly like `createDatabase`
 * names them (`<prefix>_<13-digit unix ms>_<6 hex>`) whose timestamp is older than
 * `olderThanMs`. Any other name, however similar, is left alone. Returns the dropped names.
 */
export async function dropStaleDatabases(
  adminUrl: string,
  prefix: string,
  olderThanMs: number,
): Promise<string[]> {
  const cutoff = Date.now() - olderThanMs;
  const generated = new RegExp(
    `^${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}_(\\d{13})_[0-9a-f]{6}$`,
  );
  const stale = await withAdmin(adminUrl, async (admin) => {
    const result = await admin.query<{ datname: string }>(
      'SELECT datname FROM pg_database WHERE datname LIKE $1',
      [`${prefix.replaceAll('_', '\\_')}\\_%`],
    );
    return result.rows
      .map((row) => generated.exec(row.datname))
      .filter((match): match is RegExpExecArray => match !== null && Number(match[1]) < cutoff)
      .map((match) => match[0]);
  });
  for (const name of stale) await dropDatabase(adminUrl, name);
  return stale;
}
