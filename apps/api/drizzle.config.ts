import { defineConfig } from 'drizzle-kit';

// `drizzle-kit generate` and `check` read the schema only; the database URL is used by
// `drizzle-kit studio` or `push`, which this project does not run against real data.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
  strict: true,
  verbose: true,
  dbCredentials: { url: process.env.DATABASE_URL ?? 'postgres://amin:amin@127.0.0.1:55432/amin' },
  // The same table the runtime migrator uses (src/db/migrate.ts); these are the defaults, spelled out.
  migrations: { schema: 'drizzle', table: '__drizzle_migrations' },
});
