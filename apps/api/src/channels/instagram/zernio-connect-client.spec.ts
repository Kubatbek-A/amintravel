import { describe, expect, it } from 'vitest';
import { ConfigValidationError, loadConfig, zernioConfigOf } from '../../config/config.js';
import { Secret } from '../../config/secret.js';
import { ChannelSendError } from '../channel-gateway.js';
import { isAnotherAccount } from './instagram-account.js';
import { ZernioClient, ZernioNoAccountError } from './zernio-client.js';
import { ZernioGateway } from './zernio-gateway.js';

const signal = AbortSignal.timeout(5_000);
const DATABASE_URL = 'postgres://amin:amin@127.0.0.1:55432/amin';

/** A client whose calls are seen and answered by `answer`, by the method and the path. */
function clientOf(
  answer: (method: string, path: string) => Response,
  accountId: () => Promise<string | null> = () => Promise.resolve('account-db'),
) {
  const seen: { method: string; url: string; body: unknown; headers: Record<string, string> }[] =
    [];
  const client = new ZernioClient({
    apiKey: new Secret('sk-secret-key'),
    accountId,
    fetch: (url, init) => {
      const method = init?.method ?? 'GET';
      seen.push({
        method,
        url: url as string,
        body: typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
        headers: init?.headers as Record<string, string>,
      });
      return Promise.resolve(
        answer(method, (url as string).replace('https://zernio.com/api/v1/', '')),
      );
    },
  });
  return { client, seen };
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/**
 * The calls of Zernio the panel connects Instagram with (stage 10, part 29), as docs.zernio.com
 * describes them, and the account of each message read from the database.
 */
describe('the Zernio client of the connection (stage 10, part 29)', () => {
  it('sends a message as the account it reads for each message, and refuses to send without one', async () => {
    let account: string | null = 'account-db';
    const { client, seen } = clientOf(
      () => json({}),
      () => Promise.resolve(account),
    );

    await client.sendText('conv-1', 'Здравствуйте', { idempotencyKey: 'ig-1:0' }, signal);
    account = 'account-new';
    await client.sendText('conv-1', 'Ещё', { idempotencyKey: 'ig-2:0' }, signal);
    account = null;
    const refused = await client
      .sendText('conv-1', 'Нет', { idempotencyKey: 'ig-3:0' }, signal)
      .catch((error: unknown) => error);

    expect(seen.map((call) => (call.body as { accountId: string }).accountId)).toEqual([
      'account-db',
      'account-new',
    ]);
    expect(refused).toBeInstanceOf(ZernioNoAccountError);
  });

  it('tells the sender that no account is connected: not tried again', async () => {
    const gateway = new ZernioGateway({
      sendText: () => Promise.reject(new ZernioNoAccountError()),
      sendImage: () => Promise.resolve(),
    });

    const error = (await gateway
      .send(
        { messageId: 'm-1', externalId: 'ig-1', numbers: ['zernio:conv-1'], text: 'Да' },
        signal,
      )
      .catch((caught: unknown) => caught)) as ChannelSendError;

    expect(error).toBeInstanceOf(ChannelSendError);
    expect(error.retryable).toBe(false);
    expect(error.message).toContain('no Instagram account is connected');
  });

  it('says a conversation of the account connected before cannot be written to', async () => {
    const gateway = new ZernioGateway({
      sendText: () => Promise.resolve(),
      sendImage: () => Promise.resolve(),
    });

    const error = (await gateway
      .send(
        { messageId: 'm-1', externalId: 'ig-1', numbers: ['was:abc:zernio:conv-1'], text: 'Да' },
        signal,
      )
      .catch((caught: unknown) => caught)) as ChannelSendError;

    expect(error.retryable).toBe(false);
    expect(error.message).toContain('connected before');
  });

  it('asks for the page of consent with the profile, the address of the return and the account to reconnect', async () => {
    const { client, seen } = clientOf(() =>
      json({ authUrl: 'https://www.instagram.com/oauth/authorize?x=1', state: 's' }),
    );

    expect(
      await client.connectUrl(
        { profileId: 'prof-1', redirectUrl: 'https://amin.example/channels?igconnect=m' },
        signal,
      ),
    ).toEqual({ authUrl: 'https://www.instagram.com/oauth/authorize?x=1' });
    await client.connectUrl(
      { profileId: 'prof-1', redirectUrl: 'https://a/b', reconnectAccountId: 'acc-1' },
      signal,
    );

    const first = new URL(seen[0]!.url);
    expect(first.pathname).toBe('/api/v1/connect/instagram');
    expect(Object.fromEntries(first.searchParams)).toEqual({
      profileId: 'prof-1',
      redirect_url: 'https://amin.example/channels?igconnect=m',
    });
    expect(new URL(seen[1]!.url).searchParams.get('reconnectAccountId')).toBe('acc-1');
    expect(seen[0]!.headers['Authorization']).toBe('Bearer sk-secret-key');
  });

  it('takes an account re-enabled at once instead of an address', async () => {
    const { client } = clientOf(() => json({ account: { _id: 'acc-7' } }));

    expect(await client.connectUrl({ profileId: 'p', redirectUrl: 'https://a/b' }, signal)).toEqual(
      { accountId: 'acc-7' },
    );
  });

  it('reads an account with its profile given either way, and none for a 404', async () => {
    const { client } = clientOf((_method, path) =>
      path === 'accounts/acc-1'
        ? json({
            account: {
              _id: 'acc-1',
              platform: 'instagram',
              profileId: { _id: 'prof-1', name: 'Турфирма' },
              username: '@agency.kg',
              platformUserId: '17841400000000000',
              isActive: true,
            },
          })
        : path === 'accounts/acc-2'
          ? json({ account: { _id: 'acc-2', platform: 'facebook', profileId: 'prof-2' } })
          : json({ error: 'Not found' }, 404),
    );

    expect(await client.account('acc-1', signal)).toEqual({
      id: 'acc-1',
      platform: 'instagram',
      profileId: 'prof-1',
      username: 'agency.kg',
      platformUserId: '17841400000000000',
      active: true,
      needsReconnection: false,
    });
    expect(await client.account('acc-2', signal)).toMatchObject({
      platform: 'facebook',
      profileId: 'prof-2',
    });
    expect(await client.account('acc-3', signal)).toBeNull();
  });

  it('reads the health of an account: a dead token or a disconnect needs a reconnect', async () => {
    const answers: Record<string, unknown> = {
      'accounts/ok/health': { status: 'healthy', tokenStatus: { valid: true }, issues: [] },
      'accounts/stale/health': {
        status: 'healthy',
        tokenStatus: { valid: true },
        disconnectionType: 'unintentional',
      },
      'accounts/dead/health': {
        status: 'error',
        tokenStatus: { valid: false },
        disconnectReason: 'Token expired',
        disconnectionType: 'unintentional',
      },
      'accounts/listed/health': { status: 'warning', needsReconnect: true },
      'accounts/warn/health': { status: 'warning', issues: ['Analytics sync failing'] },
    };
    const { client } = clientOf((_method, path) =>
      path in answers ? json(answers[path]) : json({}, 404),
    );

    expect(await client.accountHealth('ok', signal)).toEqual({
      status: 'healthy',
      needsReconnect: false,
      reason: undefined,
      username: undefined,
    });
    expect(await client.accountHealth('stale', signal)).toMatchObject({
      status: 'healthy',
      needsReconnect: false,
    });
    expect(await client.accountHealth('dead', signal)).toMatchObject({
      status: 'error',
      needsReconnect: true,
      reason: 'Token expired',
    });
    expect(await client.accountHealth('listed', signal)).toMatchObject({ needsReconnect: true });
    expect(await client.accountHealth('warn', signal)).toMatchObject({
      status: 'warning',
      needsReconnect: false,
      reason: 'Analytics sync failing',
    });
    expect(await client.accountHealth('gone', signal)).toBeNull();
  });

  it('disconnects an account, one Zernio has no more too', async () => {
    const { client, seen } = clientOf((_method, path) =>
      path === 'accounts/acc-1' ? json({ message: 'ok' }) : json({}, 404),
    );

    await client.deleteAccount('acc-1', signal);
    await client.deleteAccount('acc-gone', signal);

    expect(seen.map((call) => call.method)).toEqual(['DELETE', 'DELETE']);
  });

  it('lists the profiles and the webhooks, makes a webhook and completes one', async () => {
    const { client, seen } = clientOf((method, path) =>
      path === 'profiles'
        ? json({ profiles: [{ _id: 'p-1', isDefault: true }, { _id: 'p-2' }] })
        : method === 'GET'
          ? json({
              webhooks: [
                {
                  _id: 'w-1',
                  url: 'https://a/api/webhooks/instagram',
                  events: ['message.received'],
                },
              ],
            })
          : json({ success: true }),
    );

    expect(await client.profiles(signal)).toEqual([
      { id: 'p-1', isDefault: true },
      { id: 'p-2', isDefault: false },
    ]);
    expect(await client.webhooks(signal)).toEqual([
      {
        id: 'w-1',
        url: 'https://a/api/webhooks/instagram',
        events: ['message.received'],
        active: true,
        secret: undefined,
      },
    ]);
    await client.createWebhook(
      { name: 'amin Instagram', url: 'https://a/x', secret: 's', events: ['message.received'] },
      signal,
    );
    await client.updateWebhook({ id: 'w-1', events: ['message.received', 'message.sent'] }, signal);

    expect(seen.slice(2).map((call) => [call.method, call.body])).toEqual([
      [
        'POST',
        {
          name: 'amin Instagram',
          url: 'https://a/x',
          secret: 's',
          events: ['message.received'],
          isActive: true,
        },
      ],
      ['PUT', { webhookId: 'w-1', events: ['message.received', 'message.sent'], isActive: true }],
    ]);
  });
});

describe('Zernio in the environment (stage 10, part 29)', () => {
  const KEYS = {
    DATABASE_URL,
    ZERNIO_API_KEY: 'sk-test-0123456789abcdef',
    ZERNIO_WEBHOOK_SECRET: 'whsec-0123456789abcdef',
  };

  it('needs only its key and the secret of its webhook: the account is connected from the panel', () => {
    expect(zernioConfigOf(loadConfig(KEYS))).toMatchObject({
      accountId: undefined,
      profileId: undefined,
    });
    expect(
      zernioConfigOf(loadConfig({ ...KEYS, ZERNIO_ACCOUNT_ID: 'acc-1', ZERNIO_PROFILE_ID: 'p-1' })),
    ).toMatchObject({ accountId: 'acc-1', profileId: 'p-1' });
  });

  it('refuses an account or a profile without the key', () => {
    expect(() => loadConfig({ DATABASE_URL, ZERNIO_ACCOUNT_ID: 'acc-1' })).toThrow(
      ConfigValidationError,
    );
    expect(() => loadConfig({ DATABASE_URL, ZERNIO_PROFILE_ID: 'p-1' })).toThrow(
      ConfigValidationError,
    );
  });
});

describe('another Instagram account (stage 10, part 29)', () => {
  const before = { accountId: 'acc-1', username: 'agency.kg', platformUserId: '1784' };

  it('is told by Instagram’s own id, else by the username; the same account or nothing to tell by — the same', () => {
    expect(
      isAnotherAccount(before, { accountId: 'acc-2', username: 'agency.kg', platformUserId: '99' }),
    ).toBe(true);
    expect(
      isAnotherAccount(before, { accountId: 'acc-2', username: 'other', platformUserId: '1784' }),
    ).toBe(false);
    expect(
      isAnotherAccount(
        { accountId: null, username: 'Agency.KG', platformUserId: null },
        { accountId: 'acc-2', username: '@agency.kg', platformUserId: '99' },
      ),
    ).toBe(false);
    expect(
      isAnotherAccount(
        { accountId: null, username: 'agency.kg', platformUserId: null },
        { accountId: 'acc-2', username: 'travel.kg', platformUserId: null },
      ),
    ).toBe(true);
    expect(
      isAnotherAccount(before, { accountId: 'acc-1', username: 'x', platformUserId: '2' }),
    ).toBe(false);
    expect(
      isAnotherAccount(
        { accountId: 'acc-1', username: null, platformUserId: null },
        { accountId: 'acc-2', username: 'x', platformUserId: '2' },
      ),
    ).toBe(false);
  });
});
