import { randomBytes, randomUUID } from 'node:crypto';
import type { RecheckResponse } from '@amin/contracts';
import { eq } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { AiContextBuilder } from '../src/ai/ai-context.js';
import { AiLeads, PHONE_REFUSED_NOTE } from '../src/ai/ai-leads.js';
import { ConversationOffers } from '../src/ai/conversation-offers.js';
import { PromptsStore } from '../src/ai/prompts-store.js';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { customerIdentities, customers, leads, messages, suppliers } from '../src/db/schema.js';
import { LeadFixtures } from './support/lead-fixtures.js';

const runId = randomBytes(3).toString('hex');
/** A number of this file: tests of other files never use it. */
const numberOf = () => `9965${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const UNKNOWN = 'Номер телефона клиента неизвестен.';
const KNOWN = 'Номер телефона клиента известен, спрашивать его не нужно.';

/** The supplier's recheck: the same price, always. */
const same = (offerId: string): Promise<RecheckResponse | undefined> =>
  Promise.resolve({
    offerId,
    status: 'same',
    price: 1_000,
    currency: 'USD',
    newPrice: 1_000,
    newCurrency: 'USD',
    newPriceKgs: 87_500,
    kgsRate: 87.5,
    error: null,
    checkedAt: new Date().toISOString(),
  });

/**
 * The phone a customer wrote in the dialogue (stage 10, part 26; the agency's task 5.6 of 23.11):
 * the lead keeps it, the customer too unless another customer has the number — never merged —, and
 * the next turn of the AI knows the phone; the number of the channel goes first.
 */
describe('the phone the customer wrote, with the lead (stage 10, part 26)', () => {
  let pool: pg.Pool;
  let db: Db;
  let fixtures: LeadFixtures;
  let kompasId: string;
  let builder: AiContextBuilder;
  const lines: { fields: Record<string, unknown>; message: string }[] = [];

  const aiLeads = () =>
    new AiLeads(
      db,
      pool,
      new ConversationOffers(db, pool),
      { recheck: same },
      { info: (fields, message) => lines.push({ fields, message }) },
    );
  /** A conversation of `channel` with a message of its customer (with `phone`), shown one offer as №1. */
  const shown = async (channel: 'whatsapp' | 'instagram', phone?: string) => {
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
      text: 'Беру №1',
      status: 'received',
      externalId: `test-ai-lead-phone-${randomUUID()}`,
      occurredAt: new Date(Date.now() - 60_000),
    });
    const offerIds = await fixtures.offers(kompasId, 1);
    await new ConversationOffers(db, pool).number(conversation.id, offerIds);
    return conversation;
  };
  const take = (conversationId: string, phone: string | null) =>
    aiLeads().create({
      conversationId,
      offer: '№1',
      customerName: 'Асан Усонов',
      acceptedPrice: null,
      phone,
    });
  const phoneOf = async (customerId: string) =>
    (
      await db
        .select({ phone: customers.phone })
        .from(customers)
        .where(eq(customers.id, customerId))
    )[0]!.phone;
  const leadPhone = async (conversationId: string) =>
    (
      await db
        .select({ phone: leads.phone })
        .from(leads)
        .where(eq(leads.conversationId, conversationId))
    )[0]!.phone;
  const turn = async (conversationId: string) =>
    JSON.stringify(await builder.build(conversationId, { historyMessages: 40 }));

  beforeAll(async () => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    fixtures = new LeadFixtures(db, `test-ai-lead-phone-${runId}-`);
    const [kompas] = await db.select().from(suppliers).where(eq(suppliers.code, 'kompas'));
    kompasId = kompas!.id;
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

  it('keeps the number in the lead and the customer of Instagram, and the next turn knows it', async () => {
    const number = numberOf();
    const conversation = await shown('instagram');
    expect(await turn(conversation.id)).toContain(UNKNOWN);

    expect(await take(conversation.id, number)).toMatchObject({ kind: 'created' });

    expect(await leadPhone(conversation.id)).toBe(number);
    expect(await phoneOf(conversation.customerId)).toBe(number);
    const known = await turn(conversation.id);
    expect(known).toContain(KNOWN);
    expect(known).not.toContain(number);
    expect(JSON.stringify(lines)).not.toContain(number);
  });

  it('keeps a number another customer has in the lead alone: the customers are not merged', async () => {
    // Another customer's number.
    const number = numberOf();
    const other = await fixtures.conversation({ phone: number });
    const conversation = await shown('instagram');

    await take(conversation.id, number);

    expect(await leadPhone(conversation.id)).toBe(number);
    expect(await phoneOf(conversation.customerId)).toBeNull();
    expect(await phoneOf(other.customerId)).toBe(number);
    // The turn knows it by the lead of the conversation.
    expect(await turn(conversation.id)).toContain(KNOWN);

    // A WhatsApp number of another customer, not in their record: the same.
    const whatsapp = numberOf();
    const owner = await fixtures.conversation();
    await db.insert(customerIdentities).values({
      customerId: owner.customerId,
      channel: 'whatsapp',
      kind: 'phone',
      externalId: whatsapp,
    });
    const second = await shown('instagram');

    await take(second.id, whatsapp);

    expect(await leadPhone(second.id)).toBe(whatsapp);
    expect(await phoneOf(second.customerId)).toBeNull();
  });

  it('takes the number of the channel before the one written; none written — a lead without one', async () => {
    const channel = numberOf();
    const whatsapp = await shown('whatsapp', channel);

    await take(whatsapp.id, numberOf());

    expect(await leadPhone(whatsapp.id)).toBe(channel);
    expect(await phoneOf(whatsapp.customerId)).toBe(channel);

    const instagram = await shown('instagram');

    await take(instagram.id, null);

    expect(await leadPhone(instagram.id)).toBeNull();
    expect(await phoneOf(instagram.customerId)).toBeNull();
    expect(await turn(instagram.id)).toContain(UNKNOWN);
  });

  it('counts the replies of the AI that asked for the phone, and notes a lead without it (stage 10, part 55)', async () => {
    const instagram = await shown('instagram');
    const reply = (text: string, extra: Partial<typeof messages.$inferInsert> = {}) =>
      db.insert(messages).values({
        conversationId: instagram.id,
        channel: 'instagram',
        direction: 'out',
        author: 'ai',
        type: 'text',
        text,
        status: 'sent',
        occurredAt: new Date(),
        ...extra,
      });

    expect(await aiLeads().phoneAsks(instagram.id)).toEqual({ known: false, asks: 0 });
    await reply('Напишите, пожалуйста, имя, фамилию и номер телефона (WhatsApp).');
    await reply('Подобрала три отеля. Какой ближе?');
    // A reply that never went does not count.
    await reply('Оставьте номер телефона.', { status: 'cancelled' });
    expect(await aiLeads().phoneAsks(instagram.id)).toEqual({ known: false, asks: 1 });
    await reply('Без номера менеджер не сможет позвонить: напишите телефон, пожалуйста.');
    expect(await aiLeads().phoneAsks(instagram.id)).toEqual({ known: false, asks: 2 });

    await aiLeads().create({
      conversationId: instagram.id,
      offer: '№1',
      customerName: 'Асан Усонов',
      acceptedPrice: null,
      phone: null,
      phoneRefused: true,
    });

    const [lead] = await db
      .select({ note: leads.note, phone: leads.phone })
      .from(leads)
      .where(eq(leads.conversationId, instagram.id));
    expect(lead!.phone).toBeNull();
    expect(lead!.note?.split('\n')[0]).toBe(PHONE_REFUSED_NOTE);

    const whatsapp = await shown('whatsapp', numberOf());
    expect(await aiLeads().phoneAsks(whatsapp.id)).toEqual({ known: true, asks: 0 });
  });
});
