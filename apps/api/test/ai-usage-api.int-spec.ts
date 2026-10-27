import { randomBytes } from 'node:crypto';
import {
  AiFailuresResponseSchema,
  AiTodaySchema,
  ApiErrorSchema,
  UsageResponseSchema,
} from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { conversations } from '../src/db/schema.js';
import { AiRunFixtures } from './support/ai-run-fixtures.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { LeadFixtures } from './support/lead-fixtures.js';

const runId = randomBytes(3).toString('hex');
/** Later than anything other files store: this file's failures head the list. */
const FUTURE = Date.parse('2099-01-02T12:00:00Z');

/** `GET /api/usage`, `GET /api/usage/today`, `GET /api/errors/ai` (stage 4, part 5). */
describe('the costs and the failures of the AI', () => {
  let app: NestFastifyApplication;
  let db: Db;
  let fixtures: LeadFixtures;
  let ai: AiRunFixtures;
  let admin: SignedInManager;

  const get = (url: string, as: SignedInManager | null = admin) =>
    app.inject({
      method: 'GET',
      url: `/api${url}`,
      headers: as === null ? {} : { cookie: as.cookie },
    });

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get<Db>(DATABASE);
    fixtures = new LeadFixtures(db, `test-ai-usage-${runId}-`);
    ai = new AiRunFixtures(db);
    admin = await signIn(app, { role: 'admin' });
  });

  afterEach(async () => {
    await fixtures.clear();
  });

  afterAll(async () => {
    await app.close();
  });

  it('is for administrators only', async () => {
    const manager = await signIn(app, { role: 'manager' });

    for (const url of ['/usage', '/usage/today', '/errors/ai']) {
      const refused = await get(url, manager);
      expect(refused.statusCode).toBe(403);
      expect(ApiErrorSchema.parse(refused.json()).code).toBe('FORBIDDEN');
      expect((await get(url, null)).statusCode).toBe(401);
    }
  });

  it('sums the passes by Bishkek day and model, newest day first', async () => {
    const conversation = await fixtures.conversation();
    const turnId = await ai.turn(conversation.id);
    const run = (at: string, model: string, costUsd: number) =>
      ai.run(turnId, conversation.id, {
        model,
        createdAt: new Date(at),
        inputTokens: 1_000,
        cacheReadTokens: 600,
        cacheWriteTokens: 100,
        outputTokens: 200,
        costUsd,
      });
    // 2099-01-01 17:59 UTC is still the 1st in Bishkek; 18:30 is already the 2nd.
    await run('2099-01-01T17:59:00Z', 'gpt-6-luna', 0.001);
    await run('2099-01-01T18:30:00Z', 'gpt-6-luna', 0.002);
    await run('2099-01-02T10:00:00Z', 'gpt-6-luna', 0.0005);
    await run('2099-01-02T11:00:00Z', 'gpt-6.1-sol', 0.04);
    await run('2099-01-04T10:00:00Z', 'gpt-6-luna', 1);

    const res = await get('/usage?from=2099-01-01&to=2099-01-03');

    expect(res.statusCode).toBe(200);
    expect(UsageResponseSchema.parse(res.json())).toEqual({
      from: '2099-01-01',
      to: '2099-01-03',
      days: [
        // The models of a day by their id as text: `gpt-6.1-sol` before `gpt-6-luna`.
        expect.objectContaining({
          date: '2099-01-02',
          model: 'gpt-6.1-sol',
          runs: 1,
          costUsd: 0.04,
        }),
        {
          date: '2099-01-02',
          model: 'gpt-6-luna',
          source: 'chat',
          runs: 2,
          inputTokens: 2_000,
          cacheReadTokens: 1_200,
          cacheWriteTokens: 200,
          outputTokens: 400,
          costUsd: 0.0025,
        },
        expect.objectContaining({
          date: '2099-01-01',
          model: 'gpt-6-luna',
          runs: 1,
          costUsd: 0.001,
        }),
      ],
      media: [],
      totalUsd: 0.0435,
    });
  });

  it('takes the last 30 days by default, and refuses a range it cannot read', async () => {
    const all = UsageResponseSchema.parse((await get('/usage')).json());

    expect(Date.parse(all.to) - Date.parse(all.from)).toBe(29 * 86_400_000);
    expect((await get('/usage?from=2099-01-01')).statusCode).toBe(400);
    expect((await get('/usage?from=2099-01-03&to=2099-01-01')).statusCode).toBe(400);
    expect((await get('/usage?from=2099-01-01&to=2099-04-03')).statusCode).toBe(400);
    expect((await get('/usage?from=2099-01-01&to=2099-04-02')).statusCode).toBe(200);
  });

  it('tells today against the daily limit and the conversations the AI left waiting', async () => {
    const before = AiTodaySchema.parse((await get('/usage/today')).json());
    const conversation = await fixtures.conversation();
    await db
      .update(conversations)
      .set({ attention: 'ai_budget', attentionAt: new Date() })
      .where(eq(conversations.id, conversation.id));
    await ai.run(await ai.turn(conversation.id), conversation.id, { costUsd: 5 });

    const today = AiTodaySchema.parse((await get('/usage/today')).json());

    expect(before).toMatchObject({
      enabled: false,
      model: 'gpt-6-luna',
      effort: 'low',
      dailyBudgetUsd: 5,
    });
    expect(today.date).toBe(before.date);
    expect(today.spentUsd).toBeCloseTo(before.spentUsd + 5, 8);
    expect(today.budgetSpent).toBe(true);
    expect(today.waiting).toEqual({
      noKey: before.waiting.noKey,
      budget: before.waiting.budget + 1,
    });
  });

  it('lists the failed passes and the errors of the tools, newest first, page by page', async () => {
    const conversation = await fixtures.conversation({ phone: '996555123456', name: 'Айгуль' });
    const turnId = await ai.turn(conversation.id);
    const failed = await ai.run(turnId, conversation.id, {
      status: 'failed',
      error: 'model_unavailable',
      createdAt: new Date(FUTURE),
    });
    const passed = await ai.run(turnId, conversation.id, { createdAt: new Date(FUTURE - 60_000) });
    const tool = await ai.toolCall(passed, {
      name: 'search_tours',
      status: 'error',
      error: 'supplier_unavailable',
      output: null,
      createdAt: new Date(FUTURE - 30_000),
    });
    await ai.toolCall(passed, { step: 2, createdAt: new Date(FUTURE - 20_000) });

    const first = AiFailuresResponseSchema.parse((await get('/errors/ai?limit=1')).json());
    const second = AiFailuresResponseSchema.parse(
      (await get(`/errors/ai?limit=1&before=${first.nextBefore}`)).json(),
    );

    expect(first.failures).toEqual([
      {
        id: failed,
        kind: 'run',
        conversationId: conversation.id,
        customerName: 'Айгуль',
        model: 'gpt-6-luna',
        tool: null,
        code: 'model_unavailable',
        occurredAt: new Date(FUTURE).toISOString(),
      },
    ]);
    expect(second.failures).toEqual([
      expect.objectContaining({
        id: tool,
        kind: 'tool',
        model: null,
        tool: 'search_tours',
        code: 'supplier_unavailable',
      }),
    ]);
    expect(JSON.stringify([first, second])).not.toContain('996555123456');
  });
});
