import { once } from 'node:events';
import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { inspect } from 'node:util';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ModelError } from '../ai/model-client.js';
import { Secret } from '../config/secret.js';
import { OpenAiSpeechToText } from './openai-speech-to-text.js';
import { oggOpusSample } from './ogg-opus-sample.js';
import type { SpeechRequest } from './speech-to-text.js';

/** A made-up key: the tests never reach OpenAI, only the server below on 127.0.0.1. */
const KEY = 'sk-proj-TESTONLY-openai-speech-to-text-0123456789';
/** What a customer said: OpenAI's errors may echo it, ours must not. */
const SAID = 'Меня зовут Айгуль, мой номер 996555123456';

interface Received {
  url: string | undefined;
  headers: IncomingHttpHeaders;
  form: FormData;
}

interface Answer {
  status: number;
  body: unknown;
  delayMs?: number;
}

/** OpenAI's API as far as these tests need it: reads the form of each request, answers by script. */
describe('OpenAiSpeechToText', () => {
  let server: Server;
  let baseURL: string;
  const received: Received[] = [];
  const answers: Answer[] = [];
  const audio = oggOpusSample({ seconds: 2 }).bytes;
  const REQUEST: SpeechRequest = {
    audio,
    fileName: 'voice.ogg',
    mimeType: 'audio/ogg',
    model: 'gpt-transcribe',
    languages: ['ru', 'ky'],
    prompt: 'Разговор клиента с турфирмой',
  };

  beforeAll(async () => {
    server = createServer((request, response) => {
      const chunks: Buffer[] = [];
      request.on('data', (chunk: Buffer) => chunks.push(chunk));
      request.on('end', () => {
        void new Response(Buffer.concat(chunks), {
          headers: { 'content-type': request.headers['content-type'] ?? '' },
        })
          .formData()
          .then((form) => {
            received.push({ url: request.url, headers: request.headers, form });
            const answer = answers.shift() ?? { status: 500, body: { error: { message: 'none' } } };
            setTimeout(() => {
              if (response.destroyed) return;
              response.writeHead(answer.status, { 'content-type': 'application/json' });
              response.end(JSON.stringify(answer.body));
            }, answer.delayMs ?? 0);
          });
      });
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    baseURL = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
  });

  afterEach(() => {
    received.length = 0;
    answers.length = 0;
  });

  afterAll(async () => {
    server.closeAllConnections();
    server.close();
    await once(server, 'close');
  });

  const client = (timeoutMs?: number) =>
    new OpenAiSpeechToText({
      apiKey: new Secret(KEY),
      baseURL,
      ...(timeoutMs === undefined ? {} : { timeoutMs }),
    });
  const failure = async (work: Promise<unknown>): Promise<ModelError> => {
    const error = await work.then(
      () => undefined,
      (thrown: unknown) => thrown,
    );
    if (!(error instanceof ModelError)) {
      throw new Error(`expected a ModelError, got ${String(error)}`);
    }
    return error;
  };

  it('sends the file, the model, the languages and the hint once, with the key, and reads the answer', async () => {
    answers.push({
      status: 200,
      body: {
        text: 'Хочу в Турцию в ноябре',
        languages: [{ code: 'ru' }, { code: 'ky' }],
        usage: { type: 'duration', seconds: 2 },
      },
    });

    const result = await client().transcribe(REQUEST);

    expect(result).toEqual({ text: 'Хочу в Турцию в ноябре', languages: ['ru', 'ky'], seconds: 2 });
    expect(received).toHaveLength(1);
    const [sent] = received;
    expect(sent!.url).toBe('/v1/audio/transcriptions');
    expect(sent!.headers.authorization).toBe(`Bearer ${KEY}`);
    expect(sent!.form.get('model')).toBe('gpt-transcribe');
    expect(sent!.form.get('response_format')).toBe('json');
    expect(sent!.form.get('prompt')).toBe('Разговор клиента с турфирмой');
    expect(sent!.form.getAll('languages[]')).toEqual(['ru', 'ky']);
    const file = sent!.form.get('file') as File;
    expect(file.name).toBe('voice.ogg');
    expect(file.type).toBe('audio/ogg');
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(audio);
  });

  it('leaves out the languages and the hint when there are none, and reads an answer without them', async () => {
    answers.push({ status: 200, body: { text: '' } });

    const result = await client().transcribe({ ...REQUEST, languages: [], prompt: '' });

    expect(result).toEqual({ text: '', languages: [], seconds: undefined });
    expect([...received[0]!.form.keys()].sort()).toEqual(['file', 'model', 'response_format']);
  });

  it('reads a refusal by its status, never its text, and does not retry', async () => {
    answers.push({ status: 400, body: { error: { message: `Unsupported file: ${SAID}` } } });
    answers.push({ status: 429, body: { error: { message: SAID, code: 'insufficient_quota' } } });
    answers.push({ status: 503, body: { error: { message: SAID } } });
    answers.push({ status: 401, body: { error: { message: SAID } } });

    const refused = await failure(client().transcribe(REQUEST));
    const quota = await failure(client().transcribe(REQUEST));
    const down = await failure(client().transcribe(REQUEST));
    const key = await failure(client().transcribe(REQUEST));

    expect([refused, quota, down, key].map((error) => [error.code, error.status])).toEqual([
      ['rejected', 400],
      ['quota_exceeded', 429],
      ['unavailable', 503],
      ['unauthorized', 401],
    ]);
    expect(received).toHaveLength(4);
    for (const error of [refused, quota, down, key]) {
      expect(`${error.message} ${inspect(error)}`).not.toContain('996555123456');
      expect(`${error.message} ${inspect(error)}`).not.toContain('Айгуль');
    }
  });

  it('gives up in its time, and stops when the caller does', async () => {
    answers.push({ status: 200, body: { text: 'поздно' }, delayMs: 1_000 });
    const slow = await failure(client(100).transcribe(REQUEST));
    answers.push({ status: 200, body: { text: 'поздно' }, delayMs: 1_000 });
    const controller = new AbortController();
    const asked = client().transcribe(REQUEST, controller.signal);
    setTimeout(() => controller.abort(), 50);
    const stopped = await failure(asked);

    expect(slow.code).toBe('timeout');
    expect(stopped.code).toBe('cancelled');
  });

  it('never shows its key', () => {
    const speech = client();

    expect(JSON.stringify({ speech })).not.toContain(KEY);
    expect(inspect(speech, { depth: 5 })).not.toContain(KEY);
    expect(String(inspect(speech))).toBe('OpenAiSpeechToText');
  });
});
