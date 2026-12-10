import { randomUUID } from 'node:crypto';
import { eq, inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { AiRunLog } from '../src/ai/ai-run-log.js';
import { AiTurns, type TakeConditions } from '../src/ai/ai-turns.js';
import { OutgoingMessages } from '../src/channels/outgoing-messages.js';
import { loadConfig } from '../src/config/config.js';
import { AiTurnSchedule } from '../src/conversations/ai-turn-schedule.js';
import { ContactPolicy } from '../src/conversations/contact-policy.js';
import {
  ConversationsStore,
  type InboundMessage,
} from '../src/conversations/conversations-store.js';
import { MessageChanges } from '../src/conversations/message-changes.js';
import { ConversationModes } from '../src/conversations/conversation-modes.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import {
  conversations,
  customers,
  managers,
  messages,
  whatsappContacts,
} from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { AI_REPLY_QUEUE, MESSAGE_SEND_QUEUE } from '../src/queue/queues.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { settingsStub, type TestSettings } from './support/worker-test-module.js';

/** A number of this file: tests of other files never list it. */
const numberOf = () => `9963${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const ON: TestSettings = { 'ai.enabled': true };

/**
 * The start of the AI's turn (spec, section 7, step 1; stage 4, part 4): the customer's new message
 * sets when the turn is due — after the silence, within the limit of the series — and puts its job
 * in the queue, in the transaction that stores the message.
 */
describe('the due time of the AI turn', () => {
  let pool: pg.Pool;
  let db: Db;
  let queue: QueueService;
  const created = new Set<string>();

  const allowListOf = (numbers: string[]) =>
    new ContactPolicy(
      new SettingsService(
        { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: numbers }]) },
        { warn: () => undefined },
      ),
    );
  const scheduleWith = (values: TestSettings) =>
    new AiTurnSchedule(settingsStub(values), queue, pool);
  const storeFor = (phone: string, values: TestSettings = ON) =>
    new ConversationsStore(pool, allowListOf([phone]), scheduleWith(values));
  const fromNumber = (phone: string, overrides: Partial<InboundMessage> = {}): InboundMessage => ({
    channel: 'whatsapp',
    identities: [{ kind: 'phone', externalId: phone }],
    externalId: `test-turn-schedule-${randomUUID()}`,
    type: 'text',
    text: 'Здравствуйте, нужен тур в Анталью',
    occurredAt: new Date(),
    ...overrides,
  });
  const record = async (store: ConversationsStore, message: InboundMessage) => {
    const outcome = await store.recordInbound(message);
    if (outcome.outcome === 'refused') throw new Error('refused');
    created.add(outcome.customerId);
    return outcome;
  };
  const conversationOf = async (id: string) =>
    (await db.select().from(conversations).where(eq(conversations.id, id)))[0]!;
  const jobsOf = async (conversationId: string) =>
    (
      await pool.query<{ state: string; start_after: Date }>(
        'SELECT state, start_after FROM pgboss.job WHERE name = $1 AND singleton_key = $2',
        [AI_REPLY_QUEUE, conversationId],
      )
    ).rows;
  /** As a taken turn leaves it: nothing due, no job. */
  const turnTaken = async (conversationId: string) => {
    await db
      .update(conversations)
      .set({ aiDueAt: null, aiSeriesStartedAt: null })
      .where(eq(conversations.id, conversationId));
    await pool.query('DELETE FROM pgboss.job WHERE name = $1 AND singleton_key = $2', [
      AI_REPLY_QUEUE,
      conversationId,
    ]);
  };
  /** An AI reply sent a second after `after`. */
  const aiReply = async (conversationId: string, after: Date) => {
    await db.insert(messages).values({
      conversationId,
      channel: 'whatsapp',
      direction: 'out',
      author: 'ai',
      type: 'text',
      text: 'Подберу тур, на какие даты?',
      status: 'sent',
      externalId: `test-turn-schedule-${randomUUID()}`,
      occurredAt: new Date(after.getTime() + 1_000),
    });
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

  afterEach(async () => {
    if (created.size === 0) return;
    await db.execute(
      sql`DELETE FROM pgboss.job WHERE name = ${AI_REPLY_QUEUE} AND singleton_key IN (SELECT id::text FROM conversations WHERE customer_id IN ${[...created]})`,
    );
    await db.delete(conversations).where(inArray(conversations.customerId, [...created]));
    await db.delete(customers).where(inArray(customers.id, [...created]));
    created.clear();
  });

  afterAll(async () => {
    await pool.end();
  });

  it('waits for the silence after the latest message, and a series of messages makes one job', async () => {
    const phone = numberOf();
    const store = storeFor(phone);
    const before = Date.now();

    const first = await record(store, fromNumber(phone, { text: 'Здравствуйте' }));
    await record(store, fromNumber(phone, { text: 'Нужен тур в Анталью' }));
    await record(store, fromNumber(phone, { text: 'На двоих, в ноябре' }));
    const after = Date.now();

    const conversation = await conversationOf(first.conversationId);
    expect(conversation.aiSeriesStartedAt!.getTime()).toBeGreaterThanOrEqual(before - 1_000);
    expect(conversation.aiSeriesStartedAt!.getTime()).toBeLessThanOrEqual(after + 1_000);
    // The later messages of a series wait the silence of the series (stage 10, part 49): 15 s.
    expect(conversation.aiDueAt!.getTime()).toBeGreaterThanOrEqual(before + 14_000);
    expect(conversation.aiDueAt!.getTime()).toBeLessThanOrEqual(after + 16_000);
    const jobs = await jobsOf(first.conversationId);
    expect(jobs).toEqual([{ state: 'created', start_after: expect.any(Date) as Date }]);
    // The job of the first message comes first and finds the turn due later: it puts itself off.
    expect(jobs[0]!.start_after.getTime()).toBeLessThanOrEqual(conversation.aiDueAt!.getTime());
  });

  it('waits the silence of the setting after the first message, the silence of a series after a later one (stage 10, part 49)', async () => {
    const phone = numberOf();
    const store = storeFor(phone, {
      ...ON,
      'pace.silenceSeconds': 5,
      'pace.seriesSilenceSeconds': 12,
    });
    const before = Date.now();

    const first = await record(store, fromNumber(phone, { text: 'Хотим в Турцию' }));
    const alone = (await conversationOf(first.conversationId)).aiDueAt!.getTime();
    expect(alone).toBeGreaterThanOrEqual(before + 4_000);
    expect(alone).toBeLessThanOrEqual(Date.now() + 6_000);

    await record(store, fromNumber(phone, { text: 'В марте, на неделю' }));
    const later = (await conversationOf(first.conversationId)).aiDueAt!.getTime();
    expect(later).toBeGreaterThanOrEqual(before + 11_000);
    expect(later).toBeLessThanOrEqual(Date.now() + 13_000);
  });

  it('answers a long series no later than its limit from the first message', async () => {
    const phone = numberOf();
    const store = storeFor(phone, {
      ...ON,
      'pace.silenceSeconds': 30,
      'pace.seriesMaxSeconds': 10,
    });

    const first = await record(store, fromNumber(phone));
    await record(store, fromNumber(phone, { text: 'И ещё вопрос' }));

    const conversation = await conversationOf(first.conversationId);
    expect(conversation.aiDueAt!.getTime() - conversation.aiSeriesStartedAt!.getTime()).toBe(
      10_000,
    );
  });

  it('waits longer after a fragment of a letter or two, not after a number or «да» (stage 10, part 34c)', async () => {
    const phone = numberOf();
    const store = storeFor(phone);
    const before = Date.now();

    const first = await record(store, fromNumber(phone, { text: 'C' }));
    const fragment = await conversationOf(first.conversationId);
    expect(fragment.aiDueAt!.getTime()).toBeGreaterThanOrEqual(before + 19_000);
    expect(fragment.aiDueAt!.getTime()).toBeLessThanOrEqual(Date.now() + 21_000);

    // The rest came: the silence of a series after it (stage 10, part 49), as after any later message.
    await record(store, fromNumber(phone, { text: 'А виндхам гарден есть?' }));
    const rest = await conversationOf(first.conversationId);
    expect(rest.aiDueAt!.getTime()).toBeLessThanOrEqual(Date.now() + 16_000);

    for (const text of ['2', 'да', 'ок', '👍']) {
      const other = numberOf();
      const said = await record(storeFor(other), fromNumber(other, { text }));
      const due = (await conversationOf(said.conversationId)).aiDueAt!.getTime();
      expect([text, due <= Date.now() + 9_000]).toEqual([text, true]);
    }
  });

  it('starts no turn while the AI is off: no due time, no job', async () => {
    const phone = numberOf();

    const outcome = await record(storeFor(phone, {}), fromNumber(phone));

    expect(await conversationOf(outcome.conversationId)).toMatchObject({
      aiDueAt: null,
      aiSeriesStartedAt: null,
    });
    expect(await jobsOf(outcome.conversationId)).toEqual([]);
  });

  it("starts no turn in a manager's conversation, or for a late message: it marks the conversation", async () => {
    const human = numberOf();
    const late = numberOf();

    const preexisting = await record(storeFor(human), fromNumber(human, { preexisting: true }));
    const old = await record(storeFor(late), fromNumber(late, { late: true }));

    for (const conversationId of [preexisting.conversationId, old.conversationId]) {
      expect(await conversationOf(conversationId)).toMatchObject({ aiDueAt: null });
      expect(await jobsOf(conversationId)).toEqual([]);
    }
    expect(await conversationOf(old.conversationId)).toMatchObject({ attention: 'late_message' });
  });

  it('starts the turn for the next message after a late one, the daily limit, no key or Instagram down — not after a mark a manager must answer (stage 10, part 85)', async () => {
    const outcomes: [string, boolean][] = [];
    for (const attention of [
      'late_message',
      'ai_budget',
      'ai_no_key',
      'channel_down',
      'preexisting',
      'ai_failed',
    ] as const) {
      const phone = numberOf();
      const first = await record(storeFor(phone), fromNumber(phone));
      await turnTaken(first.conversationId);
      await db
        .update(conversations)
        .set({ attention, attentionAt: new Date() })
        .where(eq(conversations.id, first.conversationId));

      await record(storeFor(phone), fromNumber(phone, { text: 'Алло?' }));

      const conversation = await conversationOf(first.conversationId);
      const jobs = await jobsOf(first.conversationId);
      outcomes.push([attention, conversation.aiDueAt !== null && jobs.length === 1]);
      // The message sets the turn; the turn lifts the mark, not the message.
      expect(conversation.attention).toBe(attention);
    }
    expect(outcomes).toEqual([
      ['late_message', true],
      ['ai_budget', true],
      ['ai_no_key', true],
      ['channel_down', true],
      ['preexisting', false],
      ['ai_failed', false],
    ]);
  });

  it('starts no second turn for a message the channel repeats', async () => {
    const phone = numberOf();
    const store = storeFor(phone);
    const message = fromNumber(phone);
    const first = await record(store, message);
    const due = (await conversationOf(first.conversationId)).aiDueAt;
    await turnTaken(first.conversationId);

    const again = await record(store, message);

    expect(again.outcome).toBe('duplicate');
    expect(due).not.toBeNull();
    expect(await conversationOf(first.conversationId)).toMatchObject({ aiDueAt: null });
    expect(await jobsOf(first.conversationId)).toEqual([]);
  });

  it('opens a closed conversation with the new message and starts its turn', async () => {
    const phone = numberOf();
    const store = storeFor(phone);
    const first = await record(store, fromNumber(phone));
    await turnTaken(first.conversationId);
    await db
      .update(conversations)
      .set({ status: 'closed' })
      .where(eq(conversations.id, first.conversationId));

    await record(store, fromNumber(phone, { text: 'Ещё актуально?' }));

    const conversation = await conversationOf(first.conversationId);
    expect(conversation.status).toBe('open');
    expect(conversation.aiDueAt).not.toBeNull();
    expect(await jobsOf(first.conversationId)).toHaveLength(1);
  });

  describe('an edit of the customer', () => {
    const editOf = async (phone: string, externalId: string) =>
      new MessageChanges(db, pool, allowListOf([phone]), scheduleWith(ON)).recordEdit(
        { channel: 'whatsapp', externalId },
        'Нужен тур в Кемер, не в Анталью',
        new Date(),
      );

    it('starts a turn when the AI already answered the message', async () => {
      const phone = numberOf();
      const message = fromNumber(phone);
      const first = await record(storeFor(phone), message);
      await turnTaken(first.conversationId);
      await aiReply(first.conversationId, message.occurredAt);

      expect(await editOf(phone, message.externalId)).toBe('edited');

      expect((await conversationOf(first.conversationId)).aiDueAt).not.toBeNull();
      expect(await jobsOf(first.conversationId)).toHaveLength(1);
    });

    it('leaves an edit of a message not answered yet to the turn that comes for it', async () => {
      const phone = numberOf();
      const message = fromNumber(phone);
      const first = await record(storeFor(phone), message);
      await turnTaken(first.conversationId);

      expect(await editOf(phone, message.externalId)).toBe('edited');

      expect((await conversationOf(first.conversationId)).aiDueAt).toBeNull();
      expect(await jobsOf(first.conversationId)).toEqual([]);
    });

    it("only shows an edit in a manager's conversation", async () => {
      const phone = numberOf();
      const message = fromNumber(phone);
      const first = await record(storeFor(phone), message);
      await turnTaken(first.conversationId);
      await aiReply(first.conversationId, message.occurredAt);
      await db
        .update(conversations)
        .set({ mode: 'human' })
        .where(eq(conversations.id, first.conversationId));

      expect(await editOf(phone, message.externalId)).toBe('edited');

      expect((await conversationOf(first.conversationId)).aiDueAt).toBeNull();
      expect(await jobsOf(first.conversationId)).toEqual([]);
    });
  });
  /**
   * The customer's next message after a mark for a manager (stage 10, part 85 — the owner,
   * 2026-12-10: the bot went silent after a message that came late, and after the daily limit,
   * until a manager acted): a mark the message lifts (MARKS_THE_CUSTOMER_LIFTS) does not hold the
   * turn back; the turn lifts it once its cause is gone and keeps it where not.
   */
  describe('the customer’s next message after a mark (stage 10, part 85)', () => {
    const CONDITIONS: TakeConditions = {
      enabled: true,
      keyed: true,
      dailyBudgetUsd: 100,
      maxReplyAgeMinutes: 30,
    };
    const listed: string[] = [];
    let manager: string | undefined;

    /** A number of the allow-list, not preexisting: its turn is decided at once. */
    const listedNumber = async () => {
      const phone = numberOf();
      listed.push(phone);
      await db.insert(whatsappContacts).values({ number: phone, preexisting: false });
      return phone;
    };
    const turnsFor = (phone: string) =>
      new AiTurns(pool, allowListOf([phone]), queue, new AiRunLog(db));
    /** The job of the turn, as it comes when the turn is due; `none` while nothing is due. */
    const takeDue = async (turns: AiTurns, conversationId: string, conditions = CONDITIONS) => {
      const { aiDueAt } = await conversationOf(conversationId);
      const at = aiDueAt === null ? new Date() : new Date(aiDueAt.getTime() + 100);
      return turns.take(conversationId, conditions, at);
    };
    const managerId = async () => {
      if (manager !== undefined) return manager;
      const [row] = await db
        .insert(managers)
        .values({
          username: `turn-schedule-${randomUUID().slice(0, 13)}`,
          name: 'Айгуль',
          passwordHash: 'scrypt$placeholder',
          role: 'manager',
        })
        .returning({ id: managers.id });
      manager = row!.id;
      return manager;
    };
    const lateMessage = (phone: string) =>
      fromNumber(phone, {
        text: 'Есть туры в Дубай на май?',
        late: true,
        occurredAt: new Date(Date.now() - 40 * 60_000),
      });

    afterEach(async () => {
      if (listed.length > 0) {
        await db.delete(whatsappContacts).where(inArray(whatsappContacts.number, listed));
        listed.length = 0;
      }
      if (created.size > 0) {
        await db.execute(
          sql`DELETE FROM pgboss.job WHERE name = ${MESSAGE_SEND_QUEUE} AND data ->> 'messageId' IN (SELECT m.id::text FROM messages m JOIN conversations c ON c.id = m.conversation_id WHERE c.customer_id IN ${[...created]})`,
        );
      }
    });

    afterAll(async () => {
      if (manager !== undefined) await db.delete(managers).where(eq(managers.id, manager));
    });

    it('answers the message in time after a late one: the mark lifted, one turn for both', async () => {
      const phone = await listedNumber();
      const turns = turnsFor(phone);
      const store = storeFor(phone);
      const late = await record(store, lateMessage(phone));
      expect(await conversationOf(late.conversationId)).toMatchObject({
        attention: 'late_message',
        aiDueAt: null,
      });
      expect(await takeDue(turns, late.conversationId)).toEqual({ kind: 'none' });

      await record(store, fromNumber(phone, { text: 'Алло, вы тут?' }));

      expect(await jobsOf(late.conversationId)).toHaveLength(1);
      expect(await takeDue(turns, late.conversationId)).toMatchObject({ kind: 'taken' });
      // One turn reads both messages: nothing else is due.
      expect(await conversationOf(late.conversationId)).toMatchObject({
        attention: null,
        attentionAt: null,
        aiDueAt: null,
      });
    });

    it('starts no turn after a late message once a manager answered: the conversation is the manager’s', async () => {
      const phone = await listedNumber();
      const store = storeFor(phone);
      const late = await record(store, lateMessage(phone));
      const answered = await new OutgoingMessages(
        pool,
        allowListOf([phone]),
        queue,
        settingsStub(ON),
      ).queueReply({
        conversationId: late.conversationId,
        author: 'manager',
        managerId: await managerId(),
        text: 'Здравствуйте! Подбираю варианты.',
      });
      expect(answered.outcome).toBe('queued');

      await record(store, fromNumber(phone, { text: 'Спасибо, жду' }));

      expect(await conversationOf(late.conversationId)).toMatchObject({
        mode: 'human',
        attention: null,
        aiDueAt: null,
      });
      expect(await jobsOf(late.conversationId)).toEqual([]);
      expect(await takeDue(turnsFor(phone), late.conversationId)).toEqual({ kind: 'none' });
    });

    it('keeps the mark of the daily limit while it is spent, never writes first, and answers the next message once it is free', async () => {
      const phone = await listedNumber();
      const turns = turnsFor(phone);
      const store = storeFor(phone);
      const spent = { ...CONDITIONS, dailyBudgetUsd: 0 };
      const first = await record(store, fromNumber(phone));
      expect(await takeDue(turns, first.conversationId, spent)).toEqual({
        kind: 'skipped',
        reason: 'budget',
      });
      const marked = await conversationOf(first.conversationId);
      expect(marked).toMatchObject({ attention: 'ai_budget', aiDueAt: null });

      // The customer writes on while the limit is still spent: the turn comes, finds it spent and
      // leaves the mark as it was.
      await record(store, fromNumber(phone, { text: 'Ау?' }));
      expect(await takeDue(turns, first.conversationId, spent)).toEqual({
        kind: 'skipped',
        reason: 'budget',
      });
      expect(await conversationOf(first.conversationId)).toMatchObject({
        attention: 'ai_budget',
        attentionAt: marked.attentionAt,
        aiDueAt: null,
      });
      // The limit is free again (the next day by Bishkek): nothing comes until the customer writes.
      expect(await takeDue(turns, first.conversationId)).toEqual({ kind: 'none' });

      await record(store, fromNumber(phone, { text: 'Добрый день, ещё актуально?' }));

      expect(await takeDue(turns, first.conversationId)).toMatchObject({ kind: 'taken' });
      expect(await conversationOf(first.conversationId)).toMatchObject({
        attention: null,
        attentionAt: null,
      });
    });

    it('keeps the mark of no key while the key is missing, and answers the next message once it is there', async () => {
      const phone = await listedNumber();
      const turns = turnsFor(phone);
      const store = storeFor(phone);
      const keyless = { ...CONDITIONS, keyed: false };
      const first = await record(store, fromNumber(phone));
      expect(await takeDue(turns, first.conversationId, keyless)).toEqual({
        kind: 'skipped',
        reason: 'no_key',
      });
      const marked = await conversationOf(first.conversationId);

      await record(store, fromNumber(phone, { text: 'Ау?' }));
      expect(await takeDue(turns, first.conversationId, keyless)).toEqual({
        kind: 'skipped',
        reason: 'no_key',
      });
      expect(await conversationOf(first.conversationId)).toMatchObject({
        attention: 'ai_no_key',
        attentionAt: marked.attentionAt,
      });

      await record(store, fromNumber(phone, { text: 'Есть кто?' }));

      expect(await takeDue(turns, first.conversationId)).toMatchObject({ kind: 'taken' });
      expect(await conversationOf(first.conversationId)).toMatchObject({ attention: null });
    });

    it('leaves a mark a manager must answer: the AI failed, a contact from before the connection', async () => {
      for (const attention of ['ai_failed', 'preexisting'] as const) {
        const phone = await listedNumber();
        const store = storeFor(phone);
        const first = await record(store, fromNumber(phone));
        await db
          .update(conversations)
          .set({ attention, attentionAt: new Date() })
          .where(eq(conversations.id, first.conversationId));

        // The turn due before the mark finds it; the next message sets none.
        expect(await takeDue(turnsFor(phone), first.conversationId)).toEqual({
          kind: 'skipped',
          reason: 'attention',
        });
        await record(store, fromNumber(phone, { text: 'Алло?' }));

        expect(await conversationOf(first.conversationId)).toMatchObject({
          attention,
          aiDueAt: null,
        });
      }
    });
  });

  /**
   * «Вернуть AI» (stage 10, part 14): the conversation a manager held goes back to the AI with the
   * customer's messages of that time unanswered — the turn is due as for a new message.
   */
  describe('a conversation given back to the AI', () => {
    /** The customer's message, then a manager takes the conversation: nothing due, no job. */
    const held = async (phone: string, text = 'а на фукуок после 4 января') => {
      const { conversationId } = await record(storeFor(phone), fromNumber(phone, { text }));
      await turnTaken(conversationId);
      await db
        .update(conversations)
        .set({ mode: 'human' })
        .where(eq(conversations.id, conversationId));
      return conversationId;
    };
    const giveBack = (conversationId: string, values: TestSettings = ON) =>
      new ConversationModes(pool, scheduleWith(values)).returnToAi(conversationId);

    it('makes the turn due for the customer’s message that came while a manager held it, once', async () => {
      const conversationId = await held(numberOf());

      expect(await giveBack(conversationId)).toBe('changed');

      const conversation = await conversationOf(conversationId);
      expect(conversation.mode).toBe('ai');
      expect(conversation.aiDueAt).not.toBeNull();
      expect(await jobsOf(conversationId)).toHaveLength(1);
      // Due already: a second return (the mode as it is) moves nothing.
      await db
        .update(conversations)
        .set({ mode: 'human' })
        .where(eq(conversations.id, conversationId));
      expect(await giveBack(conversationId)).toBe('changed');
      expect((await conversationOf(conversationId)).aiDueAt).toEqual(conversation.aiDueAt);
      expect(await jobsOf(conversationId)).toHaveLength(1);
    });

    it('makes no turn when the manager answered last', async () => {
      const conversationId = await held(numberOf());
      await db.insert(messages).values({
        conversationId,
        channel: 'whatsapp',
        direction: 'out',
        author: 'manager',
        type: 'text',
        text: 'Сейчас посмотрю',
        status: 'sent',
        externalId: `test-turn-schedule-${randomUUID()}`,
        occurredAt: new Date(Date.now() + 1_000),
      });

      expect(await giveBack(conversationId)).toBe('changed');

      expect((await conversationOf(conversationId)).aiDueAt).toBeNull();
      expect(await jobsOf(conversationId)).toEqual([]);
    });

    it('makes no turn for a message older than the AI answers, nor while the AI is off', async () => {
      const old = await held(numberOf());
      await db
        .update(messages)
        .set({ occurredAt: new Date(Date.now() - 31 * 60_000) })
        .where(eq(messages.conversationId, old));
      const off = await held(numberOf());

      expect(await giveBack(old, { ...ON, 'whatsapp.maxReplyAgeMinutes': 30 })).toBe('changed');
      expect(await giveBack(off, { 'ai.enabled': false })).toBe('changed');

      for (const id of [old, off]) {
        expect((await conversationOf(id)).aiDueAt).toBeNull();
        expect(await jobsOf(id)).toEqual([]);
      }
    });
  });
});
