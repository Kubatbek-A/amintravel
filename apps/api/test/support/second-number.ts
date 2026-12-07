import pg from 'pg';

/**
 * What the migration of the release after part 54 does («Переносы» of part 54; not in this release,
 * so the release before keeps working on the schema of migration 0100): the keys the release before
 * wrote by go, the primary keys of the watch and of the contacts take the number, and the unique
 * indexes that stood for them until then go too. The tests of the second number run on it, with
 * `secondNumber` open — as the release after will.
 */
export const NEXT_RELEASE_KEYS = [
  'DROP INDEX "channel_events_channel_source_id_key"',
  'DROP INDEX "conversations_customer_id_channel_key"',
  'DROP INDEX "messages_channel_external_id_key"',
  'DROP INDEX "whatsapp_contacts_lid_key"',
  'ALTER TABLE "channel_watch" DROP CONSTRAINT "channel_watch_pkey"',
  'ALTER TABLE "channel_watch" ADD CONSTRAINT "channel_watch_pkey" PRIMARY KEY ("channel", "account")',
  'DROP INDEX "channel_watch_channel_account_key"',
  'ALTER TABLE "whatsapp_contacts" DROP CONSTRAINT "whatsapp_contacts_pkey"',
  'ALTER TABLE "whatsapp_contacts" ADD CONSTRAINT "whatsapp_contacts_pkey" PRIMARY KEY ("account", "number")',
  'DROP INDEX "whatsapp_contacts_account_number_key"',
] as const;

/** Applies NEXT_RELEASE_KEYS to the database at `url`, in one transaction. */
export async function applyNextReleaseKeys(url: string): Promise<void> {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query('BEGIN');
    for (const statement of NEXT_RELEASE_KEYS) await client.query(statement);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    await client.end();
  }
}
