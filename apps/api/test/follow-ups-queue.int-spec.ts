import {
  CrmRowsResponseSchema,
  followUpToday,
  shiftDay,
  type TodayResponse,
  TodayResponseSchema,
} from '@amin/contracts';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { conversations, customers, followUps } from '../src/db/schema.js';
import { DealWorld } from './support/deal-world.js';

const TODAY = followUpToday();
const day = (days: number) => shiftDay(TODAY, days);
const DAY = 86_400_000;

/*
 * The follow-ups in «Нужно действие» (stage 10, part 107; before it — the reminders of the deals of
 * part 46): one of today or before is a case of its customer — «Обещал написать сегодня», «Думает с
 * 12.12», «Молчит 3 дня» — with its words, its time and its id; on another case of the customer it
 * rides along. A later one waits for its day, and holds «Застряли» of its deal back till then (a
 * follow-up is the plan). A done one, one of a deal since closed, of a customer in the archive or
 * «Не клиент» is none.
 */
describe('the follow-ups in the queue', () => {
  let world: DealWorld;

  const read = async (query = '?scope=all'): Promise<TodayResponse> =>
    TodayResponseSchema.parse(
      (await world.call('GET', `/today${query}`, { as: world.admin })).json(),
    );
  const caseOf = async (customerId: string, query?: string) =>
    (await read(query)).items.find((item) => item.customer.id === customerId);
  const insert = async (customerId: string, values: Partial<typeof followUps.$inferInsert>) => {
    const [row] = await world.db
      .insert(followUps)
      .values({ customerId, dueOn: TODAY, reason: 'manager', author: 'manager', ...values })
      .returning({ id: followUps.id });
    return row!.id;
  };

  beforeAll(async () => {
    world = await DealWorld.create(inject('adminUrl'));
  }, 60_000);

  afterAll(async () => {
    await world.close();
  });

  beforeEach(async () => {
    await world.pool.query('TRUNCATE customers CASCADE');
  });

  it('is a case from its day, with its reason, words, time and id; a later one waits', async () => {
    const deal = await world.deal('offers_shown');
    const id = await insert(deal.customerId, {
      dealId: deal.id,
      reason: 'will_write',
      author: 'bot',
      note: 'Клиент: напишу после зарплаты',
      dueTime: '15:00',
      approx: true,
      sinceAt: new Date('2026-12-12T09:00:00Z'),
    });
    const later = await world.deal('discovery');
    await insert(later.customerId, { dealId: later.id, dueOn: day(1) });

    const item = await caseOf(deal.customerId);

    expect(item).toMatchObject({
      kind: 'reminder',
      dealId: deal.id,
      conversationId: deal.conversation.id,
      channel: 'whatsapp',
      stage: 'offers_shown',
      reminder: {
        id,
        on: TODAY,
        text: 'Клиент: напишу после зарплаты',
        reason: 'will_write',
        approx: true,
        time: '15:00',
        setAt: '2026-12-12T09:00:00.000Z',
      },
    });
    expect(await caseOf(later.customerId)).toBeUndefined();
  });

  it('an overdue one stays; one without a deal writes in the customer’s conversation', async () => {
    const chat = await world.fixtures.conversation({ name: 'Без сделки' });
    await insert(chat.customerId, { dueOn: day(-3), reason: 'thinking', author: 'bot' });

    expect(await caseOf(chat.customerId)).toMatchObject({
      kind: 'reminder',
      dealId: null,
      conversationId: chat.id,
      reminder: { on: day(-3), text: '', reason: 'thinking' },
    });
  });

  it('rides along another case of the customer, counted and found by its kind', async () => {
    const deal = await world.deal('lead');
    const now = new Date();
    await world.db
      .update(conversations)
      .set({ mode: 'human', lastCustomerMessageAt: now, lastMessageAt: now })
      .where(eq(conversations.id, deal.conversation.id));
    await insert(deal.customerId, { dealId: deal.id, note: 'Перезвонить' });

    const item = await caseOf(deal.customerId);
    expect(item).toMatchObject({ kind: 'customer_waiting', reminder: { text: 'Перезвонить' } });
    const response = await world.call('GET', '/crm/rows?tab=action&scope=all&kind=reminder', {
      as: world.admin,
    });
    const rows = CrmRowsResponseSchema.parse(response.json()).rows;
    expect(rows.find((row) => row.customer.id === deal.customerId)?.action).toMatchObject({
      kind: 'customer_waiting',
      also: ['reminder'],
      reminder: { text: 'Перезвонить' },
    });
  });

  it('is in the scope of the manager who writes it', async () => {
    const deal = await world.deal('discovery', [], { assignedManagerId: null });
    await insert(deal.customerId, { dealId: deal.id, assigneeId: world.admin.manager.id });

    const mine = await world.call('GET', '/today?scope=mine_or_none', { as: world.manager });
    expect(
      TodayResponseSchema.parse(mine.json()).items.some(
        (item) => item.customer.id === deal.customerId,
      ),
    ).toBe(false);
    expect(await caseOf(deal.customerId)).toMatchObject({
      assignedManager: { id: world.admin.manager.id },
    });
  });

  it('is none done, of a closed deal, of a customer in the archive or «Не клиент»', async () => {
    const done = await world.deal('discovery');
    await insert(done.customerId, {
      dealId: done.id,
      doneAt: new Date(),
      outcome: 'done',
    });
    const lost = await world.deal('lost');
    await insert(lost.customerId, { dealId: lost.id });
    const archived = await world.deal('discovery');
    await insert(archived.customerId, { dealId: archived.id });
    await world.db
      .update(customers)
      .set({ archivedAt: new Date() })
      .where(eq(customers.id, archived.customerId));
    const marked = await world.deal('discovery');
    await insert(marked.customerId, { dealId: marked.id });
    await world.db
      .update(customers)
      .set({ notCustomer: 'partner', notCustomerAt: new Date() })
      .where(eq(customers.id, marked.customerId));

    expect((await read()).total).toBe(0);
  });

  it('holds «Застряли» of its deal back till its day', async () => {
    const stuck = await world.deal('discovery', [], {
      stageChangedAt: new Date(Date.now() - 21 * DAY),
      touchedAt: new Date(Date.now() - 21 * DAY),
    });
    await world.db
      .update(conversations)
      .set({ lastMessageAt: new Date(Date.now() - 21 * DAY) })
      .where(eq(conversations.id, stuck.conversation.id));
    expect(await caseOf(stuck.customerId)).toMatchObject({ kind: 'deal_stuck' });

    const plan = await insert(stuck.customerId, { dealId: stuck.id, dueOn: day(2) });
    expect(await caseOf(stuck.customerId)).toBeUndefined();

    await world.db
      .update(followUps)
      .set({ doneAt: new Date(), outcome: 'done' })
      .where(eq(followUps.id, plan));
    expect(await caseOf(stuck.customerId)).toMatchObject({ kind: 'deal_stuck' });
  });

  it('a deal takes no reminder of its own any more', async () => {
    const deal = await world.deal('discovery');

    const response = await world.call('PATCH', `/deals/${deal.id}`, {
      body: { reminder: { on: TODAY, text: 'Перезвонить' } },
    });

    expect(response.statusCode).toBe(400);
  });
});
