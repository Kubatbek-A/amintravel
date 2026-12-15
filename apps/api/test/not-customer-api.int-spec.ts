import {
  ApiErrorSchema,
  CUSTOMER_ERASE_WORD,
  type CustomerCard,
  CustomerCardSchema,
} from '@amin/contracts';
import { and, asc, eq } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { noteText } from '../src/conversations/system-notes.js';
import { conversations, customers, deals, leads, messages } from '../src/db/schema.js';
import { DealSweep } from '../src/deals/deal-sweep.service.js';
import type { SignedInManager } from './support/auth.js';
import { DealWorld } from './support/deal-world.js';
import { settingsStub } from './support/worker-test-module.js';

/*
 * «Не клиент» (stage 10, part 106): a manager or an administrator marks a contact who is not a
 * customer and takes the mark away («Это клиент»). The open deal is lost by the reason of the
 * system, its living leads cancelled; a booking or a payment refuses the mark; the conversations of
 * the AI go to the managers with a note; the history and the card tell who did it and when. While
 * the mark is on, no deal is opened by hand, no lead by hand, no deal goes back in work.
 */
describe('PUT and DELETE /customers/:id/not-customer', () => {
  let world: DealWorld;

  const mark = (customerId: string, body: object, as?: SignedInManager | null) =>
    world.call('PUT', `/customers/${customerId}/not-customer`, { body, as });
  const unmark = (customerId: string, as?: SignedInManager | null) =>
    world.call('DELETE', `/customers/${customerId}/not-customer`, { as });
  const cardOf = (response: { json: () => unknown }): CustomerCard =>
    CustomerCardSchema.parse(response.json());
  const notesOf = async (conversationId: string) =>
    (
      await world.db
        .select({ text: messages.text })
        .from(messages)
        .where(and(eq(messages.conversationId, conversationId), eq(messages.author, 'system')))
        .orderBy(asc(messages.occurredAt), asc(messages.id))
    ).map((row) => row.text);
  const conversationOf = async (id: string) => {
    const [row] = await world.db.select().from(conversations).where(eq(conversations.id, id));
    return row!;
  };
  const customerOf = async (id: string) => {
    const [row] = await world.db.select().from(customers).where(eq(customers.id, id));
    return row!;
  };

  beforeAll(async () => {
    world = await DealWorld.create(inject('adminUrl'));
  }, 60_000);

  afterAll(async () => {
    await world.close();
  });

  it('closes the open deal by the reason of the system and cancels its living leads', async () => {
    const deal = await world.deal('offers_shown', ['new', 'in_progress', 'cancelled']);

    const response = await mark(deal.customerId, {
      kind: 'partner',
      note: '  поставщик трансфера ',
    });

    expect(response.statusCode).toBe(200);
    const card = cardOf(response);
    expect(card.notCustomer).toEqual({
      kind: 'partner',
      note: 'поставщик трансфера',
      at: expect.any(String) as string,
      by: { id: world.manager.manager.id, name: world.manager.manager.name },
    });
    expect(card.changes[0]).toMatchObject({
      field: 'notCustomer',
      before: null,
      after: 'partner',
      manager: { id: world.manager.manager.id },
    });
    const row = await world.row(deal.id);
    expect(row).toMatchObject({
      stage: 'lost',
      lostReason: 'not_customer',
      lostFromStage: 'offers_shown',
      lostComment: null,
    });
    expect(row.closedAt).not.toBeNull();
    expect((await world.events(deal.id)).at(-1)).toMatchObject({
      kind: 'lost',
      actor: 'manager',
      managerId: world.manager.manager.id,
      fromStage: 'offers_shown',
      toStage: 'lost',
    });
    const statuses = await Promise.all(
      deal.leadIds.map(async (id) => (await world.lead(id)).status),
    );
    expect(statuses).toEqual(['cancelled', 'cancelled', 'cancelled']);
    // The lead cancelled before stays as it was: two leads changed, each in its history.
    expect((await world.leadEvents(deal.leadIds[0]!)).at(-1)).toMatchObject({
      fromStatus: 'new',
      toStatus: 'cancelled',
      managerId: world.manager.manager.id,
    });
    expect(await world.leadEvents(deal.leadIds[2]!)).toEqual([]);
  });

  it('hands the conversation of the AI to the managers, to nobody, with a note', async () => {
    const deal = await world.deal('discovery');
    await world.db
      .update(conversations)
      .set({ attention: 'late_message', attentionAt: new Date() })
      .where(eq(conversations.id, deal.conversation.id));

    expect((await mark(deal.customerId, { kind: 'spam' }, world.admin)).statusCode).toBe(200);

    const conversation = await conversationOf(deal.conversation.id);
    expect(conversation).toMatchObject({ mode: 'human', attention: null, attentionAt: null });
    expect(conversation.modeChangedAt).not.toBeNull();
    expect(await world.holderOf(deal.customerId)).toBeNull();
    expect(await notesOf(deal.conversation.id)).toEqual([
      noteText(
        { reason: 'not_customer', managerId: world.admin.manager.id, kind: 'spam' },
        world.admin.manager.name,
      ),
    ]);
  });

  it.each([
    { name: 'a booked deal', stage: 'booked', leads: [] },
    { name: 'a paid deal', stage: 'paid', leads: [] },
    { name: 'a deal in the trip', stage: 'in_trip', leads: [] },
    { name: 'a booked lead', stage: 'lead', leads: ['booked'] },
    { name: 'a paid lead', stage: 'lead', leads: ['in_progress', 'paid'] },
  ] as const)('refuses a contact with $name and changes nothing', async ({ stage, leads }) => {
    const deal = await world.deal(stage, leads);

    const response = await mark(deal.customerId, { kind: 'staff' });

    expect(response.statusCode).toBe(409);
    expect(world.codeOf(response)).toBe('CUSTOMER_NOT_CUSTOMER_BOOKED');
    expect((await world.row(deal.id)).stage).toBe(stage);
    expect((await customerOf(deal.customerId)).notCustomer).toBeNull();
    expect((await conversationOf(deal.conversation.id)).mode).toBe('ai');
  });

  it('writes nothing when pressed again; another kind is a change of its own', async () => {
    const chat = await world.fixtures.conversation({ name: 'Брат' });

    const first = cardOf(await mark(chat.customerId, { kind: 'personal' }));
    const again = cardOf(await mark(chat.customerId, { kind: 'personal' }));

    expect(again.changes).toHaveLength(first.changes.length);
    expect(await notesOf(chat.id)).toHaveLength(1);

    const other = cardOf(await mark(chat.customerId, { kind: 'other', note: 'двоюродный брат' }));
    expect(other.notCustomer).toMatchObject({ kind: 'other', note: 'двоюродный брат' });
    expect(other.changes[0]).toMatchObject({ before: 'personal', after: 'other' });
    expect(await notesOf(chat.id)).toHaveLength(2);
  });

  it('cancels the living leads no deal holds yet; after «Это клиент» the sweep opens no deal from them', async () => {
    const deal = await world.deal('lead', ['new']);
    const leadId = deal.leadIds[0]!;
    await world.db.update(leads).set({ dealId: null }).where(eq(leads.id, leadId));
    await world.db.delete(deals).where(eq(deals.id, deal.id));

    expect((await mark(deal.customerId, { kind: 'partner' })).statusCode).toBe(200);

    expect(await world.lead(leadId)).toMatchObject({ status: 'cancelled', dealId: null });
    expect(await world.leadEvents(leadId)).toMatchObject([
      { fromStatus: 'new', toStatus: 'cancelled', managerId: world.manager.manager.id },
    ]);
    await unmark(deal.customerId);
    const logger = { warn: () => undefined, info: () => undefined } as unknown as PinoLogger;
    const outcome = await new DealSweep(world.db, world.pool, settingsStub({}), logger).run();
    expect(outcome.failed).toBe(0);
    // The lead is cancelled and the sweep leaves it alone: it opens no deal and holds none.
    expect(await world.lead(leadId)).toMatchObject({ status: 'cancelled', dealId: null });
    const opened = await world.db
      .select({ stage: deals.stage })
      .from(deals)
      .where(eq(deals.customerId, deal.customerId));
    expect(opened).toEqual([]);
  });

  it('takes the mark away with «Это клиент»; the deal it closed stays closed', async () => {
    const deal = await world.deal('discovery');
    await mark(deal.customerId, { kind: 'partner' });

    const response = await unmark(deal.customerId);

    expect(response.statusCode).toBe(200);
    const card = cardOf(response);
    expect(card.notCustomer).toBeNull();
    expect(card.changes[0]).toMatchObject({ field: 'notCustomer', before: 'partner', after: null });
    expect(await customerOf(deal.customerId)).toMatchObject({
      notCustomer: null,
      notCustomerNote: null,
      notCustomerAt: null,
      notCustomerBy: null,
    });
    expect(await world.row(deal.id)).toMatchObject({ stage: 'lost', lostReason: 'not_customer' });
    // The conversation stays with the managers; a note tells who took the mark away.
    expect((await conversationOf(deal.conversation.id)).mode).toBe('human');
    expect((await notesOf(deal.conversation.id)).at(-1)).toBe(
      noteText(
        { reason: 'customer_again', managerId: world.manager.manager.id },
        world.manager.manager.name,
      ),
    );
    // Again: nothing more.
    expect(cardOf(await unmark(deal.customerId)).changes).toHaveLength(card.changes.length);
  });

  it('refuses a new deal, a lead by hand and a deal back in work while the mark is on', async () => {
    const deal = await world.deal('discovery');
    await mark(deal.customerId, { kind: 'staff' });

    for (const response of [
      await world.call('POST', '/deals', { body: { conversationId: deal.conversation.id } }),
      await world.call('POST', '/deals', { body: { customerId: deal.customerId } }),
      await world.call('POST', '/leads', { body: { customerId: deal.customerId, hotel: 'Отель' } }),
      await world.call('POST', `/deals/${deal.id}/reopen`, { body: { stage: 'discovery' } }),
    ]) {
      expect(response.statusCode).toBe(409);
      expect(world.codeOf(response)).toBe('DEAL_NOT_CUSTOMER');
    }
    const [open] = await world.db
      .select({ id: deals.id })
      .from(deals)
      .where(and(eq(deals.customerId, deal.customerId), eq(deals.stage, 'new_contact')));
    expect(open).toBeUndefined();

    await unmark(deal.customerId);
    const back = await world.call('POST', `/deals/${deal.id}/reopen`, {
      body: { stage: 'discovery' },
    });
    expect(back.statusCode).toBe(200);
  });

  it('is for the managers and the administrators, from the panel only', async () => {
    const chat = await world.fixtures.conversation({ name: 'Кто-то' });

    expect((await mark(chat.customerId, { kind: 'spam' }, null)).statusCode).toBe(401);
    expect((await unmark(chat.customerId, null)).statusCode).toBe(401);
    const crossSite = await world.app.inject({
      method: 'PUT',
      url: `/api/customers/${chat.customerId}/not-customer`,
      headers: { cookie: world.manager.cookie, origin: 'https://evil.example' },
      payload: { kind: 'spam' },
    });
    expect(crossSite.statusCode).toBe(403);
    expect(ApiErrorSchema.parse(crossSite.json()).code).toBe('CROSS_SITE_REQUEST');
    expect((await mark(chat.customerId, { kind: 'boss' })).statusCode).toBe(400);
    expect((await mark(chat.customerId, { kind: 'other', note: '' })).statusCode).toBe(400);
    const missing = await mark('019244c8-9f2e-7f1a-8a5b-6d6a5e2c7fff', { kind: 'spam' });
    expect(missing.statusCode).toBe(404);
    expect(world.codeOf(missing)).toBe('CUSTOMER_NOT_FOUND');
    expect((await customerOf(chat.customerId)).notCustomer).toBeNull();
  });

  it('refuses an erased customer; the erasure takes the words of a mark away and keeps it', async () => {
    const erased = await world.fixtures.conversation({ name: 'Удалённый' });
    await world.db
      .update(customers)
      .set({ erasedAt: new Date() })
      .where(eq(customers.id, erased.customerId));
    const refused = await mark(erased.customerId, { kind: 'spam' });
    expect(refused.statusCode).toBe(409);
    expect(world.codeOf(refused)).toBe('DEAL_CUSTOMER_ERASED');
    expect(world.codeOf(await unmark(erased.customerId))).toBe('DEAL_CUSTOMER_ERASED');

    const marked = await world.fixtures.conversation({ name: 'Поставщик' });
    await mark(marked.customerId, { kind: 'partner', note: 'Иван, трансферы' });
    const erase = await world.call('POST', `/customers/${marked.customerId}/erase`, {
      as: world.admin,
      body: { confirm: CUSTOMER_ERASE_WORD },
    });
    expect(erase.statusCode).toBe(200);
    expect(await customerOf(marked.customerId)).toMatchObject({
      notCustomer: 'partner',
      notCustomerNote: null,
    });
  });
});
