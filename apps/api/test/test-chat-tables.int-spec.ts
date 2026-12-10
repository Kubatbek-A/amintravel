import { AI_RUN_SOURCES, TEST_CHAT_TURN_STATUSES } from '@amin/contracts';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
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
 * What migration 0039 (stage 6, part 5b) gives the test chat of the «AI» section: a pass of the AI
 * without a conversation (`ai_runs.source`), and the turns of the test (`ai_test_turns`). A
 * database of its own, migrated: no row of these tests reaches another file.
 */
describe('the tables of the test chat', () => {
  const created: string[] = [];
  let url: string;
  let client: pg.Client;
  let managerId: string;
  let conversationId: string;

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    created.push(database.name);
    url = database.url;
    await runMigrations(url);
    client = new pg.Client({ connectionString: url });
    await client.connect();
    const manager = await client.query<{ id: string }>(
      `INSERT INTO managers (username, name, password_hash, role) VALUES ('test-chat-t', 'T', 'x', 'admin') RETURNING id`,
    );
    managerId = manager.rows[0]!.id;
    const customer = await client.query<{ id: string }>(
      'INSERT INTO customers DEFAULT VALUES RETURNING id',
    );
    const conversation = await client.query<{ id: string }>(
      `INSERT INTO conversations (customer_id, channel, mode) VALUES ($1, 'whatsapp', 'ai') RETURNING id`,
      [customer.rows[0]!.id],
    );
    conversationId = conversation.rows[0]!.id;
  });

  afterAll(async () => {
    await client.end();
    await Promise.all(created.map((name) => dropDatabase(inject('adminUrl'), name)));
  });

  const run = (source: string, conversation: string | null) =>
    client.query(
      `INSERT INTO ai_runs (conversation_id, source, model, effort) VALUES ($1, $2, 'gpt-6-luna', 'low')`,
      [conversation, source],
    );

  it('keeps a pass of the test chat without a conversation, and a pass of a chat with one', async () => {
    expect([...schema.AI_RUN_SOURCES]).toEqual([
      'chat',
      'test_chat',
      'hotel_link',
      'hotel_facts',
      'hotel_photo',
      'hotel_question',
    ]);
    expect([...AI_RUN_SOURCES]).toEqual([...schema.AI_RUN_SOURCES]);
    expect(await brokenConstraint(run('test_chat', null))).toBeUndefined();
    expect(await brokenConstraint(run('chat', conversationId))).toBeUndefined();
    expect(await brokenConstraint(run('chat', null))).toBe('ai_runs_source_conversation_check');
    expect(await brokenConstraint(run('test_chat', conversationId))).toBe(
      'ai_runs_source_conversation_check',
    );
    expect(await brokenConstraint(run('eval', null))).toBe('ai_runs_source_check');
    const defaults = await client.query<{ source: string }>(
      `INSERT INTO ai_runs (conversation_id, model, effort) VALUES ($1, 'gpt-6-luna', 'low') RETURNING source`,
      [conversationId],
    );
    expect(defaults.rows[0]!.source).toBe('chat');
  });

  it('keeps the turns of the test with their statuses, and the same list in the contracts', async () => {
    expect([...schema.TEST_CHAT_TURN_STATUSES]).toEqual(['queued', 'running', 'done', 'failed']);
    expect([...TEST_CHAT_TURN_STATUSES]).toEqual([...schema.TEST_CHAT_TURN_STATUSES]);
    const turn = (status: string, finished: boolean, error: string | null = null) =>
      client.query(
        `INSERT INTO ai_test_turns (manager_id, status, request, error, finished_at)
         VALUES ($1, $2, '{"messages":[],"shown":[]}'::jsonb, $3, CASE WHEN $4 THEN now() END)`,
        [managerId, status, error, finished],
      );

    expect(await brokenConstraint(turn('queued', false))).toBeUndefined();
    expect(await brokenConstraint(turn('done', true))).toBeUndefined();
    expect(await brokenConstraint(turn('failed', true, 'budget'))).toBeUndefined();
    expect(await brokenConstraint(turn('odd', true))).toBe('ai_test_turns_status_check');
    expect(await brokenConstraint(turn('queued', true))).toBe('ai_test_turns_finished_at_check');
    expect(await brokenConstraint(turn('done', false))).toBe('ai_test_turns_finished_at_check');
    expect(await brokenConstraint(turn('failed', true, ''))).toBe('ai_test_turns_error_check');
    const columns = await client.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns WHERE table_name = 'ai_test_turns' ORDER BY column_name`,
    );
    expect(columns.rows.map((row) => row.column_name)).toEqual([
      'ai_run_id',
      'created_at',
      'error',
      'finished_at',
      'id',
      'manager_id',
      'reply',
      'report',
      'request',
      'shown',
      'status',
    ]);
  });

  it('goes with its administrator, and keeps the pass when its row goes', async () => {
    const pass = await client.query<{ id: string }>(
      `INSERT INTO ai_runs (conversation_id, source, model, effort) VALUES (NULL, 'test_chat', 'gpt-6-luna', 'low') RETURNING id`,
    );
    const other = await client.query<{ id: string }>(
      `INSERT INTO managers (username, name, password_hash, role) VALUES ('test-chat-o', 'O', 'x', 'admin') RETURNING id`,
    );
    await client.query(
      `INSERT INTO ai_test_turns (manager_id, status, request, ai_run_id, finished_at)
       VALUES ($1, 'done', '{"messages":[],"shown":[]}'::jsonb, $2, now())`,
      [other.rows[0]!.id, pass.rows[0]!.id],
    );

    await client.query('DELETE FROM managers WHERE id = $1', [other.rows[0]!.id]);

    const turns = await client.query('SELECT 1 FROM ai_test_turns WHERE manager_id = $1', [
      other.rows[0]!.id,
    ]);
    expect(turns.rowCount).toBe(0);
    const kept = await client.query('SELECT 1 FROM ai_runs WHERE id = $1', [pass.rows[0]!.id]);
    expect(kept.rowCount).toBe(1);
  });

  it('runs again over a migrated database without changing it', async () => {
    const reopened = await reopenMigrationsFrom(client, '0039_test_chat');

    expect(reopened).toBeGreaterThanOrEqual(1);
    expect(await runMigrations(url)).toEqual({ applied: reopened });
    expect(await brokenConstraint(run('chat', null))).toBe('ai_runs_source_conversation_check');
  });
});
