import { eq, sql } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { createDb, type Db } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrate.js';
import {
  aiRuns,
  conversationOffers,
  conversations,
  customers,
  dealEvents,
  deals,
  leads,
  messages,
  suppliers,
  toolCalls,
} from '../src/db/schema.js';
import { DealSweep } from '../src/deals/deal-sweep.service.js';
import { ensureQueuesAt } from '../src/queue/pg-boss.js';
import { AiRunFixtures } from './support/ai-run-fixtures.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { LeadFixtures } from './support/lead-fixtures.js';
import { type TestSettings, settingsStub } from './support/worker-test-module.js';

const NOW = new Date();
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const ago = (ms: number) => new Date(NOW.getTime() - ms);
const after = (ms: number) => new Date(NOW.getTime() + ms);

type Conversation = typeof conversations.$inferSelect;

/**
 * The job `deal.sweep` (stage 8, part 2) over a database of its own: a run reads every conversation
 * and deal there is, so it must not see the rows of other test files.
 */
describe('deal.sweep', () => {
  let databaseName: string;
  let pool: pg.Pool;
  let db: Db;
  let sweep: DealSweep;
  let leadFixtures: LeadFixtures;
  let ai: AiRunFixtures;
  let supplierId: string;
  let offerNumber = 0;
  const logged: Record<string, unknown>[] = [];
  const logger = {
    warn: (fields: Record<string, unknown>, msg: string) => logged.push({ ...fields, msg }),
    info: () => undefined,
  } as unknown as PinoLogger;

  const sweepWith = (settings: TestSettings) =>
    new DealSweep(db, pool, settingsStub(settings), logger);

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    databaseName = database.name;
    await runMigrations(database.url);
    await ensureQueuesAt(database.url);
    pool = new pg.Pool({ connectionString: database.url, max: 4 });
    db = createDb(pool);
    sweep = sweepWith({});
    leadFixtures = new LeadFixtures(db, 'sweep-');
    ai = new AiRunFixtures(db);
    const [supplier] = await db
      .select({ id: suppliers.id })
      .from(suppliers)
      .where(eq(suppliers.code, 'kompas'));
    supplierId = supplier!.id;
  });

  afterAll(async () => {
    await pool.end();
    await dropDatabase(inject('adminUrl'), databaseName);
  });

  beforeEach(async () => {
    logged.length = 0;
    await db.execute(sql`TRUNCATE customers CASCADE`);
  });

  const conversation = async (
    values: Partial<typeof conversations.$inferInsert> = {},
  ): Promise<Conversation> => {
    let { customerId } = values;
    if (customerId === undefined) {
      const [customer] = await db
        .insert(customers)
        .values({ name: null })
        .returning({ id: customers.id });
      customerId = customer!.id;
    }
    const [row] = await db
      .insert(conversations)
      .values({ channel: 'whatsapp', mode: 'ai', ...values, customerId })
      .returning();
    return row!;
  };
  const customerMessage = async (of: Conversation, at: Date) => {
    await db.insert(messages).values({
      conversationId: of.id,
      channel: of.channel,
      direction: 'in',
      author: 'customer',
      type: 'text',
      text: 'Хочу в Турцию',
      status: 'received',
      occurredAt: at,
    });
    await db
      .update(conversations)
      .set({ lastMessageAt: at, lastCustomerMessageAt: at })
      .where(eq(conversations.id, of.id));
  };
  const reply = (
    of: Conversation,
    at: Date,
    status: 'sent' | 'queued' | 'failed' = 'sent',
    author: 'ai' | 'manager' = 'ai',
  ) =>
    db.insert(messages).values({
      conversationId: of.id,
      channel: of.channel,
      direction: 'out',
      author,
      type: 'text',
      text: 'Ответ',
      status,
      occurredAt: at,
    });
  const showOffer = async (of: Conversation, at: Date) => {
    const [offerId] = await leadFixtures.offers(supplierId);
    offerNumber += 1;
    await db
      .insert(conversationOffers)
      .values({ conversationId: of.id, number: offerNumber, offerId: offerId!, shownAt: at });
  };
  const toolCall = async (
    of: Conversation,
    at: Date,
    values: Partial<typeof toolCalls.$inferInsert>,
  ) => {
    const turn = await ai.turn(of.id);
    const run = await ai.run(turn, of.id, { createdAt: at });
    await ai.toolCall(run, { createdAt: at, ...values });
  };
  const deal = async (of: Conversation, values: Partial<typeof deals.$inferInsert> = {}) => {
    const [row] = await db
      .insert(deals)
      .values({
        customerId: of.customerId,
        conversationId: of.id,
        stage: 'new_contact',
        factsSince: ago(30 * DAY),
        stageChangedAt: ago(30 * DAY),
        touchedAt: ago(30 * DAY),
        createdAt: ago(30 * DAY),
        ...values,
      })
      .returning();
    return row!;
  };
  const closedDeal = (of: Conversation, closedAt: Date) =>
    deal(of, {
      stage: 'lost',
      lostReason: 'other',
      lostFromStage: 'lead',
      closedAt,
      stageChangedAt: closedAt,
    });
  const lead = async (of: Conversation, values: Partial<typeof leads.$inferInsert> = {}) => {
    const [offerId] = await leadFixtures.offers(supplierId);
    return leadFixtures.lead(of, offerId!, values);
  };
  const dealRow = async (id: string) => (await db.select().from(deals).where(eq(deals.id, id)))[0]!;
  const dealOf = async (of: Conversation) =>
    (await db.select().from(deals).where(eq(deals.customerId, of.customerId))).at(-1);
  const historyOf = (id: string) =>
    db.select().from(dealEvents).where(eq(dealEvents.dealId, id)).orderBy(dealEvents.at);

  describe('a new deal (section 4.3)', () => {
    it('opens one for a first message, from the earliest message the job sees', async () => {
      const of = await conversation();
      await customerMessage(of, ago(40 * DAY));
      await customerMessage(of, ago(2 * DAY));
      await customerMessage(of, ago(DAY));

      const outcome = await sweep.run({ at: NOW });

      const row = await dealOf(of);
      expect(outcome.created).toBe(1);
      expect(row).toMatchObject({
        stage: 'new_contact',
        stageSource: 'auto',
        conversationId: of.id,
        previousDealId: null,
        factsSince: ago(2 * DAY),
        createdAt: NOW,
        stageChangedAt: NOW,
      });
      expect(await historyOf(row!.id)).toMatchObject([
        {
          kind: 'created',
          actor: 'auto',
          toStage: 'new_contact',
          fact: 'customer_message',
          at: NOW,
        },
      ]);
    });

    it('gives a preexisting contact a deal, raised by none of its older facts', async () => {
      const of = await conversation({ preexisting: true });
      await reply(of, ago(10 * DAY));
      await showOffer(of, ago(9 * DAY));
      await customerMessage(of, ago(2 * DAY));

      await sweep.run({ at: NOW });

      expect(await dealOf(of)).toMatchObject({ stage: 'new_contact', factsSince: ago(2 * DAY) });
    });

    it('does not stay stuck: a fact after the first message moves it at its creation time', async () => {
      const of = await conversation();
      await customerMessage(of, ago(HOUR));
      await reply(of, ago(30 * MINUTE));

      await sweep.run({ at: NOW });

      expect(await dealOf(of)).toMatchObject({ stage: 'discovery', stageChangedAt: NOW });
    });

    it('marks a customer of Instagram, when the source is empty', async () => {
      const of = await conversation({ channel: 'instagram' });
      await customerMessage(of, ago(HOUR));

      await sweep.run({ at: NOW });

      const [row] = await db.select().from(customers).where(eq(customers.id, of.customerId));
      expect(row?.source).toBe('instagram');
    });

    it('opens no deal for a message within the quiet days of a closed one', async () => {
      const of = await conversation();
      await closedDeal(of, ago(3 * DAY));
      await customerMessage(of, ago(DAY));

      expect((await sweep.run({ at: NOW })).created).toBe(0);
    });

    it('opens one after the quiet days, facts from the closing, linked to the previous', async () => {
      const of = await conversation();
      const previous = await closedDeal(of, ago(10 * DAY));
      await customerMessage(of, ago(DAY));

      expect((await sweep.run({ at: NOW })).created).toBe(1);

      const row = await dealOf(of);
      expect(row).toMatchObject({
        stage: 'new_contact',
        previousDealId: previous.id,
        factsSince: ago(10 * DAY),
      });
    });

    it('reads the quiet days from the settings', async () => {
      const of = await conversation();
      await closedDeal(of, ago(3 * DAY));
      await customerMessage(of, ago(DAY));

      expect((await sweepWith({ 'crm.newDealQuietDays': 1 }).run({ at: NOW })).created).toBe(1);
    });

    it('opens one within the quiet days when the AI searched after the closing', async () => {
      const of = await conversation();
      await closedDeal(of, ago(DAY));
      await customerMessage(of, ago(HOUR));
      await toolCall(of, ago(30 * MINUTE), { name: 'suggest_destinations' });

      expect((await sweep.run({ at: NOW })).created).toBe(1);
      expect(await dealOf(of)).toMatchObject({ factsSince: ago(DAY) });
    });

    it('does not count a search before the closing', async () => {
      const of = await conversation();
      await toolCall(of, ago(2 * DAY), { name: 'search_tours' });
      await closedDeal(of, ago(DAY));
      await customerMessage(of, ago(HOUR));

      expect((await sweep.run({ at: NOW })).created).toBe(0);
    });

    it('opens none for an erased customer, and none for a test chat', async () => {
      const of = await conversation();
      await customerMessage(of, ago(HOUR));
      await db
        .update(customers)
        .set({ erasedAt: ago(MINUTE) })
        .where(eq(customers.id, of.customerId));
      const [run] = await db
        .insert(aiRuns)
        .values({
          model: 'gpt-6-luna',
          effort: 'low',
          source: 'test_chat',
          status: 'replied',
          finishedAt: NOW,
          durationMs: 1_000,
        })
        .returning({ id: aiRuns.id });
      await ai.toolCall(run!.id, { name: 'search_tours' });

      const outcome = await sweep.run({ at: NOW });

      expect(outcome).toMatchObject({ created: 0, leads: 0, read: 0, failed: 0 });
      expect(await db.select().from(deals)).toEqual([]);
    });
  });

  describe('a lead without a deal (step 1)', () => {
    it('links to the open deal, even a manager’s, leaving its stage', async () => {
      const of = await conversation();
      const open = await deal(of, {
        stage: 'discovery',
        stageSource: 'manager',
        factsSince: ago(HOUR),
      });
      const id = await lead(of, { createdAt: ago(30 * MINUTE) });

      const outcome = await sweep.run({ at: NOW });

      expect(outcome.leads).toBe(1);
      const [row] = await db.select().from(leads).where(eq(leads.id, id));
      expect(row?.dealId).toBe(open.id);
      expect(await dealRow(open.id)).toMatchObject({ stage: 'discovery', stageSource: 'manager' });
    });

    it('opens a deal at `lead`, from the earliest message', async () => {
      const of = await conversation();
      await customerMessage(of, ago(2 * HOUR));
      await lead(of, { createdAt: ago(30 * MINUTE) });

      const outcome = await sweep.run({ at: NOW });

      const row = await dealOf(of);
      expect(outcome).toMatchObject({ created: 1, leads: 1 });
      expect(row).toMatchObject({ stage: 'lead', factsSince: ago(2 * HOUR), stageChangedAt: NOW });
      expect((await historyOf(row!.id))[0]).toMatchObject({
        kind: 'created',
        fact: 'lead_created',
      });
    });

    it('opens one from the lead itself when no message is in the window', async () => {
      const of = await conversation();
      await lead(of, { createdAt: ago(30 * MINUTE) });

      await sweep.run({ at: NOW });

      expect(await dealOf(of)).toMatchObject({ factsSince: ago(30 * MINUTE) });
    });

    it('opens a new one after a closed deal, within the quiet days too', async () => {
      const of = await conversation();
      const previous = await closedDeal(of, ago(DAY));
      await lead(of, { createdAt: ago(HOUR) });

      await sweep.run({ at: NOW });

      expect(await dealOf(of)).toMatchObject({
        stage: 'lead',
        previousDealId: previous.id,
        factsSince: ago(DAY),
      });
    });

    it('leaves the lead of an erased customer, not counting it against the limit', async () => {
      const erased = await conversation();
      await lead(erased, { createdAt: ago(2 * HOUR) });
      await db
        .update(customers)
        .set({ erasedAt: ago(HOUR) })
        .where(eq(customers.id, erased.customerId));
      const live = await conversation();
      const id = await lead(live, { createdAt: ago(HOUR) });

      const outcome = await sweep.run({ at: NOW, limit: 1 });

      expect(outcome.leads).toBe(1);
      const [row] = await db.select().from(leads).where(eq(leads.id, id));
      expect(row?.dealId).not.toBeNull();
      const [other] = await db.select().from(leads).where(eq(leads.customerId, erased.customerId));
      expect(other?.dealId).toBeNull();
      expect(await dealOf(erased)).toBeUndefined();
    });
  });

  describe('the stage of an open deal (section 5.2)', () => {
    it('moves by every fact, with the time of the fact in the history', async () => {
      const of = await conversation();
      const open = await deal(of);

      await reply(of, ago(5 * HOUR));
      await sweep.run({ at: NOW });
      expect(await dealRow(open.id)).toMatchObject({
        stage: 'discovery',
        stageChangedAt: ago(5 * HOUR),
      });

      await showOffer(of, ago(4 * HOUR));
      await sweep.run({ at: after(MINUTE) });
      expect(await dealRow(open.id)).toMatchObject({ stage: 'offers_shown' });

      await toolCall(of, ago(3 * HOUR), { name: 'get_offer_details' });
      await sweep.run({ at: after(2 * MINUTE) });
      expect(await dealRow(open.id)).toMatchObject({ stage: 'tour_chosen' });

      await lead(of, { createdAt: ago(2 * HOUR) });
      await sweep.run({ at: after(3 * MINUTE) });
      expect(await dealRow(open.id)).toMatchObject({
        stage: 'lead',
        stageChangedAt: ago(2 * HOUR),
      });
      expect(await historyOf(open.id)).toMatchObject([
        {
          kind: 'stage',
          at: ago(5 * HOUR),
          fromStage: 'new_contact',
          toStage: 'discovery',
          fact: 'ai_or_manager_reply',
          actor: 'auto',
        },
        { kind: 'stage', at: ago(4 * HOUR), toStage: 'offers_shown', fact: 'offers_shown' },
        { kind: 'stage', at: ago(3 * HOUR), toStage: 'tour_chosen', fact: 'offer_chosen' },
        { kind: 'stage', at: ago(2 * HOUR), toStage: 'lead', fact: 'lead_created' },
      ]);
    });

    it.each([
      ['sent', true],
      ['queued', false],
      ['failed', false],
    ] as const)('counts a reply %s: %s', async (status, moved) => {
      const of = await conversation();
      const open = await deal(of);
      await reply(of, ago(HOUR), status);

      await sweep.run({ at: NOW });

      expect((await dealRow(open.id)).stage).toBe(moved ? 'discovery' : 'new_contact');
    });

    it('counts a manager’s reply (from the phone it has no manager id)', async () => {
      const of = await conversation();
      const open = await deal(of);
      await reply(of, ago(HOUR), 'sent', 'manager');

      await sweep.run({ at: NOW });

      expect((await dealRow(open.id)).stage).toBe('discovery');
    });

    it.each([
      ['get_offer_details', 'ok', { status: 'found' }, true],
      ['get_offer_details', 'error', { error: 'x' }, false],
      ['create_lead', 'ok', { status: 'price_changed' }, true],
      ['create_lead', 'ok', { status: 'unavailable' }, true],
      ['create_lead', 'ok', { status: 'created' }, false],
    ] as const)('takes %s %s %j as a chosen tour: %s', async (name, status, output, chosen) => {
      const of = await conversation();
      const open = await deal(of);
      await toolCall(of, ago(HOUR), { name, status, output });

      await sweep.run({ at: NOW });

      expect((await dealRow(open.id)).stage).toBe(chosen ? 'tour_chosen' : 'new_contact');
    });

    it('takes no fact older than facts_since', async () => {
      const of = await conversation();
      const open = await deal(of, { factsSince: ago(HOUR) });
      await reply(of, ago(2 * HOUR));

      await sweep.run({ at: NOW });

      expect((await dealRow(open.id)).stage).toBe('new_contact');
    });

    it('never moves a deal at `booked` or later, automatic or not', async () => {
      const of = await conversation();
      const open = await deal(of, { stage: 'booked', factsSince: ago(2 * HOUR) });
      await lead(of, { createdAt: ago(HOUR), dealId: open.id });

      await sweep.run({ at: NOW });

      expect((await dealRow(open.id)).stage).toBe('booked');
    });

    it('never reads a closed deal', async () => {
      const of = await conversation();
      const closed = await closedDeal(of, ago(DAY));

      await sweep.run({ at: NOW });

      expect((await dealRow(closed.id)).syncedAt).toBeNull();
    });
  });

  describe('the manager is above the AI (section 5.4)', () => {
    it('leaves a manager’s stage alone, whatever the facts', async () => {
      const of = await conversation();
      const open = await deal(of, {
        stage: 'offers_shown',
        stageSource: 'manager',
        factsSince: ago(2 * HOUR),
      });
      await lead(of, { createdAt: ago(HOUR) });

      await sweep.run({ at: NOW });

      expect(await dealRow(open.id)).toMatchObject({
        stage: 'offers_shown',
        stageSource: 'manager',
      });
    });

    it('«Вернуть AI» gives the stage back; a fact before the manager does not move it', async () => {
      const of = await conversation({ mode: 'ai', modeChangedAt: ago(HOUR) });
      const open = await deal(of, {
        stage: 'discovery',
        stageSource: 'manager',
        factsSince: ago(2 * HOUR),
      });
      await showOffer(of, ago(3 * HOUR));

      await sweep.run({ at: NOW });

      expect(await dealRow(open.id)).toMatchObject({ stage: 'discovery', stageSource: 'auto' });

      await showOffer(of, ago(30 * MINUTE));
      await sweep.run({ at: after(MINUTE) });

      expect((await dealRow(open.id)).stage).toBe('offers_shown');
    });

    it('keeps the stage while the AI was on already before the manager set it', async () => {
      const of = await conversation({ mode: 'ai', modeChangedAt: ago(3 * HOUR) });
      const open = await deal(of, {
        stage: 'discovery',
        stageSource: 'manager',
        factsSince: ago(2 * HOUR),
      });

      await sweep.run({ at: NOW });

      expect((await dealRow(open.id)).stageSource).toBe('manager');
    });
  });

  describe('the reading window (section 5.1, К1)', () => {
    it('catches a message that became `sent` after a run without touching the conversation', async () => {
      const T = new Date();
      const of = await conversation();
      await customerMessage(of, new Date(T.getTime() - 2 * MINUTE));
      await sweep.run({ at: T });
      const open = (await dealOf(of))!;

      await reply(of, new Date(T.getTime() - MINUTE), 'queued');
      await sweep.run({ at: new Date(T.getTime() + 10_000) });
      expect((await dealRow(open.id)).stage).toBe('new_contact');

      await db.update(messages).set({ status: 'sent' }).where(eq(messages.status, 'queued'));
      const outcome = await sweep.run({ at: new Date(T.getTime() + 70_000) });

      expect(outcome.moved).toBe(1);
      expect((await dealRow(open.id)).stage).toBe('discovery');
    });

    it('writes synced_at at every read and lets the deal leave the window', async () => {
      const T = new Date();
      const of = await conversation();
      const open = await deal(of);

      expect((await sweep.run({ at: T })).read).toBe(1);
      expect((await dealRow(open.id)).syncedAt).toEqual(T);

      const second = new Date(T.getTime() + 200_000);
      expect((await sweep.run({ at: second })).read).toBe(1);
      expect((await dealRow(open.id)).syncedAt).toEqual(second);

      const third = new Date(T.getTime() + 600_000);
      expect((await sweep.run({ at: third })).read).toBe(0);
      expect((await dealRow(open.id)).syncedAt).toEqual(second);
    });

    it('reads a deal again as soon as its lead is linked', async () => {
      const T = new Date();
      const of = await conversation();
      const open = await deal(of, { syncedAt: new Date(T.getTime() + 600_000) });
      await lead(of, { createdAt: new Date(T.getTime() - HOUR) });

      const outcome = await sweep.run({ at: new Date(T.getTime() + 601_000) });

      expect(outcome).toMatchObject({ leads: 1, read: 1, moved: 1 });
      expect((await dealRow(open.id)).stage).toBe('lead');
    });
  });

  describe('the place, the dates and the sum (section 5.3)', () => {
    it('takes them from the last search of the deal', async () => {
      const of = await conversation();
      const open = await deal(of);
      await toolCall(of, ago(2 * HOUR), {
        name: 'search_tours',
        input: {
          country: 'Китай',
          destination: 'Хайнань',
          check_in_from: '2026-12-01',
          check_in_to: '2026-12-31',
        },
      });
      await toolCall(of, ago(HOUR), {
        name: 'search_tours',
        input: {
          country: 'Турция',
          destination: null,
          check_in_from: '2027-01-05',
          check_in_to: '2027-01-15',
        },
      });

      await sweep.run({ at: NOW });

      expect(await dealRow(open.id)).toMatchObject({
        destination: 'Турция',
        tripFrom: '2027-01-05',
        tripTo: '2027-01-15',
      });
    });

    it('never writes a place that is not Cyrillic, and takes no failed search', async () => {
      const of = await conversation();
      const open = await deal(of);
      await toolCall(of, ago(2 * HOUR), {
        name: 'search_tours',
        input: { country: 'Турция' },
        status: 'error',
        output: { error: 'x' },
      });
      await toolCall(of, ago(HOUR), {
        name: 'search_tours',
        input: { country: 'Turkey', destination: 'Antalya' },
      });

      await sweep.run({ at: NOW });

      expect((await dealRow(open.id)).destination).toBeNull();
    });

    it('takes no search older than facts_since', async () => {
      const of = await conversation();
      const open = await deal(of, { factsSince: ago(HOUR) });
      await toolCall(of, ago(2 * HOUR), { name: 'search_tours', input: { country: 'Турция' } });

      await sweep.run({ at: NOW });

      expect((await dealRow(open.id)).destination).toBeNull();
    });

    it('fills them from the main lead, the paid one over a newer one', async () => {
      const of = await conversation();
      const open = await deal(of, { stage: 'lead' });
      await lead(of, {
        dealId: open.id,
        status: 'paid',
        priceAtRecheck: 1_500,
        createdAt: ago(2 * HOUR),
      });
      await lead(of, { dealId: open.id, priceAtRecheck: 900, createdAt: ago(HOUR) });

      await sweep.run({ at: NOW });

      expect(await dealRow(open.id)).toMatchObject({
        amount: 1_500,
        currency: 'USD',
        tripFrom: '2026-11-03',
        tripTo: '2026-11-10',
        destination: 'Кемер',
      });
    });

    it('writes none of it after a manager changed them', async () => {
      const of = await conversation();
      const open = await deal(of, { detailsByManager: true, destination: 'Сочи' });
      await lead(of, { dealId: open.id, createdAt: ago(HOUR) });

      await sweep.run({ at: NOW });

      expect(await dealRow(open.id)).toMatchObject({
        destination: 'Сочи',
        amount: null,
        tripFrom: null,
      });
    });
  });

  describe('the assignee and the conversation of a deal (section 5.5)', () => {
    const manager = async () => {
      const { rows } = await db.execute<{ id: string }>(
        sql`INSERT INTO managers (email, name, password_hash, role)
            VALUES (${`${crypto.randomUUID()}@example.test`}, 'Менеджер', 'x', 'manager') RETURNING id`,
      );
      return rows[0]!.id;
    };

    it('takes the manager of the conversation, with an event', async () => {
      const managerId = await manager();
      const of = await conversation({ assignedManagerId: managerId });
      const open = await deal(of);

      await sweep.run({ at: NOW });

      expect((await dealRow(open.id)).assignedManagerId).toBe(managerId);
      expect(await historyOf(open.id)).toMatchObject([
        { kind: 'assigned', actor: 'auto', managerId },
      ]);
    });

    it('never replaces an assignee', async () => {
      const managerId = await manager();
      const other = await manager();
      const of = await conversation({ assignedManagerId: managerId });
      const open = await deal(of, { assignedManagerId: other });

      await sweep.run({ at: NOW });

      expect((await dealRow(open.id)).assignedManagerId).toBe(other);
    });

    it('follows the customer to the conversation written to last, and its facts', async () => {
      const first = await conversation();
      const open = await deal(first);
      const second = await conversation({ customerId: first.customerId, channel: 'instagram' });
      await customerMessage(first, ago(2 * HOUR));
      await customerMessage(second, ago(HOUR));
      await reply(second, ago(30 * MINUTE));

      await sweep.run({ at: NOW });

      expect(await dealRow(open.id)).toMatchObject({
        conversationId: second.id,
        stage: 'discovery',
      });
    });
  });

  describe('failures and limits', () => {
    it('a failed deal stops nothing, is logged by code and id, and is read again', async () => {
      const bad = await conversation();
      const badDeal = await deal(bad);
      await reply(bad, ago(HOUR));
      const good = await conversation();
      const goodDeal = await deal(good);
      await reply(good, ago(HOUR));
      await pool.query(`
        CREATE FUNCTION sweep_fail_one() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF NEW.deal_id = '${badDeal.id}' THEN RAISE EXCEPTION 'text of the customer'; END IF;
          RETURN NEW;
        END $$;
        CREATE TRIGGER sweep_fail_one BEFORE INSERT ON deal_events
          FOR EACH ROW EXECUTE FUNCTION sweep_fail_one();
      `);

      const outcome = await sweep.run({ at: NOW });
      await pool.query(`
        DROP TRIGGER sweep_fail_one ON deal_events;
        DROP FUNCTION sweep_fail_one;
      `);

      expect(outcome).toMatchObject({ failed: 1 });
      expect((await dealRow(goodDeal.id)).stage).toBe('discovery');
      expect(await dealRow(badDeal.id)).toMatchObject({ stage: 'new_contact', syncedAt: null });
      expect(logged).toMatchObject([{ step: 'read', id: badDeal.id }]);
      expect(JSON.stringify(logged)).not.toContain('text of the customer');
    });

    it('never touches a deal of an erased customer', async () => {
      const of = await conversation();
      const open = await deal(of, { stage: 'lead' });
      await lead(of, { dealId: open.id, createdAt: ago(HOUR) });
      await reply(of, ago(HOUR));
      await db
        .update(customers)
        .set({ erasedAt: ago(MINUTE) })
        .where(eq(customers.id, of.customerId));

      const outcome = await sweep.run({ at: NOW });

      expect(outcome.read).toBe(0);
      expect(await dealRow(open.id)).toMatchObject({ syncedAt: null, amount: null });
    });

    it('stops at the limit, and when the job is taken away', async () => {
      const first = await conversation();
      await customerMessage(first, ago(HOUR));
      const second = await conversation();
      await customerMessage(second, ago(HOUR));

      expect(await sweep.run({ at: NOW, limit: 1 })).toMatchObject({ created: 1, stopped: true });
      expect(await sweep.run({ at: NOW, signal: AbortSignal.abort() })).toMatchObject({
        created: 0,
        stopped: true,
      });
    });

    it('gives counts only', async () => {
      expect(await sweep.run({ at: NOW })).toEqual({
        leads: 0,
        created: 0,
        read: 0,
        moved: 0,
        failed: 0,
        stopped: false,
      });
    });

    const oneQueryWaits = () =>
      vi.waitFor(
        async () => {
          const { rows } = await pool.query<{ n: number }>(
            `SELECT count(*)::int AS n FROM pg_stat_activity
             WHERE datname = current_database() AND wait_event_type = 'Lock'`,
          );
          expect(rows[0]!.n).toBe(1);
        },
        { timeout: 5_000, interval: 20 },
      );

    it('does not deadlock with a reply of the AI: its conversation locked, then the customer written', async () => {
      const of = await conversation();
      await customerMessage(of, ago(HOUR));
      const turn = await pool.connect();
      try {
        await turn.query('BEGIN');
        await turn.query('SELECT 1 FROM conversations WHERE id = $1 FOR UPDATE', [of.id]);
        const run = sweep.run({ at: NOW });
        await oneQueryWaits();
        await turn.query('UPDATE customers SET language = $1 WHERE id = $2', ['ru', of.customerId]);
        await turn.query('COMMIT');
        expect(await run).toMatchObject({ created: 1, failed: 0 });
      } finally {
        turn.release();
      }
    });

    it('does not deadlock with a message being stored: the customer written, then its conversation locked', async () => {
      const of = await conversation({ channel: 'instagram' });
      await customerMessage(of, ago(HOUR));
      const intake = await pool.connect();
      try {
        await intake.query('BEGIN');
        await intake.query('UPDATE customers SET name = $1 WHERE id = $2', ['Имя', of.customerId]);
        const run = sweep.run({ at: NOW });
        await oneQueryWaits();
        await intake.query('SELECT 1 FROM conversations WHERE id = $1 FOR UPDATE', [of.id]);
        await intake.query('COMMIT');
        expect(await run).toMatchObject({ created: 1, failed: 0 });
      } finally {
        intake.release();
      }
      const [row] = await db.select().from(customers).where(eq(customers.id, of.customerId));
      expect(row?.source).toBe('instagram');
    });

    it('waits for an erasure under way and opens nothing for its customer', async () => {
      const of = await conversation();
      await customerMessage(of, ago(HOUR));
      const erasure = await pool.connect();
      try {
        await erasure.query('BEGIN');
        await erasure.query('SELECT 1 FROM customers WHERE id = $1 FOR UPDATE', [of.customerId]);
        const run = sweep.run({ at: NOW });
        await oneQueryWaits();
        await erasure.query('UPDATE customers SET erased_at = now() WHERE id = $1', [
          of.customerId,
        ]);
        await erasure.query('COMMIT');
        expect(await run).toMatchObject({ created: 0, failed: 0 });
      } finally {
        erasure.release();
      }
      const { rowCount } = await pool.query('SELECT 1 FROM deals WHERE customer_id = $1', [
        of.customerId,
      ]);
      expect(rowCount).toBe(0);
    });
  });
});
