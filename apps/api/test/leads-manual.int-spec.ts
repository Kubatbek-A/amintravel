import {
  CustomerCreateResponseSchema,
  DealCardSchema,
  DealErrorCode,
  LeadCreatedSchema,
  LeadDetailsSchema,
  LeadErrorCode,
  LeadsResponseSchema,
} from '@amin/contracts';
import { and, eq, isNull } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { deals, leads } from '../src/db/schema.js';
import { DealWorld } from './support/deal-world.js';

/**
 * A lead by hand (stage 10, part 46; task 3, item 6): from the card of a customer and of a deal,
 * without a conversation and an offer; every field of a lead changed, its status both ways.
 */
describe('a lead by hand', () => {
  let world: DealWorld;

  const customer = async () => {
    const response = await world.call('POST', '/customers', { body: { name: 'Позвонила' } });
    expect(response.statusCode).toBe(201);
    return CustomerCreateResponseSchema.parse(response.json()).customer.customer.id;
  };
  const add = async (body: object) => {
    const response = await world.call('POST', '/leads', { body });
    expect(response.statusCode).toBe(201);
    return LeadCreatedSchema.parse(response.json());
  };
  const read = async (id: string) => {
    const response = await world.call('GET', `/leads/${id}`);
    expect(response.statusCode).toBe(200);
    return LeadDetailsSchema.parse(response.json());
  };
  const patch = async (id: string, body: object) => {
    const response = await world.call('PATCH', `/leads/${id}`, { body });
    expect(response.statusCode).toBe(200);
    return LeadDetailsSchema.parse(response.json());
  };
  const dealOf = async (id: string) =>
    DealCardSchema.parse((await world.call('GET', `/deals/${id}`)).json());

  beforeAll(async () => {
    world = await DealWorld.create(inject('adminUrl'));
  }, 60_000);

  afterAll(async () => {
    await world.close();
  });

  it('a customer without a deal gets one at «Заявка», with the lead in it', async () => {
    const customerId = await customer();
    const made = await add({
      customerId,
      hotel: 'Rixos Premium Belek',
      resort: 'Белек',
      checkIn: '2027-06-01',
      nights: 7,
      adults: 2,
      childrenAges: [6],
      amount: 2_400,
      currency: 'EUR',
      paymentDueOn: '2027-05-15',
      tour: 'DBL, AI, Kompas',
      note: 'Позвонила, просит ранний заезд',
    });
    const lead = await read(made.id);
    expect(lead).toMatchObject({
      conversationId: null,
      offerId: null,
      offer: null,
      customerId,
      source: 'manager',
      status: 'new',
      customerName: 'Позвонила',
      hotel: 'Rixos Premium Belek',
      resort: 'Белек',
      checkIn: '2027-06-01',
      nights: 7,
      adults: 2,
      childrenAges: [6],
      amount: 2_400,
      currency: 'EUR',
      paymentDueOn: '2027-05-15',
      tour: 'DBL, AI, Kompas',
      note: 'Позвонила, просит ранний заезд',
      assignedManager: { id: world.manager.manager.id },
    });
    expect(lead.events.map((event) => event.toStatus)).toEqual(['new']);

    const deal = await dealOf(made.dealId);
    expect(deal).toMatchObject({
      customer: { id: customerId },
      stage: 'lead',
      conversationId: null,
      destination: 'Белек',
      tripFrom: '2027-06-01',
      tripTo: '2027-06-08',
      amount: 2_400,
      currency: 'EUR',
    });
    expect(deal.leads).toMatchObject([
      { id: made.id, hotel: 'Rixos Premium Belek', price: 2_400, checkIn: '2027-06-01' },
    ]);
    expect(deal.mainLeadId).toBe(made.id);

    // In the list of the leads, found by the hotel.
    const list = LeadsResponseSchema.parse(
      (await world.call('GET', '/leads?q=rixos%20premium')).json(),
    );
    expect(list.leads.map((item) => item.id)).toContain(made.id);
  });

  it('a lead of a deal brings the deal to «Заявка» and joins its leads', async () => {
    const customerId = await customer();
    const response = await world.call('POST', '/deals', { body: { customerId } });
    const deal = DealCardSchema.parse(response.json());
    expect(deal.stage).toBe('new_contact');
    const made = await add({ dealId: deal.id, hotel: 'Titanic', nights: 5 });
    expect(made.dealId).toBe(deal.id);
    const after = await dealOf(deal.id);
    expect(after.stage).toBe('lead');
    expect(after.leads.map((item) => item.id)).toEqual([made.id]);
    expect(after.leads[0]).toMatchObject({ price: null, checkIn: null, nights: 5 });
  });

  it('a lead of a customer with an open deal goes to that deal', async () => {
    const { customerId, id: dealId } = await world.deal('booked', ['booked']);
    const made = await add({ customerId, hotel: 'Второй вариант' });
    expect(made.dealId).toBe(dealId);
    // A lead added beside a booked one does not bring the deal back.
    expect((await dealOf(dealId)).stage).toBe('booked');
  });

  it('changes every field, the manager and the status both ways, each in the history', async () => {
    const customerId = await customer();
    const { id } = await add({ customerId, hotel: 'Отель', amount: 1_000, currency: 'USD' });
    let lead = await patch(id, {
      hotel: 'Другой отель',
      resort: 'Кемер',
      checkIn: '2027-07-01',
      nights: 10,
      adults: 3,
      childrenAges: [2, 4],
      amount: 1_250.5,
      currency: 'EUR',
      paymentDueOn: '2027-06-20',
      tour: 'FAM, UAI',
      assignedManagerId: world.admin.manager.id,
    });
    expect(lead).toMatchObject({
      hotel: 'Другой отель',
      resort: 'Кемер',
      checkIn: '2027-07-01',
      nights: 10,
      adults: 3,
      childrenAges: [2, 4],
      amount: 1_250.5,
      currency: 'EUR',
      paymentDueOn: '2027-06-20',
      tour: 'FAM, UAI',
      assignedManager: { id: world.admin.manager.id },
    });
    const lines = lead.events.at(-1)?.comment ?? '';
    for (const line of [
      'Отель: Отель → Другой отель',
      'Направление: не задано → Кемер',
      'Заезд: не задан → 01.07.2027',
      'Ночей: не задано → 10',
      'Взрослых: не задано → 3',
      'Дети: не заданы → 2, 4',
      'Сумма: 1000 USD → 1250,5 EUR',
      'Срок оплаты: не задан → 20.06.2027',
      'Тур: не задан → FAM, UAI',
    ]) {
      expect(lines).toContain(line);
    }
    expect(lines).toMatch(/Менеджер: .+ → .+/);

    lead = await patch(id, { status: 'booked' });
    expect(lead.status).toBe('booked');
    lead = await patch(id, { status: 'in_progress', comment: 'Бронь снята' });
    expect(lead.status).toBe('in_progress');
    expect(lead.events.map((event) => [event.fromStatus, event.toStatus])).toContainEqual([
      'booked',
      'in_progress',
    ]);

    lead = await patch(id, { hotel: null, amount: null });
    expect(lead).toMatchObject({ hotel: '', amount: null });
  });

  it('a lead and a deal opened at the same moment for a customer without a deal meet in one deal, no 500', async () => {
    for (let round = 0; round < 3; round += 1) {
      const customerId = await customer();
      const [lead, opened] = await Promise.all([
        world.call('POST', '/leads', { body: { customerId, hotel: 'Гонка' } }),
        world.call('POST', '/deals', { body: { customerId } }),
      ]);
      expect(lead.statusCode).toBe(201);
      expect([201, 409]).toContain(opened.statusCode);
      const open = await world.db
        .select({ id: deals.id })
        .from(deals)
        .where(and(eq(deals.customerId, customerId), isNull(deals.closedAt)));
      expect(open).toHaveLength(1);
      expect(LeadCreatedSchema.parse(lead.json()).dealId).toBe(open[0]!.id);
    }
  });

  it('a lead of the AI takes a manager’s hotel and sum over its offer', async () => {
    const { leadIds, id: dealId } = await world.deal('lead', ['in_progress']);
    const before = await read(leadIds[0]!);
    expect(before.offer).not.toBeNull();
    const after = await patch(leadIds[0]!, { hotel: 'Как сказал клиент', amount: 999 });
    expect(after).toMatchObject({ hotel: 'Как сказал клиент', amount: 999 });
    expect(after.offer?.hotel).toBe(before.offer?.hotel);
    // The sum is written in the currency of the offer's prices: another one is refused, and the
    // sum cleared gives the offer's price back in its own currency.
    const other = before.currency === 'EUR' ? 'USD' : 'EUR';
    const refused = await world.call('PATCH', `/leads/${leadIds[0]!}`, {
      body: { amount: 1_400, currency: other },
    });
    expect(refused.statusCode).toBe(400);
    expect(refused.json()).toMatchObject({ code: LeadErrorCode.currencyFixed });
    expect(await read(leadIds[0]!)).toMatchObject({ amount: 999, currency: before.currency });
    expect(await patch(leadIds[0]!, { amount: 1_400 })).toMatchObject({
      amount: 1_400,
      currency: before.currency,
    });
    expect(await patch(leadIds[0]!, { amount: 999 })).toMatchObject({ amount: 999 });
    expect((await dealOf(dealId)).leads[0]).toMatchObject({
      hotel: 'Как сказал клиент',
      price: 999,
    });
  });

  it('refuses what is wrong, a closed deal, an owner who is not there, an inactive manager', async () => {
    const customerId = await customer();
    for (const body of [
      {},
      { customerId, dealId: customerId },
      { customerId, nights: 0 },
      { customerId, childrenAges: [18] },
      { customerId, currency: 'EUR' },
      { customerId, offerId: customerId },
      { customerId, checkIn: '1999-01-01' },
    ]) {
      expect((await world.call('POST', '/leads', { body })).statusCode).toBe(400);
    }
    const missing = await world.call('POST', '/leads', {
      body: { customerId: '01923d4e-0000-7000-8000-000000000000' },
    });
    expect(missing.statusCode).toBe(404);
    expect(world.codeOf(missing)).toBe(LeadErrorCode.ownerNotFound);

    const { id: closed } = await world.deal('lost');
    const onClosed = await world.call('POST', '/leads', { body: { dealId: closed } });
    expect(onClosed.statusCode).toBe(409);
    expect(world.codeOf(onClosed)).toBe(DealErrorCode.closed);

    const nobody = await world.call('POST', '/leads', {
      body: { customerId, assignedManagerId: '01923d4e-0000-7000-8000-000000000001' },
    });
    expect(nobody.statusCode).toBe(400);
    expect(world.codeOf(nobody)).toBe(LeadErrorCode.managerUnknown);
    expect(await world.db.select().from(deals).where(eq(deals.customerId, customerId))).toEqual([]);
  });

  it('the database keeps a lead without an offer a manager’s', async () => {
    const customerId = await customer();
    const { id } = await add({ customerId });
    await expect(
      world.db.update(leads).set({ source: 'ai' }).where(eq(leads.id, id)),
    ).rejects.toThrow();
  });
});
