import { describe, expect, it } from 'vitest';
import type { AiContext } from './ai-context.js';
import type { AiRunLog, ToolCallRecord } from './ai-run-log.js';
import type { ToolCallResult, ToolContext } from './ai-tools.js';
import { AiTurn, type AiTurnLogger } from './ai-turn.js';
import {
  modelCall,
  modelText,
  type ScriptStep,
  ScriptedModelClient,
} from './scripted-model-client.js';

/*
 * The excursion tours in a pass (stage 10, part 100; the owner, 13.12.2026): the tools are told the
 * dates were asked; a reply that promises a file the pass does not send is written again once.
 */

const CONTEXT: AiContext = {
  conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d22',
  customerId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d23',
  channel: 'whatsapp',
  instructions: 'Правила',
  input: [{ role: 'user', content: 'Экскурсии' }],
  promptVersions: {},
  triggerMessageId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d24',
  language: 'ru',
  firstReply: false,
  turnSaid: 'Экскурсии',
  offersShown: false,
};

/** A pass of the model's steps; each tool answers `outcomes[name]` (else `{ status: 'ok' }`). */
async function pass(
  context: AiContext,
  steps: ScriptStep[],
  outcomes: Record<string, Partial<ToolCallResult>> = {},
) {
  const model = new ScriptedModelClient(steps);
  const calls: ToolCallRecord[] = [];
  const contexts: ToolContext[] = [];
  const runs = {
    start: () => Promise.resolve('019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d25'),
    spentSince: () => Promise.resolve(0),
    addResponse: () => Promise.resolve(),
    addToolCall: (call: ToolCallRecord) => {
      calls.push(call);
      return Promise.resolve();
    },
    replied: () => Promise.resolve(),
    fail: () => Promise.resolve(),
  } as unknown as AiRunLog;
  const settings = {
    get: (key: string) =>
      Promise.resolve(
        (
          {
            'ai.model': 'gpt-6-luna',
            'ai.effort': 'low',
            'ai.maxToolSteps': 6,
            'ai.contextMessages': 40,
            'ai.dailyBudgetUsd': 5,
          } as Record<string, unknown>
        )[key],
      ),
  };
  const logger: AiTurnLogger = { info: () => undefined, warn: () => undefined };
  const tools = {
    definitions: [],
    call: (name: string, args: string, toolContext: ToolContext): Promise<ToolCallResult> => {
      contexts.push(toolContext);
      return Promise.resolve({
        name,
        input: JSON.parse(args || '{}') as Record<string, unknown>,
        output: { status: 'ok' },
        ...outcomes[name],
      });
    },
  };
  const turn = new AiTurn(
    model,
    { build: () => Promise.resolve(context) },
    tools,
    runs,
    settings as never,
    logger,
  );
  const reply = await turn.run(context.conversationId, { turnId: 'turn' });
  return { reply, calls, contexts, requests: model.requests };
}

const SEARCH = { country: 'Турция', date_from: null, date_to: null };

describe('the dates of the excursion tours in a pass (stage 10, part 100)', () => {
  it('tells the tools the dates were asked in the dialogue', async () => {
    const asked = await pass({ ...CONTEXT, excursionDatesAsked: true }, [
      modelCall('search_excursion_tours', SEARCH),
      modelText('Это групповые туры с гидом.'),
    ]);
    expect(asked.contexts[0]!.excursionDatesAsked).toBe(true);

    const fresh = await pass(CONTEXT, [
      modelCall('search_excursion_tours', SEARCH),
      modelText('На какие даты вы смотрите?'),
    ]);
    expect(fresh.contexts[0]!.excursionDatesAsked).toBeUndefined();
  });
});
