import pg from 'pg';
import { afterAll, describe, expect, inject, it } from 'vitest';
import { runMigrations } from '../src/db/migrate.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { reopenMigrationsFrom } from './support/migrations.js';

/**
 * Migration 0028 (stage 4, part 7): the messages the old reading of WhatsApp's forms stored, once.
 * The database is migrated, the rows are written as the old code wrote them, and 0028 runs again.
 */
describe('the repair of the stored messages (migration 0028)', () => {
  const created: string[] = [];

  afterAll(async () => {
    await Promise.all(created.map((name) => dropDatabase(inject('adminUrl'), name)));
  });

  it('removes the heads of albums, makes the other empty texts `other` and gives a message from the phone the receipt it missed', async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    created.push(database.name);
    await runMigrations(database.url);
    const client = new pg.Client({ connectionString: database.url });
    await client.connect();
    try {
      // 0028 and the migrations after it run again (stage 5, part 1: not only the newest one).
      const reopened = await reopenMigrationsFrom(client, '0028_message_repair');
      const customer = await client.query<{ id: string }>(
        'INSERT INTO customers DEFAULT VALUES RETURNING id',
      );
      const conversation = await client.query<{ id: string }>(
        "INSERT INTO conversations (customer_id, channel, mode) VALUES ($1, 'whatsapp', 'human') RETURNING id",
        [customer.rows[0]!.id],
      );
      const chat = '996555000111@c.us';
      /** A message as the old code stored it: `in` — the customer's, `out` — from the phone. */
      const message = async (
        externalId: string,
        direction: 'in' | 'out',
        fields: { type?: string; text?: string | null; status?: string } = {},
      ) => {
        const row = await client.query<{ id: string }>(
          `INSERT INTO messages (conversation_id, channel, direction, author, type, text, status, external_id, occurred_at)
           VALUES ($1, 'whatsapp', $2, $3, $4, $5, $6, $7, now()) RETURNING id`,
          [
            conversation.rows[0]!.id,
            direction,
            direction === 'in' ? 'customer' : 'manager',
            fields.type ?? 'text',
            fields.text === undefined ? null : fields.text,
            fields.status ?? (direction === 'in' ? 'received' : 'sent'),
            externalId,
          ],
        );
        return row.rows[0]!.id;
      };
      /** An event of WAHA as the webhook stored it. */
      const event = (name: string, payload: Record<string, unknown>) =>
        client.query(
          `INSERT INTO channel_events (channel, source_id, event, payload, processed_at)
           VALUES ('whatsapp', $1, $2, $3, now())`,
          [`evt_${String(Math.random()).slice(2)}`, name, { timestamp: Date.now(), payload }],
        );
      const any = (id: string, fromMe: boolean, data: Record<string, unknown>) =>
        event('message.any', {
          id: `${fromMe}_${chat}_${id}`,
          fromMe,
          body: '',
          hasMedia: false,
          _data: data,
        });
      const ack = (id: string, value: number, fromMe = true) =>
        event('message.ack', { id: `${fromMe}_${chat}_${id}`, fromMe, ack: value });

      await message('3EB0ALBUM0001', 'in');
      await any('3EB0ALBUM0001', false, { Info: { MediaType: 'collection' } });
      await message('3EB0ALBUM0002', 'out');
      await any('3EB0ALBUM0002', true, { Message: { albumMessage: { expectedImageCount: 2 } } });
      await message('3EB0PLACE0001', 'in');
      await any('3EB0PLACE0001', false, { Info: { MediaType: 'location' } });
      await message('3EB0CARD00001', 'in');
      const photo = await message('3EB0PHOTO0001', 'in', { type: 'text' });
      await client.query(
        "INSERT INTO attachments (message_id, position, mime_type) VALUES ($1, 0, 'image/jpeg')",
        [photo],
      );
      await message('3EB0HELLO0001', 'in', { text: 'Здравствуйте' });
      await message('3EB0PHONE0001', 'out', { text: 'Ответ' });
      await ack('3EB0PHONE0001', 2);
      await message('3EB0PHONE0002', 'out', { text: 'Ответ' });
      await ack('3EB0PHONE0002', 2);
      await ack('3EB0PHONE0002', 3);
      // The customer's own receipt of a message of the same id is not ours.
      await message('3EB0PHONE0003', 'out', { text: 'Ответ' });
      await ack('3EB0PHONE0003', 3, false);
      await message('3EB0PHONE0004', 'out', { text: 'Ответ', status: 'failed' });
      await ack('3EB0PHONE0004', 2);
      await message('3EB0PHONE0005', 'out', { text: 'Ответ' });

      expect(await runMigrations(database.url)).toEqual({ applied: reopened });

      const { rows } = await client.query<{ external_id: string; type: string; status: string }>(
        'SELECT external_id, type, status FROM messages ORDER BY external_id',
      );
      expect(rows.map((row) => [row.external_id, row.type, row.status])).toEqual([
        ['3EB0CARD00001', 'other', 'received'],
        ['3EB0HELLO0001', 'text', 'received'],
        ['3EB0PHONE0001', 'text', 'delivered'],
        ['3EB0PHONE0002', 'text', 'read'],
        ['3EB0PHONE0003', 'text', 'sent'],
        ['3EB0PHONE0004', 'text', 'failed'],
        ['3EB0PHONE0005', 'text', 'sent'],
        ['3EB0PHOTO0001', 'text', 'received'],
        ['3EB0PLACE0001', 'other', 'received'],
      ]);
    } finally {
      await client.end();
    }
  });
});
