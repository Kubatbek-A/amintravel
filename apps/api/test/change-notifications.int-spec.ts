import { randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { CHANGES_CHANNEL } from '../src/db/change-notifications.js';
import { createDb, createPool, type Db, withTransaction } from '../src/db/client.js';
import { attachments, channelWatch, conversations, customers, messages } from '../src/db/schema.js';

/** A number of this file: tests of other files never use it. */
const numberOf = () => `9968${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;

/** The changes the database announces for the admin panels (migration 0018, stage 3 part 6). */
describe('the notifications of changes', () => {
  let pool: pg.Pool;
  let db: Db;
  let listener: pg.Client;
  const received: unknown[] = [];
  const created: string[] = [];

  /**
   * The notifications of the changes committed so far, in order, and only those: a marker sent
   * after them arrives after them, since notifications come in the order of the commits.
   */
  const announced = async (): Promise<unknown[]> => {
    const marker = randomUUID();
    await pool.query('SELECT pg_notify($1, $2)', [CHANGES_CHANNEL, JSON.stringify({ marker })]);
    await vi.waitFor(() => expect(received).toContainEqual({ marker }));
    const all = received.splice(0);
    return all.slice(
      0,
      all.findIndex((entry) => isEqual(entry, { marker })),
    );
  };
  const isEqual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

  /** A customer and their conversation, written in one transaction as the store writes them. */
  const conversation = async () => {
    const [customer] = await db.insert(customers).values({ phone: numberOf() }).returning();
    created.push(customer!.id);
    const [row] = await db
      .insert(conversations)
      .values({
        customerId: customer!.id,
        channel: 'whatsapp',
        mode: 'ai',
        lastMessageAt: new Date('2026-10-10T08:00:00Z'),
      })
      .returning();
    return row!.id;
  };
  const outgoing = async (
    conversationId: string,
    values: Partial<typeof messages.$inferInsert>,
  ) => {
    const [row] = await db
      .insert(messages)
      .values({
        conversationId,
        channel: 'whatsapp',
        direction: 'out',
        author: 'ai',
        type: 'text',
        text: 'Есть тур в Анталью',
        status: 'queued',
        occurredAt: new Date('2026-10-10T08:01:00Z'),
        ...values,
      })
      .returning();
    return row!.id;
  };

  beforeAll(async () => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    listener = new pg.Client({ connectionString: inject('databaseUrl') });
    await listener.connect();
    listener.on('notification', (notification) => {
      if (notification.channel !== CHANGES_CHANNEL) return;
      received.push(JSON.parse(notification.payload ?? 'null'));
    });
    await listener.query(`LISTEN ${CHANGES_CHANNEL}`);
    // What a worker of another file recorded is not this file's.
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
    await announced();
  });

  afterEach(async () => {
    if (created.length > 0) {
      await db.delete(conversations).where(inArray(conversations.customerId, created));
      await db.delete(customers).where(inArray(customers.id, created));
      created.length = 0;
    }
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
    received.length = 0;
  });

  afterAll(async () => {
    await listener.end();
    await pool.end();
  });

  it('announces a new conversation and its first message, by their ids only', async () => {
    const conversationId = await conversation();
    const [message] = await db
      .insert(messages)
      .values({
        conversationId,
        channel: 'whatsapp',
        direction: 'in',
        author: 'customer',
        type: 'text',
        text: 'Здравствуйте, хочу в Турцию',
        externalId: `test-notify-${randomUUID()}`,
        status: 'received',
        occurredAt: new Date('2026-10-10T08:00:00Z'),
      })
      .returning();

    const events = await announced();

    expect(events).toEqual([
      { type: 'conversation.updated', conversationId },
      {
        type: 'message.created',
        conversationId,
        messageId: message!.id,
        author: 'customer',
      },
    ]);
    // Neither the number nor the text: ids and kinds only.
    expect(JSON.stringify(events)).not.toMatch(/9968|Турци/);
  });

  it('tells a new status from another change of a message, and says nothing of an update that shows nothing new', async () => {
    const conversationId = await conversation();
    const messageId = await outgoing(conversationId, {});
    await announced();

    await db.update(messages).set({ status: 'sent' }).where(eq(messages.id, messageId));
    await db.update(messages).set({ status: 'sent' }).where(eq(messages.id, messageId));
    await db
      .update(messages)
      .set({ sendingUntil: new Date(), typingUntil: new Date(), externalId: randomUUID() })
      .where(eq(messages.id, messageId));
    await db
      .update(messages)
      .set({ reaction: '👍', reactedAt: new Date() })
      .where(eq(messages.id, messageId));

    expect(await announced()).toEqual([
      { type: 'message.status', conversationId, messageId, author: 'ai' },
      { type: 'message.updated', conversationId, messageId, author: 'ai' },
    ]);
  });

  it('tells the alerts too when a message is held for the channel or given back', async () => {
    const conversationId = await conversation();
    const messageId = await outgoing(conversationId, {});
    await announced();

    await db.update(messages).set({ heldAt: new Date() }).where(eq(messages.id, messageId));
    await db.update(messages).set({ heldAt: null }).where(eq(messages.id, messageId));

    const held = [
      { type: 'message.updated', conversationId, messageId, author: 'ai' },
      { type: 'channel.status', channel: 'whatsapp' },
    ];
    expect(await announced()).toEqual([...held, ...held]);
  });

  it('tells the panel when a message waits for the limit of a contact in an hour, and when the wait changes (stage 10, part 36)', async () => {
    const conversationId = await conversation();
    const messageId = await outgoing(conversationId, {});
    await announced();

    await db
      .update(messages)
      .set({ deferredUntil: new Date('2026-10-10T09:00:00Z') })
      .where(eq(messages.id, messageId));
    await db
      .update(messages)
      .set({ deferredUntil: new Date('2026-10-10T09:00:00Z') })
      .where(eq(messages.id, messageId));
    await db.update(messages).set({ deferredUntil: null }).where(eq(messages.id, messageId));

    const updated = { type: 'message.updated', conversationId, messageId, author: 'ai' };
    expect(await announced()).toEqual([updated, updated]);
  });

  it('announces a file of a message once it is stored, and not when it is added', async () => {
    const conversationId = await conversation();
    const messageId = await outgoing(conversationId, {
      direction: 'in',
      author: 'customer',
      status: 'received',
      externalId: `test-notify-${randomUUID()}`,
    });
    const [file] = await db
      .insert(attachments)
      .values({ messageId, position: 0, mimeType: 'image/jpeg' })
      .returning();
    await announced();

    await db
      .update(attachments)
      .set({ status: 'stored', storageKey: `whatsapp/2026/10/${file!.id}` })
      .where(eq(attachments.id, file!.id));

    expect(await announced()).toEqual([
      { type: 'message.updated', conversationId, messageId, author: 'customer' },
    ]);
  });

  it('announces what the alerts show of a channel, and not the checks of every minute', async () => {
    await db.insert(channelWatch).values({
      channel: 'whatsapp',
      session: 'WORKING',
      sessionSince: new Date(),
      checkedAt: new Date(),
    });
    await db
      .update(channelWatch)
      .set({ checkedAt: new Date(), reconciledAt: new Date() })
      .where(eq(channelWatch.channel, 'whatsapp'));
    await db
      .update(channelWatch)
      .set({ session: 'FAILED', sessionSince: new Date() })
      .where(eq(channelWatch.channel, 'whatsapp'));

    expect(await announced()).toEqual([
      { type: 'channel.status', channel: 'whatsapp' },
      { type: 'channel.status', channel: 'whatsapp' },
    ]);
  });

  it('announces a change of a conversation once it commits, and nothing of one rolled back', async () => {
    const conversationId = await conversation();
    await announced();

    await db.update(conversations).set({ mode: 'ai' }).where(eq(conversations.id, conversationId));
    await withTransaction(pool, async (tx) => {
      await tx
        .update(conversations)
        .set({ unreadCount: 1 })
        .where(eq(conversations.id, conversationId));
      await tx
        .update(conversations)
        .set({ unreadCount: 2 })
        .where(eq(conversations.id, conversationId));
    });
    await withTransaction(pool, async (tx) => {
      await tx
        .update(conversations)
        .set({ mode: 'human' })
        .where(eq(conversations.id, conversationId));
      throw new Error('rolled back');
    }).catch(() => undefined);

    expect(await announced()).toEqual([{ type: 'conversation.updated', conversationId }]);
  });
});
