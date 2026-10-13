import type { Db } from '../../src/db/client.js';
import {
  aiRuns,
  aiTurns,
  messages,
  type NewAiRun,
  type NewToolCall,
  toolCalls,
} from '../../src/db/schema.js';

/**
 * The rows of the AI's turns the tests of the admin panel read (stage 4, part 5): a turn, its
 * passes, their calls of tools and the reply. They go with their conversation (`LeadFixtures`).
 */
export class AiRunFixtures {
  constructor(private readonly db: Db) {}

  /** A turn of the conversation: over (`done`) unless told otherwise. */
  async turn(
    conversationId: string,
    values: { status?: 'running' | 'done'; leaseUntil?: Date } = {},
  ): Promise<string> {
    const status = values.status ?? 'done';
    const [row] = await this.db
      .insert(aiTurns)
      .values({
        conversationId,
        status,
        leaseUntil: values.leaseUntil ?? new Date(),
        finishedAt: status === 'running' ? null : new Date(),
      })
      .returning({ id: aiTurns.id });
    return row!.id;
  }

  /** A reply of the AI in the conversation, gone out. */
  async reply(conversationId: string, at = new Date()): Promise<string> {
    const [row] = await this.db
      .insert(messages)
      .values({
        conversationId,
        channel: 'whatsapp',
        direction: 'out',
        author: 'ai',
        type: 'text',
        text: 'Нашёл два тура',
        status: 'sent',
        occurredAt: at,
      })
      .returning({ id: messages.id });
    return row!.id;
  }

  /** A pass of the turn, `replied` and finished unless `values` say otherwise. */
  async run(
    turnId: string,
    conversationId: string,
    values: Partial<NewAiRun> = {},
  ): Promise<string> {
    const status = values.status ?? 'replied';
    const [row] = await this.db
      .insert(aiRuns)
      .values({
        turnId,
        conversationId,
        model: 'gpt-6-luna',
        effort: 'low',
        status,
        finishedAt: status === 'running' ? null : (values.createdAt ?? new Date()),
        durationMs: status === 'running' ? null : 1_500,
        ...values,
      })
      .returning({ id: aiRuns.id });
    return row!.id;
  }

  /** A call of a tool of the pass, answered unless `values` say otherwise. */
  async toolCall(aiRunId: string, values: Partial<NewToolCall> = {}): Promise<string> {
    const [row] = await this.db
      .insert(toolCalls)
      .values({
        aiRunId,
        step: 1,
        name: 'search_tours',
        input: { country: 'Турция' },
        output: { status: 'found', offers: [] },
        status: 'ok',
        durationMs: 800,
        ...values,
      })
      .returning({ id: toolCalls.id });
    return row!.id;
  }
}
