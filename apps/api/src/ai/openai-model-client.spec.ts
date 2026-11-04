import { once } from 'node:events';
import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { inspect } from 'node:util';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { Secret } from '../config/secret.js';
import { ModelError, type ModelRequest } from './model-client.js';
import { OpenAiModelClient, retryAfterOf } from './openai-model-client.js';
import { modelText } from './scripted-model-client.js';

/** A made-up key: the tests never reach OpenAI, only the server below on 127.0.0.1. */
const KEY = 'sk-proj-TESTONLY-openai-model-client-0123456789';
/** What a customer wrote: OpenAI's errors may echo the request, ours must not. */
const CUSTOMER_TEXT = 'Меня зовут Айгуль, мой номер 996555123456';

interface Received {
  method: string | undefined;
  url: string | undefined;
  headers: IncomingHttpHeaders;
  body: unknown;
}

interface Answer {
  status: number;
  body: unknown;
  headers?: Record<string, string>;
  delayMs?: number;
}

/** OpenAI's API as far as these tests need it: answers each request with the next scripted answer. */
describe('OpenAiModelClient', () => {
  let server: Server;
  let baseURL: string;
  const received: Received[] = [];
  const answers: Answer[] = [];

  const REQUEST: ModelRequest = {
    model: 'gpt-6-luna',
    instructions: 'Ты — ассистент турфирмы.',
    input: [{ role: 'user', content: CUSTOMER_TEXT }],
    store: false,
    reasoning: { effort: 'low' },
  };

  beforeAll(async () => {
    server = createServer((request, response) => {
      const chunks: Buffer[] = [];
      request.on('data', (chunk: Buffer) => chunks.push(chunk));
      request.on('end', () => {
        received.push({
          method: request.method,
          url: request.url,
          headers: request.headers,
          body: JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown,
        });
        const answer = answers.shift() ?? { status: 500, body: { error: { message: 'none' } } };
        setTimeout(() => {
          if (response.destroyed) return;
          response.writeHead(answer.status, {
            'content-type': 'application/json',
            ...answer.headers,
          });
          response.end(JSON.stringify(answer.body));
        }, answer.delayMs ?? 0);
      });
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    baseURL = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
  });

  afterEach(() => {
    received.length = 0;
    answers.length = 0;
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    server.closeAllConnections();
    server.close();
    await once(server, 'close');
  });

  const client = (timeoutMs?: number) =>
    new OpenAiModelClient({
      apiKey: new Secret(KEY),
      baseURL,
      ...(timeoutMs === undefined ? {} : { timeoutMs }),
    });
  const failure = async (work: Promise<unknown>): Promise<ModelError> => {
    const error = await work.then(
      () => undefined,
      (thrown: unknown) => thrown,
    );
    if (!(error instanceof ModelError))
      throw new Error(`expected a ModelError, got ${String(error)}`);
    return error;
  };

  it('sends the request as given, with the key, once, and gives back the answer', async () => {
    const answer = {
      ...modelText('Здравствуйте!'),
      object: 'response',
      created_at: 1,
      model: 'gpt-6-luna',
    };
    answers.push({ status: 200, body: answer });

    const response = await client().respond(REQUEST);

    expect(response.output).toEqual(answer.output);
    expect(received).toHaveLength(1);
    expect(received[0]).toMatchObject({ method: 'POST', url: '/v1/responses', body: REQUEST });
    expect(received[0]!.headers.authorization).toBe(`Bearer ${KEY}`);
  });

  it('reads a 429 as rate_limited with the wait the answer asks for, and does not retry', async () => {
    answers.push({
      status: 429,
      body: { error: { message: `slow down: ${CUSTOMER_TEXT}`, code: 'rate_limit_exceeded' } },
      headers: { 'retry-after-ms': '1500' },
    });

    const error = await failure(client().respond(REQUEST));

    expect(error).toMatchObject({ code: 'rate_limited', status: 429, retryAfterMs: 1_500 });
    expect(received).toHaveLength(1);
  });

  it('reads a 429 of a used-up quota as quota_exceeded', async () => {
    answers.push({
      status: 429,
      body: { error: { message: 'You exceeded your current quota', code: 'insufficient_quota' } },
    });

    expect(await failure(client().respond(REQUEST))).toMatchObject({ code: 'quota_exceeded' });
  });

  it('reads a 429 of no credits left as quota_exceeded, as OpenAI answers since 2026-11', async () => {
    answers.push({
      status: 429,
      body: {
        error: {
          message: 'You have no credits remaining.',
          type: 'insufficient_quota',
          code: 'credit_balance_exhausted',
        },
      },
    });

    expect(await failure(client().respond(REQUEST))).toMatchObject({ code: 'quota_exceeded' });
  });

  it('reads a server error as unavailable, a refused key as unauthorized, once each', async () => {
    answers.push({ status: 503, body: { error: { message: 'overloaded' } } });
    answers.push({ status: 401, body: { error: { message: 'Incorrect API key provided' } } });

    expect(await failure(client().respond(REQUEST))).toMatchObject({
      code: 'unavailable',
      status: 503,
    });
    expect(await failure(client().respond(REQUEST))).toMatchObject({
      code: 'unauthorized',
      status: 401,
    });
    expect(received).toHaveLength(2);
  });

  it('says only the code and the status of a refused request: never its text, the answer or the key', async () => {
    answers.push({
      status: 400,
      body: { error: { message: `Invalid input: ${CUSTOMER_TEXT}`, param: 'input' } },
    });

    const error = await failure(client().respond(REQUEST));

    expect(error.code).toBe('rejected');
    expect(error.message).toBe('the request to the model failed: rejected (HTTP 400)');
    const printed = `${error.message} ${inspect(error)} ${JSON.stringify(error)} ${String(error.stack)}`;
    expect(printed).not.toContain('Айгуль');
    expect(printed).not.toContain(KEY);
    expect(error.cause).toBeUndefined();
  });

  it('reads no answer in time as timeout, and no server as unavailable', async () => {
    answers.push({ status: 200, body: modelText('поздно'), delayMs: 1_000 });

    expect(await failure(client(100).respond(REQUEST))).toMatchObject({ code: 'timeout' });

    const nowhere = new OpenAiModelClient({
      apiKey: new Secret(KEY),
      baseURL: 'http://127.0.0.1:9/v1',
    });
    expect(await failure(nowhere.respond(REQUEST))).toMatchObject({ code: 'unavailable' });
  });

  it('reads a request the caller gave up on as cancelled', async () => {
    answers.push({ status: 200, body: modelText('поздно'), delayMs: 1_000 });
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 50);

    expect(await failure(client().respond(REQUEST, controller.signal))).toMatchObject({
      code: 'cancelled',
    });
  });

  it('takes nothing from the environment: the address, the organization, the project, the log', async () => {
    vi.stubEnv('OPENAI_BASE_URL', 'http://127.0.0.1:9/elsewhere');
    vi.stubEnv('OPENAI_API_KEY', 'sk-proj-TESTONLY-from-the-environment-000000');
    vi.stubEnv('OPENAI_ORG_ID', 'org-TESTONLY');
    vi.stubEnv('OPENAI_PROJECT_ID', 'proj-TESTONLY');
    vi.stubEnv('OPENAI_LOG', 'debug');
    const printed = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const debugged = vi.spyOn(console, 'debug').mockImplementation(() => undefined);
    const informed = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    answers.push({ status: 200, body: modelText('Здравствуйте!') });

    await client().respond(REQUEST);

    expect(received).toHaveLength(1);
    expect(received[0]!.headers.authorization).toBe(`Bearer ${KEY}`);
    expect(received[0]!.headers['openai-organization']).toBeUndefined();
    expect(received[0]!.headers['openai-project']).toBeUndefined();
    expect([...printed.mock.calls, ...debugged.mock.calls, ...informed.mock.calls]).toEqual([]);
  });

  it('never shows its key when printed or serialized', () => {
    const one = client();

    expect(JSON.stringify(one)).not.toContain(KEY);
    expect(inspect(one, { depth: 10, showHidden: true })).not.toContain(KEY);
  });
});

describe('retryAfterOf', () => {
  const headers = (values: Record<string, string>) => new Headers(values);

  it('reads milliseconds first, then seconds, then a date; nothing usable is undefined', () => {
    const now = Date.parse('2026-10-13T10:00:00Z');

    expect(retryAfterOf(headers({ 'retry-after-ms': '250.4', 'retry-after': '9' }), now)).toBe(251);
    expect(retryAfterOf(headers({ 'retry-after': '2' }), now)).toBe(2_000);
    expect(retryAfterOf(headers({ 'retry-after-ms': '', 'retry-after': '2' }), now)).toBe(2_000);
    expect(retryAfterOf(headers({ 'retry-after': 'Tue, 13 Oct 2026 10:00:05 GMT' }), now)).toBe(
      5_000,
    );
    expect(retryAfterOf(headers({ 'retry-after': 'soon' }), now)).toBeUndefined();
    expect(retryAfterOf(headers({}), now)).toBeUndefined();
    expect(retryAfterOf(undefined, now)).toBeUndefined();
  });
});
