import { randomUUID } from 'node:crypto';
import { inArray } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { type AiContext, AiContextBuilder, EDITED_MARK } from '../src/ai/ai-context.js';
import { ConversationOffers } from '../src/ai/conversation-offers.js';
import { PromptsStore } from '../src/ai/prompts-store.js';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { conversations, customers, type NewMessage, messages } from '../src/db/schema.js';

const NOW = new Date('2026-10-13T20:30:00Z');
const START = Date.parse('2026-10-13T10:00:00Z');

/** The turn's message of a context: the last item, written by the system. */
function turnOf(context: AiContext | undefined): string {
  const content = context!.input.at(-1)!.content;
  if (typeof content !== 'string') throw new Error('the turn is not a text');
  return content;
}

/**
 * The customer edits a message the AI already answered (spec, section 8; stage 4, part 4): the
 * turn gets the new text again at the end, marked, and the history before it stays as it was.
 */
describe('the context of a turn after an edit of the customer', () => {
  let pool: pg.Pool;
  let db: Db;
  let builder: AiContextBuilder;
  const created: string[] = [];

  /** A conversation with `seeded` messages a second apart from START; minutes are offsets. */
  const conversationWith = async (
    seeded: readonly (Partial<NewMessage> & Pick<NewMessage, 'author' | 'text'>)[],
  ) => {
    const [customer] = await db.insert(customers).values({ name: null }).returning();
    created.push(customer!.id);
    const [conversation] = await db
      .insert(conversations)
      .values({ customerId: customer!.id, channel: 'whatsapp', mode: 'ai' })
      .returning();
    await db.insert(messages).values(
      seeded.map((message, index) => ({
        conversationId: conversation!.id,
        channel: 'whatsapp' as const,
        direction: message.author === 'customer' ? ('in' as const) : ('out' as const),
        type: 'text' as const,
        status: message.author === 'customer' ? ('received' as const) : ('sent' as const),
        externalId: `test-ai-context-edits-${randomUUID()}`,
        occurredAt: new Date(START + index * 1_000),
        ...message,
      })),
    );
    return conversation!.id;
  };

  beforeAll(() => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    builder = new AiContextBuilder(
      db,
      new PromptsStore(db, pool),
      new ConversationOffers(db, pool),
    );
  });

  afterEach(async () => {
    if (created.length === 0) return;
    await db.delete(conversations).where(inArray(conversations.customerId, created));
    await db.delete(customers).where(inArray(customers.id, created));
    created.length = 0;
  });

  afterAll(async () => {
    await pool.end();
  });

  it('gives the new text of a message the AI answered again at the end, marked, and says so in the turn', async () => {
    const conversationId = await conversationWith([
      {
        author: 'customer',
        text: 'Нужен тур в Кемер',
        editedAt: new Date(START + 60_000),
        editHistory: [
          { text: 'Нужен тур в Анталью', replacedAt: new Date(START + 60_000).toISOString() },
        ],
      },
      { author: 'ai', text: 'Подобрал туры в Анталью' },
    ]);

    const context = await builder.build(conversationId, { historyMessages: 40, now: NOW });

    expect(context!.input.slice(0, -1)).toEqual([
      { role: 'user', content: 'Нужен тур в Кемер' },
      { role: 'assistant', content: 'Подобрал туры в Анталью' },
      { role: 'user', content: `${EDITED_MARK} Нужен тур в Кемер` },
    ]);
    const turn = turnOf(context);
    expect(turn).toContain('Клиент исправил сообщение после твоего ответа');
    expect(turn).not.toContain('Кемер');
  });

  it('marks nothing for an edit made before the answer: the turn read the new text', async () => {
    const conversationId = await conversationWith([
      { author: 'customer', text: 'Нужен тур в Кемер', editedAt: new Date(START + 500) },
      { author: 'ai', text: 'Подобрал туры в Кемер' },
    ]);

    const context = await builder.build(conversationId, { historyMessages: 40, now: NOW });

    expect(context!.input.slice(0, -1)).toHaveLength(2);
    expect(turnOf(context)).not.toContain('исправил');
  });

  it('marks nothing once the AI answered the edit too', async () => {
    const conversationId = await conversationWith([
      { author: 'customer', text: 'Нужен тур в Кемер', editedAt: new Date(START + 1_500) },
      { author: 'ai', text: 'Подобрал туры в Анталью' },
      { author: 'ai', text: 'Понял, смотрю Кемер' },
    ]);

    const context = await builder.build(conversationId, { historyMessages: 40, now: NOW });

    expect(context!.input.slice(0, -1)).toHaveLength(3);
    expect(turnOf(context)).not.toContain('исправил');
  });
});
