import { CrmCountsSchema, CrmRowsResponseSchema } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { runMigrations } from '../src/db/migrate.js';
import { conversations, customers, deals, followUps, leads, messages } from '../src/db/schema.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';

/**
 * `/api/crm/rows` and `/api/crm/counts` (stage 10, part 62; task 11): one row for each customer
 * with the current affair, the tabs, the filters and the counts of every tab in one answer.
 */
describe('the CRM on one page', () => {
  const created: string[] = [];
  let app: NestFastifyApplication;
  let db: Db;
  let manager: SignedInManager;

  const get = (url: string, as: SignedInManager | null = manager) =>
    app.inject({
      method: 'GET',
      url: `/api${url}`,
      headers: as === null ? {} : { cookie: as.cookie },
    });

  const customer = async (
    name: string,
    values: { managerId?: string; archived?: boolean } = {},
  ) => {
    const [row] = await db
      .insert(customers)
      .values({
        name,
        managerId: values.managerId ?? null,
        archivedAt: values.archived === true ? new Date() : null,
      })
      .returning({ id: customers.id });
    return row!.id;
  };
  const chat = async (customerId: string) => {
    const [row] = await db
      .insert(conversations)
      .values({ customerId, channel: 'whatsapp', mode: 'ai' })
      .returning({ id: conversations.id });
    return row!.id;
  };
  const deal = async (
    customerId: string,
    conversationId: string | null,
    stage: 'lead' | 'returned' | 'discovery',
    createdAt = new Date(),
  ) => {
    const [row] = await db
      .insert(deals)
      .values({
        customerId,
        conversationId,
        stage,
        factsSince: new Date(),
        createdAt,
        closedAt: stage === 'returned' ? new Date() : null,
        destination: stage === 'lead' ? 'Турция' : null,
      })
      .returning({ id: deals.id });
    return row!.id;
  };

  const ids: Record<string, string> = {};

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    created.push(database.name);
    await runMigrations(database.url);
    app = await createTestApp({ databaseUrl: database.url });
    db = app.get<Db>(DATABASE);
    manager = await signIn(app, { role: 'manager' });

    // Mine, in work: an open deal over a closed older one — the row shows the open one.
    ids.mine = await customer('Мой Клиент', { managerId: manager.manager.id });
    const mineChat = await chat(ids.mine);
    await deal(ids.mine, mineChat, 'returned', new Date(Date.now() - 86_400_000));
    ids.mineDeal = await deal(ids.mine, mineChat, 'lead');
    await db.insert(messages).values({
      conversationId: mineChat,
      channel: 'whatsapp',
      direction: 'in',
      author: 'customer',
      type: 'text',
      text: 'Здравствуйте',
      status: 'received',
      occurredAt: new Date(),
    });
    await db.insert(leads).values({
      customerId: ids.mine,
      dealId: ids.mineDeal,
      source: 'manager',
      status: 'new',
      currency: 'USD',
      customerName: 'Мой Клиент',
      priceAtSearch: 1200,
      recheckStatus: 'unconfirmed',
      hotelName: 'Rixos Premium',
      amount: 1200,
    });
    // Nobody's, without a deal: in work.
    ids.bare = await customer('Без Сделки');
    // Returned: finished.
    ids.done = await customer('Вернулся');
    await deal(ids.done, await chat(ids.done), 'returned');
    // In the archive: finished.
    ids.archived = await customer('В Архиве', { archived: true });
  }, 60_000);

  afterAll(async () => {
    await app.close();
    await Promise.all(created.map((name) => dropDatabase(inject('adminUrl'), name)));
  });

  const namesOf = async (url: string) => {
    const response = await get(url);
    expect(response.statusCode, url).toBe(200);
    return CrmRowsResponseSchema.parse(response.json()).rows.map((row) => row.customer.name);
  };

  it('needs a session and refuses what it cannot read', async () => {
    expect((await get('/crm/rows', null)).statusCode).toBe(401);
    expect((await get('/crm/counts', null)).statusCode).toBe(401);
    for (const url of [
      '/crm/rows?tab=x',
      '/crm/rows?leadStatus=x',
      '/crm/counts?view=open&tab=y',
    ]) {
      expect((await get(url)).statusCode, url).toBe(400);
    }
  });

  it('one row for each customer, with the open deal, the last message and the newest lead', async () => {
    const response = await get('/crm/rows?tab=mine');
    const { rows } = CrmRowsResponseSchema.parse(response.json());
    expect(rows).toHaveLength(1);
    const [row] = rows;
    expect(row!.deal?.id).toBe(ids.mineDeal);
    expect(row!.holder?.id).toBe(manager.manager.id);
    expect(row!.lastMessage?.text).toBe('Здравствуйте');
    expect(row!.lead).toMatchObject({ status: 'new', hotel: 'Rixos Premium', count: 1 });
  });

  it('the tabs: in work, mine, finished', async () => {
    expect((await namesOf('/crm/rows?tab=open')).sort()).toEqual(['Без Сделки', 'Мой Клиент']);
    expect(await namesOf('/crm/rows?tab=mine')).toEqual(['Мой Клиент']);
    expect((await namesOf('/crm/rows?tab=closed')).sort()).toEqual(['В Архиве', 'Вернулся']);
  });

  it('the filters: the stage, the hotel of a lead, the status of a lead, the destination', async () => {
    expect(await namesOf('/crm/rows?tab=open&stages=lead')).toEqual(['Мой Клиент']);
    expect(await namesOf('/crm/rows?tab=open&q=rixos')).toEqual(['Мой Клиент']);
    expect(await namesOf('/crm/rows?tab=open&leadStatus=new')).toEqual(['Мой Клиент']);
    expect(await namesOf('/crm/rows?tab=open&leadStatus=paid')).toEqual([]);
    expect(await namesOf('/crm/rows?tab=open&destination=турц')).toEqual(['Мой Клиент']);
  });

  it('pages by the stage with the customers without a deal last', async () => {
    const response = await get('/crm/rows?tab=open&sort=stage');
    const names = CrmRowsResponseSchema.parse(response.json()).rows.map((row) => row.customer.name);
    expect(names).toEqual(['Мой Клиент', 'Без Сделки']);
  });

  it('counts every tab in one answer, and the stages of one', async () => {
    const response = await get('/crm/counts?tab=open');
    expect(response.statusCode).toBe(200);
    const counts = CrmCountsSchema.parse(response.json());
    expect(counts.tabs).toMatchObject({ mine: 1, open: 2, closed: 2 });
    expect(counts.stages.lead).toBe(1);
    expect(counts.noDeal).toBe(1);
  });

  it('«Нужно действие» is the queue of «Сегодня», one row for each customer', async () => {
    const response = await get('/crm/rows?tab=action&scope=all');
    const body = CrmRowsResponseSchema.parse(response.json());
    expect(body.queue).not.toBeNull();
    expect(body.rows.length).toBe(body.queue!.total);
    const customerIds = body.rows.map((row) => row.customer.id);
    expect(new Set(customerIds).size).toBe(customerIds.length);
    for (const row of body.rows) expect(row.action).not.toBeNull();
  });

  it('counts and finds a payment and a reminder under the senior case, and names the conversation of the case (stage 10, part 103)', async () => {
    // A read of the queue serves the requests of 2 s of one manager: each read here is another's.
    const [first, second] = [
      await signIn(app, { role: 'admin' }),
      await signIn(app, { role: 'admin' }),
    ];
    const queueOf = async (as: SignedInManager, kind?: string) => {
      const response = await get(
        `/crm/rows?tab=action&scope=all${kind === undefined ? '' : `&kind=${kind}`}`,
        as,
      );
      expect(response.statusCode).toBe(200);
      return CrmRowsResponseSchema.parse(response.json());
    };
    const before = (await queueOf(first)).queue!;
    const id = await customer('Ждёт Оплаты');
    const chatId = await chat(id);
    const now = new Date();
    await db
      .update(conversations)
      .set({ mode: 'human', lastCustomerMessageAt: now, lastMessageAt: now })
      .where(eq(conversations.id, chatId));
    await db.insert(deals).values({
      customerId: id,
      conversationId: chatId,
      stage: 'booked',
      factsSince: now,
      paymentDueOn: '2020-01-01',
    });
    // Stage 10, part 107: a manager's follow-up, overdue.
    await db.insert(followUps).values({
      customerId: id,
      dueOn: '2020-01-01',
      reason: 'manager',
      author: 'manager',
      note: 'Перезвонить',
    });

    const body = await queueOf(second);

    const row = body.rows.find((item) => item.customer.id === id);
    expect(row?.action).toMatchObject({
      kind: 'customer_waiting',
      cause: 'customer_wrote',
      conversationId: chatId,
      paymentDueOn: '2020-01-01',
      also: ['reminder', 'payment_due'],
    });
    expect(body.queue!.total).toBe(before.total + 1);
    expect(body.queue!.counts).toMatchObject({
      customer_waiting: before.counts.customer_waiting + 1,
      reminder: before.counts.reminder + 1,
      payment_due: before.counts.payment_due + 1,
    });
    for (const kind of ['reminder', 'payment_due']) {
      const found = await queueOf(second, kind);
      expect(found.rows.map((item) => item.customer.id)).toContain(id);
    }
  });
});
