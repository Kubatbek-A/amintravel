import {
  CustomerFollowUpsSchema,
  FollowUpBulkResponseSchema,
  FollowUpCountsSchema,
  FollowUpRowSchema,
  FollowUpsResponseSchema,
  followUpToday,
  shiftDay,
} from '@amin/contracts';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { conversations, customers, followUpEvents, followUps } from '../src/db/schema.js';
import { DealWorld } from './support/deal-world.js';

const TODAY = followUpToday();
const day = (days: number) => shiftDay(TODAY, days);
const MISSING = '019244c8-9f2e-7f1a-8a5b-6d6a5e2c7d99';

/*
 * The API of the follow-ups (stage 10, part 107): a manager adds one, the calendar reads them by
 * the day and the filters, the menu counts today's and the overdue, the card shows the open ones,
 * the done ones and the history; a manager changes, marks done, deletes one — their own customers'
 * and nobody's, an administrator everybody's — and many at once.
 */
describe('the API of the follow-ups', () => {
  let world: DealWorld;

  const call = (
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    url: string,
    options: { as?: (typeof world)['manager'] | null; body?: object } = {},
  ) => world.call(method, url, options);
  const list = async (query: string, as = world.admin) => {
    const response = await call('GET', `/follow-ups?${query}`, { as });
    expect(response.statusCode).toBe(200);
    return FollowUpsResponseSchema.parse(response.json());
  };
  const idsOf = async (query: string, as = world.admin) =>
    (await list(query, as)).rows.map((row) => row.id);
  const insert = async (customerId: string, values: Partial<typeof followUps.$inferInsert>) => {
    const [row] = await world.db
      .insert(followUps)
      .values({ customerId, dueOn: TODAY, reason: 'manager', author: 'manager', ...values })
      .returning({ id: followUps.id });
    return row!.id;
  };
  const ofCustomer = async (customerId: string, as = world.manager) => {
    const response = await call('GET', `/follow-ups/customers/${customerId}`, { as });
    expect(response.statusCode).toBe(200);
    return CustomerFollowUpsSchema.parse(response.json());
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

  it('adds a manager’s follow-up: the deal, the conversation, who writes, the history', async () => {
    const deal = await world.deal('offers_shown', [], { assignedManagerId: null });

    const response = await call('POST', '/follow-ups', {
      body: {
        customerId: deal.customerId,
        dueOn: day(1),
        dueTime: '15:00',
        reason: 'manager',
        note: '  Перезвонить после обеда ',
      },
    });

    expect(response.statusCode).toBe(201);
    const me = { id: world.manager.manager.id, name: world.manager.manager.name };
    expect(FollowUpRowSchema.parse(response.json())).toMatchObject({
      dueOn: day(1),
      dueTime: '15:00',
      reason: 'manager',
      approx: false,
      note: 'Перезвонить после обеда',
      author: 'manager',
      // Nobody held the customer: the manager who set it writes.
      holder: me,
      assignee: me,
      createdBy: me,
      doneAt: null,
      conversationId: deal.conversation.id,
      channel: 'whatsapp',
      deal: { id: deal.id, stage: 'offers_shown' },
      canChange: true,
      canDelete: true,
    });
    const card = await ofCustomer(deal.customerId);
    expect(card.open).toHaveLength(1);
    expect(card.history).toMatchObject([
      { kind: 'created', actor: 'manager', manager: me, reason: 'manager', dueOn: day(1) },
    ]);

    // A customer the administrator holds: the administrator writes, whoever set it.
    const held = await world.deal('discovery', [], { assignedManagerId: world.admin.manager.id });
    const other = await call('POST', '/follow-ups', {
      body: { customerId: held.customerId, dueOn: day(2), reason: 'thinking' },
    });
    expect(FollowUpRowSchema.parse(other.json())).toMatchObject({
      holder: { id: world.admin.manager.id },
      assignee: null,
      canChange: false,
      canDelete: false,
    });
  });

  it('refuses a past or too far day, an unknown manager, a customer erased, not one, missing', async () => {
    const deal = await world.deal('discovery');
    const add = (body: object) =>
      call('POST', '/follow-ups', {
        body: { customerId: deal.customerId, dueOn: day(1), reason: 'manager', ...body },
      });

    for (const [body, status, code] of [
      [{ dueOn: day(-1) }, 400, 'FOLLOW_UP_BAD_DAY'],
      [{ dueOn: day(731) }, 400, 'FOLLOW_UP_BAD_DAY'],
      [{ assigneeId: MISSING }, 400, 'FOLLOW_UP_MANAGER_UNKNOWN'],
      [{ customerId: MISSING }, 404, 'FOLLOW_UP_CUSTOMER_NOT_FOUND'],
    ] as const) {
      const response = await add(body);
      expect(response.statusCode).toBe(status);
      expect(world.codeOf(response)).toBe(code);
    }
    await world.db
      .update(customers)
      .set({ notCustomer: 'spam', notCustomerAt: new Date() })
      .where(eq(customers.id, deal.customerId));
    expect(world.codeOf(await add({}))).toBe('FOLLOW_UP_NOT_CUSTOMER');
    await world.db
      .update(customers)
      .set({ notCustomer: null, notCustomerAt: null, erasedAt: new Date() })
      .where(eq(customers.id, deal.customerId));
    expect(world.codeOf(await add({}))).toBe('FOLLOW_UP_CUSTOMER_ERASED');
    expect((await call('GET', '/follow-ups', { as: null })).statusCode).toBe(401);
  });

  describe('the calendar', () => {
    let today: string;
    let overdue: string;
    let later: string;
    let done: string;

    beforeEach(async () => {
      // Today: the bot's «Думает», nobody holds the customer, a deal to Turkey.
      const thinking = await world.deal('offers_shown', [], {
        assignedManagerId: null,
        destination: 'Турция, Анталья',
      });
      await world.db
        .update(conversations)
        .set({ lastCustomerMessageAt: new Date('2026-12-01T10:00:00Z') })
        .where(eq(conversations.id, thinking.conversation.id));
      today = await insert(thinking.customerId, {
        reason: 'thinking',
        author: 'bot',
        dealId: thinking.id,
      });
      // Yesterday, overdue: the manager's customer promised to write; a lead of a hotel.
      const promised = await world.deal('lead', ['new'], {
        assignedManagerId: world.manager.manager.id,
        destination: 'ОАЭ',
      });
      overdue = await insert(promised.customerId, { dueOn: day(-1), reason: 'will_write' });
      // In three days, at 10:00: the administrator's customer, Instagram.
      const instagram = await world.fixtures.conversation({ channel: 'instagram', name: 'Инста' });
      await world.holder(instagram.customerId, world.admin.manager.id);
      later = await insert(instagram.customerId, { dueOn: day(3), dueTime: '10:00' });
      // Done yesterday.
      const quiet = await world.deal('discovery', [], { assignedManagerId: null });
      done = await insert(quiet.customerId, {
        dueOn: day(-2),
        doneAt: new Date(Date.now() - 86_400_000),
        outcome: 'answered',
      });
      // Out of the calendar: a customer in the archive, a follow-up of a deal since closed.
      const archived = await world.deal('discovery');
      await world.db
        .update(customers)
        .set({ archivedAt: new Date() })
        .where(eq(customers.id, archived.customerId));
      await insert(archived.customerId, {});
      const lost = await world.deal('lost');
      await insert(lost.customerId, { dealId: lost.id });
    });

    it('reads today, the overdue, a week, the done ones', async () => {
      expect(await idsOf(`scope=all&from=${TODAY}&to=${TODAY}`)).toEqual([today]);
      expect(await idsOf('scope=all&overdue=1')).toEqual([overdue]);
      expect(await idsOf(`scope=all&from=${day(-1)}&to=${day(6)}`)).toEqual([
        overdue,
        today,
        later,
      ]);
      expect(await idsOf(`scope=all&status=done&from=${day(-3)}&to=${TODAY}`)).toEqual([done]);
      const page = await list(`scope=all&from=${day(-1)}&to=${day(6)}&limit=1`);
      expect(page.rows).toHaveLength(1);
      expect(page.more).toBe(true);
      expect(page.today).toBe(TODAY);
      // Stage 10, part 109: a week or a month of the grid reads up to 2 000 rows.
      expect((await list(`scope=all&from=${day(-1)}&to=${day(6)}&limit=2000`)).rows).toHaveLength(
        3,
      );
      expect((await call('GET', '/follow-ups?scope=all&limit=2001')).statusCode).toBe(400);
    });

    it('filters by the manager, the reason, the channel, the stage, the place, the scope', async () => {
      const week = `from=${day(-1)}&to=${day(6)}`;
      expect(await idsOf(`scope=all&${week}&reason=will_write`)).toEqual([overdue]);
      expect(await idsOf(`scope=all&${week}&channel=instagram`)).toEqual([later]);
      expect(await idsOf(`scope=all&${week}&stage=lead`)).toEqual([overdue]);
      expect(await idsOf(`scope=all&${week}&destination=${encodeURIComponent('Турц')}`)).toEqual([
        today,
      ]);
      expect(await idsOf(`scope=all&${week}&manager=none`)).toEqual([today]);
      expect(await idsOf(`scope=all&${week}&manager=${world.manager.manager.id}`)).toEqual([
        overdue,
      ]);
      // A manager's own and nobody's.
      expect(await idsOf(week, world.manager)).toEqual([overdue, today]);
    });

    it('shows what the customer was offered and since when they are silent', async () => {
      const rows = (await list(`scope=all&from=${day(-1)}&to=${TODAY}`)).rows;
      expect(rows.find((row) => row.id === overdue)?.offer).toMatchObject({
        source: 'lead',
        hotel: 'Hotel 1',
        price: 1_000,
        currency: 'USD',
      });
      const thinking = rows.find((row) => row.id === today);
      expect(thinking?.offer).toBeNull();
      expect(thinking?.lastCustomerMessageAt).toBe('2026-12-01T10:00:00.000Z');
      expect(thinking?.deal?.destination).toBe('Турция, Анталья');
    });

    it('counts today and the overdue of the scope', async () => {
      const counts = async (scope: string, as = world.admin) => {
        const response = await call('GET', `/follow-ups/counts?scope=${scope}`, { as });
        return FollowUpCountsSchema.parse(response.json());
      };
      expect(await counts('all')).toEqual({ today: 1, overdue: 1 });
      expect(await counts('mine_or_none', world.manager)).toEqual({ today: 1, overdue: 1 });
      expect(await counts('mine_or_none', world.admin)).toEqual({ today: 1, overdue: 0 });
    });

    it('changes the day, the time and the words: the bot’s becomes a manager’s', async () => {
      const response = await call('PATCH', `/follow-ups/${today}`, {
        body: { dueOn: day(2), dueTime: '10:30', note: 'Спросить про отель' },
      });

      expect(response.statusCode).toBe(200);
      expect(FollowUpRowSchema.parse(response.json())).toMatchObject({
        dueOn: day(2),
        dueTime: '10:30',
        note: 'Спросить про отель',
        author: 'manager',
        approx: false,
      });
      const events = await world.db
        .select()
        .from(followUpEvents)
        .where(eq(followUpEvents.followUpId, today));
      expect(events).toMatchObject([
        { kind: 'changed', actor: 'manager', dueOn: day(2), fromDueOn: TODAY },
      ]);
      // The same again: nothing changes, nothing is written.
      await call('PATCH', `/follow-ups/${today}`, { body: { dueOn: day(2) } });
      expect(
        await world.db.select().from(followUpEvents).where(eq(followUpEvents.followUpId, today)),
      ).toHaveLength(1);
      const past = await call('PATCH', `/follow-ups/${today}`, { body: { dueOn: day(-1) } });
      expect(world.codeOf(past)).toBe('FOLLOW_UP_BAD_DAY');
    });

    it('marks one done with its outcome; a done one is not changed', async () => {
      const response = await call('POST', `/follow-ups/${overdue}/done`, {
        body: { outcome: 'wrote' },
      });

      expect(response.statusCode).toBe(200);
      expect(FollowUpRowSchema.parse(response.json())).toMatchObject({
        outcome: 'wrote',
        doneBy: { id: world.manager.manager.id },
      });
      expect(await idsOf('scope=all&overdue=1')).toEqual([]);
      const again = await call('PATCH', `/follow-ups/${overdue}`, { body: { dueOn: day(1) } });
      expect(again.statusCode).toBe(409);
      expect(world.codeOf(again)).toBe('FOLLOW_UP_DONE');
      expect((await call('POST', `/follow-ups/${overdue}/done`, { body: {} })).statusCode).toBe(
        200,
      );
    });

    it('lets a manager change their own and nobody’s, an administrator everybody’s', async () => {
      for (const [method, url, body] of [
        ['PATCH', `/follow-ups/${later}`, { note: 'x' }],
        ['POST', `/follow-ups/${later}/done`, {}],
        ['DELETE', `/follow-ups/${later}`, undefined],
      ] as const) {
        const response = await call(method, url, body === undefined ? {} : { body });
        expect(response.statusCode).toBe(403);
        expect(world.codeOf(response)).toBe('FOLLOW_UP_FORBIDDEN');
      }
      expect(
        (await call('PATCH', `/follow-ups/${later}`, { as: world.admin, body: { note: 'x' } }))
          .statusCode,
      ).toBe(200);
    });

    it('deletes the bot’s and one’s own; the history keeps the entry', async () => {
      const response = await call('DELETE', `/follow-ups/${today}`);

      expect(response.statusCode).toBe(204);
      const [customer] = await world.db
        .select({ id: followUpEvents.customerId })
        .from(followUpEvents)
        .where(eq(followUpEvents.kind, 'deleted'));
      const card = await ofCustomer(customer!.id);
      expect(card.open).toEqual([]);
      expect(card.history).toMatchObject([
        { kind: 'deleted', followUpId: null, manager: { id: world.manager.manager.id } },
      ]);
      // An administrator's follow-up of nobody's customer: changed by a manager, not deleted.
      const admins = await world.deal('discovery', [], { assignedManagerId: null });
      const made = FollowUpRowSchema.parse(
        (
          await call('POST', '/follow-ups', {
            as: world.admin,
            body: {
              customerId: admins.customerId,
              dueOn: day(1),
              reason: 'manager',
              assigneeId: null,
            },
          })
        ).json(),
      );
      expect(made).toMatchObject({ holder: null, canChange: true, canDelete: true });
      expect((await call('DELETE', `/follow-ups/${made.id}`)).statusCode).toBe(403);
      expect((await call('DELETE', `/follow-ups/${made.id}`, { as: world.admin })).statusCode).toBe(
        204,
      );
    });

    it('moves, marks done and assigns many at once; another’s are left', async () => {
      const bulk = async (body: object, as = world.manager) =>
        FollowUpBulkResponseSchema.parse(
          (await call('POST', '/follow-ups/bulk', { as, body })).json(),
        );

      expect(
        await bulk({ ids: [today, overdue, later], action: { kind: 'shift', days: 1 } }),
      ).toEqual({ changed: 2, skipped: 1 });
      // One day: by the time each was set.
      expect(await idsOf(`scope=all&from=${day(1)}&to=${day(1)}`)).toEqual([today, overdue]);
      expect(
        await bulk({ ids: [today, overdue, later, MISSING], action: { kind: 'done' } }),
      ).toEqual({ changed: 2, skipped: 2 });
      // A done one is not changed by a move.
      expect(await bulk({ ids: [today], action: { kind: 'shift', days: 1 } })).toEqual({
        changed: 0,
        skipped: 1,
      });
      expect(
        await bulk(
          { ids: [later], action: { kind: 'assign', assigneeId: world.manager.manager.id } },
          world.admin,
        ),
      ).toEqual({ changed: 1, skipped: 0 });
      expect(await idsOf(`from=${day(3)}&to=${day(3)}`, world.manager)).toEqual([later]);
      expect(await bulk({ ids: [later], action: { kind: 'move', dueOn: day(10) } })).toEqual({
        changed: 1,
        skipped: 0,
      });
    });
  });
});
