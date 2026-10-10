import { text } from 'node:stream/consumers';
import { describe, expect, it } from 'vitest';
import { Secret } from '../../config/secret.js';
import { WahaCallError, WahaClient } from './waha-client.js';

const BASE = 'http://waha:3000';
const KEY = 'test-waha-api-key-0123456789abcdef01234';
const NUMBER = '996555000001';
const signal = AbortSignal.timeout(5_000);

interface Seen {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: unknown;
}

/** WAHA as a function: answers each request with what `answer` gives, and records it. */
function fakeWaha(answer: (request: Seen) => Response | Promise<Response>) {
  const seen: Seen[] = [];
  const fetchStub = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const request: Seen = {
      method: init.method ?? 'GET',
      url: input instanceof Request ? input.url : input.toString(),
      headers: Object.fromEntries(new Headers(init.headers).entries()),
      body: typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
    };
    seen.push(request);
    return answer(request);
  }) as typeof fetch;
  const client = new WahaClient({ baseUrl: BASE, apiKey: new Secret(KEY), fetch: fetchStub });
  return { client, seen };
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** What a call threw. */
async function failure(work: Promise<unknown>): Promise<Error> {
  try {
    await work;
  } catch (error) {
    return error as Error;
  }
  throw new Error('the call succeeded');
}

describe('the WAHA client', () => {
  it('sends the key in the header, never in the address', async () => {
    const { client, seen } = fakeWaha(() => json({ name: 'default', status: 'WORKING' }));

    expect(await client.session(signal)).toEqual({ status: 'WORKING' });

    expect(seen).toEqual([
      {
        method: 'GET',
        url: `${BASE}/api/sessions/default`,
        headers: { 'x-api-key': KEY, accept: 'application/json' },
        body: undefined,
      },
    ]);
  });

  it('gives null for a session WAHA does not have', async () => {
    const { client } = fakeWaha(() => json({ statusCode: 404 }, 404));

    expect(await client.session(signal)).toBeNull();
  });

  it('creates the session with its configuration and starts it', async () => {
    const { client, seen } = fakeWaha(() => json({ name: 'default', status: 'STARTING' }, 201));

    await client.createSession({ client: { deviceName: 'Amin' } }, signal);

    expect(seen[0]).toMatchObject({
      method: 'POST',
      url: `${BASE}/api/sessions`,
      headers: { 'content-type': 'application/json' },
      body: { name: 'default', start: true, config: { client: { deviceName: 'Amin' } } },
    });
  });

  it.each(['start', 'restart', 'stop', 'logout'] as const)(
    'asks the session to %s',
    async (action) => {
      const { client, seen } = fakeWaha(() => json({ name: 'default', status: 'STOPPED' }, 201));

      await client.sessionAction(action, signal);

      expect(seen[0]).toMatchObject({
        method: 'POST',
        url: `${BASE}/api/sessions/default/${action}`,
      });
    },
  );

  it('asks for the QR code as an image in JSON', async () => {
    const { client, seen } = fakeWaha(() => json({ mimetype: 'image/png', data: 'iVBORw0KGgo=' }));

    expect(await client.qr(signal)).toEqual({ mimeType: 'image/png', data: 'iVBORw0KGgo=' });
    expect(seen[0]!.url).toBe(`${BASE}/api/default/auth/qr?format=image`);
  });

  it('sends a text with the id it was given, to the chat it was given', async () => {
    const { client, seen } = fakeWaha(() => json({ id: `true_${NUMBER}@c.us_3EB0AA` }, 201));

    await client.sendText({ chatId: `${NUMBER}@c.us`, text: 'Здравствуйте', id: '3EB0AA' }, signal);

    expect(seen[0]).toMatchObject({
      method: 'POST',
      url: `${BASE}/api/sendText`,
      body: { session: 'default', chatId: `${NUMBER}@c.us`, text: 'Здравствуйте', id: '3EB0AA' },
    });
  });

  it('marks the chat read, types, stops and goes offline with the calls of the OpenAPI', async () => {
    const { client, seen } = fakeWaha(() => new Response(null, { status: 201 }));
    const chatId = `${NUMBER}@c.us`;

    await client.sendSeen(chatId, signal);
    await client.startTyping(chatId, signal);
    await client.stopTyping(chatId, signal);
    await client.presence('offline', signal);

    expect(seen.map((request) => [request.method, request.url, request.body])).toEqual([
      ['POST', `${BASE}/api/sendSeen`, { session: 'default', chatId }],
      ['POST', `${BASE}/api/startTyping`, { session: 'default', chatId }],
      ['POST', `${BASE}/api/stopTyping`, { session: 'default', chatId }],
      ['POST', `${BASE}/api/default/presence`, { presence: 'offline' }],
    ]);
  });

  it('reads the LID of a number as its digits, and null when WAHA knows none', async () => {
    const answers = [
      json({ lid: '123456789012345@lid', pn: `${NUMBER}@c.us` }),
      json({ lid: null, pn: `${NUMBER}@c.us` }),
      json({ statusCode: 404 }, 404),
    ];
    const { client, seen } = fakeWaha(() => answers.shift()!);

    expect(await client.lidOf(NUMBER, signal)).toBe('123456789012345');
    expect(await client.lidOf(NUMBER, signal)).toBeNull();
    expect(await client.lidOf(NUMBER, signal)).toBeNull();
    expect(seen[0]!.url).toBe(`${BASE}/api/default/lids/pn/${NUMBER}%40c.us`);
  });

  it('asks for one message of a chat before a moment, reading none of it', async () => {
    const answers = [json([{ id: 'false_x', body: 'старое' }]), json([]), json({}, 404)];
    const { client, seen } = fakeWaha(() => answers.shift()!);
    const before = new Date('2026-10-10T08:00:00.000Z');

    expect(await client.hasMessageBefore(`${NUMBER}@c.us`, before, signal)).toBe(true);
    expect(await client.hasMessageBefore(`${NUMBER}@c.us`, before, signal)).toBe(false);
    // A chat WAHA does not know: no history.
    expect(await client.hasMessageBefore(`${NUMBER}@c.us`, before, signal)).toBe(false);
    const url = new URL(seen[0]!.url);
    expect(url.pathname).toBe(`/api/default/chats/${NUMBER}%40c.us/messages`);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      limit: '1',
      downloadMedia: 'false',
      'filter.timestamp.lte': String(before.getTime() / 1000),
    });
  });

  it('reads the reachout timelock of the account and when it ends', async () => {
    const answers = [
      json({
        enforcementType: 'RESTRICT_ALL_COMPANIONS',
        isActive: true,
        timeEnforcementEnds: 1784477333,
      }),
      json({ enforcementType: 'DEFAULT', isActive: false, timeEnforcementEnds: null }),
    ];
    const { client, seen } = fakeWaha(() => answers.shift()!);

    expect(await client.timelock(signal)).toEqual({
      active: true,
      until: new Date(1784477333 * 1000),
    });
    expect(await client.timelock(signal)).toEqual({ active: false, until: null });
    expect(seen[0]!.url).toBe(`${BASE}/api/sessions/default/timelock`);
  });

  it('reads the quota of new chats: only CAPPED blocks them, whatever else WhatsApp says', async () => {
    const capping = (cappingStatus: string) =>
      json({
        cappingStatus,
        totalQuota: 1000,
        usedQuota: 1000,
        cycleStart: 1782874800,
        cycleEnd: 1785553199,
        mvStatus: null,
        oteStatus: null,
      });
    const answers = [capping('CAPPED'), capping('SECOND_WARNING'), capping('A_NEW_STATUS')];
    const { client, seen } = fakeWaha(() => answers.shift()!);

    expect(await client.capping(signal)).toEqual({
      active: true,
      until: new Date(1785553199 * 1000),
    });
    expect((await client.capping(signal)).active).toBe(false);
    expect((await client.capping(signal)).active).toBe(false);
    expect(seen[0]!.url).toBe(`${BASE}/api/sessions/default/capping`);
  });

  it('asks for the latest messages of a chat since a moment, oldest first and without files', async () => {
    const answers = [json([{ id: 'false_x' }, { id: 'false_y' }]), json({}, 404)];
    const { client, seen } = fakeWaha(() => answers.shift()!);
    const since = new Date('2026-10-10T08:00:00.500Z');

    expect(await client.recentMessages(`${NUMBER}@c.us`, since, 500, signal)).toEqual([
      { id: 'false_x' },
      { id: 'false_y' },
    ]);
    // A chat WAHA does not know has none.
    expect(await client.recentMessages(`${NUMBER}@c.us`, since, 50, signal)).toEqual([]);
    const url = new URL(seen[0]!.url);
    expect(url.pathname).toBe(`/api/default/chats/${NUMBER}%40c.us/messages`);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      limit: '100',
      downloadMedia: 'false',
      sortBy: 'timestamp',
      sortOrder: 'asc',
      'filter.timestamp.gte': String(Math.floor(since.getTime() / 1000)),
    });
  });

  it('keeps a chat id in its own part of the address, whatever it holds', async () => {
    const { client, seen } = fakeWaha(() => json({ hasMedia: true, media: null }));

    expect(await client.mediaUrlOf('../../sessions?x=1', '3EB0/../AA', signal)).toBeNull();
    expect(new URL(seen[0]!.url).pathname).toBe(
      '/api/default/chats/..%2F..%2Fsessions%3Fx%3D1/messages/3EB0%2F..%2FAA',
    );
  });

  it('streams a file of WAHA, with its type and size', async () => {
    const { client } = fakeWaha(
      () =>
        new Response('the photo', {
          status: 200,
          headers: { 'content-type': 'image/jpeg', 'content-length': '9' },
        }),
    );

    const file = await client.file(`${BASE}/api/files/default/3EB0AA.jpeg`, signal);

    expect(file).toMatchObject({ mimeType: 'image/jpeg', size: 9 });
    expect(await text(file!.stream)).toBe('the photo');
  });

  it.each([
    ['another host', 'http://evil.example/api/files/x.jpeg'],
    ['another path of WAHA', `${BASE}/api/server/environment`],
    ['not an address', 'files/x.jpeg'],
  ])('never sends the key to %s', async (_name, url) => {
    const { client, seen } = fakeWaha(() => new Response('x'));

    const error = await failure(client.file(url, signal));

    expect(error).toBeInstanceOf(WahaCallError);
    expect(seen).toEqual([]);
  });

  it('names the operation and the status only, never the address, the body or the key', async () => {
    const { client } = fakeWaha(() =>
      json({ message: `chat ${NUMBER}@c.us not found`, key: KEY }, 500),
    );

    const error = await failure(
      client.sendText({ chatId: `${NUMBER}@c.us`, text: 'Здравствуйте', id: '3EB0AA' }, signal),
    );

    expect(error).toBeInstanceOf(WahaCallError);
    expect(error.message).toBe('WAHA could not send the message: HTTP 500');
    expect((error as WahaCallError).status).toBe(500);
  });

  it('names the error only when WAHA did not answer, nor when its answer has another form', async () => {
    const down = fakeWaha(() => Promise.reject(new TypeError(`fetch failed ${BASE} ${NUMBER}`)));
    const odd = fakeWaha(() => json({ status: 'SLEEPING', name: NUMBER }));

    const errors = [
      await failure(down.client.newMessageId(signal)),
      await failure(odd.client.session(signal)),
    ];

    expect(errors.map((error) => error.message)).toEqual([
      'WAHA could not give a message id: TypeError',
      'WAHA could not read the session: Error',
    ]);
    for (const error of errors) {
      expect(error.message).not.toContain(NUMBER);
      expect(error.message).not.toContain('waha:3000');
    }
  });
});
