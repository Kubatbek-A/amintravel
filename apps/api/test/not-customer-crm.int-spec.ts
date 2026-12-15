import {
  CrmCountsSchema,
  CrmRowsResponseSchema,
  CustomersResponseSchema,
  DealsResponseSchema,
  TodayResponseSchema,
  UnheldCustomersResponseSchema,
} from '@amin/contracts';
import { eq, inArray } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { aiQuestionText } from '../src/conversations/system-notes.js';
import {
  conversations,
  customers,
  deals,
  followUps,
  leads,
  messages,
  suppliers,
} from '../src/db/schema.js';
import { DealSweep } from '../src/deals/deal-sweep.service.js';
import { DealWorld } from './support/deal-world.js';
import { settingsStub } from './support/worker-test-module.js';

const NOW = Date.now();
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const ago = (ms: number) => new Date(NOW - ms);
const bishkekDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bishkek' });
const inDays = (days: number) => bishkekDay.format(NOW + days * DAY);

/*
 * A contact marked «Не клиент» (stage 10, part 106) is out of the CRM: every source of the queue
 * «Нужно действие» and its counts, every tab of the CRM and its counts, «Без ответственного», the
 * lists of the customers and of the deals; `deal.sweep` opens no deal for their new message and
 * links no lead of theirs. The same customers are there before the mark.
 */
describe('a contact marked «Не клиент» is out of the CRM', () => {
  let world: DealWorld;
  /** One customer for each case of the queue, by its name. */
  let cases: Record<string, string>;

  const get = async (url: string) => {
    const response = await world.call('GET', url, { as: world.admin });
    expect(response.statusCode).toBe(200);
    return response.json<unknown>();
  };
  const markAll = (ids: readonly string[]) =>
    world.db
      .update(customers)
      .set({ notCustomer: 'partner', notCustomerAt: new Date() })
      .where(inArray(customers.id, [...ids]));
  const chat = async (values: Partial<typeof conversations.$inferInsert>) => {
    const conversation = await world.fixtures.conversation({ name: 'Контакт' });
    await world.db.update(conversations).set(values).where(eq(conversations.id, conversation.id));
    return conversation;
  };
  const say = (
    conversationId: string,
    author: 'customer' | 'manager' | 'system',
    occurredAt: Date,
    values: Partial<typeof messages.$inferInsert> = {},
  ) =>
    world.db.insert(messages).values({
      conversationId,
      channel: 'whatsapp',
      direction: author === 'customer' ? 'in' : 'out',
      author,
      type: 'text',
      text: 'x',
      occurredAt,
      status: author === 'manager' ? 'sent' : 'received',
      ...values,
    });

  /** Who is in the queue of everybody, in «Без ответственного», in the tabs and the lists. */
  const seen = async () => {
    const today = TodayResponseSchema.parse(await get('/today?scope=all&limit=200'));
    const counts = CrmCountsSchema.parse(await get('/crm/counts?scope=all&tab=open'));
    const unheld = UnheldCustomersResponseSchema.parse(await get('/customers/unheld'));
    const tab = async (name: string) =>
      CrmRowsResponseSchema.parse(await get(`/crm/rows?scope=all&tab=${name}`)).rows.map(
        (row) => row.customer.id,
      );
    const list = CustomersResponseSchema.parse(await get('/customers')).customers;
    const dealList = DealsResponseSchema.parse(await get('/deals?view=all')).deals;
    return {
      queue: new Set(today.items.map((item) => item.customer.id)),
      total: today.total,
      counts,
      unheld: new Set(unheld.customers.map((item) => item.customer.id)),
      action: new Set(await tab('action')),
      open: new Set(await tab('open')),
      closed: new Set(await tab('closed')),
      customers: new Set(list.map((item) => item.customer.id)),
      deals: new Set(dealList.map((item) => item.customer.id)),
    };
  };

  beforeAll(async () => {
    world = await DealWorld.create(inject('adminUrl'));
  }, 60_000);

  afterAll(async () => {
    await world.close();
  });

  beforeEach(async () => {
    await world.pool.query('TRUNCATE customers CASCADE');
    // A manager has the conversation, the customer's word is unanswered.
    const wrote = await chat({
      mode: 'human',
      lastCustomerMessageAt: ago(HOUR),
      lastMessageAt: ago(HOUR),
    });
    // A mark of the AI for a manager.
    const marked = await chat({ attention: 'late_message', attentionAt: ago(HOUR) });
    // A question of the bot waits for a manager.
    const question = await chat({ lastMessageAt: ago(HOUR) });
    await say(question.id, 'system', ago(HOUR), { text: aiQuestionText('Есть ли трансфер?') });
    // A reply that did not go.
    const failed = await chat({ lastCustomerMessageAt: ago(2 * HOUR), lastMessageAt: ago(HOUR) });
    await say(failed.id, 'manager', ago(HOUR), { status: 'failed' });
    // Handed to the managers, nobody answered; nobody holds the customer.
    const handed = await chat({
      mode: 'human',
      modeChangedAt: ago(HOUR),
      lastCustomerMessageAt: ago(3 * HOUR),
      lastMessageAt: ago(2 * HOUR),
    });
    // The AI will not answer the customer's last word.
    const idle = await chat({ lastCustomerMessageAt: ago(2 * HOUR), lastMessageAt: ago(2 * HOUR) });
    const stuck = await world.deal('discovery', [], {
      stageChangedAt: ago(21 * DAY),
      touchedAt: ago(21 * DAY),
    });
    const payment = await world.deal('booked', [], { paymentDueOn: inDays(-1) });
    // Stage 10, part 107: a manager's follow-up instead of the reminder of the deal.
    const reminder = await world.deal('discovery');
    await world.db.insert(followUps).values({
      customerId: reminder.customerId,
      dealId: reminder.id,
      dueOn: inDays(0),
      reason: 'manager',
      author: 'manager',
      note: 'Перезвонить',
    });
    cases = {
      wrote: wrote.customerId,
      marked: marked.customerId,
      question: question.customerId,
      failed: failed.customerId,
      handed: handed.customerId,
      idle: idle.customerId,
      stuck: stuck.customerId,
      payment: payment.customerId,
      reminder: reminder.customerId,
    };
  });

  it('is in no case of the queue, no tab, no count and no list', async () => {
    const before = await seen();
    for (const [name, id] of Object.entries(cases)) {
      expect([name, before.queue.has(id)]).toEqual([name, true]);
      expect([name, before.action.has(id)]).toEqual([name, true]);
      expect([name, before.customers.has(id)]).toEqual([name, true]);
    }
    expect(before.unheld.has(cases.handed!)).toBe(true);
    expect(before.deals.has(cases.stuck!)).toBe(true);
    expect(before.open.has(cases.stuck!)).toBe(true);
    expect(before.counts.tabs.action).toBe(Object.keys(cases).length);

    await markAll(Object.values(cases));

    const after = await seen();
    expect(after.queue.size).toBe(0);
    expect(after.total).toBe(0);
    expect(after.unheld.size).toBe(0);
    expect(after.action.size).toBe(0);
    expect(after.open.size).toBe(0);
    expect(after.closed.size).toBe(0);
    expect(after.customers.size).toBe(0);
    expect(after.deals.size).toBe(0);
    expect(after.counts.tabs).toEqual({ action: 0, unheld: 0, mine: 0, open: 0, closed: 0 });
    expect(after.counts.noDeal).toBe(0);
    expect(Object.values(after.counts.stages).every((count) => count === 0)).toBe(true);
  });

  it('is out of «Завершённые» too after the mark closed its deal, and back after «Это клиент»', async () => {
    const id = cases.stuck!;
    const marked = await world.call('PUT', `/customers/${id}/not-customer`, {
      body: { kind: 'spam' },
    });
    expect(marked.statusCode).toBe(200);
    const [closed] = await world.db.select().from(deals).where(eq(deals.customerId, id));
    expect(closed).toMatchObject({ stage: 'lost', lostReason: 'not_customer' });
    let now = await seen();
    expect(now.closed.has(id)).toBe(false);
    expect(now.open.has(id)).toBe(false);
    expect(now.queue.has(id)).toBe(false);

    expect((await world.call('DELETE', `/customers/${id}/not-customer`)).statusCode).toBe(200);
    now = await seen();
    expect(now.closed.has(id)).toBe(true);
    expect(now.customers.has(id)).toBe(true);
    // A closed deal is no case of the queue.
    expect(now.queue.has(id)).toBe(false);
  });

  it('gets no deal by a new message and no lead of theirs is linked; a customer does', async () => {
    const sweep = new DealSweep(world.db, world.pool, settingsStub({}), {
      warn: () => undefined,
      info: () => undefined,
    } as unknown as PinoLogger);
    const wrote = async () => {
      const conversation = await chat({
        lastCustomerMessageAt: ago(MINUTE),
        lastMessageAt: ago(MINUTE),
      });
      await say(conversation.id, 'customer', ago(MINUTE));
      return conversation;
    };
    const stranger = await wrote();
    const customer = await wrote();
    const [supplier] = await world.db.select({ id: suppliers.id }).from(suppliers).limit(1);
    const offers = await world.fixtures.offers(supplier!.id, 2);
    const strangerLead = await world.fixtures.lead(stranger, offers[0]!);
    const customerLead = await world.fixtures.lead(customer, offers[1]!);
    await markAll([stranger.customerId]);

    await sweep.run();

    const dealOf = async (customerId: string) =>
      world.db.select().from(deals).where(eq(deals.customerId, customerId));
    expect(await dealOf(stranger.customerId)).toEqual([]);
    expect(await dealOf(customer.customerId)).toHaveLength(1);
    const linked = await world.db
      .select({ id: leads.id, dealId: leads.dealId })
      .from(leads)
      .where(inArray(leads.id, [strangerLead, customerLead]));
    const byId = new Map(linked.map((row) => [row.id, row.dealId]));
    expect(byId.get(strangerLead)).toBeNull();
    expect(byId.get(customerLead)).not.toBeNull();
  });
});
