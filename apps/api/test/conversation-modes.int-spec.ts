import { asc, eq, inArray } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { ContactPolicy } from '../src/conversations/contact-policy.js';
import { ConversationModes } from '../src/conversations/conversation-modes.js';
import {
  ConversationsStore,
  type InboundOutcome,
  type PhoneMessage,
} from '../src/conversations/conversations-store.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import {
  conversations,
  customers,
  managers,
  type MessageAuthor,
  type MessageStatus,
  messages,
} from '../src/db/schema.js';
import { SettingsService } from '../src/settings/settings.service.js';

/** A number of this run: tests of other files never list it. */
const numberOf = () => `9967${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const NIL = '00000000-0000-7000-8000-000000000000';

describe('who answers a conversation', () => {
  let pool: pg.Pool;
  let db: Db;
  let modes: ConversationModes;
  const created = new Set<string>();
  const managerIds: string[] = [];

  const storeListing = (numbers: string[]) =>
    new ConversationsStore(
      pool,
      new ContactPolicy(
        new SettingsService(
          { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: numbers }]) },
          { warn: () => undefined },
        ),
      ),
    );
  const stored = (outcome: InboundOutcome) => {
    if (outcome.outcome === 'refused') throw new Error('the message was refused');
    created.add(outcome.customerId);
    return outcome;
  };
  const conversationOf = async (id: string) =>
    (await db.select().from(conversations).where(eq(conversations.id, id)))[0]!;
  /** The holder of the customer of the conversation (stage 10, part 57). */
  const holderOf = async (id: string) =>
    (
      await db
        .select({ managerId: customers.managerId })
        .from(conversations)
        .innerJoin(customers, eq(customers.id, conversations.customerId))
        .where(eq(conversations.id, id))
    )[0]!.managerId;
  const newManager = async () => {
    const [row] = await db
      .insert(managers)
      .values({
        username: `modes-${crypto.randomUUID().slice(0, 13)}`,
        name: 'Aiperi',
        passwordHash: 'scrypt$placeholder',
        role: 'manager',
      })
      .returning({ id: managers.id });
    managerIds.push(row!.id);
    return row!.id;
  };
  /** A conversation of a new contact, with one message of the customer; returns its id. */
  const newConversation = async (phone = numberOf()) => {
    const outcome = stored(
      await storeListing([phone]).recordInbound({
        channel: 'whatsapp',
        identities: [{ kind: 'phone', externalId: phone }],
        externalId: `test-modes-${crypto.randomUUID()}`,
        type: 'text',
        text: 'Есть туры на 7 ночей?',
        occurredAt: new Date('2026-10-09T08:00:00Z'),
      }),
    );
    return outcome.conversationId;
  };
  /** An outgoing message of the conversation. */
  const reply = async (conversationId: string, author: MessageAuthor, status: MessageStatus) => {
    const [row] = await db
      .insert(messages)
      .values({
        conversationId,
        channel: 'whatsapp',
        direction: 'out',
        author,
        type: 'text',
        text: 'Ответ',
        status,
        occurredAt: new Date('2026-10-09T08:00:30Z'),
      })
      .returning({ id: messages.id });
    return row!.id;
  };
  const statusOf = async (id: string) =>
    (await db.select({ status: messages.status }).from(messages).where(eq(messages.id, id)))[0]!
      .status;

  beforeAll(() => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    modes = new ConversationModes(pool);
  });

  afterEach(async () => {
    if (created.size > 0) {
      await db.delete(conversations).where(inArray(conversations.customerId, [...created]));
      await db.delete(customers).where(inArray(customers.id, [...created]));
      created.clear();
    }
    if (managerIds.length > 0) {
      await db.delete(managers).where(inArray(managers.id, managerIds));
      managerIds.length = 0;
    }
  });

  afterAll(async () => {
    await pool.end();
  });

  describe('a manager taking it over', () => {
    it("hands it to the manager and cancels the AI's replies not sent yet, only those", async () => {
      const conversationId = await newConversation();
      const manager = await newManager();
      const queuedAi = await reply(conversationId, 'ai', 'queued');
      const sentAi = await reply(conversationId, 'ai', 'sent');
      const queuedManager = await reply(conversationId, 'manager', 'queued');

      expect(await modes.takeOver(conversationId, manager)).toEqual({
        outcome: 'changed',
        cancelled: 1,
      });

      expect(await conversationOf(conversationId)).toMatchObject({ mode: 'human' });
      expect(await holderOf(conversationId)).toBe(manager);
      expect(await statusOf(queuedAi)).toBe('cancelled');
      expect(await statusOf(sentAi)).toBe('sent');
      expect(await statusOf(queuedManager)).toBe('queued');
    });

    it('changes nothing the second time, and leaves the customer to the first when another takes it', async () => {
      const conversationId = await newConversation();
      const first = await newManager();
      const second = await newManager();
      await modes.takeOver(conversationId, first);

      expect(await modes.takeOver(conversationId, first)).toEqual({
        outcome: 'unchanged',
        cancelled: 0,
      });
      expect(await modes.takeOver(conversationId, second)).toEqual({
        outcome: 'unchanged',
        cancelled: 0,
      });
      expect(await holderOf(conversationId)).toBe(first);
    });

    it('applies two managers taking it at once one after the other', async () => {
      const conversationId = await newConversation();
      const [first, second] = [await newManager(), await newManager()];

      const results = await Promise.all([
        modes.takeOver(conversationId, first),
        modes.takeOver(conversationId, second),
      ]);

      // The first takes the customer; the second finds them held (stage 10, part 57).
      expect(results.map((result) => result.outcome).sort()).toEqual(['changed', 'unchanged']);
      const winner = results[0].outcome === 'changed' ? first : second;
      expect(await holderOf(conversationId)).toBe(winner);
    });
  });

  it('returns it to the AI, the customer staying with the manager (task 10, item 6)', async () => {
    const conversationId = await newConversation();
    const manager = await newManager();
    await modes.takeOver(conversationId, manager);

    expect(await modes.returnToAi(conversationId)).toBe('changed');
    expect(await modes.returnToAi(conversationId)).toBe('unchanged');
    expect(await conversationOf(conversationId)).toMatchObject({ mode: 'ai' });
    expect(await holderOf(conversationId)).toBe(manager);
  });

  it('forgets the failures of the AI in a row when it gets the conversation back', async () => {
    const conversationId = await newConversation();
    await modes.takeOver(conversationId, await newManager());
    await db
      .update(conversations)
      .set({ aiFailures: 1 })
      .where(eq(conversations.id, conversationId));

    expect(await modes.returnToAi(conversationId)).toBe('changed');
    expect(await conversationOf(conversationId)).toMatchObject({ mode: 'ai', aiFailures: 0 });
  });

  it('closes it as read, and marks it read', async () => {
    const conversationId = await newConversation();

    expect(await modes.markRead(conversationId)).toBe('changed');
    expect((await conversationOf(conversationId)).unreadCount).toBe(0);
    await db
      .update(conversations)
      .set({ unreadCount: 3 })
      .where(eq(conversations.id, conversationId));
    expect(await modes.close(conversationId)).toBe('changed');
    expect(await modes.close(conversationId)).toBe('unchanged');
    expect(await conversationOf(conversationId)).toMatchObject({
      status: 'closed',
      unreadCount: 0,
    });
  });

  it("cancels the AI's replies not sent yet when it closes, its last before a manager too", async () => {
    const conversationId = await newConversation();
    const queuedAi = await reply(conversationId, 'ai', 'queued');
    const finalAi = await reply(conversationId, 'ai', 'queued');
    await db.update(messages).set({ handoffFinal: true }).where(eq(messages.id, finalAi));
    const queuedManager = await reply(conversationId, 'manager', 'queued');

    expect(await modes.close(conversationId)).toBe('changed');

    expect(await statusOf(queuedAi)).toBe('cancelled');
    expect(await statusOf(finalAi)).toBe('cancelled');
    expect(await statusOf(queuedManager)).toBe('queued');
  });

  it('says when there is no such conversation', async () => {
    expect(await modes.takeOver(NIL, NIL)).toEqual({ outcome: 'missing', cancelled: 0 });
    expect(await modes.returnToAi(NIL)).toBe('missing');
    expect(await modes.close(NIL)).toBe('missing');
    expect(await modes.markRead(NIL)).toBe('missing');
  });

  describe('a message a manager wrote from the phone', () => {
    const fromPhone = (phone: string, overrides: Partial<PhoneMessage> = {}): PhoneMessage => ({
      channel: 'whatsapp',
      identities: [{ kind: 'phone', externalId: phone }],
      externalId: `test-modes-${crypto.randomUUID()}`,
      type: 'text',
      text: 'Добрый день, это менеджер',
      occurredAt: new Date('2026-10-09T08:10:00Z'),
      ...overrides,
    });

    it("is stored as sent by a manager, hands the conversation to the manager and cancels the AI's reply", async () => {
      const phone = numberOf();
      const conversationId = await newConversation(phone);
      const queuedAi = await reply(conversationId, 'ai', 'queued');
      const message = fromPhone(phone);

      const outcome = stored(await storeListing([phone]).recordFromPhone(message));

      expect(outcome).toMatchObject({ outcome: 'created', conversationId });
      expect(
        (await db.select().from(messages).where(eq(messages.id, outcome.messageId)))[0],
      ).toMatchObject({
        direction: 'out',
        author: 'manager',
        managerId: null,
        status: 'sent',
        text: message.text,
      });
      expect(await conversationOf(conversationId)).toMatchObject({
        mode: 'human',
        lastMessageAt: message.occurredAt,
        lastCustomerMessageAt: new Date('2026-10-09T08:00:00Z'),
        unreadCount: 1,
      });
      expect(await statusOf(queuedAi)).toBe('cancelled');
    });

    it("starts a manager's conversation when the phone writes first", async () => {
      const phone = numberOf();

      const outcome = stored(await storeListing([phone]).recordFromPhone(fromPhone(phone)));

      expect(await conversationOf(outcome.conversationId)).toMatchObject({
        mode: 'human',
        preexisting: false,
        unreadCount: 0,
        lastCustomerMessageAt: null,
      });
    });

    it('takes away the mark for a manager, as an answer from the panel does (stage 10, part 103)', async () => {
      const phone = numberOf();
      const conversationId = await newConversation(phone);
      await db
        .update(conversations)
        .set({ attention: 'ai_failed', attentionAt: new Date('2026-10-09T08:05:00Z') })
        .where(eq(conversations.id, conversationId));

      stored(await storeListing([phone]).recordFromPhone(fromPhone(phone)));

      expect(await conversationOf(conversationId)).toMatchObject({
        mode: 'human',
        attention: null,
        attentionAt: null,
      });
    });

    it('leaves the customer in the archive: only their own message takes them out (stage 10, part 103)', async () => {
      const phone = numberOf();
      const conversationId = await newConversation(phone);
      const { customerId } = await conversationOf(conversationId);
      const archivedAt = async () =>
        (
          await db
            .select({ at: customers.archivedAt })
            .from(customers)
            .where(eq(customers.id, customerId))
        )[0]!.at;
      await db
        .update(customers)
        .set({ archivedAt: new Date() })
        .where(eq(customers.id, customerId));

      stored(await storeListing([phone]).recordFromPhone(fromPhone(phone)));
      expect(await archivedAt()).not.toBeNull();

      stored(
        await storeListing([phone]).recordInbound({
          channel: 'whatsapp',
          identities: [{ kind: 'phone', externalId: phone }],
          externalId: `test-modes-${crypto.randomUUID()}`,
          type: 'text',
          text: 'А есть ещё варианты?',
          occurredAt: new Date('2026-10-09T08:20:00Z'),
        }),
      );
      expect(await archivedAt()).toBeNull();
    });

    it('is stored once, and refused for a contact the allow-list does not have', async () => {
      const phone = numberOf();
      const store = storeListing([phone]);
      const message = fromPhone(phone);

      const first = stored(await store.recordFromPhone(message));
      expect(await store.recordFromPhone(message)).toEqual({ ...first, outcome: 'duplicate' });
      const stranger = numberOf();
      expect(await storeListing([]).recordFromPhone(fromPhone(stranger))).toEqual({
        outcome: 'refused',
      });
      expect(
        await db.select({ id: customers.id }).from(customers).where(eq(customers.phone, stranger)),
      ).toEqual([]);
      expect(
        await db
          .select({ id: messages.id })
          .from(messages)
          .where(eq(messages.conversationId, first.conversationId))
          .orderBy(asc(messages.occurredAt)),
      ).toHaveLength(1);
    });
  });
});
