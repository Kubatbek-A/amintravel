import { randomUUID } from 'node:crypto';
import { DEAL_EVENTS_MAX, DEAL_NOTES_MAX, DealCardSchema } from '@amin/contracts';
import { eq, sql } from 'drizzle-orm';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { createDb, type Db } from '../src/db/client.js';
import { runMigrations } from '../src/db/migrate.js';
import {
  conversations,
  customerNotes,
  customers,
  dealEvents,
  deals,
  type NewDeal,
  leads,
  managers,
  suppliers,
} from '../src/db/schema.js';
import { DealCardReader } from '../src/deals/deal-card-reader.js';
import { DealsReader } from '../src/deals/deals-reader.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { LeadFixtures } from './support/lead-fixtures.js';

const NOW = Date.now();
const MINUTE = 60_000;
const ago = (ms: number) => new Date(NOW - ms);

/** The card of a deal (stage 8, part 3), in a database of its own. */
describe('the card of a deal', () => {
  let databaseName: string;
  let pool: pg.Pool;
  let db: Db;
  let card: DealCardReader;
  let fixtures: LeadFixtures;
  let supplierId: string;
  let managerId: string;

  const newCustomer = async (values: Partial<typeof customers.$inferInsert> = {}) => {
    const [customer] = await db
      .insert(customers)
      .values({ name: 'Айгуль', phone: '996555123456', ...values })
      .returning({ id: customers.id });
    return customer!.id;
  };

  const newConversation = async (customerId: string, channel: 'whatsapp' | 'instagram') => {
    const [conversation] = await db
      .insert(conversations)
      .values({ customerId, channel, mode: 'ai', lastMessageAt: ago(MINUTE) })
      .returning({ id: conversations.id, customerId: conversations.customerId });
    return conversation!;
  };

  const newDeal = async (
    conversation: { id: string; customerId: string },
    // `assignedManagerId` — the holder of the customer (stage 10, part 57).
    { assignedManagerId, ...values }: Partial<NewDeal> & { assignedManagerId?: string } = {},
  ) => {
    if (assignedManagerId !== undefined) {
      await db
        .update(customers)
        .set({ managerId: assignedManagerId })
        .where(eq(customers.id, conversation.customerId));
    }
    const [deal] = await db
      .insert(deals)
      .values({
        customerId: conversation.customerId,
        conversationId: conversation.id,
        stage: 'lead',
        factsSince: ago(60 * MINUTE),
        ...values,
      })
      .returning({ id: deals.id });
    return deal!.id;
  };

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    databaseName = database.name;
    await runMigrations(database.url);
    pool = new pg.Pool({ connectionString: database.url, max: 8 });
    db = createDb(pool);
    card = new DealCardReader(db, new DealsReader(db));
    fixtures = new LeadFixtures(db, 'card-');
    const [supplier] = await db.select({ id: suppliers.id }).from(suppliers);
    supplierId = supplier!.id;
    const [manager] = await db
      .insert(managers)
      .values({ username: 'deal-card', name: 'Менеджер', passwordHash: 'x', role: 'manager' })
      .returning({ id: managers.id });
    managerId = manager!.id;
  }, 60_000);

  beforeEach(async () => {
    await db.execute(sql`TRUNCATE customers CASCADE`);
  });

  afterAll(async () => {
    await pool.end();
    await dropDatabase(inject('adminUrl'), databaseName);
  });

  it('has no card of a deal that does not exist', async () => {
    expect(await card.card(randomUUID())).toBeUndefined();
  });

  it('shows the deal as the list does, with what only the card has', async () => {
    const customerId = await newCustomer();
    const conversation = await newConversation(customerId, 'whatsapp');
    const previous = await newDeal(conversation, {
      stage: 'lost',
      lostReason: 'other',
      lostFromStage: 'lead',
      lostComment: 'Передумал',
      closedAt: ago(MINUTE),
    });
    const id = await newDeal(conversation, {
      previousDealId: previous,
      detailsByManager: true,
      touchedAt: ago(5 * MINUTE),
      assignedManagerId: managerId,
    });

    const view = DealCardSchema.parse(await card.card(id));
    const lost = DealCardSchema.parse(await card.card(previous));

    expect(view).toMatchObject({
      id,
      stage: 'lead',
      previousDealId: previous,
      detailsByManager: true,
      touchedAt: ago(5 * MINUTE).toISOString(),
      assignedManager: { id: managerId, name: 'Менеджер' },
      customer: { id: customerId, name: 'Айгуль', phone: '996555123456' },
      lostComment: null,
      lostFromStage: null,
    });
    expect(lost).toMatchObject({
      stage: 'lost',
      lostReason: 'other',
      lostComment: 'Передумал',
      lostFromStage: 'lead',
    });
  });

  it('lists every conversation of the customer', async () => {
    const customerId = await newCustomer();
    const whatsapp = await newConversation(customerId, 'whatsapp');
    const instagram = await newConversation(customerId, 'instagram');
    await db
      .update(conversations)
      .set({ status: 'closed' })
      .where(eq(conversations.id, instagram.id));
    const id = await newDeal(whatsapp);

    const view = await card.card(id);

    expect(view!.conversations).toEqual([
      // The name of the number of WhatsApp (stage 10, part 54).
      { id: instagram.id, channel: 'instagram', status: 'closed', numberName: null },
      { id: whatsapp.id, channel: 'whatsapp', status: 'open', numberName: 'Основной' },
    ]);
  });

  describe('the leads of the deal', () => {
    const leadsOf = async (statuses: readonly ('new' | 'booked' | 'paid' | 'cancelled')[]) => {
      const customerId = await newCustomer();
      const conversation = await newConversation(customerId, 'whatsapp');
      const id = await newDeal(conversation);
      const offerIds = await fixtures.offers(supplierId, statuses.length);
      const leadIds: string[] = [];
      // Index 0 is the oldest lead.
      for (const [index, status] of statuses.entries()) {
        leadIds.push(
          await fixtures.lead(conversation, offerIds[index]!, {
            status,
            dealId: id,
            createdAt: ago((statuses.length - index) * MINUTE),
          }),
        );
      }
      return { id, leadIds };
    };

    it('takes the newest paid lead as the main one, newest first in the list', async () => {
      const { id, leadIds } = await leadsOf(['paid', 'paid', 'new']);

      const view = await card.card(id);

      expect(view!.mainLeadId).toBe(leadIds[1]);
      expect(view!.leads.map((lead) => lead.id)).toEqual([leadIds[2], leadIds[1], leadIds[0]]);
    });

    it('takes the newest not cancelled lead when none is paid', async () => {
      const { id, leadIds } = await leadsOf(['booked', 'new', 'cancelled']);

      expect((await card.card(id))!.mainLeadId).toBe(leadIds[1]);
    });

    it('has no main lead when all are cancelled, or when there are none', async () => {
      const { id } = await leadsOf(['cancelled']);
      const customerId = await newCustomer();
      const empty = await newDeal(await newConversation(customerId, 'whatsapp'));

      expect((await card.card(id))!.mainLeadId).toBeNull();
      expect(await card.card(empty)).toMatchObject({ mainLeadId: null, leads: [] });
    });

    it('shows a lead shortly, the price of the recheck first, without the name and the number', async () => {
      const { id, leadIds } = await leadsOf(['new']);
      await db
        .update(leads)
        .set({ priceAtRecheck: 1234, customerName: 'Секретное имя', phone: '996700000001' })
        .where(eq(leads.id, leadIds[0]!));

      const view = await card.card(id);

      expect(view!.leads[0]).toMatchObject({
        id: leadIds[0],
        status: 'new',
        hotel: 'Hotel 1',
        resort: 'Кемер',
        checkIn: '2026-11-03',
        nights: 7,
        price: 1234,
        currency: 'USD',
      });
      expect(JSON.stringify(view!.leads)).not.toMatch(/Секретное|996700000001/);
    });

    it('does not show the leads of another deal of the customer', async () => {
      const customerId = await newCustomer();
      const conversation = await newConversation(customerId, 'whatsapp');
      const first = await newDeal(conversation, {
        stage: 'lost',
        lostReason: 'other',
        lostFromStage: 'lead',
        closedAt: ago(MINUTE),
      });
      const second = await newDeal(conversation);
      const [offerId] = await fixtures.offers(supplierId);
      await fixtures.lead(conversation, offerId!, { dealId: first });

      expect((await card.card(second))!.leads).toEqual([]);
    });
  });

  it('shows the notes of the customer, newest first, the deal each was written on', async () => {
    const customerId = await newCustomer();
    const conversation = await newConversation(customerId, 'whatsapp');
    const id = await newDeal(conversation);
    await db.insert(customerNotes).values([
      { customerId, dealId: id, managerId, text: 'На сделке', createdAt: ago(2 * MINUTE) },
      { customerId, text: 'На клиенте', createdAt: ago(MINUTE) },
    ]);

    const view = await card.card(id);

    expect(view!.notes).toMatchObject([
      { text: 'На клиенте', dealId: null, manager: null },
      { text: 'На сделке', dealId: id, manager: { id: managerId, name: 'Менеджер' } },
    ]);
  });

  it('bounds the notes to the latest ones', async () => {
    const customerId = await newCustomer();
    const conversation = await newConversation(customerId, 'whatsapp');
    const id = await newDeal(conversation);
    await db.insert(customerNotes).values(
      Array.from({ length: DEAL_NOTES_MAX + 3 }, (_, index) => ({
        customerId,
        text: `Заметка ${index}`,
        createdAt: ago((DEAL_NOTES_MAX + 3 - index) * MINUTE),
      })),
    );

    const view = await card.card(id);

    expect(view!.notes).toHaveLength(DEAL_NOTES_MAX);
    expect(view!.notes[0]!.text).toBe(`Заметка ${DEAL_NOTES_MAX + 2}`);
    expect(view!.notes.at(-1)!.text).toBe('Заметка 3');
  });

  it('shows the latest entries of the history, oldest first', async () => {
    const customerId = await newCustomer();
    const conversation = await newConversation(customerId, 'whatsapp');
    const id = await newDeal(conversation);
    await db.insert(dealEvents).values(
      Array.from({ length: DEAL_EVENTS_MAX + 2 }, (_, index) => ({
        dealId: id,
        at: ago((DEAL_EVENTS_MAX + 2 - index) * MINUTE),
        kind: 'stage' as const,
        actor: 'auto' as const,
        fromStage: 'new_contact' as const,
        toStage: 'discovery' as const,
        fact: 'ai_or_manager_reply' as const,
        comment: `Запись ${index}`,
      })),
    );

    const view = await card.card(id);

    expect(view!.events).toHaveLength(DEAL_EVENTS_MAX);
    expect(view!.events[0]).toMatchObject({
      comment: 'Запись 2',
      kind: 'stage',
      actor: 'auto',
      manager: null,
      fromStage: 'new_contact',
      toStage: 'discovery',
      fact: 'ai_or_manager_reply',
    });
    expect(view!.events.at(-1)!.comment).toBe(`Запись ${DEAL_EVENTS_MAX + 1}`);
  });

  it('shows the deal of an erased customer without names and number', async () => {
    const customerId = await newCustomer({ name: null, phone: null, erasedAt: ago(MINUTE) });
    const conversation = await newConversation(customerId, 'whatsapp');
    const id = await newDeal(conversation);

    const view = DealCardSchema.parse(await card.card(id));

    expect(view.customer).toMatchObject({ name: null, phone: null, avatarUrl: null });
    expect(view.customer.erasedAt).toBe(ago(MINUTE).toISOString());
    expect(view.notes).toEqual([]);
  });
});
