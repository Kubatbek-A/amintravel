import { randomUUID } from 'node:crypto';
import { and, eq, inArray, ne, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { OutgoingMessages } from '../src/channels/outgoing-messages.js';
import { loadConfig } from '../src/config/config.js';
import { ContactPolicy } from '../src/conversations/contact-policy.js';
import { ConversationModes } from '../src/conversations/conversation-modes.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { conversations, customers, managers, messages } from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { settingsStub } from './support/worker-test-module.js';

/** A number of this file: tests of other files never list it. */
const numberOf = () => `9967${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const REPLY = 'Есть тур в Анталью на 7 ночей, 1 450 $';

describe('putting replies in the queue', () => {
  let pool: pg.Pool;
  let db: Db;
  let queue: QueueService;
  let managerId: string;
  const created = new Set<string>();

  const allowListOf = (numbers: string[]) =>
    new ContactPolicy(
      new SettingsService(
        { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: numbers }]) },
        { warn: () => undefined },
      ),
    );
  const outgoing = (numbers: string[]) =>
    new OutgoingMessages(pool, allowListOf(numbers), queue, settingsStub({ 'ai.enabled': true }));
  const modes = () => new ConversationModes(pool);

  /** A conversation the customer started, in `ai` mode. */
  const conversationWith = async (phone: string) => {
    const outcome = await new ConversationsStore(pool, allowListOf([phone])).recordInbound({
      channel: 'whatsapp',
      identities: [{ kind: 'phone', externalId: phone }],
      externalId: `test-outgoing-${randomUUID()}`,
      type: 'text',
      text: 'Здравствуйте',
      occurredAt: new Date('2026-10-09T08:00:00Z'),
    });
    if (outcome.outcome === 'refused') throw new Error('refused');
    created.add(outcome.customerId);
    return outcome.conversationId;
  };
  const aiReply = async (phone: string, conversationId: string) => {
    const outcome = await outgoing([phone]).queueReply({
      conversationId,
      author: 'ai',
      text: REPLY,
    });
    if (outcome.outcome !== 'queued') throw new Error(outcome.outcome);
    return outcome.messageId;
  };
  const messageOf = async (id: string) =>
    (await db.select().from(messages).where(eq(messages.id, id)))[0]!;
  const modeOf = async (id: string) =>
    (await db.select().from(conversations).where(eq(conversations.id, id)))[0]!.mode;
  const sendJobs = async (messageId: string) =>
    (
      await db.execute<{ data: unknown }>(
        sql`SELECT data FROM pgboss.job WHERE name = 'message.send' AND data ->> 'messageId' = ${messageId}`,
      )
    ).rows;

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
        username: `outgoing-${randomUUID().slice(0, 13)}`,
        name: 'Менеджер',
        passwordHash: 'scrypt$placeholder',
        role: 'manager',
      })
      .returning({ id: managers.id });
    managerId = manager!.id;
  });

  afterEach(async () => {
    if (created.size > 0) {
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
    }
  });

  afterAll(async () => {
    await db.delete(managers).where(eq(managers.id, managerId));
    await pool.end();
  });

  it('queues a reply with its job, without the channel id yet', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);

    const messageId = await aiReply(phone, conversationId);

    expect(await messageOf(messageId)).toMatchObject({
      direction: 'out',
      author: 'ai',
      status: 'queued',
      text: REPLY,
      externalId: null,
    });
    expect(await sendJobs(messageId)).toEqual([{ data: { messageId } }]);
  });

  it('queues no reply of the AI to a customer the AI does not answer, even when the conversation is still of the AI', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    const [row] = await db
      .select({ customerId: conversations.customerId })
      .from(conversations)
      .where(eq(conversations.id, conversationId));
    await db.update(customers).set({ aiOff: true }).where(eq(customers.id, row!.customerId));

    expect(
      await outgoing([phone]).queueReply({ conversationId, author: 'ai', text: REPLY }),
    ).toEqual({ outcome: 'not-ai' });
    expect(
      await db
        .select()
        .from(messages)
        .where(and(eq(messages.conversationId, conversationId), eq(messages.author, 'ai'))),
    ).toEqual([]);
  });

  it("queues nothing for a contact the allow-list does not have, a conversation that is not, or the AI in a manager's conversation", async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    await modes().takeOver(conversationId, managerId);

    expect(
      await outgoing([numberOf()]).queueReply({ conversationId, author: 'ai', text: REPLY }),
    ).toEqual({ outcome: 'refused' });
    expect(
      await outgoing([phone]).queueReply({
        conversationId: randomUUID(),
        author: 'ai',
        text: REPLY,
      }),
    ).toEqual({ outcome: 'missing' });
    expect(
      await outgoing([phone]).queueReply({ conversationId, author: 'ai', text: REPLY }),
    ).toEqual({ outcome: 'not-ai' });
    // The customer's message; taking the conversation wrote only a note of the system.
    expect(
      await db
        .select()
        .from(messages)
        .where(and(eq(messages.conversationId, conversationId), ne(messages.author, 'system'))),
    ).toHaveLength(1);
  });

  it("hands the conversation to the manager who replies, cancelling the AI's replies not sent yet", async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    const fromAi = await aiReply(phone, conversationId);

    const outcome = await outgoing([phone]).queueReply({
      conversationId,
      author: 'manager',
      managerId,
      text: 'Подберу варианты сам',
    });

    expect(outcome).toMatchObject({ outcome: 'queued' });
    expect(await modeOf(conversationId)).toBe('human');
    expect((await messageOf(fromAi)).status).toBe('cancelled');
  });
});
