import { randomUUID } from 'node:crypto';
import { AI_MODELS, aiCostUsd } from '@amin/contracts';
import type { TestingModule } from '@nestjs/testing';
import { and, eq, gte, inArray } from 'drizzle-orm';
import type {
  ResponseInputItem,
  ResponseOutputMessage,
} from 'openai/resources/responses/responses';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { formatMoney } from '../src/ai/ai-format.js';
import { AiRunLog, usageOf } from '../src/ai/ai-run-log.js';
import { AiTurnModule } from '../src/ai/ai-turn.module.js';
import { AiTurn, AiTurnError } from '../src/ai/ai-turn.js';
import { ModelError, type ModelRequest } from '../src/ai/model-client.js';
import {
  modelCall,
  modelIncomplete,
  modelRefusal,
  modelText,
  ScriptedModelClient,
  scriptedReasoning,
  scriptedUsage,
  type ScriptStep,
} from '../src/ai/scripted-model-client.js';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import {
  aiRuns,
  aiTurns,
  conversations,
  customers,
  messages,
  offers,
  searches,
  supplierErrors,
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
import { createWorkerTestModule, type TestSettings } from './support/worker-test-module.js';
import { SUPPLIERS_FAILED_MESSAGE } from '../src/ai/ai-tools.js';

const KOMPAS_TOKEN = 'fake-samo-token-ai-turn-kompas';
/** Made up: the turn never reaches OpenAI here, the scripted model answers. */
const OPENAI_KEY = 'sk-proj-TESTONLY-ai-turn-0123456789abcdef';
const HOTELS: ScriptedPrice[] = [
  { hotelKey: '1001', hotel: 'Kompas Five', price: 900, star: '*****' },
  { hotelKey: '1002', hotel: 'Kompas Four', price: 700, star: '****' },
];
const LUNA = AI_MODELS[0];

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
 * A pass of the AI's turn end to end, with the scripted model (no request reaches OpenAI), the
 * search at Kompas on a fake SAMO server and Crystal Bay on but not configured.
 */
describe("the AI's turn", () => {
  const model = new ScriptedModelClient();
  const settings: TestSettings = {};
  let kompas: FakeSamoServer;
  let moduleRef: TestingModule;
  let db: Db;
  let turn: AiTurn;
  let ids: SearchSuppliers;
  const customerIds: string[] = [];

  /** A conversation whose customer wrote `texts`, with a running turn. */
  const conversationWith = async (texts: readonly string[], phone?: string) => {
    const [customer] = await db
      .insert(customers)
      .values(phone === undefined ? {} : { phone })
      .returning();
    customerIds.push(customer!.id);
    const [conversation] = await db
      .insert(conversations)
      .values({ customerId: customer!.id, channel: 'whatsapp', mode: 'ai' })
      .returning();
    const start = Date.now() - 60_000;
    const rows =
      texts.length === 0
        ? []
        : await db
            .insert(messages)
            .values(
              texts.map((text, index) => ({
                conversationId: conversation!.id,
                channel: 'whatsapp' as const,
                direction: 'in' as const,
                author: 'customer' as const,
                type: 'text' as const,
                text,
                status: 'received' as const,
                externalId: `test-ai-turn-${randomUUID()}`,
                occurredAt: new Date(start + index * 1_000),
              })),
            )
            .returning({ id: messages.id });
    const [row] = await db
      .insert(aiTurns)
      .values({ conversationId: conversation!.id, leaseUntil: new Date(Date.now() + 60_000) })
      .returning();
    return {
      conversationId: conversation!.id,
      customerId: customer!.id,
      turnId: row!.id,
      lastMessageId: rows.at(-1)?.id as string,
    };
  };
  const runOf = async (id: string) => (await db.select().from(aiRuns).where(eq(aiRuns.id, id)))[0]!;
  const failureOf = async (work: Promise<unknown>): Promise<AiTurnError> => {
    const error = await work.then(
      () => undefined,
      (thrown: unknown) => thrown,
    );
    if (!(error instanceof AiTurnError))
      throw new Error(`expected an AiTurnError, got ${String(error)}`);
    return error;
  };

  beforeAll(async () => {
    kompas = await FakeSamoServer.start(KOMPAS_TOKEN);
    moduleRef = await createWorkerTestModule({
      imports: [AiTurnModule.forRoot({ modelClient: model })],
      env: {
        SUPPLIER_1_BASE_URL: kompas.baseUrl,
        SUPPLIER_1_API_TOKEN: KOMPAS_TOKEN,
        OPENAI_API_KEY: OPENAI_KEY,
      },
      settings,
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
  });

  const reset = () => {
    for (const key of Object.keys(settings)) delete settings[key as keyof TestSettings];
    Object.assign(settings, {
      'search.cacheMinutes': 0,
      'ai.dailyBudgetUsd': 100,
      'business.kgsRates': { USD: 87.5 },
      // The searches of the links of the hotels ask the same scripted model (part 5h): off here.
      'hotels.bookingLinks': false,
    } satisfies TestSettings);
    kompas.reset();
    kompas.reply('SearchTour_PRICES', (params) => pricesAnswer(params, HOTELS));
    model.script();
  };
  beforeAll(reset);

  afterEach(async () => {
    reset();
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

  it('answers in one request that keeps OpenAI nothing, and records it with its tokens and cost', async () => {
    const one = await conversationWith(['Здравствуйте! Какие туры есть?']);
    const usage = scriptedUsage(5_200, 140, { cacheWrite: 4_800, reasoning: 60 });
    model.script(modelText('Здравствуйте! Куда и когда хотите поехать?', { usage }));

    const reply = await turn.run(one.conversationId, { turnId: one.turnId });

    expect(reply).toMatchObject({
      text: 'Здравствуйте! Куда и когда хотите поехать?',
      triggerMessageId: one.lastMessageId,
      language: 'ru',
      steps: 1,
    });
    const [request] = model.requests;
    expect(request).toMatchObject({
      model: 'gpt-6-luna',
      store: false,
      include: ['reasoning.encrypted_content'],
      parallel_tool_calls: false,
      tool_choice: 'auto',
      reasoning: { effort: 'low' },
      text: { verbosity: 'low' },
      max_output_tokens: 4_000,
      prompt_cache_key: 'amin-ai',
    });
    expect(request!.tools!.map((tool) => (tool as { name: string }).name)).toEqual([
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
    expect((request!.input as ResponseInputItem[]).at(-1)).toMatchObject({ role: 'developer' });
    expect(await runOf(reply.runId)).toMatchObject({
      status: 'running',
      steps: 1,
      inputTokens: 5_200,
      cacheWriteTokens: 4_800,
      outputTokens: 140,
      reasoningTokens: 60,
      costUsd: aiCostUsd(LUNA, usageOf(usage)),
      triggerMessageId: one.lastMessageId,
      model: 'gpt-6-luna',
      effort: 'low',
      finishedAt: null,
    });
  });

  it("gives the customer the final answer only, not the model's commentary", async () => {
    const one = await conversationWith(['Здравствуйте']);
    const commentary = modelText('Сначала поздороваюсь.');
    const answer = modelText('Здравствуйте! Куда хотите поехать?');
    model.script({
      ...answer,
      output: [
        { ...(commentary.output[0] as ResponseOutputMessage), phase: 'commentary' },
        { ...(answer.output[0] as ResponseOutputMessage), phase: 'final_answer' },
      ],
    });

    expect((await turn.run(one.conversationId, { turnId: one.turnId })).text).toBe(
      'Здравствуйте! Куда хотите поехать?',
    );
  });

  it('searches, gives the model the prices of the search, and the reasoning back as it came', async () => {
    // Stage 10, part 31: the fake answers every day's request with the same offers; a week's window.
    settings['search.windowDays'] = 7;
    const one = await conversationWith(['Хотим в Турцию через месяц на неделю, двое взрослых']);
    const reasoning = scriptedReasoning('encrypted-reasoning-of-step-1');
    model.script(modelCall('search_tours', SEARCH, { reasoning }), (request) => {
      const [found] = outputsOf(request);
      const first = (found!.offers as { offer: string; hotel: string; price: string }[])[0]!;
      return modelText(`${first.offer}: ${first.hotel}, ${first.price}.`);
    });

    const reply = await turn.run(one.conversationId, { turnId: one.turnId });

    expect(reply.text).toBe('№1: Kompas Four, 700 USD.');
    const [first, second] = model.requests as [ModelRequest, ModelRequest];
    const before = first.input as ResponseInputItem[];
    const after = second.input as ResponseInputItem[];
    // The input only grows; everything else is the same: the cache of the prompt serves it.
    expect(after.slice(0, before.length)).toEqual(before);
    expect({ ...second, input: undefined }).toEqual({ ...first, input: undefined });
    expect(after.slice(before.length, before.length + 2)).toEqual([
      reasoning,
      expect.objectContaining({ type: 'function_call', name: 'search_tours' }),
    ]);
    const [found] = outputsOf(second);
    const shown = await db
      .select({ price: offers.price, currency: offers.currency })
      .from(offers)
      .innerJoin(searches, eq(searches.id, offers.searchId))
      .where(eq(searches.conversationId, one.conversationId))
      .orderBy(offers.rank);
    expect((found!.offers as { price: string }[]).map((offer) => offer.price)).toEqual(
      shown.map((offer) => formatMoney(offer.price, offer.currency)),
    );
    const calls = await db.select().from(toolCalls).where(eq(toolCalls.aiRunId, reply.runId));
    expect(calls).toMatchObject([
      {
        step: 1,
        name: 'search_tours',
        status: 'ok',
        input: { country: 'Турция' },
        output: { status: 'found' },
      },
    ]);
    expect(await runOf(reply.runId)).toMatchObject({ steps: 2 });
  });

  it('asks the model no more once the daily limit is spent, and records the pass interrupted', async () => {
    const one = await conversationWith(['Хотим в Турцию через месяц на неделю, двое взрослых']);
    settings['ai.dailyBudgetUsd'] = 1;
    const usage = scriptedUsage(1_000, 2_000_000);
    expect(aiCostUsd(LUNA, usageOf(usage))).toBeGreaterThan(1);
    model.script(modelCall('search_tours', SEARCH, { usage }), modelText('Не должно прозвучать'));

    const error = await failureOf(turn.run(one.conversationId, { turnId: one.turnId }));

    expect(error).toMatchObject({ code: 'budget', status: 'interrupted' });
    expect(model.requests).toHaveLength(1);
    expect(await runOf(error.runId!)).toMatchObject({
      status: 'interrupted',
      error: 'budget',
      steps: 1,
    });
  });

  it('lets the model hear that a number was not shown to this customer, and go on', async () => {
    const one = await conversationWith(['Беру №1']);
    model.script(
      modelCall('get_offer_details', { offer: '№1', list: null }),
      modelText('Уточните, пожалуйста, какой тур вы выбрали.'),
    );

    const reply = await turn.run(one.conversationId, { turnId: one.turnId });

    expect(outputsOf(model.requests[1]!)).toEqual([
      expect.objectContaining({ error: 'unknown_offer' }),
    ]);
    expect(
      await db.select().from(toolCalls).where(eq(toolCalls.aiRunId, reply.runId)),
    ).toMatchObject([{ name: 'get_offer_details', status: 'error', error: 'unknown_offer' }]);
  });

  it('stops at ai.maxToolSteps: the last request may call no tool, with the same tools', async () => {
    settings['ai.maxToolSteps'] = 3;
    const one = await conversationWith(['Куда можно полететь?']);
    const ask = modelCall('get_search_options', { departure: null, country: null });
    model.script(ask, ask, ask);

    const error = await failureOf(turn.run(one.conversationId, { turnId: one.turnId }));

    expect(error).toMatchObject({ code: 'step_limit', status: 'failed' });
    expect(model.requests.map((request) => request.tool_choice)).toEqual(['auto', 'auto', 'none']);
    expect(model.requests[2]!.tools).toEqual(model.requests[0]!.tools);
    expect(await runOf(error.runId!)).toMatchObject({
      status: 'failed',
      error: 'step_limit',
      steps: 3,
      finishedAt: expect.any(Date) as Date,
    });
  });

  it('fails the pass on a reply cut short, refused or empty, and on a model that fails', async () => {
    const cases: [ScriptStep, string][] = [
      [modelIncomplete('max_output_tokens'), 'incomplete:max_output_tokens'],
      [modelIncomplete('content_filter'), 'incomplete:content_filter'],
      [modelRefusal(), 'refusal'],
      [modelText('   '), 'empty_reply'],
      [new ModelError('unavailable', { status: 503 }), 'model_unavailable'],
      [new ModelError('unauthorized', { status: 401 }), 'model_unauthorized'],
    ];
    for (const [step, code] of cases) {
      const one = await conversationWith(['Здравствуйте']);
      model.script(step);

      const error = await failureOf(turn.run(one.conversationId, { turnId: one.turnId }));

      expect(error).toMatchObject({ code, status: 'failed' });
      expect(error.message).toBe(`the AI's turn gave no reply: ${code}`);
      expect(await runOf(error.runId!)).toMatchObject({ status: 'failed', error: code });
    }
  });

  it('interrupts the pass, not fails it, when OpenAI asks to wait or the worker stops', async () => {
    const waiting = await conversationWith(['Здравствуйте']);
    const stopping = await conversationWith(['Здравствуйте']);
    model.script(new ModelError('rate_limited', { status: 429, retryAfterMs: 2_000 }));

    const limited = await failureOf(turn.run(waiting.conversationId, { turnId: waiting.turnId }));
    const stopped = await failureOf(
      turn.run(stopping.conversationId, { turnId: stopping.turnId, signal: AbortSignal.abort() }),
    );

    expect(limited).toMatchObject({
      code: 'model_rate_limited',
      status: 'interrupted',
      retryAfterMs: 2_000,
    });
    expect(await runOf(limited.runId!)).toMatchObject({
      status: 'interrupted',
      error: 'model_rate_limited',
    });
    expect(stopped).toMatchObject({ code: 'cancelled', status: 'interrupted' });
    expect(await runOf(stopped.runId!)).toMatchObject({ status: 'interrupted', error: null });
  });

  it('fails the pass as internal on a failure of our own, and leaves no pass running', async () => {
    const one = await conversationWith(['Здравствуйте']);
    model.script(() => Promise.reject(new TypeError('a bug of ours')));

    const error = await failureOf(turn.run(one.conversationId, { turnId: one.turnId }));

    expect(error).toMatchObject({ code: 'internal', status: 'failed' });
    expect(error.message).not.toContain('a bug of ours');
    expect(await runOf(error.runId!)).toMatchObject({
      status: 'failed',
      error: 'internal',
      finishedAt: expect.any(Date) as Date,
    });
  });

  it('fails the pass without a customer message, and as internal when even that record fails', async () => {
    const none = await conversationWith([]);

    const plain = await failureOf(turn.run(none.conversationId, { turnId: none.turnId }));

    expect(plain).toMatchObject({ code: 'no_customer_message', status: 'failed' });
    expect(await runOf(plain.runId!)).toMatchObject({
      status: 'failed',
      error: 'no_customer_message',
    });
    expect(model.requests).toHaveLength(0);

    const again = await conversationWith([]);
    const fail = vi
      .spyOn(moduleRef.get(AiRunLog), 'fail')
      .mockRejectedValueOnce(new Error('the database is gone'));

    const broken = await failureOf(turn.run(again.conversationId, { turnId: again.turnId }));
    fail.mockRestore();

    expect(broken).toMatchObject({ code: 'internal', status: 'failed' });
    expect(await runOf(broken.runId!)).toMatchObject({ status: 'failed', error: 'internal' });
  });

  it('sends the model no variable of the environment, no id, no phone and no answer of a supplier', async () => {
    vi.stubEnv('AMIN_TEST_SECRET_TOKEN', 'env-token-value-must-not-leak');
    vi.stubEnv('AMIN_TEST_API_KEY', 'env-key-value-must-not-leak');
    try {
      const one = await conversationWith(['Хотим в Турцию'], '996555123456');
      model.script(
        modelCall('search_tours', SEARCH),
        modelCall('get_offer_details', { offer: '№1', list: null }),
        modelText('№1 — Kompas Four, 700 USD.'),
      );

      await turn.run(one.conversationId, { turnId: one.turnId });

      const sent = JSON.stringify(model.requests);
      const secrets = Object.entries(process.env)
        .filter(
          ([name, value]) => /TOKEN|KEY/i.test(name) && value !== undefined && value.length >= 8,
        )
        .map(([, value]) => value!);
      expect(secrets).toContain('env-token-value-must-not-leak');
      for (const value of [...secrets, KOMPAS_TOKEN, OPENAI_KEY, kompas.baseUrl, '127.0.0.1']) {
        expect(sent).not.toContain(value);
      }
      const stored = await db
        .select({ id: offers.id, external: offers.externalOfferId, searchId: offers.searchId })
        .from(offers)
        .innerJoin(searches, eq(searches.id, offers.searchId))
        .where(eq(searches.conversationId, one.conversationId));
      expect(stored.length).toBeGreaterThan(0);
      for (const value of [
        one.conversationId,
        one.customerId,
        one.turnId,
        one.lastMessageId,
        '996555123456',
        ...stored.flatMap((offer) => [offer.id, offer.external, offer.searchId]),
      ]) {
        expect(sent).not.toContain(value);
      }
      expect(sent).not.toMatch(/\\"(raw|request|external_offer_id|externalOfferId)\\"/);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('keeps what the customer wrote out of the errors of a supplier that fails', async () => {
    const since = new Date(Date.now() - 1_000);
    const one = await conversationWith(['Меня зовут Айгуль Садыкова, хотим в Турцию']);
    kompas.reply('SearchTour_PRICES', { status: 500, raw: 'Internal Server Error' });
    model.script(
      modelCall('search_tours', SEARCH),
      modelText('Поставщик сейчас не отвечает, передаю менеджеру.'),
    );

    await turn.run(one.conversationId, { turnId: one.turnId });

    expect(outputsOf(model.requests[1]!)).toEqual([
      { error: 'all_suppliers_failed', message: SUPPLIERS_FAILED_MESSAGE },
    ]);
    // The log of failures writes its rows a second after the first one (SUPPLIER_ERROR_LOG_LIMITS).
    await vi.waitFor(
      async () => {
        const rows = await db
          .select()
          .from(supplierErrors)
          .where(
            and(eq(supplierErrors.supplierId, ids.kompas), gte(supplierErrors.occurredAt, since)),
          );
        expect(rows.length).toBeGreaterThan(0);
        expect(JSON.stringify(rows)).not.toMatch(/Айгуль|Садыков/);
      },
      { timeout: 5_000, interval: 100 },
    );
  });
});
