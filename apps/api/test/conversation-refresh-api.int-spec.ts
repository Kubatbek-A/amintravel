import { randomUUID } from 'node:crypto';
import { RefreshResponseSchema, RefreshStatusSchema } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, inArray, sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { conversations, customerIdentities, customers, settings } from '../src/db/schema.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { FakeWahaServer } from './support/fake-waha-server.js';

const API_KEY = 'test-waha-api-key-0123456789abcdef01234';
/** A number of this file: tests of other files never list it. */
const numberOf = () => `9967${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;

/** «Обновить» of the «Диалоги» section (stage 3, part 4c): the API of the web role. */
describe('the refresh of the conversations', () => {
  const waha = new FakeWahaServer();
  let app: NestFastifyApplication;
  let db: Db;
  let manager: SignedInManager;
  const created: string[] = [];

  const post = (url: string, as: SignedInManager | null = manager) =>
    app.inject({
      method: 'POST',
      url,
      headers: as === null ? {} : { cookie: as.cookie },
    });
  const get = (url: string) =>
    app.inject({ method: 'GET', url, headers: { cookie: manager.cookie } });
  /** A conversation of a customer whose number is (or is not) on the list. */
  const conversationOf = async (listed: boolean) => {
    const phone = numberOf();
    if (listed) {
      await db
        .insert(settings)
        .values({ key: 'whatsapp.allowedNumbers', value: [phone] })
        .onConflictDoUpdate({ target: settings.key, set: { value: [phone] } });
    }
    const [customer] = await db.insert(customers).values({ phone }).returning();
    created.push(customer!.id);
    await db
      .insert(customerIdentities)
      .values({ customerId: customer!.id, channel: 'whatsapp', kind: 'phone', externalId: phone });
    const [conversation] = await db
      .insert(conversations)
      .values({ customerId: customer!.id, channel: 'whatsapp', mode: 'ai' })
      .returning();
    return conversation!.id;
  };
  /** What the worker would make of the job: done, with counts, `secondsAgo` after it was made. */
  const finish = async (refreshId: string, secondsAgo = 0) => {
    await db.execute(sql`UPDATE pgboss.job SET state = 'completed', completed_on = now(),
      created_on = now() - make_interval(secs => ${secondsAgo}),
      output = ${JSON.stringify({ conversations: 1, events: 6, messages: 6, files: 4, failed: 0 })}::jsonb
      WHERE name = 'conversation.refresh' AND id = ${refreshId}`);
  };

  beforeAll(async () => {
    const base = await waha.start();
    app = await createTestApp({ env: { WAHA_URL: base, WAHA_API_KEY: API_KEY } });
    db = app.get<Db>(DATABASE);
    manager = await signIn(app, { role: 'manager' });
  });

  afterEach(async () => {
    await db.execute(sql`DELETE FROM pgboss.job WHERE name = 'conversation.refresh'`);
    if (created.length > 0) {
      await db.delete(conversations).where(inArray(conversations.customerId, created));
      await db.delete(customers).where(inArray(customers.id, created));
      created.length = 0;
    }
    await db.delete(settings).where(eq(settings.key, 'whatsapp.allowedNumbers'));
  });

  afterAll(async () => {
    await app.close();
    await waha.stop();
  });

  it('starts the refresh of a conversation in the background, and answers a second press with it', async () => {
    const id = await conversationOf(true);

    const first = await post(`/api/conversations/${id}/refresh`);
    expect(first.statusCode).toBe(202);
    const { refreshId } = RefreshResponseSchema.parse(first.json());
    const { rows } = await db.execute<{ data: unknown; key: string }>(
      sql`SELECT data, singleton_key AS key FROM pgboss.job WHERE id = ${refreshId}`,
    );
    expect(rows).toEqual([{ data: { conversationId: id }, key: id }]);
    expect(
      RefreshStatusSchema.parse((await get(`/api/conversations/refresh/${refreshId}`)).json()),
    ).toEqual({ state: 'running', result: null });

    const second = await post(`/api/conversations/${id}/refresh`);
    expect(second.json()).toEqual({ refreshId });

    // Done within the 30 s: the same refresh, with its counts.
    await finish(refreshId);
    expect((await post(`/api/conversations/${id}/refresh`)).json()).toEqual({ refreshId });
    expect((await get(`/api/conversations/refresh/${refreshId}`)).json()).toEqual({
      state: 'done',
      result: { conversations: 1, events: 6, messages: 6, files: 4, failed: 0 },
    });
  });

  it('starts a new refresh of a conversation once 30 s have passed since the last', async () => {
    const id = await conversationOf(true);
    const { refreshId } = RefreshResponseSchema.parse(
      (await post(`/api/conversations/${id}/refresh`)).json(),
    );
    await finish(refreshId, 31);

    const again = RefreshResponseSchema.parse(
      (await post(`/api/conversations/${id}/refresh`)).json(),
    );

    expect(again.refreshId).not.toBe(refreshId);
  });

  it('refreshes all the conversations at most every 2 minutes', async () => {
    const first = await post('/api/conversations/refresh');
    expect(first.statusCode).toBe(202);
    const { refreshId } = RefreshResponseSchema.parse(first.json());
    const { rows } = await db.execute<{ data: unknown; key: string }>(
      sql`SELECT data, singleton_key AS key FROM pgboss.job WHERE id = ${refreshId}`,
    );
    expect(rows).toEqual([{ data: {}, key: 'all' }]);

    await finish(refreshId, 100);
    expect((await post('/api/conversations/refresh')).json()).toEqual({ refreshId });
    await finish(refreshId, 121);
    expect((await post('/api/conversations/refresh')).json()).not.toEqual({ refreshId });
  });

  it('refuses a contact off the list, a conversation it does not have, a refresh it does not know', async () => {
    const off = await post(`/api/conversations/${await conversationOf(false)}/refresh`);
    expect(off.statusCode).toBe(409);
    expect(off.json()).toMatchObject({ code: 'CONVERSATION_NOT_LISTED' });
    expect((await post(`/api/conversations/${randomUUID()}/refresh`)).statusCode).toBe(404);
    expect((await get(`/api/conversations/refresh/${randomUUID()}`)).statusCode).toBe(404);
    expect((await get('/api/conversations/refresh/job-1')).statusCode).toBe(400);
    const { rows } = await db.execute(
      sql`SELECT id FROM pgboss.job WHERE name = 'conversation.refresh'`,
    );
    expect(rows).toEqual([]);
  });

  it('is for signed-in managers only', async () => {
    expect((await post('/api/conversations/refresh', null)).statusCode).toBe(401);
    expect((await post(`/api/conversations/${randomUUID()}/refresh`, null)).statusCode).toBe(401);
  });
});
