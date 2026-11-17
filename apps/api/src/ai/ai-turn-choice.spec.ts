import { describe, expect, it } from 'vitest';
import type { ReplyList } from '../conversations/reply-list.js';
import type { AiContext, AiContextBuilder } from './ai-context.js';
import type { AiRunLog } from './ai-run-log.js';
import type { AiTools, PendingChoice, ToolCallResult, ToolContext } from './ai-tools.js';
import { AiTurn, type AiTurnLogger } from './ai-turn.js';
import { modelCall, modelText, ScriptedModelClient } from './scripted-model-client.js';

/*
 * The pass when a search waits for the model to choose its list (stage 9, part 7): the next request
 * calls choose_offers; a reply or another tool without it — the code's list first.
 */

const CONTEXT: AiContext = {
  conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7c12',
  customerId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7c13',
  instructions: 'Правила',
  input: [{ role: 'user', content: 'Нужен тур в Турцию' }],
  promptVersions: {},
  triggerMessageId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7c14',
  language: 'ru',
  firstReply: false,
  privacyLinked: false,
};
const CHOSEN: ReplyList = { kind: 'hotels', key: 'hotels:турция|', text: '№1 Chosen', count: 1 };
const CODE: ReplyList = { kind: 'hotels', key: 'hotels:турция|', text: '№1 Code', count: 1 };

/** The tools: search_tours leaves a list to choose; choose_offers and settleChoice give one. */
const toolsOf = () => {
  const calls: { name: string; allowed: boolean | undefined; waiting: boolean }[] = [];
  const settled: string[] = [];
  const pending: PendingChoice = {
    labels: new Map([['A', 'offer-a']]),
    candidates: [],
    places: 1,
    fallback: ['offer-a'],
    show: () => Promise.reject(new Error('not shown here')),
  };
  const tools = {
    definitions: [],
    call: (name: string, _args: string, context: ToolContext): Promise<ToolCallResult> => {
      calls.push({ name, allowed: context.choiceAllowed, waiting: context.choice !== undefined });
      if (name === 'search_tours') {
        context.choice = pending;
        return Promise.resolve({ name, input: {}, output: { status: 'choose' } });
      }
      // Arguments the tool could not read: it answers an error and the choice still waits.
      if (name === 'choose_offers' && _args.includes('bad')) {
        return Promise.resolve({
          name,
          input: {},
          output: { error: 'bad_request' },
          error: 'bad_request',
        });
      }
      if (name === 'choose_offers') {
        context.choice = undefined;
        return Promise.resolve({ name, input: {}, output: { chosen_by: 'model' }, list: CHOSEN });
      }
      return Promise.resolve({ name, input: {}, output: { status: 'found' } });
    },
    settleChoice: (context: ToolContext): Promise<ReplyList | undefined> => {
      if (context.choice === undefined) return Promise.resolve(undefined);
      context.choice = undefined;
      settled.push('settled');
      return Promise.resolve(CODE);
    },
  } as unknown as AiTools;
  return { tools, calls, settled };
};

const turnWith = (model: ScriptedModelClient, tools: AiTools, maxToolSteps = 6) => {
  const lines: string[] = [];
  const runs = {
    start: () => Promise.resolve('019244c8-9f2e-7f1a-8a5b-6d6a5e2c7c15'),
    spentSince: () => Promise.resolve(0),
    addResponse: () => Promise.resolve(),
    addToolCall: () => Promise.resolve(),
    replied: () => Promise.resolve(),
    fail: () => Promise.resolve(),
  } as unknown as AiRunLog;
  const context = { build: () => Promise.resolve(CONTEXT) } as unknown as AiContextBuilder;
  const values: Record<string, unknown> = {
    'ai.model': 'gpt-6-luna',
    'ai.effort': 'low',
    'ai.maxToolSteps': maxToolSteps,
    'ai.contextMessages': 40,
    'ai.dailyBudgetUsd': 100,
  };
  const settings = { get: (key: string) => Promise.resolve(values[key]) };
  const logger: AiTurnLogger = {
    info: (_fields, message) => lines.push(message),
    warn: (_fields, message) => lines.push(message),
  };
  return { turn: new AiTurn(model, context, tools, runs, settings as never, logger), lines };
};

describe('the AI’s pass when the model chooses the list of a search (stage 9, part 7)', () => {
  it('makes the request after the search call choose_offers, and sends the list chosen', async () => {
    const model = new ScriptedModelClient([
      modelCall('search_tours', { country: 'Турция' }),
      modelCall('choose_offers', { labels: ['A'] }),
      modelText('Подобрала варианты.'),
    ]);
    const { tools, calls, settled } = toolsOf();
    const { turn } = turnWith(model, tools);

    const reply = await turn.run(CONTEXT.conversationId, { turnId: 'turn' });

    expect(model.requests.map((request) => request.tool_choice)).toEqual([
      'auto',
      { type: 'function', name: 'choose_offers' },
      'auto',
    ]);
    expect(calls).toEqual([
      { name: 'search_tours', allowed: true, waiting: false },
      { name: 'choose_offers', allowed: true, waiting: true },
    ]);
    expect(settled).toEqual([]);
    expect(reply.list?.text).toBe('№1 Chosen');
  });

  it('sends the code’s list when the model replies without choosing, and says so in the log', async () => {
    const model = new ScriptedModelClient([
      modelCall('search_tours', { country: 'Турция' }),
      modelText('Подобрала варианты.'),
    ]);
    const { tools, settled } = toolsOf();
    const { turn, lines } = turnWith(model, tools);

    const reply = await turn.run(CONTEXT.conversationId, { turnId: 'turn' });

    expect(settled).toEqual(['settled']);
    expect(reply.list?.text).toBe('№1 Code');
    expect(lines).toContain('AI list not chosen by the model: the code list goes');
  });

  it('settles the code’s list before another tool runs', async () => {
    const model = new ScriptedModelClient([
      modelCall('search_tours', { country: 'Турция' }),
      modelCall('get_offer_details', { offer: '№1', list: null }),
      modelText('Подобрала варианты.'),
    ]);
    const { tools, calls, settled } = toolsOf();
    const { turn } = turnWith(model, tools);

    const reply = await turn.run(CONTEXT.conversationId, { turnId: 'turn' });

    expect(settled).toEqual(['settled']);
    expect(calls.at(-1)).toEqual({ name: 'get_offer_details', allowed: true, waiting: false });
    expect(reply.list?.text).toBe('№1 Code');
  });

  it('sends the code’s list at once when the arguments of choose_offers are not read', async () => {
    const model = new ScriptedModelClient([
      modelCall('search_tours', { country: 'Турция' }),
      modelCall('choose_offers', { bad: true }),
      modelText('Подобрала варианты.'),
    ]);
    const { tools, settled } = toolsOf();
    const { turn } = turnWith(model, tools);

    const reply = await turn.run(CONTEXT.conversationId, { turnId: 'turn' });

    expect(settled).toEqual(['settled']);
    expect(model.requests.map((request) => request.tool_choice)).toEqual([
      'auto',
      { type: 'function', name: 'choose_offers' },
      'auto',
    ]);
    expect(reply.list?.text).toBe('№1 Code');
  });

  it('allows a choice only while a request is left for the reply after it', async () => {
    const model = new ScriptedModelClient([
      modelCall('search_tours', { country: 'Турция' }),
      modelText('Подобрала варианты.'),
    ]);
    const { tools, calls } = toolsOf();
    const { turn } = turnWith(model, tools, 2);

    await turn.run(CONTEXT.conversationId, { turnId: 'turn' });

    expect(calls).toEqual([{ name: 'search_tours', allowed: false, waiting: false }]);
    // The last request calls no tool, whatever waits.
    expect(model.requests.at(-1)?.tool_choice).toBe('none');
  });
});
