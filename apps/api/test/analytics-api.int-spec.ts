import {
  type AnalyticsItemsResponse,
  AnalyticsItemsResponseSchema,
  type AnalyticsOverview,
  AnalyticsOverviewSchema,
  type DealStage,
  type SearchQuery,
} from '@amin/contracts';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { noteText } from '../src/conversations/system-notes.js';
import {
  conversations,
  customers,
  dealEvents,
  deals,
  leads,
  messages,
  searches,
  suppliers,
} from '../src/db/schema.js';
import type { SignedInManager } from './support/auth.js';
import { DealWorld } from './support/deal-world.js';

const HOUR = 3_600_000;
const at = (iso: string) => new Date(iso);

/** November 2026 in Bishkek against October: 1 November begins at 31 October 18:00 UTC. */
const RANGE = 'from=2026-11-01&to=2026-11-30&compareFrom=2026-10-01&compareTo=2026-10-31';
const NOVEMBER = 'from=2026-11-01&to=2026-11-30';

const QUERY: SearchQuery = {
  departure: 'Бишкек',
  country: 'Турция',
  resorts: [],
  checkIn: { from: '2027-01-10', to: '2027-01-17' },
  nights: { from: 7, to: 7 },
  adults: 2,
  childrenAges: [],
  meals: [],
  stars: [],
};

type Channel = 'whatsapp' | 'instagram';

interface Person {
  id: string;
  conversationId: string | null;
  channel: Channel | null;
}

describe('GET /analytics', () => {
  let world: DealWorld;
  let overview: AnalyticsOverview;
  const names = new Map<string, string>();
  const ids: Record<string, Person> = {};
  const dealIds: Record<string, string> = {};

  const get = (url: string, as?: SignedInManager | null) =>
    world.call('GET', url, { as: as === undefined ? world.admin : as });
  const items = async (query: string): Promise<AnalyticsItemsResponse> => {
    const response = await get(`/analytics/items?${query}`);
    expect(response.statusCode).toBe(200);
    return AnalyticsItemsResponseSchema.parse(response.json());
  };
  const namesOf = (list: AnalyticsItemsResponse) =>
    list.items.map((item) => names.get(item.customer.id));

  /** A customer added at `created`, with a conversation of `channel` (none — added by hand). */
  const person = async (
    key: string,
    created: string,
    channel: Channel | null,
    values: Partial<typeof customers.$inferInsert> = {},
  ): Promise<Person> => {
    const [row] = await world.db
      .insert(customers)
      .values({ name: `Клиент ${key}`, createdAt: at(created), ...values })
      .returning({ id: customers.id });
    names.set(row!.id, key);
    let conversationId: string | null = null;
    if (channel !== null) {
      const [conversation] = await world.db
        .insert(conversations)
        .values({ customerId: row!.id, channel, mode: 'ai', createdAt: at(created) })
        .returning({ id: conversations.id });
      conversationId = conversation!.id;
    }
    ids[key] = { id: row!.id, conversationId, channel };
    return ids[key];
  };

  /**
   * A deal of the customer begun at `created`, its stages at their times; `migrated` — carried over
   * by the CRM's migration at that stage.
   */
  const deal = async (
    key: string,
    of: Person,
    created: string,
    stage: DealStage,
    moves: readonly [DealStage, string][],
    values: Partial<typeof deals.$inferInsert> = {},
    migrated: DealStage | null = null,
  ) => {
    const [row] = await world.db
      .insert(deals)
      .values({
        customerId: of.id,
        conversationId: of.conversationId,
        stage,
        factsSince: at(created),
        stageChangedAt: at(created),
        touchedAt: at(created),
        createdAt: at(created),
        ...values,
      })
      .returning({ id: deals.id });
    dealIds[key] = row!.id;
    await world.db.insert(dealEvents).values([
      {
        dealId: row!.id,
        at: at(created),
        kind: 'created',
        actor: 'auto',
        toStage: migrated ?? 'new_contact',
        fact: migrated === null ? 'customer_message' : 'migration',
      },
      ...moves.map(([to, time]) => ({
        dealId: row!.id,
        at: at(time),
        kind: to === 'lost' ? ('lost' as const) : ('stage' as const),
        actor: 'manager' as const,
        toStage: to,
      })),
    ]);
    return row!.id;
  };

  const lead = async (
    of: Person,
    created: string,
    source: 'ai' | 'manager' | 'excursion',
    dealId: string | null,
  ) => {
    const [supplier] = await world.db.select({ id: suppliers.id }).from(suppliers).limit(1);
    const offerId =
      source === 'ai' ? (await world.fixtures.offers(supplier!.id, 1))[0]! : undefined;
    await world.db.insert(leads).values({
      conversationId: of.conversationId,
      customerId: of.id,
      offerId,
      source,
      priceAtSearch: 1_000,
      recheckStatus: 'unconfirmed',
      currency: 'USD',
      customerName: 'Клиент',
      dealId,
      createdAt: at(created),
      ...(source === 'excursion' ? { hotelName: 'Тур по Турции', checkIn: '2027-01-10' } : {}),
    });
  };

  /** A message of the conversation of the customer. */
  const say = async (
    of: Person,
    author: 'customer' | 'ai' | 'manager' | 'system',
    time: string,
    values: Partial<typeof messages.$inferInsert> = {},
  ) => {
    await world.db.insert(messages).values({
      conversationId: of.conversationId!,
      channel: of.channel!,
      direction: author === 'customer' ? 'in' : 'out',
      author,
      type: 'text',
      text: 'x',
      occurredAt: at(time),
      status: author === 'customer' || author === 'system' ? 'received' : 'sent',
      ...values,
    });
  };

  const search = async (
    of: Person | null,
    country: string,
    found: number,
    time: string,
    partial = false,
  ) => {
    await world.db.insert(searches).values({
      conversationId: of?.conversationId ?? null,
      query: { ...QUERY, country },
      queryHash: `analytics-${country}-${time}`,
      partial,
      resultCount: found,
      supplierResults: [],
      durationMs: 10,
      createdAt: at(time),
    });
  };

  beforeAll(async () => {
    world = await DealWorld.create(inject('adminUrl'));
    const manager = world.manager.manager.id;
    const admin = world.admin.manager.id;

    // A: November's first hours, WhatsApp, the manager's — the whole way to the payment.
    const a = await person('A', '2026-11-01T00:00:00Z', 'whatsapp', { managerId: manager });
    const aDeal = await deal(
      'A',
      a,
      '2026-11-01T00:00:00Z',
      'paid',
      [
        ['discovery', '2026-11-01T00:01:00Z'],
        ['offers_shown', '2026-11-01T01:00:00Z'],
        ['tour_chosen', '2026-11-01T02:00:00Z'],
        ['lead', '2026-11-02T00:00:00Z'],
        ['booked', '2026-11-03T00:00:00Z'],
        ['paid', '2026-11-10T00:00:00Z'],
      ],
      { amount: 1_500, currency: 'USD', destination: 'Турция', tripFrom: '2027-01-10' },
    );
    await lead(a, '2026-11-02T00:00:00Z', 'ai', aDeal);
    await say(a, 'customer', '2026-11-01T00:00:00Z');
    await say(a, 'customer', '2026-11-01T00:00:30Z');
    await say(a, 'ai', '2026-11-01T00:01:00Z');
    await say(a, 'customer', '2026-11-02T10:00:00Z');
    await say(a, 'ai', '2026-11-02T10:00:20Z', { status: 'failed' });
    await say(a, 'ai', '2026-11-02T10:02:00Z', { status: 'delivered' });
    await say(a, 'system', '2026-11-02T10:03:00Z', {
      text: noteText({ reason: 'asked', topic: 'customer_asked', summary: 'x' }, null),
    });
    await say(a, 'customer', '2026-11-02T10:05:00Z');
    await say(a, 'manager', '2026-11-02T10:15:00Z', { managerId: manager, status: 'read' });
    await say(a, 'customer', '2026-11-03T09:00:00Z');
    // From the phone: the managers' answer without a name.
    await say(a, 'manager', '2026-11-03T09:30:00Z');
    await search(a, 'Турция', 0, '2026-11-02T09:00:00Z');
    await search(a, 'Турция', 12, '2026-11-03T08:00:00Z');

    // B: the last hour of November, Instagram, nobody's; an excursion lead of the bot.
    const b = await person('B', '2026-11-30T17:00:00Z', 'instagram');
    const bDeal = await deal('B', b, '2026-11-30T17:00:00Z', 'discovery', [
      ['discovery', '2026-11-30T18:00:29Z'],
    ]);
    await lead(b, '2026-11-30T17:30:00Z', 'excursion', bDeal);
    await say(b, 'system', '2026-11-30T17:31:00Z', {
      text: noteText({ reason: 'lead', leadId: bDeal }, null),
    });
    await say(b, 'customer', '2026-11-30T17:59:59Z');
    // The answer after the end of the period answers a wait begun in it.
    await say(b, 'ai', '2026-11-30T18:00:29Z');
    await search(b, 'Египет', 0, '2026-11-30T17:10:00Z');

    // C: the last second of 31 October in Bishkek, the administrator's; booked at the first second
    // of November, paid at the first second of December.
    const c = await person('C', '2026-10-31T17:59:59Z', 'whatsapp', { managerId: admin });
    await deal(
      'C',
      c,
      '2026-10-31T17:59:59Z',
      'paid',
      [
        ['booked', '2026-10-31T18:00:00Z'],
        ['paid', '2026-11-30T18:00:00Z'],
      ],
      { amount: 2_000, currency: 'EUR', destination: 'ОАЭ' },
    );
    await say(c, 'customer', '2026-10-31T17:59:00Z');
    await say(c, 'ai', '2026-10-31T18:01:00Z');

    // D: erased — counts nowhere.
    const d = await person('D', '2026-11-05T00:00:00Z', 'whatsapp', {
      erasedAt: at('2026-12-01T00:00:00Z'),
    });
    const dDeal = await deal(
      'D',
      d,
      '2026-11-05T00:00:00Z',
      'paid',
      [['paid', '2026-11-06T00:00:00Z']],
      { amount: 700, currency: 'USD' },
    );
    await lead(d, '2026-11-05T04:00:00Z', 'manager', dDeal);
    await say(d, 'customer', '2026-11-05T01:00:00Z');
    await say(d, 'ai', '2026-11-05T01:01:00Z');
    await say(d, 'system', '2026-11-05T02:00:00Z', {
      text: noteText({ reason: 'ai_failed' }, null),
    });
    await search(d, 'Египет', 0, '2026-11-05T03:00:00Z');

    // E: the manager's; lost as too expensive, and a deal a merge closed.
    const e = await person('E', '2026-11-06T00:00:00Z', 'whatsapp', { managerId: manager });
    const eDeal = await deal(
      'E',
      e,
      '2026-11-06T00:00:00Z',
      'lost',
      [
        ['offers_shown', '2026-11-06T03:00:00Z'],
        ['lost', '2026-11-07T00:00:00Z'],
      ],
      {
        lostReason: 'expensive',
        lostFromStage: 'offers_shown',
        closedAt: at('2026-11-07T00:00:00Z'),
        destination: 'Анталия',
        tripFrom: '2027-01-20',
      },
    );
    await deal('E2', e, '2026-11-06T01:00:00Z', 'lost', [['lost', '2026-11-08T00:00:00Z']], {
      lostReason: 'merged',
      lostFromStage: 'new_contact',
      closedAt: at('2026-11-08T00:00:00Z'),
      destination: 'Дубай',
    });
    await lead(e, '2026-11-06T05:00:00Z', 'manager', eDeal);
    await say(e, 'customer', '2026-11-06T05:00:00Z');
    await say(e, 'ai', '2026-11-06T05:00:10Z', { status: 'cancelled' });
    await say(e, 'system', '2026-11-06T06:00:00Z', {
      text: noteText({ reason: 'ai_failed' }, null),
    });
    await search(e, 'Египет', 0, '2026-11-06T04:00:00Z');

    // F: added by hand, no conversation.
    await person('F', '2026-11-08T00:00:00Z', null);

    // G: October, Instagram; a deal carried over by the CRM's migration, paid in October.
    const g = await person('G', '2026-10-10T00:00:00Z', 'instagram');
    const gDeal = await deal(
      'G',
      g,
      '2026-10-10T00:00:00Z',
      'paid',
      [['paid', '2026-10-20T00:00:00Z']],
      { amount: 900, currency: 'USD' },
      'lead',
    );
    await lead(g, '2026-10-12T00:00:00Z', 'excursion', gDeal);

    // I: September's, carried over; paid in November without a sum.
    const i = await person('I', '2026-09-01T00:00:00Z', 'whatsapp');
    await deal(
      'I',
      i,
      '2026-09-01T00:00:00Z',
      'paid',
      [['paid', '2026-11-15T00:00:00Z']],
      {},
      'lead',
    );

    // J: 1 December in Bishkek — out of November.
    await person('J', '2026-11-30T18:00:00Z', 'whatsapp');

    // K: written in the period, but the contact had a chat from before the connection — not new.
    const k = await person('K', '2026-11-09T00:00:00Z', 'whatsapp');
    await world.db
      .update(conversations)
      .set({ preexisting: true })
      .where(eq(conversations.id, k.conversationId!));

    // N: marked «Не клиент» (stage 10, part 106) on 10 December, after it all — counts nowhere, for
    // all time: a new WhatsApp contact of November, the manager's, a deal to the payment and back,
    // a deal lost as too expensive, the leads of every kind, the answers of the bot and of the
    // manager, a hand-over of the bot, a search that found nothing.
    const n = await person('N', '2026-11-12T00:00:00Z', 'whatsapp', {
      managerId: manager,
      notCustomer: 'partner',
      notCustomerAt: at('2026-12-10T00:00:00Z'),
    });
    const nDeal = await deal(
      'N',
      n,
      '2026-11-12T00:00:00Z',
      'returned',
      [
        ['offers_shown', '2026-11-12T01:00:00Z'],
        ['booked', '2026-11-13T00:00:00Z'],
        ['paid', '2026-11-14T00:00:00Z'],
        ['returned', '2026-11-20T00:00:00Z'],
      ],
      {
        amount: 800,
        currency: 'USD',
        destination: 'Турция',
        tripFrom: '2027-01-15',
        closedAt: at('2026-11-20T00:00:00Z'),
      },
    );
    await deal('N2', n, '2026-11-21T00:00:00Z', 'lost', [['lost', '2026-11-22T00:00:00Z']], {
      lostReason: 'expensive',
      lostFromStage: 'new_contact',
      closedAt: at('2026-11-22T00:00:00Z'),
      destination: 'Анталия',
    });
    await lead(n, '2026-11-12T02:00:00Z', 'ai', nDeal);
    await lead(n, '2026-11-12T03:00:00Z', 'excursion', nDeal);
    await lead(n, '2026-11-12T04:00:00Z', 'manager', nDeal);
    await say(n, 'customer', '2026-11-12T00:00:00Z');
    await say(n, 'ai', '2026-11-12T00:00:05Z');
    await say(n, 'customer', '2026-11-12T05:00:00Z');
    await say(n, 'manager', '2026-11-12T05:00:10Z', { managerId: manager });
    await say(n, 'system', '2026-11-12T06:00:00Z', {
      text: noteText({ reason: 'asked', topic: 'customer_asked', summary: 'x' }, null),
    });
    await search(n, 'Египет', 0, '2026-11-12T07:00:00Z');

    // O: a customer of September marked and taken back (stage 10, part 106): the deal of November
    // the mark closed was no request — not in the requests, the funnel or the demand.
    const o = await person('O', '2026-09-05T00:00:00Z', 'whatsapp');
    await deal('O', o, '2026-11-17T00:00:00Z', 'lost', [['lost', '2026-11-18T00:00:00Z']], {
      lostReason: 'not_customer',
      lostFromStage: 'discovery',
      closedAt: at('2026-11-18T00:00:00Z'),
      destination: 'Анталия',
      tripFrom: '2027-01-12',
    });

    // A search a supplier failed in (partial) found nothing by its fault, not the bot's.
    await search(a, 'Египет', 0, '2026-11-04T00:00:00Z', true);

    // A search of the panel: no conversation, not the bot's.
    await search(null, 'Египет', 0, '2026-11-10T00:00:00Z');

    // Who waits now: W (the manager's, 2 hours), X (nobody's, half an hour), Y (nobody's, 3 hours);
    // each went to the managers 5 minutes before the customer's word, nobody answered since.
    for (const [key, hours, holder] of [
      ['W', 2, manager],
      ['X', 0.5, null],
      ['Y', 3, null],
    ] as const) {
      const now = Date.now();
      const waiter = await person(key, new Date(now - 4 * HOUR).toISOString(), 'whatsapp', {
        managerId: holder,
      });
      const word = new Date(now - hours * HOUR);
      await world.db
        .update(conversations)
        .set({
          mode: 'human',
          modeChangedAt: new Date(word.getTime() - 5 * 60_000),
          lastMessageAt: word,
          lastCustomerMessageAt: word,
        })
        .where(eq(conversations.id, waiter.conversationId!));
      await say(waiter, 'customer', word.toISOString());
    }

    const response = await get(`/analytics?${RANGE}`);
    expect(response.statusCode).toBe(200);
    overview = AnalyticsOverviewSchema.parse(response.json());
  }, 60_000);

  afterAll(async () => {
    await world.close();
  });

  it('counts the totals of November against October by the days of Bishkek', () => {
    expect(overview.range).toEqual({
      from: '2026-11-01',
      to: '2026-11-30',
      compareFrom: '2026-10-01',
      compareTo: '2026-10-31',
    });
    expect(overview.summary).toEqual({
      // A, B, E, F; C — the last second of October; D erased; J — 1 December; K had a chat before.
      customers: { current: 4, previous: 2 },
      customersWhatsapp: { current: 2, previous: 1 },
      customersInstagram: { current: 1, previous: 1 },
      // A, B, E; the deal a merge closed and D's do not count.
      deals: { current: 3, previous: 2 },
      leads: { current: 3, previous: 1 },
      // A; C at the first second of November; I, paid at once. G in October by its payment.
      booked: { current: 3, previous: 1 },
      // A, I; C — 1 December; D erased.
      paid: { current: 2, previous: 1 },
      paidSums: {
        current: [{ currency: 'USD', amount: 1_500 }],
        previous: [{ currency: 'USD', amount: 900 }],
      },
      paidWithoutSum: 1,
    });
  });

  it('dates the stages from the first event the CRM wrote itself', () => {
    // G's payment: the earlier events of G and I were carried over by the migration.
    expect(overview.dealsSince).toBe('2026-10-20T00:00:00.000Z');
    const kept = Date.parse(overview.searchesSince);
    expect(Math.abs(kept - (Date.now() - 30 * 24 * HOUR))).toBeLessThan(60_000);
  });

  it('follows the requests of the period along the funnel, and the reasons of the lost ones', () => {
    expect(overview.funnel.steps).toEqual([
      { stage: 'new_contact', count: 3 },
      { stage: 'discovery', count: 3 },
      { stage: 'offers_shown', count: 2 },
      { stage: 'tour_chosen', count: 1 },
      { stage: 'lead', count: 1 },
      { stage: 'booked', count: 1 },
      { stage: 'paid', count: 1 },
    ]);
    // The merge's deal is not a loss.
    expect(overview.funnel.lost).toEqual([{ reason: 'expensive', count: 1 }]);
  });

  it('measures the answers by the median from the customer’s first unanswered word', () => {
    // The bot: 60 s (from the first of two words), 120 s (a failed reply is none), 30 s (B, the
    // answer past midnight); C's wait began in October, E's is unanswered (cancelled), D erased.
    expect(overview.team.bot).toEqual({ count: 3, medianSeconds: 60 });
    // 10 minutes in the panel, 30 minutes from the phone.
    expect(overview.team.managers).toEqual({ count: 2, medianSeconds: 1_200 });
    // A (the bot's lead), B (the bot's excursion lead); E's lead is a manager's.
    expect(overview.team.botLeads).toBe(2);
    // A asked for a person, E's turns failed; B's hand-over came with its lead; D erased.
    expect(overview.team.botHandoffs).toBe(2);
  });

  it('gives each manager the work of their customers and who waits for them now', () => {
    const manager = overview.team.people.find((row) => row.id === world.manager.manager.id);
    const admin = overview.team.people.find((row) => row.id === world.admin.manager.id);
    expect(manager).toMatchObject({
      active: true,
      open: 1,
      paid: 1,
      cohort: 2,
      cohortPaid: 1,
      reply: { count: 1, medianSeconds: 600 },
      waiting: 1,
    });
    expect(admin).toMatchObject({
      open: 1,
      paid: 0,
      cohort: 0,
      cohortPaid: 0,
      reply: { count: 0, medianSeconds: null },
      waiting: 0,
    });
    // Y for 3 hours; X only half an hour.
    expect(overview.team.unheldWaiting).toBe(1);
  });

  it('shows the demand of the requests, the leads by kind and where the bot found nothing', () => {
    expect(overview.demand).toEqual({
      destinations: [
        { name: 'Анталия', count: 1 },
        { name: 'Турция', count: 1 },
      ],
      noDestination: 1,
      months: [{ month: '2027-01', count: 2 }],
      noMonth: 1,
      excursion: 1,
      hotel: 2,
      // B and E found nothing in Egypt; A found Turkey the second time; D erased; the panel's.
      empty: [{ country: 'Египет', searched: 2, empty: 2 }],
    });
  });

  it('lists the customers behind a number, newest first', async () => {
    const paid = await items(`${NOVEMBER}&metric=paid`);
    expect(namesOf(paid)).toEqual(['I', 'A']);
    expect(paid.total).toBe(2);
    expect(paid.items[1]).toMatchObject({
      dealId: dealIds['A'],
      at: '2026-11-10T00:00:00.000Z',
      amount: 1_500,
      currency: 'USD',
    });
    expect(paid.items[0]).toMatchObject({ amount: null, currency: null });
    expect(namesOf(await items(`${NOVEMBER}&metric=customers`))).toEqual(['B', 'F', 'E', 'A']);
    expect(namesOf(await items('from=2026-10-01&to=2026-10-31&metric=customers'))).toEqual([
      'C',
      'G',
    ]);
    expect(namesOf(await items(`${NOVEMBER}&metric=customers_instagram`))).toEqual(['B']);
    expect(namesOf(await items(`${NOVEMBER}&metric=booked`))).toEqual(['I', 'A', 'C']);
    expect(namesOf(await items(`${NOVEMBER}&metric=stage&value=offers_shown`))).toEqual(['E', 'A']);
    const lost = await items(`${NOVEMBER}&metric=lost&value=expensive`);
    expect(lost.items.map((item) => item.dealId)).toEqual([dealIds['E']]);
    expect(namesOf(await items(`${NOVEMBER}&metric=bot_leads`))).toEqual(['B', 'A']);
    expect(namesOf(await items(`${NOVEMBER}&metric=bot_handoffs`))).toEqual(['E', 'A']);
    expect(namesOf(await items(`${NOVEMBER}&metric=excursion`))).toEqual(['B']);
    expect(namesOf(await items(`${NOVEMBER}&metric=hotel`))).toEqual(['E', 'A']);
    expect(namesOf(await items(`${NOVEMBER}&metric=destination&value=Турция`))).toEqual(['A']);
    expect(namesOf(await items(`${NOVEMBER}&metric=month&value=2027-01`))).toEqual(['E', 'A']);
    expect(namesOf(await items(`${NOVEMBER}&metric=empty&value=Египет`))).toEqual(['B', 'E']);
  });

  it('lists the managers’ customers, and who waits now — the longest first', async () => {
    const manager = world.manager.manager.id;
    const admin = world.admin.manager.id;
    expect(namesOf(await items(`${NOVEMBER}&metric=manager_paid&value=${manager}`))).toEqual(['A']);
    expect(namesOf(await items(`${NOVEMBER}&metric=manager_open&value=${admin}`))).toEqual(['C']);
    expect(namesOf(await items(`${NOVEMBER}&metric=waiting&value=${manager}`))).toEqual(['W']);
    const nobody = await items(`${NOVEMBER}&metric=waiting&value=none`);
    expect(namesOf(nobody)).toEqual(['Y']);
    expect(nobody.items[0]!.customer).toMatchObject({ id: ids['Y']!.id, name: 'Клиент Y' });
  });

  it('is the administrators’ only', async () => {
    for (const url of [`/analytics?${RANGE}`, `/analytics/items?${NOVEMBER}&metric=paid`]) {
      const refused = await get(url, world.manager);
      expect(refused.statusCode).toBe(403);
      expect(world.codeOf(refused)).toBe('FORBIDDEN');
      expect((await get(url, null)).statusCode).toBe(401);
    }
  });

  it('refuses a period out of order or too long, and a number without its value', async () => {
    for (const url of [
      '/analytics?from=2026-11-30&to=2026-11-01&compareFrom=2026-10-01&compareTo=2026-10-31',
      '/analytics?from=2025-11-01&to=2026-11-30&compareFrom=2026-10-01&compareTo=2026-10-31',
      '/analytics?from=2026-11-01&to=2026-11-30',
      `/analytics/items?${NOVEMBER}&metric=stage`,
      `/analytics/items?${NOVEMBER}&metric=lost&value=merged`,
    ]) {
      expect((await get(url)).statusCode).toBe(400);
    }
  });
});
