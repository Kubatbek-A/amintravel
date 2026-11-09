import { randomUUID } from 'node:crypto';
import { RealtimeEventSchema } from '@amin/contracts';
import { eq, inArray } from 'drizzle-orm';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it, vi } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { CHANGES_CHANNEL } from '../src/db/change-notifications.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { conversations, customerNotes, customers, customerTags, deals } from '../src/db/schema.js';

/** The announcements of the CRM (migration 0046): ids only, and not for `synced_at` alone. */
describe('the announcements of the deals and the customers', () => {
  let pool: pg.Pool;
  let db: Db;
  let listener: pg.Client;
  const received: Record<string, unknown>[] = [];
  const created: string[] = [];

  /** Everything announced so far; a marker sent after it comes after it. */
  const announced = async () => {
    const marker = randomUUID();
    await pool.query('SELECT pg_notify($1, $2)', [CHANGES_CHANNEL, JSON.stringify({ marker })]);
    await vi.waitFor(() => expect(received).toContainEqual({ marker }));
    return received.filter((event) => !('marker' in event));
  };

  const owner = async () => {
    const [customer] = await db.insert(customers).values({}).returning({ id: customers.id });
    created.push(customer!.id);
    const [conversation] = await db
      .insert(conversations)
      .values({ customerId: customer!.id, channel: 'whatsapp', mode: 'ai' })
      .returning({ id: conversations.id });
    return { customerId: customer!.id, conversationId: conversation!.id };
  };
  const deal = async (who: { customerId: string; conversationId: string }) => {
    const [row] = await db
      .insert(deals)
      .values({ ...who, stage: 'new_contact', factsSince: new Date() })
      .returning({ id: deals.id });
    return row!.id;
  };

  beforeAll(async () => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    listener = new pg.Client({ connectionString: inject('databaseUrl') });
    await listener.connect();
    listener.on('notification', (notification) => {
      if (notification.channel !== CHANGES_CHANNEL) return;
      received.push(JSON.parse(notification.payload ?? 'null') as Record<string, unknown>);
    });
    await listener.query(`LISTEN ${CHANGES_CHANNEL}`);
  });

  afterEach(async () => {
    if (created.length > 0) {
      await db.delete(customerNotes).where(inArray(customerNotes.customerId, created));
      await db.delete(deals).where(inArray(deals.customerId, created));
      await db.delete(conversations).where(inArray(conversations.customerId, created));
      await db.delete(customers).where(inArray(customers.id, created));
      created.length = 0;
    }
    await announced();
    received.length = 0;
  });

  afterAll(async () => {
    await listener.end();
    await pool.end();
  });

  const ofDeals = (events: Record<string, unknown>[]) =>
    events.filter((event) => String(event['type']).startsWith('deal.'));

  it('announces a new deal and its changes by ids the panel can read', async () => {
    const who = await owner();
    const id = await deal(who);
    await db.update(deals).set({ stage: 'discovery' }).where(eq(deals.id, id));

    const events = ofDeals(await announced());

    expect(events).toEqual([
      { type: 'deal.created', dealId: id, customerId: who.customerId },
      { type: 'deal.updated', dealId: id, customerId: who.customerId },
    ]);
    for (const event of events) expect(RealtimeEventSchema.parse(event)).toEqual(event);
  });

  it('says nothing when only `synced_at` changed, and speaks when something else did too', async () => {
    const who = await owner();
    const id = await deal(who);
    await announced();
    received.length = 0;

    await db.update(deals).set({ syncedAt: new Date() }).where(eq(deals.id, id));
    expect(ofDeals(await announced())).toEqual([]);

    await db
      .update(deals)
      .set({ syncedAt: new Date(Date.now() + 1_000), stage: 'lead' })
      .where(eq(deals.id, id));
    expect(ofDeals(await announced())).toEqual([
      { type: 'deal.updated', dealId: id, customerId: who.customerId },
    ]);
  });

  it('says nothing of an update that changes no value', async () => {
    const id = await deal(await owner());
    await announced();
    received.length = 0;

    await db.update(deals).set({ stage: 'new_contact' }).where(eq(deals.id, id));

    expect(ofDeals(await announced())).toEqual([]);
  });

  it('announces a note and a tag, added or removed, by the customer alone', async () => {
    const who = await owner();
    const expected = { type: 'customer.updated', customerId: who.customerId };
    const customerEvents = async () =>
      (await announced()).filter((event) => event['type'] === 'customer.updated');

    const [note] = await db
      .insert(customerNotes)
      .values({ customerId: who.customerId, text: 'Хочет в Анталью' })
      .returning({ id: customerNotes.id });
    expect(await customerEvents()).toEqual([expected]);
    received.length = 0;

    await db.delete(customerNotes).where(eq(customerNotes.id, note!.id));
    expect(await customerEvents()).toEqual([expected]);
    received.length = 0;

    await db.insert(customerTags).values({ customerId: who.customerId, tag: 'vip' });
    expect(await customerEvents()).toEqual([expected]);
    received.length = 0;

    await db.delete(customerTags).where(eq(customerTags.customerId, who.customerId));
    expect(await customerEvents()).toEqual([expected]);
    expect(RealtimeEventSchema.parse(expected)).toEqual(expected);
  });
});
