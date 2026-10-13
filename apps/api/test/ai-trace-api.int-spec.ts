import { randomBytes, randomUUID } from 'node:crypto';
import {
  AI_RUN_STATUSES as CONTRACT_RUN_STATUSES,
  AI_TRACE_CALLS_MAX,
  AiTraceSchema,
  TOOL_CALL_STATUSES as CONTRACT_CALL_STATUSES,
  TOOL_CALLS_KEPT_DAYS,
} from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { TOOL_CALL_RETENTION_DAYS } from '../src/ai/tool-call-retention.js';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { AI_RUN_STATUSES, TOOL_CALL_STATUSES, toolCalls } from '../src/db/schema.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { AiRunFixtures } from './support/ai-run-fixtures.js';
import { createTestApp } from './support/create-test-app.js';
import { LeadFixtures } from './support/lead-fixtures.js';

const runId = randomBytes(3).toString('hex');
const DAY = 86_400_000;

/** `GET /api/messages/:id/trace` (stage 4, part 5). */
describe('the trace of a reply of the AI', () => {
  let app: NestFastifyApplication;
  let db: Db;
  let fixtures: LeadFixtures;
  let ai: AiRunFixtures;
  let manager: SignedInManager;

  const trace = (messageId: string, as: SignedInManager | null = manager) =>
    app.inject({
      method: 'GET',
      url: `/api/messages/${messageId}/trace`,
      headers: as === null ? {} : { cookie: as.cookie },
    });

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get<Db>(DATABASE);
    fixtures = new LeadFixtures(db, `test-ai-trace-${runId}-`);
    ai = new AiRunFixtures(db);
    manager = await signIn(app, { role: 'manager' });
  });

  afterEach(async () => {
    await fixtures.clear();
  });

  afterAll(async () => {
    await app.close();
  });

  it('agrees with the tables on the statuses and on how long the calls are kept', () => {
    expect([...CONTRACT_RUN_STATUSES]).toEqual([...AI_RUN_STATUSES]);
    expect([...CONTRACT_CALL_STATUSES]).toEqual([...TOOL_CALL_STATUSES]);
    expect(TOOL_CALLS_KEPT_DAYS).toBe(TOOL_CALL_RETENTION_DAYS);
  });

  it('gives any manager every pass of the turn with its calls of tools, oldest first', async () => {
    const conversation = await fixtures.conversation({ phone: '996555123456' });
    const turnId = await ai.turn(conversation.id);
    const replyId = await ai.reply(conversation.id);
    const earlier = await ai.run(turnId, conversation.id, {
      status: 'superseded',
      createdAt: new Date(Date.now() - 20_000),
      steps: 1,
    });
    const replied = await ai.run(turnId, conversation.id, {
      replyMessageId: replyId,
      promptVersions: { 'system.role': 2 },
      steps: 2,
      inputTokens: 6_000,
      cacheReadTokens: 4_500,
      cacheWriteTokens: 1_000,
      outputTokens: 600,
      reasoningTokens: 200,
      costUsd: 0.0005,
    });
    await ai.toolCall(replied, {
      step: 1,
      name: 'search_tours',
      input: { country: 'Турция', nights: 7 },
      output: { status: 'found', offers: [{ number: 'T1', price: '1 000 USD' }] },
    });
    await ai.toolCall(replied, {
      step: 2,
      name: 'get_offer_details',
      input: { offer: 'T9' },
      output: null,
      status: 'error',
      error: 'unknown_offer',
    });

    const res = await trace(replyId.toUpperCase());

    expect(res.statusCode).toBe(200);
    const body = AiTraceSchema.parse(res.json());
    expect(body).toMatchObject({ messageId: replyId, conversationId: conversation.id });
    expect(body.runs.map((run) => [run.id, run.status, run.reply])).toEqual([
      [earlier, 'superseded', false],
      [replied, 'replied', true],
    ]);
    expect(body.runs[1]).toMatchObject({
      model: 'gpt-6-luna',
      effort: 'low',
      promptVersions: { 'system.role': 2 },
      steps: 2,
      inputTokens: 6_000,
      cacheReadTokens: 4_500,
      cacheWriteTokens: 1_000,
      outputTokens: 600,
      reasoningTokens: 200,
      costUsd: 0.0005,
      durationMs: 1_500,
      error: null,
      toolCallsRemoved: false,
    });
    expect(
      body.runs[1]!.toolCalls.map((call) => [call.step, call.name, call.status, call.error]),
    ).toEqual([
      [1, 'search_tours', 'ok', null],
      [2, 'get_offer_details', 'error', 'unknown_offer'],
    ]);
    expect(body.runs[1]!.toolCalls[0]).toMatchObject({
      input: { country: 'Турция', nights: 7 },
      output: { status: 'found', offers: [{ number: 'T1', price: '1 000 USD' }] },
    });
    expect(body.runs[0]!.toolCalls).toEqual([]);
    // The trace never holds the customer's number.
    expect(JSON.stringify(body)).not.toContain('996555123456');
  });

  it('shows a pass left behind by a stopped worker as interrupted, and says when its calls are gone', async () => {
    const conversation = await fixtures.conversation();
    const turnId = await ai.turn(conversation.id, {
      status: 'running',
      leaseUntil: new Date(Date.now() - 60_000),
    });
    const replyId = await ai.reply(conversation.id);
    await ai.run(turnId, conversation.id, {
      status: 'running',
      createdAt: new Date(Date.now() - (TOOL_CALLS_KEPT_DAYS + 1) * DAY),
    });
    await ai.run(turnId, conversation.id, { replyMessageId: replyId });

    const body = AiTraceSchema.parse((await trace(replyId)).json());

    expect(body.runs.map((run) => [run.status, run.toolCallsRemoved])).toEqual([
      ['interrupted', true],
      ['replied', false],
    ]);
  });

  it('keeps the calls of the pass that replied when the turn made more calls than a trace shows', async () => {
    const conversation = await fixtures.conversation();
    const turnId = await ai.turn(conversation.id);
    const replyId = await ai.reply(conversation.id);
    const earlier = await ai.run(turnId, conversation.id, {
      status: 'superseded',
      createdAt: new Date(Date.now() - 20_000),
    });
    const replied = await ai.run(turnId, conversation.id, { replyMessageId: replyId });
    await db.insert(toolCalls).values(
      Array.from({ length: AI_TRACE_CALLS_MAX }, (_, index) => ({
        aiRunId: earlier,
        step: index + 1,
        name: 'search_tours',
        input: {},
        output: {},
        status: 'ok' as const,
        durationMs: 10,
      })),
    );
    await ai.toolCall(replied, { step: 1, name: 'create_lead' });

    const body = AiTraceSchema.parse((await trace(replyId)).json());

    expect(body.runs.map((run) => run.id)).toEqual([earlier, replied]);
    expect(body.runs[1]!.toolCalls.map((call) => call.name)).toEqual(['create_lead']);
    // The oldest call of the earlier pass is the one left out; the rest come in their order.
    expect(body.runs[0]!.toolCalls.map((call) => call.step)).toEqual(
      Array.from({ length: AI_TRACE_CALLS_MAX - 1 }, (_, index) => index + 2),
    );
  });

  it('has none for a message no pass of the AI queued, and none without a session', async () => {
    const conversation = await fixtures.conversation();
    const replyId = await ai.reply(conversation.id);

    expect((await trace(replyId)).statusCode).toBe(404);
    expect((await trace(randomUUID())).statusCode).toBe(404);
    expect((await trace('not-a-message')).statusCode).toBe(400);
    expect((await trace(replyId, null)).statusCode).toBe(401);
  });
});
