import {
  CustomerHolderResponseSchema,
  LeadsResponseSchema,
  ManagersErrorCode,
  UnheldCustomersResponseSchema,
} from '@amin/contracts';
import { eq } from 'drizzle-orm';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { MIGRATIONS_SCHEMA, MIGRATIONS_TABLE, runMigrations } from '../src/db/migrate.js';
import { claimCustomer } from '../src/customers/customer-holder.js';
import { conversations, customerChanges, managers, messages } from '../src/db/schema.js';
import { signIn } from './support/auth.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { DealSeed } from './support/deal-seed.js';
import { DealWorld } from './support/deal-world.js';
import { migrationsUpTo } from './support/migrations.js';

/**
 * One holder of a customer (stage 10, part 57; task 10, item 13): «Взять себе» by two at once, the
 * list «Без ответственного» and its filters, a holder shown everywhere, a switch-off that hands the
 * customers over. The change in a deal, a return to the AI, a reply of another manager and a merge
 * are in the tests of their sections (deal-changes-api, conversation-modes, conversations-api,
 * customer-merge-api).
 */
describe('the holder of a customer', () => {
  let world: DealWorld;

  const put = (customerId: string, body: object, as = world.manager) =>
    world.call('PUT', `/customers/${customerId}/manager`, { as, body });

  beforeAll(async () => {
    world = await DealWorld.create(inject('adminUrl'));
  }, 60_000);

  afterAll(async () => {
    await world.close();
  });

  it('«Взять себе» by two at once: the first takes the customer, the second is told who', async () => {
    const deal = await world.deal('lead', ['new']);

    const [mine, theirs] = await Promise.all([
      put(deal.customerId, { managerId: world.manager.manager.id, expected: null }),
      put(deal.customerId, { managerId: world.admin.manager.id, expected: null }, world.admin),
    ]);

    const outcomes = [mine, theirs].map((response) => {
      expect(response.statusCode).toBe(200);
      return CustomerHolderResponseSchema.parse(response.json());
    });
    expect(outcomes.map((outcome) => outcome.outcome).sort()).toEqual(['changed', 'held']);
    const holder = await world.holderOf(deal.customerId);
    expect(outcomes.every((outcome) => outcome.holder?.id === holder)).toBe(true);
    const history = await world.db
      .select()
      .from(customerChanges)
      .where(eq(customerChanges.customerId, deal.customerId));
    expect(history.filter((entry) => entry.field === 'manager')).toHaveLength(1);
  });

  it('a holder taken from another with what the manager saw, and refused for an unknown one', async () => {
    const deal = await world.deal('lead', [], { assignedManagerId: world.admin.manager.id });

    const taken = await put(deal.customerId, {
      managerId: world.manager.manager.id,
      expected: world.admin.manager.id,
    });
    expect(CustomerHolderResponseSchema.parse(taken.json())).toMatchObject({
      outcome: 'changed',
      holder: { id: world.manager.manager.id },
    });

    const unknown = await put(deal.customerId, { managerId: crypto.randomUUID() });
    expect(unknown.statusCode).toBe(422);
  });

  it('a customer with a lead nobody holds is in «Без ответственного» and its filters, until taken', async () => {
    const deal = await world.deal('lead', ['new']);
    await world.db
      .update(conversations)
      .set({ mode: 'human', modeChangedAt: new Date(), lastMessageAt: new Date() })
      .where(eq(conversations.id, deal.conversation.id));
    const unheld = async () =>
      UnheldCustomersResponseSchema.parse((await world.call('GET', '/customers/unheld')).json());
    const leadIds = async (query: string) =>
      LeadsResponseSchema.parse((await world.call('GET', `/leads${query}`)).json()).leads.map(
        (lead) => lead.id,
      );
    const conversationIds = async (filter: string) =>
      (await world.call('GET', `/conversations?filter=${filter}`))
        .json<{ conversations: { id: string }[] }>()
        .conversations.map((conversation) => conversation.id);

    const before = await unheld();
    expect(before.customers.find((item) => item.customer.id === deal.customerId)).toMatchObject({
      reason: 'lead',
      dealId: deal.id,
      conversationId: deal.conversation.id,
    });
    expect(before.count).toBeGreaterThanOrEqual(1);
    expect(await leadIds('?holder=none')).toContain(deal.leadIds[0]);
    expect(await conversationIds('unheld')).toContain(deal.conversation.id);

    await put(deal.customerId, { managerId: world.manager.manager.id, expected: null });

    const after = await unheld();
    expect(after.customers.map((item) => item.customer.id)).not.toContain(deal.customerId);
    expect(await leadIds('?holder=none')).not.toContain(deal.leadIds[0]);
    expect(await leadIds('?holder=mine')).toContain(deal.leadIds[0]);
    expect(await conversationIds('mine')).toContain(deal.conversation.id);
  });

  it('a customer answered from the phone after their last word does not wait for a holder, until they write again (stage 10, part 103)', async () => {
    const conversation = await world.fixtures.conversation({ name: 'С телефона' });
    const lastWord = new Date(Date.now() - 60_000);
    await world.db
      .update(conversations)
      .set({
        mode: 'human',
        modeChangedAt: lastWord,
        lastCustomerMessageAt: lastWord,
        lastMessageAt: lastWord,
      })
      .where(eq(conversations.id, conversation.id));
    const waiting = async () =>
      UnheldCustomersResponseSchema.parse(
        (await world.call('GET', '/customers/unheld')).json(),
      ).customers.map((item) => item.customer.id);
    const unheldChats = async () =>
      (await world.call('GET', '/conversations?filter=unheld'))
        .json<{ conversations: { id: string }[] }>()
        .conversations.map((item) => item.id);
    expect(await waiting()).toContain(conversation.customerId);

    // A message from the phone: no manager is known, nobody is given the customer.
    const answered = new Date();
    await world.db.insert(messages).values({
      conversationId: conversation.id,
      channel: 'whatsapp',
      direction: 'out',
      author: 'manager',
      type: 'text',
      text: 'Здравствуйте, это менеджер',
      status: 'sent',
      occurredAt: answered,
    });
    await world.db
      .update(conversations)
      .set({ lastMessageAt: answered })
      .where(eq(conversations.id, conversation.id));
    expect(await waiting()).not.toContain(conversation.customerId);
    expect(await unheldChats()).not.toContain(conversation.id);

    const again = new Date(answered.getTime() + 1_000);
    await world.db
      .update(conversations)
      .set({ lastCustomerMessageAt: again, lastMessageAt: again })
      .where(eq(conversations.id, conversation.id));
    expect(await waiting()).toContain(conversation.customerId);
  });

  it('a switch-off: refused while the manager holds customers, then they go to the one chosen', async () => {
    const leaving = await signIn(world.app, { role: 'manager' });
    const first = await world.deal('lead', [], { assignedManagerId: leaving.manager.id });
    const second = await world.deal('lead', [], { assignedManagerId: leaving.manager.id });
    const off = (body: object) =>
      world.call('PATCH', `/managers/${leaving.manager.id}`, { as: world.admin, body });

    const refused = await off({ active: false });
    expect(refused.statusCode).toBe(409);
    expect(world.codeOf(refused)).toBe(ManagersErrorCode.holdsCustomers);
    expect(await world.holderOf(first.customerId)).toBe(leaving.manager.id);

    const toSelf = await off({ active: false, customersTo: leaving.manager.id });
    expect(toSelf.statusCode).toBe(422);

    const done = await off({ active: false, customersTo: world.manager.manager.id });
    expect(done.statusCode).toBe(200);
    expect(await world.holderOf(first.customerId)).toBe(world.manager.manager.id);
    expect(await world.holderOf(second.customerId)).toBe(world.manager.manager.id);
  });

  it('a customer is not claimed for an account switched off', async () => {
    const gone = await signIn(world.app, { role: 'manager' });
    await world.db.update(managers).set({ active: false }).where(eq(managers.id, gone.manager.id));
    const deal = await world.deal('lead', []);

    const claimed = await world.db.transaction((tx) =>
      claimCustomer(tx as never, deal.customerId, gone.manager.id),
    );

    expect(claimed).toBe(false);
    expect(await world.holderOf(deal.customerId)).toBeNull();
  });

  it('a switch-off to nobody: the customers are in «Без ответственного»', async () => {
    const leaving = await signIn(world.app, { role: 'manager' });
    const deal = await world.deal('lead', [], { assignedManagerId: leaving.manager.id });

    const done = await world.call('PATCH', `/managers/${leaving.manager.id}`, {
      as: world.admin,
      body: { active: false, customersTo: null },
    });

    expect(done.statusCode).toBe(200);
    expect(await world.holderOf(deal.customerId)).toBeNull();
  });
});

/**
 * Migration 0115 (task 10, item 11): the holder of a customer from the open deal, else the newest
 * lead that has one, else the conversation; an active manager only; once.
 */
describe('migration 0115', () => {
  let name: string;
  let client: pg.Client;
  let expected: Record<string, string | null> = {};

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    name = database.name;
    const before = await migrationsUpTo('0096_sales_no_other_dates');
    try {
      await runMigrations(database.url, { migrationsFolder: before.folder });
    } finally {
      await before.remove();
    }
    client = new pg.Client({ connectionString: database.url });
    await client.connect();

    const seed = new DealSeed(client);
    const [dealHolder, leadHolder, chatHolder, gone] = [
      await seed.manager(),
      await seed.manager(),
      await seed.manager(),
      await seed.manager(),
    ];
    await client.query('UPDATE managers SET active = false WHERE id = $1', [gone]);
    const deal = async (
      customerId: string,
      conversationId: string,
      holder: string,
      stage: string,
    ) =>
      client.query(
        `INSERT INTO deals (customer_id, conversation_id, stage, facts_since, assigned_manager_id, closed_at)
         VALUES ($1, $2, $3, now(), $4, CASE WHEN $3 IN ('lost', 'returned') THEN now() END)`,
        [customerId, conversationId, stage, holder],
      );
    const holdConversation = (id: string, holder: string) =>
      client.query('UPDATE conversations SET assigned_manager_id = $2 WHERE id = $1', [id, holder]);

    // Each of them differs in the three places: the deal wins, then the lead, then the conversation.
    const byDeal = await seed.customer();
    const byDealChat = await seed.conversation(byDeal);
    await holdConversation(byDealChat, chatHolder);
    await seed.lead(byDeal, byDealChat, { assignedManagerId: leadHolder });
    await deal(byDeal, byDealChat, dealHolder, 'lead');

    const byLead = await seed.customer();
    const byLeadChat = await seed.conversation(byLead);
    await holdConversation(byLeadChat, chatHolder);
    await seed.lead(byLead, byLeadChat, { assignedManagerId: leadHolder });
    // A closed deal does not count.
    await deal(byLead, byLeadChat, dealHolder, 'returned');

    const byChat = await seed.customer();
    await holdConversation(await seed.conversation(byChat), chatHolder);

    // Switched off: the next place.
    const pastGone = await seed.customer();
    const pastGoneChat = await seed.conversation(pastGone);
    await holdConversation(pastGoneChat, chatHolder);
    await deal(pastGone, pastGoneChat, gone, 'lead');

    const nobody = await seed.customer();
    await seed.conversation(nobody);

    const erased = await seed.customer({ erasedAt: new Date() });
    await holdConversation(await seed.conversation(erased), chatHolder);

    expect((await runMigrations(database.url)).applied).toBeGreaterThanOrEqual(1);
    // Once more: nothing changes and no second entry of the history.
    await client.query(
      `DELETE FROM ${MIGRATIONS_SCHEMA}.${MIGRATIONS_TABLE} WHERE created_at = (SELECT max(created_at) FROM ${MIGRATIONS_SCHEMA}.${MIGRATIONS_TABLE})`,
    );
    expect(await runMigrations(database.url)).toEqual({ applied: 1 });

    expected = {
      [byDeal]: dealHolder,
      [byLead]: leadHolder,
      [byChat]: chatHolder,
      [pastGone]: chatHolder,
      [nobody]: null,
      [erased]: null,
    };
  }, 120_000);

  afterAll(async () => {
    await client.end();
    await dropDatabase(inject('adminUrl'), name);
  });

  it('gives each customer the holder of the first place that has an active one', async () => {
    const { rows } = await client.query<{ id: string; manager_id: string | null }>(
      'SELECT id, manager_id FROM customers WHERE id = ANY($1)',
      [Object.keys(expected)],
    );
    expect(Object.fromEntries(rows.map((row) => [row.id, row.manager_id]))).toEqual(expected);
  });

  it('writes one entry of the history for each holder given, by the system', async () => {
    const { rows } = await client.query<{ customer_id: string; count: number }>(
      `SELECT customer_id, count(*)::int AS count FROM customer_changes
        WHERE field = 'manager' AND manager_id IS NULL AND before IS NULL GROUP BY customer_id`,
    );
    const given = Object.entries(expected).filter(([, holder]) => holder !== null);
    expect(Object.fromEntries(rows.map((row) => [row.customer_id, row.count]))).toEqual(
      Object.fromEntries(given.map(([id]) => [id, 1])),
    );
  });
});
