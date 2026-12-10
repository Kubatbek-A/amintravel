import { randomUUID } from 'node:crypto';
import { SETTINGS as DEFINITIONS } from '@amin/contracts';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  inject,
  it,
  vi,
} from 'vitest';
import { AiReplies, handoffText, TYPING_REFRESH_MS } from '../src/ai/ai-replies.js';
import { AiRunLog } from '../src/ai/ai-run-log.js';
import { type AiTurnOptions, type AiTurnReply, AiTurnError } from '../src/ai/ai-turn.js';
import { AiTurns } from '../src/ai/ai-turns.js';
import { type ModelClient, NoKeyModelClient } from '../src/ai/model-client.js';
import { REPLY_PROMISE_MARK } from '../src/ai/prompt-additions.js';
import { REPLY_WHEN_MARK } from '../src/ai/work-hours.js';
import { PromptsStore } from '../src/ai/prompts-store.js';
import { ScriptedModelClient } from '../src/ai/scripted-model-client.js';
import { OutgoingMessages } from '../src/channels/outgoing-messages.js';
import { loadConfig } from '../src/config/config.js';
import { AiTurnSchedule } from '../src/conversations/ai-turn-schedule.js';
import { ContactPolicy } from '../src/conversations/contact-policy.js';
import { ConversationModes } from '../src/conversations/conversation-modes.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import {
  aiRuns,
  aiTurns,
  type ChannelWatchRow,
  channelWatch,
  conversations,
  customers,
  messages,
  whatsappContacts,
} from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { AI_REPLY_QUEUE, MESSAGE_SEND_QUEUE } from '../src/queue/queues.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { TestChannel } from './support/test-channel.js';
import { settingsStub, type TestSettings } from './support/worker-test-module.js';

/** A number of this file: tests of other files never list it. */
/**
 * The term of the manager's answer as the code gives it (stage 10, part 55): the text of the hours
 * of work, or the one for outside them with the next opening in place of REPLY_WHEN_MARK.
 */
const promiseOf = (texts: { workHours: string; offHours: string }) =>
  new RegExp(
    `^(?:${[texts.workHours, texts.offHours]
      .map((text) =>
        text
          .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
          .replace(
            REPLY_WHEN_MARK.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
            '(?:сегодня|завтра|в [а-я]+|во [а-я]+) после \\d{1,2}:\\d{2}',
          ),
      )
      .join('|')})$`,
    'u',
  );
const numberOf = () => `9960${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const REPLY = 'Подобрал три варианта в Анталье, на какие даты смотрим?';
/** The pace of these tests: a turn due at once, two restarts, a limit nobody reaches. */
const SETTINGS: TestSettings = {
  'ai.enabled': true,
  'ai.dailyBudgetUsd': 100,
  'pace.silenceSeconds': 0,
  'pace.seriesSilenceSeconds': 0,
};

type Pass = (conversationId: string, options: AiTurnOptions) => Promise<AiTurnReply>;

/**
 * The job `ai.reply` (spec, sections 7, 10, 11; stage 4, part 4) with the database, the queue and
 * the test channel, and a pass of the AI given by each test: the pass is part 2's, tested there.
 */
describe('the job ai.reply', () => {
  let pool: pg.Pool;
  let db: Db;
  let queue: QueueService;
  let runs: AiRunLog;
  let prompts: PromptsStore;
  let channel: TestChannel;
  let replies: AiReplies;
  let pass: Pass;
  let calls: number;
  const listed: string[] = [];
  const created = new Set<string>();
  let manager: string | undefined;
  let watch: ChannelWatchRow | undefined;

  /** A manager of this file, made once. */
  const managerId = async () => {
    if (manager !== undefined) return manager;
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO managers (username, name, password_hash, role) VALUES ($1, 'Айпери', 'scrypt$placeholder', 'manager') RETURNING id`,
      [`ai-replies-${randomUUID().slice(0, 13)}`],
    );
    manager = rows[0]!.id;
    return manager;
  };
  const allowList = () =>
    new ContactPolicy(
      new SettingsService(
        { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: listed }]) },
        { warn: () => undefined },
      ),
    );
  const repliesWith = (
    model: ModelClient = new ScriptedModelClient(),
    outgoing: OutgoingMessages = new OutgoingMessages(
      pool,
      allowList(),
      queue,
      settingsStub(SETTINGS),
    ),
  ) =>
    new AiReplies(
      new AiTurns(pool, allowList(), queue, runs),
      {
        run: (conversationId, options) => {
          calls += 1;
          return pass(conversationId, options);
        },
      },
      outgoing,
      runs,
      prompts,
      settingsStub(SETTINGS),
      model,
      [channel],
      { info: () => undefined, warn: () => undefined },
    );
  /** The customer writes `text`: the message, and the turn due at once (the silence is 0). */
  const write = async (phone: string, text: string) => {
    const outcome = await new ConversationsStore(
      pool,
      allowList(),
      new AiTurnSchedule(settingsStub(SETTINGS), queue, pool),
    ).recordInbound({
      channel: 'whatsapp',
      identities: [{ kind: 'phone', externalId: phone }],
      externalId: `test-ai-replies-${randomUUID()}`,
      type: 'text',
      text,
      occurredAt: new Date(),
    });
    if (outcome.outcome === 'refused') throw new Error('refused');
    created.add(outcome.customerId);
    return outcome;
  };
  /** A new customer of the allow-list, not preexisting, who wrote `texts`; their conversation. */
  const customerWho = async (...texts: string[]) => {
    const phone = numberOf();
    listed.push(phone);
    await db.insert(whatsappContacts).values({ number: phone, preexisting: false });
    let conversationId = '';
    for (const text of texts) conversationId = (await write(phone, text)).conversationId;
    return { phone, conversationId };
  };
  /** The reply of a pass of the turn, its run recorded as part 2 records one. */
  const replyOf = async (
    conversationId: string,
    options: AiTurnOptions,
    extra: Partial<AiTurnReply> = {},
  ): Promise<AiTurnReply> => {
    const [latest] = await db
      .select({ id: messages.id })
      .from(messages)
      .where(and(eq(messages.conversationId, conversationId), eq(messages.direction, 'in')))
      .orderBy(sql`${messages.occurredAt} desc, ${messages.id} desc`)
      .limit(1);
    const runId = await runs.start({
      turnId: options.turnId,
      conversationId,
      triggerMessageId: latest!.id,
      model: 'gpt-6-luna',
      effort: 'low',
      promptVersions: {},
    });
    return {
      runId,
      text: REPLY,
      triggerMessageId: latest!.id,
      language: 'ru',
      steps: 1,
      handoff: null,
      ...extra,
    };
  };
  /** A pass that fails with `code`, its run recorded. */
  const failing =
    (code: string, status: 'failed' | 'interrupted' = 'failed', retryAfterMs?: number) =>
    async (conversationId: string, options: AiTurnOptions): Promise<AiTurnReply> => {
      const { runId } = await replyOf(conversationId, options);
      await runs.fail(runId, status, code, 10);
      throw new AiTurnError(code, status, runId, retryAfterMs);
    };
  const conversationOf = async (id: string) =>
    (await db.select().from(conversations).where(eq(conversations.id, id)))[0]!;
  const aiMessagesOf = async (conversationId: string) =>
    db
      .select()
      .from(messages)
      .where(and(eq(messages.conversationId, conversationId), eq(messages.author, 'ai')))
      .orderBy(asc(messages.createdAt), asc(messages.id));
  const notesOf = async (conversationId: string) =>
    (
      await db
        .select({ text: messages.text })
        .from(messages)
        .where(and(eq(messages.conversationId, conversationId), eq(messages.author, 'system')))
    ).map((row) => row.text);
  const turnsOf = async (conversationId: string) =>
    db
      .select()
      .from(aiTurns)
      .where(eq(aiTurns.conversationId, conversationId))
      .orderBy(asc(aiTurns.createdAt));
  const runsOf = async (conversationId: string) =>
    db
      .select()
      .from(aiRuns)
      .where(eq(aiRuns.conversationId, conversationId))
      .orderBy(asc(aiRuns.createdAt));
  /** As the queue would bring the next job: the turn is due now. */
  const dueNow = async (conversationId: string) => {
    await db
      .update(conversations)
      .set({
        aiDueAt: new Date(Date.now() - 100),
        aiSeriesStartedAt: sql`coalesce(${conversations.aiSeriesStartedAt}, now())`,
      })
      .where(eq(conversations.id, conversationId));
  };
  const near = (value: Date | null | undefined, expected: number, within = 2_000) => {
    expect(value).toBeInstanceOf(Date);
    expect(Math.abs(value!.getTime() - expected)).toBeLessThanOrEqual(within);
  };
  const presencesOf = (conversationId: string) =>
    channel.presences
      .filter((presence) => presence.conversationId === conversationId)
      .map((presence) => presence.state);

  beforeAll(async () => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    queue = new QueueService(createBoss({ pool, role: 'web' }));
    runs = new AiRunLog(db);
    prompts = new PromptsStore(db, pool);
    // What another file left of the watch of the channel (a restriction) must not hold the turns.
    [watch] = await db.select().from(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
  });

  beforeEach(() => {
    channel = new TestChannel();
    calls = 0;
    pass = (conversationId, options) => replyOf(conversationId, options);
    replies = repliesWith();
  });

  afterEach(async () => {
    vi.useRealTimers();
    if (listed.length > 0) {
      await db.delete(whatsappContacts).where(inArray(whatsappContacts.number, listed));
      // The allow-list holds 20 numbers at most: each test lists its own.
      listed.length = 0;
    }
    if (created.size === 0) return;
    const ofTest = sql`(SELECT id::text FROM conversations WHERE customer_id IN ${[...created]})`;
    await db.execute(
      sql`DELETE FROM pgboss.job WHERE name = ${AI_REPLY_QUEUE} AND singleton_key IN ${ofTest}`,
    );
    await db.execute(
      sql`DELETE FROM pgboss.job WHERE name = ${MESSAGE_SEND_QUEUE} AND data ->> 'messageId' IN (SELECT m.id::text FROM messages m WHERE m.conversation_id::text IN ${ofTest})`,
    );
    await db.delete(conversations).where(inArray(conversations.customerId, [...created]));
    await db.delete(customers).where(inArray(customers.id, [...created]));
    created.clear();
  });

  afterAll(async () => {
    if (watch !== undefined) await db.insert(channelWatch).values(watch);
    if (manager !== undefined) await pool.query('DELETE FROM managers WHERE id = $1', [manager]);
    await pool.end();
  });

  it('shows read and typing through the session of the conversation’s number (stage 10, part 54)', async () => {
    const phone = numberOf();
    listed.push(phone);
    await db.insert(whatsappContacts).values({ account: 2, number: phone, preexisting: false });
    const { conversationId } = await write(phone, 'Здравствуйте, второй номер');
    await db.update(conversations).set({ account: 2 }).where(eq(conversations.id, conversationId));

    expect(await replies.reply(conversationId)).toEqual({ outcome: 'queued' });
    expect(
      channel.presences
        .filter((presence) => presence.conversationId === conversationId)
        .map(({ state, account }) => [state, account]),
    ).toEqual([
      ['read', 2],
      ['typing', 2],
    ]);
  });

  it('answers a series of messages with one turn: read and typing first, one reply typed for what is left', async () => {
    const { conversationId } = await customerWho(
      'Здравствуйте',
      'Нужен тур в Анталью',
      'На двоих, в ноябре',
    );

    const outcome = await replies.reply(conversationId);

    expect(outcome).toEqual({ outcome: 'queued' });
    expect(calls).toBe(1);
    expect(presencesOf(conversationId)).toEqual(['read', 'typing']);
    const [reply] = await aiMessagesOf(conversationId);
    expect(reply).toMatchObject({ text: REPLY, status: 'queued', handoffFinal: false });
    const { rows } = await pool.query<{ data: { typingSince?: string } }>(
      `SELECT data FROM pgboss.job WHERE name = $1 AND data ->> 'messageId' = $2`,
      [MESSAGE_SEND_QUEUE, reply!.id],
    );
    near(new Date(rows[0]!.data.typingSince!), Date.now(), 5_000);
    expect((await runsOf(conversationId))[0]).toMatchObject({
      status: 'replied',
      replyMessageId: reply!.id,
    });
    expect((await turnsOf(conversationId))[0]).toMatchObject({ status: 'done' });
    expect(await replies.reply(conversationId)).toEqual({ outcome: 'none' });
    expect(calls).toBe(1);
  });

  it('answers the message in time after a late one with one reply, the mark lifted (stage 10, part 85)', async () => {
    const phone = numberOf();
    listed.push(phone);
    await db.insert(whatsappContacts).values({ number: phone, preexisting: false });
    const late = await new ConversationsStore(
      pool,
      allowList(),
      new AiTurnSchedule(settingsStub(SETTINGS), queue, pool),
    ).recordInbound({
      channel: 'whatsapp',
      identities: [{ kind: 'phone', externalId: phone }],
      externalId: `test-ai-replies-${randomUUID()}`,
      type: 'text',
      text: 'Есть туры в Дубай на май?',
      occurredAt: new Date(Date.now() - 40 * 60_000),
      late: true,
    });
    if (late.outcome === 'refused') throw new Error('refused');
    created.add(late.customerId);
    expect(await replies.reply(late.conversationId)).toEqual({ outcome: 'none' });
    expect(await conversationOf(late.conversationId)).toMatchObject({
      attention: 'late_message',
    });

    await write(phone, 'Алло, вы тут?');

    expect(await replies.reply(late.conversationId)).toEqual({ outcome: 'queued' });
    expect(calls).toBe(1);
    expect(await aiMessagesOf(late.conversationId)).toHaveLength(1);
    expect(await conversationOf(late.conversationId)).toMatchObject({
      attention: null,
      aiDueAt: null,
    });
    expect(await replies.reply(late.conversationId)).toEqual({ outcome: 'none' });
  });

  it('queues the list of the offers of the pass before its reply, the run pointing to the reply (stage 6, part 5g; stage 10, part 55)', async () => {
    const { conversationId } = await customerWho('Турция, двое, 7 ночей в ноябре');
    const LIST = '№1 Sunny Bay Resort 4*\nBB    Standard Room\n700 USD';
    pass = (id, options) =>
      replyOf(id, options, { list: { kind: 'hotels', text: LIST, count: 1 } });

    expect(await replies.reply(conversationId)).toEqual({ outcome: 'queued' });

    const sent = await aiMessagesOf(conversationId);
    expect(sent.map((message) => [message.type, message.text, message.status])).toEqual([
      ['text', LIST, 'queued'],
      ['text', REPLY, 'queued'],
    ]);
    expect((await runsOf(conversationId))[0]).toMatchObject({
      status: 'replied',
      replyMessageId: sent[1]!.id,
    });
  });

  it('starts over when the customer writes during the turn, and answers as it is the third time', async () => {
    const { phone, conversationId } = await customerWho('Нужен тур');
    pass = async (id, options) => {
      const reply = await replyOf(id, options);
      await write(phone, `И ещё: вопрос ${calls}`);
      return reply;
    };

    expect(await replies.reply(conversationId)).toEqual({ outcome: 'superseded' });
    await dueNow(conversationId);
    expect(await replies.reply(conversationId)).toEqual({ outcome: 'superseded' });
    await dueNow(conversationId);
    expect(await replies.reply(conversationId)).toEqual({ outcome: 'queued' });

    expect(calls).toBe(3);
    expect(await aiMessagesOf(conversationId)).toHaveLength(1);
    expect((await runsOf(conversationId)).map((run) => run.status)).toEqual([
      'superseded',
      'superseded',
      'replied',
    ]);
    expect((await turnsOf(conversationId)).map((turn) => [turn.status, turn.restarts])).toEqual([
      ['interrupted', 1],
      ['interrupted', 2],
      ['done', 2],
    ]);
    // The message written during the last pass gets a turn of its own.
    expect((await conversationOf(conversationId)).aiDueAt).not.toBeNull();
  });

  it('comes back for what is left when the customer deletes the message the turn answers', async () => {
    const { conversationId } = await customerWho('Нужен тур', 'На двоих');
    pass = async (id, options) => {
      const reply = await replyOf(id, options);
      await db
        .update(messages)
        .set({ deletedAt: new Date() })
        .where(eq(messages.id, reply.triggerMessageId!));
      const [left] = await db
        .select({ id: messages.id })
        .from(messages)
        .where(and(eq(messages.conversationId, id), eq(messages.text, 'Нужен тур')));
      // The next pass reads what is left, as AiContextBuilder reads it.
      pass = (again, options) => replyOf(again, options, { triggerMessageId: left!.id });
      return reply;
    };

    expect(await replies.reply(conversationId)).toEqual({ outcome: 'superseded' });
    near((await conversationOf(conversationId)).aiDueAt, Date.now());

    expect(await replies.reply(conversationId)).toEqual({ outcome: 'queued' });
    expect((await turnsOf(conversationId)).map((turn) => turn.status)).toEqual([
      'interrupted',
      'done',
    ]);
  });

  it('answers once a message stored after the take, before the pass read the history', async () => {
    const { phone, conversationId } = await customerWho('Нужен тур');
    pass = async (id, options) => {
      if (calls === 1) await write(phone, 'На двоих');
      return replyOf(id, options);
    };

    expect(await replies.reply(conversationId)).toEqual({ outcome: 'queued' });
    expect(await replies.reply(conversationId)).toEqual({ outcome: 'none' });
    expect(await aiMessagesOf(conversationId)).toHaveLength(1);
  });

  it('runs one turn for two jobs of one conversation at once', async () => {
    const { conversationId } = await customerWho('Нужен тур');
    const gate = Promise.withResolvers<void>();
    pass = async (id, options) => {
      await gate.promise;
      return replyOf(id, options);
    };

    const first = replies.reply(conversationId);
    await vi.waitFor(() => expect(calls).toBe(1));
    const second = await replies.reply(conversationId);
    gate.resolve();

    expect(second).toEqual({ outcome: 'later:busy' });
    expect(await first).toEqual({ outcome: 'queued' });
    expect(calls).toBe(1);
    expect(await aiMessagesOf(conversationId)).toHaveLength(1);
  });

  it('tries a failed turn once more, then hands the conversation to a manager with the text of service.handoff', async () => {
    const { conversationId } = await customerWho('Нужен тур');
    pass = failing('model_unavailable');
    const before = Date.now();

    expect(await replies.reply(conversationId)).toEqual({ outcome: 'retry' });
    const waiting = await conversationOf(conversationId);
    expect(waiting).toMatchObject({ mode: 'ai', aiFailures: 1 });
    near(waiting.aiDueAt, before + 10_000);
    expect(presencesOf(conversationId)).toEqual(['read', 'typing', 'paused']);
    await dueNow(conversationId);

    expect(await replies.reply(conversationId)).toEqual({ outcome: 'handed-over' });

    // Stage 10, part 30: the term of the manager's answer in place of the mark, by the hours now.
    const template = (await prompts.active()).get('service.handoff')!.content;
    const { workHours, offHours } = DEFINITIONS['business.replyPromise'].default;
    expect(template).toContain(REPLY_PROMISE_MARK);
    expect(await aiMessagesOf(conversationId)).toMatchObject([
      { status: 'queued', handoffFinal: true },
    ]);
    // Stage 10, part 55: outside the hours the next opening in place of {когда}.
    const [head, tail] = handoffText(template, '\u0000').split('\u0000') as [string, string];
    const said = (await aiMessagesOf(conversationId))[0]!.text ?? '';
    expect(said.startsWith(head) && said.endsWith(tail)).toBe(true);
    expect(said.slice(head.length, said.length - tail.length)).toMatch(
      promiseOf({ workHours, offHours }),
    );
    expect(await conversationOf(conversationId)).toMatchObject({
      mode: 'human',
      aiFailures: 0,
      aiDueAt: null,
    });
    expect(await notesOf(conversationId)).toEqual([
      'AI дважды не смог ответить — диалог передан менеджеру.',
    ]);
    expect((await turnsOf(conversationId)).map((turn) => turn.status)).toEqual([
      'failed',
      'failed',
    ]);
  });

  it('marks the conversation for a manager when the hand-over after two failures cannot be written', async () => {
    const { conversationId } = await customerWho('Нужен тур');
    pass = failing('model_unavailable');
    expect(await replies.reply(conversationId)).toEqual({ outcome: 'retry' });
    await dueNow(conversationId);
    const real = new OutgoingMessages(pool, allowList(), queue, settingsStub(SETTINGS));
    // The transaction of the hand-over fails (the database is gone at that moment); the rest works.
    const outgoing = {
      queueReply: (...args: Parameters<OutgoingMessages['queueReply']>) =>
        args[0].author === 'ai' && args[0].handoff !== undefined
          ? Promise.reject(new Error('the database is gone'))
          : real.queueReply(...args),
    } as unknown as OutgoingMessages;
    replies = repliesWith(undefined, outgoing);

    await expect(replies.reply(conversationId)).rejects.toThrow('the database is gone');

    expect(await conversationOf(conversationId)).toMatchObject({
      mode: 'ai',
      attention: 'ai_failed',
      aiDueAt: null,
    });
    expect(await aiMessagesOf(conversationId)).toEqual([]);
    expect(presencesOf(conversationId).at(-1)).toBe('paused');
    // The repeat of the job finds nothing due: the mark is what keeps the conversation in sight.
    expect(await repliesWith().reply(conversationId)).toEqual({ outcome: 'none' });
    expect(await conversationOf(conversationId)).toMatchObject({ attention: 'ai_failed' });
  });

  it('hands over at once when the pass failed after it made a lead', async () => {
    const { conversationId } = await customerWho('Беру первый, Айгуль');
    pass = async (id, options) => {
      const { runId } = await replyOf(id, options);
      await runs.fail(runId, 'failed', 'model_unavailable', 10);
      const error = new AiTurnError('model_unavailable', 'failed', runId);
      error.handoff = { reason: 'lead', leadId: randomUUID() };
      throw error;
    };

    expect(await replies.reply(conversationId)).toEqual({ outcome: 'handed-over' });

    expect(await conversationOf(conversationId)).toMatchObject({ mode: 'human' });
    expect(await notesOf(conversationId)).toEqual(['Создана заявка — диалог передан менеджеру.']);
  });

  it('waits as long as OpenAI asks, without counting a failure', async () => {
    const { conversationId } = await customerWho('Нужен тур');
    pass = failing('model_rate_limited', 'interrupted', 3_000);
    const before = Date.now();

    expect(await replies.reply(conversationId)).toEqual({ outcome: 'rate-limited' });

    const conversation = await conversationOf(conversationId);
    expect(conversation).toMatchObject({ aiFailures: 0 });
    near(conversation.aiDueAt, before + 3_000);
    expect((await turnsOf(conversationId))[0]).toMatchObject({ status: 'interrupted' });
  });

  it('interrupts the turn when the worker stops, and leaves it due again with its job', async () => {
    const { conversationId } = await customerWho('Нужен тур');
    pass = async (id, options) => {
      const { runId } = await replyOf(id, options);
      await new Promise<void>((resolve) => {
        options.signal!.addEventListener('abort', () => resolve(), { once: true });
      });
      await runs.fail(runId, 'interrupted', null, 10);
      throw new AiTurnError('cancelled', 'interrupted', runId);
    };
    const before = Date.now();

    const running = replies.reply(conversationId);
    await vi.waitFor(() => expect(calls).toBe(1));
    replies.beforeApplicationShutdown();

    expect(await running).toEqual({ outcome: 'interrupted' });
    expect(await aiMessagesOf(conversationId)).toEqual([]);
    expect((await turnsOf(conversationId))[0]).toMatchObject({ status: 'interrupted' });
    const conversation = await conversationOf(conversationId);
    expect(conversation.aiFailures).toBe(0);
    near(conversation.aiDueAt, before + 5_000);
    const { rows } = await pool.query(
      'SELECT 1 FROM pgboss.job WHERE name = $1 AND singleton_key = $2',
      [AI_REPLY_QUEUE, conversationId],
    );
    expect(rows).toHaveLength(1);
  });

  it('stops a turn that ran the daily limit out, and calls a manager', async () => {
    const { conversationId } = await customerWho('Нужен тур');
    pass = async (id, options) => {
      const { runId } = await replyOf(id, options);
      await runs.fail(runId, 'interrupted', 'budget', 10);
      throw new AiTurnError('budget', 'interrupted', runId);
    };

    expect(await replies.reply(conversationId)).toEqual({ outcome: 'skipped:budget' });

    expect(await aiMessagesOf(conversationId)).toEqual([]);
    expect((await turnsOf(conversationId))[0]).toMatchObject({ status: 'done' });
    expect(await conversationOf(conversationId)).toMatchObject({
      attention: 'ai_budget',
      aiDueAt: null,
    });
    expect(presencesOf(conversationId)).toEqual(['read', 'typing', 'paused']);
  });

  it('gives the reply up when a manager took the conversation during the turn', async () => {
    const { conversationId } = await customerWho('Нужен тур');
    pass = async (id, options) => {
      const reply = await replyOf(id, options);
      await new ConversationModes(pool).takeOver(id, await managerId());
      return reply;
    };

    expect(await replies.reply(conversationId)).toEqual({ outcome: 'not-queued:not-ai' });

    expect(await aiMessagesOf(conversationId)).toEqual([]);
    expect((await turnsOf(conversationId))[0]).toMatchObject({ status: 'done' });
    expect((await runsOf(conversationId))[0]).toMatchObject({
      status: 'interrupted',
      error: 'reply_not-ai',
    });
    expect(presencesOf(conversationId)).toEqual(['read', 'typing', 'paused']);
  });

  it('queues nothing for a turn another job took over', async () => {
    const { conversationId } = await customerWho('Нужен тур');
    pass = async (id, options) => {
      const reply = await replyOf(id, options);
      await db
        .update(aiTurns)
        .set({ status: 'interrupted', finishedAt: new Date() })
        .where(eq(aiTurns.id, options.turnId));
      return reply;
    };

    expect(await replies.reply(conversationId)).toEqual({ outcome: 'lost' });
    expect(await aiMessagesOf(conversationId)).toEqual([]);
  });

  it('renews the lease and shows typing again while the turn runs, and stops a turn it lost', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const { conversationId } = await customerWho('Нужен тур');
    pass = async (id, options) => {
      const { runId } = await replyOf(id, options);
      await db
        .update(aiTurns)
        .set({ leaseUntil: new Date(Date.now() + 1_000) })
        .where(eq(aiTurns.id, options.turnId));
      vi.advanceTimersByTime(TYPING_REFRESH_MS);
      await vi.waitFor(async () => {
        const [turn] = await db.select().from(aiTurns).where(eq(aiTurns.id, options.turnId));
        expect(turn!.leaseUntil.getTime()).toBeGreaterThan(Date.now() + 30_000);
      });
      await vi.waitFor(() =>
        expect(presencesOf(id).filter((state) => state === 'typing').length).toBeGreaterThan(1),
      );
      // Another job takes the turn over: the next refresh finds it lost and stops the pass.
      await db
        .update(aiTurns)
        .set({ status: 'interrupted', finishedAt: new Date() })
        .where(eq(aiTurns.id, options.turnId));
      vi.advanceTimersByTime(TYPING_REFRESH_MS);
      await vi.waitFor(() => expect(options.signal!.aborted).toBe(true));
      await runs.fail(runId, 'interrupted', null, 10);
      throw new AiTurnError('cancelled', 'interrupted', runId);
    };

    expect(await replies.reply(conversationId)).toEqual({ outcome: 'lost' });
    expect(await aiMessagesOf(conversationId)).toEqual([]);
  });

  it('does not take a turn without a key of the model: the conversation waits for a manager', async () => {
    const { conversationId } = await customerWho('Нужен тур');

    expect(await repliesWith(new NoKeyModelClient()).reply(conversationId)).toEqual({
      outcome: 'skipped:no_key',
    });

    expect(calls).toBe(0);
    expect(await conversationOf(conversationId)).toMatchObject({
      attention: 'ai_no_key',
      aiDueAt: null,
    });
  });
});
