import { followUpToday, shiftDay } from '@amin/contracts';
import { asc, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { customers, followUpEvents, followUps } from '../src/db/schema.js';
import { setBotFollowUp } from '../src/follow-ups/bot-follow-ups.js';
import { DealWorld } from './support/deal-world.js';

const TODAY = followUpToday();
const day = (days: number) => shiftDay(TODAY, days);

/*
 * The follow-up the bot sets (stage 10, part 107): on the customer of the conversation, with their
 * open deal; one open of the bot's for a customer — a new one takes its place; a manager's stays
 * beside it. A customer erased or «Не клиент» gets none.
 */
describe('the follow-up the bot sets', () => {
  let world: DealWorld;

  const of = (customerId: string) =>
    world.db
      .select()
      .from(followUps)
      .where(eq(followUps.customerId, customerId))
      .orderBy(asc(followUps.id));

  beforeAll(async () => {
    world = await DealWorld.create(inject('adminUrl'));
  }, 60_000);

  afterAll(async () => {
    await world.close();
  });

  beforeEach(async () => {
    await world.pool.query('TRUNCATE customers CASCADE');
  });

  it('sets one on the customer and their open deal, and changes it the next time', async () => {
    const deal = await world.deal('offers_shown');

    expect(
      await setBotFollowUp(world.db, deal.conversation.id, {
        reason: 'thinking',
        dueOn: day(2),
        approx: false,
        note: 'Думает над Rixos',
      }),
    ).toBe('set');
    expect(
      await setBotFollowUp(world.db, deal.conversation.id, {
        reason: 'will_write',
        dueOn: day(10),
        approx: true,
        note: null,
      }),
    ).toBe('changed');

    const rows = await of(deal.customerId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      dealId: deal.id,
      reason: 'will_write',
      dueOn: day(10),
      approx: true,
      // No new words: the words of before stay.
      note: 'Думает над Rixos',
      author: 'bot',
      createdBy: null,
      assigneeId: null,
    });
    const events = await world.db
      .select()
      .from(followUpEvents)
      .where(eq(followUpEvents.followUpId, rows[0]!.id))
      .orderBy(asc(followUpEvents.id));
    expect(events).toMatchObject([
      { kind: 'created', actor: 'bot', reason: 'thinking', dueOn: day(2) },
      { kind: 'changed', actor: 'bot', reason: 'will_write', dueOn: day(10), fromDueOn: day(2) },
    ]);
  });

  it('leaves a manager’s beside it, and replaces the bot’s «Молчит»', async () => {
    const deal = await world.deal('offers_shown');
    await world.db.insert(followUps).values([
      { customerId: deal.customerId, dueOn: day(5), reason: 'manager', author: 'manager' },
      { customerId: deal.customerId, dueOn: TODAY, reason: 'silent', author: 'bot' },
    ]);

    await setBotFollowUp(world.db, deal.conversation.id, {
      reason: 'thinking',
      dueOn: day(2),
      approx: false,
      note: null,
    });

    expect((await of(deal.customerId)).map((row) => [row.reason, row.author])).toEqual([
      ['manager', 'manager'],
      ['thinking', 'bot'],
    ]);
  });

  it('sets none for a customer erased or «Не клиент»', async () => {
    const deal = await world.deal('offers_shown');
    await world.db
      .update(customers)
      .set({ notCustomer: 'partner', notCustomerAt: new Date() })
      .where(eq(customers.id, deal.customerId));

    expect(
      await setBotFollowUp(world.db, deal.conversation.id, {
        reason: 'thinking',
        dueOn: day(2),
        approx: false,
        note: null,
      }),
    ).toBe('none');
    expect(await of(deal.customerId)).toEqual([]);
  });
});
