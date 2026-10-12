import { describe, expect, it } from 'vitest';
import { Secret } from '../../config/secret.js';
import { WahaClient } from './waha-client.js';

const BASE = 'http://waha:3000';
const KEY = 'test-waha-api-key-0123456789abcdef01234';
const CHAT = '996555000001@c.us';
const signal = AbortSignal.timeout(5_000);

interface Seen {
  method: string;
  url: string;
  body: unknown;
}

/** WAHA as a function: answers every request with `status`, and records it. */
function fakeWaha(status = 200) {
  const seen: Seen[] = [];
  const fetchStub = ((input: string | URL | Request, init: RequestInit = {}) => {
    seen.push({
      method: init.method ?? 'GET',
      url: input instanceof Request ? input.url : input.toString(),
      body: typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
    });
    return Promise.resolve(
      new Response('{}', { status, headers: { 'content-type': 'application/json' } }),
    );
  }) as typeof fetch;
  const client = new WahaClient({ baseUrl: BASE, apiKey: new Secret(KEY), fetch: fetchStub });
  return { client, seen };
}

/** The messages of a chat the client changes after they went (stage 3, live fixes). */
describe('the WAHA client and the messages that went', () => {
  it('edits our own message of a chat by its serialized id, with the new text only', async () => {
    const { client, seen } = fakeWaha();

    await client.editMessage(CHAT, `true_${CHAT}_3EB0AA`, 'Тур в Анталью', signal);

    expect(seen).toEqual([
      {
        method: 'PUT',
        url: `${BASE}/api/default/chats/996555000001%40c.us/messages/true_996555000001%40c.us_3EB0AA`,
        body: { text: 'Тур в Анталью' },
      },
    ]);
  });

  it('sends a reply that quotes a message with its serialized id, and none without it', async () => {
    const { client, seen } = fakeWaha();

    await client.sendText(
      { chatId: CHAT, text: 'Да, есть', id: '3EB0BB', replyTo: `false_${CHAT}_3EB0AA` },
      signal,
    );
    await client.sendText({ chatId: CHAT, text: 'Ещё', id: '3EB0CC' }, signal);

    expect(seen.map(({ body }) => body)).toEqual([
      {
        session: 'default',
        chatId: CHAT,
        text: 'Да, есть',
        id: '3EB0BB',
        reply_to: `false_${CHAT}_3EB0AA`,
      },
      { session: 'default', chatId: CHAT, text: 'Ещё', id: '3EB0CC' },
    ]);
  });

  it('names the operation and the status of an edit WAHA refused, nothing of the chat', async () => {
    const { client } = fakeWaha(422);

    const failure = await client
      .editMessage(CHAT, `true_${CHAT}_3EB0AA`, 'Тур', signal)
      .catch((error: unknown) => error as Error);

    expect(failure).toMatchObject({ message: 'WAHA could not edit the message: HTTP 422' });
  });
});
