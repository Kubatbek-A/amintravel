import { randomUUID } from 'node:crypto';
import { eq, inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { OutgoingMessages } from '../src/channels/outgoing-messages.js';
import { loadConfig } from '../src/config/config.js';
import { ContactAllowList } from '../src/conversations/contact-allow-list.js';
import { ConversationModes } from '../src/conversations/conversation-modes.js';
import {
  ConversationsStore,
  type InboundMessage,
  type InboundOutcome,
} from '../src/conversations/conversations-store.js';
import { MessageChanges } from '../src/conversations/message-changes.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { conversations, customers, managers, messages } from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { settingsStub } from './support/worker-test-module.js';

/** A number of this file: tests of other files never list it. */
const numberOf = () => `9967${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const idOf = () => `3EB0${randomUUID().replaceAll('-', '').slice(0, 16).toUpperCase()}`;

/**
 * What the reconcile of part 5 needs of the conversations layer: an old message from the phone does
 * not take a conversation back from the AI, a repeat is told without a lock, a late message of the
 * customer waits for a manager, and a reaction taken back in its own second is kept.
 */
describe('conversations under the reconcile (stage 3, part 5)', () => {
  let pool: pg.Pool;
  let db: Db;
  let queue: QueueService;
  let managerId: string;
  const created = new Set<string>();

  const allowList = (numbers: string[]) =>
    new ContactAllowList(
      new SettingsService(
        { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: numbers }]) },
        { warn: () => undefined },
      ),
    );
  const store = (phone: string) => new ConversationsStore(pool, allowList([phone]));
  const stored = (outcome: InboundOutcome) => {
    if (outcome.outcome === 'refused') throw new Error('the message was refused');
    created.add(outcome.customerId);
    return outcome;
  };
  const message = (phone: string, overrides: Partial<InboundMessage> = {}): InboundMessage => ({
    channel: 'whatsapp',
    identities: [{ kind: 'phone', externalId: phone }],
    externalId: idOf(),
    type: 'text',
    text: 'Есть туры на 7 ночей?',
    occurredAt: new Date('2026-10-10T08:00:00Z'),
    ...overrides,
  });
  const conversationOf = async (id: string) =>
    (await db.select().from(conversations).where(eq(conversations.id, id)))[0]!;
  const aiReply = (phone: string, conversationId: string) =>
    new OutgoingMessages(
      pool,
      allowList([phone]),
      queue,
      settingsStub({ 'ai.enabled': true }),
    ).queueReply({
      conversationId,
      author: 'ai',
      text: 'Есть, на 7 и на 10 ночей',
    });

  beforeAll(async () => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    queue = new QueueService(createBoss({ pool, role: 'web' }));
    const [manager] = await db
      .insert(managers)
      .values({
        email: `attention-${randomUUID()}@example.test`,
        name: 'Менеджер',
        passwordHash: 'scrypt$placeholder',
        role: 'manager',
      })
      .returning({ id: managers.id });
    managerId = manager!.id;
  });

  afterEach(async () => {
    if (created.size === 0) return;
    const ids = (
      await db
        .select({ id: messages.id })
        .from(messages)
        .innerJoin(conversations, eq(conversations.id, messages.conversationId))
        .where(inArray(conversations.customerId, [...created]))
    ).map((row) => row.id);
    if (ids.length > 0) {
      await db.execute(
        sql`DELETE FROM pgboss.job WHERE name = 'message.send' AND data ->> 'messageId' IN ${ids}`,
      );
    }
    await db.delete(conversations).where(inArray(conversations.customerId, [...created]));
    await db.delete(customers).where(inArray(customers.id, [...created]));
    created.clear();
  });

  afterAll(async () => {
    await db.delete(managers).where(eq(managers.id, managerId));
    await pool.end();
  });

  describe('a message from the phone', () => {
    it('leaves the AI its conversation when it is older than the return to the AI', async () => {
      const phone = numberOf();
      const { conversationId } = stored(await store(phone).recordInbound(message(phone)));
      const modes = new ConversationModes(pool);
      await modes.takeOver(conversationId, managerId);
      await modes.returnToAi(conversationId);
      const returnedAt = (await conversationOf(conversationId)).modeChangedAt!;
      const reply = await aiReply(phone, conversationId);

      const old = stored(
        await store(phone).recordFromPhone(
          message(phone, { occurredAt: new Date(returnedAt.getTime() - 60_000) }),
        ),
      );

      expect(old.outcome).toBe('created');
      expect(await conversationOf(conversationId)).toMatchObject({
        mode: 'ai',
        modeChangedAt: returnedAt,
      });
      const [queued] = await db
        .select({ status: messages.status })
        .from(messages)
        .where(eq(messages.id, reply.outcome === 'queued' ? reply.messageId : ''));
      expect(queued?.status).toBe('queued');
    });

    it('takes the conversation for the manager when it is newer, and cancels the AI replies', async () => {
      const phone = numberOf();
      const { conversationId } = stored(await store(phone).recordInbound(message(phone)));
      const reply = await aiReply(phone, conversationId);
      const at = new Date(Date.now() + 1_000);

      stored(await store(phone).recordFromPhone(message(phone, { occurredAt: at })));

      expect(await conversationOf(conversationId)).toMatchObject({
        mode: 'human',
        modeChangedAt: at,
      });
      const [cancelled] = await db
        .select({ status: messages.status })
        .from(messages)
        .where(eq(messages.id, reply.outcome === 'queued' ? reply.messageId : ''));
      expect(cancelled?.status).toBe('cancelled');
    });
  });

  it('records when a manager changed the mode, and not when an action changed nothing', async () => {
    const phone = numberOf();
    const { conversationId } = stored(await store(phone).recordInbound(message(phone)));
    const modes = new ConversationModes(pool);
    expect((await conversationOf(conversationId)).modeChangedAt).toBeNull();

    await modes.takeOver(conversationId, managerId);
    const taken = (await conversationOf(conversationId)).modeChangedAt;
    expect(taken).toBeInstanceOf(Date);
    await modes.markRead(conversationId);
    await modes.takeOver(conversationId, managerId);

    expect((await conversationOf(conversationId)).modeChangedAt).toEqual(taken);
  });

  it('tells a repeat without waiting for the lock of its conversation', async () => {
    const phone = numberOf();
    const first = message(phone);
    const { conversationId, messageId } = stored(await store(phone).recordInbound(first));
    const holder = await pool.connect();
    try {
      await holder.query('BEGIN');
      await holder.query('SELECT id FROM conversations WHERE id = $1 FOR UPDATE', [conversationId]);

      const repeat = await Promise.race([
        store(phone).recordInbound(first),
        new Promise<'blocked'>((resolve) => setTimeout(() => resolve('blocked'), 2_000)),
      ]);

      expect(repeat).toMatchObject({ outcome: 'duplicate', conversationId, messageId });
    } finally {
      await holder.query('ROLLBACK');
      holder.release();
    }
  });

  it('refuses a repeat of a contact the allow-list no longer has before telling it is one', async () => {
    const phone = numberOf();
    const first = message(phone);
    stored(await store(phone).recordInbound(first));

    expect(await new ConversationsStore(pool, allowList([])).recordInbound(first)).toEqual({
      outcome: 'refused',
    });
  });

  describe('a message that came too late for the AI', () => {
    it('marks a conversation the AI answers for a manager, and the AI answers it no more', async () => {
      const phone = numberOf();
      const { conversationId } = stored(
        await store(phone).recordInbound(message(phone, { late: true })),
      );

      const conversation = await conversationOf(conversationId);
      expect(conversation.attention).toBe('late_message');
      expect(conversation.attentionAt).toBeInstanceOf(Date);
      expect(await aiReply(phone, conversationId)).toEqual({ outcome: 'late' });
    });

    it('leaves a conversation a manager answers as it is', async () => {
      const phone = numberOf();
      const { conversationId } = stored(
        await store(phone).recordInbound(message(phone, { preexisting: true, late: true })),
      );

      expect(await conversationOf(conversationId)).toMatchObject({
        mode: 'human',
        attention: null,
      });
    });

    it('keeps the first time a conversation began to wait', async () => {
      const phone = numberOf();
      const { conversationId } = stored(
        await store(phone).recordInbound(message(phone, { late: true })),
      );
      const since = (await conversationOf(conversationId)).attentionAt;

      stored(await store(phone).recordInbound(message(phone, { late: true })));

      expect((await conversationOf(conversationId)).attentionAt).toEqual(since);
    });

    it.each(['takes it', 'gives it back to the AI', 'closes it'] as const)(
      'no longer waits once a manager %s',
      async (action) => {
        const phone = numberOf();
        const { conversationId } = stored(
          await store(phone).recordInbound(message(phone, { late: true })),
        );
        const modes = new ConversationModes(pool);

        if (action === 'takes it') await modes.takeOver(conversationId, managerId);
        else if (action === 'closes it') await modes.close(conversationId);
        else await modes.returnToAi(conversationId);

        expect(await conversationOf(conversationId)).toMatchObject({
          attention: null,
          attentionAt: null,
        });
      },
    );

    it('no longer waits once a manager answers from the panel, and stays as it is when only read', async () => {
      const phone = numberOf();
      const { conversationId } = stored(
        await store(phone).recordInbound(message(phone, { late: true })),
      );
      await new ConversationModes(pool).markRead(conversationId);
      expect((await conversationOf(conversationId)).attention).toBe('late_message');

      const answer = await new OutgoingMessages(
        pool,
        allowList([phone]),
        queue,
        settingsStub({ 'ai.enabled': true }),
      ).queueReply({
        conversationId,
        author: 'manager',
        managerId,
        text: 'Добрый день! Сейчас подберу',
      });

      expect(answer.outcome).toBe('queued');
      expect(await conversationOf(conversationId)).toMatchObject({
        mode: 'human',
        attention: null,
      });
      expect((await conversationOf(conversationId)).modeChangedAt).toBeInstanceOf(Date);
    });
  });

  it('keeps a reaction taken back in the instant it was given', async () => {
    const phone = numberOf();
    const { messageId } = stored(await store(phone).recordInbound(message(phone)));
    const [row] = await db
      .select({ externalId: messages.externalId })
      .from(messages)
      .where(eq(messages.id, messageId));
    const ref = { channel: 'whatsapp' as const, externalId: row!.externalId! };
    const changes = new MessageChanges(db, pool, allowList([phone]));
    const at = new Date('2026-10-10T08:01:00Z');

    expect(await changes.recordReaction(ref, '👍', at)).toBe('updated');
    expect(await changes.recordReaction(ref, null, at)).toBe('updated');
    expect(await changes.recordReaction(ref, null, at)).toBe('unchanged');

    const [after] = await db
      .select({ reaction: messages.reaction })
      .from(messages)
      .where(eq(messages.id, messageId));
    expect(after?.reaction).toBeNull();
  });
});
