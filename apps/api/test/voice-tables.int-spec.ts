import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { runMigrations } from '../src/db/migrate.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { reopenMigrationsFrom, salesBackTo, salesVersion } from './support/migrations.js';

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
 * The transcripts of the customers' voice messages and what they cost (migration 0031, stage 5,
 * part 4): the columns of `attachments`, the table `media_runs`, the second version of the prompt of
 * WhatsApp and the voice messages from before. A database of its own, migrated.
 */
describe('the tables of the transcripts', () => {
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

  /** A conversation with one message of the customer of `type` and its file in `status`. */
  const fileOf = async (
    type = 'audio',
    status = 'stored',
    direction: 'in' | 'out' = 'in',
  ): Promise<{ conversationId: string; attachmentId: string }> => {
    const {
      rows: [customer],
    } = await client.query<{ id: string }>('INSERT INTO customers DEFAULT VALUES RETURNING id');
    const {
      rows: [conversation],
    } = await client.query<{ id: string }>(
      "INSERT INTO conversations (customer_id, channel, mode) VALUES ($1, 'whatsapp', 'ai') RETURNING id",
      [customer!.id],
    );
    const {
      rows: [message],
    } = await client.query<{ id: string }>(
      `INSERT INTO messages (conversation_id, channel, direction, author, type, status, occurred_at)
       VALUES ($1, 'whatsapp', $2, $3, $4, $5, now()) RETURNING id`,
      [
        conversation!.id,
        direction,
        direction === 'in' ? 'customer' : 'manager',
        type,
        direction === 'in' ? 'received' : 'sent',
      ],
    );
    const {
      rows: [attachment],
    } = await client.query<{ id: string }>(
      `INSERT INTO attachments (message_id, position, status, storage_key)
       VALUES ($1, 0, $2, CASE WHEN $2 = 'stored' THEN 'whatsapp/2026/10/test' END) RETURNING id`,
      [message!.id, status],
    );
    return { conversationId: conversation!.id, attachmentId: attachment!.id };
  };
  const extractOf = async (attachmentId: string) =>
    (
      await client.query<{
        extract_status: string | null;
        extract_error: string | null;
        done_at: boolean;
      }>(
        'SELECT extract_status, extract_error, extracted_at IS NOT NULL AS done_at FROM attachments WHERE id = $1',
        [attachmentId],
      )
    ).rows[0];

  it('keeps a transcript with its state, and refuses one without its state, too long, or ended without a time', async () => {
    const { attachmentId } = await fileOf();
    const set = (columns: string, values: unknown[]) =>
      brokenConstraint(
        client.query(`UPDATE attachments SET ${columns} WHERE id = $1`, [attachmentId, ...values]),
      );

    expect(await set("extract_status = 'pending'", [])).toBeUndefined();
    expect(
      await set(
        "extract_status = 'done', extracted_text = $2, extract_language = 'ru,ky', extracted_at = now()",
        ['Хочу в Турцию'],
      ),
    ).toBeUndefined();
    expect(await set("extract_status = 'guessed'", [])).toBe('attachments_extract_status_check');
    expect(await set("extract_status = 'failed', extract_error = 'stt_rejected'", [])).toBe(
      'attachments_extracted_text_check',
    );
    expect(await set('extracted_text = NULL', [])).toBe('attachments_extracted_text_check');
    expect(await set('extracted_text = $2', ['а'.repeat(10_001)])).toBe(
      'attachments_extracted_text_length_check',
    );
    expect(await set("extract_error = ''", [])).toBe('attachments_extract_error_check');
    expect(await set("extract_language = ''", [])).toBe('attachments_extract_language_check');
    expect(await set('extracted_at = NULL', [])).toBe('attachments_extracted_at_check');
    expect(
      await set("extract_status = 'pending', extracted_text = NULL, extracted_at = now()", []),
    ).toBe('attachments_extracted_at_check');
  });

  it('counts a run with its state, reserved while it runs, and goes with its conversation', async () => {
    const { conversationId, attachmentId } = await fileOf();
    const insert = (columns: Record<string, unknown>) => {
      const row = {
        attachment_id: attachmentId,
        conversation_id: conversationId,
        kind: 'transcribe',
        model: 'gpt-transcribe',
        ...columns,
      };
      const names = Object.keys(row);
      return client.query<{ id: string; status: string; cost_usd: string; input_tokens: number }>(
        `INSERT INTO media_runs (${names.join(', ')}) VALUES (${names.map((_, index) => `$${index + 1}`).join(', ')}) RETURNING id, status, cost_usd, input_tokens`,
        Object.values(row),
      );
    };

    const {
      rows: [run],
    } = await insert({ audio_seconds: 12.5, cost_usd: 0.0009375 });

    expect(run).toMatchObject({ status: 'running', cost_usd: '0.00093750', input_tokens: 0 });
    expect(run!.id[14]).toBe('7');
    expect(await brokenConstraint(insert({ kind: 'listen' }))).toBe('media_runs_kind_check');
    expect(await brokenConstraint(insert({ status: 'paused', finished_at: new Date() }))).toBe(
      'media_runs_status_check',
    );
    expect(await brokenConstraint(insert({ cost_usd: -1 }))).toBe('media_runs_counts_check');
    expect(await brokenConstraint(insert({ status: 'done' }))).toBe('media_runs_finished_at_check');
    expect(await brokenConstraint(insert({ error: '' }))).toBe('media_runs_error_check');
    await client.query('DELETE FROM conversations WHERE id = $1', [conversationId]);
    const left = await client.query('SELECT 1 FROM media_runs WHERE id = $1', [run!.id]);
    expect(left.rowCount).toBe(0);
  });

  it('reads the runs of a day by their time', async () => {
    const { rows } = await client.query<{ indexname: string; indexdef: string }>(
      "SELECT indexname, indexdef FROM pg_indexes WHERE tablename = 'media_runs' ORDER BY indexname",
    );

    expect(rows.map((row) => [row.indexname, row.indexdef.replace(/^.* USING /, '')])).toEqual([
      ['media_runs_attachment_id_idx', 'btree (attachment_id)'],
      ['media_runs_conversation_id_idx', 'btree (conversation_id)'],
      ['media_runs_created_at_idx', 'btree (created_at)'],
      ['media_runs_pkey', 'btree (id)'],
    ]);
  });

  it('gives the prompt of WhatsApp its second version: voice messages come as transcripts', async () => {
    const { rows } = await client.query<{ version: number; active: boolean; content: string }>(
      "SELECT version, active, content FROM prompts WHERE key = 'system.channel.whatsapp' ORDER BY version",
    );

    // The third version is the one of photos (migration 0032, stage 5, part 5), the fourth that
    // of migration 0050 (stage 9, part 1), the fifth of 0064 (stage 10, part 25), the sixth of 0126
    // (stage 10, part 95).
    expect(rows.map((row) => [row.version, row.active])).toEqual([
      [1, false],
      [2, false],
      [3, false],
      [4, false],
      [5, false],
      [6, true],
    ]);
    expect(rows[1]!.content).toContain('Голосовые сообщения клиента приходят тебе расшифровкой');
    expect(rows[1]!.content).not.toContain('Голосовые сообщения, фото и файлы ты пока не видишь');
  });

  it('marks the voice messages of the customers from before, and nothing else, when it runs again', async () => {
    const before = await fileOf();
    const fetching = await fileOf('audio', 'pending');
    const photo = await fileOf('image');
    const manager = await fileOf('audio', 'stored', 'out');
    const transcribed = await fileOf();
    await client.query(
      "UPDATE attachments SET extract_status = 'done', extracted_text = 'Привет', extracted_at = now() WHERE id = $1",
      [transcribed.attachmentId],
    );
    const runs = await client.query<{ count: string }>('SELECT count(*) FROM media_runs');

    const sales = await salesVersion(client);
    const reopened = await reopenMigrationsFrom(client, '0031_voice_transcripts');

    expect(reopened).toBeGreaterThanOrEqual(1);
    expect(await runMigrations(url)).toEqual({ applied: reopened });
    await salesBackTo(client, sales);
    expect(await extractOf(before.attachmentId)).toEqual({
      extract_status: 'skipped',
      extract_error: 'before_voice',
      done_at: true,
    });
    // Migration 0032 runs again with 0031: the photo from before is marked as such (stage 5, part 5).
    expect(await extractOf(photo.attachmentId)).toMatchObject({ extract_error: 'before_photo' });
    for (const untouched of [fetching, manager]) {
      expect(await extractOf(untouched.attachmentId)).toEqual({
        extract_status: null,
        extract_error: null,
        done_at: false,
      });
    }
    expect(await extractOf(transcribed.attachmentId)).toMatchObject({ extract_status: 'done' });
    expect((await client.query<{ count: string }>('SELECT count(*) FROM media_runs')).rows).toEqual(
      runs.rows,
    );
  });

  it('leaves the prompt of WhatsApp as an administrator wrote it when it runs again', async () => {
    await client.query(
      "INSERT INTO prompts (key, version, content) VALUES ('system.channel.whatsapp', 7, 'Свой текст')",
    );
    await client.query("UPDATE prompts SET active = false WHERE key = 'system.channel.whatsapp'");
    await client.query(
      "UPDATE prompts SET active = true WHERE key = 'system.channel.whatsapp' AND version = 7",
    );

    const reopened = await reopenMigrationsFrom(client, '0031_voice_transcripts');

    expect(await runMigrations(url)).toEqual({ applied: reopened });
    const { rows } = await client.query<{ version: number; active: boolean }>(
      "SELECT version, active FROM prompts WHERE key = 'system.channel.whatsapp' ORDER BY version",
    );
    expect(rows.map((row) => [row.version, row.active])).toEqual([
      [1, false],
      [2, false],
      [3, false],
      [4, false],
      [5, false],
      [6, false],
      [7, true],
    ]);
  });
});
