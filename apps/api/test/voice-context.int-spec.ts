import { inArray } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { AiContextBuilder, VOICE_MARKS } from '../src/ai/ai-context.js';
import { ConversationOffers } from '../src/ai/conversation-offers.js';
import { PromptsStore } from '../src/ai/prompts-store.js';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import {
  attachments,
  conversations,
  customers,
  messages,
  type NewMessage,
} from '../src/db/schema.js';
import { recordStatements, type StatementLog } from './support/statement-counter.js';

type Attached = Partial<typeof attachments.$inferInsert>;
interface Seeded {
  author: NewMessage['author'];
  type?: NewMessage['type'];
  text?: string | null;
  file?: Attached;
}

/** The history of a turn reads the transcripts of the customer's voice messages (stage 5, part 4). */
describe('the context of a turn with voice messages', () => {
  let pool: pg.Pool;
  let db: Db;
  let log: StatementLog;
  let builder: AiContextBuilder;
  const created: string[] = [];

  beforeAll(() => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    log = recordStatements(pool);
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

  /** A conversation with `seeded` messages, a second apart, each with its file when it has one. */
  const conversationWith = async (seeded: readonly Seeded[]): Promise<string> => {
    const [customer] = await db.insert(customers).values({}).returning();
    created.push(customer!.id);
    const [conversation] = await db
      .insert(conversations)
      .values({ customerId: customer!.id, channel: 'whatsapp', mode: 'ai' })
      .returning();
    const start = Date.parse('2026-10-13T10:00:00Z');
    for (const [index, one] of seeded.entries()) {
      const [message] = await db
        .insert(messages)
        .values({
          conversationId: conversation!.id,
          channel: 'whatsapp',
          direction: one.author === 'customer' ? 'in' : 'out',
          author: one.author,
          type: one.type ?? 'text',
          text: one.text ?? null,
          status: one.author === 'customer' ? 'received' : 'sent',
          externalId: `test-voice-context-${conversation!.id}-${index}`,
          occurredAt: new Date(start + index * 1_000),
        })
        .returning({ id: messages.id });
      if (one.file !== undefined) {
        await db.insert(attachments).values({ messageId: message!.id, position: 0, ...one.file });
      }
    }
    return conversation!.id;
  };
  const stored = {
    status: 'stored',
    storageKey: 'whatsapp/2026/10/test',
    mimeType: 'audio/ogg',
  } as const;
  const voiceDone = (text: string): Attached => ({
    ...stored,
    extractStatus: 'done',
    extractedText: text,
    extractedAt: new Date(),
  });

  it('gives the transcript of each voice message of the customer, or why there is none', async () => {
    const conversationId = await conversationWith([
      { author: 'customer', text: 'Здравствуйте' },
      { author: 'customer', type: 'audio', file: voiceDone('Хочу в Турцию в ноябре на двоих') },
      { author: 'ai', text: 'На какие даты?' },
      { author: 'manager', type: 'audio', file: stored },
      {
        author: 'customer',
        type: 'audio',
        file: {
          ...stored,
          extractStatus: 'skipped',
          extractError: 'too_long',
          extractedAt: new Date(),
        },
      },
      { author: 'customer', type: 'audio', file: { status: 'pending' } },
      { author: 'customer', type: 'audio', file: { ...stored, extractStatus: 'pending' } },
    ]);

    const context = await builder.build(conversationId, { historyMessages: 40 });

    expect(context!.input.slice(0, -1)).toEqual([
      { role: 'user', content: 'Здравствуйте' },
      { role: 'user', content: `${VOICE_MARKS.transcript} Хочу в Турцию в ноябре на двоих` },
      { role: 'assistant', content: 'На какие даты?' },
      { role: 'assistant', content: '[голосовое сообщение]' },
      { role: 'user', content: VOICE_MARKS.tooLong },
      { role: 'user', content: VOICE_MARKS.notReady },
      { role: 'user', content: VOICE_MARKS.notReady },
    ]);
  });

  it('tells the language by the transcript, and reads it with the history: no statement more', async () => {
    const plain = await conversationWith([
      { author: 'customer', text: 'Здравствуйте' },
      { author: 'customer', text: 'Хочу в Турцию' },
    ]);
    const spoken = await conversationWith([
      { author: 'customer', type: 'audio', file: voiceDone('Саламатсызбы') },
      { author: 'customer', type: 'audio', file: voiceDone('Түркияга тур барбы?') },
    ]);

    // The first build reads the prompts; the cache serves both measured ones.
    await builder.build(plain, { historyMessages: 40 });
    log.reset();
    await builder.build(plain, { historyMessages: 40 });
    const forText = log.statements.length;
    log.reset();
    const context = await builder.build(spoken, { historyMessages: 40 });
    const forVoice = log.statements.length;

    expect(forVoice).toBe(forText);
    expect(context!.language).toBe('ky');
  });
});
