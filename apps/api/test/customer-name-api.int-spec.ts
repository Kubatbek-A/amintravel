import { randomUUID } from 'node:crypto';
import {
  CUSTOMER_NAME_MAX,
  ConversationSummarySchema,
  CustomerNameResponseSchema,
} from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import {
  conversations,
  CUSTOMER_MANUAL_NAME_MAX,
  customerIdentities,
  customers,
} from '../src/db/schema.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { createLogCapture } from './support/log-capture.js';

/** A number of this file: tests of other files never list it. */
const numberOf = () => `9968${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;

/** `PUT /api/customers/:id/name` (stage 5, part 6c): the name a manager gives a customer. */
describe('the name a manager gives a customer', () => {
  const capture = createLogCapture();
  let app: NestFastifyApplication;
  let db: Db;
  let manager: SignedInManager;
  let admin: SignedInManager;
  const created: string[] = [];

  const put = (customerId: string, body: unknown, as: SignedInManager | null = manager) =>
    app.inject({
      method: 'PUT',
      url: `/api/customers/${customerId}/name`,
      headers: as === null ? {} : { cookie: as.cookie },
      payload: body as object,
    });
  const summary = async (conversationId: string) => {
    const res = await app.inject({
      method: 'GET',
      url: `/api/conversations/${conversationId}`,
      headers: { cookie: manager.cookie },
    });
    expect(res.statusCode).toBe(200);
    return ConversationSummarySchema.parse(res.json());
  };
  /** A customer named by the phone's book and by WhatsApp, with a conversation. */
  const customerWithConversation = async () => {
    const phone = numberOf();
    const [customer] = await db
      .insert(customers)
      .values({ phone, contactName: 'Из книги', whatsappName: 'Aigul' })
      .returning({ id: customers.id });
    created.push(customer!.id);
    await db
      .insert(customerIdentities)
      .values({ customerId: customer!.id, channel: 'whatsapp', kind: 'phone', externalId: phone });
    const [conversation] = await db
      .insert(conversations)
      .values({
        customerId: customer!.id,
        channel: 'whatsapp',
        mode: 'ai',
        lastMessageAt: new Date(),
        updatedAt: new Date('2026-10-01T00:00:00Z'),
      })
      .returning({ id: conversations.id });
    return { customerId: customer!.id, conversationId: conversation!.id };
  };

  beforeAll(async () => {
    app = await createTestApp({ logLevel: 'info', logDestination: capture.destination });
    db = app.get<Db>(DATABASE);
    manager = await signIn(app, { role: 'manager' });
    admin = await signIn(app, { role: 'admin' });
  });

  afterAll(async () => {
    if (created.length > 0) {
      await db.delete(conversations).where(inArray(conversations.customerId, created));
      await db.delete(customers).where(inArray(customers.id, created));
    }
    await app.close();
  });

  it('keeps the limit of the table', () => {
    expect(CUSTOMER_MANUAL_NAME_MAX).toBe(CUSTOMER_NAME_MAX);
  });

  it('names the customer before every other name; an empty name brings the automatic one back', async () => {
    const { customerId, conversationId } = await customerWithConversation();

    const named = await put(customerId, { name: '  Айгуль (Анталья, октябрь)  ' });
    expect(named.statusCode).toBe(200);
    expect(CustomerNameResponseSchema.parse(named.json())).toEqual({
      manualName: 'Айгуль (Анталья, октябрь)',
    });
    expect((await summary(conversationId)).customer).toMatchObject({
      manualName: 'Айгуль (Анталья, октябрь)',
      contactName: 'Из книги',
      whatsappName: 'Aigul',
    });

    const cleared = await put(customerId, { name: '' }, admin);
    expect(cleared.statusCode).toBe(200);
    expect(cleared.json()).toEqual({ manualName: null });
    expect((await summary(conversationId)).customer).toMatchObject({
      manualName: null,
      contactName: 'Из книги',
    });
  });

  it('tells the open panels through the conversations of the customer, and logs no name', async () => {
    const { customerId, conversationId } = await customerWithConversation();

    await put(customerId, { name: 'Асель Маматова' });

    const [row] = await db
      .select({ updatedAt: conversations.updatedAt })
      .from(conversations)
      .where(eq(conversations.id, conversationId));
    expect(row!.updatedAt.getTime()).toBeGreaterThan(Date.parse('2026-10-02T00:00:00Z'));
    const line = capture
      .entries()
      .find((entry) => entry['msg'] === 'customer named' && entry['customerId'] === customerId);
    expect(line).toMatchObject({ managerId: manager.manager.id, cleared: false });
    expect(capture.text()).not.toContain('Асель');
  });

  it('refuses a name too long or with a control character, a customer not there, and no session', async () => {
    const { customerId } = await customerWithConversation();

    expect((await put(customerId, { name: 'а'.repeat(CUSTOMER_NAME_MAX + 1) })).statusCode).toBe(
      400,
    );
    expect((await put(customerId, { name: 'Айгуль\nАнталья' })).statusCode).toBe(400);
    expect((await put(customerId, {})).statusCode).toBe(400);
    expect((await put(randomUUID(), { name: 'Айгуль' })).statusCode).toBe(404);
    expect((await put('not-an-id', { name: 'Айгуль' })).statusCode).toBe(400);
    expect((await put(customerId, { name: 'Айгуль' }, null)).statusCode).toBe(401);
  });
});
