import { randomUUID } from 'node:crypto';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { AiRunLog } from '../src/ai/ai-run-log.js';
import { AiTurns, type TakeConditions } from '../src/ai/ai-turns.js';
import { OutgoingMessages } from '../src/channels/outgoing-messages.js';
import { loadConfig } from '../src/config/config.js';
import { AiTurnSchedule } from '../src/conversations/ai-turn-schedule.js';
import { ContactPolicy } from '../src/conversations/contact-policy.js';
import { ConversationModes } from '../src/conversations/conversation-modes.js';
import {
  ConversationsStore,
  type InboundMessage,
} from '../src/conversations/conversations-store.js';
import { noteText } from '../src/conversations/system-notes.js';
import { NotCustomers } from '../src/customers/not-customers.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { aiTurns, conversations, customers, managers, messages } from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { AI_REPLY_QUEUE } from '../src/queue/queues.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { settingsStub } from './support/worker-test-module.js';

/** A number of this file: tests of other files never list it. */
const numberOf = () => `99696${String(Math.floor(Math.random() * 1e7)).padStart(7, '0')}`;
const CONDITIONS: TakeConditions = {
  enabled: true,
  keyed: true,
  dailyBudgetUsd: 100,
  maxReplyAgeMinutes: 30,
};
const FOUND = noteText({ reason: 'not_customer', managerId: null }, null);

/**
 * The bot and a contact marked «Не клиент» (stage 10, part 106), as «AI не отвечает этому клиенту»
 * of part 20: the conversations of the AI go to the managers, no turn of the AI starts — a new
 * message sets none, a turn due finds the mark — no reply of the AI goes, «Вернуть AI» is refused
 * until «Это клиент».
 */
describe('the bot and a contact marked «Не клиент»', () => {
  let pool: pg.Pool;
  let db: Db;
  let queue: QueueService;
  let turns: AiTurns;
  let notCustomers: NotCustomers;
  const created = new Set<string>();
  const managerIds: string[] = [];

  const policyOf = (phone: string) =>
    new ContactPolicy(
      new SettingsService(
        { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: [phone] }]) },
        { warn: () => undefined },
      ),
    );
  /** The store of a listed number; the AI on. */
  const storeOf = (phone: string) =>
    new ConversationsStore(
      pool,
      policyOf(phone),
      new AiTurnSchedule(settingsStub({ 'ai.enabled': true }), queue, pool),
    );
  const fromNumber = (phone: string, account?: 1 | 2): InboundMessage => ({
    channel: 'whatsapp',
    ...(account === undefined ? {} : { account }),
    identities: [{ kind: 'phone', externalId: phone }],
    externalId: `test-not-customer-${randomUUID()}`,
    type: 'text',
    text: 'Добрый день, по трансферу на завтра',
    occurredAt: new Date(),
  });
  const record = async (phone: string, account?: 1 | 2) => {
    const outcome = await storeOf(phone).recordInbound(fromNumber(phone, account));
    if (outcome.outcome === 'refused') throw new Error('refused');
    created.add(outcome.customerId);
    return outcome;
  };
  const conversationOf = async (id: string) =>
    (await db.select().from(conversations).where(eq(conversations.id, id)))[0]!;
  const notesOf = async (conversationId: string) =>
    (
      await db
        .select({ text: messages.text })
        .from(messages)
        .where(and(eq(messages.conversationId, conversationId), eq(messages.author, 'system')))
        .orderBy(asc(messages.occurredAt), asc(messages.id))
    ).map((row) => row.text);
  const jobsOf = async (conversationId: string) =>
    (
      await pool.query<{ state: string }>(
        'SELECT state FROM pgboss.job WHERE name = $1 AND singleton_key = $2',
        [AI_REPLY_QUEUE, conversationId],
      )
    ).rows;
  const newManager = async () => {
    const [row] = await db
      .insert(managers)
      .values({
        username: `notcust-${randomUUID().slice(0, 13)}`,
        name: 'Айпери',
        passwordHash: 'scrypt$placeholder',
        role: 'manager',
      })
      .returning({ id: managers.id, name: managers.name });
    managerIds.push(row!.id);
    return row!;
  };
  /** Marked by the first transaction only: the conversations still as they were. */
  const markedMeanwhile = (customerId: string) =>
    db
      .update(customers)
      .set({ notCustomer: 'spam', notCustomerAt: new Date() })
      .where(eq(customers.id, customerId));
  const queuedAiReply = async (conversationId: string) => {
    const [row] = await db
      .insert(messages)
      .values({
        conversationId,
        channel: 'whatsapp',
        direction: 'out',
        author: 'ai',
        type: 'text',
        text: 'Подберу тур, на какие даты?',
        status: 'queued',
        occurredAt: new Date(),
      })
      .returning({ id: messages.id });
    return row!.id;
  };
  const statusOf = async (id: string) =>
    (await db.select({ status: messages.status }).from(messages).where(eq(messages.id, id)))[0]!
      .status;
  const dueNow = (conversationId: string) =>
    db
      .update(conversations)
      .set({ aiDueAt: sql`now() - interval '1 second'` })
      .where(eq(conversations.id, conversationId));

  beforeAll(() => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    queue = new QueueService(createBoss({ pool, role: 'web' }));
    turns = new AiTurns(pool, policyOf(numberOf()), queue, new AiRunLog(db));
    notCustomers = new NotCustomers(pool);
  });

  afterEach(async () => {
    if (created.size > 0) {
      await db.execute(
        sql`DELETE FROM pgboss.job WHERE name = ${AI_REPLY_QUEUE} AND singleton_key IN (SELECT id::text FROM conversations WHERE customer_id IN ${[...created]})`,
      );
      await db.delete(messages).where(
        inArray(
          messages.conversationId,
          db
            .select({ id: conversations.id })
            .from(conversations)
            .where(inArray(conversations.customerId, [...created])),
        ),
      );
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

  it('a manager marks the contact: the conversation is the managers’, its turn and reply go, a new message sets none', async () => {
    const phone = numberOf();
    const first = await record(phone);
    expect((await conversationOf(first.conversationId)).aiDueAt).not.toBeNull();
    const reply = await queuedAiReply(first.conversationId);
    const manager = await newManager();

    expect(await notCustomers.mark(first.customerId, { kind: 'partner' }, manager.id)).toBe(
      'changed',
    );

    expect(await conversationOf(first.conversationId)).toMatchObject({ mode: 'human' });
    expect(await statusOf(reply)).toBe('cancelled');
    expect(await notesOf(first.conversationId)).toEqual([
      noteText({ reason: 'not_customer', managerId: manager.id, kind: 'partner' }, manager.name),
    ]);
    await dueNow(first.conversationId);
    expect(await turns.take(first.conversationId, CONDITIONS)).toEqual({
      kind: 'skipped',
      reason: 'not_ai',
    });
    expect(
      await db.select().from(aiTurns).where(eq(aiTurns.conversationId, first.conversationId)),
    ).toEqual([]);

    // The contact writes again: the conversation stays the managers', no turn is set.
    await record(phone);
    expect(await conversationOf(first.conversationId)).toMatchObject({
      mode: 'human',
      aiDueAt: null,
      unreadCount: 2,
    });
    expect(await jobsOf(first.conversationId)).toEqual([{ state: 'created' }]);
  });

  it('marked meanwhile: the next message hands the conversation of the AI over, a new conversation is the managers’', async () => {
    const phone = numberOf();
    const first = await record(phone);
    await markedMeanwhile(first.customerId);

    await record(phone);

    expect(await conversationOf(first.conversationId)).toMatchObject({ mode: 'human' });
    expect(await notesOf(first.conversationId)).toEqual([FOUND]);

    // The other number of WhatsApp: a conversation begun as the managers', nothing to note.
    const second = await record(phone, 2);
    expect(second.conversationId).not.toBe(first.conversationId);
    expect(await conversationOf(second.conversationId)).toMatchObject({
      mode: 'human',
      aiDueAt: null,
    });
    expect(await jobsOf(second.conversationId)).toEqual([]);
    expect(await notesOf(second.conversationId)).toEqual([]);
  });

  it('a turn due of a contact marked meanwhile does not start: the conversation goes to the managers', async () => {
    const [customer] = await db
      .insert(customers)
      .values({ notCustomer: 'staff', notCustomerAt: new Date() })
      .returning({ id: customers.id });
    created.add(customer!.id);
    const [conversation] = await db
      .insert(conversations)
      .values({
        customerId: customer!.id,
        channel: 'whatsapp',
        mode: 'ai',
        aiDueAt: new Date(Date.now() - 1_000),
        aiSeriesStartedAt: new Date(Date.now() - 1_000),
      })
      .returning({ id: conversations.id });

    expect(await turns.take(conversation!.id, CONDITIONS)).toEqual({
      kind: 'skipped',
      reason: 'not_customer',
    });

    expect(await conversationOf(conversation!.id)).toMatchObject({
      mode: 'human',
      aiDueAt: null,
      attention: null,
    });
    expect(await notesOf(conversation!.id)).toEqual([FOUND]);
  });

  it('no reply of the AI goes to a contact marked meanwhile; a manager’s does', async () => {
    const phone = numberOf();
    const first = await record(phone);
    await markedMeanwhile(first.customerId);
    const outgoing = new OutgoingMessages(
      pool,
      policyOf(phone),
      queue,
      settingsStub({ 'ai.enabled': true }),
    );

    expect(
      await outgoing.queueReply({
        conversationId: first.conversationId,
        author: 'ai',
        text: 'Подберу тур',
      }),
    ).toMatchObject({ outcome: 'not-ai' });
    const manager = await newManager();
    expect(
      await outgoing.queueReply({
        conversationId: first.conversationId,
        author: 'manager',
        managerId: manager.id,
        text: 'Добрый день, трансфер в 9:00',
      }),
    ).toMatchObject({ outcome: 'queued' });
  });

  it('refuses «Вернуть AI» while the mark stands; after «Это клиент» the conversation goes back on request', async () => {
    const phone = numberOf();
    const first = await record(phone);
    const manager = await newManager();
    const modes = new ConversationModes(pool);
    await notCustomers.mark(first.customerId, { kind: 'personal' }, manager.id);

    expect(await modes.returnToAi(first.conversationId, manager.id)).toBe('not_customer');
    expect(await conversationOf(first.conversationId)).toMatchObject({ mode: 'human' });

    expect(await notCustomers.unmark(first.customerId, manager.id)).toBe('changed');
    expect(await conversationOf(first.conversationId)).toMatchObject({ mode: 'human' });
    expect(await modes.returnToAi(first.conversationId, manager.id)).toBe('changed');
    expect(await conversationOf(first.conversationId)).toMatchObject({ mode: 'ai' });
    expect(await notesOf(first.conversationId)).toEqual([
      noteText({ reason: 'not_customer', managerId: manager.id, kind: 'personal' }, manager.name),
      noteText({ reason: 'customer_again', managerId: manager.id }, manager.name),
      'Менеджер Айпери вернул диалог AI.',
    ]);
  });
});
