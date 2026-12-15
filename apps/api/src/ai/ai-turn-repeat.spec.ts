import { describe, expect, it } from 'vitest';
import type { AiContext, AiContextBuilder } from './ai-context.js';
import type { AiRunLog, ToolCallRecord } from './ai-run-log.js';
import type { AiTools, ToolCallResult, ToolContext } from './ai-tools.js';
import { AiTurn, type AiTurnLogger, NOT_REPEATED, repeatKey } from './ai-turn.js';
import { modelCall, modelText, ScriptedModelClient } from './scripted-model-client.js';

/*
 * The same tool with the same arguments twice in one pass (stage 10, part 49 — the test chat of
 * 18.11-01.12: get_search_options twice in a row 4 times, search_tours twice 4 times,
 * get_offer_details four times once): the second call gets the first answer, the tool is not called.
 */

const CONTEXT: AiContext = {
  conversationId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d12',
  customerId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d13',
  instructions: 'Правила',
  input: [{ role: 'user', content: 'Турция, 7 ночей, двое' }],
  promptVersions: {},
  triggerMessageId: '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d14',
  language: 'ru',
  firstReply: false,
};

const SETTINGS: Record<string, unknown> = {
  'ai.model': 'gpt-6-luna',
  'ai.effort': 'low',
  'ai.maxToolSteps': 12,
  'ai.contextMessages': 40,
  'ai.dailyBudgetUsd': 5,
};

/** What the pass gave the model for each call: the outputs of the requests after it. */
function outputsOf(model: ScriptedModelClient): Record<string, unknown>[] {
  const last = model.requests.at(-1)!.input as { type?: string; output?: string }[];
  return last
    .filter((item) => item.type === 'function_call_output')
    .map((item) => JSON.parse(item.output!) as Record<string, unknown>);
}

describe('a tool called again with the same arguments in a pass (stage 10, part 49)', () => {
  it('answers it from the pass: the first answer marked same_as_before, the tool not called, the list once', async () => {
    const model = new ScriptedModelClient([
      modelCall('search_tours', { country: 'Турция', nights_from: 7 }),
      // The same arguments in another order: the same call.
      modelCall('search_tours', { nights_from: 7, country: 'Турция' }),
      // A failure is asked again: the supplier may answer now.
      modelCall('get_offer_details', { offer: '1', list: null }),
      modelCall('get_offer_details', { list: null, offer: '1' }),
      // A partial answer too: a full one may come.
      modelCall('compare_departures', { departures: ['Алматы', 'Бишкек'] }),
      modelCall('compare_departures', { departures: ['Алматы', 'Бишкек'] }),
      // What does something is done each time it is asked.
      modelCall('note_for_manager', { note: 'Спросить про трансфер' }),
      modelCall('note_for_manager', { note: 'Спросить про трансфер' }),
      // Other arguments: another call.
      modelCall('search_tours', { country: 'Турция', nights_from: 10 }),
      modelText('Подобрала варианты.'),
    ]);
    const called: string[] = [];
    const answers: Record<string, ToolCallResult> = {
      search_tours: {
        name: 'search_tours',
        input: {},
        output: { status: 'found', offers: [{ number: '№1' }] },
        list: { kind: 'variants', text: 'Список', count: 1 },
      },
      get_offer_details: {
        name: 'get_offer_details',
        input: {},
        output: { error: 'supplier_unavailable' },
        error: 'supplier_unavailable',
      },
      compare_departures: {
        name: 'compare_departures',
        input: {},
        output: { status: 'compared', departures: [], partial: true },
      },
      note_for_manager: { name: 'note_for_manager', input: {}, output: { status: 'noted' } },
    };
    const tools = {
      definitions: [],
      call: (name: string, args: string) => {
        called.push(name);
        return Promise.resolve({
          ...answers[name]!,
          input: JSON.parse(args) as Record<string, unknown>,
        });
      },
    } as unknown as AiTools;
    const recorded: ToolCallRecord[] = [];
    const lines: string[] = [];
    const runs = {
      start: () => Promise.resolve('019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d15'),
      spentSince: () => Promise.resolve(0),
      addResponse: () => Promise.resolve(),
      addToolCall: (call: ToolCallRecord) => {
        recorded.push(call);
        return Promise.resolve();
      },
      replied: () => Promise.resolve(),
      fail: () => Promise.resolve(),
    } as unknown as AiRunLog;
    const context = { build: () => Promise.resolve(CONTEXT) } as unknown as AiContextBuilder;
    const settings = { get: (key: string) => Promise.resolve(SETTINGS[key]) };
    const logger: AiTurnLogger = {
      info: (_fields, message) => lines.push(message),
      warn: () => undefined,
    };
    const turn = new AiTurn(model, context, tools, runs, settings as never, logger);

    const reply = await turn.run(CONTEXT.conversationId, { turnId: 'turn' });

    expect(called).toEqual([
      'search_tours',
      'get_offer_details',
      'get_offer_details',
      'compare_departures',
      'compare_departures',
      'note_for_manager',
      'note_for_manager',
      'search_tours',
    ]);
    const outputs = outputsOf(model);
    expect(outputs).toHaveLength(9);
    expect(outputs[0]).toEqual({ status: 'found', offers: [{ number: '№1' }] });
    expect(outputs[1]).toEqual({
      status: 'found',
      offers: [{ number: '№1' }],
      same_as_before: true,
    });
    expect(outputs.filter((one) => one['same_as_before'] === true)).toHaveLength(1);
    // Every call is in the record of the pass, the repeated one with what it was given.
    expect(recorded.map((call) => [call.name, call.step])).toEqual([
      ['search_tours', 1],
      ['search_tours', 2],
      ['get_offer_details', 3],
      ['get_offer_details', 4],
      ['compare_departures', 5],
      ['compare_departures', 6],
      ['note_for_manager', 7],
      ['note_for_manager', 8],
      ['search_tours', 9],
    ]);
    expect(recorded[1]!.input).toEqual({ nights_from: 7, country: 'Турция' });
    expect(lines.filter((line) => line === 'AI tool answered again from the pass')).toHaveLength(1);
    // The list of the first search went once (the third search is a list of its own, the same key).
    expect(reply.list).toEqual({ kind: 'variants', text: 'Список\n\nСписок', count: 2 });
  });

  it('forgets the answers kept before a new list or a tool that does something (review of part 49)', async () => {
    const model = new ScriptedModelClient([
      // A list, another list that replaces it, the first search again: it is asked again.
      modelCall('search_tours', { country: 'Турция' }),
      modelCall('search_tours', { country: 'Египет' }),
      modelCall('search_tours', { country: 'Турция' }),
      // The details of an offer, a lead whose price changed, the details again: asked again.
      modelCall('get_offer_details', { offer: '1' }),
      modelCall('create_lead', { offer: '1' }),
      modelCall('get_offer_details', { offer: '1' }),
      modelText('Готово.'),
    ]);
    const called: string[] = [];
    const tools = {
      definitions: [],
      call: (name: string, args: string) => {
        called.push(name);
        return Promise.resolve({
          name,
          input: JSON.parse(args) as Record<string, unknown>,
          output: { status: 'ok' },
          ...(name === 'search_tours'
            ? { list: { kind: 'variants', text: 'Список', count: 1 } }
            : {}),
        });
      },
    } as unknown as AiTools;
    const runs = {
      start: () => Promise.resolve('019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d15'),
      spentSince: () => Promise.resolve(0),
      addResponse: () => Promise.resolve(),
      addToolCall: () => Promise.resolve(),
      replied: () => Promise.resolve(),
      fail: () => Promise.resolve(),
    } as unknown as AiRunLog;
    const context = { build: () => Promise.resolve(CONTEXT) } as unknown as AiContextBuilder;
    const settings = { get: (key: string) => Promise.resolve(SETTINGS[key]) };
    const logger: AiTurnLogger = { info: () => undefined, warn: () => undefined };
    const turn = new AiTurn(model, context, tools, runs, settings as never, logger);

    await turn.run(CONTEXT.conversationId, { turnId: 'turn' });

    expect(called).toEqual([
      'search_tours',
      'search_tours',
      'search_tours',
      'get_offer_details',
      'create_lead',
      'get_offer_details',
    ]);
    expect(outputsOf(model).some((one) => one['same_as_before'] === true)).toBe(false);
  });

  it('keys a call by the tool and its arguments in any order; never a tool that does something', () => {
    expect(repeatKey('search_tours', '{"a":1,"b":{"d":[1,2],"c":null}}')).toBe(
      repeatKey('search_tours', '{"b":{"c":null,"d":[1,2]},"a":1}'),
    );
    expect(repeatKey('search_tours', '{"a":1}')).not.toBe(
      repeatKey('get_offer_details', '{"a":1}'),
    );
    expect(repeatKey('search_tours', '{"d":[1,2]}')).not.toBe(
      repeatKey('search_tours', '{"d":[2,1]}'),
    );
    expect(repeatKey('search_tours', 'not json')).toBeUndefined();
    expect(repeatKey('search_tours', '[1]')).toBeUndefined();
    // Stage 10, part 97: the lead of an excursion tour.
    expect([...NOT_REPEATED].sort()).toEqual([
      'choose_offers',
      'create_excursion_lead',
      'create_lead',
      'handoff_to_human',
      'note_for_manager',
      'send_hotel_photos',
      // Stage 10, part 107.
      'set_follow_up',
    ]);
    for (const name of NOT_REPEATED) expect(repeatKey(name, '{}')).toBeUndefined();
  });
});

describe('the photos in a pass with a new list (stage 10, part 55: the owner — only when asked)', () => {
  it('tells send_hotel_photos of the list, and sends no photos asked before the search either', async () => {
    const model = new ScriptedModelClient([
      modelCall('send_hotel_photos', { offer: '№1', list: null, room: null }),
      modelCall('search_tours', { country: 'Турция' }),
      modelCall('send_hotel_photos', { offer: '№2', list: null, room: null }),
      modelText('Подобрала варианты.'),
    ]);
    const seen: (boolean | undefined)[] = [];
    const tools = {
      definitions: [],
      call: (name: string, _args: string, context: ToolContext) => {
        if (name === 'send_hotel_photos') {
          seen.push(context.listInTurn);
          return Promise.resolve({
            name,
            input: {},
            output: { status: 'queued' },
            photos: { caption: 'Sunny Bay', urls: ['https://example.test/1.jpg'] },
          });
        }
        return Promise.resolve({
          name,
          input: {},
          output: { status: 'found' },
          list: { kind: 'hotels', text: 'Список', count: 1 },
        });
      },
    } as unknown as AiTools;
    const runs = {
      start: () => Promise.resolve('019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d15'),
      spentSince: () => Promise.resolve(0),
      addResponse: () => Promise.resolve(),
      addToolCall: () => Promise.resolve(),
      replied: () => Promise.resolve(),
      fail: () => Promise.resolve(),
    } as unknown as AiRunLog;
    const context = { build: () => Promise.resolve(CONTEXT) } as unknown as AiContextBuilder;
    const settings = { get: (key: string) => Promise.resolve(SETTINGS[key]) };
    const logger: AiTurnLogger = { info: () => undefined, warn: () => undefined };
    const turn = new AiTurn(model, context, tools, runs, settings as never, logger);

    const reply = await turn.run(CONTEXT.conversationId, { turnId: 'turn' });

    expect(seen).toEqual([false, true]);
    expect(reply.list?.text).toBe('Список');
    expect(reply.photos).toBeNull();
  });
});
