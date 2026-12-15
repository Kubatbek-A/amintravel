import { randomUUID } from 'node:crypto';
import {
  ATTACHMENT_STATUSES,
  CONVERSATION_ATTENTIONS,
  CONVERSATION_MODES,
  CONVERSATION_STATUSES,
  ConversationSummarySchema,
  ConversationsResponseSchema,
  MESSAGE_AUTHORS,
  MESSAGE_DIRECTIONS,
  MESSAGE_STATUSES,
  MESSAGE_TYPES,
  MessagesResponseSchema,
  UnreadConversationsSchema,
} from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, inArray, sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import * as schema from '../src/db/schema.js';
import {
  attachments,
  conversations,
  customerIdentities,
  customers,
  messages,
  settings,
} from '../src/db/schema.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';

/** A number of this file: tests of other files never list it. */
const numberOf = () => `9968${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
/** Later than anything other files store: this file's conversations head every list. */
const FUTURE = Date.parse('2099-01-01T00:00:00Z');
const MINUTE = 60_000;
const WAHA = {
  WAHA_URL: 'http://127.0.0.1:9',
  WAHA_API_KEY: 'test-waha-api-key-0123456789abcdef01234',
};

/** `GET`/`POST /api/conversations…` (stage 3, part 6). */
describe('the conversations of the admin panel', () => {
  let app: NestFastifyApplication;
  let bare: NestFastifyApplication;
  let db: Db;
  let manager: SignedInManager;
  let other: SignedInManager;
  const created: string[] = [];

  const call = async (
    method: 'GET' | 'POST',
    url: string,
    options: { as?: SignedInManager; body?: unknown; on?: NestFastifyApplication } = {},
  ) =>
    (options.on ?? app).inject({
      method,
      url: `/api${url}`,
      headers: { cookie: (options.as ?? manager).cookie },
      ...(options.body === undefined ? {} : { payload: options.body as object }),
    });
  const list = async (query = '', as?: SignedInManager) => {
    const res = await call('GET', `/conversations${query}`, { as });
    expect(res.statusCode).toBe(200);
    return ConversationsResponseSchema.parse(res.json());
  };
  /** The allow-list as stored: the settings an administrator would save. */
  const listNumbers = async (numbers: string[]) => {
    await db
      .insert(settings)
      .values({ key: 'whatsapp.allowedNumbers', value: numbers })
      .onConflictDoUpdate({ target: settings.key, set: { value: numbers } });
  };

  /** A customer with a number and a conversation, its latest message `minutes` after FUTURE. */
  const conversation = async (
    minutes: number,
    // `assignedManagerId` — the holder of the customer (stage 10, part 57).
    {
      assignedManagerId,
      ...values
    }: Partial<typeof conversations.$inferInsert> & { assignedManagerId?: string } = {},
    phone = numberOf(),
  ) => {
    const [customer] = await db
      .insert(customers)
      .values({ phone, name: `Клиент ${minutes}`, managerId: assignedManagerId ?? null })
      .returning();
    created.push(customer!.id);
    await db
      .insert(customerIdentities)
      .values({ customerId: customer!.id, channel: 'whatsapp', kind: 'phone', externalId: phone });
    const [row] = await db
      .insert(conversations)
      .values({
        customerId: customer!.id,
        channel: 'whatsapp',
        mode: 'ai',
        lastMessageAt: new Date(FUTURE + minutes * MINUTE),
        ...values,
      })
      .returning();
    return { id: row!.id, customerId: customer!.id, phone };
  };
  const message = async (
    conversationId: string,
    minutes: number,
    values: Partial<typeof messages.$inferInsert> = {},
  ) => {
    const [row] = await db
      .insert(messages)
      .values({
        conversationId,
        channel: 'whatsapp',
        direction: 'in',
        author: 'customer',
        type: 'text',
        text: `Сообщение ${minutes}`,
        externalId: `test-conversations-${randomUUID()}`,
        status: 'received',
        occurredAt: new Date(FUTURE + minutes * MINUTE),
        ...values,
      })
      .returning();
    return row!.id;
  };

  beforeAll(async () => {
    app = await createTestApp({ env: WAHA });
    bare = await createTestApp();
    db = app.get<Db>(DATABASE);
    manager = await signIn(app, { role: 'manager' });
    other = await signIn(app, { role: 'manager' });
  });

  afterEach(async () => {
    if (created.length > 0) {
      const ids = (
        await db
          .select({ id: messages.id })
          .from(messages)
          .innerJoin(conversations, eq(conversations.id, messages.conversationId))
          .where(inArray(conversations.customerId, created))
      ).map((row) => row.id);
      if (ids.length > 0) {
        await db.execute(
          sql`DELETE FROM pgboss.job WHERE name = 'message.send' AND data ->> 'messageId' IN ${ids}`,
        );
      }
      await db.delete(conversations).where(inArray(conversations.customerId, created));
      await db.delete(customers).where(inArray(customers.id, created));
      created.length = 0;
    }
    await db.delete(settings).where(eq(settings.key, 'whatsapp.allowedNumbers'));
  });

  afterAll(async () => {
    await app.close();
    await bare.close();
  });

  it('knows the values the tables know', () => {
    expect([...CONVERSATION_MODES]).toEqual([...schema.CONVERSATION_MODES]);
    expect([...CONVERSATION_STATUSES]).toEqual([...schema.CONVERSATION_STATUSES]);
    expect([...CONVERSATION_ATTENTIONS]).toEqual([...schema.CONVERSATION_ATTENTIONS]);
    expect([...MESSAGE_DIRECTIONS]).toEqual([...schema.MESSAGE_DIRECTIONS]);
    expect([...MESSAGE_AUTHORS]).toEqual([...schema.MESSAGE_AUTHORS]);
    expect([...MESSAGE_TYPES]).toEqual([...schema.MESSAGE_TYPES]);
    expect([...MESSAGE_STATUSES]).toEqual([...schema.MESSAGE_STATUSES]);
    expect([...ATTACHMENT_STATUSES]).toEqual([...schema.ATTACHMENT_STATUSES]);
  });

  it('needs a session, and no admin role', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/conversations' })).statusCode).toBe(401);
    expect((await call('GET', '/conversations')).statusCode).toBe(200);
  });

  it('lists the open conversations newest first by their latest message, page by page', async () => {
    const ours: string[] = [];
    for (let minutes = 0; minutes < 52; minutes += 1) ours.push((await conversation(minutes)).id);
    const newest = [...ours].reverse();

    const first = await list();
    expect(first.conversations.map((entry) => entry.id)).toEqual(newest.slice(0, 50));
    expect(first.nextBefore).not.toBeNull();
    const second = await list(`?before=${first.nextBefore}`);
    expect(second.conversations.slice(0, 2).map((entry) => entry.id)).toEqual(newest.slice(50));
  });

  it('shows a conversation with its customer, its latest message, who holds it and whether it is listed', async () => {
    const listed = await conversation(1, { unreadCount: 2 });
    const unlisted = await conversation(2, {
      mode: 'human',
      assignedManagerId: manager.manager.id,
    });
    await message(listed.id, 0, { text: 'Первое' });
    await message(listed.id, 1, { text: 'Хочу в Турцию на неделю'.repeat(10) });
    await message(unlisted.id, 2, { deletedAt: new Date() });
    await listNumbers([listed.phone]);

    const entries = (await list()).conversations;

    expect(entries.find((entry) => entry.id === listed.id)).toEqual({
      aiAnswersOnReturn: false,
      aiQuestion: false,
      id: listed.id,
      channel: 'whatsapp',
      whatsappNumber: { id: 1, name: 'Основной' },
      otherNumber: null,
      customer: {
        id: listed.customerId,
        name: 'Клиент 1',
        manualName: null,
        phone: listed.phone,
        contactName: null,
        whatsappName: null,
        avatarUrl: null,
        erasedAt: null,
      },
      mode: 'ai',
      status: 'open',
      preexisting: false,
      aiOff: false,
      notCustomer: null,
      assignedManager: null,
      unreadCount: 2,
      attention: null,
      attentionAt: null,
      lastMessageAt: new Date(FUTURE + MINUTE).toISOString(),
      lastMessage: {
        author: 'customer',
        type: 'text',
        text: 'Хочу в Турцию на неделю'.repeat(10).slice(0, 120),
        deleted: false,
      },
      listed: true,
    });
    expect(entries.find((entry) => entry.id === unlisted.id)).toMatchObject({
      mode: 'human',
      assignedManager: { id: manager.manager.id, name: manager.manager.name },
      lastMessage: { deleted: true },
      listed: false,
    });
  });

  it('lists the open conversations of the manager, those waiting for a manager, and the closed ones', async () => {
    const mine = await conversation(1, { assignedManagerId: manager.manager.id });
    const theirs = await conversation(2, { assignedManagerId: other.manager.id });
    const waiting = await conversation(3, {
      attention: 'late_message',
      attentionAt: new Date(),
    });
    const closed = await conversation(4, { status: 'closed' });
    // Handed to the managers, the customer nobody's (stage 10, part 57): «Без ответственного».
    const unheld = await conversation(0, { mode: 'human' });
    const ours = new Set([mine.id, theirs.id, waiting.id, closed.id, unheld.id]);
    const idsOf = async (query: string, as?: SignedInManager) =>
      (await list(query, as)).conversations.map((entry) => entry.id).filter((id) => ours.has(id));

    expect(await idsOf('?filter=open')).toEqual([waiting.id, theirs.id, mine.id, unheld.id]);
    expect(await idsOf('?filter=mine')).toEqual([mine.id]);
    expect(await idsOf('?filter=unheld')).toEqual([unheld.id]);
    expect(await idsOf('?filter=mine', other)).toEqual([theirs.id]);
    expect(await idsOf('?filter=attention')).toEqual([waiting.id]);
    expect(await idsOf('?filter=closed')).toEqual([closed.id]);
    expect((await call('GET', '/conversations?filter=all')).statusCode).toBe(400);
  });

  it('lists as waiting for a manager only an open conversation of the AI with a mark, as the queue does (stage 10, part 103)', async () => {
    const marked = { attention: 'ai_failed' as const, attentionAt: new Date() };
    const waiting = await conversation(1, marked);
    const human = await conversation(2, { ...marked, mode: 'human' });
    const closed = await conversation(3, { ...marked, status: 'closed' });
    const ours = new Set([waiting.id, human.id, closed.id]);

    const ids = (await list('?filter=attention')).conversations
      .map((entry) => entry.id)
      .filter((id) => ours.has(id));

    expect(ids).toEqual([waiting.id]);
  });

  it('finds the conversations by a part of a name, a number or an Instagram username, in one channel', async () => {
    const token = randomUUID().slice(0, 8);
    const byName = await conversation(3);
    await db
      .update(customers)
      .set({ manualName: `Айгуль ${token}` })
      .where(eq(customers.id, byName.customerId));
    const byNumber = await conversation(4);
    const insta = await conversation(5, { channel: 'instagram' });
    await db.insert(customerIdentities).values({
      customerId: insta.customerId,
      channel: 'instagram',
      kind: 'instagram_username',
      externalId: `user_${token}`,
    });
    const ids = async (query: string) => (await list(query)).conversations.map((entry) => entry.id);

    expect(await ids(`?q=${encodeURIComponent(`айгуль ${token}`)}`)).toEqual([byName.id]);
    expect(await ids(`?q=${byNumber.phone.slice(-8)}`)).toEqual([byNumber.id]);
    expect(await ids(`?q=user_${token}`)).toEqual([insta.id]);
    expect(await ids(`?q=user_${token}&channel=whatsapp`)).toEqual([]);
    expect(await ids(`?q=${encodeURIComponent(`%${token}`)}`)).toEqual([]);
    const instagram = (await list('?channel=instagram')).conversations;
    expect(instagram.every((entry) => entry.channel === 'instagram')).toBe(true);
    expect(instagram.map((entry) => entry.id)).toContain(insta.id);
  });

  it('counts the conversations with unread messages for the menu, through its index', async () => {
    const count = async () => {
      const res = await call('GET', '/conversations/unread');
      expect(res.statusCode).toBe(200);
      return UnreadConversationsSchema.parse(res.json()).conversations;
    };
    const before = await count();
    await conversation(1, { unreadCount: 2 });
    await conversation(2, { unreadCount: 1, status: 'closed' });
    await conversation(3);
    await conversation(4, { unreadCount: 5, lastMessageAt: null });

    expect(await count()).toBe(before + 2);
    const signedOut = await app.inject({ method: 'GET', url: '/api/conversations/unread' });
    expect(signedOut.statusCode).toBe(401);
    const plan = await db.transaction(async (tx) => {
      await tx.execute(sql`set local enable_seqscan = off`);
      return tx.execute(
        sql`explain select count(*)::int from conversations where unread_count > 0 and last_message_at is not null`,
      );
    });
    expect(JSON.stringify(plan.rows)).toContain('conversations_unread_idx');
  });

  it('shows one conversation, 404 for one that is not there and 400 for an id that is not one', async () => {
    const { id } = await conversation(1);

    const res = await call('GET', `/conversations/${id}`);
    expect(res.statusCode).toBe(200);
    expect(ConversationSummarySchema.parse(res.json()).id).toBe(id);
    expect((await call('GET', `/conversations/${randomUUID()}`)).statusCode).toBe(404);
    expect((await call('GET', '/conversations/not-an-id')).statusCode).toBe(400);
    expect((await call('GET', `/conversations/${randomUUID()}/messages`)).statusCode).toBe(404);
  });

  it('shows the messages newest first, page by page, with their files, edits, deletion, status and hold', async () => {
    const { id } = await conversation(100);
    const ids: string[] = [];
    for (let minutes = 0; minutes < 51; minutes += 1) ids.push(await message(id, minutes));
    const edited = await message(id, 60, {
      text: 'Хочу в Анталью',
      editedAt: new Date(FUTURE + 61 * MINUTE),
      editHistory: [
        { text: 'Хочу в Турцию', replacedAt: new Date(FUTURE + 61 * MINUTE).toISOString() },
      ],
      deletedAt: new Date(FUTURE + 62 * MINUTE),
      reaction: '👍',
      reactedAt: new Date(),
      type: 'image',
    });
    const [file] = await db
      .insert(attachments)
      .values({
        messageId: edited,
        position: 0,
        mimeType: 'image/jpeg',
        size: 2048,
        status: 'pending',
      })
      .returning();
    const held = await message(id, 70, {
      direction: 'out',
      author: 'manager',
      managerId: manager.manager.id,
      status: 'queued',
      externalId: null,
      heldAt: new Date(FUTURE + 70 * MINUTE),
    });
    const failed = await message(id, 80, {
      direction: 'out',
      author: 'ai',
      status: 'failed',
      error: 'WAHA refused the message: HTTP 422',
      externalId: null,
    });

    const res = await call('GET', `/conversations/${id}/messages`);
    expect(res.statusCode).toBe(200);
    const first = MessagesResponseSchema.parse(res.json());

    expect(first.messages.slice(0, 3).map((entry) => entry.id)).toEqual([failed, held, edited]);
    expect(first.messages[0]).toMatchObject({
      status: 'failed',
      error: 'WAHA refused the message: HTTP 422',
    });
    expect(first.messages[1]).toMatchObject({
      direction: 'out',
      author: 'manager',
      managerName: manager.manager.name,
      status: 'queued',
      heldAt: new Date(FUTURE + 70 * MINUTE).toISOString(),
    });
    expect(first.messages[2]).toEqual({
      id: edited,
      direction: 'in',
      author: 'customer',
      managerId: null,
      managerName: null,
      type: 'image',
      text: 'Хочу в Анталью',
      editHistory: [
        { text: 'Хочу в Турцию', replacedAt: new Date(FUTURE + 61 * MINUTE).toISOString() },
      ],
      editedAt: new Date(FUTURE + 61 * MINUTE).toISOString(),
      deletedAt: new Date(FUTURE + 62 * MINUTE).toISOString(),
      status: 'received',
      error: null,
      heldAt: null,
      deferredUntil: null,
      cancelReason: null,
      reaction: '👍',
      occurredAt: new Date(FUTURE + 60 * MINUTE).toISOString(),
      attachments: [
        {
          id: file!.id,
          mimeType: 'image/jpeg',
          fileName: null,
          size: 2048,
          duration: null,
          status: 'pending',
          extract: null,
        },
      ],
      replyTo: null,
    });
    expect(first.messages).toHaveLength(50);
    const second = MessagesResponseSchema.parse(
      (await call('GET', `/conversations/${id}/messages?before=${first.nextBefore}`)).json(),
    );
    expect(second.messages.map((entry) => entry.id)).toEqual(ids.slice(0, 4).reverse());
    expect(second.nextBefore).toBeNull();
  });

  it('shows what the AI read of a file — a transcript, a description, why there is none — to a manager', async () => {
    const { id } = await conversation(90);
    const voice = await message(id, 91, { type: 'audio', text: null });
    const photo = await message(id, 92, { type: 'image', text: null });
    const fetching = await message(id, 93, { type: 'image', text: null });
    const [heard, seen, waiting] = await db
      .insert(attachments)
      .values([
        {
          messageId: voice,
          position: 0,
          mimeType: 'audio/ogg; codecs=opus',
          status: 'stored',
          storageKey: 'whatsapp/2099/01/voice',
          extractStatus: 'done',
          extractedText: 'Хочу в Турцию',
          extractLanguage: 'ru',
          extractedAt: new Date(),
        },
        {
          messageId: photo,
          position: 0,
          mimeType: 'image/jpeg',
          status: 'stored',
          storageKey: 'whatsapp/2099/01/photo',
          extractStatus: 'skipped',
          extractError: 'series_limit',
          extractedAt: new Date(),
        },
        { messageId: fetching, position: 0, mimeType: 'image/jpeg', status: 'pending' },
      ])
      .returning({ id: attachments.id });

    const res = await call('GET', `/conversations/${id}/messages`);

    expect(res.statusCode).toBe(200);
    const page = MessagesResponseSchema.parse(res.json());
    const fileOf = (messageId: string) =>
      page.messages.find((entry) => entry.id === messageId)?.attachments[0];
    expect(fileOf(voice)).toMatchObject({
      id: heard!.id,
      extract: { status: 'done', text: 'Хочу в Турцию', error: null },
    });
    expect(fileOf(photo)).toMatchObject({
      id: seen!.id,
      extract: { status: 'skipped', text: null, error: 'series_limit' },
    });
    expect(fileOf(fetching)).toMatchObject({ id: waiting!.id, extract: null });
  });

  it('queues a reply of the manager: the conversation becomes theirs, the AI replies not sent are cancelled', async () => {
    const { id, phone } = await conversation(1);
    await message(id, 1);
    const aiReply = await message(id, 2, {
      direction: 'out',
      author: 'ai',
      status: 'queued',
      externalId: null,
    });
    await listNumbers([phone]);

    const res = await call('POST', `/conversations/${id}/messages`, {
      body: { text: '  Добрый день! Подберу тур.  ' },
    });

    expect(res.statusCode).toBe(201);
    const { messageId } = res.json<{ messageId: string }>();
    const [stored] = await db.select().from(messages).where(eq(messages.id, messageId));
    expect(stored).toMatchObject({
      direction: 'out',
      author: 'manager',
      managerId: manager.manager.id,
      text: 'Добрый день! Подберу тур.',
      status: 'queued',
    });
    const [cancelled] = await db.select().from(messages).where(eq(messages.id, aiReply));
    expect(cancelled!.status).toBe('cancelled');
    const [jobs] = (
      await db.execute<{ count: number }>(
        sql`SELECT count(*)::int AS count FROM pgboss.job WHERE name = 'message.send' AND data ->> 'messageId' = ${messageId}`,
      )
    ).rows;
    expect(jobs!.count).toBe(1);
    expect(
      ConversationSummarySchema.parse((await call('GET', `/conversations/${id}`)).json()),
    ).toMatchObject({ mode: 'human', assignedManager: { id: manager.manager.id } });
  });

  it('sends a reply to a customer another manager holds, and leaves the customer theirs (task 10, item 7)', async () => {
    const { id, phone, customerId } = await conversation(1, {
      assignedManagerId: other.manager.id,
    });
    await message(id, 1);
    await listNumbers([phone]);

    const res = await call('POST', `/conversations/${id}/messages`, {
      body: { text: 'Добрый день!' },
    });

    expect(res.statusCode).toBe(201);
    const [customer] = await db.select().from(customers).where(eq(customers.id, customerId));
    expect(customer!.managerId).toBe(other.manager.id);
    expect(
      ConversationSummarySchema.parse((await call('GET', `/conversations/${id}`)).json()),
    ).toMatchObject({ mode: 'human', assignedManager: { id: other.manager.id } });
  });

  it('refuses a reply to a contact not on the list, an empty or too long one, and one while WhatsApp is not configured', async () => {
    const { id, phone } = await conversation(1);

    const refused = await call('POST', `/conversations/${id}/messages`, {
      body: { text: 'Здравствуйте' },
    });
    expect(refused.statusCode).toBe(409);
    expect(refused.json()).toMatchObject({ code: 'CONVERSATION_NOT_LISTED' });

    await listNumbers([phone]);
    expect(
      (await call('POST', `/conversations/${id}/messages`, { body: { text: '   ' } })).statusCode,
    ).toBe(400);
    expect(
      (await call('POST', `/conversations/${id}/messages`, { body: { text: 'а'.repeat(4097) } }))
        .statusCode,
    ).toBe(400);
    expect(
      (await call('POST', `/conversations/${randomUUID()}/messages`, { body: { text: 'Да' } }))
        .statusCode,
    ).toBe(404);

    const bareManager = await signIn(bare, { role: 'manager' });
    const notConfigured = await call('POST', `/conversations/${id}/messages`, {
      on: bare,
      as: bareManager,
      body: { text: 'Здравствуйте' },
    });
    expect(notConfigured.statusCode).toBe(409);
    expect(notConfigured.json()).toMatchObject({ code: 'CONVERSATION_CHANNEL_NOT_CONFIGURED' });
    const sent = await db.select().from(messages).where(eq(messages.conversationId, id));
    expect(sent).toEqual([]);
  });

  it('sends a reply that quotes a message, shows the quote, and refuses one it cannot quote', async () => {
    const { id, phone } = await conversation(1);
    await listNumbers([phone]);
    const asked = await message(id, 1, { text: 'Есть тур в Анталью?' });
    const notSent = await message(id, 2, {
      direction: 'out',
      author: 'ai',
      status: 'queued',
      externalId: null,
    });

    const res = await call('POST', `/conversations/${id}/messages`, {
      body: { text: 'Да, есть', replyToId: asked.toUpperCase() },
    });
    const refused = await call('POST', `/conversations/${id}/messages`, {
      body: { text: 'Да, есть', replyToId: notSent },
    });

    expect(res.statusCode).toBe(201);
    const { messageId } = res.json<{ messageId: string }>();
    const [stored] = await db.select().from(messages).where(eq(messages.id, messageId));
    expect(stored!.replyToId).toBe(asked);
    expect(refused.statusCode).toBe(409);
    expect(refused.json()).toMatchObject({ code: 'REPLY_TARGET_NOT_FOUND' });
    const page = MessagesResponseSchema.parse(
      (await call('GET', `/conversations/${id}/messages`)).json(),
    );
    expect(page.messages.find((entry) => entry.id === messageId)?.replyTo).toEqual({
      id: asked,
      author: 'customer',
      type: 'text',
      text: 'Есть тур в Анталью?',
      deleted: false,
    });
  });

  it('takes a conversation, gives it back to the AI, closes it and marks it read, each time answering it as it is now', async () => {
    const { id } = await conversation(1, {
      unreadCount: 3,
      attention: 'late_message',
      attentionAt: new Date(),
    });
    const act = async (action: string) => {
      const res = await call('POST', `/conversations/${id}/${action}`);
      expect(res.statusCode).toBe(200);
      return ConversationSummarySchema.parse(res.json());
    };

    expect(await act('takeover')).toMatchObject({
      mode: 'human',
      assignedManager: { id: manager.manager.id },
      attention: null,
    });
    expect(await act('read')).toMatchObject({ unreadCount: 0 });
    // Who answers and who holds the customer are apart (stage 10, part 57; task 10, item 6).
    expect(await act('return-to-ai')).toMatchObject({
      mode: 'ai',
      assignedManager: { id: manager.manager.id },
    });
    expect(await act('close')).toMatchObject({ status: 'closed' });
    expect((await call('POST', `/conversations/${randomUUID()}/takeover`)).statusCode).toBe(404);
  });

  it('refuses an action sent from another site', async () => {
    const { id } = await conversation(1);

    const res = await app.inject({
      method: 'POST',
      url: `/api/conversations/${id}/takeover`,
      headers: { cookie: manager.cookie, origin: 'https://evil.example' },
    });

    expect(res.statusCode).toBe(403);
    const [row] = await db.select().from(conversations).where(eq(conversations.id, id));
    expect(row!.mode).toBe('ai');
  });
});
