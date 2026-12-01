import { randomUUID } from 'node:crypto';
import { AI_MODELS, aiCostUsd } from '@amin/contracts';
import { eq, inArray } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { AiRunLog, usageOf } from '../src/ai/ai-run-log.js';
import { scriptedUsage } from '../src/ai/scripted-model-client.js';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import {
  aiRuns,
  aiToolTraces,
  aiTurns,
  conversations,
  customers,
  messages,
  toolCalls,
} from '../src/db/schema.js';

const LUNA = AI_MODELS[0];

describe('the record of a pass of the AI', () => {
  let pool: pg.Pool;
  let db: Db;
  let log: AiRunLog;
  const created: string[] = [];

  beforeAll(() => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    log = new AiRunLog(db);
  });

  afterEach(async () => {
    if (created.length === 0) return;
    await db.delete(conversations).where(inArray(conversations.customerId, created));
    await db.delete(customers).where(inArray(customers.id, created));
    created.length = 0;
  });

  afterAll(async () => {
    await pool.end();
  });

  /** A conversation with a running turn and a customer's message: what a pass starts from. */
  const turn = async () => {
    const [customer] = await db.insert(customers).values({}).returning();
    created.push(customer!.id);
    const [conversation] = await db
      .insert(conversations)
      .values({ customerId: customer!.id, channel: 'whatsapp', mode: 'ai' })
      .returning();
    const [row] = await db
      .insert(aiTurns)
      .values({ conversationId: conversation!.id, leaseUntil: new Date(Date.now() + 60_000) })
      .returning();
    const [message] = await db
      .insert(messages)
      .values({
        conversationId: conversation!.id,
        channel: 'whatsapp',
        direction: 'in',
        author: 'customer',
        type: 'text',
        text: 'Хочу в Турцию',
        status: 'received',
        externalId: `test-ai-run-log-${randomUUID()}`,
        occurredAt: new Date(),
      })
      .returning();
    return { conversationId: conversation!.id, turnId: row!.id, messageId: message!.id };
  };
  const start = async () => {
    const one = await turn();
    const runId = await log.start({
      turnId: one.turnId,
      conversationId: one.conversationId,
      triggerMessageId: one.messageId,
      model: LUNA.id,
      effort: 'low',
      promptVersions: { 'system.role': 1, 'system.sales': 1 },
    });
    return { ...one, runId };
  };
  const runOf = async (id: string) => (await db.select().from(aiRuns).where(eq(aiRuns.id, id)))[0]!;

  it('reads the tokens of a response, and counts none of a response without them', () => {
    expect(
      usageOf(scriptedUsage(5_000, 300, { cached: 4_000, cacheWrite: 600, reasoning: 120 })),
    ).toEqual({
      inputTokens: 5_000,
      cacheReadTokens: 4_000,
      cacheWriteTokens: 600,
      outputTokens: 300,
      reasoningTokens: 120,
    });
    expect(usageOf(undefined)).toEqual({
      inputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      outputTokens: 0,
      reasoningTokens: 0,
    });
  });

  it('adds every response of a pass: its steps, its tokens and what they cost', async () => {
    const { runId, messageId } = await start();
    const first = scriptedUsage(5_000, 300, { cacheWrite: 4_500, reasoning: 100 });
    const second = scriptedUsage(6_500, 200, { cached: 4_500, cacheWrite: 1_500 });

    const one = await log.addResponse(runId, LUNA, first);
    const two = await log.addResponse(runId, LUNA, second);

    const run = await runOf(runId);
    expect(run).toMatchObject({
      status: 'running',
      steps: 2,
      inputTokens: 11_500,
      cacheReadTokens: 4_500,
      cacheWriteTokens: 6_000,
      outputTokens: 500,
      reasoningTokens: 100,
      triggerMessageId: messageId,
      model: 'gpt-6-luna',
      effort: 'low',
      promptVersions: { 'system.role': 1, 'system.sales': 1 },
      finishedAt: null,
    });
    expect(one.costUsd).toBe(aiCostUsd(LUNA, usageOf(first)));
    expect(run.costUsd).toBeCloseTo(one.costUsd + two.costUsd, 8);
    expect(run.costUsd).toBeCloseTo(0.0007625 + 0.0003825, 8);
  });

  it('records the calls of tools with their input, output and code', async () => {
    const { runId } = await start();

    await log.addToolCall({
      aiRunId: runId,
      step: 1,
      name: 'search_tours',
      input: { country: 'Турция' },
      output: { status: 'found', found: 2 },
      durationMs: 1_234.6,
    });
    await log.addToolCall({
      aiRunId: runId,
      step: 2,
      name: 'get_offer_details',
      input: { offer: '№9' },
      output: { error: 'unknown_offer' },
      error: 'unknown_offer',
      durationMs: 3,
    });

    const rows = await db
      .select()
      .from(toolCalls)
      .where(eq(toolCalls.aiRunId, runId))
      .orderBy(toolCalls.step);
    expect(rows).toMatchObject([
      {
        step: 1,
        name: 'search_tours',
        status: 'ok',
        error: null,
        durationMs: 1_235,
        output: { found: 2 },
      },
      {
        step: 2,
        name: 'get_offer_details',
        status: 'error',
        error: 'unknown_offer',
        input: { offer: '№9' },
      },
    ]);
  });

  it('traces every call without the customer’s data, of the test chat and of an erased customer too (stage 10, part 49)', async () => {
    const { runId } = await start();
    await log.addToolCall({
      aiRunId: runId,
      step: 1,
      name: 'search_tours',
      input: { country: 'Турция', nights_from: 7, adults: 2, children_ages: [5] },
      output: { status: 'found', total: 40, offers: [{}, {}, {}], message: 'Список уйдёт клиенту' },
      durationMs: 2_400.4,
    });
    await log.addToolCall({
      aiRunId: runId,
      step: 2,
      name: 'create_lead',
      input: { offer: '№1', list: null, customer_name: 'Айгуль', customer_phone: '+996700123456' },
      output: { error: 'price_changed', new_price: '1 300 USD' },
      error: 'price_changed',
      durationMs: 800,
    });
    const traces = () =>
      db
        .select({
          step: aiToolTraces.step,
          name: aiToolTraces.name,
          params: aiToolTraces.params,
          result: aiToolTraces.result,
          status: aiToolTraces.status,
          error: aiToolTraces.error,
          durationMs: aiToolTraces.durationMs,
        })
        .from(aiToolTraces)
        .where(eq(aiToolTraces.aiRunId, runId))
        .orderBy(aiToolTraces.step);
    expect(await traces()).toEqual([
      {
        step: 1,
        name: 'search_tours',
        params: { country: 'Турция', nights_from: 7, adults: 2, children_ages: [5] },
        result: { status: 'found', total: 40, lists: { offers: 3 } },
        status: 'ok',
        error: null,
        durationMs: 2_400,
      },
      {
        step: 2,
        name: 'create_lead',
        params: { offer: '№1', list: null },
        result: { error: 'price_changed' },
        status: 'error',
        error: 'price_changed',
        durationMs: 800,
      },
    ]);

    // A customer erased meanwhile: the calls of the tools are not kept, the trace is.
    const [conversation] = await db
      .select({ customerId: conversations.customerId })
      .from(conversations)
      .innerJoin(aiRuns, eq(aiRuns.conversationId, conversations.id))
      .where(eq(aiRuns.id, runId));
    await db
      .update(customers)
      .set({ erasedAt: new Date() })
      .where(eq(customers.id, conversation!.customerId));
    await log.addToolCall({
      aiRunId: runId,
      step: 3,
      name: 'note_for_manager',
      input: { note: 'Айгуль спросила про визу' },
      output: { status: 'noted' },
      durationMs: 3,
    });
    expect((await traces()).map((one) => [one.step, one.params, one.result])).toEqual([
      [1, expect.any(Object) as unknown, expect.any(Object) as unknown],
      [2, expect.any(Object) as unknown, expect.any(Object) as unknown],
      [3, {}, { status: 'noted' }],
    ]);
    expect(
      (await db.select().from(toolCalls).where(eq(toolCalls.aiRunId, runId))).map(
        (one) => one.step,
      ),
    ).toEqual([1, 2]);

    // A pass of the test chat: no conversation, no calls kept — the trace is.
    const testRun = await log.start({
      turnId: null,
      conversationId: null,
      triggerMessageId: null,
      model: LUNA.id,
      effort: 'low',
      promptVersions: {},
      source: 'test_chat',
    });
    try {
      await log.addToolCall({
        aiRunId: testRun,
        step: 1,
        name: 'get_search_options',
        input: { departure: null, country: 'Таиланд' },
        output: { country_not_sold_from: true, sold_from: ['Алматы'] },
        durationMs: 12,
      });
      expect(
        await db
          .select({ params: aiToolTraces.params, result: aiToolTraces.result })
          .from(aiToolTraces)
          .where(eq(aiToolTraces.aiRunId, testRun)),
      ).toEqual([
        {
          params: { departure: null, country: 'Таиланд' },
          result: { country_not_sold_from: true, lists: { sold_from: 1 } },
        },
      ]);
      expect(await db.select().from(toolCalls).where(eq(toolCalls.aiRunId, testRun))).toEqual([]);
    } finally {
      await db.delete(aiRuns).where(eq(aiRuns.id, testRun));
    }
  });

  it('ends a failed pass with its code, and leaves a pass that ended alone', async () => {
    const { runId } = await start();

    await log.fail(runId, 'failed', 'incomplete:max_output_tokens', 2_000);
    await log.fail(runId, 'interrupted', null, 3_000);

    expect(await runOf(runId)).toMatchObject({
      status: 'failed',
      error: 'incomplete:max_output_tokens',
      durationMs: 2_000,
      finishedAt: expect.any(Date) as Date,
    });
    expect(await log.finish(db, runId, 'replied', null)).toBe(false);
  });

  it('keeps a pass with its reply running until it is finished, once, with the reply', async () => {
    const { runId, conversationId } = await start();
    const [reply] = await db
      .insert(messages)
      .values({
        conversationId,
        channel: 'whatsapp',
        direction: 'out',
        author: 'ai',
        type: 'text',
        text: 'Вот туры',
        status: 'queued',
        occurredAt: new Date(),
      })
      .returning();

    await log.replied(runId, 4_321);
    const running = await runOf(runId);
    const finished = await log.finish(db, runId, 'replied', reply!.id);
    const again = await log.finish(db, runId, 'superseded', null);

    expect(running).toMatchObject({ status: 'running', durationMs: 4_321, finishedAt: null });
    expect([finished, again]).toEqual([true, false]);
    expect(await runOf(runId)).toMatchObject({ status: 'replied', replyMessageId: reply!.id });
  });
});
