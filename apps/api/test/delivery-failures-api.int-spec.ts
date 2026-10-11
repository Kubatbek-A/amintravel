import { randomUUID } from 'node:crypto';
import { DeliveryFailuresResponseSchema } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { conversations, customers, messages } from '../src/db/schema.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';

/** A number of this file: tests of other files never use it. */
const numberOf = () => `9968${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
/** Later than anything other files store: this file's failures head the list. */
const FUTURE = Date.parse('2099-02-01T00:00:00Z');
const MINUTE = 60_000;
const TEXT = 'Тур в Анталью за 1 450 $';

/** `GET /api/errors/deliveries`: the failures of message delivery in «Ошибки» (part 6). */
describe('the failures of message delivery', () => {
  let app: NestFastifyApplication;
  let db: Db;
  let admin: SignedInManager;
  let conversationId: string;
  let customerId: string;
  let phone: string;
  const ids: Record<string, string> = {};

  const page = async (query = '') => {
    const res = await app.inject({
      method: 'GET',
      url: `/api/errors/deliveries${query}`,
      headers: { cookie: admin.cookie },
    });
    expect(res.statusCode).toBe(200);
    return DeliveryFailuresResponseSchema.parse(res.json());
  };

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get<Db>(DATABASE);
    admin = await signIn(app, { role: 'admin' });
    phone = numberOf();
    const [customer] = await db.insert(customers).values({ phone, name: 'Нурлан' }).returning();
    customerId = customer!.id;
    const [conversation] = await db
      .insert(conversations)
      .values({ customerId, channel: 'whatsapp', mode: 'human', lastMessageAt: new Date(FUTURE) })
      .returning();
    conversationId = conversation!.id;
    const add = async (
      name: string,
      minutes: number,
      values: Partial<typeof messages.$inferInsert>,
    ) => {
      const [row] = await db
        .insert(messages)
        .values({
          conversationId,
          channel: 'whatsapp',
          direction: 'out',
          author: 'ai',
          type: 'text',
          text: TEXT,
          status: 'failed',
          occurredAt: new Date(FUTURE + minutes * MINUTE),
          ...values,
        })
        .returning();
      ids[name] = row!.id;
    };
    await add('refused', 1, { error: 'WAHA refused the message: HTTP 422' });
    await add('byManager', 2, {
      author: 'manager',
      managerId: admin.manager.id,
      error: 'the contact is not on the allow-list',
    });
    await add('unknown', 3, { error: null });
    await add('sent', 4, { status: 'sent' });
    await add('incoming', 5, {
      direction: 'in',
      author: 'customer',
      status: 'received',
      externalId: `test-deliveries-${randomUUID()}`,
    });
  });

  afterAll(async () => {
    await db.delete(conversations).where(inArray(conversations.customerId, [customerId]));
    await db.delete(customers).where(inArray(customers.id, [customerId]));
    await app.close();
  });

  it('is for administrators only', async () => {
    const manager = await signIn(app, { role: 'manager' });

    expect((await app.inject({ method: 'GET', url: '/api/errors/deliveries' })).statusCode).toBe(
      401,
    );
    expect(
      (
        await app.inject({
          method: 'GET',
          url: '/api/errors/deliveries',
          headers: { cookie: manager.cookie },
        })
      ).statusCode,
    ).toBe(403);
  });

  it('lists the outgoing messages that did not go out, newest first, with whose conversation and who wrote', async () => {
    const { failures } = await page();

    expect(failures.slice(0, 3)).toEqual([
      {
        messageId: ids['unknown'],
        conversationId,
        customer: { name: 'Нурлан', phone },
        author: 'ai',
        managerName: null,
        error: null,
        occurredAt: new Date(FUTURE + 3 * MINUTE).toISOString(),
      },
      {
        messageId: ids['byManager'],
        conversationId,
        customer: { name: 'Нурлан', phone },
        author: 'manager',
        managerName: admin.manager.name,
        error: 'the contact is not on the allow-list',
        occurredAt: new Date(FUTURE + 2 * MINUTE).toISOString(),
      },
      {
        messageId: ids['refused'],
        conversationId,
        customer: { name: 'Нурлан', phone },
        author: 'ai',
        managerName: null,
        error: 'WAHA refused the message: HTTP 422',
        occurredAt: new Date(FUTURE + MINUTE).toISOString(),
      },
    ]);
    // The text of a message stays in its conversation.
    expect(JSON.stringify(failures)).not.toContain('Анталью');
  });

  it('goes page by page', async () => {
    const first = await page('?limit=2');
    const second = await page(`?limit=2&before=${first.nextBefore}`);

    expect(first.failures.map((failure) => failure.messageId)).toEqual([
      ids['unknown'],
      ids['byManager'],
    ]);
    expect(second.failures[0]!.messageId).toBe(ids['refused']);
  });
});
