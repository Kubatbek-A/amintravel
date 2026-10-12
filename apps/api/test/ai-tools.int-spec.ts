import type { TestingModule } from '@nestjs/testing';
import { eq, inArray } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { AiTools, type ToolCallResult } from '../src/ai/ai-tools.js';
import { ConversationOffers } from '../src/ai/conversation-offers.js';
import type { Db } from '../src/db/client.js';
import { DATABASE, DATABASE_POOL } from '../src/db/database.module.js';
import { conversations, customers, offers, searches, suppliers } from '../src/db/schema.js';
import { SearchCoreModule } from '../src/search/search-core.module.js';
import { SearchOptionsService } from '../src/search/search-options.js';
import { SearchService } from '../src/search/search.service.js';
import { FakeSamoServer } from './support/fake-samo-server.js';
import {
  clearSearchCatalog,
  daysFromToday,
  pricesAnswer,
  type ScriptedPrice,
  type SearchSuppliers,
  seedSearchCatalog,
} from './support/search-catalog.js';
import {
  createWorkerTestModule,
  settingsStub,
  type TestSettings,
} from './support/worker-test-module.js';

const KOMPAS_TOKEN = 'fake-samo-token-ai-tools-kompas';
const HOTELS: ScriptedPrice[] = [
  { hotelKey: '1001', hotel: 'Kompas Five', price: 900, star: '*****' },
  { hotelKey: '1002', hotel: 'Kompas Four', price: 700, star: '****' },
];

/** Every object of a JSON Schema, nested ones too. */
function objectsOf(node: unknown): Record<string, unknown>[] {
  if (typeof node !== 'object' || node === null) return [];
  const here = node as Record<string, unknown>;
  const nested = Object.values(here).flatMap((value) =>
    Array.isArray(value) ? value.flatMap(objectsOf) : objectsOf(value),
  );
  return here.type === 'object' ? [here, ...nested] : nested;
}

/**
 * The AI's tools for reading, over the search as the worker has it: Kompas on a fake SAMO server,
 * Crystal Bay switched on (as on the server) but without its variables.
 */
describe('the tools of the AI', () => {
  let kompas: FakeSamoServer;
  let moduleRef: TestingModule;
  let db: Db;
  let ids: SearchSuppliers;
  const customerIds: string[] = [];

  /** The tools reading `settings`: no cache, a som rate for dollars, unless the test says otherwise. */
  const toolsWith = (settings: TestSettings = {}) =>
    new AiTools(
      moduleRef.get(SearchService),
      moduleRef.get(SearchOptionsService),
      new ConversationOffers(db, moduleRef.get<pg.Pool>(DATABASE_POOL)),
      settingsStub({ 'search.offersForAi': 8, ...settings }),
    );
  const newConversation = async (): Promise<string> => {
    const [customer] = await db.insert(customers).values({}).returning();
    customerIds.push(customer!.id);
    const [conversation] = await db
      .insert(conversations)
      .values({ customerId: customer!.id, channel: 'whatsapp', mode: 'ai' })
      .returning();
    return conversation!.id;
  };
  const SEARCH = {
    departure: null,
    country: 'Турция',
    resorts: [],
    check_in_from: daysFromToday(30),
    check_in_to: daysFromToday(32),
    nights_from: 7,
    nights_to: 7,
    adults: 2,
    children_ages: [],
    meals: [],
    stars: [],
    budget_max: null,
    budget_currency: null,
  };
  const searchTours = (
    conversationId: string,
    changes: Record<string, unknown> = {},
    settings: TestSettings = {},
  ): Promise<ToolCallResult> =>
    toolsWith(settings).call('search_tours', JSON.stringify({ ...SEARCH, ...changes }), {
      conversationId,
    });

  beforeAll(async () => {
    kompas = await FakeSamoServer.start(KOMPAS_TOKEN);
    moduleRef = await createWorkerTestModule({
      imports: [SearchCoreModule],
      env: { SUPPLIER_1_BASE_URL: kompas.baseUrl, SUPPLIER_1_API_TOKEN: KOMPAS_TOKEN },
      settings: { 'search.cacheMinutes': 0, 'business.kgsRates': { USD: 87.5 } },
    });
    db = moduleRef.get<Db>(DATABASE);
    const rows = await db.select().from(suppliers);
    ids = {
      kompas: rows.find((row) => row.code === 'kompas')!.id,
      crystalbay: rows.find((row) => row.code === 'crystalbay')!.id,
    };
    await db
      .update(suppliers)
      .set({ enabled: true })
      .where(inArray(suppliers.id, [ids.kompas, ids.crystalbay]));
    await seedSearchCatalog(db, ids);
    kompas.reply('SearchTour_PRICES', (params) => pricesAnswer(params, HOTELS));
  });

  afterEach(async () => {
    kompas.reset();
    kompas.reply('SearchTour_PRICES', (params) => pricesAnswer(params, HOTELS));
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

  it('declares four strict functions in a fixed order, every object closed and fully required', () => {
    const tools = toolsWith();

    expect(tools.definitions.map((one) => one.name)).toEqual([
      'get_search_options',
      'search_tours',
      'get_offer_details',
      'search_knowledge_base',
    ]);
    for (const definition of tools.definitions) {
      expect(definition).toMatchObject({ type: 'function', strict: true });
      for (const object of objectsOf(definition.parameters)) {
        expect(object.additionalProperties).toBe(false);
        expect(object.required).toEqual(Object.keys(object.properties as object));
      }
    }
    expect(JSON.stringify(toolsWith().definitions)).toBe(JSON.stringify(tools.definitions));
  });

  it('finds tours at Kompas with numbers of the conversation and prices written out from the offers', async () => {
    const conversationId = await newConversation();

    const result = await searchTours(conversationId);

    expect(result.error).toBeUndefined();
    expect(result.output).toMatchObject({ status: 'found', found: 2, partial: false });
    const stored = await db
      .select({
        id: offers.id,
        hotel: offers.hotelName,
        price: offers.price,
        priceKgs: offers.priceKgs,
      })
      .from(offers)
      .innerJoin(searches, eq(searches.id, offers.searchId))
      .where(eq(searches.conversationId, conversationId))
      .orderBy(offers.rank);
    expect(stored.map((offer) => [offer.hotel, offer.price, offer.priceKgs])).toEqual([
      ['Kompas Four', 700, 61_250],
      ['Kompas Five', 900, 78_750],
    ]);
    expect(result.output.offers).toEqual([
      expect.objectContaining({
        offer: 'T1',
        hotel: 'Kompas Four',
        price: '700 USD',
        price_kgs: '≈ 61 250 сом',
        check_in: SEARCH.check_in_from,
        nights: 7,
      }),
      expect.objectContaining({ offer: 'T2', hotel: 'Kompas Five', price: '900 USD' }),
    ]);
  });

  it('gives the model no id, no supplier answer, no address and no token', async () => {
    const conversationId = await newConversation();

    const result = await searchTours(conversationId);

    const [search] = await db
      .select()
      .from(searches)
      .where(eq(searches.conversationId, conversationId));
    const rows = await db.select().from(offers).where(eq(offers.searchId, search!.id));
    const text = JSON.stringify(result.output);
    for (const row of rows) {
      expect(text).not.toContain(row.id);
      expect(text).not.toContain(row.externalOfferId);
    }
    expect(text).not.toContain(search!.id);
    expect(text).not.toMatch(/"(raw|request|supplier|external_?\w*|id)"/i);
    expect(text).not.toContain(kompas.baseUrl);
    expect(text).not.toContain('127.0.0.1');
    expect(text).not.toContain(KOMPAS_TOKEN);
  });

  it('asks only Kompas: Crystal Bay, on but not configured, is not asked and leaves the results whole', async () => {
    const conversationId = await newConversation();

    const result = await searchTours(conversationId);

    expect(result.output).toMatchObject({ partial: false });
    const [search] = await db
      .select()
      .from(searches)
      .where(eq(searches.conversationId, conversationId));
    expect(search!.partial).toBe(false);
    expect(search!.supplierResults.map((status) => status.supplier)).toEqual(['kompas']);
  });

  it('gives at most search.offersForAi offers, and says how many were found', async () => {
    const conversationId = await newConversation();

    const result = await searchTours(conversationId, {}, { 'search.offersForAi': 1 });

    expect(result.output).toMatchObject({ found: 2 });
    expect((result.output.offers as unknown[]).length).toBe(1);
  });

  it('answers a request it cannot search with the field to fix, and searches nothing', async () => {
    const conversationId = await newConversation();

    const reversed = await searchTours(conversationId, {
      check_in_from: daysFromToday(32),
      check_in_to: daysFromToday(30),
    });
    const passed = await searchTours(conversationId, {
      check_in_from: daysFromToday(-2),
      check_in_to: daysFromToday(1),
    });
    const noCurrency = await searchTours(conversationId, { budget_max: 1500 });
    const noAdults = await searchTours(conversationId, { adults: 0 });

    expect(reversed).toMatchObject({
      error: 'bad_request: check_in_to',
      output: { error: 'bad_request', field: 'check_in_to' },
    });
    expect(passed).toMatchObject({ error: 'bad_request: check_in_from' });
    expect(noCurrency).toMatchObject({ error: 'bad_request: budget_currency' });
    expect(noAdults).toMatchObject({ error: 'bad_request: adults' });
    expect(kompas.requests.filter((one) => one.action === 'SearchTour_PRICES')).toEqual([]);
  });

  it('answers a name nobody knows with the names that would work', async () => {
    const conversationId = await newConversation();

    const result = await searchTours(conversationId, { country: 'Атлантида' });

    expect(result.error).toBeUndefined();
    expect(result.output).toEqual({
      status: 'unknown_name',
      field: 'country',
      values: ['Атлантида'],
      options: ['Египет', 'Турция'],
    });
  });

  it('says all_suppliers_failed when Kompas does not answer, and keeps its text out of the error', async () => {
    const conversationId = await newConversation();
    kompas.reply('SearchTour_PRICES', { status: 500, raw: 'Internal error at 10.0.0.5' });

    const result = await searchTours(conversationId);

    expect(result).toMatchObject({
      error: 'all_suppliers_failed',
      output: { error: 'all_suppliers_failed' },
    });
    expect(JSON.stringify(result)).not.toContain('10.0.0.5');
  });

  it('gives the details of an offer by its number only to the conversation that was shown it', async () => {
    const mine = await newConversation();
    const other = await newConversation();
    await searchTours(mine);
    const [shown] = await db
      .select({ id: offers.id })
      .from(offers)
      .innerJoin(searches, eq(searches.id, offers.searchId))
      .where(eq(searches.conversationId, mine))
      .orderBy(offers.rank)
      .limit(1);

    const details = await toolsWith().call('get_offer_details', '{"offer":"T1"}', {
      conversationId: mine,
    });
    const foreign = await toolsWith().call('get_offer_details', '{"offer":"T1"}', {
      conversationId: other,
    });
    const byId = await toolsWith().call('get_offer_details', JSON.stringify({ offer: shown!.id }), {
      conversationId: mine,
    });

    expect(details.output).toMatchObject({
      status: 'found',
      offer: 'T1',
      hotel: 'Kompas Four',
      price: '700 USD',
    });
    expect(details.output).toHaveProperty('instant_confirmation');
    expect(JSON.stringify(details.output)).not.toContain(shown!.id);
    expect(foreign).toMatchObject({ error: 'unknown_offer', output: { error: 'unknown_offer' } });
    expect(byId).toMatchObject({ error: 'bad_request: offer' });
  });

  it('lists what can be searched: the countries from Bishkek, then the resorts of a country', async () => {
    const tools = toolsWith();
    const context = { conversationId: await newConversation() };

    const countries = await tools.call(
      'get_search_options',
      '{"departure":null,"country":null}',
      context,
    );
    const resorts = await tools.call(
      'get_search_options',
      '{"departure":"Бишкек","country":"Турция"}',
      context,
    );

    expect(countries.output).toMatchObject({
      departure: 'Бишкек',
      departures: ['Бишкек', 'Ош'],
      countries: ['Египет', 'Турция'],
      resorts: [],
    });
    expect(resorts.output).toMatchObject({ country: 'Турция', resorts: ['Анталья', 'Кемер'] });
  });

  it('says the knowledge base is empty for now', async () => {
    const result = await toolsWith().call(
      'search_knowledge_base',
      '{"question":"Нужна ли виза в Турцию?"}',
      { conversationId: await newConversation() },
    );

    expect(result).toEqual({
      name: 'search_knowledge_base',
      input: { question: 'Нужна ли виза в Турцию?' },
      output: { status: 'empty', articles: [], message: 'База знаний пока пуста' },
    });
  });

  it('answers arguments that are not JSON, an unknown tool and a wrong field as errors with a code only', async () => {
    const tools = toolsWith();
    const context = { conversationId: await newConversation() };

    const notJson = await tools.call('search_tours', '{"country": "Тур', context);
    const unknown = await tools.call('book_now', '{"name":"Айгуль"}', context);
    const wrong = await tools.call('get_offer_details', '{"offer":5}', context);

    expect(notJson).toMatchObject({ error: 'bad_arguments', input: {} });
    expect(unknown).toMatchObject({
      name: 'book_now',
      error: 'unknown_tool',
      input: { name: 'Айгуль' },
    });
    expect(wrong).toMatchObject({ error: 'bad_request: offer', output: { field: 'offer' } });
    for (const result of [notJson, unknown, wrong]) expect(result.error).not.toContain('Айгуль');
  });
});
