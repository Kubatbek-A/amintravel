import {
  ApiErrorSchema,
  ChannelsErrorCode,
  WhatsAppChannelSchema,
  WhatsAppChannelsSchema,
  WhatsAppQrSchema,
} from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { managers, whatsappContacts, whatsappSession } from '../src/db/schema.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { FakeWahaServer } from './support/fake-waha-server.js';
import { createLogCapture } from './support/log-capture.js';

const API_KEY = 'test-waha-api-key-0123456789abcdef01234';
const HMAC_KEY = 'test-webhook-key-0123456789abcdef0123';
const NUMBER = `9968${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const QR =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

type Method = 'GET' | 'POST';

describe('the «Каналы» routes', () => {
  const capture = createLogCapture();
  const waha = new FakeWahaServer();
  let app: NestFastifyApplication;
  let bare: NestFastifyApplication;
  let db: Db;
  let admin: SignedInManager;

  const call = (
    method: Method,
    url: string,
    cookie: string | undefined,
    on: NestFastifyApplication = app,
  ) =>
    on.inject({
      method,
      url: `/api/channels/whatsapp${url}`,
      headers: cookie === undefined ? {} : { cookie },
    });
  const stateOf = (res: { json: () => unknown }) => WhatsAppChannelSchema.parse(res.json());
  const errorOf = (res: { json: () => unknown }) => ApiErrorSchema.parse(res.json());

  beforeAll(async () => {
    const base = await waha.start();
    app = await createTestApp({
      env: {
        WAHA_URL: base,
        WAHA_API_KEY: API_KEY,
        WAHA_WEBHOOK_HMAC_KEY: HMAC_KEY,
        WAHA_WEBHOOK_URL: 'http://web:3000/api/webhooks/whatsapp',
      },
      logLevel: 'info',
      logDestination: capture.destination,
    });
    bare = await createTestApp();
    db = app.get<Db>(DATABASE);
    admin = await signIn(app, { role: 'admin' });
  });

  afterEach(async () => {
    waha.requests.length = 0;
    await db.delete(whatsappSession).where(eq(whatsappSession.name, 'default'));
    await db.delete(whatsappContacts).where(eq(whatsappContacts.number, NUMBER));
  });

  afterAll(async () => {
    await app.close();
    await bare.close();
    await waha.stop();
  });

  describe('access', () => {
    const routes: [Method, string][] = [
      ['GET', ''],
      ['GET', '/qr'],
      ['POST', '/start'],
      ['POST', '/restart'],
      ['POST', '/logout'],
    ];

    it.each(routes)('%s %s needs a session', async (method, url) => {
      expect((await call(method, url, undefined)).statusCode).toBe(401);
    });

    it('refuses POST /start sent from another site (403)', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/api/channels/whatsapp/start',
        headers: { cookie: admin.cookie, origin: 'https://evil.example' },
      });

      expect(res.statusCode).toBe(403);
      expect(errorOf(res).code).toBe('CROSS_SITE_REQUEST');
      expect(waha.requests).toEqual([]);
    });

    it.each(routes)('%s %s is refused to a manager without the admin role', async (method, url) => {
      const manager = await signIn(app, { role: 'manager' });

      const res = await call(method, url, manager.cookie);

      expect(res.statusCode).toBe(403);
      expect(waha.requests).toEqual([]);
    });
  });

  it('shows WhatsApp as not configured, and refuses its actions, while WAHA is not set', async () => {
    const other = await signIn(bare, { role: 'admin' });

    expect(stateOf(await call('GET', '', other.cookie, bare))).toEqual({
      account: 1,
      name: 'Основной',
      aiEnabled: true,
      available: true,
      configured: false,
      session: 'none',
      connectedAt: null,
    });
    const res = await call('POST', '/start', other.cookie, bare);
    expect(res.statusCode).toBe(409);
    expect(errorOf(res).code).toBe(ChannelsErrorCode.notConfigured);
  });

  it('shows the state of the session and when it first worked, nothing of the account', async () => {
    waha.on('GET /api/sessions/default', {
      json: {
        name: 'default',
        status: 'WORKING',
        me: { id: `${NUMBER}@c.us`, pushName: 'Владелец' },
      },
    });
    await db
      .insert(whatsappSession)
      .values({ name: 'default', connectedAt: new Date('2026-10-10T08:00:00Z') });

    const res = await call('GET', '', admin.cookie);

    expect(res.json()).toEqual({
      account: 1,
      name: 'Основной',
      aiEnabled: true,
      available: true,
      configured: true,
      session: 'WORKING',
      connectedAt: '2026-10-10T08:00:00.000Z',
    });
    expect(res.body).not.toContain(NUMBER);
    expect(waha.requests[0]!.apiKey).toBe(API_KEY);
  });

  it('keeps the second number closed in this release: no session made, the first as before (stage 10, part 54)', async () => {
    waha.on('GET /api/sessions/default', { json: { name: 'default', status: 'WORKING' } });

    for (const action of ['start', 'restart', 'logout']) {
      const res = await call('POST', `/accounts/2/${action}`, admin.cookie);
      expect(res.statusCode).toBe(409);
      expect(errorOf(res).code).toBe(ChannelsErrorCode.numberClosed);
    }
    const qr = await call('GET', '/accounts/2/qr', admin.cookie);
    expect(errorOf(qr).code).toBe(ChannelsErrorCode.numberClosed);
    expect(waha.requests).toEqual([]);

    const list = WhatsAppChannelsSchema.parse(
      (await call('GET', '/accounts', admin.cookie)).json(),
    );
    expect(
      list.accounts.map(({ account, available, session }) => [account, available, session]),
    ).toEqual([
      [1, true, 'WORKING'],
      [2, false, 'none'],
    ]);
    expect(waha.requests.map((request) => request.url)).toEqual(['/api/sessions/default']);
  });

  it('shows a session WAHA does not have, and WAHA not answering', async () => {
    waha.on('GET /api/sessions/default', { status: 404, json: {} });
    expect(stateOf(await call('GET', '', admin.cookie)).session).toBe('none');

    waha.on('GET /api/sessions/default', { status: 500, json: {} });
    expect(stateOf(await call('GET', '', admin.cookie)).session).toBe('unavailable');
  });

  it('creates the session with the configuration of the code and starts it', async () => {
    waha.on('GET /api/sessions/default', { status: 404, json: {} });
    waha.on('POST /api/sessions', { status: 201, json: { name: 'default', status: 'STARTING' } });

    const res = await call('POST', '/start', admin.cookie);

    expect(res.statusCode).toBe(200);
    const created = waha.requests.find((request) => request.url === '/api/sessions')!;
    expect(created.body).toMatchObject({
      name: 'default',
      start: true,
      config: {
        ignore: { status: true, groups: true, channels: true, broadcast: true },
        webhooks: [
          {
            url: 'http://web:3000/api/webhooks/whatsapp',
            hmac: { key: HMAC_KEY },
            events: [
              'message.any',
              'message.ack',
              'message.edited',
              'message.revoked',
              'message.reaction',
              'session.status',
            ],
          },
        ],
      },
    });
  });

  it('writes the configuration of an existing session again, and starts a stopped one', async () => {
    waha.on('GET /api/sessions/default', { json: { name: 'default', status: 'STOPPED' } });
    waha.on('PUT /api/sessions/default', { json: { name: 'default', status: 'STOPPED' } });
    waha.on('POST /api/sessions/default/start', {
      status: 201,
      json: { name: 'default', status: 'STARTING' },
    });

    expect((await call('POST', '/start', admin.cookie)).statusCode).toBe(200);

    expect(waha.requests.map((request) => `${request.method} ${request.url}`)).toEqual([
      'GET /api/sessions/default',
      'PUT /api/sessions/default',
      'POST /api/sessions/default/start',
      'GET /api/sessions/default',
    ]);
  });

  it('gives the QR code while the session waits for one, and refuses it otherwise', async () => {
    waha.on('GET /api/sessions/default', { json: { name: 'default', status: 'SCAN_QR_CODE' } });
    waha.on('GET /api/default/auth/qr', { json: { mimetype: 'image/png', data: QR } });

    const res = await call('GET', '/qr', admin.cookie);

    expect(WhatsAppQrSchema.parse(res.json())).toEqual({ image: `data:image/png;base64,${QR}` });
    expect(waha.requests.at(-1)!.url).toBe('/api/default/auth/qr?format=image');

    waha.on('GET /api/sessions/default', { json: { name: 'default', status: 'WORKING' } });
    const refused = await call('GET', '/qr', admin.cookie);
    expect(refused.statusCode).toBe(409);
    expect(errorOf(refused).code).toBe(ChannelsErrorCode.noQr);
  });

  it('restarts a working session by writing the configuration of the code, which WAHA starts it with', async () => {
    waha.on('GET /api/sessions/default', { json: { name: 'default', status: 'WORKING' } });
    waha.on('PUT /api/sessions/default', { json: { name: 'default', status: 'STARTING' } });

    const res = await call('POST', '/restart', admin.cookie);

    expect(res.statusCode).toBe(200);
    expect(waha.requests.map((request) => `${request.method} ${request.url}`)).toEqual([
      'GET /api/sessions/default',
      'PUT /api/sessions/default',
      'GET /api/sessions/default',
    ]);
    expect(waha.requests[1]!.body).toMatchObject({
      config: { gows: { storage: { contacts: true } } },
    });
  });

  it('restarts a stopped session as «Start» does: the configuration is written, then it starts', async () => {
    waha.on('GET /api/sessions/default', { json: { name: 'default', status: 'STOPPED' } });
    waha.on('PUT /api/sessions/default', { json: { name: 'default', status: 'STOPPED' } });
    waha.on('POST /api/sessions/default/start', {
      status: 201,
      json: { name: 'default', status: 'STARTING' },
    });

    expect((await call('POST', '/restart', admin.cookie)).statusCode).toBe(200);

    expect(waha.requests.map((request) => `${request.method} ${request.url}`)).toEqual([
      'GET /api/sessions/default',
      'GET /api/sessions/default',
      'PUT /api/sessions/default',
      'POST /api/sessions/default/start',
      'GET /api/sessions/default',
    ]);
    expect(waha.requests[2]!.body).toMatchObject({
      config: { gows: { storage: { contacts: true } } },
    });
  });

  it('unlinks the number and forgets the moment of connection and the LIDs', async () => {
    await db
      .insert(whatsappSession)
      .values({ name: 'default', connectedAt: new Date('2026-10-10T08:00:00Z') });
    await db
      .insert(whatsappContacts)
      .values({ number: NUMBER, lid: '123456789', preexisting: true });
    waha.on('POST /api/sessions/default/logout', {
      status: 201,
      json: { name: 'default', status: 'STOPPED' },
    });
    waha.on('GET /api/sessions/default', { json: { name: 'default', status: 'SCAN_QR_CODE' } });

    const res = await call('POST', '/logout', admin.cookie);

    expect(stateOf(res)).toEqual({
      account: 1,
      name: 'Основной',
      aiEnabled: true,
      available: true,
      configured: true,
      session: 'SCAN_QR_CODE',
      connectedAt: null,
    });
    expect(
      await db.select().from(whatsappContacts).where(eq(whatsappContacts.number, NUMBER)),
    ).toEqual([]);
  });

  it('forgets the number all the same when WAHA refuses to unlink it', async () => {
    await db
      .insert(whatsappSession)
      .values({ name: 'default', connectedAt: new Date('2026-10-10T08:00:00Z') });
    waha.on('POST /api/sessions/default/logout', { status: 422, json: { message: 'no session' } });

    const res = await call('POST', '/logout', admin.cookie);

    expect(res.statusCode).toBe(424);
    expect(errorOf(res).message).toBe('WAHA could not logout the session: HTTP 422');
    expect(await db.select().from(whatsappSession)).toEqual([]);
  });

  it('keeps what it knew of the number when WAHA did not answer the unlinking', async () => {
    await db
      .insert(whatsappSession)
      .values({ name: 'default', connectedAt: new Date('2026-10-10T08:00:00Z') });
    waha.on('POST /api/sessions/default/logout', { status: 502, json: {} });

    expect((await call('POST', '/logout', admin.cookie)).statusCode).toBe(424);

    expect(await db.select().from(whatsappSession)).toHaveLength(1);
  });

  it('says WAHA did not take an action, by its operation and status only', async () => {
    waha.on('GET /api/sessions/default', { json: { name: 'default', status: 'WORKING' } });
    waha.on('PUT /api/sessions/default', { status: 500, json: { url: `${NUMBER}` } });

    const res = await call('POST', '/restart', admin.cookie);

    expect(res.statusCode).toBe(424);
    expect(errorOf(res)).toMatchObject({
      code: ChannelsErrorCode.unavailable,
      message: 'WAHA could not update the session: HTTP 500',
    });
  });

  it('refuses an administrator demoted while the request is on its way, and calls WAHA not', async () => {
    const demoted = await signIn(app, { role: 'admin' });
    await db.update(managers).set({ role: 'manager' }).where(eq(managers.id, demoted.manager.id));

    const res = await call('POST', '/restart', demoted.cookie);

    expect(res.statusCode).toBe(403);
    expect(waha.requests.filter((request) => request.method === 'POST')).toEqual([]);
  });

  it('logs who did what, without the keys or the account', async () => {
    waha.on('POST /api/sessions/default/restart', {
      status: 201,
      json: { name: 'default', status: 'STARTING' },
    });
    waha.on('GET /api/sessions/default', { json: { name: 'default', status: 'STARTING' } });
    waha.on('PUT /api/sessions/default', { json: { name: 'default', status: 'STARTING' } });

    await call('POST', '/restart', admin.cookie);

    expect(
      capture
        .entries()
        .filter((entry) => entry['msg'] === 'whatsapp session changed')
        .at(-1),
    ).toMatchObject({
      actorId: admin.manager.id,
      action: 'restart',
    });
    const written = capture.text();
    for (const secret of [API_KEY, HMAC_KEY, NUMBER]) expect(written).not.toContain(secret);
  });
});
