import { createHmac } from 'node:crypto';
import {
  AlertsResponseSchema,
  ApiErrorSchema,
  ChannelsErrorCode,
  InstagramChannelSchema,
  InstagramConnectSchema,
} from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { InstagramAccountStore } from '../src/channels/instagram/instagram-account.js';
import { markHash } from '../src/channels/instagram/instagram-channel-admin.js';
import { ZERNIO_CLIENT } from '../src/channels/instagram/instagram.providers.js';
import {
  type ZernioAccountDetails,
  ZernioClient,
  type ZernioHealth,
  type ZernioWebhook,
} from '../src/channels/instagram/zernio-client.js';
import { Secret } from '../src/config/secret.js';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { runMigrations } from '../src/db/migrate.js';
import {
  customerIdentities,
  customers,
  instagramAccount,
  instagramConnectMarks,
  settings,
  settingsHistory,
} from '../src/db/schema.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';

const SECRET = 'whsec-0123456789abcdef';
const KEY = 'sk-test-0123456789abcdef';
/** The account the server had in ZERNIO_ACCOUNT_ID before the panel connected one. */
const LEGACY = '66b2e19d8c3f5a7e9d0b1c2d';
const PROFILE = '64f0aaaaaaaaaaaaaaaaaaaa';
const AUTH_URL = 'https://www.instagram.com/oauth/authorize?client_id=zernio';

/** Zernio as the panel's tests need it: the accounts it has, what it was asked. */
class FakeZernio {
  accounts = new Map<string, ZernioAccountDetails>();
  health = new Map<string, ZernioHealth>();
  hooks: ZernioWebhook[] = [];
  asked: { call: string; args: unknown[] }[] = [];

  #note(call: string, ...args: unknown[]) {
    this.asked.push({ call, args });
  }
  profiles() {
    this.#note('profiles');
    return Promise.resolve([
      { id: 'other-profile', isDefault: false },
      { id: PROFILE, isDefault: true },
    ]);
  }
  connectUrl(request: unknown) {
    this.#note('connectUrl', request);
    return Promise.resolve({ authUrl: AUTH_URL });
  }
  account(accountId: string) {
    this.#note('account', accountId);
    return Promise.resolve(this.accounts.get(accountId) ?? null);
  }
  accountHealth(accountId: string) {
    this.#note('accountHealth', accountId);
    return Promise.resolve(
      this.health.get(accountId) ??
        (this.accounts.has(accountId)
          ? { status: 'healthy', needsReconnect: false, reason: undefined, username: undefined }
          : null),
    );
  }
  deleteAccount(accountId: string) {
    this.#note('deleteAccount', accountId);
    this.accounts.delete(accountId);
    return Promise.resolve();
  }
  webhooks() {
    this.#note('webhooks');
    return Promise.resolve(this.hooks);
  }
  createWebhook(webhook: { url: string; secret: string; events: readonly string[] }) {
    this.#note('createWebhook', webhook);
    this.hooks.push({
      id: 'w-1',
      url: webhook.url,
      events: [...webhook.events],
      active: true,
      secret: webhook.secret,
    });
    return Promise.resolve();
  }
  updateWebhook(webhook: unknown) {
    this.#note('updateWebhook', webhook);
    return Promise.resolve();
  }
}

const instagramOf = (
  id: string,
  overrides: Partial<ZernioAccountDetails> = {},
): ZernioAccountDetails => ({
  id,
  platform: 'instagram',
  profileId: PROFILE,
  username: 'agency.kg',
  platformUserId: '17841400000000001',
  active: true,
  needsReconnection: false,
  ...overrides,
});

/**
 * «Каналы» → Instagram (stage 10, part 29): the account of Zernio connected from the panel and
 * kept in the database. A database of its own: the account is one row, and another account sets
 * the customers of Instagram aside.
 */
describe('the Instagram routes of «Каналы» (stage 10, part 29)', () => {
  const zernio = new FakeZernio();
  let database: { name: string; url: string };
  let app: NestFastifyApplication;
  let db: Db;
  let admin: SignedInManager;

  const call = (
    method: 'GET' | 'POST' | 'PATCH',
    url: string,
    cookie?: string,
    payload?: unknown,
  ) =>
    app.inject({
      method,
      url: `/api/channels/instagram${url}`,
      headers: cookie === undefined ? {} : { cookie },
      ...(payload === undefined ? {} : { payload: payload as Record<string, unknown> }),
    });
  const stateOf = async (cookie = admin.cookie) => {
    const res = await call('GET', '', cookie);
    expect(res.statusCode).toBe(200);
    return InstagramChannelSchema.parse(res.json());
  };
  /** «Подключить»: the address of the page of consent and the mark of the return in it. */
  const started = async (cookie = admin.cookie, path = '/connect') => {
    // «Подключить» is for the first account: one connected is disconnected first.
    if (path === '/connect' && (await row())?.accountId) {
      expect((await call('POST', '/disconnect', cookie)).statusCode).toBe(200);
    }
    const res = await call('POST', path, cookie);
    expect(res.statusCode).toBe(200);
    expect(InstagramConnectSchema.parse(res.json())).toEqual({ authUrl: AUTH_URL });
    const request = zernio.asked.filter((asked) => asked.call === 'connectUrl').at(-1)!.args[0] as {
      redirectUrl: string;
      profileId: string;
      reconnectAccountId?: string;
    };
    const mark = new URL(request.redirectUrl).searchParams.get('igconnect')!;
    return { mark, request };
  };
  const back = (mark: string, accountId: string | undefined, cookie = admin.cookie) =>
    call('POST', '/return', cookie, { mark, ...(accountId === undefined ? {} : { accountId }) });
  const errorOf = (res: { json: () => unknown }) => ApiErrorSchema.parse(res.json());
  const alertsOf = async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/alerts',
      headers: { cookie: admin.cookie },
    });
    return AlertsResponseSchema.parse(res.json()).alerts.filter(
      (alert) => alert.channel === 'instagram',
    );
  };
  const row = async () => (await db.select().from(instagramAccount))[0];

  beforeAll(async () => {
    database = await createDatabase(inject('adminUrl'), 'amin_ig');
    await runMigrations(database.url);
    app = await createTestApp({
      databaseUrl: database.url,
      env: {
        ZERNIO_API_KEY: KEY,
        ZERNIO_WEBHOOK_SECRET: SECRET,
        ZERNIO_ACCOUNT_ID: LEGACY,
        INSTAGRAM_ALLOWED_USERNAMES: '*',
      },
      overrides: [{ provide: ZERNIO_CLIENT, useValue: zernio }],
    });
    db = app.get<Db>(DATABASE);
    admin = await signIn(app, { role: 'admin' });
  });

  beforeEach(() => {
    zernio.asked.length = 0;
  });

  afterAll(async () => {
    await app.close();
    await dropDatabase(inject('adminUrl'), database.name);
  });

  it('opens its routes to administrators only, as WhatsApp’s', async () => {
    const manager = await signIn(app, { role: 'manager' });
    for (const [method, url] of [
      ['GET', ''],
      ['POST', '/connect'],
      ['POST', '/reconnect'],
      ['POST', '/disconnect'],
      ['PATCH', ''],
    ] as const) {
      expect((await call(method, url)).statusCode).toBe(401);
      expect((await call(method, url, manager.cookie)).statusCode).toBe(403);
    }
    const crossSite = await app.inject({
      method: 'POST',
      url: '/api/channels/instagram/connect',
      headers: { cookie: admin.cookie, origin: 'https://evil.example' },
    });
    expect(crossSite.statusCode).toBe(403);
    expect(zernio.asked).toEqual([]);
  });

  it('moves the account of ZERNIO_ACCOUNT_ID to the database once, and shows its health, never the key', async () => {
    zernio.accounts.set(LEGACY, instagramOf(LEGACY, { platformUserId: '17841400000000000' }));

    const res = await call('GET', '', admin.cookie);

    const shown = InstagramChannelSchema.parse(res.json());
    expect(shown).toEqual({
      configured: true,
      state: 'working',
      username: 'agency.kg',
      connectedAt: shown.connectedAt,
      connectedBy: null,
      reason: null,
      aiEnabled: true,
    });
    expect(shown.connectedAt).not.toBeNull();
    expect(res.body).not.toContain(KEY);
    expect(res.body).not.toContain(SECRET);
    expect(await row()).toMatchObject({
      accountId: LEGACY,
      username: 'agency.kg',
      platformUserId: '17841400000000000',
    });
    expect(await alertsOf()).toEqual([]);
  });

  it('starts the connection: the profile, the webhook made, the mark kept as its hash only', async () => {
    const { mark, request } = await started();

    expect(request.profileId).toBe(PROFILE);
    expect(request.redirectUrl).toMatch(/^http:\/\/localhost(:\d+)?\/channels\?igconnect=/);
    expect(mark).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const created = zernio.asked.find((asked) => asked.call === 'createWebhook')!.args[0] as {
      url: string;
    };
    expect(created.url).toMatch(/\/api\/webhooks\/instagram$/);
    expect(created).toMatchObject({
      secret: SECRET,
      events: ['message.received', 'message.sent', 'account.connected', 'account.disconnected'],
    });
    const marks = await db.select().from(instagramConnectMarks);
    expect(marks.map((kept) => kept.hash)).toContain(markHash(mark));
    expect(JSON.stringify(marks)).not.toContain(mark);
  });

  it('completes a webhook without the events of the account instead of making another', async () => {
    const made = zernio.hooks[0]!;
    zernio.hooks.splice(0, zernio.hooks.length, {
      id: 'w-old',
      url: `${made.url}/`,
      events: ['message.received', 'message.sent'],
      active: true,
      secret: undefined,
    });

    const res = await call('POST', '/connect', admin.cookie);

    expect(res.statusCode).toBe(200);
    expect(zernio.asked.some((asked) => asked.call === 'createWebhook')).toBe(false);
    expect(zernio.asked.find((asked) => asked.call === 'updateWebhook')?.args[0]).toEqual({
      id: 'w-old',
      events: ['message.received', 'message.sent', 'account.connected', 'account.disconnected'],
    });
  });

  it('refuses a mark of another administrator, an expired one and one used already', async () => {
    zernio.accounts.set('acc-new', instagramOf('acc-new', { platformUserId: '17841400000000000' }));
    const other = await signIn(app, { role: 'admin' });
    const { mark } = await started();

    const foreign = await back(mark, 'acc-new', other.cookie);
    expect(foreign.statusCode).toBe(409);
    expect(errorOf(foreign).code).toBe(ChannelsErrorCode.connectExpired);

    expect((await back(mark, 'acc-new')).statusCode).toBe(200);
    const again = await back(mark, 'acc-new');
    expect(again.statusCode).toBe(409);
    expect(errorOf(again).code).toBe(ChannelsErrorCode.connectExpired);

    const late = await started();
    await db
      .update(instagramConnectMarks)
      .set({ expiresAt: new Date(Date.now() - 1_000) })
      .where(eq(instagramConnectMarks.hash, markHash(late.mark)));
    const expired = await back(late.mark, 'acc-new');
    expect(expired.statusCode).toBe(409);
    expect(errorOf(expired).code).toBe(ChannelsErrorCode.connectExpired);
  });

  it('keeps only an account Zernio confirms: Instagram, of the profile, active', async () => {
    zernio.accounts.set('acc-fb', instagramOf('acc-fb', { platform: 'facebook' }));
    zernio.accounts.set('acc-elsewhere', instagramOf('acc-elsewhere', { profileId: 'other' }));
    zernio.accounts.set('acc-off', instagramOf('acc-off', { active: false }));
    await call('POST', '/disconnect', admin.cookie);
    const before = await row();

    for (const accountId of ['acc-fb', 'acc-elsewhere', 'acc-off', 'acc-unknown']) {
      const { mark } = await started();
      const res = await back(mark, accountId);
      expect(res.statusCode).toBe(409);
      expect(errorOf(res).code).toBe(ChannelsErrorCode.connectRefused);
    }
    const { mark } = await started();
    const cancelled = await call('POST', '/return', admin.cookie, { mark, error: 'oauth_denied' });
    expect(errorOf(cancelled).code).toBe(ChannelsErrorCode.connectRefused);

    expect(await row()).toEqual(before);
  });

  it('connects the confirmed account: who and when; the same Instagram account keeps its customers', async () => {
    const [customer] = await db.insert(customers).values({ name: 'Айгуль' }).returning();
    await db.insert(customerIdentities).values([
      {
        customerId: customer!.id,
        channel: 'instagram',
        kind: 'instagram',
        externalId: 'zernio:c-1',
      },
      {
        customerId: customer!.id,
        channel: 'instagram',
        kind: 'instagram_username',
        externalId: 'aigul',
      },
    ]);
    zernio.accounts.set(
      'acc-same',
      instagramOf('acc-same', { platformUserId: '17841400000000000' }),
    );
    const { mark } = await started();

    const res = await back(mark, 'acc-same');

    expect(InstagramChannelSchema.parse(res.json())).toMatchObject({
      state: 'working',
      username: 'agency.kg',
      connectedBy: admin.manager.name,
    });
    expect(await row()).toMatchObject({ accountId: 'acc-same', connectedBy: admin.manager.id });
    const identities = await db
      .select({ externalId: customerIdentities.externalId })
      .from(customerIdentities)
      .where(eq(customerIdentities.customerId, customer!.id));
    expect(identities.map((identity) => identity.externalId).sort()).toEqual([
      'aigul',
      'zernio:c-1',
    ]);
  });

  it('sets the customers of the account before aside when another Instagram account is connected', async () => {
    zernio.accounts.set(
      'acc-other',
      instagramOf('acc-other', { username: 'travel.kg', platformUserId: '17841499999999999' }),
    );
    const { mark } = await started();

    expect((await back(mark, 'acc-other')).statusCode).toBe(200);

    const identities = await db
      .select({ kind: customerIdentities.kind, externalId: customerIdentities.externalId })
      .from(customerIdentities)
      .where(eq(customerIdentities.channel, 'instagram'));
    expect(identities.length).toBeGreaterThan(0);
    for (const identity of identities) {
      expect(identity.externalId).toMatch(/^was:[0-9a-z]+:(zernio:c-1|aigul)$/);
    }
    expect(await row()).toMatchObject({ accountId: 'acc-other', username: 'travel.kg' });
  });

  it('sends every message as the account of the database', async () => {
    const bodies: unknown[] = [];
    const store = app.get(InstagramAccountStore);
    const client = new ZernioClient({
      apiKey: new Secret(KEY),
      accountId: () => store.accountId(),
      fetch: (_url, init) => {
        bodies.push(JSON.parse(init!.body as string));
        return Promise.resolve(new Response('{}', { status: 200 }));
      },
    });

    await client.sendText(
      'conv-9',
      'Здравствуйте',
      { idempotencyKey: 'ig-9:0' },
      AbortSignal.timeout(5_000),
    );

    expect(bodies).toEqual([{ accountId: 'acc-other', message: 'Здравствуйте' }]);
  });

  it('marks the account to be connected again: by its health, and by Zernio’s webhook', async () => {
    zernio.health.set('acc-other', {
      status: 'error',
      needsReconnect: true,
      reason: 'Token expired',
      username: undefined,
    });

    expect(await stateOf()).toMatchObject({ state: 'reconnect', reason: 'Token expired' });
    expect(await alertsOf()).toEqual([
      expect.objectContaining({ channel: 'instagram', kind: 'instagram_reconnect' }),
    ]);

    zernio.health.delete('acc-other');
    await stateOf();
    expect(await alertsOf()).toEqual([]);

    const body = Buffer.from(
      JSON.stringify({
        id: 'evt-disc-1',
        event: 'account.disconnected',
        timestamp: new Date().toISOString(),
        account: {
          accountId: 'acc-other',
          profileId: PROFILE,
          platform: 'instagram',
          username: 'travel.kg',
          disconnectionType: 'unintentional',
          reason: 'Token revoked',
        },
      }),
    );
    const delivered = await app.inject({
      method: 'POST',
      url: '/api/webhooks/instagram',
      headers: {
        'content-type': 'application/json',
        'x-zernio-signature': createHmac('sha256', SECRET).update(body).digest('hex'),
      },
      payload: body,
    });
    expect(delivered.statusCode).toBe(200);
    expect((await row())?.needsReconnectSince).toBeInstanceOf(Date);
    expect(await alertsOf()).toEqual([expect.objectContaining({ kind: 'instagram_reconnect' })]);
  });

  it('reconnects the connected account: Zernio is asked with it', async () => {
    const { request, mark } = await started(admin.cookie, '/reconnect');

    expect(request.reconnectAccountId).toBe('acc-other');
    expect((await back(mark, 'acc-other')).statusCode).toBe(200);
    expect((await row())?.needsReconnectSince).toBeNull();
  });

  it('disconnects the account in Zernio and forgets it: Instagram is shown not connected', async () => {
    const res = await call('POST', '/disconnect', admin.cookie);

    expect(InstagramChannelSchema.parse(res.json())).toMatchObject({
      state: 'none',
      username: null,
    });
    expect(zernio.asked.filter((asked) => asked.call === 'deleteAccount')).toEqual([
      { call: 'deleteAccount', args: ['acc-other'] },
    ]);
    expect(await row()).toMatchObject({ accountId: null, username: 'travel.kg' });
    expect(await alertsOf()).toEqual([expect.objectContaining({ kind: 'instagram_unpaired' })]);
    const reconnect = await call('POST', '/reconnect', admin.cookie);
    expect(errorOf(reconnect).code).toBe(ChannelsErrorCode.noAccount);
    // ZERNIO_ACCOUNT_ID is not read again: the disconnect stays one.
    expect(await app.get(InstagramAccountStore).accountId()).toBeNull();
  });

  it('refuses to connect a second account while one is connected: it would stay in Zernio', async () => {
    zernio.accounts.set('acc-first', instagramOf('acc-first', { platformUserId: 'P0' }));
    const { mark } = await started();
    expect((await back(mark, 'acc-first')).statusCode).toBe(200);
    zernio.asked.length = 0;

    const res = await call('POST', '/connect', admin.cookie);

    expect(res.statusCode).toBe(409);
    expect(errorOf(res).code).toBe(ChannelsErrorCode.alreadyConnected);
    expect(zernio.asked.some((asked) => asked.call === 'connectUrl')).toBe(false);
    expect(await row()).toMatchObject({ accountId: 'acc-first' });
  });

  it('switches «AI отвечает в Instagram» for administrators only, stored as «Настройки» stores it (stage 10, part 85)', async () => {
    const manager = await signIn(app, { role: 'manager' });
    expect((await stateOf()).aiEnabled).toBe(true);
    expect((await call('PATCH', '', manager.cookie, { aiEnabled: false })).statusCode).toBe(403);
    expect((await call('PATCH', '', admin.cookie, { aiEnabled: 'no' })).statusCode).toBe(400);

    const off = await call('PATCH', '', admin.cookie, { aiEnabled: false });

    expect(off.statusCode).toBe(200);
    expect(InstagramChannelSchema.parse(off.json()).aiEnabled).toBe(false);
    expect((await stateOf()).aiEnabled).toBe(false);
    expect(
      await db
        .select({ value: settings.value })
        .from(settings)
        .where(eq(settings.key, 'instagram.aiEnabled')),
    ).toEqual([{ value: false }]);
    expect(
      await db
        .select({
          oldValue: settingsHistory.oldValue,
          newValue: settingsHistory.newValue,
          managerId: settingsHistory.managerId,
        })
        .from(settingsHistory)
        .where(eq(settingsHistory.key, 'instagram.aiEnabled')),
    ).toEqual([{ oldValue: null, newValue: false, managerId: admin.manager.id }]);
    const on = await call('PATCH', '', admin.cookie, { aiEnabled: true });
    expect(InstagramChannelSchema.parse(on.json()).aiEnabled).toBe(true);
    expect((await stateOf()).aiEnabled).toBe(true);
  });

  it('keeps who the account is before disconnecting it: a next one is told apart by that', async () => {
    // The account was never seen healthy on the page: only its id is known, not who it is.
    zernio.accounts.set(
      'acc-p1',
      instagramOf('acc-p1', { username: 'ivan', platformUserId: undefined }),
    );
    const { mark } = await started();
    expect((await back(mark, 'acc-p1')).statusCode).toBe(200);
    expect(await row()).toMatchObject({ accountId: 'acc-p1', platformUserId: null });
    zernio.health.set('acc-p1', {
      status: 'error',
      needsReconnect: true,
      reason: 'Token expired',
      username: undefined,
    });
    const [customer] = await db.insert(customers).values({ name: 'Иван' }).returning();
    await db.insert(customerIdentities).values({
      customerId: customer!.id,
      channel: 'instagram',
      kind: 'instagram_username',
      externalId: 'ivan',
    });
    zernio.accounts.set(
      'acc-p1',
      instagramOf('acc-p1', { username: 'ivan', platformUserId: 'P1' }),
    );
    zernio.asked.length = 0;

    expect((await call('POST', '/disconnect', admin.cookie)).statusCode).toBe(200);

    const calls = zernio.asked.map((asked) => asked.call);
    expect(calls.indexOf('account')).toBeGreaterThanOrEqual(0);
    expect(calls.indexOf('account')).toBeLessThan(calls.indexOf('deleteAccount'));
    expect(await row()).toMatchObject({ accountId: null, platformUserId: 'P1' });
    zernio.health.delete('acc-p1');
    zernio.accounts.set(
      'acc-p2',
      instagramOf('acc-p2', { username: 'other', platformUserId: 'P2' }),
    );
    const next = await started();
    expect((await back(next.mark, 'acc-p2')).statusCode).toBe(200);
    const [identity] = await db
      .select({ externalId: customerIdentities.externalId })
      .from(customerIdentities)
      .where(eq(customerIdentities.customerId, customer!.id));
    expect(identity!.externalId).toMatch(/^was:[0-9a-z]+:ivan$/);
  });
});

describe('Instagram of «Каналы» without Zernio on the server (stage 10, part 29)', () => {
  let app: NestFastifyApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it('says it is not configured, and refuses its actions', async () => {
    const admin = await signIn(app, { role: 'admin' });
    const get = await app.inject({
      method: 'GET',
      url: '/api/channels/instagram',
      headers: { cookie: admin.cookie },
    });

    expect(get.json()).toEqual({
      configured: false,
      state: 'none',
      username: null,
      connectedAt: null,
      connectedBy: null,
      reason: null,
      aiEnabled: true,
    });
    const connect = await app.inject({
      method: 'POST',
      url: '/api/channels/instagram/connect',
      headers: { cookie: admin.cookie },
    });
    expect(connect.statusCode).toBe(409);
    expect(ApiErrorSchema.parse(connect.json()).code).toBe(ChannelsErrorCode.notConfigured);
  });
});
