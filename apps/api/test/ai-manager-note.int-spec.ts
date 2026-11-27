import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { AiContextBuilder } from '../src/ai/ai-context.js';
import { AiLeads } from '../src/ai/ai-leads.js';
import { ConversationOffers } from '../src/ai/conversation-offers.js';
import { PromptsStore } from '../src/ai/prompts-store.js';
import { loadConfig } from '../src/config/config.js';
import { aiNoteText } from '../src/conversations/system-notes.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { conversations, messages } from '../src/db/schema.js';
import { LeadFixtures } from './support/lead-fixtures.js';

const runId = randomBytes(3).toString('hex');
const QUESTION = 'Клиент спросил про анкеты для въезда в Китай, ответа в базе нет';

/**
 * The note the AI leaves the manager without a handoff (stage 10, part 37a): a note of the system in
 * the conversation, written once for the same words; the conversation stays with the AI, and the
 * AI does not read the note.
 */
describe('the note of the AI for the manager (stage 10, part 37a)', () => {
  let pool: pg.Pool;
  let db: Db;
  let fixtures: LeadFixtures;
  let builder: AiContextBuilder;

  const aiLeads = () =>
    new AiLeads(
      db,
      pool,
      new ConversationOffers(db, pool),
      { recheck: () => Promise.reject(new Error('no recheck for a note')) },
      { info: () => undefined },
    );

  beforeAll(() => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    fixtures = new LeadFixtures(db, `test-ai-manager-note-${runId}-`);
    builder = new AiContextBuilder(
      db,
      new PromptsStore(db, pool),
      new ConversationOffers(db, pool),
    );
  });

  afterEach(async () => {
    await fixtures.clear();
  });

  afterAll(async () => {
    await pool.end();
  });

  it('is a note of the system in the conversation, once for the same words; the AI keeps the conversation and does not read it', async () => {
    const conversation = await fixtures.conversation({ channel: 'instagram' });

    await aiLeads().noteForManager(conversation.id, QUESTION);
    await aiLeads().noteForManager(conversation.id, QUESTION);
    await aiLeads().noteForManager(conversation.id, 'Клиент просит скидку для 10 человек');

    const rows = await db
      .select({
        author: messages.author,
        direction: messages.direction,
        status: messages.status,
        channel: messages.channel,
        text: messages.text,
      })
      .from(messages)
      .where(eq(messages.conversationId, conversation.id))
      .orderBy(messages.occurredAt, messages.id);
    expect(rows).toEqual([
      {
        author: 'system',
        direction: 'out',
        status: 'received',
        channel: 'instagram',
        text: aiNoteText(QUESTION),
      },
      {
        author: 'system',
        direction: 'out',
        status: 'received',
        channel: 'instagram',
        text: aiNoteText('Клиент просит скидку для 10 человек'),
      },
    ]);
    const [mode] = await db
      .select({ mode: conversations.mode })
      .from(conversations)
      .where(eq(conversations.id, conversation.id));
    expect(mode).toEqual({ mode: 'ai' });
    // The history of the turn: the rules name «анкеты» themselves (migration 0077).
    const turn = await builder.build(conversation.id, { historyMessages: 40 });
    expect(JSON.stringify(turn!.input)).not.toContain('въезда в Китай');
  });
});
