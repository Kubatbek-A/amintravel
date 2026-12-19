import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import { runMigrations } from '../src/db/migrate.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { DealSeed } from './support/deal-seed.js';
import { migrationsUpTo, reopenMigrationsFrom } from './support/migrations.js';

const DAY_MS = 86_400_000;
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bishkek' }).format(new Date());
/** The date `offset` days from today in Bishkek. */
const day = (offset: number) =>
  new Date(Date.parse(`${today}T00:00:00Z`) + offset * DAY_MS).toISOString().slice(0, 10);
const midnight = (date: string) => new Date(`${date}T00:00:00+06:00`);
const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS);

interface DealRow {
  id: string;
  customer_id: string;
  conversation_id: string;
  stage: string;
  stage_source: string;
  stage_changed_at: Date;
  facts_since: Date;
  assigned_manager_id: string | null;
  destination: string | null;
  from_day: string | null;
  to_day: string | null;
  amount_text: string | null;
  currency: string | null;
  lost_reason: string | null;
  lost_comment: string | null;
  lost_from_stage: string | null;
  closed_at: Date | null;
  touched_at: Date;
  synced_at: Date | null;
  created_at: Date;
}

/**
 * The transfer of migration 0046 (the spec of the CRM, section 13) over a database that stands as
 * before it and holds rows of every shape the live one has.
 */
describe('the transfer of the leads and the conversations into deals', () => {
  let name: string;
  let url: string;
  let client: pg.Client;
  let listener: pg.Client;
  const announced: { type?: string; marker?: string }[] = [];
  const ids: Record<string, string> = {};
  const leadIds: Record<string, string> = {};
  const T1 = new Date('2026-03-01T10:00:00Z');
  const T2 = new Date('2026-04-01T10:00:00Z');
  const T3 = new Date('2026-05-01T10:00:00Z');
  const STARTED = new Date('2026-02-20T10:00:00Z');
  let managerA: string;
  let managerB: string;

  const dealsOf = async (customerId: string) =>
    (
      await client.query<DealRow>(
        `SELECT *, trip_from::text AS from_day, trip_to::text AS to_day, amount::text AS amount_text
           FROM deals WHERE customer_id = $1`,
        [customerId],
      )
    ).rows;
  const dealOf = async (customerId: string) => {
    const rows = await dealsOf(customerId);
    expect(rows).toHaveLength(1);
    return rows[0]!;
  };
  const linkOf = async (leadId: string) =>
    (
      await client.query<{ deal_id: string | null }>('SELECT deal_id FROM leads WHERE id = $1', [
        leadId,
      ])
    ).rows[0]!.deal_id;

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    name = database.name;
    url = database.url;
    const before = await migrationsUpTo('0045_instagram_channel');
    try {
      expect(await runMigrations(url, { migrationsFolder: before.folder })).toEqual({
        applied: 46,
      });
    } finally {
      await before.remove();
    }
    client = new pg.Client({ connectionString: url });
    await client.connect();
    const seed = new DealSeed(client);
    managerA = await seed.manager();
    managerB = await seed.manager();

    /** A customer with a conversation of WhatsApp started at STARTED. */
    const person = async (key: string, values: Parameters<DealSeed['conversation']>[1] = {}) => {
      const customer = await seed.customer();
      const conversation = await seed.conversation(customer, { createdAt: STARTED, ...values });
      ids[key] = customer;
      ids[`${key}Conversation`] = conversation;
      return { customer, conversation };
    };

    let who = await person('fresh', { assignedManagerId: managerB });
    leadIds['fresh'] = await seed.lead(who.customer, who.conversation, {
      createdAt: T1,
      checkIn: '2030-06-01',
      nights: 10,
      resortName: 'Аланья',
      priceAtSearch: 900,
      priceAtRecheck: 1_150.5,
    });

    who = await person('working');
    leadIds['working'] = await seed.lead(who.customer, who.conversation, {
      status: 'in_progress',
      createdAt: T1,
      priceAtRecheck: null,
      priceAtSearch: 777,
      assignedManagerId: managerA,
    });
    await seed.leadEvent(leadIds['working'], null, 'new', T1);
    await seed.leadEvent(leadIds['working'], 'new', 'in_progress', T2);
    await seed.leadEvent(leadIds['working'], 'in_progress', 'in_progress', T3);

    who = await person('booked');
    leadIds['booked'] = await seed.lead(who.customer, who.conversation, {
      status: 'booked',
      createdAt: T1,
    });

    // The newest lead is live, but a paid one is the main one.
    who = await person('twoLeads');
    leadIds['twoPaid'] = await seed.lead(who.customer, who.conversation, {
      status: 'paid',
      createdAt: T1,
      checkIn: day(30),
      nights: 5,
      resortName: 'Сиде',
    });
    leadIds['twoNew'] = await seed.lead(who.customer, who.conversation, {
      createdAt: T2,
      checkIn: day(60),
      resortName: 'Белек',
    });

    // The newest lead is cancelled: the main one is the newest not cancelled.
    who = await person('cancelledNewest');
    leadIds['cnLive'] = await seed.lead(who.customer, who.conversation, {
      createdAt: T1,
      resortName: 'Кемер',
    });
    leadIds['cnCancelled'] = await seed.lead(who.customer, who.conversation, {
      status: 'cancelled',
      createdAt: T2,
      resortName: 'Сиде',
    });

    who = await person('allCancelled');
    leadIds['acOld'] = await seed.lead(who.customer, who.conversation, {
      status: 'cancelled',
      createdAt: T1,
    });
    leadIds['acNew'] = await seed.lead(who.customer, who.conversation, {
      status: 'cancelled',
      createdAt: T2,
      resortName: 'Дубай',
    });
    await seed.leadEvent(leadIds['acOld'], 'new', 'cancelled', T3);
    await seed.leadEvent(leadIds['acNew'], 'new', 'cancelled', T2);

    who = await person('tripOver');
    leadIds['tripOver'] = await seed.lead(who.customer, who.conversation, {
      status: 'paid',
      createdAt: T1,
      checkIn: day(-20),
      nights: 7,
    });

    who = await person('tripNow');
    leadIds['tripNow'] = await seed.lead(who.customer, who.conversation, {
      status: 'paid',
      createdAt: T1,
      checkIn: day(-2),
      nights: 7,
    });

    who = await person('tripEndsToday');
    leadIds['tripEndsToday'] = await seed.lead(who.customer, who.conversation, {
      status: 'paid',
      createdAt: T1,
      checkIn: day(-7),
      nights: 7,
    });

    // A paid trip that is over and a live lead after it: the deal stays open.
    who = await person('overAndLive');
    leadIds['oalPaid'] = await seed.lead(who.customer, who.conversation, {
      status: 'paid',
      createdAt: T1,
      checkIn: day(-20),
      nights: 7,
    });
    leadIds['oalNew'] = await seed.lead(who.customer, who.conversation, { createdAt: T2 });

    // A paid trip that is over, and a lead still `new` whose date has passed too.
    who = await person('overAndDead');
    await seed.lead(who.customer, who.conversation, {
      status: 'paid',
      createdAt: T1,
      checkIn: day(-40),
      nights: 7,
    });
    await seed.lead(who.customer, who.conversation, {
      createdAt: T2,
      checkIn: day(-30),
      nights: 7,
    });

    // A paid trip that is over, and a cancelled lead whose date is still ahead.
    who = await person('overAndCancelled');
    await seed.lead(who.customer, who.conversation, {
      status: 'paid',
      createdAt: T1,
      checkIn: day(-20),
      nights: 7,
    });
    await seed.lead(who.customer, who.conversation, {
      status: 'cancelled',
      createdAt: T2,
      checkIn: day(30),
      nights: 7,
    });

    // The newest paid trip is over; a paid one made earlier is still ahead.
    who = await person('paidAhead');
    await seed.lead(who.customer, who.conversation, {
      status: 'paid',
      createdAt: T1,
      checkIn: day(45),
      nights: 7,
    });
    await seed.lead(who.customer, who.conversation, {
      status: 'paid',
      createdAt: T2,
      checkIn: day(-20),
      nights: 5,
    });

    // Two conversations: the main (paid) lead in the first, the newest lead in the second.
    who = await person('leadsInTwoChats');
    ids['leadsInTwoChatsSecond'] = await seed.conversation(who.customer, {
      channel: 'instagram',
      createdAt: T2,
    });
    await seed.lead(who.customer, who.conversation, {
      status: 'paid',
      createdAt: T1,
      checkIn: day(30),
      nights: 5,
      resortName: 'Сиде',
    });
    await seed.lead(who.customer, ids['leadsInTwoChatsSecond'], {
      createdAt: T2,
      checkIn: day(60),
      resortName: 'Белек',
    });

    // Erased customers: neither a deal, nor a link.
    who = await person('erasedLead', { lastCustomerMessageAt: daysAgo(1) });
    await client.query('UPDATE customers SET erased_at = now() WHERE id = $1', [who.customer]);
    leadIds['erased'] = await seed.lead(who.customer, who.conversation, { createdAt: T1 });
    who = await person('erasedChat', { lastCustomerMessageAt: daysAgo(1) });
    await client.query('UPDATE customers SET erased_at = now() WHERE id = $1', [who.customer]);

    await person('recent', { lastCustomerMessageAt: daysAgo(59) });
    await person('old', { lastCustomerMessageAt: daysAgo(61) });
    await person('silent', { lastCustomerMessageAt: null });
    await person('preexisting', { preexisting: true, lastCustomerMessageAt: daysAgo(1) });
    who = await person('preexistingLead', { preexisting: true });
    leadIds['preexisting'] = await seed.lead(who.customer, who.conversation, { createdAt: T1 });

    // Two conversations of one person: one deal, on the one written to last.
    who = await person('twoChannels', { lastCustomerMessageAt: daysAgo(10) });
    ids['twoChannelsInstagram'] = await seed.conversation(who.customer, {
      channel: 'instagram',
      createdAt: T1,
      lastCustomerMessageAt: daysAgo(2),
    });

    // What a supplier may send: no limit on the name of a place.
    who = await person('longPlace');
    await seed.lead(who.customer, who.conversation, { resortName: 'Я'.repeat(150) });
    who = await person('emptyPlace');
    await seed.lead(who.customer, who.conversation, { resortName: '   ' });

    who = await person('instagramLead', { channel: 'instagram' });
    await seed.lead(who.customer, who.conversation, { createdAt: T1 });

    listener = new pg.Client({ connectionString: url });
    await listener.connect();
    listener.on('notification', (notification) => {
      announced.push(
        JSON.parse(notification.payload ?? '{}') as { type?: string; marker?: string },
      );
    });
    await listener.query('LISTEN amin_changes');

    // 0046 and what came after it (stage 6, part 5l: 0047; stage 8, part 9: 0048; Voyager: 0049;
    // stage 9, part 1: 0050; part 3: 0051, 0052; stage 10, part 1: 0053; part 3: 0054; part 7:
    // 0055; part 9: 0056; part 10: 0057; part 12: 0058; part 19: 0059; part 20: 0060; part 22:
    // 0061; part 23: 0062; part 24: 0063; part 25: 0064; part 26: 0065; part 27: 0066; part 29:
    // 0067; part 30: 0068; part 31: 0069; part 32b: 0070; part 32c: 0071). part 34b: 0072; part 34c: 0073;
    // part 35a: 0074; part 35b: 0075; part 36: 0076; part 37a: 0077; part 38: 0078; part 39: 0079; part 40: 0080; part 41: 0081; part 42: 0082, 0083; part 46: 0084, 0085, 0086, 0087, 0088; part 47: 0089; part 49: 0090, 0091, 0092; part 51: 0093; part 52: 0094, 0095; part 54: 0100; part 55: 0105, 0109; part 59: 0106, 0107; part 60: 0108; part 63: 0111; part 56: 0113, 0114; part 57: 0115; part 61: 0117; part 64: 0118; part 69: 0119; part 70: 0120; part 71: 0121; part 72: 0122; part 90: 0123; part 92: 0124; part 93: 0125; part 95: 0126; part 97: 0127; part 98: 0128; part 99: 0129, 0130; part 104: 0131; part 106: 0132; part 107: 0133; part 110: 0134.
    expect(await runMigrations(url)).toEqual({ applied: 79 });

    await client.query(`SELECT pg_notify('amin_changes', '{"marker":"done"}')`);
    await vi.waitFor(() => expect(announced).toContainEqual({ marker: 'done' }));
  });

  afterAll(async () => {
    await listener.end();
    await client.end();
    await dropDatabase(inject('adminUrl'), name);
  });

  it('makes a lead a deal at `lead`, with the sum, the dates and the place of the lead', async () => {
    const deal = await dealOf(ids['fresh']!);

    expect(deal).toMatchObject({
      conversation_id: ids['freshConversation'],
      stage: 'lead',
      stage_source: 'auto',
      assigned_manager_id: managerB,
      destination: 'Аланья',
      from_day: '2030-06-01',
      to_day: '2030-06-11',
      amount_text: '1150.50',
      currency: 'USD',
      lost_reason: null,
      closed_at: null,
      synced_at: null,
    });
    expect(deal.created_at).toEqual(T1);
    expect(deal.facts_since).toEqual(STARTED);
    expect(deal.touched_at).toEqual(T1);
    expect(deal.stage_changed_at).toEqual(T1);
    expect(await linkOf(leadIds['fresh']!)).toBe(deal.id);
  });

  it('takes the price found at the search when the recheck has none, the manager of the lead, the time of its last status', async () => {
    const deal = await dealOf(ids['working']!);

    expect(deal).toMatchObject({
      stage: 'lead',
      amount_text: '777.00',
      assigned_manager_id: managerA,
    });
    // A comment (`in_progress` to `in_progress`) is not a change of status.
    expect(deal.stage_changed_at).toEqual(T2);
  });

  it('makes a booked lead a deal at `booked`', async () => {
    expect((await dealOf(ids['booked']!)).stage).toBe('booked');
  });

  it('prefers the newest paid lead, takes the conversation of the newest and links them all', async () => {
    const deal = await dealOf(ids['twoLeads']!);

    expect(deal).toMatchObject({
      stage: 'paid',
      destination: 'Сиде',
      from_day: day(30),
      to_day: day(35),
    });
    expect(deal.created_at).toEqual(T1);
    expect(await linkOf(leadIds['twoPaid']!)).toBe(deal.id);
    expect(await linkOf(leadIds['twoNew']!)).toBe(deal.id);
  });

  it('skips a cancelled lead for the main one when another is alive', async () => {
    expect(await dealOf(ids['cancelledNewest']!)).toMatchObject({
      stage: 'lead',
      destination: 'Кемер',
    });
  });

  it('closes as lost, at the last event, when every lead was cancelled', async () => {
    const deal = await dealOf(ids['allCancelled']!);

    expect(deal).toMatchObject({
      stage: 'lost',
      lost_reason: 'other',
      lost_comment: 'Перенос: заявка была отменена',
      lost_from_stage: 'lead',
      destination: 'Дубай',
    });
    expect(deal.closed_at).toEqual(T3);
    expect(deal.stage_changed_at).toEqual(T3);
    expect(await linkOf(leadIds['acOld']!)).toBe(deal.id);
  });

  it('closes a paid trip that is over, as of the day of the return', async () => {
    const deal = await dealOf(ids['tripOver']!);

    expect(deal.stage).toBe('returned');
    expect(deal.closed_at).toEqual(midnight(day(-13)));
    expect(deal.stage_changed_at).toEqual(midnight(day(-13)));
  });

  it('puts a paid trip under way at `in_trip`, its last day included', async () => {
    const deal = await dealOf(ids['tripNow']!);

    expect(deal).toMatchObject({ stage: 'in_trip', closed_at: null });
    expect(deal.stage_changed_at).toEqual(midnight(day(-2)));
    expect((await dealOf(ids['tripEndsToday']!)).stage).toBe('in_trip');
  });

  it('leaves the deal open at `paid` when a trip is over but another lead is alive', async () => {
    const deal = await dealOf(ids['overAndLive']!);

    expect(deal).toMatchObject({ stage: 'paid', closed_at: null });
    expect(await linkOf(leadIds['oalNew']!)).toBe(deal.id);
  });

  it('closes a paid trip that is over when the date of the other lead has passed too', async () => {
    expect((await dealOf(ids['overAndDead']!)).stage).toBe('returned');
  });

  it('closes a paid trip that is over when the lead still ahead was cancelled', async () => {
    expect((await dealOf(ids['overAndCancelled']!)).stage).toBe('returned');
  });

  it('leaves the deal open at `paid` when another paid trip is still ahead', async () => {
    expect(await dealOf(ids['paidAhead']!)).toMatchObject({ stage: 'paid', closed_at: null });
  });

  it('takes the conversation of the newest lead and the place of the main one, across conversations', async () => {
    expect(await dealOf(ids['leadsInTwoChats']!)).toMatchObject({
      conversation_id: ids['leadsInTwoChatsSecond'],
      stage: 'paid',
      destination: 'Сиде',
    });
  });

  it('makes no deal for an erased customer, and leaves the lead without one', async () => {
    expect(await dealsOf(ids['erasedLead']!)).toEqual([]);
    expect(await dealsOf(ids['erasedChat']!)).toEqual([]);
    expect(await linkOf(leadIds['erased']!)).toBeNull();
  });

  it('makes a deal of a conversation without leads only within 60 days', async () => {
    const deal = await dealOf(ids['recent']!);

    expect(deal).toMatchObject({
      conversation_id: ids['recentConversation'],
      stage: 'new_contact',
      stage_source: 'auto',
      assigned_manager_id: null,
      destination: null,
      amount_text: null,
    });
    expect(deal.created_at).toEqual(STARTED);
    expect(deal.facts_since).toEqual(STARTED);
    expect(deal.stage_changed_at).toEqual(STARTED);
    expect(deal.touched_at).toEqual(STARTED);
    expect(await dealsOf(ids['old']!)).toEqual([]);
    expect(await dealsOf(ids['silent']!)).toEqual([]);
  });

  it('skips a preexisting contact without leads, but not one with a lead', async () => {
    expect(await dealsOf(ids['preexisting']!)).toEqual([]);
    expect((await dealOf(ids['preexistingLead']!)).stage).toBe('lead');
  });

  it('makes one deal of two conversations, on the one written to last, and marks Instagram', async () => {
    const deal = await dealOf(ids['twoChannels']!);

    expect(deal.conversation_id).toBe(ids['twoChannelsInstagram']);
    const source = await client.query<{ source: string | null }>(
      'SELECT source FROM customers WHERE id = $1',
      [ids['twoChannels']],
    );
    expect(source.rows).toEqual([{ source: 'instagram' }]);
  });

  it('marks the source of a lead of Instagram; leaves that of WhatsApp empty', async () => {
    const sourceOf = async (customerId: string) =>
      (
        await client.query<{ source: string | null }>(
          'SELECT source FROM customers WHERE id = $1',
          [customerId],
        )
      ).rows[0]!.source;

    expect(await sourceOf(ids['instagramLead']!)).toBe('instagram');
    expect(await sourceOf(ids['fresh']!)).toBeNull();
  });

  it('cuts a long name of a place and drops an empty one', async () => {
    expect((await dealOf(ids['longPlace']!)).destination).toBe('Я'.repeat(100));
    expect((await dealOf(ids['emptyPlace']!)).destination).toBeNull();
  });

  it('writes one event of the transfer per deal, and leaves no live customer unlinked', async () => {
    const { rows: mismatch } = await client.query(
      `SELECT d.id FROM deals d
        WHERE (SELECT count(*) FROM deal_events e
                WHERE e.deal_id = d.id AND e.kind = 'created' AND e.actor = 'auto'
                  AND e.fact = 'migration' AND e.to_stage = d.stage AND e.at = d.created_at) <> 1`,
    );
    expect(mismatch).toEqual([]);
    const { rows: unlinked } = await client.query(
      `SELECT l.id FROM leads l JOIN customers c ON c.id = l.customer_id
        WHERE c.erased_at IS NULL AND l.deal_id IS NULL`,
    );
    expect(unlinked).toEqual([]);
    const { rows: doubled } = await client.query(
      `SELECT customer_id FROM deals WHERE stage NOT IN ('returned', 'lost')
        GROUP BY customer_id HAVING count(*) > 1`,
    );
    expect(doubled).toEqual([]);
  });

  it('announces no deal while it transfers: the triggers come after', () => {
    expect(announced.filter((event) => event.type?.startsWith('deal.'))).toEqual([]);
    expect(announced.filter((event) => event.type === 'customer.updated')).toEqual([]);
  });

  it('changes nothing on a repeat: what a manager did stays, a later lead waits for the job', async () => {
    const seed = new DealSeed(client);
    const moved = await dealOf(ids['fresh']!);
    await client.query(
      "UPDATE deals SET stage = 'discovery', stage_source = 'manager' WHERE id = $1",
      [moved.id],
    );
    const later = await seed.lead(ids['fresh']!, ids['freshConversation']!, { createdAt: T3 });
    const count = async () =>
      (
        await client.query<{ deals: number; events: number }>(
          'SELECT (SELECT count(*)::int FROM deals) AS deals, (SELECT count(*)::int FROM deal_events) AS events',
        )
      ).rows[0]!;
    const before = await count();

    // The rules of the sales short: run again from an old migration, each of them adds its block
    // once more, and the text of a fresh database would come over the 20 000 characters of a
    // prompt (stage 10, part 52).
    await client.query(
      "UPDATE prompts SET content = 'Свои правила продаж.' WHERE key = 'system.sales' AND active",
    );
    const reopened = await reopenMigrationsFrom(client, '0046_crm_deals');
    expect(reopened).toBeGreaterThanOrEqual(1);
    expect(await runMigrations(url)).toEqual({ applied: reopened });

    expect(await count()).toEqual(before);
    expect(await dealOf(ids['fresh']!)).toMatchObject({
      id: moved.id,
      stage: 'discovery',
      stage_source: 'manager',
    });
    expect(await linkOf(later)).toBeNull();
    expect(await dealsOf(ids['erasedLead']!)).toEqual([]);
  });
});
