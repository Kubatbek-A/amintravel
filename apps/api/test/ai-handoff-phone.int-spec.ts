import { randomBytes, randomUUID } from 'node:crypto';
import { type SettingKey, settingDefinition } from '@amin/contracts';
import { eq } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { AiContextBuilder } from '../src/ai/ai-context.js';
import { AiLeads } from '../src/ai/ai-leads.js';
import { AiTools } from '../src/ai/ai-tools.js';
import { ConversationOffers } from '../src/ai/conversation-offers.js';
import { PromptsStore } from '../src/ai/prompts-store.js';
import { loadConfig } from '../src/config/config.js';
import { noteText } from '../src/conversations/system-notes.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { customerIdentities, customers, messages } from '../src/db/schema.js';
import { LeadFixtures } from './support/lead-fixtures.js';

const runId = randomBytes(3).toString('hex');
/** A number of this file: tests of other files never use it. */
const numberOf = () => `9967${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const UNKNOWN = 'Номер телефона клиента неизвестен.';
const KNOWN = 'Номер телефона клиента известен, спрашивать его не нужно.';
const unused = () => Promise.reject(new Error('not used by this test'));
const settings = {
  get: (key: SettingKey) => Promise.resolve(settingDefinition(key).default),
} as never;

/**
 * The phone a customer wrote at a handoff to a manager without a lead (stage 10, part 28; the
 * owner, 2026-11-24): the card keeps it as it keeps the number of a lead (part 26) — only an empty
 * one, never another customer's number (never merged) —, and the next turn of the AI knows it; the
 * number of the channel goes first; a number the card did not take is in the note of the handoff.
 */
describe('the phone the customer wrote at a handoff without a lead (stage 10, part 28)', () => {
  let pool: pg.Pool;
  let db: Db;
  let fixtures: LeadFixtures;
  let builder: AiContextBuilder;
  const lines: { fields: Record<string, unknown>; message: string }[] = [];

  const aiLeads = () =>
    new AiLeads(
      db,
      pool,
      new ConversationOffers(db, pool),
      { recheck: () => Promise.reject(new Error('no recheck at a handoff')) },
      { info: (fields, message) => lines.push({ fields, message }) },
    );
  /** A conversation of `channel` with a message of its customer; `phone` — the customer's number. */
  const conversationOf = async (channel: 'whatsapp' | 'instagram', phone?: string) => {
    const conversation = await fixtures.conversation({
      channel,
      ...(phone === undefined ? {} : { phone }),
    });
    await db.insert(messages).values({
      conversationId: conversation.id,
      channel,
      direction: 'in',
      author: 'customer',
      type: 'text',
      text: 'Пришлите подборку в WhatsApp',
      status: 'received',
      externalId: `test-ai-handoff-phone-${randomUUID()}`,
      occurredAt: new Date(Date.now() - 60_000),
    });
    return conversation;
  };
  const phoneOf = async (customerId: string) =>
    (
      await db
        .select({ phone: customers.phone })
        .from(customers)
        .where(eq(customers.id, customerId))
    )[0]!.phone;
  const turn = async (conversationId: string) =>
    JSON.stringify(await builder.build(conversationId, { historyMessages: 40 }));

  beforeAll(() => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    fixtures = new LeadFixtures(db, `test-ai-handoff-phone-${runId}-`);
    builder = new AiContextBuilder(
      db,
      new PromptsStore(db, pool),
      new ConversationOffers(db, pool),
    );
  });

  afterEach(async () => {
    await fixtures.clear();
    lines.length = 0;
  });

  afterAll(async () => {
    await pool.end();
  });

  it('keeps the number for the customer of Instagram who has none, and the next turn knows it', async () => {
    const number = numberOf();
    const conversation = await conversationOf('instagram');
    expect(await turn(conversation.id)).toContain(UNKNOWN);

    expect(await aiLeads().keepPhone(conversation.id, number)).toBe('kept');

    expect(await phoneOf(conversation.customerId)).toBe(number);
    const known = await turn(conversation.id);
    expect(known).toContain(KNOWN);
    expect(known).not.toContain(number);
    expect(JSON.stringify(lines)).not.toContain(number);
  });

  it('never writes a number another customer has: the customers are not merged', async () => {
    const number = numberOf();
    const other = await fixtures.conversation({ phone: number });
    const conversation = await conversationOf('instagram');

    expect(await aiLeads().keepPhone(conversation.id, number)).toBe('shared');

    expect(await phoneOf(conversation.customerId)).toBeNull();
    expect(await phoneOf(other.customerId)).toBe(number);

    // A WhatsApp number of another customer, not in their record: the same.
    const whatsapp = numberOf();
    const owner = await fixtures.conversation();
    await db.insert(customerIdentities).values({
      customerId: owner.customerId,
      channel: 'whatsapp',
      kind: 'phone',
      externalId: whatsapp,
    });
    const second = await conversationOf('instagram');

    expect(await aiLeads().keepPhone(second.id, whatsapp)).toBe('shared');
    expect(await phoneOf(second.customerId)).toBeNull();
  });

  it('never replaces the number the customer has; the number of the channel goes first', async () => {
    const before = numberOf();
    const instagram = await conversationOf('instagram', before);

    expect(await aiLeads().keepPhone(instagram.id, numberOf())).toBe('other');
    expect(await aiLeads().keepPhone(instagram.id, before)).toBe('kept');
    expect(await phoneOf(instagram.customerId)).toBe(before);

    const channel = numberOf();
    const whatsapp = await conversationOf('whatsapp');
    await db.insert(customerIdentities).values({
      customerId: whatsapp.customerId,
      channel: 'whatsapp',
      kind: 'phone',
      externalId: channel,
    });

    expect(await aiLeads().keepPhone(whatsapp.id, numberOf())).toBe('other');
    expect(await aiLeads().keepPhone(whatsapp.id, channel)).toBe('kept');
    expect(await phoneOf(whatsapp.customerId)).toBeNull();
  });

  it('writes nothing for a customer whose data an administrator erased', async () => {
    const conversation = await conversationOf('instagram');
    await db
      .update(customers)
      .set({ erasedAt: new Date() })
      .where(eq(customers.id, conversation.customerId));

    expect(await aiLeads().keepPhone(conversation.id, numberOf())).toBe('erased');
    expect(await phoneOf(conversation.customerId)).toBeNull();
  });

  it('goes from handoff_to_human: a number the card did not take is in the note of the handoff', async () => {
    const number = numberOf();
    await fixtures.conversation({ phone: number });
    const conversation = await conversationOf('instagram');
    const tools = new AiTools(
      { search: unused },
      { options: unused },
      { number: unused, find: unused, current: unused },
      settings,
      aiLeads(),
      { active: () => Promise.resolve(new Map()) },
    );

    const result = await tools.call(
      'handoff_to_human',
      JSON.stringify({
        reason: 'other',
        summary: 'Просит подборку в WhatsApp',
        customer_phone: `+${number.slice(0, 3)} ${number.slice(3)}`,
      }),
      { conversationId: conversation.id },
    );

    expect(result.handoff).toEqual({
      reason: 'asked',
      topic: 'other',
      summary: 'Просит подборку в WhatsApp',
      phone: { number, kept: 'shared' },
    });
    expect(noteText(result.handoff!, null)).toContain(
      `Телефон из диалога: +${number} (номер есть у другого клиента, в карточку не записан)`,
    );
    expect(JSON.stringify(result.output)).not.toContain(number);
    expect(await phoneOf(conversation.customerId)).toBeNull();
  });
});
