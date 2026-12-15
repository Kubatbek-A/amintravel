import { type SettingValue, settingDefinition } from '@amin/contracts';
import type { TestingModule } from '@nestjs/testing';
import { eq, inArray } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { AiLeads } from '../src/ai/ai-leads.js';
import { AiTools, SUPPLIERS_FAILED_MESSAGE, type ToolCallResult } from '../src/ai/ai-tools.js';
import { AiModule } from '../src/ai/ai.module.js';
import { ChildBedAsks } from '../src/ai/child-bed-asks.js';
import { ConversationOffers } from '../src/ai/conversation-offers.js';
import { PromptsStore } from '../src/ai/prompts-store.js';
import { REPLY_WHEN_MARK } from '../src/ai/work-hours.js';
import type { Db } from '../src/db/client.js';
import { DATABASE, DATABASE_POOL } from '../src/db/database.module.js';
import {
  conversationChildBeds,
  conversations,
  customerIdentities,
  customers,
  leads,
  messages,
  offers,
  searches,
  suppliers,
} from '../src/db/schema.js';
import { HotelLinks } from '../src/hotels/hotel-links.js';
import { HotelMatches } from '../src/hotels/hotel-matches.js';
import { KompasPages } from '../src/hotels/kompas-pages.js';
import { PriorityHotels } from '../src/priority-hotels/priority-hotels.js';
import { HotelVariants } from '../src/search/hotel-variants.js';
import { OfferRecheck } from '../src/search/offer-recheck.service.js';
import { OfferStudy } from '../src/search/offer-study.js';
import { SearchCatalog } from '../src/search/search-catalog.js';
import { SearchStore } from '../src/search/search-store.js';
import { SuppliersService } from '../src/suppliers/suppliers.service.js';
import { SearchCoreModule } from '../src/search/search-core.module.js';
import { SearchOptionsService } from '../src/search/search-options.js';
import { SearchService } from '../src/search/search.service.js';
import { KNOWLEDGE_NOT_FOUND } from '../src/knowledge/knowledge-search.js';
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
const PROMISE = settingDefinition('business.replyPromise')
  .default as SettingValue<'business.replyPromise'>;

/**
 * The term of the manager's answer as the code gives it (stage 10, part 55): the text of the hours
 * of work, or the one for outside them with the next opening in place of REPLY_WHEN_MARK.
 */
const promiseOf = (texts: { workHours: string; offHours: string }) =>
  new RegExp(
    `^(?:${[texts.workHours, texts.offHours]
      .map((text) =>
        text
          .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
          .replace(
            REPLY_WHEN_MARK.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
            '(?:сегодня|завтра|в [а-я]+|во [а-я]+) после \\d{1,2}:\\d{2}',
          ),
      )
      .join('|')})$`,
    'u',
  );
/** A number of this file: tests of other files never use it. */
const numberOf = () => `9969${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;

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
  const toolsWith = (settings: TestSettings = {}) => {
    const pool = moduleRef.get<pg.Pool>(DATABASE_POOL);
    const shown = new ConversationOffers(db, pool);
    return new AiTools(
      moduleRef.get(SearchService),
      moduleRef.get(SearchOptionsService),
      shown,
      settingsStub({ 'search.offersForAi': 8, ...settings }),
      new AiLeads(db, pool, shown, moduleRef.get(OfferRecheck), { info: () => undefined }),
      moduleRef.get(PromptsStore),
    );
  };
  /** A conversation of the AI; its customer writes from `phone` when one is given. */
  const newConversation = async (phone?: string): Promise<string> => {
    const [customer] = await db
      .insert(customers)
      .values({ phone: phone ?? null })
      .returning();
    customerIds.push(customer!.id);
    if (phone !== undefined) {
      await db.insert(customerIdentities).values({
        customerId: customer!.id,
        channel: 'whatsapp',
        kind: 'phone',
        externalId: phone,
      });
    }
    const [conversation] = await db
      .insert(conversations)
      .values({ customerId: customer!.id, channel: 'whatsapp', mode: 'ai' })
      .returning();
    return conversation!.id;
  };
  const createLead = (conversationId: string, acceptedPrice: string | null = null) =>
    toolsWith().call(
      'create_lead',
      JSON.stringify({
        offer: '№1',
        list: null,
        customer_name: 'Айгуль Асанова',
        accepted_price: acceptedPrice,
        children_ages_assumed: null,
        customer_phone: null,
      }),
      { conversationId },
    );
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
    destination: null,
    new_year: false,
    direction: null,
    cheaper: false,
    rooms: null,
    return_date: null,
    must_include: null,
    occasion: null,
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
      imports: [SearchCoreModule, AiModule],
      env: { SUPPLIER_1_BASE_URL: kompas.baseUrl, SUPPLIER_1_API_TOKEN: KOMPAS_TOKEN },
      // Stage 10, part 31: the search of these tests asks windows of a week, as written.
      settings: {
        'search.cacheMinutes': 0,
        'business.kgsRates': { USD: 87.5 },
        'search.windowDays': 7,
      },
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
    // Leads hold their offers (RESTRICT): they go first.
    await db.delete(leads).where(inArray(leads.customerId, customerIds));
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

  it('declares six strict functions in a fixed order, every object closed and fully required', () => {
    const tools = toolsWith();

    expect(tools.definitions.map((one) => one.name)).toEqual([
      'get_search_options',
      'search_tours',
      'get_offer_details',
      'search_knowledge_base',
      'create_lead',
      'handoff_to_human',
      'send_hotel_photos',
      'get_hotel_variants',
      'suggest_destinations',
      'get_hotel_info',
      'find_hotel_tours',
      'choose_offers',
      'compare_departures',
      // Stage 10, part 37a.
      'note_for_manager',
      // Stage 10, part 90.
      'find_facts',
      // Stage 10, part 97.
      'search_excursion_tours',
      'get_excursion_tour',
      'create_excursion_lead',
      // Stage 10, part 107.
      'set_follow_up',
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
        offer: '№1',
        hotel: 'Kompas Four',
        price: '700 USD',
        price_kgs: '≈ 61 250 сом',
        check_in: SEARCH.check_in_from,
        nights: 7,
      }),
      expect.objectContaining({ offer: '№2', hotel: 'Kompas Five', price: '900 USD' }),
    ]);
    // The customer's list (stage 6, part 5g): the current list, from №1, no link of a tour.
    expect(result.list).toMatchObject({ kind: 'hotels', count: 2 });
    expect(result.list!.text.split('\n')[1]).toBe('Турция из Бишкека');
    expect(result.list!.text).toMatch(/^№1 Kompas Four/mu);
    expect(result.list!.text).toMatch(/^№2 Kompas Five/mu);
    expect(result.list!.text).not.toContain('/tours/');
    expect(result.output).toMatchObject({ customer_gets_list: true });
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
      // Egypt is not sold now (stage 6, part 5l): not among the names offered.
      options: ['Турция'],
    });
  });

  it('says all_suppliers_failed when Kompas does not answer, and keeps its text out of the error', async () => {
    const conversationId = await newConversation();
    kompas.reply('SearchTour_PRICES', { status: 500, raw: 'Internal error at 10.0.0.5' });

    const result = await searchTours(conversationId);

    expect(result).toMatchObject({
      error: 'all_suppliers_failed',
      output: { error: 'all_suppliers_failed', message: SUPPLIERS_FAILED_MESSAGE },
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

    const details = await toolsWith().call('get_offer_details', '{"offer":"№1","list":null}', {
      conversationId: mine,
    });
    const foreign = await toolsWith().call('get_offer_details', '{"offer":"№1","list":null}', {
      conversationId: other,
    });
    const byId = await toolsWith().call(
      'get_offer_details',
      JSON.stringify({ offer: shown!.id, list: null }),
      { conversationId: mine },
    );

    expect(details.output).toMatchObject({
      status: 'found',
      offer: '№1',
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
      // Egypt is not sold now (stage 6, part 5l): the AI does not see it.
      countries: ['Турция'],
      resorts: [],
    });
    expect(resorts.output).toMatchObject({ country: 'Турция', resorts: ['Анталья', 'Кемер'] });
  });

  it('answers not_found from the knowledge base it was given none of, and asks for keywords', async () => {
    const result = await toolsWith().call('search_knowledge_base', '{"query":"виза Турция"}', {
      conversationId: await newConversation(),
    });
    const old = await toolsWith().call(
      'search_knowledge_base',
      '{"question":"Нужна ли виза в Турцию?"}',
      { conversationId: await newConversation() },
    );

    expect(result).toEqual({
      name: 'search_knowledge_base',
      input: { query: 'виза Турция' },
      output: { status: 'not_found', articles: [], message: KNOWLEDGE_NOT_FOUND },
    });
    expect(old).toMatchObject({ error: 'bad_request: query' });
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

  it('makes a lead of an offer the search showed, once Kompas confirms the price, and tells the model no phone and no id', async () => {
    const phone = numberOf();
    const conversationId = await newConversation(phone);
    await searchTours(conversationId);
    const asked = kompas.requests.length;

    const result = await createLead(conversationId);

    const [lead] = await db.select().from(leads).where(eq(leads.conversationId, conversationId));
    expect(result).toMatchObject({
      name: 'create_lead',
      input: { offer: '№1', list: null, customer_name: 'Айгуль Асанова', accepted_price: null },
      output: {
        status: 'created',
        lead_status: 'new',
        price: '700 USD',
        price_kgs: '≈ 61 250 сом',
        confirmed: true,
      },
      handoff: { reason: 'lead', leadId: lead!.id },
    });
    expect(result.error).toBeUndefined();
    expect(result.output.reply_promise).toMatch(promiseOf(PROMISE));
    expect(result.output.instructions).toContain('Заявка создана');
    // ai-eval ky-02 (stage 9, part 1): the confirmation in the customer's language.
    expect(result.output.message).toContain('Отвечай на языке клиента');
    expect(lead).toMatchObject({
      phone,
      customerName: 'Айгуль Асанова',
      recheckStatus: 'same',
      priceAtSearch: 700,
      priceAtRecheck: 700,
    });
    expect(
      kompas.requests.slice(asked).filter((one) => one.action === 'SearchTour_PRICES'),
    ).toHaveLength(1);
    const text = JSON.stringify(result.output);
    for (const secret of [phone, lead!.id, lead!.offerId, kompas.baseUrl, KOMPAS_TOKEN]) {
      expect(text).not.toContain(secret);
    }
  });

  it('tells the model the new price, and makes the lead once the customer agrees to it', async () => {
    const conversationId = await newConversation(numberOf());
    await searchTours(conversationId);
    kompas.reply('SearchTour_PRICES', (params) =>
      pricesAnswer(params, [HOTELS[0]!, { ...HOTELS[1]!, price: 750 }]),
    );

    const changed = await createLead(conversationId);
    const agreed = await createLead(conversationId, '750 USD');

    expect(changed).toMatchObject({
      output: {
        status: 'price_changed',
        price: '700 USD',
        new_price: '750 USD',
        new_price_kgs: '≈ 65 625 сом',
      },
    });
    expect(changed).not.toHaveProperty('handoff');
    expect(agreed).toMatchObject({
      output: { status: 'created', price: '750 USD' },
      handoff: { reason: 'lead' },
    });
    expect(
      await db
        .select({ atSearch: leads.priceAtSearch, atRecheck: leads.priceAtRecheck })
        .from(leads)
        .where(eq(leads.conversationId, conversationId)),
    ).toEqual([{ atSearch: 700, atRecheck: 750 }]);
  });

  it('makes no lead and tells no price when the supplier names the new price in another currency', async () => {
    const conversationId = await newConversation(numberOf());
    await searchTours(conversationId);
    const shown = new ConversationOffers(db, moduleRef.get<pg.Pool>(DATABASE_POOL));
    const stub = {
      recheck: (offerId: string) =>
        Promise.resolve({
          offerId,
          status: 'changed' as const,
          price: 700,
          currency: 'USD',
          newPrice: 650,
          newCurrency: 'EUR',
          newPriceKgs: null,
          kgsRate: null,
          error: null,
          checkedAt: new Date().toISOString(),
        }),
    };
    const tools = new AiTools(
      moduleRef.get(SearchService),
      moduleRef.get(SearchOptionsService),
      shown,
      settingsStub({ 'search.offersForAi': 8 }),
      new AiLeads(db, moduleRef.get<pg.Pool>(DATABASE_POOL), shown, stub, {
        info: () => undefined,
      }),
      moduleRef.get(PromptsStore),
    );

    const result = await tools.call(
      'create_lead',
      JSON.stringify({
        offer: '№1',
        list: null,
        customer_name: 'Айгуль Асанова',
        accepted_price: null,
        children_ages_assumed: null,
        customer_phone: null,
      }),
      { conversationId },
    );

    expect(result.output).toMatchObject({ status: 'price_changed' });
    expect(result.output).not.toHaveProperty('price');
    expect(result.output).not.toHaveProperty('new_price');
    expect(result).toMatchObject({ handoff: { reason: 'asked' } });
    expect(await db.select().from(leads).where(eq(leads.conversationId, conversationId))).toEqual(
      [],
    );
  });

  it('asks for a name and refuses an offer this conversation was not shown, with no lead', async () => {
    const mine = await newConversation(numberOf());
    const other = await newConversation(numberOf());
    await searchTours(mine);

    const noName = await toolsWith().call(
      'create_lead',
      JSON.stringify({
        offer: '№1',
        list: null,
        customer_name: '  ',
        accepted_price: null,
        children_ages_assumed: null,
        customer_phone: null,
      }),
      { conversationId: mine },
    );
    const foreign = await createLead(other);

    expect(noName).toMatchObject({ error: 'bad_request: customer_name' });
    expect(foreign).toMatchObject({ error: 'unknown_offer', output: { error: 'unknown_offer' } });
    expect(foreign).not.toHaveProperty('handoff');
    expect(
      await db
        .select()
        .from(leads)
        .where(inArray(leads.conversationId, [mine, other])),
    ).toEqual([]);
  });

  it('lists the variants of the hotel of an offer shown as a new list and reuses them from the cache (stage 6, part 5e)', async () => {
    const conversationId = await newConversation();
    const pool = moduleRef.get<pg.Pool>(DATABASE_POOL);
    const shown = new ConversationOffers(db, pool);
    const settings = settingsStub({
      'search.offersForAi': 8,
      'search.cacheMinutes': 5,
      'business.kgsRates': { USD: 87.5 },
    });
    const variants = new HotelVariants(
      moduleRef.get(SearchStore),
      moduleRef.get(SuppliersService),
      settings,
      { info: () => undefined },
      5_000,
      moduleRef.get(HotelLinks),
    );
    const tools = new AiTools(
      moduleRef.get(SearchService),
      moduleRef.get(SearchOptionsService),
      shown,
      settings,
      new AiLeads(db, pool, shown, moduleRef.get(OfferRecheck), { info: () => undefined }),
      moduleRef.get(PromptsStore),
      undefined,
      undefined,
      undefined,
      variants,
    );
    const call = (name: string, args: Record<string, unknown>) =>
      tools.call(name, JSON.stringify(args), { conversationId });
    // The narrowed request of the hotel (HOTELS) answers its rooms and placements, unsorted.
    const garden: ScriptedPrice = {
      hotelKey: '1002',
      hotel: 'Kompas Four',
      price: 700,
      fields: { id: '0x1002-garden', room: 'GARDEN BUNGALOW', roomKey: '1' },
    };
    kompas.reply('SearchTour_PRICES', (params) =>
      params['HOTELS'] === '1002'
        ? pricesAnswer(params, [
            {
              ...garden,
              price: 760,
              fields: { id: '0x1002-sea', room: 'SEA VIEW BUNGALOW', roomKey: '2' },
            },
            {
              ...garden,
              price: 790,
              fields: { ...garden.fields, id: '0x1002-exb', htPlace: 'EXB', htPlaceKey: '9' },
            },
            garden,
          ])
        : pricesAnswer(params, HOTELS),
    );
    await call('search_tours', SEARCH);

    const first = await call('get_hotel_variants', { offer: '№1', list: null });

    expect(first.error).toBeUndefined();
    expect(first.output).toMatchObject({
      status: 'found',
      hotel: 'Kompas Four',
      check_in: SEARCH.check_in_from,
      nights: 7,
      found: 3,
    });
    const offersOf = (result: ToolCallResult) =>
      (result.output['offers'] as { offer: string; room: string; price: string }[]).map((offer) => [
        offer.offer,
        offer.room,
        offer.price,
      ]);
    expect(offersOf(first)).toEqual([
      ['№1', 'Garden Bungalow', '700 USD'],
      ['№2', 'Sea View Bungalow', '760 USD'],
      ['№3', 'Garden Bungalow', '790 USD'],
    ]);
    expect(first.list).toMatchObject({ kind: 'variants', count: 3 });
    // The meal of the fake price is UAI; its placement DBL (placementOf) — a code of the supplier, in capitals.
    expect(first.list!.text).toContain('№1 UAI    Garden Bungalow / DBL');
    expect(first.list!.text).toContain('№3 UAI    Garden Bungalow / EXB');
    expect(JSON.stringify(first.output)).not.toContain('0x1002');
    // The variants are the current list; the hotels are list 1.
    const details = await call('get_offer_details', { offer: '№2', list: null });
    expect(details.output).toMatchObject({
      status: 'found',
      offer: '№2',
      hotel: 'Kompas Four',
      room: 'Sea View Bungalow',
      price: '760 USD',
    });
    const earlier = await call('get_offer_details', { offer: '№2', list: 1 });
    expect(earlier.output).toMatchObject({ status: 'found', offer: '№2', hotel: 'Kompas Five' });
    // Asked again within the cache: the same search, the same numbers, no request to the supplier.
    const again = await call('get_hotel_variants', { offer: '№1', list: 1 });
    expect(again.output).toMatchObject({ status: 'found', found: 3 });
    expect(offersOf(again)).toEqual(offersOf(first));
    expect(kompas.requests.filter((request) => request.params['HOTELS'] === '1002')).toHaveLength(
      1,
    );
    const stored = await db
      .select({ query: searches.query, resultCount: searches.resultCount })
      .from(searches)
      .where(eq(searches.conversationId, conversationId))
      .orderBy(searches.createdAt);
    expect(stored.map((row) => [row.query.checkIn, row.query.nights, row.resultCount])).toEqual([
      [{ from: SEARCH.check_in_from, to: SEARCH.check_in_to }, { from: 7, to: 7 }, 2],
      [{ from: SEARCH.check_in_from, to: SEARCH.check_in_from }, { from: 7, to: 7 }, 3],
    ]);
  });

  it('lists for a family the variant of a hotel that gives the child a bed, as one list, and its variants from the cache (stage 9, part 6)', async () => {
    const conversationId = await newConversation();
    const pool = moduleRef.get<pg.Pool>(DATABASE_POOL);
    const shown = new ConversationOffers(db, pool);
    const settings = settingsStub({
      'search.offersForAi': 8,
      'search.cacheMinutes': 5,
      'search.studyHotels': 12,
      'business.kgsRates': { USD: 87.5 },
    });
    const quiet = { info: () => undefined, warn: () => undefined, error: () => undefined };
    const variants = new HotelVariants(
      moduleRef.get(SearchStore),
      moduleRef.get(SuppliersService),
      settings,
      quiet,
      5_000,
      moduleRef.get(HotelLinks),
    );
    const search = new SearchService(
      moduleRef.get(SuppliersService),
      moduleRef.get(SearchCatalog),
      moduleRef.get(SearchStore),
      settings,
      quiet,
      5_000,
      moduleRef.get(HotelMatches),
      moduleRef.get(KompasPages),
      moduleRef.get(HotelLinks),
      moduleRef.get(PriorityHotels),
      new OfferStudy(variants, moduleRef.get(SearchStore), quiet),
    );
    const tools = new AiTools(
      search,
      moduleRef.get(SearchOptionsService),
      shown,
      settings,
      new AiLeads(db, pool, shown, moduleRef.get(OfferRecheck), { info: () => undefined }),
      moduleRef.get(PromptsStore),
      undefined,
      undefined,
      undefined,
      variants,
    );
    const call = (name: string, args: Record<string, unknown>) =>
      tools.call(name, JSON.stringify(args), { conversationId });
    const noBed = { htPlace: '2+1(0-9,99)NO E-BED', htPlaceKey: '31' };
    const five: ScriptedPrice = { ...HOTELS[0]!, fields: { htPlace: 'TRPL', htPlaceKey: '3' } };
    const four: ScriptedPrice = { ...HOTELS[1]!, fields: { id: '0x1002-no-bed', ...noBed } };
    // The narrowed request of a hotel (HOTELS) answers its variants; the search — both hotels.
    kompas.reply('SearchTour_PRICES', (params) =>
      params['HOTELS'] === '1002'
        ? pricesAnswer(params, [
            {
              ...four,
              price: 740,
              fields: { id: '0x1002-bed', htPlace: '2+1(2-11,99)E-BED', htPlaceKey: '32' },
            },
            four,
          ])
        : params['HOTELS'] === '1001'
          ? pricesAnswer(params, [five])
          : pricesAnswer(params, [five, four]),
    );

    // Stage 10, part 92: the bed of the only child not said — asked first, no search.
    const ask = await call('search_tours', { ...SEARCH, children_ages: [5] });
    expect(ask.output).toMatchObject({ status: 'child_bed_unknown' });
    // «Нужна отдельная кровать»: the variant that gives the child a bed of its own.
    const found = await call('search_tours', {
      ...SEARCH,
      children_ages: [5],
      child_places: 'each_own',
    });

    expect(found.error).toBeUndefined();
    const offers = found.output['offers'] as Record<string, unknown>[];
    expect(
      offers.map((offer) => [offer['offer'], offer['hotel'], offer['placement'], offer['price']]),
    ).toEqual([
      ['№1', 'Kompas Four', '2+1(2-11,99)E-Bed', '740 USD'],
      ['№2', 'Kompas Five', 'TRPL', '900 USD'],
    ]);
    expect(offers.map((offer) => offer['room_choice'])).toEqual([
      {
        suits: ['у каждого ребёнка своё спальное место'],
        minuses: [],
        cheaper:
          'STD Room / 2+1(0-9,99)No E-Bed, UAI — 700 USD (≈ 61 250 сом): ребёнок без отдельной кровати',
        cheaper_without_child_bed: true,
      },
      {
        suits: ['у каждого ребёнка своё спальное место'],
        minuses: [],
        cheaper: null,
      },
    ]);
    // Stage 10, part 65: the customer's list has no line of the choice (stage 9, part 6b had it).
    expect(found.list?.text).not.toContain('👪');
    // One list: №1 is the variant listed, and its hotel's variants come from the cache.
    const details = await call('get_offer_details', { offer: '№1', list: null });
    expect(details.output).toMatchObject({ offer: '№1', hotel: 'Kompas Four', price: '740 USD' });
    const listed = await call('get_hotel_variants', { offer: '№1', list: null });
    expect(listed.output).toMatchObject({ status: 'found', found: 2 });
    expect(kompas.requests.filter((request) => request.params['HOTELS'] === '1002')).toHaveLength(
      1,
    );
    // The search, the variants of each hotel and the list.
    const stored = await db
      .select({ id: searches.id })
      .from(searches)
      .where(eq(searches.conversationId, conversationId));
    expect(stored).toHaveLength(4);
  });

  it('counts the question of the bed asked only when an answer of the AI went out after it (stage 10, part 92)', async () => {
    const asks = new ChildBedAsks(db);
    const conversationId = await newConversation();
    const answer = (status: 'sent' | 'failed') =>
      db.insert(messages).values({
        conversationId,
        channel: 'whatsapp',
        direction: 'out',
        author: 'ai',
        type: 'text',
        text: 'Нужна ли ребёнку отдельная кровать?',
        status,
        externalId: `test-child-bed-${status}-${conversationId}`,
        occurredAt: new Date(),
      });

    await asks.keep(conversationId, { party: '2:6', state: 'asked' });
    // The turn was restarted (the customer wrote on): no answer went out, the question did not.
    expect(await asks.of(conversationId)).toBeNull();
    await answer('failed');
    expect(await asks.of(conversationId)).toBeNull();
    await answer('sent');
    expect(await asks.of(conversationId)).toEqual({ party: '2:6', state: 'asked' });
  });

  it('keeps the question of the bed of the only child of a conversation, one row, gone with it (stage 10, part 92)', async () => {
    const asks = new ChildBedAsks(db);
    const conversationId = await newConversation();

    expect(await asks.of(conversationId)).toBeNull();
    await asks.keep(conversationId, { party: '2:6', state: 'asked' });
    await asks.keep(conversationId, { party: '2:6', state: 'needed' });
    expect(await asks.of(conversationId)).toEqual({ party: '2:6', state: 'needed' });
    // The search of the tools reads it: a later search without the answer keeps the bed.
    const tools = new AiTools(
      { search: () => Promise.resolve({ kind: 'unavailable', reason: 'no_suppliers' }) } as never,
      moduleRef.get(SearchOptionsService),
      new ConversationOffers(db, moduleRef.get<pg.Pool>(DATABASE_POOL)),
      settingsStub({ 'search.offersForAi': 8 }),
      { create: () => Promise.reject(new Error('unused')) },
      moduleRef.get(PromptsStore),
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      asks,
    );
    const searched = await tools.call(
      'search_tours',
      JSON.stringify({ ...SEARCH, children_ages: [6] }),
      { conversationId },
    );
    expect(searched.output).not.toMatchObject({ status: 'child_bed_unknown' });
    await db.delete(conversations).where(eq(conversations.id, conversationId));
    expect(
      await db
        .select()
        .from(conversationChildBeds)
        .where(eq(conversationChildBeds.conversationId, conversationId)),
    ).toEqual([]);
  });

  it('hands the conversation to a manager when the model asks, with its reason and summary', async () => {
    const result = await toolsWith().call(
      'handoff_to_human',
      JSON.stringify({
        reason: 'complaint',
        summary: 'Недоволен ценами, просит человека',
        customer_phone: null,
      }),
      { conversationId: await newConversation() },
    );

    expect(result).toMatchObject({
      name: 'handoff_to_human',
      output: { status: 'handed_over' },
      handoff: {
        reason: 'asked',
        topic: 'complaint',
        summary: 'Недоволен ценами, просит человека',
      },
    });
    expect(result.error).toBeUndefined();
  });
});
