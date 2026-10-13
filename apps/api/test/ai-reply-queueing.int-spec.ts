import { randomUUID } from 'node:crypto';
import { eq, inArray, sql } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { MessageSender } from '../src/channels/message-sender.js';
import { OutgoingMessages } from '../src/channels/outgoing-messages.js';
import type { SendPace } from '../src/channels/send-pace.js';
import { loadConfig } from '../src/config/config.js';
import { ContactAllowList } from '../src/conversations/contact-allow-list.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { conversations, customers, messages } from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { MESSAGE_SEND_QUEUE } from '../src/queue/queues.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { TestChannel } from './support/test-channel.js';
import { settingsStub } from './support/worker-test-module.js';

/** A number of this file: tests of other files never list it. */
const numberOf = () => `9962${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const REPLY = 'Подобрал три варианта в Анталье';
/** Four seconds of typing for any reply, nothing at random; no other limit. */
const PACE: SendPace = {
  perMinute: 1_000,
  perContactHour: 1_000,
  gapMs: 0,
  gapJitterMs: 0,
  typing: { minMs: 4_000, perCharMs: 0, maxMs: 4_000, jitterMs: 0 },
};

/**
 * The AI's reply as the turn queues it (stage 4, part 4): not to a closed conversation, not when
 * the customer wrote again meanwhile, and typed only for what is left of the typing time.
 */
describe('the queueing of an AI reply', () => {
  let pool: pg.Pool;
  let db: Db;
  let queue: QueueService;
  let channel: TestChannel;
  const created = new Set<string>();
  const logger = { info: () => undefined, warn: () => undefined } as unknown as PinoLogger;

  const allowListOf = (numbers: string[]) =>
    new ContactAllowList(
      new SettingsService(
        { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: numbers }]) },
        { warn: () => undefined },
      ),
    );
  const outgoing = (phone: string) =>
    new OutgoingMessages(pool, allowListOf([phone]), queue, settingsStub({ 'ai.enabled': true }));
  const sender = (phone: string) =>
    new MessageSender(db, pool, [channel], allowListOf([phone]), queue, PACE, logger);
  /** The customer writes `text` at `at`; the ids of their conversation and message. */
  const write = async (phone: string, text: string, at = new Date()) => {
    const outcome = await new ConversationsStore(pool, allowListOf([phone])).recordInbound({
      channel: 'whatsapp',
      identities: [{ kind: 'phone', externalId: phone }],
      externalId: `test-ai-queueing-${randomUUID()}`,
      type: 'text',
      text,
      occurredAt: at,
    });
    if (outcome.outcome === 'refused') throw new Error('refused');
    created.add(outcome.customerId);
    return { conversationId: outcome.conversationId, messageId: outcome.messageId };
  };
  const aiMessagesOf = async (conversationId: string) =>
    db
      .select({ id: messages.id, status: messages.status, typingUntil: messages.typingUntil })
      .from(messages)
      .where(sql`${messages.conversationId} = ${conversationId} and ${messages.author} = 'ai'`);
  const queued = (outcome: Awaited<ReturnType<OutgoingMessages['queueReply']>>) => {
    if (outcome.outcome !== 'queued') throw new Error(outcome.outcome);
    return outcome.messageId;
  };

  beforeAll(() => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    queue = new QueueService(createBoss({ pool, role: 'web' }));
  });

  beforeEach(() => {
    channel = new TestChannel();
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
    await pool.end();
  });

  it('refuses an AI reply to a closed conversation and writes nothing', async () => {
    const phone = numberOf();
    const { conversationId } = await write(phone, 'Здравствуйте');
    await db
      .update(conversations)
      .set({ status: 'closed' })
      .where(eq(conversations.id, conversationId));

    const outcome = await outgoing(phone).queueReply({ conversationId, author: 'ai', text: REPLY });

    expect(outcome).toEqual({ outcome: 'closed' });
    expect(await aiMessagesOf(conversationId)).toEqual([]);
  });

  it('gives an AI reply up while the AI is switched off, but lets its handoff go', async () => {
    const phone = numberOf();
    const { conversationId } = await write(phone, 'Нужен тур');
    const off = new OutgoingMessages(
      pool,
      allowListOf([phone]),
      queue,
      settingsStub({ 'ai.enabled': false }),
    );

    expect(await off.queueReply({ conversationId, author: 'ai', text: REPLY })).toEqual({
      outcome: 'disabled',
    });
    expect(await aiMessagesOf(conversationId)).toEqual([]);

    const handed = await off.queueReply({
      conversationId,
      author: 'ai',
      text: REPLY,
      handoff: { reason: 'asked', topic: 'customer_asked', summary: 'Вопрос о визе' },
    });
    expect(handed.outcome).toBe('queued');
  });

  it("hands the AI's earlier replies not sent yet over with its last one: they go in human too", async () => {
    const phone = numberOf();
    const { conversationId } = await write(phone, 'Беру первый');
    const earlier = queued(
      await outgoing(phone).queueReply({ conversationId, author: 'ai', text: REPLY }),
    );

    const last = queued(
      await outgoing(phone).queueReply({
        conversationId,
        author: 'ai',
        text: REPLY,
        handoff: { reason: 'asked', topic: 'customer_asked', summary: 'Вопрос о визе' },
      }),
    );

    const rows = await db
      .select({ id: messages.id, handoffFinal: messages.handoffFinal })
      .from(messages)
      .where(inArray(messages.id, [earlier, last]));
    expect(rows.every((row) => row.handoffFinal)).toBe(true);
  });

  it("queues an AI reply to the customer's latest message", async () => {
    const phone = numberOf();
    const { conversationId, messageId } = await write(phone, 'Нужен тур в Анталью');

    const outcome = await outgoing(phone).queueReply(
      { conversationId, author: 'ai', text: REPLY },
      { answers: messageId },
    );

    expect(outcome.outcome).toBe('queued');
  });

  it('gives an AI reply up when the customer wrote again meanwhile, and writes nothing', async () => {
    const phone = numberOf();
    const first = await write(phone, 'Нужен тур в Анталью', new Date(Date.now() - 2_000));
    await write(phone, 'Или в Кемер');

    const outcome = await outgoing(phone).queueReply(
      { conversationId: first.conversationId, author: 'ai', text: REPLY },
      { answers: first.messageId },
    );

    expect(outcome).toEqual({ outcome: 'superseded' });
    expect(await aiMessagesOf(first.conversationId)).toEqual([]);
  });

  it('answers past a message the customer deleted, as the turn reads them', async () => {
    const phone = numberOf();
    const first = await write(phone, 'Нужен тур в Анталью', new Date(Date.now() - 2_000));
    const deleted = await write(phone, 'ой, не то');
    await db
      .update(messages)
      .set({ deletedAt: new Date() })
      .where(eq(messages.id, deleted.messageId));

    const outcome = await outgoing(phone).queueReply(
      { conversationId: first.conversationId, author: 'ai', text: REPLY },
      { answers: first.messageId },
    );

    expect(outcome.outcome).toBe('queued');
  });

  it('puts the start of the turn in the job of the reply', async () => {
    const phone = numberOf();
    const { conversationId } = await write(phone, 'Здравствуйте');
    const since = new Date(Date.now() - 3_000);

    const messageId = queued(
      await outgoing(phone).queueReply(
        { conversationId, author: 'ai', text: REPLY },
        { typingSince: since },
      ),
    );

    const { rows } = await pool.query<{ data: Record<string, unknown> }>(
      `SELECT data FROM pgboss.job WHERE name = $1 AND data ->> 'messageId' = $2`,
      [MESSAGE_SEND_QUEUE, messageId],
    );
    expect(rows).toEqual([{ data: { messageId, typingSince: since.toISOString() } }]);
  });

  it('sends at once, without typing again, when the turn showed typing longer than the reply needs', async () => {
    const phone = numberOf();
    const { conversationId } = await write(phone, 'Здравствуйте');
    const since = new Date(Date.now() - 10_000);
    const messageId = queued(
      await outgoing(phone).queueReply(
        { conversationId, author: 'ai', text: REPLY },
        { typingSince: since },
      ),
    );

    await sender(phone).send(messageId, false, false, since);

    expect((await aiMessagesOf(conversationId))[0]).toMatchObject({ status: 'sent' });
    expect(channel.prepared).toEqual([]);
    expect(channel.sent.map((message) => message.messageId)).toEqual([messageId]);
  });

  it('types only what is left when the turn was shorter than the typing time', async () => {
    const phone = numberOf();
    const { conversationId } = await write(phone, 'Здравствуйте');
    const since = new Date(Date.now() - 1_000);
    const messageId = queued(
      await outgoing(phone).queueReply(
        { conversationId, author: 'ai', text: REPLY },
        { typingSince: since },
      ),
    );
    const before = Date.now();

    await sender(phone).send(messageId, false, false, since);

    const [reply] = await aiMessagesOf(conversationId);
    expect(reply!.status).toBe('queued');
    const left = reply!.typingUntil!.getTime() - before;
    expect(left).toBeGreaterThan(2_000);
    expect(left).toBeLessThanOrEqual(3_100);
    expect(channel.prepared.map((message) => message.messageId)).toEqual([messageId]);
  });

  it('types the whole time for a reply whose job does not say when typing began', async () => {
    const phone = numberOf();
    const { conversationId } = await write(phone, 'Здравствуйте');
    const messageId = queued(
      await outgoing(phone).queueReply({ conversationId, author: 'ai', text: REPLY }),
    );
    const before = Date.now();

    await sender(phone).send(messageId, false);

    const [reply] = await aiMessagesOf(conversationId);
    const left = reply!.typingUntil!.getTime() - before;
    expect(left).toBeGreaterThan(3_500);
    expect(left).toBeLessThanOrEqual(4_500);
  });
});
