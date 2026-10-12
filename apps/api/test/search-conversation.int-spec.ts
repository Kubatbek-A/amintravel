import type { SearchQuery, SearchResults } from '@amin/contracts';
import type { TestingModule } from '@nestjs/testing';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { conversations, customers, searches, suppliers } from '../src/db/schema.js';
import { OfferRecheck } from '../src/search/offer-recheck.service.js';
import { SearchCoreModule } from '../src/search/search-core.module.js';
import { SearchOptionsService } from '../src/search/search-options.js';
import { SearchService } from '../src/search/search.service.js';
import { FakeSamoServer } from './support/fake-samo-server.js';
import {
  clearSearchCatalog,
  daysFromToday,
  pricesAnswer,
  type SearchSuppliers,
  seedSearchCatalog,
} from './support/search-catalog.js';
import { createWorkerTestModule } from './support/worker-test-module.js';

const KOMPAS_TOKEN = 'fake-samo-token-search-conversation';

/**
 * The search as the worker gets it (SearchCoreModule, no routes): a search of the AI keeps its
 * conversation; one the cache gives back stays the earlier search's.
 */
describe('the search of a conversation', () => {
  let kompas: FakeSamoServer;
  let moduleRef: TestingModule;
  let db: Db;
  let ids: SearchSuppliers;
  const customerIds: string[] = [];

  const QUERY: SearchQuery = {
    departure: 'Бишкек',
    country: 'Турция',
    resorts: [],
    checkIn: { from: daysFromToday(40), to: daysFromToday(42) },
    nights: { from: 7, to: 7 },
    adults: 2,
    childrenAges: [],
    meals: [],
    stars: [],
  };

  const newConversation = async (): Promise<string> => {
    const [customer] = await db.insert(customers).values({}).returning();
    customerIds.push(customer!.id);
    const [conversation] = await db
      .insert(conversations)
      .values({ customerId: customer!.id, channel: 'whatsapp', mode: 'ai' })
      .returning();
    return conversation!.id;
  };
  const results = async (query: SearchQuery, conversationId?: string): Promise<SearchResults> => {
    const found = await moduleRef
      .get(SearchService)
      .search(query, conversationId === undefined ? {} : { conversationId });
    if (found.kind !== 'results') throw new Error(`expected results, got ${found.kind}`);
    return found;
  };

  beforeAll(async () => {
    kompas = await FakeSamoServer.start(KOMPAS_TOKEN);
    kompas.reply('SearchTour_PRICES', (params) =>
      pricesAnswer(params, [{ hotelKey: '1002', hotel: 'Kompas Four', price: 700 }]),
    );
    moduleRef = await createWorkerTestModule({
      imports: [SearchCoreModule],
      env: { SUPPLIER_1_BASE_URL: kompas.baseUrl, SUPPLIER_1_API_TOKEN: KOMPAS_TOKEN },
      settings: { 'search.cacheMinutes': 5 },
    });
    db = moduleRef.get<Db>(DATABASE);
    const rows = await db.select().from(suppliers);
    ids = {
      kompas: rows.find((row) => row.code === 'kompas')!.id,
      crystalbay: rows.find((row) => row.code === 'crystalbay')!.id,
    };
    await seedSearchCatalog(db, ids);
  });

  afterEach(async () => {
    if (customerIds.length === 0) return;
    const ofTest = db
      .select({ id: conversations.id })
      .from(conversations)
      .where(inArray(conversations.customerId, customerIds));
    await db.delete(searches).where(inArray(searches.conversationId, ofTest));
    await db.delete(conversations).where(inArray(conversations.customerId, customerIds));
    await db.delete(customers).where(inArray(customers.id, customerIds));
    customerIds.length = 0;
  });

  afterAll(async () => {
    await clearSearchCatalog(db, ids);
    await moduleRef.close();
    await kompas.close();
  });

  it('gives the worker the services of the search without their routes', () => {
    expect(moduleRef.get(SearchService)).toBeInstanceOf(SearchService);
    expect(moduleRef.get(SearchOptionsService)).toBeInstanceOf(SearchOptionsService);
    expect(moduleRef.get(OfferRecheck)).toBeInstanceOf(OfferRecheck);
  });

  it('stores the conversation of a search the AI made', async () => {
    const conversationId = await newConversation();

    const found = await results(QUERY, conversationId);

    const [stored] = await db.select().from(searches).where(eq(searches.id, found.searchId));
    expect(stored).toMatchObject({ conversationId, managerId: null, partial: false });
    expect(found.offers.map((offer) => offer.hotel)).toEqual(['Kompas Four']);
  });

  it('gives a second conversation the first one search from the cache, which stays the first one', async () => {
    const first = await newConversation();
    const second = await newConversation();
    const query: SearchQuery = { ...QUERY, nights: { from: 8, to: 8 } };

    const made = await results(query, first);
    const reused = await results(query, second);

    expect(reused).toMatchObject({ searchId: made.searchId, cached: true });
    const stored = await db
      .select({ conversationId: searches.conversationId })
      .from(searches)
      .where(inArray(searches.conversationId, [first, second]));
    expect(stored).toEqual([{ conversationId: first }]);
  });
});
