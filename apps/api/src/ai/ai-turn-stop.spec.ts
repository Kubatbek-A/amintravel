import { describe, expect, it } from 'vitest';
import type { AiContext, AiContextBuilder } from './ai-context.js';
import type { AiRunLog } from './ai-run-log.js';
import type { AiTools } from './ai-tools.js';
import { AiTurn, AiTurnError, type AiTurnLogger } from './ai-turn.js';
import { modelCall, ScriptedModelClient } from './scripted-model-client.js';

const CONTEXT: AiContext = {
  conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12',
  customerId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d13',
  instructions: 'Правила',
  input: [{ role: 'user', content: 'Нужен тур в Анталью' }],
  promptVersions: {},
  triggerMessageId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d14',
  language: 'ru',
  firstReply: false,
  privacyLinked: false,
};

describe("the AI's pass when the worker stops", () => {
  it('calls no tool once it is told to stop: a search may take half a minute', async () => {
    const stop = new AbortController();
    const model = new ScriptedModelClient([
      () => {
        stop.abort();
        return modelCall('search_tours', { country: 'Турция' });
      },
    ]);
    const called: string[] = [];
    const failed: unknown[][] = [];
    const tools = {
      definitions: [],
      call: (name: string) => {
        called.push(name);
        return Promise.reject(new Error('no tool may be called'));
      },
    } as unknown as AiTools;
    const runs = {
      start: () => Promise.resolve('019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d15'),
      addResponse: () => Promise.resolve(),
      addToolCall: () => Promise.resolve(),
      replied: () => Promise.resolve(),
      fail: (...args: unknown[]) => {
        failed.push(args.slice(0, 3));
        return Promise.resolve();
      },
    } as unknown as AiRunLog;
    const context = { build: () => Promise.resolve(CONTEXT) } as unknown as AiContextBuilder;
    const settings = {
      get: (key: string) =>
        Promise.resolve(
          (
            {
              'ai.model': 'gpt-6-luna',
              'ai.effort': 'low',
              'ai.maxToolSteps': 6,
              'ai.contextMessages': 40,
            } as Record<string, unknown>
          )[key],
        ),
    };
    const logger: AiTurnLogger = { info: () => undefined, warn: () => undefined };
    const turn = new AiTurn(model, context, tools, runs, settings as never, logger);

    const error = await turn
      .run(CONTEXT.conversationId, { turnId: 'turn', signal: stop.signal })
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(AiTurnError);
    expect(error).toMatchObject({ code: 'cancelled', status: 'interrupted' });
    expect(called).toEqual([]);
    expect(failed).toEqual([['019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d15', 'interrupted', null]]);
  });
});
