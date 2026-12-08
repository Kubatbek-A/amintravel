import { eq, inArray, like, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { findPgError, PgErrorCode } from '../src/db/errors.js';
import {
  attachments,
  channelEvents,
  conversations,
  customerIdentities,
  customers,
  messages,
  type NewMessage,
} from '../src/db/schema.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** A number of its own, so no other file's `numberOf()` (9965…, 9967…) can meet it. */
const PHONE = `9966${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;

/** Rejections are the subject here: returns what an insert or update threw. */
async function rejection(work: Promise<unknown>): Promise<unknown> {
  try {
    await work;
  } catch (error) {
    return error;
  }
  throw new Error('the database accepted the statement');
}

/** The constraint a statement broke, and how. */
async function violation(work: Promise<unknown>) {
  const error = findPgError(await rejection(work));
  return { code: error?.code, constraint: error?.constraint };
}

describe('the conversation tables', () => {
  let pool: pg.Pool;
  let db: Db;
  /** Customers this file created: their conversations, messages and identities go with them. */
  const created: string[] = [];

  beforeAll(() => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
  });

  afterEach(async () => {
    if (created.length > 0) {
      await db.delete(conversations).where(inArray(conversations.customerId, created));
      await db.delete(customers).where(inArray(customers.id, created));
      created.length = 0;
    }
    await db.delete(channelEvents).where(like(channelEvents.sourceId, 'test-tables-%'));
  });

  afterAll(async () => {
    await pool.end();
  });

  const newCustomer = async (phone: string | null = null) => {
    const [row] = await db.insert(customers).values({ phone }).returning();
    created.push(row!.id);
    return row!;
  };
  const newConversation = async () => {
    const customer = await newCustomer();
    const [row] = await db
      .insert(conversations)
      .values({ customerId: customer.id, channel: 'whatsapp', mode: 'ai' })
      .returning();
    return row!;
  };
  const incoming = (conversationId: string, overrides: Partial<NewMessage> = {}): NewMessage => ({
    conversationId,
    channel: 'whatsapp',
    direction: 'in',
    author: 'customer',
    type: 'text',
    text: 'Здравствуйте',
    externalId: `test-tables-${crypto.randomUUID()}`,
    status: 'received',
    occurredAt: new Date(),
    ...overrides,
  });

  it('fills in the ids, the defaults and the timestamps', async () => {
    const conversation = await newConversation();
    const [message] = await db.insert(messages).values(incoming(conversation.id)).returning();

    expect(conversation).toMatchObject({
      id: expect.stringMatching(UUID) as string,
      status: 'open',
      preexisting: false,
      formerManagerId: null,
      lastMessageAt: null,
      unreadCount: 0,
    });
    expect(conversation.createdAt).toBeInstanceOf(Date);
    expect(message).toMatchObject({
      id: expect.stringMatching(UUID) as string,
      editHistory: [],
      editedAt: null,
      deletedAt: null,
      managerId: null,
    });
  });

  it('keeps one identity per channel, kind and id, and lets the number and the LID differ', async () => {
    const customer = await newCustomer(PHONE);
    const other = await newCustomer();
    await db.insert(customerIdentities).values([
      { customerId: customer.id, channel: 'whatsapp', kind: 'phone', externalId: PHONE },
      { customerId: customer.id, channel: 'whatsapp', kind: 'lid', externalId: PHONE },
    ]);

    expect(
      await violation(
        db.insert(customerIdentities).values({
          customerId: other.id,
          channel: 'whatsapp',
          kind: 'phone',
          externalId: PHONE,
        }),
      ),
    ).toEqual({
      code: PgErrorCode.uniqueViolation,
      constraint: 'customer_identities_channel_kind_external_id_key',
    });
  });

  it('keeps a number only in the stored form', async () => {
    const customer = await newCustomer();

    expect(
      await violation(
        db.insert(customerIdentities).values({
          customerId: customer.id,
          channel: 'whatsapp',
          kind: 'phone',
          externalId: `+${PHONE}`,
        }),
      ),
    ).toEqual({ code: PgErrorCode.checkViolation, constraint: 'customer_identities_phone_check' });
    expect(await violation(db.insert(customers).values({ phone: '0555000001' }))).toEqual({
      code: PgErrorCode.checkViolation,
      constraint: 'customers_phone_check',
    });
  });

  it('keeps one conversation per customer and channel', async () => {
    const conversation = await newConversation();

    expect(
      await violation(
        db
          .insert(conversations)
          .values({ customerId: conversation.customerId, channel: 'whatsapp', mode: 'human' }),
      ),
    ).toEqual({
      code: PgErrorCode.uniqueViolation,
      constraint: 'conversations_customer_id_channel_account_key',
    });
  });

  it('keeps one message per channel and id, and any number of messages without one', async () => {
    const conversation = await newConversation();
    const first = incoming(conversation.id);
    await db.insert(messages).values(first);
    const queued = {
      direction: 'out',
      author: 'ai',
      status: 'queued',
      externalId: null,
    } as const;
    await db.insert(messages).values(incoming(conversation.id, queued));
    await db.insert(messages).values(incoming(conversation.id, queued));

    expect(
      await violation(
        db.insert(messages).values(incoming(conversation.id, { externalId: first.externalId })),
      ),
    ).toEqual({
      code: PgErrorCode.uniqueViolation,
      constraint: 'messages_channel_account_external_id_key',
    });
  });

  it.each([
    ['a channel the code does not have', { channel: 'telegram' }, 'messages_channel_check'],
    ['an unknown type', { type: 'sticker' }, 'messages_type_check'],
    [
      'an unknown status',
      { direction: 'out', author: 'ai', status: 'seen' },
      'messages_status_check',
    ],
    ['an incoming message by the AI', { author: 'ai' }, 'messages_direction_author_check'],
    [
      'an outgoing message by the customer',
      { direction: 'out' },
      'messages_direction_author_check',
    ],
    [
      'an incoming message with a delivery status',
      { status: 'delivered' },
      'messages_direction_status_check',
    ],
    [
      'an outgoing message marked received',
      { direction: 'out', author: 'manager' },
      'messages_direction_status_check',
    ],
  ])('refuses %s', async (_name, overrides, constraint) => {
    const conversation = await newConversation();

    expect(
      await violation(
        db.insert(messages).values(incoming(conversation.id, overrides as Partial<NewMessage>)),
      ),
    ).toEqual({ code: PgErrorCode.checkViolation, constraint });
  });

  it('names a manager only on a message a manager wrote', async () => {
    const conversation = await newConversation();
    const [manager] = await db
      .execute<{ id: string }>(
        sql`INSERT INTO managers (username, name, password_hash, role) VALUES (${`tables-${crypto.randomUUID().slice(0, 13)}`}, 'Aiperi', 'scrypt$placeholder', 'manager') RETURNING id`,
      )
      .then((result) => result.rows);
    try {
      await db.insert(messages).values(
        incoming(conversation.id, {
          direction: 'out',
          author: 'manager',
          managerId: manager!.id,
          status: 'queued',
        }),
      );

      expect(
        await violation(
          db.insert(messages).values(
            incoming(conversation.id, {
              direction: 'out',
              author: 'ai',
              managerId: manager!.id,
              status: 'queued',
            }),
          ),
        ),
      ).toEqual({ code: PgErrorCode.checkViolation, constraint: 'messages_manager_id_check' });
    } finally {
      await db.delete(messages).where(eq(messages.conversationId, conversation.id));
      await db.execute(sql`DELETE FROM managers WHERE id = ${manager!.id}`);
    }
  });

  it.each([
    ['a channel the code does not have', { channel: 'telegram' }, 'conversations_channel_check'],
    ['an unknown mode', { mode: 'auto' }, 'conversations_mode_check'],
    ['an unknown status', { status: 'archived' }, 'conversations_status_check'],
    ['a negative unread count', { unreadCount: -1 }, 'conversations_unread_count_check'],
  ])('refuses a conversation with %s', async (_name, overrides, constraint) => {
    const customer = await newCustomer();

    expect(
      await violation(
        db.insert(conversations).values({
          customerId: customer.id,
          channel: 'whatsapp',
          mode: 'ai',
          ...overrides,
        } as {
          customerId: string;
          channel: 'whatsapp';
          mode: 'ai';
        }),
      ),
    ).toEqual({ code: PgErrorCode.checkViolation, constraint });
  });

  it('keeps one attachment per place, and its storage key exactly when it is stored', async () => {
    const conversation = await newConversation();
    const [message] = await db.insert(messages).values(incoming(conversation.id)).returning();
    await db.insert(attachments).values({ messageId: message!.id, position: 0 });

    expect(
      await violation(db.insert(attachments).values({ messageId: message!.id, position: 0 })),
    ).toEqual({
      code: PgErrorCode.uniqueViolation,
      constraint: 'attachments_message_id_position_key',
    });
    expect(
      await violation(
        db.insert(attachments).values({ messageId: message!.id, position: 1, status: 'stored' }),
      ),
    ).toEqual({ code: PgErrorCode.checkViolation, constraint: 'attachments_storage_key_check' });
    expect(
      await violation(
        db
          .insert(attachments)
          .values({ messageId: message!.id, position: 1, storageKey: 'media/one' }),
      ),
    ).toEqual({ code: PgErrorCode.checkViolation, constraint: 'attachments_storage_key_check' });
  });

  it('keeps one event per channel and event id', async () => {
    const event = {
      channel: 'whatsapp' as const,
      sourceId: 'test-tables-evt-1',
      event: 'message.any',
      payload: { id: 'test-tables-evt-1' },
    };
    const [row] = await db.insert(channelEvents).values(event).returning();

    expect(row).toMatchObject({ processedAt: null, receivedAt: expect.any(Date) as Date });
    expect(await violation(db.insert(channelEvents).values(event))).toEqual({
      code: PgErrorCode.uniqueViolation,
      constraint: 'channel_events_channel_account_source_id_key',
    });
  });

  it('moves updated_at on a change and leaves it alone on a no-op update', async () => {
    // A minute in the past, so the comparison does not depend on the clock resolution.
    const earlier = new Date(Date.now() - 60_000);
    const customer = await newCustomer();
    const [conversation] = await db
      .insert(conversations)
      .values({
        customerId: customer.id,
        channel: 'whatsapp',
        mode: 'ai',
        createdAt: earlier,
        updatedAt: earlier,
      })
      .returning();

    const [unchanged] = await db
      .update(conversations)
      .set({ mode: 'ai' })
      .where(eq(conversations.id, conversation!.id))
      .returning();
    const [changed] = await db
      .update(conversations)
      .set({ mode: 'human' })
      .where(eq(conversations.id, conversation!.id))
      .returning();

    expect(unchanged?.updatedAt).toEqual(earlier);
    expect(changed!.updatedAt.getTime()).toBeGreaterThan(earlier.getTime() + 30_000);
  });

  it('takes the messages and attachments with a conversation, and keeps a customer who has one', async () => {
    const conversation = await newConversation();
    const [message] = await db.insert(messages).values(incoming(conversation.id)).returning();
    await db.insert(attachments).values({ messageId: message!.id, position: 0 });

    expect(
      await violation(db.delete(customers).where(eq(customers.id, conversation.customerId))),
    ).toEqual({
      code: PgErrorCode.foreignKeyViolation,
      constraint: 'conversations_customer_id_customers_id_fk',
    });

    await db.delete(conversations).where(eq(conversations.id, conversation.id));

    expect(await db.select().from(messages).where(eq(messages.id, message!.id))).toEqual([]);
    expect(
      await db.select().from(attachments).where(eq(attachments.messageId, message!.id)),
    ).toEqual([]);
  });
});
