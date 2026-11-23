import { randomUUID } from 'node:crypto';
import type { TestingModule } from '@nestjs/testing';
import { eq, inArray } from 'drizzle-orm';
import type { ResponseInputItem } from 'openai/resources/responses/responses';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { AiTurnModule } from '../src/ai/ai-turn.module.js';
import { AiTurn, AiTurnError } from '../src/ai/ai-turn.js';
import type { ModelRequest } from '../src/ai/model-client.js';
import {
  modelCall,
  modelRefusal,
  modelText,
  ScriptedModelClient,
} from '../src/ai/scripted-model-client.js';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import {
  aiTurns,
  conversations,
  customerIdentities,
  customers,
  leads,
  messages,
  searches,
  suppliers,
  toolCalls,
} from '../src/db/schema.js';
import { FakeSamoServer } from './support/fake-samo-server.js';
import {
  clearSearchCatalog,
  daysFromToday,
  pricesAnswer,
  type ScriptedPrice,
  type SearchSuppliers,
  seedSearchCatalog,
} from './support/search-catalog.js';
import { createWorkerTestModule } from './support/worker-test-module.js';

const KOMPAS_TOKEN = 'fake-samo-token-ai-turn-lead-kompas';
const HOTELS: ScriptedPrice[] = [{ hotelKey: '1002', hotel: 'Kompas Four', price: 700 }];
/** A number of this file: tests of other files never use it. */
const numberOf = () => `9969${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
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

/** The outputs of the functions in a request, parsed. */
function outputsOf(request: ModelRequest): Record<string, unknown>[] {
  return (request.input as ResponseInputItem[])
    .filter((item) => item.type === 'function_call_output')
    .map((item) => JSON.parse((item as { output: string }).output) as Record<string, unknown>);
}

/**
 * A pass of the AI's turn that makes a lead or asks for a manager (stage 4, part 3), with the
 * scripted model and Kompas on a fake SAMO server: the pass gives the job the handoff with its reply.
 */
describe("the AI's turn that hands the conversation over", () => {
  const model = new ScriptedModelClient();
  let kompas: FakeSamoServer;
  let moduleRef: TestingModule;
  let db: Db;
  let turn: AiTurn;
  let ids: SearchSuppliers;
  const customerIds: string[] = [];

  /** A conversation whose customer (from `phone`) wrote `text`, with a running turn. */
  const conversationWith = async (text: string, phone: string) => {
    const [customer] = await db.insert(customers).values({ phone }).returning();
    customerIds.push(customer!.id);
    const [conversation] = await db
      .insert(conversations)
      .values({ customerId: customer!.id, channel: 'whatsapp', mode: 'ai' })
      .returning();
    await db.insert(messages).values({
      conversationId: conversation!.id,
      channel: 'whatsapp',
      direction: 'in',
      author: 'customer',
      type: 'text',
      text,
      status: 'received',
      externalId: `test-ai-turn-lead-${randomUUID()}`,
      occurredAt: new Date(Date.now() - 60_000),
    });
    const [row] = await db
      .insert(aiTurns)
      .values({ conversationId: conversation!.id, leaseUntil: new Date(Date.now() + 60_000) })
      .returning();
    return { conversationId: conversation!.id, turnId: row!.id };
  };

  beforeAll(async () => {
    kompas = await FakeSamoServer.start(KOMPAS_TOKEN);
    moduleRef = await createWorkerTestModule({
      imports: [AiTurnModule.forRoot({ modelClient: model })],
      env: { SUPPLIER_1_BASE_URL: kompas.baseUrl, SUPPLIER_1_API_TOKEN: KOMPAS_TOKEN },
      settings: {
        'search.cacheMinutes': 0,
        'business.kgsRates': { USD: 87.5 },
        // The searches of the links of the hotels ask the same scripted model (part 5h): off here.
        'hotels.bookingLinks': false,
      },
    });
    db = moduleRef.get<Db>(DATABASE);
    turn = moduleRef.get(AiTurn);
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
    model.script();
    if (customerIds.length === 0) return;
    const ofTest = db
      .select({ id: conversations.id })
      .from(conversations)
      .where(inArray(conversations.customerId, customerIds));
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

  it('searches, makes the lead the customer chose, and gives the reply with the handoff', async () => {
    const phone = numberOf();
    const one = await conversationWith('Турция через месяц на неделю, двое. Беру, Айгуль', phone);
    model.script(
      modelCall('search_tours', SEARCH),
      modelCall('create_lead', {
        offer: '№1',
        list: null,
        customer_name: 'Айгуль',
        accepted_price: null,
        children_ages_assumed: null,
        customer_phone: null,
      }),
      (request) => {
        const made = outputsOf(request).at(-1)!;
        return modelText(`Заявка оформлена: ${String(made.price)}. ${String(made.reply_promise)}`);
      },
    );

    const reply = await turn.run(one.conversationId, { turnId: one.turnId });

    const [lead] = await db
      .select()
      .from(leads)
      .where(eq(leads.conversationId, one.conversationId));
    expect(reply.handoff).toEqual({ reason: 'lead', leadId: lead!.id });
    expect(reply.text).toMatch(/^Заявка оформлена: 700 USD\. /);
    expect(lead).toMatchObject({ phone, customerName: 'Айгуль', recheckStatus: 'same' });
    expect(
      (
        await db
          .select()
          .from(toolCalls)
          .where(eq(toolCalls.aiRunId, reply.runId))
          .orderBy(toolCalls.step, toolCalls.createdAt, toolCalls.id)
      ).map((call) => [call.name, call.status]),
    ).toEqual([
      ['search_tours', 'ok'],
      ['create_lead', 'ok'],
    ]);
    expect(JSON.stringify(model.requests)).not.toContain(phone);
  });

  it('tells the model the phone is known when only the channel has it', async () => {
    const phone = numberOf();
    const one = await conversationWith('Здравствуйте', phone);
    const [conversation] = await db
      .select({ customerId: conversations.customerId })
      .from(conversations)
      .where(eq(conversations.id, one.conversationId));
    await db
      .update(customers)
      .set({ phone: null })
      .where(eq(customers.id, conversation!.customerId));
    await db.insert(customerIdentities).values({
      customerId: conversation!.customerId,
      channel: 'whatsapp',
      kind: 'phone',
      externalId: phone,
    });
    let seen = '';
    model.script((request) => {
      seen = JSON.stringify(request.input);
      return modelText('Здравствуйте!');
    });

    await turn.run(one.conversationId, { turnId: one.turnId });

    expect(seen).toContain('Номер телефона клиента известен из WhatsApp');
    expect(seen).not.toContain(phone);
  });

  it('gives no handoff when no tool asked for one', async () => {
    const one = await conversationWith('Здравствуйте', numberOf());
    model.script(modelText('Здравствуйте! Куда хотите поехать?'));

    const reply = await turn.run(one.conversationId, { turnId: one.turnId });

    expect(reply.handoff).toBeNull();
  });

  it('keeps the handoff a tool asked for when the pass then fails', async () => {
    const one = await conversationWith('Позовите человека', numberOf());
    model.script(
      modelCall('handoff_to_human', {
        reason: 'customer_asked',
        summary: 'Просит менеджера',
        customer_phone: null,
      }),
      modelRefusal(),
    );

    const error = await turn.run(one.conversationId, { turnId: one.turnId }).then(
      () => undefined,
      (thrown: unknown) => thrown,
    );

    expect(error).toBeInstanceOf(AiTurnError);
    expect(error).toMatchObject({
      code: 'refusal',
      status: 'failed',
      handoff: { reason: 'asked', topic: 'customer_asked', summary: 'Просит менеджера' },
    });
  });

  it('makes no lead at a new price the model accepts in the pass that told it', async () => {
    const one = await conversationWith(
      'Турция через месяц на неделю, двое. Беру, Айгуль',
      numberOf(),
    );
    model.script(
      modelCall('search_tours', SEARCH),
      () => {
        kompas.reply('SearchTour_PRICES', (params) =>
          pricesAnswer(params, [{ ...HOTELS[0]!, price: 750 }]),
        );
        return modelCall('create_lead', {
          offer: '№1',
          list: null,
          customer_name: 'Айгуль',
          accepted_price: null,
          children_ages_assumed: null,
          customer_phone: null,
        });
      },
      modelCall('create_lead', {
        offer: '№1',
        list: null,
        customer_name: 'Айгуль',
        accepted_price: '750 USD',
        children_ages_assumed: null,
        customer_phone: null,
      }),
      modelText('Цена изменилась: 750 USD. Согласны?'),
    );

    try {
      const reply = await turn.run(one.conversationId, { turnId: one.turnId });

      expect(reply.handoff).toBeNull();
      expect(
        await db.select().from(leads).where(eq(leads.conversationId, one.conversationId)),
      ).toEqual([]);
      expect(
        (
          await db
            .select()
            .from(toolCalls)
            .where(eq(toolCalls.aiRunId, reply.runId))
            .orderBy(toolCalls.step, toolCalls.createdAt, toolCalls.id)
        ).map((call) => [call.name, call.error]),
      ).toEqual([
        ['search_tours', null],
        ['create_lead', null],
        ['create_lead', 'price_not_answered'],
      ]);
    } finally {
      kompas.reply('SearchTour_PRICES', (params) => pricesAnswer(params, HOTELS));
    }
  });
});
