import { eq, inArray } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { GONE_PREFIX } from '../src/channels/media-fetcher.js';
import { loadConfig } from '../src/config/config.js';
import { ContactAllowList } from '../src/conversations/contact-allow-list.js';
import {
  DELETED_FILE_ERROR,
  MESSAGE_ERROR_MAX_LENGTH,
  MessageChanges,
  type MessageRef,
} from '../src/conversations/message-changes.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import {
  attachments,
  conversations,
  customerIdentities,
  customers,
  messages,
  type NewMessage,
} from '../src/db/schema.js';
import { SettingsService } from '../src/settings/settings.service.js';

describe('the changes of a stored message', () => {
  let pool: pg.Pool;
  let db: Db;
  let changes: MessageChanges;
  /** Customers the tests created: their conversations and messages go with them. */
  const created: string[] = [];
  /** The numbers of the messages the tests stored: the default allow-list has all of them. */
  const listed = new Set<string>();

  /** Changes over an allow-list that has exactly `numbers` (a real one, over real settings). */
  const changesListing = (numbers: string[]) =>
    new MessageChanges(
      db,
      pool,
      new ContactAllowList(
        new SettingsService(
          { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: numbers }]) },
          { warn: () => undefined },
        ),
      ),
    );
  const phoneOf = async (ref: MessageRef): Promise<string> =>
    (
      await db
        .select({ phone: customerIdentities.externalId })
        .from(messages)
        .innerJoin(conversations, eq(conversations.id, messages.conversationId))
        .innerJoin(customerIdentities, eq(customerIdentities.customerId, conversations.customerId))
        .where(eq(messages.externalId, ref.externalId))
    )[0]!.phone;

  /** A message of a conversation of its own; returns how its channel names it. */
  const seed = async (overrides: Partial<NewMessage> = {}): Promise<MessageRef> => {
    const [customer] = await db.insert(customers).values({}).returning({ id: customers.id });
    created.push(customer!.id);
    const phone = `9965${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
    listed.add(phone);
    await db
      .insert(customerIdentities)
      .values({ customerId: customer!.id, channel: 'whatsapp', kind: 'phone', externalId: phone });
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
    changes = new MessageChanges(db, pool, {
      admits: (_channel, identities) =>
        Promise.resolve(identities.some((identity) => listed.has(identity.externalId))),
    } as ContactAllowList);
  });

  afterEach(async () => {
    await db.delete(conversations).where(inArray(conversations.customerId, created));
    await db.delete(customers).where(inArray(customers.id, created));
    created.length = 0;
    listed.clear();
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

    it('marks its files not stored yet as gone, and keeps a stored one', async () => {
      const ref = await seed({ type: 'image', text: null });
      const { id } = await messageOf(ref);
      await db.insert(attachments).values([
        { messageId: id, position: 0, status: 'pending' },
        { messageId: id, position: 1, status: 'failed', error: 'the file could not be fetched' },
        { messageId: id, position: 2, status: 'stored', storageKey: 'whatsapp/2026/10/kept' },
      ]);

      expect(await changes.recordRevoke(ref, new Date('2026-10-09T08:05:00Z'))).toBe('revoked');

      const files = await db
        .select({
          position: attachments.position,
          status: attachments.status,
          error: attachments.error,
        })
        .from(attachments)
        .where(eq(attachments.messageId, id))
        .orderBy(attachments.position);
      expect(files).toEqual([
        { position: 0, status: 'failed', error: DELETED_FILE_ERROR },
        { position: 1, status: 'failed', error: DELETED_FILE_ERROR },
        { position: 2, status: 'stored', error: null },
      ]);
      expect(DELETED_FILE_ERROR.startsWith(GONE_PREFIX)).toBe(true);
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

  describe('a reaction', () => {
    it("keeps the customer's newest reaction, whatever order they come in", async () => {
      const ref = await seedOutgoing();
      const first = new Date('2026-10-09T08:01:00Z');
      const second = new Date('2026-10-09T08:02:00Z');

      expect(await changes.recordReaction(ref, '👍', second)).toBe('updated');
      expect(await changes.recordReaction(ref, '❤️', first)).toBe('unchanged');
      expect(await changes.recordReaction(ref, '👍', second)).toBe('unchanged');

      expect(await messageOf(ref)).toMatchObject({ reaction: '👍', reactedAt: second });
    });

    it('takes a reaction back', async () => {
      const ref = await seedOutgoing();
      await changes.recordReaction(ref, '👍', new Date('2026-10-09T08:01:00Z'));

      expect(await changes.recordReaction(ref, null, new Date('2026-10-09T08:02:00Z'))).toBe(
        'updated',
      );

      expect((await messageOf(ref)).reaction).toBeNull();
    });

    it('is refused for a contact the allow-list no longer has, and missing for no message', async () => {
      const ref = await seedOutgoing();

      expect(await changesListing([]).recordReaction(ref, '👍', new Date())).toBe('refused');
      expect(await changes.recordReaction(unknown, '👍', new Date())).toBe('missing');
      expect((await messageOf(ref)).reaction).toBeNull();
    });
  });

  describe('a contact the allow-list no longer has', () => {
    it('is not edited, deleted or given a status: each is refused and the row stays as it was', async () => {
      const incoming = await seed();
      const outgoing = await seedOutgoing();
      const before = [await messageOf(incoming), await messageOf(outgoing)];
      const other = changesListing(['996000000000']);

      expect(await other.recordEdit(incoming, 'Новый текст', new Date())).toBe('refused');
      expect(await other.recordRevoke(incoming, new Date())).toBe('refused');
      expect(await other.recordStatus(outgoing, 'sent')).toBe('refused');
      expect(await changesListing([]).recordStatus(outgoing, 'failed', 'x')).toBe('refused');

      expect([await messageOf(incoming), await messageOf(outgoing)]).toEqual(before);
    });

    it('is changed while its number is on the list', async () => {
      const incoming = await seed();
      const outgoing = await seedOutgoing();
      const listing = changesListing([await phoneOf(incoming), await phoneOf(outgoing)]);

      expect(await listing.recordEdit(incoming, 'Новый текст', new Date())).toBe('edited');
      expect(await listing.recordRevoke(incoming, new Date())).toBe('revoked');
      expect(await listing.recordStatus(outgoing, 'sent')).toBe('updated');
    });

    it('still says missing for a message that is not stored', async () => {
      const none = changesListing([]);

      expect(await none.recordEdit(unknown, 'текст', new Date())).toBe('missing');
      expect(await none.recordRevoke(unknown, new Date())).toBe('missing');
      expect(await none.recordStatus(unknown, 'sent')).toBe('missing');
    });
  });
});
