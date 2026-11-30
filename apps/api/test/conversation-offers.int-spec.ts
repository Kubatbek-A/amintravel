import { randomBytes } from 'node:crypto';
import type { SearchQuery } from '@amin/contracts';
import { eq, inArray, like } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { ConversationOffers } from '../src/ai/conversation-offers.js';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import {
  conversations,
  customers,
  messages,
  offers,
  searches,
  suppliers,
} from '../src/db/schema.js';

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
    // The number of the conversation under the old label: the same offer as always.
    expect((await store.find(conversationId, ' t4 '))?.id).toBe(second.offerIds[0]);
    expect(await store.find(conversationId, 'T4')).toMatchObject({
      number: 4,
      hotelName: 'Hotel 1',
      price: 700,
      supplierCode: 'kompas',
    });
  });

  it('places the offers in lists by their searches, from №1 in each, the list shown last the current one (stage 6, part 5d)', async () => {
    const conversationId = await newConversation();
    const first = await newOffers(3);
    const second = await newOffers(2);
    await store.number(conversationId, first.offerIds);
    await store.number(conversationId, second.offerIds);

    const placed = await store.all(conversationId);
    expect(placed[0]?.searchCountry).toBe('Турция');

    expect(placed.map((offer) => [offer.number, offer.list, offer.index, offer.current])).toEqual([
      [1, 1, 1, false],
      [2, 1, 2, false],
      [3, 1, 3, false],
      [4, 2, 1, true],
      [5, 2, 2, true],
    ]);
    // «№2» is of the current list; «№2» of the first list by its list; «T2» by its number.
    expect((await store.find(conversationId, '№2'))?.id).toBe(second.offerIds[1]);
    expect((await store.find(conversationId, '2', null))?.id).toBe(second.offerIds[1]);
    expect((await store.find(conversationId, '№2', 1))?.id).toBe(first.offerIds[1]);
    expect((await store.find(conversationId, 'T2'))?.id).toBe(first.offerIds[1]);
    expect(await store.find(conversationId, '№3')).toBeUndefined();
    expect(await store.find(conversationId, '№1', 3)).toBeUndefined();
    // The turn's message: the current list first, then the earlier one.
    expect((await store.latest(conversationId, 16)).map((offer) => offer.number)).toEqual([
      4, 5, 1, 2, 3,
    ]);
    expect((await store.latest(conversationId, 4)).map((offer) => offer.number)).toEqual([4, 5]);
  });

  it('makes the list of the offers shown again the current one', async () => {
    const conversationId = await newConversation();
    const first = await newOffers(2);
    const second = await newOffers(2);
    await store.number(conversationId, first.offerIds);
    await store.number(conversationId, second.offerIds);
    // Postgres keeps the time of a transaction: the showing again must come later.
    await new Promise((resolve) => setTimeout(resolve, 20));

    await store.number(conversationId, first.offerIds);

    const placed = await store.all(conversationId);
    expect(placed.map((offer) => [offer.list, offer.current])).toEqual([
      [1, true],
      [1, true],
      [2, false],
      [2, false],
    ]);
    expect((await store.find(conversationId, '№1'))?.id).toBe(first.offerIds[0]);
    expect((await store.latest(conversationId, 16)).map((offer) => offer.number)).toEqual([
      1, 2, 3, 4,
    ]);
    // The current list by its places (stage 6, part 5g): the list a tool sends the customer.
    expect((await store.current(conversationId)).map((offer) => [offer.id, offer.index])).toEqual([
      [first.offerIds[0], 1],
      [first.offerIds[1], 2],
    ]);
  });

  it('means an offer by a number only in the conversation that was shown it', async () => {
    const mine = await newConversation();
    const other = await newConversation();
    const { offerIds } = await newOffers(2);
    await store.number(mine, offerIds);

    expect((await store.find(mine, '№2'))?.id).toBe(offerIds[1]);
    expect(await store.find(other, '№2')).toBeUndefined();
    expect(await store.find(mine, '№3')).toBeUndefined();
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

  it('lists the offers of one search in the order of their numbers, cut to the limit', async () => {
    const conversationId = await newConversation();
    const { offerIds } = await newOffers(5);
    await store.number(conversationId, offerIds);

    const latest = await store.latest(conversationId, 3);

    expect(latest.map((offer) => [offer.index, offer.hotelName])).toEqual([
      [1, 'Hotel 1'],
      [2, 'Hotel 2'],
      [3, 'Hotel 3'],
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

  it('gives the parts of the list the conversation got last: of the latest reply with one, not failed (stage 10, part 40)', async () => {
    const conversationId = await newConversation();
    expect(await store.sentList(conversationId)).toBeNull();
    let minute = 0;
    const message = async (text: string, extra: Partial<typeof messages.$inferInsert> = {}) => {
      minute += 1;
      const [row] = await db
        .insert(messages)
        .values({
          conversationId,
          channel: 'whatsapp',
          direction: 'out',
          author: 'ai',
          type: 'text',
          text,
          status: 'sent',
          occurredAt: new Date(Date.UTC(2026, 10, 30, 10, minute)),
          ...extra,
        })
        .returning({ id: messages.id });
      return row!.id;
    };
    const first = await message('Вот варианты.');
    await message('№1 Old', { partOf: first });
    const second = await message('Вот новые.');
    await message('№1 New, part 1', { partOf: second });
    await message('№2 New, part 2', { partOf: second });
    // A reply without a list after them, and the photo of a reply: no list.
    const third = await message('Расскажу подробнее.');
    await message('', { partOf: third, type: 'image' });
    expect(await store.sentList(conversationId)).toEqual(['№1 New, part 1', '№2 New, part 2']);

    // A list that failed to go: the one before it.
    const fourth = await message('Ещё варианты.');
    await message('№1 Failed', { partOf: fourth, status: 'failed' });
    expect(await store.sentList(conversationId)).toEqual(['№1 New, part 1', '№2 New, part 2']);

    // A list a manager overtook (cancelled): the one before it too.
    const fifth = await message('И ещё.');
    await message('№1 Cancelled', { partOf: fifth, status: 'cancelled' });
    expect(await store.sentList(conversationId)).toEqual(['№1 New, part 1', '№2 New, part 2']);
  });

  it('gives no list when the only one was cancelled (stage 10, part 40)', async () => {
    const conversationId = await newConversation();
    const [parent] = await db
      .insert(messages)
      .values({
        conversationId,
        channel: 'whatsapp',
        direction: 'out',
        author: 'ai',
        type: 'text',
        text: 'Вот.',
        status: 'sent',
        occurredAt: new Date(Date.UTC(2026, 10, 30, 10, 1)),
      })
      .returning({ id: messages.id });
    await db.insert(messages).values({
      conversationId,
      channel: 'whatsapp',
      direction: 'out',
      author: 'ai',
      type: 'text',
      text: '№1 Cancelled',
      status: 'cancelled',
      partOf: parent!.id,
      occurredAt: new Date(Date.UTC(2026, 10, 30, 10, 2)),
    });
    expect(await store.sentList(conversationId)).toBeNull();
  });
});
