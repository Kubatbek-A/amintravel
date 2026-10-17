import { eq, inArray } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import {
  AI_TURN_RETENTION_BATCH,
  AI_TURN_RETENTION_DAYS,
  AI_TURN_RETENTION_MAX_BATCHES,
  removeOldAiTurns,
} from '../src/ai/ai-turn-retention.js';
import { AiTraces } from '../src/ai/ai-trace.js';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { aiRuns, aiTurns, conversations, customers, messages } from '../src/db/schema.js';
import { CleanupService } from '../src/worker/cleanup.service.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/** The turns of the AI are kept 180 days; their passes stay for good (stage 6, part 3). */
describe('the retention of the turns of the AI', () => {
  let pool: pg.Pool;
  let db: Db;
  /** Customers this file created: their conversations (and turns, passes, messages) go after each test. */
  const created: string[] = [];

  beforeAll(() => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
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

  const newConversation = async (): Promise<string> => {
    const [customer] = await db.insert(customers).values({}).returning();
    created.push(customer!.id);
    const [conversation] = await db
      .insert(conversations)
      .values({ customerId: customer!.id, channel: 'whatsapp', mode: 'ai' })
      .returning();
    return conversation!.id;
  };
  /** A turn of a new conversation made `daysAgo` days before `now`, with one pass; over unless running. */
  const seedTurn = async (now: Date, daysAgo: number, status: 'done' | 'running' = 'done') => {
    const conversationId = await newConversation();
    const createdAt = new Date(now.getTime() - daysAgo * DAY_MS);
    const [turn] = await db
      .insert(aiTurns)
      .values({
        conversationId,
        status,
        leaseUntil: createdAt,
        createdAt,
        finishedAt: status === 'running' ? null : createdAt,
      })
      .returning({ id: aiTurns.id });
    const [run] = await db
      .insert(aiRuns)
      .values({
        turnId: turn!.id,
        conversationId,
        model: 'gpt-6-luna',
        effort: 'low',
        status: 'replied',
        costUsd: 0.0004,
        createdAt,
        finishedAt: createdAt,
      })
      .returning({ id: aiRuns.id });
    return { conversationId, turnId: turn!.id, runId: run!.id };
  };
  const turnsLeft = async (ids: string[]) =>
    (await db.select({ id: aiTurns.id }).from(aiTurns).where(inArray(aiTurns.id, ids))).map(
      (row) => row.id,
    );

  it('removes the turns over more than 180 days ago, keeps their passes, a running turn and the rest', async () => {
    const now = new Date();
    const old = await seedTurn(now, AI_TURN_RETENTION_DAYS + 1);
    const running = await seedTurn(now, AI_TURN_RETENTION_DAYS + 2, 'running');
    const kept = await seedTurn(now, AI_TURN_RETENTION_DAYS - 1);

    expect(await removeOldAiTurns(db, now)).toBe(1);

    expect((await turnsLeft([old.turnId, running.turnId, kept.turnId])).sort()).toEqual(
      [running.turnId, kept.turnId].sort(),
    );
    const passes = await db
      .select({ id: aiRuns.id, turnId: aiRuns.turnId, costUsd: aiRuns.costUsd })
      .from(aiRuns)
      .where(inArray(aiRuns.id, [old.runId, kept.runId]))
      .orderBy(aiRuns.createdAt);
    expect(passes).toEqual([
      { id: old.runId, turnId: null, costUsd: 0.0004 },
      { id: kept.runId, turnId: kept.turnId, costUsd: 0.0004 },
    ]);
  });

  it('removes them in batches, oldest first, and no more batches than a run allows', async () => {
    const now = new Date();
    const turns: string[] = [];
    for (let day = 0; day < 5; day += 1)
      turns.push((await seedTurn(now, AI_TURN_RETENTION_DAYS + 10 - day)).turnId);

    expect(await removeOldAiTurns(db, now, { batch: 2, maxBatches: 2 })).toBe(4);
    // The newest of the five is the one left for the next run.
    expect(await turnsLeft(turns)).toEqual([turns[4]]);
    expect(await removeOldAiTurns(db, now, { batch: 2, maxBatches: 2 })).toBe(1);
    expect(await turnsLeft(turns)).toEqual([]);
  });

  it('keeps each run small: a thousand turns a batch, twenty batches a run', () => {
    expect(AI_TURN_RETENTION_DAYS).toBe(180);
    expect(AI_TURN_RETENTION_BATCH).toBe(1000);
    expect(AI_TURN_RETENTION_MAX_BATCHES).toBe(20);
  });

  it('is part of the cleanup job', async () => {
    const now = new Date();
    const old = await seedTurn(now, AI_TURN_RETENTION_DAYS + 1);
    const lines: { fields: unknown; message: string }[] = [];
    const logger = {
      info: (fields: unknown, message: string) => lines.push({ fields, message }),
    } as unknown as PinoLogger;

    const result = await new CleanupService(db, logger).run(now);

    expect(await turnsLeft([old.turnId])).toEqual([]);
    expect(result.aiTurns).toBeGreaterThanOrEqual(1);
    expect(lines).toEqual([{ fields: result, message: 'cleanup done' }]);
  });

  it('shows the trace of a reply whose turn went: its own pass alone', async () => {
    const now = new Date();
    const { conversationId, turnId, runId } = await seedTurn(now, AI_TURN_RETENTION_DAYS + 1);
    const [reply] = await db
      .insert(messages)
      .values({
        conversationId,
        channel: 'whatsapp',
        direction: 'out',
        author: 'ai',
        type: 'text',
        text: 'Нашёл два тура',
        status: 'sent',
        occurredAt: new Date(now.getTime() - (AI_TURN_RETENTION_DAYS + 1) * DAY_MS),
      })
      .returning({ id: messages.id });
    await db.update(aiRuns).set({ replyMessageId: reply!.id }).where(eq(aiRuns.id, runId));
    // A pass the customer's new message superseded: of the same turn, not the reply.
    await db.insert(aiRuns).values({
      turnId,
      conversationId,
      model: 'gpt-6-luna',
      effort: 'low',
      status: 'superseded',
      createdAt: new Date(now.getTime() - (AI_TURN_RETENTION_DAYS + 2) * DAY_MS),
      finishedAt: new Date(now.getTime() - (AI_TURN_RETENTION_DAYS + 2) * DAY_MS),
    });
    const traces = new AiTraces(db);
    expect((await traces.ofReply(reply!.id))?.runs.map((run) => run.status)).toEqual([
      'superseded',
      'replied',
    ]);

    await removeOldAiTurns(db, now);

    const trace = await traces.ofReply(reply!.id);
    expect(trace?.conversationId).toBe(conversationId);
    expect(
      trace?.runs.map((run) => ({ id: run.id, status: run.status, reply: run.reply })),
    ).toEqual([{ id: runId, status: 'replied', reply: true }]);
  });
});
