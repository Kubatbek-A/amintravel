import { describe, expect, it } from 'vitest';
import { ModelError, NoKeyModelClient, type ModelRequest } from './model-client.js';
import {
  modelCall,
  modelText,
  ScriptedModelClient,
  scriptedReasoning,
} from './scripted-model-client.js';

const request = (text: string): ModelRequest => ({
  model: 'gpt-6-luna',
  input: [{ role: 'user', content: text }],
  store: false,
});

describe('ScriptedModelClient', () => {
  it('answers with its script in order and records each request as it was then', async () => {
    const client = new ScriptedModelClient([
      modelCall('search_tours', { country: 'Турция' }),
      modelText('Вот туры'),
    ]);
    const first = request('Хочу в Турцию');

    const call = await client.respond(first);
    (first.input as unknown[]).push({ role: 'user', content: 'ещё' });
    const reply = await client.respond(first);

    expect(call.output[0]).toMatchObject({
      type: 'function_call',
      name: 'search_tours',
      arguments: '{"country":"Турция"}',
    });
    expect(reply.output[0]).toMatchObject({ type: 'message', content: [{ text: 'Вот туры' }] });
    expect(client.requests.map((one) => (one.input as unknown[]).length)).toEqual([1, 2]);
    expect(client.remaining).toBe(0);
  });

  it('throws a scripted failure, gives what a function of the request gives, and fails past its script', async () => {
    const client = new ScriptedModelClient([
      new ModelError('unavailable', { status: 503 }),
      (asked) => modelText(`Вы написали: ${JSON.stringify(asked.input)}`),
    ]);

    await expect(client.respond(request('а'))).rejects.toMatchObject({ code: 'unavailable' });
    expect((await client.respond(request('б'))).output[0]).toMatchObject({
      content: [{ text: 'Вы написали: [{"role":"user","content":"б"}]' }],
    });
    await expect(client.respond(request('в'))).rejects.toThrow(/no answer scripted for request 3/);
  });

  it('gives a reasoning item along with a call, encrypted content and all', async () => {
    const reasoning = scriptedReasoning('enc-1');
    const client = new ScriptedModelClient([modelCall('get_search_options', {}, { reasoning })]);

    const response = await client.respond(request('куда можно?'));

    expect(response.output[0]).toEqual(reasoning);
    expect(response.output[1]).toMatchObject({ type: 'function_call' });
  });

  it('is cancelled before it answers when the signal is aborted', async () => {
    const client = new ScriptedModelClient([modelText('нет')]);

    await expect(client.respond(request('а'), AbortSignal.abort())).rejects.toMatchObject({
      code: 'cancelled',
    });
    expect(client.remaining).toBe(1);
  });
});

describe('NoKeyModelClient', () => {
  it('fails every request with no_key', async () => {
    await expect(new NoKeyModelClient().respond()).rejects.toMatchObject({ code: 'no_key' });
  });
});
