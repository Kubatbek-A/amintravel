import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { ATTACHMENT_STATUSES } from '@amin/contracts';
import { runMigrations } from '../src/db/migrate.js';
import * as schema from '../src/db/schema.js';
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
 * What migration 0038 (stage 6, part 4) gives the storage and the privacy of the customers' data:
 * an attachment whose file went (`expired`), the mark of a customer whose data an administrator
 * erased, the queue of the files to remove after their rows, and the stored files by their age. A
 * database of its own, migrated: no row of these tests reaches another file.
 */
describe('the tables of the storage and the privacy', () => {
  const created: string[] = [];
  let url: string;
  let client: pg.Client;
  let messageId: string;

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    created.push(database.name);
    url = database.url;
    await runMigrations(url);
    client = new pg.Client({ connectionString: url });
    await client.connect();
    const customer = await client.query<{ id: string }>(
      'INSERT INTO customers DEFAULT VALUES RETURNING id',
    );
    const conversation = await client.query<{ id: string }>(
      `INSERT INTO conversations (customer_id, channel, mode) VALUES ($1, 'whatsapp', 'ai') RETURNING id`,
      [customer.rows[0]!.id],
    );
    const message = await client.query<{ id: string }>(
      `INSERT INTO messages (conversation_id, channel, direction, author, type, status, occurred_at)
       VALUES ($1, 'whatsapp', 'in', 'customer', 'audio', 'received', now()) RETURNING id`,
      [conversation.rows[0]!.id],
    );
    messageId = message.rows[0]!.id;
  });

  afterAll(async () => {
    await client.end();
    await Promise.all(created.map((name) => dropDatabase(inject('adminUrl'), name)));
  });

  let position = 0;
  const attachment = (status: string, storageKey: string | null) =>
    client.query(
      'INSERT INTO attachments (message_id, position, status, storage_key) VALUES ($1, $2, $3, $4)',
      [messageId, (position += 1), status, storageKey],
    );

  it('keeps an attachment whose file went, without a file, and the same list in the contracts', async () => {
    expect([...schema.ATTACHMENT_STATUSES]).toEqual([
      'pending',
      'stored',
      'failed',
      'expired',
      'linked',
    ]);
    expect([...ATTACHMENT_STATUSES]).toEqual([...schema.ATTACHMENT_STATUSES]);
    expect(await brokenConstraint(attachment('expired', null))).toBeUndefined();
    expect(await brokenConstraint(attachment('expired', 'whatsapp/2026/10/a'))).toBe(
      'attachments_storage_key_check',
    );
    expect(await brokenConstraint(attachment('gone', null))).toBe('attachments_status_check');
  });

  it('indexes only the stored files, by their age', async () => {
    const { rows } = await client.query<{ indexdef: string }>(
      "SELECT indexdef FROM pg_indexes WHERE indexname = 'attachments_stored_created_at_idx'",
    );

    expect(rows).toHaveLength(1);
    expect(rows[0]!.indexdef).toContain('(created_at)');
    expect(rows[0]!.indexdef).toContain("WHERE (status = 'stored'::text)");
  });

  it('marks when the data of a customer was erased, and queues a file once', async () => {
    const erased = await client.query<{ erased_at: Date | null }>(
      'INSERT INTO customers (erased_at) VALUES (now()) RETURNING erased_at',
    );
    expect(erased.rows[0]!.erased_at).toBeInstanceOf(Date);

    await client.query("INSERT INTO file_removals (storage_key) VALUES ('whatsapp/2026/10/b')");
    const again = await client.query(
      "INSERT INTO file_removals (storage_key) VALUES ('whatsapp/2026/10/b') ON CONFLICT DO NOTHING",
    );
    expect(again.rowCount).toBe(0);
    const queued = await client.query<{ created_at: Date }>(
      "SELECT created_at FROM file_removals WHERE storage_key = 'whatsapp/2026/10/b'",
    );
    expect(queued.rows).toHaveLength(1);
  });

  it('runs 0038 again over itself, keeping the rows', async () => {
    await attachment('expired', null);

    const reopened = await reopenMigrationsFrom(client, '0038_storage_privacy');

    expect(reopened).toBeGreaterThanOrEqual(1);
    expect(await runMigrations(url)).toEqual({ applied: reopened });
    const kept = await client.query<{ count: string }>(
      "SELECT count(*) FROM attachments WHERE status = 'expired'",
    );
    expect(Number(kept.rows[0]!.count)).toBeGreaterThanOrEqual(2);
    expect(await brokenConstraint(attachment('gone', null))).toBe('attachments_status_check');
  });
});
