import { randomUUID } from 'node:crypto';
import { access, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { ConversationSummarySchema, CustomerEraseResponseSchema } from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq, inArray } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AiLeads } from '../src/ai/ai-leads.js';
import { AiRunLog } from '../src/ai/ai-run-log.js';
import { AiTurns } from '../src/ai/ai-turns.js';
import { ConversationOffers } from '../src/ai/conversation-offers.js';
import { OutgoingMessages } from '../src/channels/outgoing-messages.js';
import type { WahaClient } from '../src/channels/whatsapp/waha-client.js';
import { avatarKeyOf, WhatsAppProfiles } from '../src/channels/whatsapp/whatsapp-profiles.js';
import { ContactPolicy } from '../src/conversations/contact-policy.js';
import { CustomerErasure, ERASED_LEAD_NAME } from '../src/conversations/customer-erasure.js';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import { MessageChanges } from '../src/conversations/message-changes.js';
import type { Db } from '../src/db/client.js';
import { DATABASE, DATABASE_POOL } from '../src/db/database.module.js';
import {
  aiRuns,
  aiToolTraces,
  aiTurns,
  attachments,
  channelEvents,
  conversations,
  customerIdentities,
  customerNotes,
  customers,
  customerTags,
  dealEvents,
  deals,
  fileRemovals,
  leadEvents,
  leads,
  mediaRuns,
  messages,
  suppliers,
  toolCalls,
  whatsappContacts,
} from '../src/db/schema.js';
import { LocalFileStorage } from '../src/files/local-file-storage.js';
import { QueueService } from '../src/queue/queue.module.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { LeadFixtures } from './support/lead-fixtures.js';
import { createLogCapture } from './support/log-capture.js';

/** A number of this file: tests of other files never list it. */
const numberOf = () => `9969${String(Math.floor(Math.random() * 1e8)).padStart(8, '0')}`;
const lidOf = () => String(Math.floor(Math.random() * 1e14) + 1e14);
const PAST = new Date('2026-01-10T06:00:00Z');
/** An erasure outside the window of the nightly backup (20:55–21:30 UTC), whatever the clock says. */
const NOON = new Date('2026-10-20T06:00:00Z');

/**
 * «Удалить данные клиента» (stage 6, part 4): an administrator erases a customer's data at the
 * customer's request — in one transaction, the files after it; the leads and the counts of the
 * cost stay; nothing of the customer is left to the AI, the replies, the edits or the profiles.
 */
describe('the erasure of a customer', () => {
  const capture = createLogCapture();
  const runId = randomUUID().slice(0, 8);
  let app: NestFastifyApplication;
  let db: Db;
  let pool: pg.Pool;
  let admin: SignedInManager;
  let manager: SignedInManager;
  let fixtures: LeadFixtures;
  let supplierId: string;
  let mediaDir: string;
  const events: string[] = [];

  const erase = (customerId: string, body: unknown, as: SignedInManager | null = admin) =>
    app.inject({
      method: 'POST',
      url: `/api/customers/${customerId}/erase`,
      headers: as === null ? {} : { cookie: as.cookie },
      payload: body as object,
    });
  const exists = (key: string) =>
    access(join(mediaDir, key)).then(
      () => true,
      () => false,
    );
  const fileOf = async (key: string) => {
    await mkdir(dirname(join(mediaDir, key)), { recursive: true });
    await writeFile(join(mediaDir, key), 'bytes');
  };
  const eventOf = async (payload: Record<string, unknown>) => {
    const [event] = await db
      .insert(channelEvents)
      .values({
        channel: 'whatsapp',
        sourceId: `evt_erase_${randomUUID()}`,
        event: 'message.any',
        payload,
      })
      .returning({ id: channelEvents.id });
    events.push(event!.id);
    return event!.id;
  };

  /** A customer with everything the platform keeps of one: names, files, a lead, a turn of the AI. */
  const customerWithEverything = async () => {
    const phone = numberOf();
    const lid = lidOf();
    // The LID that only the list of the allowed numbers knows (the messages came by the number).
    const listedLid = lidOf();
    const conversation = await fixtures.conversation({ phone, name: 'Асель Маматова' });
    const customerId = conversation.customerId;
    const avatarKey = avatarKeyOf(customerId);
    await fileOf(avatarKey);
    await db
      .update(customers)
      .set({
        manualName: 'Асель (Анталья)',
        contactName: 'Асель',
        whatsappName: 'Asel',
        language: 'ru',
        avatarKey,
        consentAt: PAST,
      })
      .where(eq(customers.id, customerId));
    await db.insert(customerIdentities).values([
      { customerId, channel: 'whatsapp', kind: 'phone', externalId: phone },
      { customerId, channel: 'whatsapp', kind: 'lid', externalId: lid },
    ]);
    await db.insert(whatsappContacts).values({ number: phone, lid: listedLid, preexisting: false });
    await db
      .update(conversations)
      .set({
        aiDueAt: new Date(),
        aiSeriesStartedAt: new Date(),
        unreadCount: 2,
        lastMessageAt: new Date(),
      })
      .where(eq(conversations.id, conversation.id));
    const externalId = `ERASE${randomUUID().replaceAll('-', '').slice(0, 16).toUpperCase()}`;
    const [text] = await db
      .insert(messages)
      .values({
        conversationId: conversation.id,
        channel: 'whatsapp',
        direction: 'in',
        author: 'customer',
        type: 'text',
        text: 'Хочу в Анталью, паспорт AN123',
        editHistory: [{ text: 'Хочу в Анталью', replacedAt: PAST.toISOString() }],
        editedAt: PAST,
        reaction: '👍',
        reactedAt: PAST,
        externalId,
        status: 'received',
        occurredAt: PAST,
      })
      .returning({ id: messages.id });
    const [voice] = await db
      .insert(messages)
      .values({
        conversationId: conversation.id,
        channel: 'whatsapp',
        direction: 'in',
        author: 'customer',
        type: 'audio',
        status: 'received',
        occurredAt: PAST,
      })
      .returning({ id: messages.id });
    const fileKey = `whatsapp/2026/01/${randomUUID()}`;
    await fileOf(fileKey);
    const [file] = await db
      .insert(attachments)
      .values({
        messageId: voice!.id,
        position: 0,
        fileName: 'Асель.ogg',
        status: 'stored',
        storageKey: fileKey,
        extractStatus: 'done',
        extractedText: 'Меня зовут Асель',
        extractLanguage: 'ru',
        extractedAt: PAST,
      })
      .returning({ id: attachments.id });
    await db.insert(messages).values({
      conversationId: conversation.id,
      channel: 'whatsapp',
      direction: 'out',
      author: 'ai',
      type: 'text',
      text: 'Асель, вот туры',
      status: 'queued',
      occurredAt: PAST,
    });
    const [turn] = await db
      .insert(aiTurns)
      .values({
        conversationId: conversation.id,
        status: 'done',
        leaseUntil: PAST,
        createdAt: PAST,
        finishedAt: PAST,
      })
      .returning({ id: aiTurns.id });
    const [run] = await db
      .insert(aiRuns)
      .values({
        turnId: turn!.id,
        conversationId: conversation.id,
        model: 'gpt-6-luna',
        effort: 'low',
        status: 'replied',
        costUsd: 0.0004,
        createdAt: PAST,
        finishedAt: PAST,
      })
      .returning({ id: aiRuns.id });
    await db.insert(toolCalls).values({
      aiRunId: run!.id,
      step: 1,
      name: 'create_lead',
      input: { name: 'Асель Маматова' },
      output: { status: 'created' },
      status: 'ok',
      durationMs: 5,
    });
    // The trace of the call without the customer's data (stage 10, part 49).
    await db.insert(aiToolTraces).values({
      aiRunId: run!.id,
      step: 1,
      name: 'create_lead',
      params: { offer: '№1' },
      result: { status: 'created' },
      status: 'ok',
      durationMs: 5,
    });
    await db.insert(mediaRuns).values({
      attachmentId: file!.id,
      conversationId: conversation.id,
      kind: 'transcribe',
      model: 'gpt-transcribe',
      status: 'done',
      costUsd: 0.0045,
      createdAt: PAST,
      finishedAt: PAST,
    });
    const [offerId] = await fixtures.offers(supplierId);
    const leadId = await fixtures.lead(conversation, offerId!, {
      customerName: 'Асель Маматова',
      phone,
      note: 'паспорт AN123',
      status: 'in_progress',
      commissionAmount: 50,
    });
    await db
      .insert(leadEvents)
      .values({ leadId, toStatus: 'in_progress', fromStatus: 'new', comment: 'позвонить Асель' });
    const byNumber = await eventOf({ payload: { from: `${phone}@c.us`, body: 'Хочу в Анталью' } });
    const byLid = await eventOf({ payload: { from: `${lid}@lid`, pushName: 'Asel' } });
    const byListedLid = await eventOf({ payload: { from: `${listedLid}@lid`, pushName: 'Asel' } });
    // Another customer whose number ends with this one's digits is not touched.
    const other = await eventOf({ payload: { from: `7${phone}@c.us`, body: 'Другой' } });
    return {
      phone,
      lid,
      customerId,
      conversationId: conversation.id,
      externalId,
      textId: text!.id,
      fileId: file!.id,
      fileKey,
      avatarKey,
      runId: run!.id,
      leadId,
      byNumber,
      byLid,
      byListedLid,
      other,
    };
  };

  beforeAll(async () => {
    mediaDir = await mkdtemp(join(tmpdir(), 'amin-erase-'));
    app = await createTestApp({
      logLevel: 'info',
      logDestination: capture.destination,
      env: { MEDIA_DIR: mediaDir },
    });
    db = app.get<Db>(DATABASE);
    pool = app.get<pg.Pool>(DATABASE_POOL);
    // The erasures through HTTP happen at NOON: in the window of the nightly backup the files would
    // wait in the queue, and the tests would depend on the time of day. An explicit time is kept.
    const erasure = app.get(CustomerErasure);
    const eraseAt = erasure.erase.bind(erasure);
    vi.spyOn(erasure, 'erase').mockImplementation((actorId, customerId, now = NOON) =>
      eraseAt(actorId, customerId, now),
    );
    admin = await signIn(app, { role: 'admin' });
    manager = await signIn(app, { role: 'manager' });
    fixtures = new LeadFixtures(db, `test-erase-${runId}-`);
    const [kompas] = await db.select().from(suppliers).where(eq(suppliers.code, 'kompas'));
    supplierId = kompas!.id;
  });

  afterAll(async () => {
    if (events.length > 0) await db.delete(channelEvents).where(inArray(channelEvents.id, events));
    await fixtures.clear();
    await app.close();
    await rm(mediaDir, { recursive: true, force: true });
  });

  it('is an administrator’s alone, confirmed by the word, of a customer that is there', async () => {
    const seeded = await customerWithEverything();

    expect((await erase(seeded.customerId, { confirm: 'удалить' }, manager)).statusCode).toBe(403);
    expect((await erase(seeded.customerId, { confirm: 'удалить' }, null)).statusCode).toBe(401);
    expect((await erase(seeded.customerId, {})).statusCode).toBe(400);
    expect((await erase(seeded.customerId, { confirm: 'да' })).statusCode).toBe(400);
    expect((await erase(randomUUID(), { confirm: 'удалить' })).statusCode).toBe(404);
    expect((await erase('not-an-id', { confirm: 'удалить' })).statusCode).toBe(400);
    const [kept] = await db
      .select({ name: customers.name, erasedAt: customers.erasedAt })
      .from(customers)
      .where(eq(customers.id, seeded.customerId));
    expect(kept).toEqual({ name: 'Асель Маматова', erasedAt: null });
  });

  it('erases the texts, the files, the names, the number and the identities; keeps the lead and the counts', async () => {
    const seeded = await customerWithEverything();

    const res = await erase(seeded.customerId, { confirm: ' Удалить ' });

    expect(res.statusCode).toBe(200);
    const { erasedAt } = CustomerEraseResponseSchema.parse(res.json());
    const [customer] = await db.select().from(customers).where(eq(customers.id, seeded.customerId));
    expect(customer).toMatchObject({
      name: null,
      manualName: null,
      phone: null,
      contactName: null,
      whatsappName: null,
      language: null,
      avatarKey: null,
      profileCheckedAt: null,
    });
    expect(customer!.erasedAt?.toISOString()).toBe(erasedAt);
    expect(
      await db
        .select()
        .from(customerIdentities)
        .where(eq(customerIdentities.customerId, seeded.customerId)),
    ).toEqual([]);
    // The row of the list of the allowed numbers is the administrator's data: it stays.
    expect(
      await db.select().from(whatsappContacts).where(eq(whatsappContacts.number, seeded.phone)),
    ).toHaveLength(1);

    const rows = await db
      .select()
      .from(messages)
      .where(eq(messages.conversationId, seeded.conversationId));
    expect(rows).toHaveLength(3);
    for (const row of rows) {
      expect(row).toMatchObject({ text: null, editHistory: [], transcript: null, reaction: null });
    }
    expect(rows.map((row) => row.status).sort()).toEqual(['cancelled', 'received', 'received']);
    expect(rows.find((row) => row.id === seeded.textId)?.externalId).toBe(seeded.externalId);
    const [file] = await db.select().from(attachments).where(eq(attachments.id, seeded.fileId));
    expect(file).toMatchObject({
      status: 'expired',
      storageKey: null,
      fileName: null,
      extractStatus: null,
      extractedText: null,
    });
    expect(await exists(seeded.fileKey)).toBe(false);
    expect(await exists(seeded.avatarKey)).toBe(false);
    expect(
      await db
        .select()
        .from(fileRemovals)
        .where(inArray(fileRemovals.storageKey, [seeded.fileKey, seeded.avatarKey])),
    ).toEqual([]);

    expect(await db.select().from(toolCalls).where(eq(toolCalls.aiRunId, seeded.runId))).toEqual(
      [],
    );
    // The trace of the calls stays (the owner, 2026-12-01): nothing of it is the customer's.
    expect(
      await db
        .select({ name: aiToolTraces.name, params: aiToolTraces.params })
        .from(aiToolTraces)
        .where(eq(aiToolTraces.aiRunId, seeded.runId)),
    ).toEqual([{ name: 'create_lead', params: { offer: '№1' } }]);
    const [run] = await db.select().from(aiRuns).where(eq(aiRuns.id, seeded.runId));
    expect(run?.costUsd).toBe(0.0004);
    const spent = await db
      .select({ costUsd: mediaRuns.costUsd })
      .from(mediaRuns)
      .where(eq(mediaRuns.attachmentId, seeded.fileId));
    expect(spent).toEqual([{ costUsd: 0.0045 }]);

    const [lead] = await db.select().from(leads).where(eq(leads.id, seeded.leadId));
    expect(lead).toMatchObject({
      customerName: ERASED_LEAD_NAME,
      phone: null,
      note: null,
      status: 'in_progress',
      commissionAmount: 50,
    });
    expect(
      (await db.select().from(leadEvents).where(eq(leadEvents.leadId, seeded.leadId))).map(
        (event) => event.comment,
      ),
    ).toEqual([null]);

    const left = await db
      .select({ id: channelEvents.id })
      .from(channelEvents)
      .where(
        inArray(channelEvents.id, [
          seeded.byNumber,
          seeded.byLid,
          seeded.byListedLid,
          seeded.other,
        ]),
      );
    expect(left).toEqual([{ id: seeded.other }]);

    const [conversation] = await db
      .select()
      .from(conversations)
      .where(eq(conversations.id, seeded.conversationId));
    expect(conversation).toMatchObject({
      mode: 'human',
      status: 'closed',
      aiDueAt: null,
      aiSeriesStartedAt: null,
      attention: null,
      unreadCount: 0,
    });
    const summary = await app.inject({
      method: 'GET',
      url: `/api/conversations/${seeded.conversationId}`,
      headers: { cookie: manager.cookie },
    });
    expect(ConversationSummarySchema.parse(summary.json()).customer).toMatchObject({
      name: null,
      phone: null,
      avatarUrl: null,
      erasedAt,
    });

    const line = capture
      .entries()
      .find(
        (entry) => entry['msg'] === 'customer erased' && entry['customerId'] === seeded.customerId,
      );
    expect(line).toMatchObject({
      actorId: admin.manager.id,
      conversations: 1,
      // The voice message had nothing to clear but its file (the attachment).
      messages: 2,
      attachments: 1,
      leads: 1,
      channelEvents: 3,
      toolCalls: 1,
      filesRemoved: 2,
      filesFailed: 0,
    });
    const logged = capture.text();
    expect(logged).not.toContain(seeded.phone);
    expect(logged).not.toContain(seeded.lid);
    expect(logged).not.toContain('Асель');
    expect(logged).not.toContain('AN123');
  });

  it('leaves nothing to the AI, the replies or the edits; a repeat changes nothing', async () => {
    const seeded = await customerWithEverything();
    const first = CustomerEraseResponseSchema.parse(
      (await erase(seeded.customerId, { confirm: 'удалить' })).json(),
    );

    const turns = new AiTurns(pool, app.get(ContactPolicy), app.get(QueueService), {} as never);
    expect(
      await turns.take(seeded.conversationId, {
        enabled: true,
        keyed: true,
        dailyBudgetUsd: 5,
        maxReplyAgeMinutes: 30,
      }),
    ).toEqual({ kind: 'none' });
    expect(
      await app.get(OutgoingMessages).queueReply({
        conversationId: seeded.conversationId,
        author: 'manager',
        managerId: admin.manager.id,
        text: 'Здравствуйте',
      }),
    ).toEqual({ outcome: 'refused' });
    expect(
      await app
        .get(MessageChanges)
        .recordEdit(
          { channel: 'whatsapp', externalId: seeded.externalId },
          'Новый текст',
          new Date(),
        ),
    ).toBe('refused');
    const [text] = await db
      .select({ text: messages.text })
      .from(messages)
      .where(eq(messages.id, seeded.textId));
    expect(text).toEqual({ text: null });

    const again = await erase(seeded.customerId, { confirm: 'удалить' });

    expect(again.statusCode).toBe(200);
    expect(CustomerEraseResponseSchema.parse(again.json())).toEqual(first);
    const line = capture
      .entries()
      .filter(
        (entry) => entry['msg'] === 'customer erased' && entry['customerId'] === seeded.customerId,
      )
      .at(-1);
    expect(line).toMatchObject({
      messages: 0,
      attachments: 0,
      leads: 0,
      channelEvents: 0,
      toolCalls: 0,
    });
  });

  it('writes no profile of WhatsApp into a customer erased while it was read', async () => {
    const seeded = await customerWithEverything();
    await db
      .update(customers)
      .set({ contactName: null, whatsappName: null, profileCheckedAt: null })
      .where(eq(customers.id, seeded.customerId));
    const client = {
      contact: async () => {
        // The administrator erases the customer while WAHA answers.
        expect((await erase(seeded.customerId, { confirm: 'удалить' })).statusCode).toBe(200);
        return { name: 'Асель', pushName: 'Asel' };
      },
      profilePictureUrl: () => Promise.resolve('https://pps.whatsapp.net/v/t61/1_n.jpg'),
      picture: () => Promise.resolve({ stream: Readable.from([Buffer.from('jpeg')]) }),
    } as unknown as WahaClient;
    const logger = { info: () => undefined, warn: () => undefined } as unknown as PinoLogger;
    const profiles = new WhatsAppProfiles(db, client, new LocalFileStorage(mediaDir), logger);

    await profiles.refresh([seeded.phone], new Date(), true);

    const [customer] = await db.select().from(customers).where(eq(customers.id, seeded.customerId));
    expect(customer).toMatchObject({ contactName: null, whatsappName: null, avatarKey: null });
    expect(customer!.erasedAt).not.toBeNull();
    expect(await exists(seeded.avatarKey)).toBe(false);
  });

  it('lets the AI turn under way write neither a lead with the name nor a call of a tool', async () => {
    const seeded = await customerWithEverything();
    const [offerId] = await fixtures.offers(supplierId);
    await new ConversationOffers(db, pool).number(seeded.conversationId, [offerId!]);
    await db.delete(leads).where(eq(leads.id, seeded.leadId));
    expect((await erase(seeded.customerId, { confirm: 'удалить' })).statusCode).toBe(200);

    await new AiRunLog(db).addToolCall({
      aiRunId: seeded.runId,
      step: 2,
      name: 'create_lead',
      input: { customerName: 'Асель' },
      output: null,
      durationMs: 1,
    });
    const recheck = {
      recheck: (id: string) =>
        Promise.resolve({
          offerId: id,
          status: 'same',
          price: 1_000,
          currency: 'USD',
          newPrice: 1_000,
          newCurrency: 'USD',
          newPriceKgs: null,
          kgsRate: null,
          error: null,
          checkedAt: new Date().toISOString(),
        }),
    };
    const outcome = await new AiLeads(
      db,
      pool,
      new ConversationOffers(db, pool),
      recheck as never,
      {
        info: () => undefined,
      },
    ).create({
      conversationId: seeded.conversationId,
      offer: '№1',
      customerName: 'Асель',
      acceptedPrice: null,
    });

    expect(await db.select().from(toolCalls).where(eq(toolCalls.aiRunId, seeded.runId))).toEqual(
      [],
    );
    expect(outcome).toEqual({ kind: 'unavailable' });
    expect(await db.select().from(leads).where(eq(leads.customerId, seeded.customerId))).toEqual(
      [],
    );
  });

  it('does not give a name to an erased customer again', async () => {
    const seeded = await customerWithEverything();
    expect((await erase(seeded.customerId, { confirm: 'удалить' })).statusCode).toBe(200);

    const res = await app.inject({
      method: 'PUT',
      url: `/api/customers/${seeded.customerId}/name`,
      headers: { cookie: admin.cookie },
      payload: { name: 'Асель' },
    });

    expect(res.statusCode).toBe(404);
    const [customer] = await db
      .select({ manualName: customers.manualName })
      .from(customers)
      .where(eq(customers.id, seeded.customerId));
    expect(customer).toEqual({ manualName: null });
  });

  it('locks the identity a message gave the customer while the erasure waited: the next message under it makes a new customer', async () => {
    const phone = numberOf();
    const lid = lidOf();
    const seeded = await fixtures.conversation({ phone, name: 'Асель' });
    await db.insert(customerIdentities).values({
      customerId: seeded.customerId,
      channel: 'whatsapp',
      kind: 'phone',
      externalId: phone,
    });
    const store = new ConversationsStore(pool, {
      admits: () => Promise.resolve(true),
      regular: () => Promise.resolve(false),
    } as unknown as ContactPolicy);
    const text = `Паспорт AN${randomUUID().slice(0, 6)}`;
    let created: string | undefined;
    // M1: a message under the number and the LID holds the number and gives the customer the LID.
    const first = await pool.connect();
    // Stops the erasure at the conversation: the identities and the record are locked already.
    const stopper = await pool.connect();
    const free = await pool.connect();
    const pidOf = async (client: pg.PoolClient) =>
      (await client.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')).rows[0]!.pid;
    const blockedBy = (pid: number) =>
      vi.waitFor(
        async () => {
          const blocked = await free.query(
            'SELECT 1 FROM pg_stat_activity WHERE $1 = ANY(pg_blocking_pids(pid))',
            [pid],
          );
          expect(blocked.rows.length).toBeGreaterThan(0);
        },
        { timeout: 5_000, interval: 25 },
      );
    try {
      await first.query('BEGIN');
      await first.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
        `whatsapp:phone:${phone}`,
      ]);
      await first.query(
        `INSERT INTO customer_identities (customer_id, channel, kind, external_id)
         VALUES ($1, 'whatsapp', 'lid', $2)`,
        [seeded.customerId, lid],
      );
      await stopper.query('BEGIN');
      await stopper.query('SELECT 1 FROM conversations WHERE id = $1 FOR UPDATE', [seeded.id]);
      const erasing = erase(seeded.customerId, { confirm: 'удалить' });
      await blockedBy(await pidOf(first));
      await first.query('COMMIT');
      await blockedBy(await pidOf(stopper));
      // M2: under the LID alone, while the erasure is under way.
      const second = store.recordInbound({
        channel: 'whatsapp',
        identities: [{ kind: 'lid', externalId: lid }],
        name: 'Asel',
        externalId: `ERASE${randomUUID().replaceAll('-', '').slice(0, 16).toUpperCase()}`,
        type: 'text',
        text,
        occurredAt: new Date(),
      });
      // M2 waits for the erasure: the LID (locked by it) or the customer's row.
      const stopperPid = await pidOf(stopper);
      await vi.waitFor(
        async () => {
          const waiting = await free.query(
            `SELECT 1 FROM pg_stat_activity a JOIN pg_stat_activity b
               ON b.pid = ANY(pg_blocking_pids(a.pid))
             WHERE $1 = ANY(pg_blocking_pids(b.pid))`,
            [stopperPid],
          );
          expect(waiting.rows.length).toBeGreaterThan(0);
        },
        { timeout: 5_000, interval: 25 },
      );
      await stopper.query('ROLLBACK');
      expect((await erasing).statusCode).toBe(200);
      const outcome = await second;
      if (outcome.outcome !== 'refused') created = outcome.customerId;

      expect(outcome).toMatchObject({ outcome: 'created' });
      expect(created).not.toBe(seeded.customerId);
      const [customer] = await db
        .select({ name: customers.name, erasedAt: customers.erasedAt })
        .from(customers)
        .where(eq(customers.id, seeded.customerId));
      expect(customer!.name).toBeNull();
      expect(customer!.erasedAt).not.toBeNull();
      const texts = await db
        .select({ text: messages.text })
        .from(messages)
        .innerJoin(conversations, eq(conversations.id, messages.conversationId))
        .where(eq(conversations.customerId, seeded.customerId));
      expect(texts.map((row) => row.text)).not.toContain(text);
    } finally {
      await first.query('ROLLBACK').catch(() => undefined);
      await stopper.query('ROLLBACK').catch(() => undefined);
      first.release();
      stopper.release();
      free.release();
      if (created !== undefined && created !== seeded.customerId) {
        await db.delete(conversations).where(eq(conversations.customerId, created));
        await db.delete(customers).where(eq(customers.id, created));
      }
    }
  });

  it('expires a photo of a hotel sent by its link, and clears the link', async () => {
    const conversation = await fixtures.conversation({ phone: numberOf(), name: 'Асель' });
    const [reply] = await db
      .insert(messages)
      .values({
        conversationId: conversation.id,
        channel: 'whatsapp',
        direction: 'out',
        author: 'ai',
        type: 'image',
        status: 'sent',
        occurredAt: PAST,
      })
      .returning({ id: messages.id });
    const [photo] = await db
      .insert(attachments)
      .values({
        messageId: reply!.id,
        position: 0,
        status: 'linked',
        sourceUrl: 'https://img.example.com/hotels/1.jpg',
      })
      .returning({ id: attachments.id });

    expect((await erase(conversation.customerId, { confirm: 'удалить' })).statusCode).toBe(200);

    const [left] = await db
      .select({ status: attachments.status, sourceUrl: attachments.sourceUrl })
      .from(attachments)
      .where(eq(attachments.id, photo!.id));
    expect(left).toEqual({ status: 'expired', sourceUrl: null });
  });

  it('erases the events of Instagram that name the customer’s IGSID, and no other', async () => {
    const conversation = await fixtures.conversation({ phone: numberOf(), name: 'Асель' });
    const igsid = `8${String(Math.floor(Math.random() * 1e15)).padStart(15, '0')}`;
    const other = `${igsid}1`;
    await db.insert(customerIdentities).values([
      {
        customerId: conversation.customerId,
        channel: 'instagram',
        kind: 'instagram',
        externalId: igsid,
      },
    ]);
    const instagramEventOf = async (sender: string) => {
      const [event] = await db
        .insert(channelEvents)
        .values({
          channel: 'instagram',
          sourceId: `mid_erase_${randomUUID()}`,
          event: 'messages',
          payload: { entry: [{ messaging: [{ sender: { id: sender }, message: { text: 'x' } }] }] },
        })
        .returning({ id: channelEvents.id });
      events.push(event!.id);
      return event!.id;
    };
    const named = await instagramEventOf(igsid);
    const another = await instagramEventOf(other);

    expect((await erase(conversation.customerId, { confirm: 'удалить' })).statusCode).toBe(200);

    const left = await db
      .select({ id: channelEvents.id })
      .from(channelEvents)
      .where(inArray(channelEvents.id, [named, another]));
    expect(left).toEqual([{ id: another }]);
  });

  describe('the deals of the customer (stage 8, part 1)', () => {
    const NOTE = 'Паспорт у мамы, звонить вечером';
    const SOURCE_NOTE = 'реклама от Асель';
    const COMMENT = 'Асель передумала';

    const dealFor = async (
      conversation: { id: string; customerId: string },
      values: Partial<typeof deals.$inferInsert> = {},
    ) => {
      const [row] = await db
        .insert(deals)
        .values({
          customerId: conversation.customerId,
          conversationId: conversation.id,
          stage: 'discovery',
          factsSince: PAST,
          ...values,
        })
        .returning({ id: deals.id });
      return row!.id;
    };
    const dealRow = async (id: string) =>
      (await db.select().from(deals).where(eq(deals.id, id)))[0]!;
    const lastLine = (customerId: string) =>
      capture
        .entries()
        .filter((entry) => entry['msg'] === 'customer erased' && entry['customerId'] === customerId)
        .at(-1);

    it('closes an open deal without leads, and removes the notes, the tags and the texts', async () => {
      const conversation = await fixtures.conversation({ name: 'Асель' });
      const { customerId } = conversation;
      const id = await dealFor(conversation, {
        destination: 'Кемер',
        amount: 500,
        currency: 'USD',
      });
      await db
        .insert(dealEvents)
        .values({ dealId: id, kind: 'comment', actor: 'manager', comment: COMMENT });
      await db.insert(customerNotes).values({ customerId, dealId: id, text: NOTE });
      await db.insert(customerTags).values([
        { customerId, tag: 'vip' },
        { customerId, tag: 'повторный' },
      ]);
      await db
        .update(customers)
        .set({ source: 'ad', sourceNote: SOURCE_NOTE })
        .where(eq(customers.id, customerId));

      expect((await erase(customerId, { confirm: 'удалить' })).statusCode).toBe(200);

      expect(await dealRow(id)).toMatchObject({
        stage: 'lost',
        stageSource: 'auto',
        lostReason: 'customer_erased',
        lostFromStage: 'discovery',
        lostComment: null,
        destination: 'Кемер',
        amount: 500,
      });
      expect((await dealRow(id)).closedAt).toBeInstanceOf(Date);
      const history = await db.select().from(dealEvents).where(eq(dealEvents.dealId, id));
      expect(history.map((event) => event.comment)).toEqual([null, null]);
      expect(history.find((event) => event.kind === 'lost')).toMatchObject({
        actor: 'auto',
        fromStage: 'discovery',
        toStage: 'lost',
        fact: null,
      });
      expect(
        await db.select().from(customerNotes).where(eq(customerNotes.customerId, customerId)),
      ).toEqual([]);
      expect(
        await db.select().from(customerTags).where(eq(customerTags.customerId, customerId)),
      ).toEqual([]);
      const [customer] = await db.select().from(customers).where(eq(customers.id, customerId));
      expect(customer).toMatchObject({ source: 'ad', sourceNote: null });
      expect(lastLine(customerId)).toMatchObject({
        dealsClosed: 1,
        dealEvents: 1,
        customerNotes: 1,
        customerTags: 2,
      });
      const logged = capture.text();
      expect(logged).not.toContain(NOTE);
      expect(logged).not.toContain(SOURCE_NOTE);
      expect(logged).not.toContain(COMMENT);
    });

    it('keeps the stage of a deal with a lead, and clears the comment of a closed one', async () => {
      const conversation = await fixtures.conversation({ name: 'Асель' });
      const [offer] = await fixtures.offers(supplierId);
      const lead = await fixtures.lead(conversation, offer!);
      const open = await dealFor(conversation, { stage: 'booked' });
      await db.update(leads).set({ dealId: open }).where(eq(leads.id, lead));
      const closed = await dealFor(conversation, {
        stage: 'lost',
        lostReason: 'other',
        lostComment: COMMENT,
        lostFromStage: 'lead',
        closedAt: PAST,
      });

      expect((await erase(conversation.customerId, { confirm: 'удалить' })).statusCode).toBe(200);

      expect(await dealRow(open)).toMatchObject({
        stage: 'booked',
        closedAt: null,
        lostReason: null,
      });
      expect(await dealRow(closed)).toMatchObject({
        stage: 'lost',
        lostReason: 'other',
        lostComment: null,
        closedAt: PAST,
      });
      expect(await db.select().from(dealEvents).where(eq(dealEvents.dealId, open))).toEqual([]);
      expect(lastLine(conversation.customerId)).toMatchObject({ dealsClosed: 0 });
    });

    it('changes nothing of the deals on a repeat', async () => {
      const conversation = await fixtures.conversation({ name: 'Асель' });
      const id = await dealFor(conversation);
      await erase(conversation.customerId, { confirm: 'удалить' });
      const before = await dealRow(id);

      expect((await erase(conversation.customerId, { confirm: 'удалить' })).statusCode).toBe(200);

      expect(await dealRow(id)).toEqual(before);
      expect(await db.select().from(dealEvents).where(eq(dealEvents.dealId, id))).toHaveLength(1);
      expect(lastLine(conversation.customerId)).toMatchObject({
        dealsClosed: 0,
        dealEvents: 0,
        customerNotes: 0,
        customerTags: 0,
      });
    });

    it('locks the deals after the conversations: the order of every path that writes a deal', async () => {
      const holder = await pool.connect();
      const free = await pool.connect();
      const waitsForHolder = async () => {
        const { rows } = await holder.query<{ pid: number }>('SELECT pg_backend_pid() AS pid');
        await vi.waitFor(
          async () => {
            const blocked = await free.query(
              'SELECT 1 FROM pg_stat_activity WHERE $1 = ANY(pg_blocking_pids(pid))',
              [rows[0]!.pid],
            );
            expect(blocked.rows.length).toBeGreaterThan(0);
          },
          { timeout: 5_000, interval: 25 },
        );
      };
      try {
        // Stopped at the conversation: the deal is not locked yet.
        const first = await fixtures.conversation({ name: 'Асель' });
        const firstDeal = await dealFor(first);
        await holder.query('BEGIN');
        await holder.query('SELECT 1 FROM conversations WHERE id = $1 FOR UPDATE', [first.id]);
        const erasingFirst = erase(first.customerId, { confirm: 'удалить' });
        await waitsForHolder();
        await expect(
          free.query('SELECT 1 FROM deals WHERE id = $1 FOR UPDATE NOWAIT', [firstDeal]),
        ).resolves.toMatchObject({ rowCount: 1 });
        await holder.query('ROLLBACK');
        expect((await erasingFirst).statusCode).toBe(200);

        // Stopped at the deal: the conversation is locked already.
        const second = await fixtures.conversation({ name: 'Асель' });
        const secondDeal = await dealFor(second);
        await holder.query('BEGIN');
        await holder.query('SELECT 1 FROM deals WHERE id = $1 FOR UPDATE', [secondDeal]);
        const erasingSecond = erase(second.customerId, { confirm: 'удалить' });
        await waitsForHolder();
        await expect(
          free.query('SELECT 1 FROM conversations WHERE id = $1 FOR UPDATE NOWAIT', [second.id]),
        ).rejects.toMatchObject({ code: '55P03' });
        await holder.query('ROLLBACK');
        expect((await erasingSecond).statusCode).toBe(200);
      } finally {
        holder.release();
        free.release();
      }
    });
  });

  it('leaves the files in the queue in the window of the nightly backup', async () => {
    const seeded = await customerWithEverything();

    const done = await app
      .get(CustomerErasure)
      .erase(admin.manager.id, seeded.customerId, new Date('2026-10-20T21:00:00Z'));

    expect(done?.erasedAt).toBeInstanceOf(Date);
    const [file] = await db.select().from(attachments).where(eq(attachments.id, seeded.fileId));
    expect(file).toMatchObject({ status: 'expired', storageKey: null });
    expect(await exists(seeded.fileKey)).toBe(true);
    expect(await exists(seeded.avatarKey)).toBe(true);
    expect(
      (
        await db
          .select({ key: fileRemovals.storageKey })
          .from(fileRemovals)
          .where(inArray(fileRemovals.storageKey, [seeded.fileKey, seeded.avatarKey]))
      )
        .map((row) => row.key)
        .sort(),
    ).toEqual([seeded.avatarKey, seeded.fileKey].sort());
  });
});
