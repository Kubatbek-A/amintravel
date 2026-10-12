import { randomBytes } from 'node:crypto';
import type { SearchQuery } from '@amin/contracts';
import { eq, inArray, like } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { ConversationOffers, offerLabel, offerNumberOf } from '../src/ai/conversation-offers.js';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { conversations, customers, offers, searches, suppliers } from '../src/db/schema.js';

const runId = randomBytes(3).toString('hex');
const HASH_PREFIX = `test-conversation-offers-${runId}-`;

const QUERY: SearchQuery = {
  departure: 'Бишкек',
  country: 'Турция',
  resorts: [],
  checkIn: { from: '2026-11-01', to: '2026-11-07' },
  nights: { from: 7, to: 10 },
  adults: 2,
  childrenAges: [],
  meals: [],
  stars: [],
};

describe('offerNumberOf', () => {
  it('reads T and a number from 1, in either case and with spaces around; nothing else', () => {
    expect(offerLabel(12)).toBe('T12');
    expect(['T1', 't7', ' T12 ', 'T0', 'X1', '1', 'T1.5', 'T-1', ''].map(offerNumberOf)).toEqual([
      1,
      7,
      12,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });
});

describe('the numbers of the offers a conversation was shown', () => {
  let pool: pg.Pool;
  let db: Db;
  let store: ConversationOffers;
  let kompasId: string;
  let counter = 0;
  const created: string[] = [];

  beforeAll(async () => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    store = new ConversationOffers(db, pool);
    const [kompas] = await db.select().from(suppliers).where(eq(suppliers.code, 'kompas'));
    kompasId = kompas!.id;
  });

  afterEach(async () => {
    await db.delete(searches).where(like(searches.queryHash, `${HASH_PREFIX}%`));
    if (created.length > 0) {
      await db.delete(conversations).where(inArray(conversations.customerId, created));
      await db.delete(customers).where(inArray(customers.id, created));
      created.length = 0;
    }
  });

  afterAll(async () => {
    await pool.end();
  });

  const newConversation = async (): Promise<string> => {
    const [customer] = await db.insert(customers).values({}).returning();
    created.push(customer!.id);
    const [conversation] = await db
      .insert(conversations)
      .values({ customerId: customer!.id, channel: 'whatsapp', mode: 'ai' })
      .returning();
    return conversation!.id;
  };
  /** A search with `count` offers named Hotel 1, Hotel 2, …: their ids, in order, and its own id. */
  const newOffers = async (count: number) => {
    const [search] = await db
      .insert(searches)
      .values({
        query: QUERY,
        queryHash: `${HASH_PREFIX}${(counter += 1)}`,
        partial: false,
        resultCount: count,
        supplierResults: [],
        durationMs: 10,
      })
      .returning({ id: searches.id });
    const rows = await db
      .insert(offers)
      .values(
        Array.from({ length: count }, (_, index) => ({
          searchId: search!.id,
          rank: index + 1,
          supplierId: kompasId,
          externalOfferId: `0x${counter}-${index}`,
          request: {},
          hotelExternalId: '1001',
          hotelName: `Hotel ${index + 1}`,
          resortExternalId: '50',
          resortName: 'Анталья',
          room: 'Standard',
          meal: 'AI',
          checkIn: '2026-11-01',
          nights: 7,
          adults: 2,
          price: 700 + index,
          currency: 'USD',
          hotelAvailability: 'yes' as const,
          flightThere: 'yes' as const,
          flightBack: 'yes' as const,
          raw: {},
        })),
      )
      .returning({ id: offers.id });
    return { searchId: search!.id, offerIds: rows.map((row) => row.id) };
  };

  it('gives new offers the next numbers in their order, and an offer shown again keeps its own', async () => {
    const conversationId = await newConversation();
    const first = await newOffers(3);
    const second = await newOffers(2);

    const shown = await store.number(conversationId, first.offerIds);
    const again = await store.number(conversationId, [first.offerIds[1]!, ...second.offerIds]);

    expect(first.offerIds.map((id) => shown.get(id))).toEqual([1, 2, 3]);
    expect([first.offerIds[1]!, ...second.offerIds].map((id) => again.get(id))).toEqual([2, 4, 5]);
    expect((await store.find(conversationId, ' t4 '))?.id).toBe(second.offerIds[0]);
    expect(await store.find(conversationId, 'T4')).toMatchObject({
      number: 4,
      hotelName: 'Hotel 1',
      price: 700,
      supplierCode: 'kompas',
    });
  });

  it('means an offer by a number only in the conversation that was shown it', async () => {
    const mine = await newConversation();
    const other = await newConversation();
    const { offerIds } = await newOffers(2);
    await store.number(mine, offerIds);

    expect((await store.find(mine, 'T2'))?.id).toBe(offerIds[1]);
    expect(await store.find(other, 'T2')).toBeUndefined();
    expect(await store.find(mine, 'T3')).toBeUndefined();
    expect(await store.find(mine, offerIds[0]!)).toBeUndefined();
  });

  it('gives two numberings of one conversation at once numbers one after the other', async () => {
    const conversationId = await newConversation();
    const one = await newOffers(3);
    const two = await newOffers(3);

    const [a, b] = await Promise.all([
      store.number(conversationId, one.offerIds),
      store.number(conversationId, two.offerIds),
    ]);

    expect([...a.values(), ...b.values()].sort((x, y) => x - y)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('lists the last offers shown, in the order of their numbers', async () => {
    const conversationId = await newConversation();
    const { offerIds } = await newOffers(5);
    await store.number(conversationId, offerIds);

    const latest = await store.latest(conversationId, 3);

    expect(latest.map((offer) => [offer.number, offer.hotelName])).toEqual([
      [3, 'Hotel 3'],
      [4, 'Hotel 4'],
      [5, 'Hotel 5'],
    ]);
  });

  it('goes on after the highest number still kept once older offers are removed', async () => {
    const conversationId = await newConversation();
    const old = await newOffers(2);
    const kept = await newOffers(1);
    await store.number(conversationId, [...kept.offerIds, ...old.offerIds]);
    await db.delete(searches).where(eq(searches.id, old.searchId));
    const fresh = await newOffers(1);

    const numbers = await store.number(conversationId, fresh.offerIds);

    expect(numbers.get(fresh.offerIds[0]!)).toBe(2);
    expect(await store.find(conversationId, 'T3')).toBeUndefined();
  });
});
