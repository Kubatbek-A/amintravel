import { randomUUID } from 'node:crypto';
import { EditResponseSchema } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import {
  type AccountId,
  conversations,
  customerIdentities,
  customers,
  messages,
  settings,
} from '../src/db/schema.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { FakeWahaServer } from './support/fake-waha-server.js';

const API_KEY = 'test-waha-api-key-0123456789abcdef01234';
/** A number of this file: tests of other files never list it. */
const numberOf = () => `9968${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const MINUTE = 60_000;

/** `PATCH /api/conversations/:id/messages/:messageId` (stage 3, live fixes). */
describe('a manager edits their own message', () => {
  const waha = new FakeWahaServer();
  let app: NestFastifyApplication;
  let db: Db;
  let manager: SignedInManager;
  let other: SignedInManager;
  const created: string[] = [];

  const patch = (conversationId: string, messageId: string, body: unknown, as = manager) =>
    app.inject({
      method: 'PATCH',
      url: `/api/conversations/${conversationId}/messages/${messageId}`,
      headers: { cookie: as.cookie },
      payload: body as object,
    });

  /** A listed customer's conversation and a message of it, written `minutesAgo` before now. */
  const sent = async (
    values: Partial<typeof messages.$inferInsert> = {},
    minutesAgo = 1,
    account: AccountId = 1,
  ) => {
    const phone = numberOf();
    await db
      .insert(settings)
      .values({ key: 'whatsapp.allowedNumbers', value: [phone] })
      .onConflictDoUpdate({ target: settings.key, set: { value: [phone] } });
    const [customer] = await db.insert(customers).values({ phone }).returning();
    created.push(customer!.id);
    await db
      .insert(customerIdentities)
      .values({ customerId: customer!.id, channel: 'whatsapp', kind: 'phone', externalId: phone });
    const [conversation] = await db
      .insert(conversations)
      .values({ customerId: customer!.id, channel: 'whatsapp', account, mode: 'human' })
      .returning();
    const externalId = `3EB0${randomUUID().replaceAll('-', '').slice(0, 16).toUpperCase()}`;
    const [message] = await db
      .insert(messages)
      .values({
        conversationId: conversation!.id,
        channel: 'whatsapp',
        direction: 'out',
        author: 'manager',
        managerId: manager.manager.id,
        type: 'text',
        text: 'Есть тур в Турцию',
        externalId,
        status: 'delivered',
        occurredAt: new Date(Date.now() - minutesAgo * MINUTE),
        ...values,
      })
      .returning();
    return { phone, conversationId: conversation!.id, messageId: message!.id, externalId };
  };
  const stored = async (messageId: string) =>
    (await db.select().from(messages).where(eq(messages.id, messageId)))[0]!;

  beforeAll(async () => {
    const base = await waha.start();
    app = await createTestApp({ env: { WAHA_URL: base, WAHA_API_KEY: API_KEY } });
    db = app.get<Db>(DATABASE);
    manager = await signIn(app, { role: 'manager' });
    other = await signIn(app, { role: 'manager' });
  });

  afterEach(async () => {
    waha.requests.length = 0;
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

  it('sends the new text to WhatsApp and keeps the old one in the history', async () => {
    const { phone, conversationId, messageId, externalId } = await sent();
    const chat = `${phone}@c.us`;
    waha.on(`PUT /api/default/chats/${chat}/messages/true_${chat}_${externalId}`, { json: {} });

    const res = await patch(conversationId, messageId, { text: ' Есть тур в Анталью ' });

    expect(res.statusCode).toBe(200);
    expect(EditResponseSchema.parse(res.json())).toEqual({ messageId });
    expect(waha.requests.map(({ method, body }) => ({ method, body }))).toEqual([
      { method: 'PUT', body: { text: 'Есть тур в Анталью' } },
    ]);
    const row = await stored(messageId);
    expect(row.text).toBe('Есть тур в Анталью');
    expect(row.editHistory).toEqual([
      { text: 'Есть тур в Турцию', replacedAt: row.editedAt!.toISOString() },
    ]);
  });

  it('sends the edit of a message of the second number through the second number’s session (stage 10, part 54)', async () => {
    const { phone, conversationId, messageId, externalId } = await sent({}, 1, 2);
    const chat = `${phone}@c.us`;
    waha.on(`PUT /api/second/chats/${chat}/messages/true_${chat}_${externalId}`, { json: {} });

    const res = await patch(conversationId, messageId, { text: 'Есть тур в Анталью' });

    expect(res.statusCode).toBe(200);
    expect(
      waha.requests.map(({ method, url }) => ({ method, url: decodeURIComponent(url) })),
    ).toEqual([
      { method: 'PUT', url: `/api/second/chats/${chat}/messages/true_${chat}_${externalId}` },
    ]);
    expect(await stored(messageId)).toMatchObject({ account: 2, text: 'Есть тур в Анталью' });
  });

  it("refuses a message that is not the manager's own text gone out within 15 minutes, asking WhatsApp nothing", async () => {
    const cases = [
      await sent({}, 16),
      await sent({ managerId: other.manager.id }),
      await sent({ status: 'queued' }),
      await sent({ type: 'image' }),
      await sent({ deletedAt: new Date() }),
      await sent({ direction: 'in', author: 'customer', managerId: null, status: 'received' }),
    ];

    for (const { conversationId, messageId } of cases) {
      const res = await patch(conversationId, messageId, { text: 'Новый текст' });
      expect(res.statusCode).toBe(409);
      expect(res.json()).toMatchObject({ code: 'MESSAGE_NOT_EDITABLE' });
      expect((await stored(messageId)).editedAt).toBeNull();
    }
    expect(waha.requests).toEqual([]);
  });

  it('keeps the message as it was when WhatsApp does not take the edit', async () => {
    const { phone, conversationId, messageId, externalId } = await sent();
    const chat = `${phone}@c.us`;
    waha.on(`PUT /api/default/chats/${chat}/messages/true_${chat}_${externalId}`, {
      status: 500,
      json: {},
    });

    const res = await patch(conversationId, messageId, { text: 'Новый текст' });

    expect(res.statusCode).toBe(409);
    expect(res.json()).toMatchObject({ code: 'MESSAGE_EDIT_FAILED' });
    expect(await stored(messageId)).toMatchObject({ text: 'Есть тур в Турцию', editedAt: null });
  });

  it('refuses a contact taken off the list, a message of another conversation, and an empty text', async () => {
    const first = await sent();
    const second = await sent();

    expect((await patch(second.conversationId, first.messageId, { text: 'Да' })).statusCode).toBe(
      404,
    );
    expect((await patch(randomUUID(), first.messageId, { text: 'Да' })).statusCode).toBe(404);
    expect((await patch(second.conversationId, second.messageId, { text: '  ' })).statusCode).toBe(
      400,
    );
    // The list holds only the second customer's number now.
    const refused = await patch(first.conversationId, first.messageId, { text: 'Да' });
    expect(refused.statusCode).toBe(409);
    expect(refused.json()).toMatchObject({ code: 'CONVERSATION_NOT_LISTED' });
    expect(waha.requests).toEqual([]);
  });
});
