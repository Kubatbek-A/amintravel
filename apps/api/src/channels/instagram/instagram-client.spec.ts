import { describe, expect, it } from 'vitest';
import { Secret } from '../../config/secret.js';
import { InstagramCallError, InstagramClient } from './instagram-client.js';

const TOKEN = 'IGAAtest-access-token-0123456789abcdef';
const ACCOUNT = '17841400000000000';
const PERSON = '1234567890123456';

interface Seen {
  url: URL;
  init: RequestInit;
}

function clientAnswering(
  answer: () => Response | Promise<Response>,
  seen: Seen[] = [],
): InstagramClient {
  return new InstagramClient({
    graphUrl: 'https://graph.facebook.com/v27.0',
    accessToken: new Secret(TOKEN),
    accountId: ACCOUNT,
    fetch: (input, init) => {
      seen.push({ url: new URL(input instanceof Request ? input.url : input), init: init ?? {} });
      return Promise.resolve(answer());
    },
  });
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
const signal = () => AbortSignal.timeout(5_000);

describe('the client of the Graph API', () => {
  it('sends a text to the person from the account, with the token in the header only', async () => {
    const seen: Seen[] = [];
    await clientAnswering(() => json({ recipient_id: PERSON, message_id: 'm' }), seen).sendText(
      PERSON,
      'Здравствуйте',
      signal(),
    );

    expect(seen).toHaveLength(1);
    const [call] = seen;
    expect(call?.url.href).toBe(`https://graph.facebook.com/v27.0/${ACCOUNT}/messages`);
    expect(call?.init.method).toBe('POST');
    expect(call?.init.redirect).toBe('error');
    expect((call?.init.headers as Record<string, string>)['Authorization']).toBe(`Bearer ${TOKEN}`);
    expect(JSON.parse(call?.init.body as string)).toEqual({
      recipient: { id: PERSON },
      message: { text: 'Здравствуйте' },
    });
    expect(call?.url.href).not.toContain(TOKEN);
  });

  it('sends an image by its address and the actions of the sender', async () => {
    const seen: Seen[] = [];
    const client = clientAnswering(() => json({ recipient_id: PERSON }), seen);
    await client.sendImage(PERSON, 'https://example.com/a.jpg', signal());
    await client.senderAction(PERSON, 'typing_on', signal());

    expect(JSON.parse(seen[0]?.init.body as string)).toEqual({
      recipient: { id: PERSON },
      message: { attachment: { type: 'image', payload: { url: 'https://example.com/a.jpg' } } },
    });
    expect(JSON.parse(seen[1]?.init.body as string)).toEqual({
      recipient: { id: PERSON },
      sender_action: 'typing_on',
    });
  });

  it('reads the username of a person in lower case', async () => {
    const seen: Seen[] = [];
    const username = await clientAnswering(
      () => json({ username: 'Second.Account', id: PERSON }),
      seen,
    ).usernameOf(PERSON, signal());

    expect(username).toBe('second.account');
    expect(seen[0]?.url.pathname).toBe(`/v27.0/${PERSON}`);
    expect(seen[0]?.url.searchParams.get('fields')).toBe('username');
  });

  it('reads the subscribed fields and subscribes the account to messages', async () => {
    const seen: Seen[] = [];
    const client = clientAnswering(
      () => json({ data: [{ subscribed_fields: ['messages', 'comments'] }] }),
      seen,
    );

    expect(await client.subscribedFields(signal())).toEqual(['messages', 'comments']);
    await client.subscribeMessages(signal());
    expect(seen[1]?.init.method).toBe('POST');
    expect(seen[1]?.url.pathname).toBe(`/v27.0/${ACCOUNT}/subscribed_apps`);
    expect(seen[1]?.url.searchParams.get('subscribed_fields')).toBe('messages');
  });

  it("gives Meta's status and numbers, never its text", async () => {
    const error: unknown = await clientAnswering(() =>
      json(
        {
          error: {
            message: `(#10) the person ${PERSON} cannot be messaged`,
            code: 10,
            error_subcode: 2534022,
          },
        },
        400,
      ),
    )
      .sendText(PERSON, 'text', signal())
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(InstagramCallError);
    const call = error as InstagramCallError;
    expect(call.status).toBe(400);
    expect(call.metaCode).toBe(10);
    expect(call.metaSubcode).toBe(2534022);
    expect(call.message).toBe('Instagram could not send a text: HTTP 400, code 10/2534022');
    expect(call.message).not.toContain(PERSON);
  });

  it('reads an answer without a body of JSON as its status alone', async () => {
    const error = (await clientAnswering(() => new Response('bad gateway', { status: 502 }))
      .sendText(PERSON, 'text', signal())
      .catch((caught: unknown) => caught)) as InstagramCallError;

    expect(error.status).toBe(502);
    expect(error.metaCode).toBeUndefined();
  });

  it('says no answer when the call fails, without the address', async () => {
    const client = new InstagramClient({
      graphUrl: 'https://graph.facebook.com/v27.0',
      accessToken: new Secret(TOKEN),
      accountId: ACCOUNT,
      fetch: () => Promise.reject(new TypeError(`fetch failed for ${PERSON}`)),
    });
    const error = (await client
      .sendText(PERSON, 'text', signal())
      .catch((caught: unknown) => caught)) as InstagramCallError;

    expect(error.status).toBeUndefined();
    expect(error.message).not.toContain(PERSON);
    expect(error.message).not.toContain(TOKEN);
  });

  it('gives up on a call that does not answer in time', async () => {
    const client = new InstagramClient({
      graphUrl: 'https://graph.facebook.com/v27.0',
      accessToken: new Secret(TOKEN),
      accountId: ACCOUNT,
      timeoutMs: 20,
      fetch: (_input, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(init.signal?.reason as Error));
        }),
    });

    const error = (await client
      .sendText(PERSON, 'text', signal())
      .catch((caught: unknown) => caught)) as InstagramCallError;
    expect(error).toBeInstanceOf(InstagramCallError);
    expect(error.status).toBeUndefined();
  });
});
