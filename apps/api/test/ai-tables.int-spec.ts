import { randomBytes } from 'node:crypto';
import { RECHECK_STATUSES, type SearchQuery } from '@amin/contracts';
import { asc, eq, inArray, like } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { findPgError, PgErrorCode } from '../src/db/errors.js';
import {
  aiRuns,
  aiTurns,
  conversationOffers,
  conversations,
  customers,
  LEAD_RECHECK_STATUSES,
  leadEvents,
  leads,
  messages,
  type NewLead,
  offers,
  PROMPT_KEYS,
  prompts,
  searches,
  suppliers,
  toolCalls,
} from '../src/db/schema.js';

const runId = randomBytes(3).toString('hex');
/** The searches of this file: removed after each test, whatever the test left. */
const HASH_PREFIX = `test-ai-tables-${runId}-`;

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

/** Rejections are the subject here: returns what an insert, update or delete threw. */
async function rejection(work: Promise<unknown>): Promise<unknown> {
  try {
    await work;
  } catch (error) {
    return error;
  }
  throw new Error('the database accepted the statement');
}

/** The constraint a statement broke, and how. */
async function violation(work: Promise<unknown>) {
  const error = findPgError(await rejection(work));
  return { code: error?.code, constraint: error?.constraint };
}

describe('the tables of the AI and the leads', () => {
  let pool: pg.Pool;
  let db: Db;
  let kompasId: string;
  let counter = 0;
  /** Customers this file created: their conversations go with them, after their leads. */
  const created: string[] = [];

  beforeAll(async () => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    const [kompas] = await db.select().from(suppliers).where(eq(suppliers.code, 'kompas'));
    kompasId = kompas!.id;
  });

  afterEach(async () => {
    if (created.length > 0) {
      // Leads hold their conversation, customer and offer: they go first.
      await db.delete(leads).where(inArray(leads.customerId, created));
      await db.delete(conversations).where(inArray(conversations.customerId, created));
      await db.delete(customers).where(inArray(customers.id, created));
      created.length = 0;
    }
    await db.delete(searches).where(like(searches.queryHash, `${HASH_PREFIX}%`));
  });

  afterAll(async () => {
    await pool.end();
  });

  const newConversation = async () => {
    const [customer] = await db.insert(customers).values({}).returning();
    created.push(customer!.id);
    const [conversation] = await db
      .insert(conversations)
      .values({ customerId: customer!.id, channel: 'whatsapp', mode: 'ai' })
      .returning();
    return conversation!;
  };
  const newMessage = async (
    conversationId: string,
    author: 'customer' | 'ai' | 'manager' = 'customer',
    handoffFinal = false,
  ) => {
    const [message] = await db
      .insert(messages)
      .values({
        conversationId,
        channel: 'whatsapp',
        direction: author === 'customer' ? 'in' : 'out',
        author,
        type: 'text',
        text: 'Здравствуйте',
        externalId: `test-ai-tables-${crypto.randomUUID()}`,
        status: author === 'customer' ? 'received' : 'queued',
        occurredAt: new Date(),
        handoffFinal,
      })
      .returning();
    return message!;
  };
  /** A search with `count` offers; the ids of the offers, cheapest first. */
  const newOffers = async (count = 2) => {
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
          externalOfferId: `0x${index}`,
          request: {},
          hotelExternalId: '1',
          hotelName: 'Hotel',
          resortExternalId: '2',
          resortName: 'Resort',
          room: 'STD',
          meal: 'AI',
          checkIn: '2026-11-03',
          nights: 7,
          adults: 2,
          price: 1000 + index,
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
  const lead = (
    conversation: { id: string; customerId: string },
    offerId: string,
    overrides: Partial<NewLead> = {},
  ): NewLead => ({
    conversationId: conversation.id,
    customerId: conversation.customerId,
    offerId,
    source: 'ai',
    priceAtSearch: 1000,
    priceAtRecheck: 1000,
    recheckStatus: 'same',
    currency: 'USD',
    customerName: 'Айгуль',
    phone: '996555123456',
    ...overrides,
  });

  it('runs one turn of a conversation at a time, and ends a turn with its time', async () => {
    const conversation = await newConversation();
    const leaseUntil = new Date(Date.now() + 60_000);
    const [turn] = await db
      .insert(aiTurns)
      .values({ conversationId: conversation.id, leaseUntil })
      .returning();

    expect(turn).toMatchObject({ status: 'running', restarts: 0, finishedAt: null });
    expect(
      await violation(db.insert(aiTurns).values({ conversationId: conversation.id, leaseUntil })),
    ).toEqual({ code: PgErrorCode.uniqueViolation, constraint: 'ai_turns_running_key' });
    expect(
      await violation(db.update(aiTurns).set({ status: 'done' }).where(eq(aiTurns.id, turn!.id))),
    ).toEqual({ code: PgErrorCode.checkViolation, constraint: 'ai_turns_finished_at_check' });

    await db
      .update(aiTurns)
      .set({ status: 'done', finishedAt: new Date() })
      .where(eq(aiTurns.id, turn!.id));
    await db.insert(aiTurns).values({ conversationId: conversation.id, leaseUntil });

    expect(
      (
        await db
          .select({ status: aiTurns.status })
          .from(aiTurns)
          .where(eq(aiTurns.conversationId, conversation.id))
          .orderBy(asc(aiTurns.createdAt))
      ).map((row) => row.status),
    ).toEqual(['done', 'running']);
  });

  it('keeps a run with its counts and tool calls, and removes them with the conversation', async () => {
    const conversation = await newConversation();
    const question = await newMessage(conversation.id);
    const reply = await newMessage(conversation.id, 'ai');
    const [turn] = await db
      .insert(aiTurns)
      .values({ conversationId: conversation.id, leaseUntil: new Date(Date.now() + 60_000) })
      .returning();
    const [run] = await db
      .insert(aiRuns)
      .values({
        turnId: turn!.id,
        conversationId: conversation.id,
        triggerMessageId: question.id,
        model: 'gpt-6-luna',
        effort: 'low',
        promptVersions: { 'system.role': 1, 'system.sales': 2 },
      })
      .returning();
    await db.insert(toolCalls).values({
      aiRunId: run!.id,
      step: 1,
      name: 'search_tours',
      input: { country: 'Турция' },
      output: { offers: [] },
      status: 'ok',
      durationMs: 1200,
    });

    expect(run).toMatchObject({
      status: 'running',
      steps: 0,
      inputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      outputTokens: 0,
      reasoningTokens: 0,
      costUsd: 0,
      replyMessageId: null,
      finishedAt: null,
    });

    await db
      .update(aiRuns)
      .set({
        status: 'replied',
        replyMessageId: reply.id,
        steps: 2,
        inputTokens: 12_000,
        cacheReadTokens: 4500,
        cacheWriteTokens: 1500,
        outputTokens: 600,
        reasoningTokens: 200,
        costUsd: 0.00053125,
        durationMs: 3400,
        finishedAt: new Date(),
      })
      .where(eq(aiRuns.id, run!.id));
    const [replied] = await db.select().from(aiRuns).where(eq(aiRuns.id, run!.id));
    expect(replied).toMatchObject({
      costUsd: 0.00053125,
      promptVersions: { 'system.role': 1, 'system.sales': 2 },
    });
    expect(
      await violation(
        db.insert(aiRuns).values({
          turnId: turn!.id,
          conversationId: conversation.id,
          replyMessageId: reply.id,
          model: 'gpt-6-luna',
          effort: 'low',
        }),
      ),
    ).toEqual({ code: PgErrorCode.uniqueViolation, constraint: 'ai_runs_reply_message_id_key' });
    expect(
      await violation(
        db.insert(toolCalls).values({
          aiRunId: run!.id,
          step: 0,
          name: 'search_tours',
          input: {},
          status: 'ok',
          durationMs: 1,
        }),
      ),
    ).toEqual({ code: PgErrorCode.checkViolation, constraint: 'tool_calls_step_check' });

    await db.delete(conversations).where(eq(conversations.id, conversation.id));

    expect(await db.select().from(aiRuns).where(eq(aiRuns.id, run!.id))).toEqual([]);
    expect(await db.select().from(toolCalls).where(eq(toolCalls.aiRunId, run!.id))).toEqual([]);
    expect(await db.select().from(aiTurns).where(eq(aiTurns.id, turn!.id))).toEqual([]);
  });

  it('numbers the offers shown to a conversation once each, and drops a number with its offer', async () => {
    const conversation = await newConversation();
    const { searchId, offerIds } = await newOffers(2);
    await db.insert(conversationOffers).values([
      { conversationId: conversation.id, number: 1, offerId: offerIds[0]! },
      { conversationId: conversation.id, number: 2, offerId: offerIds[1]! },
    ]);

    expect(
      await violation(
        db
          .insert(conversationOffers)
          .values({ conversationId: conversation.id, number: 2, offerId: offerIds[0]! }),
      ),
    ).toEqual({
      code: PgErrorCode.uniqueViolation,
      constraint: 'conversation_offers_conversation_id_number_key',
    });
    expect(
      await violation(
        db
          .insert(conversationOffers)
          .values({ conversationId: conversation.id, number: 3, offerId: offerIds[1]! }),
      ),
    ).toEqual({
      code: PgErrorCode.uniqueViolation,
      constraint: 'conversation_offers_conversation_id_offer_id_key',
    });

    await db.delete(searches).where(eq(searches.id, searchId));

    expect(
      await db
        .select()
        .from(conversationOffers)
        .where(eq(conversationOffers.conversationId, conversation.id)),
    ).toEqual([]);
  });

  it('makes one lead of a conversation and an offer, and keeps the offer while the lead is there', async () => {
    const conversation = await newConversation();
    const { searchId, offerIds } = await newOffers(1);
    // A minute in the past, so the comparison does not depend on the clock resolution.
    const earlier = new Date(Date.now() - 60_000);
    const [made] = await db
      .insert(leads)
      .values(lead(conversation, offerIds[0]!, { createdAt: earlier, updatedAt: earlier }))
      .returning();

    expect(made).toMatchObject({
      status: 'new',
      priceAtSearch: 1000,
      priceAtRecheck: 1000,
      supplierBookingRef: null,
      commissionAmount: null,
      formerManagerId: null,
    });
    expect(await violation(db.insert(leads).values(lead(conversation, offerIds[0]!)))).toEqual({
      code: PgErrorCode.uniqueViolation,
      constraint: 'leads_conversation_id_offer_id_key',
    });
    // The offer and its search stay: a mistaken delete fails instead of taking them away.
    // ON DELETE RESTRICT answers with restrict_violation (23001), not 23503.
    expect(await violation(db.delete(offers).where(eq(offers.id, offerIds[0]!)))).toEqual({
      code: '23001',
      constraint: 'leads_offer_id_offers_id_fk',
    });
    expect(await violation(db.delete(searches).where(eq(searches.id, searchId)))).toEqual({
      code: '23001',
      constraint: 'leads_offer_id_offers_id_fk',
    });

    const [changed] = await db
      .update(leads)
      .set({ status: 'in_progress' })
      .where(eq(leads.id, made!.id))
      .returning();
    expect(changed!.updatedAt.getTime()).toBeGreaterThan(earlier.getTime() + 30_000);
    await db
      .insert(leadEvents)
      .values({ leadId: made!.id, fromStatus: 'new', toStatus: 'in_progress', comment: 'звоню' });
    await db.delete(leads).where(eq(leads.id, made!.id));
    expect(await db.select().from(leadEvents).where(eq(leadEvents.leadId, made!.id))).toEqual([]);
  });

  it.each([
    ['a price of the recheck without a recheck that found one', { recheckStatus: 'unconfirmed' }],
    ['no price of the recheck when it found one', { priceAtRecheck: null }],
    ['a negative price', { priceAtSearch: -1 }],
    ['an empty name', { customerName: '' }],
    ['a phone not in the stored form', { phone: '+996555123456' }],
    ['an unknown status', { status: 'won' as 'new' }],
  ] as const)('refuses a lead with %s', async (_name, overrides) => {
    const conversation = await newConversation();
    const { offerIds } = await newOffers(1);

    const { code } = await violation(
      db.insert(leads).values(lead(conversation, offerIds[0]!, overrides)),
    );

    expect(code).toBe(PgErrorCode.checkViolation);
  });

  it('knows the same outcomes of a recheck as the API', () => {
    expect(LEAD_RECHECK_STATUSES).toEqual(RECHECK_STATUSES);
  });

  it('marks only a reply of the AI as the last before the handoff', async () => {
    const conversation = await newConversation();

    expect((await newMessage(conversation.id, 'ai', true)).handoffFinal).toBe(true);
    expect((await newMessage(conversation.id)).handoffFinal).toBe(false);
    expect(await violation(newMessage(conversation.id, 'manager', true))).toEqual({
      code: PgErrorCode.checkViolation,
      constraint: 'messages_handoff_final_check',
    });
  });

  it('starts a conversation with no turn of the AI due, and sets both times of one together', async () => {
    const conversation = await newConversation();

    expect(conversation).toMatchObject({ aiDueAt: null, aiSeriesStartedAt: null, aiFailures: 0 });
    expect(
      await violation(
        db
          .update(conversations)
          .set({ aiDueAt: new Date() })
          .where(eq(conversations.id, conversation.id)),
      ),
    ).toEqual({ code: PgErrorCode.checkViolation, constraint: 'conversations_ai_due_at_check' });
  });

  it('has an active version of every prompt, the first or (the text after a lead, migration 0026) the second or (the one of WhatsApp, migrations 0031 and 0032) the third or (migration 0050: WhatsApp’s fourth, the role’s second; 0051: the sales’ third; 0056: the fourth), and no second active version of a key', async () => {
    const rows = await db
      .select({ key: prompts.key, version: prompts.version, createdBy: prompts.createdBy })
      .from(prompts)
      .where(eq(prompts.active, true));

    expect(rows.map((row) => row.key).sort()).toEqual([...PROMPT_KEYS].sort());
    expect(
      rows.every(
        (row) =>
          row.version ===
            // Migration 0058 (stage 10, part 12): the sales' fifth, the role's third, the style's
            // second, the first of the handoff; 0059 (stage 10, part 19): the sales' sixth; 0061
            // (part 22): the seventh; 0063 (part 24): the eighth; 0064 (part 25): a version of
            // every prompt with a long dash in it; 0065 (part 26): the channel of Instagram's third.
            {
              'system.agency': 1,
              'system.role': 4,
              // 0066 (stage 10, part 27): the sales' tenth; 0069: the eleventh; 0071: the twelfth;
              // 0072 (part 34b): the thirteenth; 0073 (part 34c): the fourteenth; 0074 (part 35a):
              // the fifteenth; 0075 (part 35b): the sixteenth; 0079 (part 39): the seventeenth;
              // 0081 (part 41): the eighteenth; 0082 (part 42): the nineteenth; 0089 (part 47):
              // the twentieth; 0092 (part 49): the twenty-first; 0093 (part 51): the
              // twenty-second; 0095 (part 52): the twenty-third; 0096 (part 52): the twenty-fourth; 0108 (part 60): the twenty-fifth; 0121 (part 71): the twenty-sixth; 0123 (part 90): the twenty-seventh; 0124 (part 92): the twenty-eighth; 0125 (part 93): the twenty-ninth; 0126 (part 95): the thirtieth.
              'system.sales': 30,
              // 0068 (stage 10, part 30): Kyrgyz, the handoff and the time; 0077 (part 37a): the handoff later, the greeting once; 0078 (part 38): the language line; 0105 (part 55): the term by reply_promise.
              // 0126 (stage 10, part 95): the handoff, the style, both channels.
              'system.handoff': 6,
              'system.style': 7,
              'system.channel.whatsapp': 6,
              // 0070 (stage 10, part 32b): the look of Instagram; 0109 (part 55): the phone always.
              'system.channel.instagram': 6,
              'service.greeting': 4,
              'service.handoff': 3,
              'service.after_lead': 2,
            }[row.key] && row.createdBy === null,
      ),
    ).toBe(true);
    expect(
      await violation(
        db
          .insert(prompts)
          .values({ key: 'system.role', version: 99, content: 'Другая роль', active: true }),
      ),
    ).toEqual({ code: PgErrorCode.uniqueViolation, constraint: 'prompts_key_active_key' });
    expect(
      await violation(db.insert(prompts).values({ key: 'system.role', version: 99, content: '' })),
    ).toEqual({ code: PgErrorCode.checkViolation, constraint: 'prompts_content_check' });
    expect(
      await violation(
        db
          .insert(prompts)
          .values({ key: 'system.other' as 'system.role', version: 1, content: 'Текст' }),
      ),
    ).toEqual({ code: PgErrorCode.checkViolation, constraint: 'prompts_key_check' });
  });
});
