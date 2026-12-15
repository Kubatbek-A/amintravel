import { randomBytes } from 'node:crypto';
import { AI_MODELS, aiCostUsd, type TestChatRequest } from '@amin/contracts';
import type { TestingModule } from '@nestjs/testing';
import { asc, count, eq, getTableColumns, inArray } from 'drizzle-orm';
import type { ResponseInputItem } from 'openai/resources/responses/responses';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { AI_RULES, VOICE_MARKS } from '../src/ai/ai-context.js';
import { AiRunLog, usageOf } from '../src/ai/ai-run-log.js';
import { AiTurnModule } from '../src/ai/ai-turn.module.js';
import { AiUsage } from '../src/ai/ai-usage.js';
import { ModelError, type ModelRequest } from '../src/ai/model-client.js';
import { PromptsStore } from '../src/ai/prompts-store.js';
import {
  modelCall,
  modelText,
  ScriptedModelClient,
  scriptedUsage,
} from '../src/ai/scripted-model-client.js';
import { removeOldTestChatTurns } from '../src/ai/test-chat/test-chat-retention.js';
import { TestChatRunner } from '../src/ai/test-chat/test-chat-runner.js';
import type { TurnSearch } from '../src/ai/test-chat/test-chat-tools.js';
import type { ExcursionTourData } from '../src/excursions/excursion-tours.js';
import { hashPassword } from '../src/auth/password.js';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import {
  aiRuns,
  aiTestTurns,
  aiToolTraces,
  leads,
  managers,
  messages,
  offers,
  suppliers,
  toolCalls,
} from '../src/db/schema.js';
import type { KnowledgeSearch } from '../src/knowledge/knowledge-search.js';
import { NO_HOTEL_LINKS } from '../src/hotels/hotel-links.js';
import { NO_HOTEL_DETAILS } from '../src/search/hotel-details.js';
import type { SearchOptionsService } from '../src/search/search-options.js';
import { type StoredOffer, toOfferSummary } from '../src/search/search-store.js';
import type { SearchOptions } from '../src/search/search.service.js';
import type { SettingsService } from '../src/settings/settings.service.js';
import { LeadFixtures } from './support/lead-fixtures.js';
import {
  createWorkerTestModule,
  settingsStub,
  type TestSettings,
} from './support/worker-test-module.js';

const runId = randomBytes(3).toString('hex');
const LUNA = AI_MODELS[0];
const QUIET = { info: () => undefined, warn: () => undefined };
const SEARCH = {
  departure: null,
  country: 'Турция',
  resorts: [],
  check_in_from: '2027-03-01',
  check_in_to: '2027-03-03',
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

const customer = (text: string, voice = false) => ({ author: 'customer' as const, text, voice });
const ai = (text: string) => ({ author: 'ai' as const, text, voice: false });

/** What the last tool answered in the request (its output, parsed). */
const lastOutput = (request: ModelRequest): Record<string, unknown> => {
  const item = (request.input as ResponseInputItem[]).at(-1);
  if (item?.type !== 'function_call_output') throw new Error('no output of a tool');
  return JSON.parse(item.output as string) as Record<string, unknown>;
};

/**
 * A turn of the test chat end to end (stage 6, part 5b): the worker's own AiTurn and AiTools over
 * the world of the test, with the scripted model (no request reaches OpenAI), a search and a
 * knowledge base of the test's own (no supplier), and the real tables for the pass and the offers.
 */
describe('the turn of the test chat', () => {
  const model = new ScriptedModelClient();
  const settings: TestSettings = {};
  const searchCalls: SearchOptions[] = [];
  let knowledgeFinds = 0;
  let moduleRef: TestingModule;
  let db: Db;
  let fixtures: LeadFixtures;
  let runner: TestChatRunner;
  let managerId: string;
  let offerIds: string[];
  let shownOffers: StoredOffer[];
  const extraRunIds: string[] = [];

  const fakeSearch: TurnSearch = {
    search: (_query, options = {}) => {
      searchCalls.push(options);
      return Promise.resolve({
        kind: 'results',
        searchId: shownOffers[0]!.searchId,
        partial: false,
        cached: false,
        searchedAt: new Date().toISOString(),
        suppliers: [
          {
            supplier: 'kompas',
            name: 'Kompas',
            outcome: 'ok',
            requests: 1,
            offers: shownOffers.length,
            narrowed: false,
            error: null,
            busy: false,
            skipReason: null,
          },
        ],
        total: shownOffers.length,
        offers: shownOffers.map((offer) => toOfferSummary(offer)),
      });
    },
    // The rest of what the tools ask (stage 10, part 14): nothing of them in these tests.
    datePrices: () => Promise.resolve([]),
    departuresTo: () => Promise.resolve([]),
    aiList: (_searchId, listed) => Promise.resolve([...listed]),
    countriesOfPlace: () => Promise.resolve([]),
    emptyLook: () => Promise.resolve({ noSeats: [], nearest: [] }),
    nearDates: () => Promise.resolve(undefined),
    searchOffers: () => Promise.resolve([]),
    agencyHotels: () => Promise.resolve(new Map()),
    offersByIds: () => Promise.resolve([]),
  };
  const fakeOptions: Pick<SearchOptionsService, 'options'> = {
    options: () =>
      Promise.resolve({
        departures: ['Бишкек'],
        countries: ['Турция'],
        resorts: ['Кемер'],
        meals: ['AI'],
        stars: [4, 5],
        suppliers: [],
        unavailable: null,
      }),
  };
  const fakeKnowledge: Pick<KnowledgeSearch, 'find'> = {
    find: () => {
      knowledgeFinds += 1;
      return Promise.resolve({
        method: 'text',
        articles: [
          {
            id: 'a1',
            title: 'Виза в Турцию',
            content: 'Виза не нужна до 30 дней.',
            language: 'ru',
            updated: '2026-10-01',
          },
        ],
      });
    },
  };

  const turnWith = async (request: TestChatRequest): Promise<string> => {
    const [row] = await db
      .insert(aiTestTurns)
      .values({ managerId, request })
      .returning({ id: aiTestTurns.id });
    return row!.id;
  };
  const turnRow = async (id: string) =>
    (await db.select().from(aiTestTurns).where(eq(aiTestTurns.id, id)))[0]!;
  const shownTwo = () => [
    { number: 1, offerId: offerIds[0]! },
    { number: 2, offerId: offerIds[1]! },
  ];

  beforeAll(async () => {
    moduleRef = await createWorkerTestModule({
      imports: [AiTurnModule.forRoot({ modelClient: model })],
      settings,
    });
    db = moduleRef.get<Db>(DATABASE);
    const [manager] = await db
      .insert(managers)
      .values({
        username: `test-chat-${runId}`,
        name: 'Test chat',
        passwordHash: await hashPassword('irrelevant-password-1'),
        role: 'admin',
      })
      .returning({ id: managers.id });
    managerId = manager!.id;
    fixtures = new LeadFixtures(db, `test-chat-${runId}-`);
    const [kompas] = await db
      .select({ id: suppliers.id })
      .from(suppliers)
      .where(eq(suppliers.code, 'kompas'));
    offerIds = await fixtures.offers(kompas!.id, 2, 900);
    shownOffers = await db
      .select({ ...getTableColumns(offers), supplierCode: suppliers.code })
      .from(offers)
      .innerJoin(suppliers, eq(suppliers.id, offers.supplierId))
      .where(inArray(offers.id, offerIds))
      .orderBy(asc(offers.rank));
    runner = new TestChatRunner(
      db,
      fakeSearch,
      fakeOptions,
      settingsStub(settings),
      moduleRef.get(PromptsStore),
      fakeKnowledge,
      NO_HOTEL_DETAILS,
      NO_HOTEL_LINKS,
      model,
      moduleRef.get(AiRunLog),
      QUIET,
    );
  });

  const reset = () => {
    for (const key of Object.keys(settings)) delete settings[key as keyof TestSettings];
    Object.assign(settings, {
      'ai.dailyBudgetUsd': 100,
      'business.kgsRates': { USD: 87.5 },
    } satisfies TestSettings);
    model.script();
    searchCalls.length = 0;
    knowledgeFinds = 0;
  };
  beforeAll(reset);

  afterEach(async () => {
    reset();
    if (extraRunIds.length > 0) {
      await db.delete(aiRuns).where(inArray(aiRuns.id, extraRunIds));
      extraRunIds.length = 0;
    }
  });

  afterAll(async () => {
    const turns = await db
      .select({ runId: aiTestTurns.aiRunId })
      .from(aiTestTurns)
      .where(eq(aiTestTurns.managerId, managerId));
    const runIds = turns.map((turn) => turn.runId).filter((id) => id !== null);
    // The manager goes with the turns of the test; the passes stay for good — gone here only.
    await db.delete(managers).where(eq(managers.id, managerId));
    if (runIds.length > 0) await db.delete(aiRuns).where(inArray(aiRuns.id, runIds));
    await fixtures.clear();
    await moduleRef.close();
  });

  it('answers a first message with the greeting and without the privacy link, records the pass as a test, and writes no message', async () => {
    const text = `Здравствуйте! Куда и когда хотите поехать? ${runId}`;
    const usage = scriptedUsage(5_200, 140, { cacheWrite: 4_800, reasoning: 60 });
    model.script(modelText(text, { usage }));
    const id = await turnWith({ messages: [customer('Здравствуйте, хочу тур')], shown: [] });

    expect(await runner.run(id)).toEqual({ outcome: 'done' });

    const row = await turnRow(id);
    expect(row.status).toBe('done');
    // The AI gives no link to the privacy policy (stage 10, part 21; the owner, 2026-11-23).
    expect(row.reply).toBe(text);
    expect((model.requests[0]!.input as { content: string }[]).at(-1)!.content).not.toContain(
      'Политика данных',
    );
    expect(row.error).toBeNull();
    expect(row.finishedAt).not.toBeNull();
    expect(row.shown).toEqual([]);
    expect(row.report).toMatchObject({
      model: 'gpt-6-luna',
      effort: 'low',
      steps: 1,
      inputTokens: 5_200,
      cacheReadTokens: 0,
      cacheWriteTokens: 4_800,
      outputTokens: 140,
      reasoningTokens: 60,
      costUsd: aiCostUsd(LUNA, usageOf(usage)),
      language: 'ru',
      tools: [],
      handoff: null,
    });
    expect(row.report?.promptVersions).toMatchObject({
      'system.role': expect.any(Number) as number,
      'service.greeting': expect.any(Number) as number,
    });
    expect(row.report?.durationMs).toBeGreaterThanOrEqual(0);
    const [run] = await db.select().from(aiRuns).where(eq(aiRuns.id, row.aiRunId!));
    expect(run).toMatchObject({
      source: 'test_chat',
      conversationId: null,
      turnId: null,
      triggerMessageId: null,
      status: 'replied',
      steps: 1,
      inputTokens: 5_200,
      costUsd: aiCostUsd(LUNA, usageOf(usage)),
    });
    expect(run!.finishedAt).not.toBeNull();
    // The same request as a customer's turn: the instructions, the tools, the history as data.
    const [request] = model.requests;
    expect(request!.instructions).toContain(AI_RULES);
    expect((request!.tools ?? []).map((tool) => (tool as { name: string }).name)).toEqual([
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
    expect(request).toMatchObject({ model: 'gpt-6-luna', store: false, tool_choice: 'auto' });
    const input = request!.input as { role: string; content: string }[];
    expect(input[0]).toEqual({ role: 'user', content: 'Здравствуйте, хочу тур' });
    expect(input.at(-1)!.role).toBe('developer');
    expect(input.at(-1)!.content).toContain('известен из WhatsApp');
    // Nothing of the test is a message of a customer.
    const stored = await db
      .select({ n: count() })
      .from(messages)
      .where(eq(messages.text, row.reply!));
    expect(stored[0]!.n).toBe(0);
  });

  it('checks the excursion tours as the customer gets them: the dates asked, the poster, its photo, the reply, the PDF, the photo asked (stage 10, part 100)', async () => {
    const file = (id: string) => `https://amin.example/api/excursion-files/${id}`;
    const tour: ExcursionTourData = {
      id: 'vek',
      name: 'Великолепный век',
      country: 'Турция',
      route: 'Стамбул - Анталия',
      departureCity: 'Бишкек',
      nights: 7,
      includes: null,
      arrivalFee: '300 USD с человека',
      singleFee: '200 USD',
      program: 'День 1. Стамбул.',
      partner: 'Наследие Турции',
      note: null,
      facts: null,
      dates: [
        { departsOn: '2099-01-02', price: 599, currency: 'USD' },
        { departsOn: '2099-12-26', price: 499, currency: 'USD' },
      ],
      posters: [
        {
          id: 'w',
          title: 'Январь–март',
          text: '*РАСПИСАНИЕ НА 2099* 🤩\n\n💵Сумма _обязательной доплаты 300$_ в туре',
          facts: null,
          startsOn: '2099-01-01',
          endsOn: '2099-03-31',
          photos: [{ id: 'w-1', url: file('w-1'), mimeType: 'image/jpeg' }],
        },
        {
          id: 'ny',
          title: 'Новогодняя дата',
          text: '🎄 *НОВОГОДНЯЯ ДАТА* 🥳\n\n💵Сумма _обязательной доплаты 300$_ в туре',
          facts: null,
          startsOn: '2099-12-20',
          endsOn: '2099-12-31',
          photos: [{ id: 'ny-1', url: file('ny-1'), mimeType: 'image/jpeg' }],
        },
      ],
      programFile: { id: 'pdf', url: file('pdf'), mimeType: 'application/pdf' },
    };
    const excursions = new TestChatRunner(
      db,
      fakeSearch,
      fakeOptions,
      settingsStub(settings),
      moduleRef.get(PromptsStore),
      fakeKnowledge,
      NO_HOTEL_DETAILS,
      NO_HOTEL_LINKS,
      model,
      moduleRef.get(AiRunLog),
      QUIET,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      { active: () => Promise.resolve([structuredClone(tour)]) },
    );
    const asked = 'Туры есть на Новый год и в январе-марте. На какие даты вы смотрите?';

    // No dates: nothing sent, the question of the dates.
    model.script(
      modelCall('search_excursion_tours', { country: 'Турция', date_from: null, date_to: null }),
      modelText(asked),
    );
    const first = await turnWith({
      messages: [customer('Хотим экскурсионный тур по Турции')],
      shown: [],
    });
    expect(await excursions.run(first)).toEqual({ outcome: 'done' });
    const one = await turnRow(first);
    expect(lastOutput(model.requests.at(-1)!)).toMatchObject({
      status: 'dates_unknown',
      periods: ['«Январь-март»: 02.01.2099', '«Новогодняя дата»: 26.12.2099'],
    });
    expect(one.reply).toBe(asked);
    expect(one.report?.messages).toEqual([{ kind: 'text', text: asked }]);

    // The tour named with the date: its poster, its photo, the reply, the PDF — in the order of WhatsApp.
    const told = 'Это групповой тур с гидом по программе.\nОтправляю программу тура в PDF.';
    model.script(
      modelCall('get_excursion_tour', {
        tour: 'Великолепный век',
        date_from: '2099-01-02',
        date_to: '2099-01-02',
      }),
      modelText(told),
    );
    const history = [customer('Хотим экскурсионный тур по Турции'), ai(asked)];
    const second = await turnWith({
      messages: [...history, customer('Великолепный век на 2 января')],
      shown: [],
    });
    expect(await excursions.run(second)).toEqual({ outcome: 'done' });
    const two = await turnRow(second);
    const sent = two.report?.messages ?? [];
    expect(sent.map((one) => one.kind)).toEqual(['text', 'image', 'text', 'document']);
    const poster = sent[0]?.kind === 'text' ? sent[0].text : '';
    expect(poster).toContain('*РАСПИСАНИЕ НА 2099* 🤩');
    expect(poster).toContain('📅 02.01.2099 - 599 $');
    expect(sent[1]).toEqual({
      kind: 'image',
      url: file('w-1'),
      fileName: 'Великолепный век - Январь-март.jpg',
    });
    expect(sent[2]).toEqual({ kind: 'text', text: told });
    expect(sent[3]).toEqual({
      kind: 'document',
      url: file('pdf'),
      fileName: 'Великолепный век - программа.pdf',
      caption: 'Программа тура «Великолепный век»',
    });
    // The reply keeps the marks of the files: the next turn knows what went.
    expect(two.reply).toContain(`🖼️ Фото «Великолепный век - Январь-март.jpg»: ${file('w-1')}`);
    expect(two.reply).toContain(`📄 PDF «Великолепный век - программа.pdf»: ${file('pdf')}`);

    // The photo asked again: the photo alone, the text not twice.
    model.script(
      modelCall('get_excursion_tour', {
        tour: 'Великолепный век',
        date_from: '2099-01-02',
        date_to: '2099-01-02',
        photo: true,
      }),
      modelText('Отправляю фото афиши ещё раз.'),
    );
    const third = await turnWith({
      messages: [
        ...history,
        customer('Великолепный век на 2 января'),
        ai(two.reply!),
        customer('А фото есть?'),
      ],
      shown: [],
    });
    expect(await excursions.run(third)).toEqual({ outcome: 'done' });
    const three = await turnRow(third);
    expect(three.report?.messages).toEqual([
      { kind: 'image', url: file('w-1'), fileName: 'Великолепный век - Январь-март.jpg' },
      { kind: 'text', text: 'Отправляю фото афиши ещё раз.' },
    ]);
    // Nothing of the test is a message of a customer.
    const stored = await db.select({ n: count() }).from(messages).where(eq(messages.text, told));
    expect(stored[0]!.n).toBe(0);
  });

  it('reads the history as it was sent, a voice message as its transcript, and greets no more after a reply', async () => {
    model.script(modelText('Понял вас.'));
    const id = await turnWith({
      messages: [
        customer('Привет'),
        ai('Здравствуйте! Куда хотите?'),
        customer('В Турцию на неделю', true),
      ],
      shown: [],
    });

    await runner.run(id);

    const input = model.requests[0]!.input as { role: string; content: string }[];
    expect(input.slice(0, 3)).toEqual([
      { role: 'user', content: 'Привет' },
      { role: 'assistant', content: 'Здравствуйте! Куда хотите?' },
      { role: 'user', content: `${VOICE_MARKS.transcript} В Турцию на неделю` },
    ]);
    expect((await turnRow(id)).reply).toBe('Понял вас.');
    expect((await turnRow(id)).report?.promptVersions).not.toHaveProperty('service.greeting');
  });

  it('searches for real without a conversation, numbers the offers for the test and gives them back with the reply', async () => {
    model.script(modelCall('search_tours', SEARCH), (request) =>
      modelText(`Нашёл ${String(lastOutput(request)['found'])}: №1 и №2`),
    );
    const id = await turnWith({
      messages: [customer('Турция, 2 взрослых, 7 ночей, в начале марта')],
      shown: [],
    });

    await runner.run(id);

    const row = await turnRow(id);
    expect(row.status).toBe('done');
    // The list of the offers, then the reply, as the customer would get them (stage 6, part 5g;
    // stage 10, part 55).
    expect(row.reply!.endsWith('\n\nНашёл 2: №1 и №2')).toBe(true);
    expect(row.reply).toMatch(/^\d{2}\.\d{2}\.\d{4}-/u);
    expect(row.reply).toMatch(/^№1 Hotel 1 \(Кемер\)$/mu);
    expect(row.reply).toMatch(/^№2 Hotel 2 \(Кемер\)$/mu);
    expect(row.reply).toContain('AI    STD');
    expect(row.shown).toEqual(shownTwo());
    // Stage 10, part 92: the places of the children by the owner's rule.
    expect(searchCalls).toEqual([
      { pageSize: 8, forAi: true, levels: true, childPlaces: 'default' },
    ]);
    expect(row.report?.steps).toBe(2);
    expect(row.report?.tools).toEqual([
      {
        step: 1,
        name: 'search_tours',
        status: 'ok',
        error: null,
        durationMs: expect.any(Number) as number,
        summary: { status: 'found', found: 2, partial: false, offers: ['№1', '№2'] },
      },
    ]);
    const calls = await db.select().from(toolCalls).where(eq(toolCalls.aiRunId, row.aiRunId!));
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ step: 1, name: 'search_tours', status: 'ok', error: null });
    // The trace without the customer's data is written for the test chat too (part 49, review).
    const traces = await db
      .select()
      .from(aiToolTraces)
      .where(eq(aiToolTraces.aiRunId, row.aiRunId!));
    expect(traces).toHaveLength(1);
    expect(traces[0]).toMatchObject({ step: 1, name: 'search_tours', status: 'ok', error: null });
    const [first] = lastOutput(model.requests[1]!)['offers'] as { offer: string; hotel: string }[];
    expect(first).toMatchObject({ offer: '№1', hotel: 'Hotel 1' });
  });

  it('tells the details of an offer shown earlier in the test by its number, and refuses a number it never showed', async () => {
    model.script(
      modelCall('get_offer_details', { offer: '№2', list: null }),
      modelCall('get_offer_details', { offer: '№9', list: null }),
      modelText('№2 — Hotel 2.'),
    );
    const id = await turnWith({
      messages: [customer('Турция'), ai('№1, №2'), customer('Расскажи про №2')],
      shown: shownTwo(),
    });

    await runner.run(id);

    const row = await turnRow(id);
    expect(row.shown).toEqual(shownTwo());
    expect(lastOutput(model.requests[1]!)).toMatchObject({
      status: 'found',
      offer: '№2',
      hotel: 'Hotel 2',
      price: '901 USD',
    });
    expect(lastOutput(model.requests[2]!)).toMatchObject({ error: 'unknown_offer' });
    expect(row.report?.tools).toMatchObject([
      {
        name: 'get_offer_details',
        status: 'ok',
        summary: { offer: '№2', hotel: 'Hotel 2', described: false },
      },
      { name: 'get_offer_details', status: 'error', error: 'unknown_offer' },
    ]);
    const input = model.requests[0]!.input as { role: string; content: string }[];
    expect(input.at(-1)!.content).toContain('Подборка 1 — текущая');
    expect(input.at(-1)!.content).toContain('№2 — Hotel 2');
  });

  it('makes no lead: create_lead is simulated, and the report says the AI would hand over', async () => {
    model.script(
      modelCall('create_lead', {
        offer: '№1',
        list: null,
        customer_name: 'Асан Асанов',
        accepted_price: null,
        children_ages_assumed: null,
        customer_phone: null,
      }),
      modelText('Заявка оформлена, менеджер ответит.'),
    );
    const id = await turnWith({
      messages: [customer('Турция'), ai('№1, №2'), customer('Беру №1, Асан Асанов')],
      shown: shownTwo(),
    });

    await runner.run(id);

    const row = await turnRow(id);
    expect(row.status).toBe('done');
    // The reply that makes the lead goes as the model said it: no link (stage 10, part 21).
    expect(row.reply).toBe('Заявка оформлена, менеджер ответит.');
    expect(row.report?.handoff).toEqual({
      reason: 'lead',
      offer: '№1',
      customerName: 'Асан Асанов',
      again: false,
    });
    expect(row.report?.tools[0]).toMatchObject({
      name: 'create_lead',
      status: 'ok',
      summary: { simulated: true, status: 'created', offer: '№1', customerName: 'Асан Асанов' },
    });
    expect(lastOutput(model.requests[1]!)).toMatchObject({
      status: 'created',
      lead_status: 'new',
      price: '900 USD',
      confirmed: true,
    });
    const made = await db
      .select({ n: count() })
      .from(leads)
      .where(inArray(leads.offerId, offerIds));
    expect(made[0]!.n).toBe(0);
  });

  it('hands over nowhere: handoff_to_human only shows what the AI would do', async () => {
    model.script(
      modelCall('handoff_to_human', {
        reason: 'customer_asked',
        summary: 'Клиент просит менеджера',
        customer_phone: null,
      }),
      modelText('Менеджер скоро ответит.'),
    );
    const id = await turnWith({ messages: [customer('Позовите менеджера')], shown: [] });

    await runner.run(id);

    const row = await turnRow(id);
    expect(row.status).toBe('done');
    expect(row.report?.handoff).toEqual({
      reason: 'asked',
      topic: 'customer_asked',
      summary: 'Клиент просит менеджера',
    });
    expect(row.report?.tools[0]).toMatchObject({
      name: 'handoff_to_human',
      summary: { simulated: true, topic: 'customer_asked' },
    });
  });

  it('asks the knowledge base for real and names the articles found', async () => {
    model.script(
      modelCall('search_knowledge_base', { query: 'виза Турция' }),
      modelText('Виза не нужна.'),
    );
    const id = await turnWith({ messages: [customer('Нужна ли виза в Турцию?')], shown: [] });

    await runner.run(id);

    expect(knowledgeFinds).toBe(1);
    expect((await turnRow(id)).report?.tools[0]).toMatchObject({
      name: 'search_knowledge_base',
      status: 'ok',
      summary: { status: 'found', titles: ['Виза в Турцию'] },
    });
  });

  it('records a failure of the model with its code, as a pass of the test', async () => {
    model.script(new ModelError('unavailable'));
    const id = await turnWith({ messages: [customer('Привет')], shown: [] });

    expect(await runner.run(id)).toEqual({ outcome: 'failed:model_unavailable' });

    const row = await turnRow(id);
    expect(row.status).toBe('failed');
    expect(row.error).toBe('model_unavailable');
    expect(row.reply).toBeNull();
    expect(row.finishedAt).not.toBeNull();
    expect(row.report).toMatchObject({ steps: 0, costUsd: 0, tools: [], handoff: null });
    const [run] = await db.select().from(aiRuns).where(eq(aiRuns.id, row.aiRunId!));
    expect(run).toMatchObject({
      source: 'test_chat',
      status: 'failed',
      error: 'model_unavailable',
    });
  });

  it('does not start when the daily limit is spent, and asks the model nothing', async () => {
    settings['ai.dailyBudgetUsd'] = 1;
    const [spent] = await db
      .insert(aiRuns)
      .values({
        conversationId: null,
        source: 'test_chat',
        model: 'gpt-6-luna',
        effort: 'low',
        status: 'failed',
        error: 'budget_fixture',
        costUsd: 1.5,
        durationMs: 1,
        finishedAt: new Date(),
      })
      .returning({ id: aiRuns.id });
    extraRunIds.push(spent!.id);
    const id = await turnWith({ messages: [customer('Привет')], shown: [] });

    expect(await runner.run(id)).toEqual({ outcome: 'failed:budget' });

    const row = await turnRow(id);
    expect(row.status).toBe('failed');
    expect(row.error).toBe('budget');
    expect(row.report).toBeNull();
    expect(row.aiRunId).toBeNull();
    expect(model.requests).toHaveLength(0);
  });

  it('skips a turn that is not queued', async () => {
    const id = await turnWith({ messages: [customer('Привет')], shown: [] });
    await db
      .update(aiTestTurns)
      .set({ status: 'done', finishedAt: new Date() })
      .where(eq(aiTestTurns.id, id));

    expect(await runner.run(id)).toEqual({ outcome: 'skipped' });
    expect(model.requests).toHaveLength(0);
  });

  it('removes the turns of the test older than a day (the cleanup) and keeps the rest', async () => {
    const old = await turnWith({ messages: [customer('Старое')], shown: [] });
    await db
      .update(aiTestTurns)
      .set({ createdAt: new Date(Date.now() - 25 * 3_600_000) })
      .where(eq(aiTestTurns.id, old));
    const fresh = await turnWith({ messages: [customer('Новое')], shown: [] });

    expect(await removeOldTestChatTurns(db, new Date())).toBeGreaterThanOrEqual(1);

    expect(await db.select().from(aiTestTurns).where(eq(aiTestTurns.id, old))).toEqual([]);
    expect(await db.select().from(aiTestTurns).where(eq(aiTestTurns.id, fresh))).toHaveLength(1);
  });

  it('counts the passes of the test apart in the costs by day, and in the total', async () => {
    const usage = new AiUsage(db, settingsStub(settings) as unknown as SettingsService);
    const at = new Date('2098-06-01T10:00:00Z');
    const conversation = await fixtures.conversation();
    const rows = await db
      .insert(aiRuns)
      .values([
        {
          conversationId: conversation.id,
          model: 'gpt-6-luna',
          effort: 'low',
          status: 'replied',
          costUsd: 0.001,
          createdAt: at,
          finishedAt: at,
          durationMs: 1,
        },
        {
          conversationId: null,
          source: 'test_chat',
          model: 'gpt-6-luna',
          effort: 'low',
          status: 'replied',
          costUsd: 0.002,
          createdAt: at,
          finishedAt: at,
          durationMs: 1,
        },
      ])
      .returning({ id: aiRuns.id });
    extraRunIds.push(...rows.map((row) => row.id));

    const report = await usage.byDay({ from: '2098-06-01', to: '2098-06-01' });

    expect(report.days).toEqual([
      expect.objectContaining({
        date: '2098-06-01',
        model: 'gpt-6-luna',
        source: 'chat',
        runs: 1,
        costUsd: 0.001,
      }),
      expect.objectContaining({
        date: '2098-06-01',
        model: 'gpt-6-luna',
        source: 'test_chat',
        runs: 1,
        costUsd: 0.002,
      }),
    ]);
    expect(report.totalUsd).toBe(0.003);
  });
});
