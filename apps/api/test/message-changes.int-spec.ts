import { eq, inArray } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import {
  MESSAGE_ERROR_MAX_LENGTH,
  MessageChanges,
  type MessageRef,
} from '../src/conversations/message-changes.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { conversations, customers, messages, type NewMessage } from '../src/db/schema.js';

describe('the changes of a stored message', () => {
  let pool: pg.Pool;
  let db: Db;
  let changes: MessageChanges;
  /** Customers the tests created: their conversations and messages go with them. */
  const created: string[] = [];

  /** A message of a conversation of its own; returns how its channel names it. */
  const seed = async (overrides: Partial<NewMessage> = {}): Promise<MessageRef> => {
    const [customer] = await db.insert(customers).values({}).returning({ id: customers.id });
    created.push(customer!.id);
    const [conversation] = await db
      .insert(conversations)
      .values({ customerId: customer!.id, channel: 'whatsapp', mode: 'ai' })
      .returning({ id: conversations.id });
    const externalId = `test-changes-${crypto.randomUUID()}`;
    await db.insert(messages).values({
      conversationId: conversation!.id,
      channel: 'whatsapp',
      direction: 'in',
      author: 'customer',
      type: 'text',
      text: 'Хотим в Анталью 12 октября',
      externalId,
      status: 'received',
      occurredAt: new Date('2026-10-09T08:00:00Z'),
      ...overrides,
    });
    return { channel: 'whatsapp', externalId };
  };
  /** An outgoing message of the AI, waiting to be sent. */
  const seedOutgoing = () =>
    seed({ direction: 'out', author: 'ai', status: 'queued', text: 'Подбираю варианты' });
  const messageOf = async (ref: MessageRef) =>
    (await db.select().from(messages).where(eq(messages.externalId, ref.externalId)))[0]!;
  const unknown: MessageRef = { channel: 'whatsapp', externalId: 'test-changes-never-stored' };

  beforeAll(() => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    changes = new MessageChanges(db, pool);
  });

  afterEach(async () => {
    await db.delete(conversations).where(inArray(conversations.customerId, created));
    await db.delete(customers).where(inArray(customers.id, created));
    created.length = 0;
  });

  afterAll(async () => {
    await pool.end();
  });

  describe('an edit', () => {
    it('makes the new text current and keeps each earlier one with when it was replaced', async () => {
      const ref = await seed();
      const first = new Date('2026-10-09T08:01:00Z');
      const second = new Date('2026-10-09T08:02:00Z');

      expect(await changes.recordEdit(ref, 'Хотим в Анталью 14 октября', first)).toBe('edited');
      expect(await changes.recordEdit(ref, 'Хотим в Анталью 15 октября', second)).toBe('edited');

      expect(await messageOf(ref)).toMatchObject({
        text: 'Хотим в Анталью 15 октября',
        editedAt: second,
        editHistory: [
          { text: 'Хотим в Анталью 12 октября', replacedAt: first.toISOString() },
          { text: 'Хотим в Анталью 14 октября', replacedAt: second.toISOString() },
        ],
      });
    });

    it('changes nothing for the same edit delivered again', async () => {
      const ref = await seed();
      const at = new Date('2026-10-09T08:01:00Z');
      await changes.recordEdit(ref, 'Хотим в Анталью 14 октября', at);

      expect(await changes.recordEdit(ref, 'Хотим в Анталью 14 октября', at)).toBe('unchanged');
      expect((await messageOf(ref)).editHistory).toHaveLength(1);
    });

    it('keeps the newest version when an older edit comes late', async () => {
      const ref = await seed();
      await changes.recordEdit(ref, 'Хотим в Анталью 15 октября', new Date('2026-10-09T08:02:00Z'));

      expect(
        await changes.recordEdit(
          ref,
          'Хотим в Анталью 14 октября',
          new Date('2026-10-09T08:01:00Z'),
        ),
      ).toBe('stale');
      expect(await messageOf(ref)).toMatchObject({
        text: 'Хотим в Анталью 15 октября',
        editHistory: [expect.objectContaining({ text: 'Хотим в Анталью 12 октября' })],
      });
    });

    it('says when the message is not stored', async () => {
      expect(await changes.recordEdit(unknown, 'текст', new Date())).toBe('missing');
    });
  });

  describe('a deletion', () => {
    it('marks the message deleted, keeps its text, and changes nothing the second time', async () => {
      const ref = await seed();
      const at = new Date('2026-10-09T08:05:00Z');

      expect(await changes.recordRevoke(ref, at)).toBe('revoked');
      expect(await changes.recordRevoke(ref, new Date('2026-10-09T08:06:00Z'))).toBe('unchanged');

      expect(await messageOf(ref)).toMatchObject({
        deletedAt: at,
        text: 'Хотим в Анталью 12 октября',
      });
    });

    it('says when the message is not stored', async () => {
      expect(await changes.recordRevoke(unknown, new Date())).toBe('missing');
    });
  });

  describe('a delivery status', () => {
    it('moves an outgoing message forward: sent, delivered, read', async () => {
      const ref = await seedOutgoing();

      expect(await changes.recordStatus(ref, 'sent')).toBe('updated');
      expect(await changes.recordStatus(ref, 'delivered')).toBe('updated');
      expect(await changes.recordStatus(ref, 'read')).toBe('updated');
      expect((await messageOf(ref)).status).toBe('read');
    });

    it('never moves it back, whatever order the statuses come in', async () => {
      const ref = await seedOutgoing();
      await changes.recordStatus(ref, 'read');

      expect(await changes.recordStatus(ref, 'delivered')).toBe('unchanged');
      expect(await changes.recordStatus(ref, 'sent')).toBe('unchanged');
      expect(await changes.recordStatus(ref, 'read')).toBe('unchanged');
      expect((await messageOf(ref)).status).toBe('read');
    });

    it('fails a message that was not delivered, with its reason cut short', async () => {
      const ref = await seedOutgoing();
      await changes.recordStatus(ref, 'sent');

      expect(await changes.recordStatus(ref, 'failed', 'x'.repeat(1_000))).toBe('updated');
      expect(await messageOf(ref)).toMatchObject({
        status: 'failed',
        error: 'x'.repeat(MESSAGE_ERROR_MAX_LENGTH),
      });
      expect(await changes.recordStatus(ref, 'delivered')).toBe('unchanged');
    });

    it('never fails a message that was delivered, nor revives a cancelled one', async () => {
      const delivered = await seedOutgoing();
      await changes.recordStatus(delivered, 'delivered');
      const cancelled = await seed({
        direction: 'out',
        author: 'ai',
        status: 'cancelled',
        text: 'Ответ, который менеджер опередил',
      });

      expect(await changes.recordStatus(delivered, 'failed', 'too late')).toBe('unchanged');
      expect(await changes.recordStatus(cancelled, 'sent')).toBe('unchanged');
      expect(await messageOf(delivered)).toMatchObject({ status: 'delivered', error: null });
      expect((await messageOf(cancelled)).status).toBe('cancelled');
    });

    it('leaves an incoming message as it is', async () => {
      const ref = await seed();

      expect(await changes.recordStatus(ref, 'read')).toBe('unchanged');
      expect((await messageOf(ref)).status).toBe('received');
    });

    it('says when the message is not stored', async () => {
      expect(await changes.recordStatus(unknown, 'delivered')).toBe('missing');
    });
  });
});
