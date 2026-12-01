import { DealCardSchema, TodayResponseSchema } from '@amin/contracts';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { DealWorld } from './support/deal-world.js';

/** The day in Bishkek, `days` from today. */
const bishkekDay = (days = 0) =>
  new Date(Date.now() + 6 * 3_600_000 + days * 86_400_000).toISOString().slice(0, 10);

/** A reminder on a deal and «Сегодня» (stage 10, part 46; task 3, item 7). */
describe('a reminder on a deal', () => {
  let world: DealWorld;

  const remind = async (id: string, reminder: object | null) => {
    const response = await world.call('PATCH', `/deals/${id}`, { body: { reminder } });
    expect(response.statusCode).toBe(200);
    return DealCardSchema.parse(response.json());
  };
  const today = async () =>
    TodayResponseSchema.parse((await world.call('GET', '/today?scope=all')).json());
  /** Whether the queue says the reminder of the deal (as its own case or on another). */
  const reminded = async (dealId: string) => {
    const item = (await today()).items.find((entry) => entry.dealId === dealId);
    return item !== undefined && (item.kind === 'reminder' || item.reminder !== null);
  };

  beforeAll(async () => {
    world = await DealWorld.create(inject('adminUrl'));
  }, 60_000);

  afterAll(async () => {
    await world.close();
  });

  it('is in «Сегодня» from its day, with its text, and goes when cleared', async () => {
    const deal = await world.deal('discovery');
    const card = await remind(deal.id, { on: bishkekDay(), text: 'Перезвонить после 15:00' });
    expect(card.reminder).toEqual({ on: bishkekDay(), text: 'Перезвонить после 15:00' });
    expect(card.events.at(-1)?.kind).toBe('details');

    const item = (await today()).items.find((entry) => entry.dealId === deal.id);
    // Its own case, unless the customer waits for an answer (a case of a higher priority).
    expect(['reminder', 'customer_waiting']).toContain(item?.kind);
    expect(item?.reminder).toEqual({ on: bishkekDay(), text: 'Перезвонить после 15:00' });

    expect((await remind(deal.id, null)).reminder).toBeNull();
    expect(await reminded(deal.id)).toBe(false);
  });

  it('a reminder of a later day waits for it', async () => {
    const deal = await world.deal('discovery');
    await remind(deal.id, { on: bishkekDay(2), text: 'Позже' });
    expect(await reminded(deal.id)).toBe(false);
  });

  it('an overdue reminder stays, and a closed deal has none in the queue', async () => {
    const deal = await world.deal('lead');
    await remind(deal.id, { on: bishkekDay(-3), text: 'Просрочено' });
    expect(await reminded(deal.id)).toBe(true);
    const lost = await world.call('POST', `/deals/${deal.id}/lose`, {
      body: { reason: 'silent' },
    });
    expect(lost.statusCode).toBe(200);
    expect(await reminded(deal.id)).toBe(false);
  });

  it('shows on the case of its deal of another kind too', async () => {
    const deal = await world.deal('booked', [], { paymentDueOn: '2020-01-01' });
    await remind(deal.id, { on: bishkekDay(), text: 'Напомнить об оплате' });
    const item = (await today()).items.find((entry) => entry.dealId === deal.id);
    expect(item?.reminder).toEqual({ on: bishkekDay(), text: 'Напомнить об оплате' });
  });

  it.each([
    [{ on: bishkekDay() }],
    [{ on: bishkekDay(), text: '' }],
    [{ on: 'завтра', text: 'Перезвонить' }],
    [{ on: bishkekDay(), text: 'x'.repeat(201) }],
  ])('refuses %j', async (reminder) => {
    const deal = await world.deal('discovery');
    const response = await world.call('PATCH', `/deals/${deal.id}`, { body: { reminder } });
    expect(response.statusCode).toBe(400);
  });
});
