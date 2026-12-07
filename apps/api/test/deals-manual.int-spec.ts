import {
  CustomerCardSchema,
  CustomerCreateResponseSchema,
  DealCardSchema,
  DealErrorCode,
  DealsResponseSchema,
  TodayResponseSchema,
} from '@amin/contracts';
import type { PinoLogger } from 'nestjs-pino';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { ContactPolicy } from '../src/conversations/contact-policy.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import { DealSweep } from '../src/deals/deal-sweep.service.js';
import { deals } from '../src/db/schema.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { DealWorld } from './support/deal-world.js';
import { settingsStub } from './support/worker-test-module.js';

const numberOf = () => `9965${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;

/**
 * A deal by hand without a conversation (stage 10, part 46; task 3, items 5, 6 and 10): for a
 * customer who phoned or came in, seen in the list and in the card of the customer, changed in
 * every field, its stage both ways; the conversation joins it when the customer writes.
 */
describe('a deal by hand', () => {
  let world: DealWorld;

  const customer = async (body: object = {}) => {
    const response = await world.call('POST', '/customers', {
      body: { name: 'Позвонил', ...body },
    });
    expect(response.statusCode).toBe(201);
    return CustomerCreateResponseSchema.parse(response.json()).customer.customer.id;
  };
  const open = async (body: object) => {
    const response = await world.call('POST', '/deals', { body });
    expect(response.statusCode).toBe(201);
    return DealCardSchema.parse(response.json());
  };
  const patch = async (id: string, body: object) => {
    const response = await world.call('PATCH', `/deals/${id}`, { body });
    expect(response.statusCode).toBe(200);
    return DealCardSchema.parse(response.json());
  };

  beforeAll(async () => {
    world = await DealWorld.create(inject('adminUrl'));
  }, 60_000);

  afterAll(async () => {
    await world.close();
  });

  it('opens a deal for a customer without a conversation, with what is known', async () => {
    const customerId = await customer();
    const card = await open({
      customerId,
      destination: 'Турция',
      tripFrom: '2027-06-01',
      tripTo: '2027-06-08',
      adults: 2,
      childrenAges: [5, 9],
      amount: 2_400,
      currency: 'USD',
      comment: 'Позвонил, хочет в июне',
    });
    expect(card).toMatchObject({
      customer: { id: customerId },
      conversationId: null,
      channel: null,
      stage: 'new_contact',
      stageSource: 'auto',
      destination: 'Турция',
      tripFrom: '2027-06-01',
      tripTo: '2027-06-08',
      adults: 2,
      childrenAges: [5, 9],
      amount: 2_400,
      currency: 'USD',
      detailsByManager: true,
      assignedManager: { id: world.manager.manager.id },
      conversations: [],
    });
    expect(card.events).toMatchObject([
      {
        kind: 'created',
        actor: 'manager',
        toStage: 'new_contact',
        comment: 'Позвонил, хочет в июне',
      },
    ]);

    // In the list of the deals, and in the card of the customer.
    const list = DealsResponseSchema.parse(
      (await world.call('GET', '/deals?view=open&assignee=me')).json(),
    );
    expect(list.deals.map((deal) => deal.id)).toContain(card.id);
    const withNone = DealsResponseSchema.parse(
      (await world.call('GET', '/deals?view=open&sort=silent')).json(),
    );
    expect(withNone.deals.map((deal) => deal.id)).toContain(card.id);
    const customerCard = CustomerCardSchema.parse(
      (await world.call('GET', `/customers/${customerId}`)).json(),
    );
    expect(customerCard.deals.map((deal) => deal.id)).toEqual([card.id]);
  });

  it('a stage given is the manager’s, and another manager can hold it', async () => {
    const customerId = await customer();
    const card = await open({
      customerId,
      stage: 'tour_chosen',
      assignedManagerId: world.admin.manager.id,
    });
    expect(card).toMatchObject({
      stage: 'tour_chosen',
      stageSource: 'manager',
      assignedManager: { id: world.admin.manager.id },
    });
    // The holder is the customer's (stage 10, part 57): in the history of the customer.
    expect(card.events.map((event) => event.kind)).toEqual(['created']);
    expect(await world.holderOf(customerId)).toBe(world.admin.manager.id);
  });

  it('changes every field and moves the stage both ways', async () => {
    const customerId = await customer();
    const { id } = await open({ customerId });
    let card = await patch(id, { stage: 'booked', paymentDueOn: '2027-05-20' });
    expect(card).toMatchObject({ stage: 'booked', paymentDueOn: '2027-05-20' });
    card = await patch(id, { stage: 'discovery' });
    expect(card.stage).toBe('discovery');
    card = await patch(id, {
      destination: 'ОАЭ',
      tripFrom: '2027-01-10',
      tripTo: '2027-01-17',
      adults: 3,
      childrenAges: [],
      amount: 3_100.5,
      currency: 'EUR',
      assignedManagerId: world.admin.manager.id,
    });
    expect(card).toMatchObject({
      destination: 'ОАЭ',
      tripFrom: '2027-01-10',
      tripTo: '2027-01-17',
      adults: 3,
      childrenAges: [],
      amount: 3_100.5,
      currency: 'EUR',
      assignedManager: { id: world.admin.manager.id },
    });
    card = await patch(id, { adults: null, childrenAges: null, amount: null, currency: null });
    expect(card).toMatchObject({ adults: null, childrenAges: null, amount: null });
    const kinds = card.events.map((event) => event.kind);
    expect(kinds.filter((kind) => kind === 'stage')).toHaveLength(2);
    expect(kinds).toContain('details');

    const lost = await world.call('POST', `/deals/${id}/lose`, { body: { reason: 'expensive' } });
    expect(lost.statusCode).toBe(200);
    const back = await world.call('POST', `/deals/${id}/reopen`, { body: { stage: 'lead' } });
    expect(back.statusCode).toBe(200);
    expect(DealCardSchema.parse(back.json()).stage).toBe('lead');
  });

  it('refuses a second open deal, a customer who is not there, a manager who is not active', async () => {
    const customerId = await customer();
    await open({ customerId });
    const again = await world.call('POST', '/deals', { body: { customerId } });
    expect(again.statusCode).toBe(409);
    expect(world.codeOf(again)).toBe(DealErrorCode.openExists);

    const missing = await world.call('POST', '/deals', {
      body: { customerId: '01923d4e-0000-7000-8000-000000000000' },
    });
    expect(missing.statusCode).toBe(404);
    expect(world.codeOf(missing)).toBe(DealErrorCode.customerNotFound);

    const other = await customer();
    const nobody = await world.call('POST', '/deals', {
      body: { customerId: other, assignedManagerId: '01923d4e-0000-7000-8000-000000000001' },
    });
    expect(nobody.statusCode).toBe(400);
    expect(world.codeOf(nobody)).toBe(DealErrorCode.managerUnknown);
  });

  it.each([
    [{ customerId: 'x' }],
    [{ customerId: '01923d4e-0000-7000-8000-000000000000', amount: 10 }],
    [
      {
        customerId: '01923d4e-0000-7000-8000-000000000000',
        tripFrom: '2027-02-02',
        tripTo: '2027-02-01',
      },
    ],
    [{ customerId: '01923d4e-0000-7000-8000-000000000000', stage: 'lost' }],
    [{ customerId: '01923d4e-0000-7000-8000-000000000000', adults: 0 }],
    [{ customerId: '01923d4e-0000-7000-8000-000000000000', childrenAges: [18] }],
  ])('refuses %j', async (body) => {
    expect((await world.call('POST', '/deals', { body })).statusCode).toBe(400);
  });

  it('is on the conversation the customer wrote to, when there is one', async () => {
    const { customerId, conversation } = await world.deal('returned');
    const card = await open({ customerId });
    expect(card.conversationId).toBe(conversation.id);
    expect(card.channel).toBe('whatsapp');
  });

  it('a deal without a conversation is in «Сегодня» when it is stuck or its payment is due', async () => {
    const customerId = await customer();
    const { id } = await open({ customerId, stage: 'booked' });
    await world.db.update(deals).set({ paymentDueOn: '2020-01-01' }).where(eq(deals.id, id));
    const today = TodayResponseSchema.parse((await world.call('GET', '/today?scope=all')).json());
    const item = today.items.find((entry) => entry.dealId === id);
    expect(item).toMatchObject({ kind: 'payment_due', conversationId: null, channel: null });
  });

  it('gets the conversation when the customer writes', async () => {
    const phone = numberOf();
    const customerId = await customer({ phone });
    const { id } = await open({ customerId });
    const store = new ConversationsStore(
      world.pool,
      new ContactPolicy(
        new SettingsService(
          { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: [phone] }]) },
          { warn: () => undefined },
        ),
      ),
    );
    const outcome = await store.recordInbound({
      channel: 'whatsapp',
      identities: [{ kind: 'phone', externalId: phone }],
      externalId: `deal-${crypto.randomUUID()}`,
      type: 'text',
      text: 'Здравствуйте',
      occurredAt: new Date(),
    });
    expect(outcome.outcome).toBe('created');
    const logger = { warn: () => undefined, info: () => undefined } as unknown as PinoLogger;
    await new DealSweep(world.db, world.pool, settingsStub({}), logger).run();
    const card = DealCardSchema.parse((await world.call('GET', `/deals/${id}`)).json());
    expect(card.conversationId).not.toBeNull();
    expect(card.channel).toBe('whatsapp');
    // Still one deal: the customer's message opened no second one.
    const own = await world.db.select().from(deals).where(eq(deals.customerId, customerId));
    expect(own).toHaveLength(1);
  });
});
