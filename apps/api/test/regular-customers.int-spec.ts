import { randomUUID } from 'node:crypto';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { AiRunLog } from '../src/ai/ai-run-log.js';
import { AiTurns, type TakeConditions } from '../src/ai/ai-turns.js';
import { loadConfig } from '../src/config/config.js';
import { AiTurnSchedule } from '../src/conversations/ai-turn-schedule.js';
import { ContactPolicy } from '../src/conversations/contact-policy.js';
import { ConversationModes } from '../src/conversations/conversation-modes.js';
import {
  ConversationsStore,
  type InboundMessage,
} from '../src/conversations/conversations-store.js';
import { CustomersStore } from '../src/customers/customers-store.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { aiTurns, conversations, customers, managers, messages } from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { AI_REPLY_QUEUE } from '../src/queue/queues.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { settingsStub } from './support/worker-test-module.js';

/** A number of this file: tests of other files never list it. */
const numberOf = () => `99695${String(Math.floor(Math.random() * 1e7)).padStart(7, '0')}`;
const CONDITIONS: TakeConditions = {
  enabled: true,
  keyed: true,
  dailyBudgetUsd: 100,
  maxReplyAgeMinutes: 30,
};
const MARKED = 'Менеджер Айпери отметил: AI не отвечает этому клиенту — диалог ведут менеджеры.';
const HANDED = 'AI не отвечает этому клиенту — диалог передан менеджерам.';
const CLEARED =
  'Менеджер Айпери снял отметку «AI не отвечает этому клиенту»: диалог остаётся у менеджеров, «Вернуть AI» снова доступна.';

/**
 * The regular customers of the agency (stage 10, part 20; its task 5): «AI не отвечает этому
 * клиенту» of a customer — set by a manager or by `whatsapp.regularNumbers` — keeps every
 * conversation of theirs with the managers, no turn of the AI starts, «Вернуть AI» is refused.
 */
describe('a customer the AI does not answer', () => {
  let pool: pg.Pool;
  let db: Db;
  let queue: QueueService;
  let turns: AiTurns;
  const created = new Set<string>();
  const managerIds: string[] = [];

  const policyOf = (values: { key: string; value: unknown }[]) =>
    new ContactPolicy(
      new SettingsService({ load: () => Promise.resolve(values) }, { warn: () => undefined }),
    );
  /** The store of a listed number, with the regular customers given; the AI on. */
  const storeOf = (phone: string, regular: string[] = []) =>
    new ConversationsStore(
      pool,
      policyOf([
        { key: 'whatsapp.allowedNumbers', value: [phone] },
        { key: 'whatsapp.regularNumbers', value: regular },
      ]),
      new AiTurnSchedule(settingsStub({ 'ai.enabled': true }), queue, pool),
    );
  const fromNumber = (phone: string): InboundMessage => ({
    channel: 'whatsapp',
    identities: [{ kind: 'phone', externalId: phone }],
    externalId: `test-regular-${randomUUID()}`,
    type: 'text',
    text: 'Здравствуйте, нужен тур в Анталью',
    occurredAt: new Date(),
  });
  const record = async (store: ConversationsStore, message: InboundMessage) => {
    const outcome = await store.recordInbound(message);
    if (outcome.outcome === 'refused') throw new Error('refused');
    created.add(outcome.customerId);
    return outcome;
  };
  const conversationOf = async (id: string) =>
    (await db.select().from(conversations).where(eq(conversations.id, id)))[0]!;
  const aiOffOf = async (customerId: string) =>
    (
      await db
        .select({ aiOff: customers.aiOff })
        .from(customers)
        .where(eq(customers.id, customerId))
    )[0]!.aiOff;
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
        username: `regular-${randomUUID().slice(0, 13)}`,
        name: 'Айпери',
        passwordHash: 'scrypt$placeholder',
        role: 'manager',
      })
      .returning({ id: managers.id });
    managerIds.push(row!.id);
    return row!.id;
  };
  /** A reply of the AI waiting in the queue of message.send. */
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
  /** As the job of the turn finds it when it comes: due now. */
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
    turns = new AiTurns(pool, policyOf([]), queue, new AiRunLog(db));
  });

  afterEach(async () => {
    if (created.size > 0) {
      await db.execute(
        sql`DELETE FROM pgboss.job WHERE name = ${AI_REPLY_QUEUE} AND singleton_key IN (SELECT id::text FROM conversations WHERE customer_id IN ${[...created]})`,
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

  it('a number of the list: marked at the first message, the conversation the managers’, no turn of the AI', async () => {
    const phone = numberOf();

    const first = await record(storeOf(phone, [phone]), fromNumber(phone));

    expect(await aiOffOf(first.customerId)).toBe(true);
    expect(await conversationOf(first.conversationId)).toMatchObject({
      mode: 'human',
      formerManagerId: null,
      preexisting: false,
      aiDueAt: null,
    });
    expect(await jobsOf(first.conversationId)).toEqual([]);
    // Begun as the managers': nothing was handed over, nothing to note.
    expect(await notesOf(first.conversationId)).toEqual([]);

    await record(storeOf(phone, [phone]), fromNumber(phone));
    expect(await conversationOf(first.conversationId)).toMatchObject({
      mode: 'human',
      aiDueAt: null,
      unreadCount: 2,
    });
    expect(await jobsOf(first.conversationId)).toEqual([]);
  });

  it('a customer known by the phone, writing from the LID alone: the number of the list still marks them', async () => {
    const phone = numberOf();
    const lid = String(Math.floor(Math.random() * 1e15)).padStart(15, '1');
    const first = await record(storeOf(phone), {
      ...fromNumber(phone),
      identities: [
        { kind: 'phone', externalId: phone },
        { kind: 'lid', externalId: lid },
      ],
    });
    await db.update(customers).set({ phone }).where(eq(customers.id, first.customerId));
    expect(await conversationOf(first.conversationId)).toMatchObject({ mode: 'ai' });

    // «Отвечать всем» is on: a LID alone is stored, and the list names the number.
    const all = new ConversationsStore(
      pool,
      policyOf([
        { key: 'whatsapp.answerAll', value: true },
        { key: 'whatsapp.regularNumbers', value: [phone] },
      ]),
      new AiTurnSchedule(settingsStub({ 'ai.enabled': true }), queue, pool),
    );
    await record(all, {
      ...fromNumber(phone),
      identities: [{ kind: 'lid', externalId: lid }],
    });

    expect(await aiOffOf(first.customerId)).toBe(true);
    expect(await conversationOf(first.conversationId)).toMatchObject({ mode: 'human' });
  });

  it('a number added to the list later: the next message marks the customer and hands the conversation of the AI over', async () => {
    const phone = numberOf();
    const first = await record(storeOf(phone), fromNumber(phone));
    expect(await conversationOf(first.conversationId)).toMatchObject({ mode: 'ai' });
    const reply = await queuedAiReply(first.conversationId);

    await record(storeOf(phone, [phone]), fromNumber(phone));

    expect(await aiOffOf(first.customerId)).toBe(true);
    expect(await conversationOf(first.conversationId)).toMatchObject({
      mode: 'human',
      formerManagerId: null,
    });
    expect(await statusOf(reply)).toBe('cancelled');
    expect(await notesOf(first.conversationId)).toEqual([HANDED]);
    await dueNow(first.conversationId);
    expect(await turns.take(first.conversationId, CONDITIONS)).toEqual({
      kind: 'skipped',
      reason: 'not_ai',
    });
  });

  it('a manager marks the customer: the open conversation of the AI is theirs, its turn and its reply not sent are cancelled', async () => {
    const phone = numberOf();
    const first = await record(storeOf(phone), fromNumber(phone));
    expect((await conversationOf(first.conversationId)).aiDueAt).not.toBeNull();
    const reply = await queuedAiReply(first.conversationId);
    const manager = await newManager();

    expect(await new CustomersStore(pool).update(first.customerId, { aiOff: true }, manager)).toBe(
      'changed',
    );

    expect(await conversationOf(first.conversationId)).toMatchObject({ mode: 'human' });
    // The customer is the manager's (stage 10, part 57: the holder is the customer's).
    expect(
      (await db.select().from(customers).where(eq(customers.id, first.customerId)))[0]!.managerId,
    ).toBe(manager);
    expect(await statusOf(reply)).toBe('cancelled');
    expect(await notesOf(first.conversationId)).toEqual([MARKED]);
    await dueNow(first.conversationId);
    expect(await turns.take(first.conversationId, CONDITIONS)).toEqual({
      kind: 'skipped',
      reason: 'not_ai',
    });
    expect(
      await db.select().from(aiTurns).where(eq(aiTurns.conversationId, first.conversationId)),
    ).toEqual([]);

    // The customer writes again: the conversation stays the managers', no turn is set — only the
    // job of the first message waits (the test took the turn itself), none is added.
    await record(storeOf(phone), fromNumber(phone));
    expect(await conversationOf(first.conversationId)).toMatchObject({
      mode: 'human',
      aiDueAt: null,
    });
    expect(await jobsOf(first.conversationId)).toEqual([{ state: 'created' }]);
  });

  it('a mark pressed again repairs a half-done one: the conversation of the AI goes to the managers, one note', async () => {
    const phone = numberOf();
    const first = await record(storeOf(phone), fromNumber(phone));
    const manager = await newManager();
    // The first transaction was done, the second one failed: marked, the conversation still the AI's.
    await db.update(customers).set({ aiOff: true }).where(eq(customers.id, first.customerId));
    expect(await conversationOf(first.conversationId)).toMatchObject({ mode: 'ai' });
    const store = new CustomersStore(pool);

    expect(await store.update(first.customerId, { aiOff: true }, manager)).toBe('unchanged');

    expect(await conversationOf(first.conversationId)).toMatchObject({ mode: 'human' });
    // The customer is the manager's (stage 10, part 57: the holder is the customer's).
    expect(
      (await db.select().from(customers).where(eq(customers.id, first.customerId)))[0]!.managerId,
    ).toBe(manager);
    expect(await notesOf(first.conversationId)).toEqual([MARKED]);
    // Once more: nothing left to hand over, no second note.
    await store.update(first.customerId, { aiOff: true }, manager);
    expect(await notesOf(first.conversationId)).toEqual([MARKED]);
  });

  it('refuses «Вернуть AI» while the mark stands; cleared, the conversation stays the managers’ and goes back on request', async () => {
    const phone = numberOf();
    const first = await record(storeOf(phone), fromNumber(phone));
    const manager = await newManager();
    const store = new CustomersStore(pool);
    const modes = new ConversationModes(pool);
    await store.update(first.customerId, { aiOff: true }, manager);

    expect(await modes.returnToAi(first.conversationId, manager)).toBe('ai_off');
    expect(await conversationOf(first.conversationId)).toMatchObject({ mode: 'human' });

    expect(await store.update(first.customerId, { aiOff: false }, manager)).toBe('changed');
    expect(await store.update(first.customerId, { aiOff: false }, manager)).toBe('unchanged');
    expect(await aiOffOf(first.customerId)).toBe(false);
    expect(await conversationOf(first.conversationId)).toMatchObject({ mode: 'human' });
    // The customer is the manager's (stage 10, part 57: the holder is the customer's).
    expect(
      (await db.select().from(customers).where(eq(customers.id, first.customerId)))[0]!.managerId,
    ).toBe(manager);

    expect(await modes.returnToAi(first.conversationId, manager)).toBe('changed');
    expect(await conversationOf(first.conversationId)).toMatchObject({ mode: 'ai' });
    expect(await notesOf(first.conversationId)).toEqual([
      MARKED,
      CLEARED,
      'Менеджер Айпери вернул диалог AI.',
    ]);
  });

  it('a turn due of a customer marked meanwhile does not start, in Instagram too: the conversation goes to the managers', async () => {
    for (const channel of ['whatsapp', 'instagram'] as const) {
      const [customer] = await db
        .insert(customers)
        .values({ aiOff: true })
        .returning({ id: customers.id });
      created.add(customer!.id);
      const [conversation] = await db
        .insert(conversations)
        .values({
          customerId: customer!.id,
          channel,
          mode: 'ai',
          aiDueAt: new Date(Date.now() - 1_000),
          aiSeriesStartedAt: new Date(Date.now() - 1_000),
        })
        .returning({ id: conversations.id });

      expect(await turns.take(conversation!.id, CONDITIONS)).toEqual({
        kind: 'skipped',
        reason: 'regular',
      });

      expect(await conversationOf(conversation!.id)).toMatchObject({
        mode: 'human',
        formerManagerId: null,
        aiDueAt: null,
        attention: null,
      });
      expect(await notesOf(conversation!.id)).toEqual([HANDED]);
    }
  });

  it('an exception is older: a number both excluded and regular is dropped, not stored', async () => {
    const phone = numberOf();
    const store = new ConversationsStore(
      pool,
      policyOf([
        { key: 'whatsapp.answerAll', value: true },
        { key: 'whatsapp.excludedNumbers', value: [phone] },
        { key: 'whatsapp.regularNumbers', value: [phone] },
      ]),
    );

    expect(await store.recordInbound(fromNumber(phone))).toEqual({ outcome: 'refused' });
  });

  it('a regular number with «Отвечать всем» on: stored and shown, the managers’', async () => {
    const phone = numberOf();
    const store = new ConversationsStore(
      pool,
      policyOf([
        { key: 'whatsapp.answerAll', value: true },
        { key: 'whatsapp.regularNumbers', value: [phone] },
      ]),
    );

    const first = await record(store, fromNumber(phone));

    expect(await aiOffOf(first.customerId)).toBe(true);
    expect(await conversationOf(first.conversationId)).toMatchObject({ mode: 'human' });
  });
});
