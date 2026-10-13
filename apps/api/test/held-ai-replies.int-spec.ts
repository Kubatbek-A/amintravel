import { randomUUID } from 'node:crypto';
import { eq, inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { ChannelWatch } from '../src/channels/channel-watch.js';
import { OutgoingMessages } from '../src/channels/outgoing-messages.js';
import { loadConfig } from '../src/config/config.js';
import { ContactAllowList } from '../src/conversations/contact-allow-list.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { conversations, customers, managers, messages } from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { MESSAGE_SEND_QUEUE } from '../src/queue/queues.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { settingsStub } from './support/worker-test-module.js';

/** A number of this file: tests of other files never list it. */
const numberOf = () => `9959${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const MINUTE = 60_000;

/**
 * The replies held while the channel could not take them (stage 3, part 5), given back when it can
 * again: an AI reply held longer than `whatsapp.maxReplyAgeMinutes` is not sent so late (stage 4,
 * part 4) — it is cancelled and its conversation waits for a manager.
 */
describe('the held replies of the AI when the channel is back', () => {
  let pool: pg.Pool;
  let db: Db;
  let queue: QueueService;
  let watch: ChannelWatch;
  let managerId: string;
  const created = new Set<string>();

  const allowList = (numbers: string[]) =>
    new ContactAllowList(
      new SettingsService(
        { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: numbers }]) },
        { warn: () => undefined },
      ),
    );
  /** A conversation of the AI with a reply of `author` held since `minutesAgo` minutes ago. */
  const heldReply = async (author: 'ai' | 'manager', minutesAgo: number) => {
    const phone = numberOf();
    const stored = await new ConversationsStore(pool, allowList([phone])).recordInbound({
      channel: 'whatsapp',
      identities: [{ kind: 'phone', externalId: phone }],
      externalId: `test-held-ai-${randomUUID()}`,
      type: 'text',
      text: 'Здравствуйте',
      occurredAt: new Date(Date.now() - minutesAgo * MINUTE - MINUTE),
    });
    if (stored.outcome === 'refused') throw new Error('refused');
    created.add(stored.customerId);
    const outcome = await new OutgoingMessages(
      pool,
      allowList([phone]),
      queue,
      settingsStub({ 'ai.enabled': true }),
    ).queueReply(
      author === 'ai'
        ? { conversationId: stored.conversationId, author, text: 'Есть тур в Анталью' }
        : { conversationId: stored.conversationId, author, managerId, text: 'Здравствуйте!' },
    );
    if (outcome.outcome !== 'queued') throw new Error(outcome.outcome);
    const at = new Date(Date.now() - minutesAgo * MINUTE);
    await db
      .update(messages)
      .set({ heldAt: at, createdAt: at })
      .where(eq(messages.id, outcome.messageId));
    if (author === 'manager') {
      // A manager's reply took the conversation; for this test it is still the AI's.
      await db
        .update(conversations)
        .set({ mode: 'ai' })
        .where(eq(conversations.id, stored.conversationId));
    }
    return { conversationId: stored.conversationId, messageId: outcome.messageId };
  };
  const messageOf = async (id: string) =>
    (await db.select().from(messages).where(eq(messages.id, id)))[0]!;
  const conversationOf = async (id: string) =>
    (await db.select().from(conversations).where(eq(conversations.id, id)))[0]!;

  beforeAll(async () => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    queue = new QueueService(createBoss({ pool, role: 'web' }));
    watch = new ChannelWatch(db, queue);
    const [manager] = await db
      .insert(managers)
      .values({
        email: `held-ai-${randomUUID()}@example.test`,
        name: 'Айпери',
        passwordHash: 'scrypt$placeholder',
        role: 'manager',
      })
      .returning({ id: managers.id });
    managerId = manager!.id;
  });

  afterEach(async () => {
    if (created.size === 0) return;
    await db.execute(
      sql`DELETE FROM pgboss.job WHERE name = ${MESSAGE_SEND_QUEUE} AND data ->> 'messageId' IN (SELECT m.id::text FROM messages m JOIN conversations c ON c.id = m.conversation_id WHERE c.customer_id IN ${[...created]})`,
    );
    await db.delete(conversations).where(inArray(conversations.customerId, [...created]));
    await db.delete(customers).where(inArray(customers.id, [...created]));
    created.clear();
  });

  afterAll(async () => {
    await db.delete(managers).where(eq(managers.id, managerId));
    await pool.end();
  });

  it('cancels an AI reply held longer than the AI may answer, and the conversation waits for a manager', async () => {
    const old = await heldReply('ai', 31);

    await watch.releaseHeld('whatsapp', false, 30);

    expect(await messageOf(old.messageId)).toMatchObject({ status: 'cancelled', heldAt: null });
    expect(await conversationOf(old.conversationId)).toMatchObject({ attention: 'late_message' });
  });

  it("gives back a fresh AI reply and a manager's reply however old", async () => {
    const fresh = await heldReply('ai', 5);
    const manager = await heldReply('manager', 31);

    await watch.releaseHeld('whatsapp', false, 30);

    for (const { messageId, conversationId } of [fresh, manager]) {
      expect(await messageOf(messageId)).toMatchObject({ status: 'queued', heldAt: null });
      expect(await conversationOf(conversationId)).toMatchObject({ attention: null });
    }
  });

  it('gives back every held reply when no limit is given, as before', async () => {
    const old = await heldReply('ai', 31);

    await watch.releaseHeld('whatsapp', false);

    expect(await messageOf(old.messageId)).toMatchObject({ status: 'queued', heldAt: null });
  });
});
