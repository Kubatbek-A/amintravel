import { FOLLOW_UP_SILENT_DAYS, followUpToday } from '@amin/contracts';
import { asc, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { conversations, customers, followUpEvents, followUps, messages } from '../src/db/schema.js';
import { FollowUpSweep } from '../src/follow-ups/follow-up-sweep.js';
import { DealWorld } from './support/deal-world.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const ago = (ms: number) => new Date(Date.now() - ms);

/*
 * The follow-ups the code keeps (stage 10, part 107), a step of `deal.sweep`: the bot's end when
 * the customer writes after them — «Думает» and «Обещал написать» later than 30 minutes after they
 * were set, «Молчит» at once; a manager's stay. Those of a deal that closed end with it. «Молчит»
 * comes three days after the last reply of an open deal with offers that the customer did not
 * answer, when the customer has no open follow-up — once for that reply.
 */
describe('the follow-ups the code keeps', () => {
  let world: DealWorld;
  let sweep: FollowUpSweep;

  const insert = async (customerId: string, values: Partial<typeof followUps.$inferInsert>) => {
    const [row] = await world.db
      .insert(followUps)
      .values({ customerId, dueOn: followUpToday(), reason: 'thinking', author: 'bot', ...values })
      .returning({ id: followUps.id });
    return row!.id;
  };
  const rowOf = async (id: string) => {
    const [row] = await world.db.select().from(followUps).where(eq(followUps.id, id));
    return row!;
  };
  const wrote = (conversationId: string, at: Date) =>
    world.db
      .update(conversations)
      .set({ lastCustomerMessageAt: at, lastMessageAt: at })
      .where(eq(conversations.id, conversationId));
  const say = (
    conversationId: string,
    author: 'customer' | 'ai' | 'manager',
    occurredAt: Date,
    status: 'received' | 'sent' | 'failed' = author === 'customer' ? 'received' : 'sent',
  ) =>
    world.db.insert(messages).values({
      conversationId,
      channel: 'whatsapp',
      direction: author === 'customer' ? 'in' : 'out',
      author,
      type: 'text',
      text: 'x',
      occurredAt,
      status,
    });
  /** A deal with offers: the customer wrote `asked` ago, the reply went `replied` ago. */
  const offered = async (
    asked: number,
    replied: number,
    stage: 'offers_shown' | 'discovery' = 'offers_shown',
  ) => {
    const deal = await world.deal(stage);
    await say(deal.conversation.id, 'customer', ago(asked));
    await say(deal.conversation.id, 'ai', ago(replied));
    await wrote(deal.conversation.id, ago(asked));
    return deal;
  };
  const silentOf = (customerId: string) =>
    world.db
      .select()
      .from(followUps)
      .where(eq(followUps.customerId, customerId))
      .orderBy(asc(followUps.id));

  beforeAll(async () => {
    world = await DealWorld.create(inject('adminUrl'));
    sweep = new FollowUpSweep(world.db);
  }, 60_000);

  afterAll(async () => {
    await world.close();
  });

  beforeEach(async () => {
    await world.pool.query('TRUNCATE customers CASCADE');
  });

  it('ends the bot’s when the customer writes after them; a manager’s stay', async () => {
    const answered = await world.deal('offers_shown');
    const answeredId = await insert(answered.customerId, { updatedAt: ago(2 * HOUR) });
    await wrote(answered.conversation.id, ago(HOUR));
    const before = await world.deal('offers_shown');
    const beforeId = await insert(before.customerId, { updatedAt: ago(2 * HOUR) });
    await wrote(before.conversation.id, ago(3 * HOUR));
    // «Подумаю … спасибо»: the second word right after the follow-up does not end it.
    const thanks = await world.deal('offers_shown');
    const thanksId = await insert(thanks.customerId, { updatedAt: ago(20 * MINUTE) });
    await wrote(thanks.conversation.id, ago(5 * MINUTE));
    const silent = await world.deal('offers_shown');
    const silentId = await insert(silent.customerId, {
      reason: 'silent',
      updatedAt: ago(10 * MINUTE),
    });
    await wrote(silent.conversation.id, ago(5 * MINUTE));
    const managers = await world.deal('offers_shown');
    const managersId = await insert(managers.customerId, {
      reason: 'manager',
      author: 'manager',
      updatedAt: ago(2 * HOUR),
    });
    await wrote(managers.conversation.id, ago(HOUR));

    expect(await sweep.run()).toMatchObject({ answered: 2 });

    expect(await rowOf(answeredId)).toMatchObject({ outcome: 'customer_wrote', doneBy: null });
    expect(await rowOf(silentId)).toMatchObject({ outcome: 'customer_wrote' });
    for (const id of [beforeId, thanksId, managersId]) {
      expect((await rowOf(id)).doneAt).toBeNull();
    }
    const events = await world.db
      .select()
      .from(followUpEvents)
      .where(eq(followUpEvents.followUpId, answeredId));
    expect(events).toMatchObject([
      { kind: 'done', actor: 'system', outcome: 'customer_wrote', reason: 'thinking' },
    ]);
    expect(await sweep.run()).toMatchObject({ answered: 0 });
  });

  it('ends the follow-ups of a deal that closed, by its close', async () => {
    const lost = await world.deal('lost');
    const id = await insert(lost.customerId, {
      dealId: lost.id,
      reason: 'manager',
      author: 'manager',
    });

    expect(await sweep.run()).toMatchObject({ closed: 1 });

    const row = await rowOf(id);
    expect(row).toMatchObject({ outcome: 'deal_closed' });
    expect(row.doneAt?.getTime()).toBe((await world.row(lost.id)).closedAt?.getTime());
  });

  it('sets «Молчит» three days after an unanswered offer, once for that reply', async () => {
    const deal = await offered(
      (FOLLOW_UP_SILENT_DAYS + 2) * DAY,
      (FOLLOW_UP_SILENT_DAYS + 1) * DAY,
    );
    // Not yet: two days; the customer answered; no offers yet; a reply that did not go.
    const early = await offered(3 * DAY, 2 * DAY);
    const answered = await offered(3 * DAY, 4 * DAY);
    await say(answered.conversation.id, 'customer', ago(DAY));
    await wrote(answered.conversation.id, ago(DAY));
    const asking = await offered(5 * DAY, 4 * DAY, 'discovery');
    const failed = await world.deal('offers_shown');
    await say(failed.conversation.id, 'customer', ago(5 * DAY));
    await say(failed.conversation.id, 'manager', ago(4 * DAY), 'failed');
    await wrote(failed.conversation.id, ago(5 * DAY));
    // A follow-up open already; a contact «Не клиент».
    const planned = await offered(5 * DAY, 4 * DAY);
    await insert(planned.customerId, { reason: 'manager', author: 'manager', dueOn: '2030-01-01' });
    const marked = await offered(5 * DAY, 4 * DAY);
    await world.db
      .update(customers)
      .set({ notCustomer: 'spam', notCustomerAt: new Date() })
      .where(eq(customers.id, marked.customerId));

    expect(await sweep.run()).toMatchObject({ silent: 1 });

    const [silent] = await silentOf(deal.customerId);
    expect(silent).toMatchObject({
      reason: 'silent',
      author: 'bot',
      dealId: deal.id,
      dueOn: followUpToday(),
      doneAt: null,
      note: null,
    });
    for (const other of [early, answered, asking, failed, marked]) {
      expect(await silentOf(other.customerId)).toEqual([]);
    }
    expect(await silentOf(planned.customerId)).toHaveLength(1);
    const events = await world.db
      .select()
      .from(followUpEvents)
      .where(eq(followUpEvents.followUpId, silent!.id));
    expect(events).toMatchObject([{ kind: 'created', actor: 'system', reason: 'silent' }]);

    // Once for that reply: again — nothing; done by a manager — nothing either.
    expect(await sweep.run()).toMatchObject({ silent: 0 });
    await world.db
      .update(followUps)
      .set({ doneAt: new Date(), outcome: 'wrote' })
      .where(eq(followUps.id, silent!.id));
    expect(await sweep.run()).toMatchObject({ silent: 0 });
    expect(await silentOf(deal.customerId)).toHaveLength(1);

    // Deleted by a manager — not again for that reply either.
    expect(
      (await world.call('DELETE', `/follow-ups/${silent!.id}`, { as: world.admin })).statusCode,
    ).toBe(204);
    expect(await sweep.run()).toMatchObject({ silent: 0 });
  });

  it('does not set «Молчит» again when a manager changed it to their own and closed it', async () => {
    const deal = await offered(
      (FOLLOW_UP_SILENT_DAYS + 2) * DAY,
      (FOLLOW_UP_SILENT_DAYS + 1) * DAY,
    );
    expect(await sweep.run()).toMatchObject({ silent: 1 });
    const [silent] = await silentOf(deal.customerId);
    await world.db
      .update(followUps)
      .set({ reason: 'manager', author: 'manager', doneAt: new Date(), outcome: 'done' })
      .where(eq(followUps.id, silent!.id));
    expect(await sweep.run()).toMatchObject({ silent: 0 });
  });
});
