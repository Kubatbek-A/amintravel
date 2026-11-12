import { randomUUID } from 'node:crypto';
import type { TestingModule } from '@nestjs/testing';
import { eq, inArray } from 'drizzle-orm';
import type { ResponseInputItem } from 'openai/resources/responses/responses';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { AiTurnModule } from '../src/ai/ai-turn.module.js';
import { AiTurn } from '../src/ai/ai-turn.js';
import type { ModelRequest } from '../src/ai/model-client.js';
import { modelCall, modelText, ScriptedModelClient } from '../src/ai/scripted-model-client.js';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import {
  aiRuns,
  aiTurns,
  conversations,
  customers,
  knowledgeArticles,
  messages,
  toolCalls,
} from '../src/db/schema.js';
import { KNOWLEDGE_NOT_FOUND } from '../src/knowledge/knowledge-search.js';
import { searchColumns } from '../src/knowledge/knowledge-store.js';
import { createLogCapture } from './support/log-capture.js';
import { createWorkerTestModule } from './support/worker-test-module.js';

/** The outputs of the functions in a request, parsed. */
function outputsOf(request: ModelRequest): Record<string, unknown>[] {
  return (request.input as ResponseInputItem[])
    .filter((item) => item.type === 'function_call_output')
    .map((item) => JSON.parse((item as { output: string }).output) as Record<string, unknown>);
}

/**
 * The knowledge base in the AI's turn (stage 5, part 2), end to end: the scripted model calls
 * `search_knowledge_base`, the worker's own search reads the articles of this run's database. The
 * articles carry a word of this file only, so no other file's search meets them.
 */
describe('the knowledge base in the AI’s turn', () => {
  const log = createLogCapture();
  const model = new ScriptedModelClient();
  const marker = `маркер${randomUUID().slice(0, 8)}`;
  let moduleRef: TestingModule;
  let db: Db;
  let turn: AiTurn;
  const customerIds: string[] = [];
  const articleIds: string[] = [];

  beforeAll(async () => {
    moduleRef = await createWorkerTestModule({
      imports: [AiTurnModule.forRoot({ modelClient: model })],
      settings: { 'ai.dailyBudgetUsd': 100 },
      logDestination: log.destination,
      logLevel: 'info',
    });
    db = moduleRef.get<Db>(DATABASE);
    turn = moduleRef.get(AiTurn);
    const article = (title: string, content: string, language: 'ru' | 'ky') => {
      const text = { title, content, tags: [marker] };
      return { ...text, language, version: 1, ...searchColumns(text) };
    };
    const rows = await db
      .insert(knowledgeArticles)
      .values([
        article('Документы для визы', 'Для визы нужен загранпаспорт на полгода вперёд.', 'ru'),
        article('Виза үчүн документтер', 'Виза үчүн жарым жылга жарактуу паспорт керек.', 'ky'),
      ])
      .returning({ id: knowledgeArticles.id });
    articleIds.push(...rows.map((row) => row.id));
  });

  afterEach(async () => {
    model.script();
    if (customerIds.length === 0) return;
    await db.delete(conversations).where(inArray(conversations.customerId, customerIds));
    await db.delete(customers).where(inArray(customers.id, customerIds));
    customerIds.length = 0;
  });

  afterAll(async () => {
    await db.delete(knowledgeArticles).where(inArray(knowledgeArticles.id, articleIds));
    await moduleRef.close();
  });

  /** A conversation whose customer wrote `text`, with a running turn. */
  const conversationWith = async (text: string) => {
    const [customer] = await db.insert(customers).values({}).returning();
    customerIds.push(customer!.id);
    const [conversation] = await db
      .insert(conversations)
      .values({ customerId: customer!.id, channel: 'whatsapp', mode: 'ai' })
      .returning();
    await db.insert(messages).values({
      conversationId: conversation!.id,
      channel: 'whatsapp',
      direction: 'in',
      author: 'customer',
      type: 'text',
      text,
      status: 'received',
      externalId: `test-knowledge-turn-${randomUUID()}`,
      occurredAt: new Date(Date.now() - 60_000),
    });
    const [row] = await db
      .insert(aiTurns)
      .values({ conversationId: conversation!.id, leaseUntil: new Date(Date.now() + 60_000) })
      .returning();
    return { conversationId: conversation!.id, turnId: row!.id };
  };

  it('gives the model the articles, the customer’s language first, as the answer of a tool and never in the instructions', async () => {
    const one = await conversationWith('Визага кандай документтер керек? Үйдөн жазып жатам.');
    model.script(
      modelCall('search_knowledge_base', { query: `${marker} виза документы` }),
      (request) => {
        const [answer] = outputsOf(request);
        const [first] = answer!.articles as { content: string }[];
        return modelText(first!.content);
      },
    );

    const reply = await turn.run(one.conversationId, { turnId: one.turnId });

    expect(reply.text).toBe('Виза үчүн жарым жылга жарактуу паспорт керек.');
    const [first, second] = model.requests as [ModelRequest, ModelRequest];
    const [answer] = outputsOf(second);
    expect(answer).toEqual({
      status: 'found',
      articles: [
        expect.objectContaining({ id: articleIds[1], title: 'Виза үчүн документтер' }),
        expect.objectContaining({ id: articleIds[0], title: 'Документы для визы' }),
      ],
    });
    expect(second.instructions).toBe(first.instructions);
    expect(second.tools).toEqual(first.tools);
    // The article's own words (the sales prompt of stage 9 names «паспорта» itself).
    expect(String(second.instructions)).not.toContain('жарым жылга жарактуу паспорт');
    const [call] = await db
      .select({ name: toolCalls.name, input: toolCalls.input, output: toolCalls.output })
      .from(toolCalls)
      .innerJoin(aiRuns, eq(aiRuns.id, toolCalls.aiRunId))
      .where(eq(aiRuns.conversationId, one.conversationId));
    expect(call).toMatchObject({
      name: 'search_knowledge_base',
      input: { query: `${marker} виза документы` },
      output: { status: 'found' },
    });
    expect(log.text()).not.toContain(marker);
    expect(log.text()).not.toContain('паспорт');
  });

  it('tells the model not_found and what to say when the knowledge base has no answer', async () => {
    const one = await conversationWith('Можно ли с собакой в отель?');
    model.script(
      modelCall('search_knowledge_base', { query: 'собака отель животные' }),
      modelText('Это уточнит менеджер.'),
    );

    await turn.run(one.conversationId, { turnId: one.turnId });

    expect(outputsOf(model.requests[1]!)).toEqual([
      { status: 'not_found', articles: [], message: KNOWLEDGE_NOT_FOUND },
    ]);
  });
});
