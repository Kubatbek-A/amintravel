import { randomBytes, randomUUID } from 'node:crypto';
import { and, asc, eq, inArray, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from 'vitest';
import { OutgoingMessages } from '../src/channels/outgoing-messages.js';
import { loadConfig } from '../src/config/config.js';
import { ContactAllowList } from '../src/conversations/contact-allow-list.js';
import { ConversationModes } from '../src/conversations/conversation-modes.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import { noteText } from '../src/conversations/system-notes.js';
import { createDb, createPool, type Db } from '../src/db/client.js';
import { conversations, leads, managers, messages, suppliers } from '../src/db/schema.js';
import { createBoss } from '../src/queue/pg-boss.js';
import { QueueService } from '../src/queue/queue.module.js';
import { SettingsService } from '../src/settings/settings.service.js';
import { LeadFixtures } from './support/lead-fixtures.js';
import { settingsStub } from './support/worker-test-module.js';

/** A number of this file: tests of other files never list it. */
const numberOf = () => `9969${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const runId = randomBytes(3).toString('hex');

/** Every change of who answers is written in the conversation (spec, section 7; stage 4, part 3). */
describe('the notes of the system of a change of who answers', () => {
  let pool: pg.Pool;
  let db: Db;
  let queue: QueueService;
  let modes: ConversationModes;
  let fixtures: LeadFixtures;
  let kompasId: string;
  const managerIds: string[] = [];

  const allowListOf = (numbers: string[]) =>
    new ContactAllowList(
      new SettingsService(
        { load: () => Promise.resolve([{ key: 'whatsapp.allowedNumbers', value: numbers }]) },
        { warn: () => undefined },
      ),
    );
  const newManager = async (name: string) => {
    const [row] = await db
      .insert(managers)
      .values({
        email: `notes-${randomUUID()}@example.test`,
        name,
        passwordHash: 'scrypt$placeholder',
        role: 'manager',
      })
      .returning({ id: managers.id });
    managerIds.push(row!.id);
    return row!.id;
  };
  /** A conversation the customer started, in `ai` mode; its id. */
  const conversationWith = async (phone: string) => {
    const outcome = await new ConversationsStore(pool, allowListOf([phone])).recordInbound({
      channel: 'whatsapp',
      identities: [{ kind: 'phone', externalId: phone }],
      externalId: `test-notes-${randomUUID()}`,
      type: 'text',
      text: 'Здравствуйте',
      occurredAt: new Date('2026-01-13T08:00:00Z'),
    });
    if (outcome.outcome === 'refused') throw new Error('refused');
    fixtures.customerIds.push(outcome.customerId);
    return outcome.conversationId;
  };
  const fromPhone = (phone: string, occurredAt: Date) =>
    new ConversationsStore(pool, allowListOf([phone])).recordFromPhone({
      channel: 'whatsapp',
      identities: [{ kind: 'phone', externalId: phone }],
      externalId: `test-notes-${randomUUID()}`,
      type: 'text',
      text: 'Добрый день, это менеджер',
      occurredAt,
    });
  /** The notes of the conversation, oldest first. */
  const notesOf = (conversationId: string) =>
    db
      .select()
      .from(messages)
      .where(and(eq(messages.conversationId, conversationId), eq(messages.author, 'system')))
      .orderBy(asc(messages.occurredAt), asc(messages.id));
  const conversationOf = async (id: string) =>
    (await db.select().from(conversations).where(eq(conversations.id, id)))[0]!;

  beforeAll(async () => {
    pool = createPool(
      loadConfig({ DATABASE_URL: inject('databaseUrl') }),
      'amin-test',
      () => undefined,
    );
    db = createDb(pool);
    queue = new QueueService(createBoss({ pool, role: 'web' }));
    modes = new ConversationModes(pool);
    fixtures = new LeadFixtures(db, `test-notes-${runId}-`);
    const [kompas] = await db.select().from(suppliers).where(eq(suppliers.code, 'kompas'));
    kompasId = kompas!.id;
  });

  afterEach(async () => {
    if (fixtures.customerIds.length > 0) {
      await db.execute(
        sql`DELETE FROM pgboss.job WHERE name = 'message.send' AND data ->> 'messageId' IN (SELECT m.id::text FROM messages m JOIN conversations c ON c.id = m.conversation_id WHERE c.customer_id IN ${fixtures.customerIds})`,
      );
    }
    await fixtures.clear();
    if (managerIds.length > 0) {
      await db.delete(managers).where(inArray(managers.id, managerIds));
      managerIds.length = 0;
    }
  });

  afterAll(async () => {
    await pool.end();
  });

  it('notes a manager taking the conversation from the AI once, by name, as ours and never sent', async () => {
    const conversationId = await conversationWith(numberOf());
    const before = await conversationOf(conversationId);
    const aiperi = await newManager('Айпери');

    await modes.takeOver(conversationId, aiperi);
    await modes.takeOver(conversationId, aiperi);

    expect(await notesOf(conversationId)).toEqual([
      expect.objectContaining({
        direction: 'out',
        author: 'system',
        managerId: null,
        type: 'text',
        text: 'Менеджер Айпери взял диалог.',
        status: 'received',
        externalId: null,
        handoffFinal: false,
      }),
    ]);
    const after = await conversationOf(conversationId);
    expect(after.unreadCount).toBe(before.unreadCount);
    expect(after.lastMessageAt).toEqual(before.lastMessageAt);
  });

  it('notes the conversation given back to the AI and taken again, and nothing else a manager does', async () => {
    const conversationId = await conversationWith(numberOf());
    const aiperi = await newManager('Айпери');
    const bakyt = await newManager('Бакыт');

    await modes.takeOver(conversationId, aiperi);
    await modes.takeOver(conversationId, bakyt);
    await modes.markRead(conversationId);
    await modes.close(conversationId);
    await modes.returnToAi(conversationId, bakyt);
    await modes.returnToAi(conversationId, bakyt);
    await modes.takeOver(conversationId, aiperi);
    await modes.returnToAi(conversationId);

    expect((await notesOf(conversationId)).map((note) => note.text)).toEqual([
      'Менеджер Айпери взял диалог.',
      'Менеджер Бакыт вернул диалог AI.',
      'Менеджер Айпери взял диалог.',
      'Диалог возвращён AI.',
    ]);
  });

  it("notes a manager's reply that takes the conversation from the AI, before the reply, and not the next one", async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    const aiperi = await newManager('Айпери');
    const outgoing = new OutgoingMessages(
      pool,
      allowListOf([phone]),
      queue,
      settingsStub({ 'ai.enabled': true }),
    );
    const reply = (text: string) =>
      outgoing.queueReply({ conversationId, author: 'manager', managerId: aiperi, text });

    await reply('Здравствуйте, я менеджер');
    await reply('Подберу варианты');

    const all = await db
      .select({ author: messages.author, text: messages.text })
      .from(messages)
      .where(eq(messages.conversationId, conversationId))
      .orderBy(asc(messages.occurredAt), asc(messages.id));
    expect(all.slice(1)).toEqual([
      { author: 'system', text: 'Менеджер Айпери ответил клиенту — диалог передан менеджеру.' },
      { author: 'manager', text: 'Здравствуйте, я менеджер' },
      { author: 'manager', text: 'Подберу варианты' },
    ]);
  });

  it('notes a message from the phone that takes the conversation, at its time, and not an older one', async () => {
    const phone = numberOf();
    const conversationId = await conversationWith(phone);
    const sent = new Date('2026-01-13T08:05:00Z');

    const outcome = await fromPhone(phone, sent);
    await modes.returnToAi(conversationId);
    await fromPhone(phone, new Date('2026-01-13T08:04:00Z'));

    const notes = await notesOf(conversationId);
    expect(notes.map((note) => note.text)).toEqual([
      'Ответ с телефона — диалог передан менеджеру.',
      'Диалог возвращён AI.',
    ]);
    expect(notes[0]!.occurredAt).toEqual(sent);
    expect(notes[0]!.id > (outcome as { messageId: string }).messageId).toBe(true);
    expect((await conversationOf(conversationId)).mode).toBe('ai');
  });

  it("notes nothing for a conversation the phone starts: it is a manager's from the outset", async () => {
    const phone = numberOf();

    const outcome = await fromPhone(phone, new Date('2026-01-13T08:05:00Z'));
    if (outcome.outcome === 'refused') throw new Error('refused');
    fixtures.customerIds.push(outcome.customerId);

    expect(await notesOf(outcome.conversationId)).toEqual([]);
  });

  it('gives the leads nobody holds to the manager who takes the conversation, and leaves the rest', async () => {
    const conversationId = await conversationWith(numberOf());
    const conversation = await conversationOf(conversationId);
    const [first, second, third] = await fixtures.offers(kompasId, 3);
    const aiperi = await newManager('Айпери');
    const bakyt = await newManager('Бакыт');
    const open = await fixtures.lead(conversation, first!);
    const paid = await fixtures.lead(conversation, second!, { status: 'paid' });
    const held = await fixtures.lead(conversation, third!, { assignedManagerId: bakyt });

    await modes.takeOver(conversationId, aiperi);

    const rows = await db
      .select({ id: leads.id, assigned: leads.assignedManagerId })
      .from(leads)
      .where(eq(leads.conversationId, conversationId));
    expect(Object.fromEntries(rows.map((row) => [row.id, row.assigned]))).toEqual({
      [open]: aiperi,
      [paid]: null,
      [held]: bakyt,
    });
  });

  it('writes what the AI says of a handoff for the manager to read', () => {
    expect(noteText({ reason: 'lead', leadId: randomUUID() }, null)).toBe(
      'Создана заявка — диалог передан менеджеру.',
    );
    expect(noteText({ reason: 'lead', leadId: randomUUID(), again: true }, null)).toBe(
      'Клиент снова выбрал предложение, по которому уже есть заявка, — диалог передан менеджеру.',
    );
    expect(
      noteText({ reason: 'asked', topic: 'customer_asked', summary: ' Хочет скидку ' }, null),
    ).toBe('AI передал диалог менеджеру: клиент просит менеджера.\nКратко: Хочет скидку');
    expect(noteText({ reason: 'asked', topic: 'complaint', summary: '' }, null)).toBe(
      'AI передал диалог менеджеру: клиент недоволен.',
    );
    expect(noteText({ reason: 'ai_failed' }, null)).toBe(
      'AI дважды не смог ответить — диалог передан менеджеру.',
    );
  });
});
