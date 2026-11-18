import { randomUUID } from 'node:crypto';
import { eq, inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { AiRunLog } from '../src/ai/ai-run-log.js';
import {
  AI_FAILURES_BEFORE_HANDOFF,
  AiTurns,
  bishkekDayStart,
  type TakeConditions,
  type TakenTurn,
  TURN_BUSY_WAIT_MS,
  TURN_LEASE_MS,
  UNCHECKED_WAIT_MS,
} from '../src/ai/ai-turns.js';
import { loadConfig } from '../src/config/config.js';
import { ContactPolicy } from '../src/conversations/contact-policy.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import { createDb, createPool, type Db, withTransaction } from '../src/db/client.js';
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
import { AI_REPLY_QUEUE } from '../src/queue/queues.js';
import { SettingsService } from '../src/settings/settings.service.js';

/** A number of this file: tests of other files never list it. */
const numberOf = () => `9961${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const CONDITIONS: TakeConditions = {
  enabled: true,
  keyed: true,
  dailyBudgetUsd: 100,
  maxReplyAgeMinutes: 30,
};

describe('bishkekDayStart', () => {
  it('starts the day of the daily limit at midnight in Bishkek', () => {
    expect(bishkekDayStart(new Date('2026-10-13T20:30:00Z')).toISOString()).toBe(
      '2026-10-13T18:00:00.000Z',
    );
    expect(bishkekDayStart(new Date('2026-10-13T17:59:00Z')).toISOString()).toBe(
      '2026-10-12T18:00:00.000Z',
    );
  });
});

/**
 * One turn of the AI per conversation (spec, section 7; stage 4, part 4): the job takes it when it
 * is due, under a lease, unless the turn must not start; its endings, each once.
 */
describe('the turns of the AI', () => {
  let pool: pg.Pool;
  let db: Db;
  let queue: QueueService;
  let turns: AiTurns;
  let runs: AiRunLog;
  const listed: string[] = [];
  const created = new Set<string>();
  let watch: ChannelWatchRow | undefined;

  /** A conversation of the AI whose customer wrote `minutesAgo` ago, its turn due now. */
  const due = async (
    options: { minutesAgo?: number; preexisting?: boolean | null; listed?: boolean } = {},
  ) => {
    const phone = numberOf();
    if (options.listed !== false) listed.push(phone);
    const allowList = new ContactPolicy(
      new SettingsService(
        { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: [phone] }]) },
        { warn: () => undefined },
      ),
    );
    const at = new Date(Date.now() - (options.minutesAgo ?? 0) * 60_000 - 1_000);
    const outcome = await new ConversationsStore(pool, allowList).recordInbound({
      channel: 'whatsapp',
      identities: [{ kind: 'phone', externalId: phone }],
      externalId: `test-ai-turns-${randomUUID()}`,
      type: 'text',
      text: 'Нужен тур в Анталью',
      occurredAt: at,
    });
    if (outcome.outcome === 'refused') throw new Error('refused');
    created.add(outcome.customerId);
    await db
      .update(conversations)
      .set({ aiDueAt: new Date(Date.now() - 500), aiSeriesStartedAt: at })
      .where(eq(conversations.id, outcome.conversationId));
    await db
      .insert(whatsappContacts)
      .values({
        number: phone,
        preexisting: options.preexisting === undefined ? false : options.preexisting,
      })
      .onConflictDoNothing();
    return { conversationId: outcome.conversationId, customerId: outcome.customerId, phone, at };
  };
  const conversationOf = async (id: string) =>
    (await db.select().from(conversations).where(eq(conversations.id, id)))[0]!;
  const turnsOf = async (conversationId: string) =>
    db
      .select()
      .from(aiTurns)
      .where(eq(aiTurns.conversationId, conversationId))
      .orderBy(aiTurns.createdAt);
  const jobsOf = async (conversationId: string) =>
    (
      await pool.query<{ state: string; start_after: Date }>(
        'SELECT state, start_after FROM pgboss.job WHERE name = $1 AND singleton_key = $2 ORDER BY created_on',
        [AI_REPLY_QUEUE, conversationId],
      )
    ).rows;
  const taken = async (conversationId: string, conditions = CONDITIONS) => {
    const outcome = await turns.take(conversationId, conditions);
    if (outcome.kind !== 'taken') throw new Error(`not taken: ${JSON.stringify(outcome)}`);
    return outcome.turn;
  };
  const runOf = async (turn: TakenTurn) =>
    runs.start({
      turnId: turn.id,
      conversationId: turn.conversationId,
      triggerMessageId: null,
      model: 'gpt-6-luna',
      effort: 'low',
      promptVersions: {},
    });
  const near = (value: Date | null | undefined, expected: number, within = 2_000) => {
    expect(value).toBeInstanceOf(Date);
    expect(Math.abs(value!.getTime() - expected)).toBeLessThanOrEqual(within);
  };

  beforeAll(async () => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    queue = new QueueService(createBoss({ pool, role: 'web' }));
    runs = new AiRunLog(db);
    const allowList = new ContactPolicy(
      new SettingsService(
        { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: listed }]) },
        { warn: () => undefined },
      ),
    );
    turns = new AiTurns(pool, allowList, queue, runs);
    // What another file left of the watch of the channel (a restriction) must not hold the turns.
    [watch] = await db.select().from(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
  });

  afterEach(async () => {
    await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
    if (listed.length > 0) {
      await db.delete(whatsappContacts).where(inArray(whatsappContacts.number, listed));
      // The allow-list holds 20 numbers at most: each test lists its own.
      listed.length = 0;
    }
    if (created.size === 0) return;
    await db.execute(
      sql`DELETE FROM pgboss.job WHERE name = ${AI_REPLY_QUEUE} AND singleton_key IN (SELECT id::text FROM conversations WHERE customer_id IN ${[...created]})`,
    );
    await db.delete(conversations).where(inArray(conversations.customerId, [...created]));
    await db.delete(customers).where(inArray(customers.id, [...created]));
    created.clear();
  });

  afterAll(async () => {
    if (watch !== undefined) await db.insert(channelWatch).values(watch);
    await pool.end();
  });

  describe('taking a turn', () => {
    it('takes it once it is due: nothing due any more, a lease, its listed number', async () => {
      const { conversationId, phone } = await due();
      const before = Date.now();

      const turn = await taken(conversationId);

      expect(turn).toMatchObject({
        conversationId,
        channel: 'whatsapp',
        numbers: [phone],
        restarts: 0,
        resumed: false,
      });
      expect(await conversationOf(conversationId)).toMatchObject({
        aiDueAt: null,
        aiSeriesStartedAt: null,
      });
      const [row] = await turnsOf(conversationId);
      expect(row).toMatchObject({ id: turn.id, status: 'running', finishedAt: null });
      near(row!.leaseUntil, before + TURN_LEASE_MS);
    });

    it('puts a job that came early off to the time the turn is due', async () => {
      const { conversationId } = await due();
      const at = new Date(Date.now() + 20_000);
      await db
        .update(conversations)
        .set({ aiDueAt: at })
        .where(eq(conversations.id, conversationId));

      const outcome = await turns.take(conversationId, CONDITIONS);

      expect(outcome).toEqual({ kind: 'later', at, reason: 'due' });
      expect(await jobsOf(conversationId)).toEqual([{ state: 'created', start_after: at }]);
      expect(await turnsOf(conversationId)).toEqual([]);
    });

    it('lets two jobs of one conversation at once take one turn: the other waits for it', async () => {
      const { conversationId } = await due();
      const before = Date.now();

      const outcomes = await Promise.all([
        turns.take(conversationId, CONDITIONS),
        turns.take(conversationId, CONDITIONS),
      ]);

      expect(outcomes.map((outcome) => outcome.kind).sort()).toEqual(['later', 'taken']);
      const later = outcomes.find((outcome) => outcome.kind === 'later');
      // Nothing waits for an answer but the turn now running: the other looks again at its end.
      expect(later).toMatchObject({ reason: 'busy' });
      near((later as { at: Date }).at, before + TURN_LEASE_MS + TURN_BUSY_WAIT_MS);
      expect(await turnsOf(conversationId)).toHaveLength(1);
    });

    it('looks again in two seconds when the customer wrote while the turn is held', async () => {
      const { conversationId } = await due();
      await taken(conversationId);
      await db
        .update(conversations)
        .set({ aiDueAt: new Date(Date.now() - 100), aiSeriesStartedAt: new Date() })
        .where(eq(conversations.id, conversationId));
      const before = Date.now();

      const outcome = await turns.take(conversationId, CONDITIONS);

      expect(outcome).toMatchObject({ kind: 'later', reason: 'busy' });
      near((outcome as { at: Date }).at, before + TURN_BUSY_WAIT_MS);
      expect((await conversationOf(conversationId)).aiDueAt).not.toBeNull();
    });

    it('does nothing for a repeated job: no turn is due or running', async () => {
      const { conversationId } = await due();
      const turn = await taken(conversationId);
      await turns.end(turn, 'done');

      expect(await turns.take(conversationId, CONDITIONS)).toEqual({ kind: 'none' });
      expect(await turnsOf(conversationId)).toHaveLength(1);
    });

    it('takes over a turn whose job no longer holds it, and closes what that job left running', async () => {
      const { conversationId } = await due();
      const first = await taken(conversationId);
      const orphan = await runOf(first);
      await db
        .update(aiTurns)
        .set({ leaseUntil: new Date(Date.now() - 1_000), restarts: 1 })
        .where(eq(aiTurns.id, first.id));

      const second = await taken(conversationId);

      expect(second).toMatchObject({ restarts: 1, resumed: true });
      expect(second.id).not.toBe(first.id);
      const [old, now] = await turnsOf(conversationId);
      expect(old).toMatchObject({ id: first.id, status: 'interrupted' });
      expect(old!.finishedAt).toBeInstanceOf(Date);
      expect(now).toMatchObject({ id: second.id, status: 'running', restarts: 1 });
      const [run] = await db.select().from(aiRuns).where(eq(aiRuns.id, orphan));
      expect(run).toMatchObject({ status: 'interrupted' });
      expect(run!.finishedAt).toBeInstanceOf(Date);
    });

    it('notes the consent of a customer who writes on after a reply of the AI', async () => {
      const first = await due();
      const second = await due();
      await db.insert(messages).values({
        conversationId: second.conversationId,
        channel: 'whatsapp',
        direction: 'out',
        author: 'ai',
        type: 'text',
        text: 'Здравствуйте! Я ассистент турфирмы.',
        status: 'sent',
        externalId: `test-ai-turns-${randomUUID()}`,
        occurredAt: new Date(second.at.getTime() - 60_000),
      });

      await taken(first.conversationId);
      await taken(second.conversationId);

      const consents = await db
        .select({ id: customers.id, consentAt: customers.consentAt })
        .from(customers)
        .where(inArray(customers.id, [first.customerId, second.customerId]));
      expect(consents.find((row) => row.id === first.customerId)!.consentAt).toBeNull();
      expect(consents.find((row) => row.id === second.customerId)!.consentAt).toBeInstanceOf(Date);
    });
  });

  describe('a turn that does not start', () => {
    it.each([
      ['not_ai', { mode: 'human' as const }],
      ['closed', { status: 'closed' as const }],
      // A mark of a late message is lifted by one in time (stage 9, part 3): another kind here.
      ['attention', { attention: 'ai_failed' as const, attentionAt: new Date() }],
    ])(
      'does not start when the conversation is %s, and nothing is due any more',
      async (reason, set) => {
        const { conversationId } = await due();
        await db.update(conversations).set(set).where(eq(conversations.id, conversationId));
        const before = await conversationOf(conversationId);

        expect(await turns.take(conversationId, CONDITIONS)).toEqual({ kind: 'skipped', reason });

        expect(await conversationOf(conversationId)).toMatchObject({
          aiDueAt: null,
          attention: before.attention,
        });
        expect(await turnsOf(conversationId)).toEqual([]);
      },
    );

    it('does not start while the AI is off, or for a contact taken off the allow-list', async () => {
      const off = await due();
      const unlisted = await due({ listed: false });

      expect(await turns.take(off.conversationId, { ...CONDITIONS, enabled: false })).toEqual({
        kind: 'skipped',
        reason: 'disabled',
      });
      expect(await turns.take(unlisted.conversationId, CONDITIONS)).toEqual({
        kind: 'skipped',
        reason: 'not_listed',
      });
      for (const { conversationId } of [off, unlisted]) {
        expect(await conversationOf(conversationId)).toMatchObject({
          aiDueAt: null,
          attention: null,
        });
      }
    });

    it('marks the conversation for a manager when the message is too old for the AI', async () => {
      const { conversationId } = await due({ minutesAgo: 31 });

      expect(await turns.take(conversationId, CONDITIONS)).toEqual({
        kind: 'skipped',
        reason: 'late',
      });
      expect(await conversationOf(conversationId)).toMatchObject({
        aiDueAt: null,
        attention: 'late_message',
      });
    });

    it('marks it when the worker has no key of the model, or the AI spent its daily limit', async () => {
      const noKey = await due();
      const spent = await due();
      const turn = await taken(spent.conversationId);
      const run = await runOf(turn);
      await db.update(aiRuns).set({ costUsd: 1 }).where(eq(aiRuns.id, run));
      await turns.end(turn, 'done');
      await db
        .update(conversations)
        .set({ aiDueAt: new Date(), aiSeriesStartedAt: new Date() })
        .where(eq(conversations.id, spent.conversationId));

      expect(await turns.take(noKey.conversationId, { ...CONDITIONS, keyed: false })).toEqual({
        kind: 'skipped',
        reason: 'no_key',
      });
      expect(await turns.take(spent.conversationId, { ...CONDITIONS, dailyBudgetUsd: 1 })).toEqual({
        kind: 'skipped',
        reason: 'budget',
      });
      expect(await conversationOf(noKey.conversationId)).toMatchObject({ attention: 'ai_no_key' });
      expect(await conversationOf(spent.conversationId)).toMatchObject({ attention: 'ai_budget' });
    });

    it('marks a contact found preexisting after its conversation opened, not one a manager gave back to the AI', async () => {
      const found = await due({ preexisting: true });
      const given = await due({ preexisting: true });
      await db
        .update(conversations)
        .set({ modeChangedAt: new Date() })
        .where(eq(conversations.id, given.conversationId));

      expect(await turns.take(found.conversationId, CONDITIONS)).toEqual({
        kind: 'skipped',
        reason: 'preexisting',
      });
      expect(await conversationOf(found.conversationId)).toMatchObject({
        attention: 'preexisting',
      });
      expect((await turns.take(given.conversationId, CONDITIONS)).kind).toBe('taken');
    });

    it('waits while WAHA has not said whether the contact is preexisting, keeping the turn due', async () => {
      const { conversationId } = await due({ preexisting: null });
      const before = Date.now();

      const outcome = await turns.take(conversationId, CONDITIONS);

      expect(outcome).toMatchObject({ kind: 'later', reason: 'unchecked' });
      near((outcome as { at: Date }).at, before + UNCHECKED_WAIT_MS);
      expect((await conversationOf(conversationId)).aiDueAt).not.toBeNull();
      expect(await jobsOf(conversationId)).toHaveLength(1);
    });

    it('waits while WhatsApp restricts new contacts, for a new contact only and no longer than the message stays fresh', async () => {
      const fresh = await due({ minutesAgo: 25 });
      const known = await due();
      await db.insert(messages).values({
        conversationId: known.conversationId,
        channel: 'whatsapp',
        direction: 'out',
        author: 'manager',
        type: 'text',
        text: 'Здравствуйте',
        status: 'sent',
        externalId: `test-ai-turns-${randomUUID()}`,
        occurredAt: new Date(known.at.getTime() - 60_000),
      });
      await db.delete(channelWatch).where(eq(channelWatch.channel, 'whatsapp'));
      await db.insert(channelWatch).values({
        channel: 'whatsapp',
        session: 'WORKING',
        sessionSince: new Date(),
        restriction: 'timelock',
        restrictedUntil: new Date(Date.now() + 60 * 60_000),
        checkedAt: new Date(),
      });

      const outcome = await turns.take(fresh.conversationId, CONDITIONS);

      expect(outcome).toMatchObject({ kind: 'later', reason: 'restricted' });
      // Not the ten minutes of the restriction: the message is old for the AI five minutes from now.
      near((outcome as { at: Date }).at, fresh.at.getTime() + 30 * 60_000 + 1_000);
      expect((await turns.take(known.conversationId, CONDITIONS)).kind).toBe('taken');
    });
  });

  describe('the end of a turn', () => {
    it('renews the lease of a turn still running, and of no other', async () => {
      const { conversationId } = await due();
      const turn = await taken(conversationId);
      await db
        .update(aiTurns)
        .set({ leaseUntil: new Date(Date.now() + 1_000) })
        .where(eq(aiTurns.id, turn.id));
      const before = Date.now();

      expect(await turns.renew(turn.id)).toBe(true);
      near((await turnsOf(conversationId))[0]!.leaseUntil, before + TURN_LEASE_MS);
      await turns.end(turn, 'done');
      expect(await turns.renew(turn.id)).toBe(false);
    });

    it('ends a turn whose conversation a manager took or closed, instead of renewing it', async () => {
      const { conversationId } = await due();
      const turn = await taken(conversationId);
      await db
        .update(conversations)
        .set({ mode: 'human' })
        .where(eq(conversations.id, conversationId));

      expect(await turns.renew(turn.id)).toBe(false);
      expect((await turnsOf(conversationId))[0]).toMatchObject({ status: 'done' });
    });

    it("finishes in the reply's transaction: the failures in a row are over, the language is kept", async () => {
      const { conversationId, customerId } = await due();
      const turn = await taken(conversationId);
      await db
        .update(conversations)
        .set({ aiFailures: 1 })
        .where(eq(conversations.id, conversationId));

      expect(await withTransaction(pool, (tx) => turns.finishIn(tx, turn, 'ky'))).toBe(true);
      expect(await withTransaction(pool, (tx) => turns.finishIn(tx, turn, 'ky'))).toBe(false);

      expect(await conversationOf(conversationId)).toMatchObject({ aiFailures: 0 });
      expect((await turnsOf(conversationId))[0]).toMatchObject({ status: 'done' });
      const [customer] = await db.select().from(customers).where(eq(customers.id, customerId));
      expect(customer!.language).toBe('ky');
    });

    it('starts a turn over when the customer wrote during it: the lease is given back, the restart counted', async () => {
      const { conversationId } = await due();
      const turn = await taken(conversationId);
      const run = await runOf(turn);
      await db
        .update(conversations)
        .set({ aiDueAt: new Date(Date.now() - 100), aiSeriesStartedAt: new Date() })
        .where(eq(conversations.id, conversationId));

      expect(await turns.restart(turn, run)).toBe(true);
      expect(await turns.restart(turn, run)).toBe(true);
      const again = await taken(conversationId);

      expect(again).toMatchObject({ restarts: 2, resumed: true });
      const [superseded] = await db.select().from(aiRuns).where(eq(aiRuns.id, run));
      expect(superseded).toMatchObject({ status: 'superseded', replyMessageId: null });
    });

    it('ends a turn put off with its job: due again when the worker is back', async () => {
      const { conversationId } = await due();
      const turn = await taken(conversationId);
      const at = new Date(Date.now() + 5_000);

      expect(await turns.end(turn, 'interrupted', at)).toBe(true);
      expect(await turns.end(turn, 'interrupted', at)).toBe(false);

      expect((await turnsOf(conversationId))[0]).toMatchObject({ status: 'interrupted' });
      expect(await conversationOf(conversationId)).toMatchObject({ aiDueAt: at });
      expect(await jobsOf(conversationId)).toEqual([{ state: 'created', start_after: at }]);
    });

    it('tries a failed turn once more, and counts the second failure in a row without a retry', async () => {
      const { conversationId } = await due();
      const first = await taken(conversationId);
      const retryAt = new Date(Date.now() + 10_000);

      expect(await turns.fail(first, retryAt)).toBe(1);
      expect(await turns.fail(first, retryAt)).toBeNull();
      expect(await conversationOf(conversationId)).toMatchObject({
        aiDueAt: retryAt,
        aiFailures: 1,
      });
      await db
        .update(conversations)
        .set({ aiDueAt: new Date(Date.now() - 100) })
        .where(eq(conversations.id, conversationId));
      const second = await taken(conversationId);

      expect(await turns.fail(second, new Date(Date.now() + 10_000))).toBe(
        AI_FAILURES_BEFORE_HANDOFF,
      );

      expect(await conversationOf(conversationId)).toMatchObject({ aiDueAt: null, aiFailures: 2 });
      expect((await turnsOf(conversationId)).map((row) => row.status)).toEqual([
        'failed',
        'failed',
      ]);
      await withTransaction(pool, (tx) => turns.handedOverIn(tx, conversationId));
      expect(await conversationOf(conversationId)).toMatchObject({ aiDueAt: null, aiFailures: 0 });
    });

    it('tries again as many times as `ai.failuresBeforeHandoff` says (stage 10, part 11)', async () => {
      const { conversationId } = await due();
      const first = await taken(conversationId);

      expect(await turns.fail(first, new Date(Date.now() + 10_000), 3)).toBe(1);
      await db
        .update(conversations)
        .set({ aiDueAt: new Date(Date.now() - 100) })
        .where(eq(conversations.id, conversationId));
      const second = await taken(conversationId);
      const retryAt = new Date(Date.now() + 10_000);

      // The second failure of three is retried; with the default of two it would not be.
      expect(await turns.fail(second, retryAt, 3)).toBe(2);
      expect(await conversationOf(conversationId)).toMatchObject({
        aiDueAt: retryAt,
        aiFailures: 2,
      });
    });
  });

  it('starts no turn of a conversation that is gone', async () => {
    expect(await turns.take(randomUUID(), CONDITIONS)).toEqual({
      kind: 'skipped',
      reason: 'missing',
    });
  });
});
