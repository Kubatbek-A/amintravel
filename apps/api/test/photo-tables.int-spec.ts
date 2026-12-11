import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { runMigrations } from '../src/db/migrate.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { reopenMigrationsFrom, salesBackTo, salesVersion } from './support/migrations.js';

const TAG = '0032_photo_descriptions';

/**
 * The descriptions of the customers' photos (migration 0032, stage 5, part 5): the third version of
 * the prompt of WhatsApp and the photos from before. A database of its own, migrated.
 */
describe('the migration of the descriptions of photos', () => {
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

  /** A conversation with one message of `type` and its file in `status`. */
  const fileOf = async (
    type = 'image',
    status = 'stored',
    direction: 'in' | 'out' = 'in',
  ): Promise<string> => {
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
    return attachment!.id;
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
  const whatsappPrompts = async () =>
    (
      await client.query<{ version: number; active: boolean; content: string }>(
        "SELECT version, active, content FROM prompts WHERE key = 'system.channel.whatsapp' ORDER BY version",
      )
    ).rows;

  it('gives the prompt of WhatsApp its third version: photos come as descriptions', async () => {
    const rows = await whatsappPrompts();

    // The fourth version is that of migration 0050 (stage 9, part 1), the fifth of 0064 (stage 10,
    // part 25: short dashes), the sixth of 0126 (stage 10, part 95: a file not read).
    expect(rows.map((row) => [row.version, row.active])).toEqual([
      [1, false],
      [2, false],
      [3, false],
      [4, false],
      [5, false],
      [6, true],
    ]);
    expect(rows[2]!.content).toContain('Голосовые сообщения клиента приходят тебе расшифровкой');
    expect(rows[2]!.content).toContain('фото — коротким описанием того, что на нём');
    expect(rows[2]!.content).toContain('у фото нет описания');
    expect(rows[2]!.content).not.toContain('Фото, видео и файлы ты пока не видишь');
  });

  it('marks the photos of the customers from before, and nothing else, when it runs again', async () => {
    const before = await fileOf();
    const fetching = await fileOf('image', 'pending');
    const failed = await fileOf('image', 'failed');
    const voice = await fileOf('audio');
    const manager = await fileOf('image', 'stored', 'out');
    const described = await fileOf();
    await client.query(
      "UPDATE attachments SET extract_status = 'done', extracted_text = 'Фото пляжа', extracted_at = now() WHERE id = $1",
      [described],
    );

    const sales = await salesVersion(client);
    const reopened = await reopenMigrationsFrom(client, TAG);

    expect(reopened).toBeGreaterThanOrEqual(1);
    expect(await runMigrations(url)).toEqual({ applied: reopened });
    await salesBackTo(client, sales);
    for (const marked of [before, failed]) {
      expect(await extractOf(marked)).toEqual({
        extract_status: 'skipped',
        extract_error: 'before_photo',
        done_at: true,
      });
    }
    for (const untouched of [fetching, voice, manager]) {
      expect(await extractOf(untouched)).toEqual({
        extract_status: null,
        extract_error: null,
        done_at: false,
      });
    }
    expect(await extractOf(described)).toMatchObject({ extract_status: 'done' });
    expect((await whatsappPrompts()).map((row) => [row.version, row.active])).toEqual([
      [1, false],
      [2, false],
      [3, false],
      [4, false],
      [5, false],
      [6, true],
    ]);
  });

  it('leaves the prompt of WhatsApp as an administrator chose it when it runs again', async () => {
    await client.query(
      "INSERT INTO prompts (key, version, content) VALUES ('system.channel.whatsapp', 7, 'Свой текст')",
    );
    // The administrator went back to the second version after writing the seventh (one active
    // version a key: the others go first).
    await client.query("UPDATE prompts SET active = false WHERE key = 'system.channel.whatsapp'");
    await client.query(
      "UPDATE prompts SET active = true WHERE key = 'system.channel.whatsapp' AND version = 2",
    );

    const reopened = await reopenMigrationsFrom(client, TAG);

    expect(await runMigrations(url)).toEqual({ applied: reopened });
    // 0032 leaves the second as it is; 0064 (stage 10, part 25) gives it short dashes: the eighth
    // (0126 of stage 10, part 95 finds no line of it to replace).
    const rows = await whatsappPrompts();
    expect(rows.map((row) => [row.version, row.active])).toEqual([
      [1, false],
      [2, false],
      [3, false],
      [4, false],
      [5, false],
      [6, false],
      [7, false],
      [8, true],
    ]);
    expect(rows[7]!.content).toBe(rows[1]!.content.replace(/[—–]/gu, '-'));
  });
});
