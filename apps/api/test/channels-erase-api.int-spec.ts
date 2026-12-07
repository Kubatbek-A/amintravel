import { ApiErrorSchema, ChannelsErrorCode, WhatsAppChannelSchema } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { whatsappContacts, whatsappSession } from '../src/db/schema.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { FakeWahaServer } from './support/fake-waha-server.js';
import { createLogCapture } from './support/log-capture.js';

const API_KEY = 'test-waha-api-key-0123456789abcdef01234';
const HMAC_KEY = 'test-webhook-key-0123456789abcdef0123';
const NUMBER = `9965${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;

/** «Отвязать и стереть данные WAHA» (stage 6, part 5): `POST /api/channels/whatsapp/erase`. */
describe('the erasure of the data of WAHA', () => {
  const capture = createLogCapture();
  const waha = new FakeWahaServer();
  let app: NestFastifyApplication;
  let db: Db;
  let admin: SignedInManager;

  const erase = (cookie: string | undefined, confirm: unknown = 'стереть') =>
    app.inject({
      method: 'POST',
      url: '/api/channels/whatsapp/erase',
      headers: cookie === undefined ? {} : { cookie },
      payload: { confirm },
    });
  const requests = () => waha.requests.map((request) => `${request.method} ${request.url}`);
  const forgotten = async () =>
    (await db.select().from(whatsappSession).where(eq(whatsappSession.name, 'default'))).length ===
      0 &&
    (await db.select().from(whatsappContacts).where(eq(whatsappContacts.number, NUMBER))).length ===
      0;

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
    db = app.get<Db>(DATABASE);
    admin = await signIn(app, { role: 'admin' });
  });

  beforeEach(async () => {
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
    waha.on('DELETE /api/sessions/default', { json: {} });
  });

  afterEach(async () => {
    waha.requests.length = 0;
    await db.delete(whatsappSession).where(eq(whatsappSession.name, 'default'));
    await db.delete(whatsappContacts).where(eq(whatsappContacts.number, NUMBER));
  });

  afterAll(async () => {
    await app.close();
    await waha.stop();
  });

  it('unlinks the number, forgets it and deletes the session with its data, once confirmed by the word', async () => {
    const res = await erase(admin.cookie, ' Стереть ');

    expect(res.statusCode).toBe(200);
    expect(WhatsAppChannelSchema.parse(res.json())).toEqual({
      account: 1,
      name: 'Основной',
      aiEnabled: true,
      available: true,
      configured: true,
      session: 'none',
      connectedAt: null,
    });
    expect(requests()).toEqual([
      'POST /api/sessions/default/logout',
      'DELETE /api/sessions/default',
      'GET /api/sessions/default',
    ]);
    expect(await forgotten()).toBe(true);
    expect(
      capture
        .entries()
        .filter((entry) => entry['msg'] === 'whatsapp session changed')
        .at(-1),
    ).toMatchObject({ actorId: admin.manager.id, action: 'erase' });
    const written = capture.text();
    for (const secret of [API_KEY, HMAC_KEY, NUMBER]) expect(written).not.toContain(secret);
  });

  it.each([['удалить'], [''], [null]])('erases nothing without the word (%s)', async (confirm) => {
    const res = await erase(admin.cookie, confirm);

    expect(res.statusCode).toBe(400);
    expect(requests()).toEqual([]);
    expect(await forgotten()).toBe(false);
  });

  it('is refused to a manager and to nobody signed in', async () => {
    const manager = await signIn(app, { role: 'manager' });

    expect((await erase(manager.cookie)).statusCode).toBe(403);
    expect((await erase(undefined)).statusCode).toBe(401);
    expect(requests()).toEqual([]);
    expect(await forgotten()).toBe(false);
  });

  it('deletes the session of a number WAHA refuses to unlink — it was unlinked already', async () => {
    waha.on('POST /api/sessions/default/logout', { status: 422, json: { message: 'no session' } });

    const res = await erase(admin.cookie);

    expect(res.statusCode).toBe(200);
    expect(requests()).toContain('DELETE /api/sessions/default');
    expect(await forgotten()).toBe(true);
  });

  it('says WAHA did not delete the session, by its operation and status, the number forgotten all the same', async () => {
    waha.on('DELETE /api/sessions/default', { status: 500, json: { url: NUMBER } });

    const res = await erase(admin.cookie);

    expect(res.statusCode).toBe(424);
    expect(ApiErrorSchema.parse(res.json())).toMatchObject({
      code: ChannelsErrorCode.unavailable,
      message: 'WAHA could not delete the session: HTTP 500',
    });
    expect(await forgotten()).toBe(true);
  });

  it('deletes nothing when WAHA does not answer the unlinking', async () => {
    waha.on('POST /api/sessions/default/logout', { status: 502, json: {} });

    expect((await erase(admin.cookie)).statusCode).toBe(424);

    expect(requests()).toEqual(['POST /api/sessions/default/logout']);
    expect(await forgotten()).toBe(false);
  });
});
