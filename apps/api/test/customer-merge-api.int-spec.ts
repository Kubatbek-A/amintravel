import { randomUUID } from 'node:crypto';
import {
  CUSTOMER_ERASE_WORD,
  CUSTOMER_MERGE_WORD,
  CUSTOMER_TAGS_MAX,
  CustomerCardSchema,
  CustomerErrorCode,
  CustomerMergeCandidatesSchema,
  CustomerMergeErrorCode,
  CustomerMergePreviewSchema,
  CustomerMergeResponseSchema,
  DealErrorCode,
} from '@amin/contracts';
import { asc, eq, inArray, isNull } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { ConversationsStore } from '../src/conversations/conversations-store.js';
import { CHANGES_CHANNEL } from '../src/db/change-notifications.js';
import {
  aiTurns,
  conversations,
  customerIdentities,
  customerMerges,
  customerNotes,
  customers,
  customerTags,
  deals,
  fileRemovals,
  followUpEvents,
  followUps,
  leads,
  offers,
  settings,
} from '../src/db/schema.js';
import { DealSweep } from '../src/deals/deal-sweep.service.js';
import type { SignedInManager } from './support/auth.js';
import { DealWorld, HOUR_AGO } from './support/deal-world.js';
import { settingsStub } from './support/worker-test-module.js';

const SOME_ID = '01923d4e-0000-7000-8000-000000000000';

type Person = { customerId: string; conversation: { id: string; customerId: string } };
type Named = Person & { externalId: string };

/** `POST /customers/:id/merge`, its preview and its search (stage 8, part 9). */
describe('the merge of two customers', () => {
  let world: DealWorld;
  let sweep: DealSweep;
  let serial = 0;
  let listener: pg.PoolClient;
  const received: Record<string, unknown>[] = [];

  /** An administrator's (the owner's decision of 2026-11-10), unless `as` says otherwise. */
  const merge = (id: string, otherId: string, as: SignedInManager | null = world.admin) =>
    world.call('POST', `/customers/${id}/merge`, {
      as,
      body: { otherId, confirm: CUSTOMER_MERGE_WORD },
    });
  /** The reads of the window, as an administrator. */
  const asAdmin = (path: string) => world.call('GET', path, { as: world.admin });
  const answerOf = (response: { json: () => unknown }) =>
    CustomerMergeResponseSchema.parse(response.json());
  const erase = (id: string) =>
    world.call('POST', `/customers/${id}/erase`, {
      as: world.admin,
      body: { confirm: CUSTOMER_ERASE_WORD },
    });

  const nextPhone = () => {
    serial += 1;
    return `99655500${String(serial).padStart(4, '0')}`;
  };
  const bare = async (): Promise<Person> => {
    const conversation = await world.fixtures.conversation({});
    return { customerId: conversation.customerId, conversation };
  };
  /** The customer's only conversation is of WhatsApp, under a number of their own. */
  const onWhatsapp = async <T extends Person>(person: T): Promise<T & Named> => {
    const phone = nextPhone();
    await world.db.update(customers).set({ phone }).where(eq(customers.id, person.customerId));
    await world.db.insert(customerIdentities).values({
      customerId: person.customerId,
      channel: 'whatsapp',
      kind: 'phone',
      externalId: phone,
    });
    return { ...person, externalId: phone };
  };
  /** The customer's only conversation is of Instagram, as Zernio names it, with no number. */
  const onInstagram = async <T extends Person>(person: T): Promise<T & Named> => {
    const externalId = `zernio:${randomUUID()}`;
    await world.db
      .update(conversations)
      .set({ channel: 'instagram' })
      .where(eq(conversations.id, person.conversation.id));
    await world.db
      .update(customers)
      .set({ phone: null })
      .where(eq(customers.id, person.customerId));
    await world.db.insert(customerIdentities).values({
      customerId: person.customerId,
      channel: 'instagram',
      kind: 'instagram',
      externalId,
    });
    return { ...person, externalId };
  };
  const pair = async () => ({
    survivor: await onWhatsapp(await bare()),
    other: await onInstagram(await bare()),
  });
  const note = (customerId: string, text: string) =>
    world.db.insert(customerNotes).values({ customerId, text });
  const tag = (customerId: string, ...tags: string[]) =>
    world.db.insert(customerTags).values(tags.map((value) => ({ customerId, tag: value })));
  const customerRow = async (id: string) => {
    const [row] = await world.db.select().from(customers).where(eq(customers.id, id));
    return row;
  };
  const dealsOf = (customerId: string) =>
    world.db.select().from(deals).where(eq(deals.customerId, customerId)).orderBy(asc(deals.id));
  const tagsOf = async (customerId: string) =>
    (await world.db.select().from(customerTags).where(eq(customerTags.customerId, customerId)))
      .map((row) => row.tag)
      .sort();

  /** Every table the merge writes, in full: compared before and after a refusal or a failure. */
  const state = async () => {
    const out: Record<string, unknown[]> = {};
    for (const table of [
      'customers',
      'customer_identities',
      'customer_tags',
      'customer_notes',
      'customer_merges',
      'conversations',
      'leads',
      'lead_events',
      'deals',
      'deal_events',
      'file_removals',
    ]) {
      const { rows } = await world.pool.query(`SELECT * FROM ${table} ORDER BY 1, 2`);
      out[table] = rows;
    }
    return out;
  };
  const queriesWait = (count: number) =>
    vi.waitFor(
      async () => {
        const { rows } = await world.pool.query<{ n: number }>(
          `SELECT count(*)::int AS n FROM pg_stat_activity
             WHERE datname = current_database() AND wait_event_type = 'Lock'`,
        );
        if (rows[0]!.n !== count) throw new Error(`${rows[0]!.n} queries wait`);
      },
      { timeout: 5_000, interval: 20 },
    );
  /** Runs `work` inside a transaction of its own, the way another process would hold its locks. */
  const inOwnTransaction = async <T>(work: (client: pg.PoolClient) => Promise<T>): Promise<T> => {
    const client = await world.pool.connect();
    try {
      await client.query('BEGIN');
      return await work(client);
    } finally {
      await client.query('ROLLBACK').catch(() => undefined);
      client.release();
    }
  };

  beforeAll(async () => {
    world = await DealWorld.create(inject('adminUrl'));
    const logger = { warn: () => undefined, info: () => undefined } as unknown as PinoLogger;
    sweep = new DealSweep(world.db, world.pool, settingsStub({}), logger);
    listener = await world.pool.connect();
    listener.on('notification', (notification) => {
      if (notification.channel !== CHANGES_CHANNEL) return;
      received.push(JSON.parse(notification.payload ?? 'null') as Record<string, unknown>);
    });
    await listener.query(`LISTEN ${CHANGES_CHANNEL}`);
  }, 60_000);

  afterAll(async () => {
    await listener.query('UNLISTEN *');
    listener.release();
    await world.close();
  });

  beforeEach(async () => {
    await world.pool.query('TRUNCATE customers, customer_merges, file_removals CASCADE');
    received.length = 0;
  });

  describe('access and the word', () => {
    it('is closed without a session', async () => {
      for (const [method, path] of [
        ['POST', `/customers/${SOME_ID}/merge`],
        ['GET', `/customers/${SOME_ID}/merge-preview?otherId=${SOME_ID}`],
        ['GET', `/customers/${SOME_ID}/merge-candidates?q=ab`],
      ] as const) {
        const body = method === 'GET' ? {} : { body: {} };
        expect((await world.call(method, path, { as: null, ...body })).statusCode).toBe(401);
      }
    });

    it('is an administrator’s alone: a manager gets 403 and nothing changes', async () => {
      const { survivor, other } = await pair();
      const before = await state();
      for (const [method, path] of [
        ['POST', `/customers/${survivor.customerId}/merge`],
        ['GET', `/customers/${survivor.customerId}/merge-preview?otherId=${other.customerId}`],
        ['GET', `/customers/${survivor.customerId}/merge-candidates?q=ab`],
      ] as const) {
        const body =
          method === 'GET'
            ? {}
            : { body: { otherId: other.customerId, confirm: CUSTOMER_MERGE_WORD } };
        expect((await world.call(method, path, { as: world.manager, ...body })).statusCode).toBe(
          403,
        );
      }
      expect(await state()).toEqual(before);
      expect((await merge(survivor.customerId, other.customerId, world.admin)).statusCode).toBe(
        200,
      );
    });

    it('needs the word', async () => {
      const { survivor, other } = await pair();
      const response = await world.call('POST', `/customers/${survivor.customerId}/merge`, {
        as: world.admin,
        body: { otherId: other.customerId, confirm: 'да' },
      });
      expect(response.statusCode).toBe(400);
      expect(await customerRow(other.customerId)).toBeDefined();
    });

    it('answers 404 for a customer not there, on either side', async () => {
      const { survivor } = await pair();
      for (const [id, otherId] of [
        [SOME_ID, survivor.customerId],
        [survivor.customerId, SOME_ID],
      ] as const) {
        const response = await merge(id, otherId);
        expect(response.statusCode).toBe(404);
        expect(world.codeOf(response)).toBe(CustomerErrorCode.notFound);
      }
    });
  });

  describe('what moves', () => {
    it('every reference to a customer is handled here', async () => {
      const { rows } = await world.pool.query<{ tbl: string; col: string }>(
        `SELECT c.conrelid::regclass::text AS tbl, a.attname AS col
           FROM pg_constraint c
           JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
          WHERE c.contype = 'f' AND c.confrelid = 'customers'::regclass
          ORDER BY 1, 2`,
      );
      expect(rows).toEqual([
        { tbl: 'conversations', col: 'customer_id' },
        { tbl: 'customer_changes', col: 'customer_id' },
        { tbl: 'customer_identities', col: 'customer_id' },
        { tbl: 'customer_notes', col: 'customer_id' },
        { tbl: 'customer_tags', col: 'customer_id' },
        { tbl: 'deals', col: 'customer_id' },
        // Stage 10, part 63: «Избранное» follows the customer.
        { tbl: 'favourite_searches', col: 'customer_id' },
        { tbl: 'favourite_tours', col: 'customer_id' },
        // Stage 10, part 107: the follow-ups and their history follow the customer.
        { tbl: 'follow_up_events', col: 'customer_id' },
        { tbl: 'follow_ups', col: 'customer_id' },
        { tbl: 'leads', col: 'customer_id' },
      ]);
    });

    it('moves the follow-ups and their history; the open ones of the closed deal go to the kept one (stage 10, part 107)', async () => {
      const survivor = await onWhatsapp(await world.deal('lead', ['new']));
      const other = await onInstagram(await world.deal('discovery'));
      const [followUp] = await world.db
        .insert(followUps)
        .values({
          customerId: other.customerId,
          dealId: other.id,
          dueOn: '2030-01-01',
          reason: 'thinking',
          author: 'bot',
        })
        .returning({ id: followUps.id });
      await world.db.insert(followUpEvents).values({
        followUpId: followUp!.id,
        customerId: other.customerId,
        kind: 'created',
        actor: 'bot',
        reason: 'thinking',
        dueOn: '2030-01-01',
      });

      expect((await merge(survivor.customerId, other.customerId)).statusCode).toBe(200);

      const [moved] = await world.db.select().from(followUps).where(eq(followUps.id, followUp!.id));
      expect(moved).toMatchObject({
        customerId: survivor.customerId,
        dealId: survivor.id,
        doneAt: null,
      });
      const history = await world.db
        .select()
        .from(followUpEvents)
        .where(eq(followUpEvents.followUpId, followUp!.id));
      expect(history).toMatchObject([{ customerId: survivor.customerId, kind: 'created' }]);
    });

    it('moves the conversations, the leads, all the deals, the notes, the tags and the identities', async () => {
      const survivor = await onWhatsapp(await world.deal('returned', ['paid']));
      const other = await onInstagram(await world.deal('lead', ['new', 'in_progress']));
      await world.db.insert(deals).values({
        customerId: other.customerId,
        conversationId: other.conversation.id,
        stage: 'returned',
        factsSince: HOUR_AGO,
        closedAt: HOUR_AGO,
      });
      await note(survivor.customerId, 'Своя');
      await note(other.customerId, 'Чужая');
      await tag(survivor.customerId, 'общая', 'своя');
      await tag(other.customerId, 'общая', 'чужая');

      const response = await merge(survivor.customerId, other.customerId);

      expect(response.statusCode).toBe(200);
      expect(answerOf(response)).toEqual({
        customerId: survivor.customerId,
        alreadyMerged: false,
      });
      expect(await customerRow(other.customerId)).toBeUndefined();
      const chats = await world.db
        .select()
        .from(conversations)
        .where(eq(conversations.customerId, survivor.customerId));
      expect(chats.map((chat) => chat.id).sort()).toEqual(
        [survivor.conversation.id, other.conversation.id].sort(),
      );
      const leadRows = await world.db
        .select()
        .from(leads)
        .where(eq(leads.customerId, survivor.customerId));
      expect(leadRows).toHaveLength(3);
      expect(await dealsOf(survivor.customerId)).toHaveLength(3);
      const identities = await world.db
        .select()
        .from(customerIdentities)
        .where(eq(customerIdentities.customerId, survivor.customerId));
      expect(identities.map((row) => row.externalId).sort()).toEqual(
        [survivor.externalId, other.externalId].sort(),
      );
      const notes = await world.db
        .select()
        .from(customerNotes)
        .where(eq(customerNotes.customerId, survivor.customerId));
      expect(notes.map((row) => row.text).sort()).toEqual(['Своя', 'Чужая']);
      expect(await tagsOf(survivor.customerId)).toEqual(['общая', 'своя', 'чужая']);
      const [trace] = await world.db.select().from(customerMerges);
      expect(trace).toMatchObject({
        mergedCustomerId: other.customerId,
        intoCustomerId: survivor.customerId,
        managerId: world.admin.manager.id,
      });
      expect(trace!.counts).toMatchObject({ conversations: 1, leads: 2, deals: 2, notes: 1 });
    });

    it('leaves the rest of a customer with no number and fills the number from the other', async () => {
      const instagram = await onInstagram(await bare());
      const whatsapp = await onWhatsapp(await bare());
      const consent = new Date('2026-01-01T00:00:00Z');
      await world.db
        .update(customers)
        .set({ language: 'ky', consentAt: consent, manualName: 'Айгуль', source: 'ad' })
        .where(eq(customers.id, whatsapp.customerId));

      await merge(instagram.customerId, whatsapp.customerId);

      expect(await customerRow(instagram.customerId)).toMatchObject({
        phone: whatsapp.externalId,
        language: 'ky',
        consentAt: consent,
        manualName: 'Айгуль',
        source: 'ad',
      });
    });

    it('keeps «AI не отвечает этому клиенту» of the other, and hands the conversations of the AI to the managers (stage 10, part 20)', async () => {
      const instagram = await onInstagram(await bare());
      const whatsapp = await onWhatsapp(await bare());
      await world.db
        .update(customers)
        .set({ aiOff: true })
        .where(eq(customers.id, whatsapp.customerId));

      expect((await merge(instagram.customerId, whatsapp.customerId)).statusCode).toBe(200);

      expect(await customerRow(instagram.customerId)).toMatchObject({ aiOff: true });
      const rows = await world.db
        .select({ mode: conversations.mode })
        .from(conversations)
        .where(eq(conversations.customerId, instagram.customerId));
      expect(rows).toEqual([{ mode: 'human' }, { mode: 'human' }]);
      expect(await customerRow(instagram.customerId)).toMatchObject({ managerId: null });
    });

    it('notes what did not move, in the name of the manager who merged', async () => {
      const { survivor, other } = await pair();
      await world.db
        .update(customers)
        .set({ manualName: 'Своё' })
        .where(eq(customers.id, survivor.customerId));
      await world.db
        .update(customers)
        .set({ manualName: 'Чужое' })
        .where(eq(customers.id, other.customerId));

      await merge(survivor.customerId, other.customerId);

      const notes = await world.db
        .select()
        .from(customerNotes)
        .where(eq(customerNotes.customerId, survivor.customerId));
      expect(notes).toHaveLength(1);
      expect(notes[0]).toMatchObject({
        managerId: world.admin.manager.id,
        text: 'При объединении с другой записью не перенесено: имя в панели — Чужое.',
      });
    });

    it('asks for the picture again and leaves the file of the other behind', async () => {
      const { survivor, other } = await pair();
      const key = `whatsapp/avatars/${other.customerId}`;
      await world.db
        .update(customers)
        .set({ avatarKey: key, profileCheckedAt: HOUR_AGO })
        .where(eq(customers.id, other.customerId));
      await world.db
        .update(customers)
        .set({ profileCheckedAt: HOUR_AGO })
        .where(eq(customers.id, survivor.customerId));

      await merge(survivor.customerId, other.customerId);

      expect(await customerRow(survivor.customerId)).toMatchObject({
        avatarKey: null,
        profileCheckedAt: null,
      });
      // No storage in the tests: the key waits in the queue, as it would in the backup window.
      expect(
        await world.db
          .select({ key: fileRemovals.storageKey })
          .from(fileRemovals)
          .where(eq(fileRemovals.storageKey, key)),
      ).toEqual([{ key }]);
    });

    it('tells the panels of the conversations of the customer that stayed', async () => {
      const { survivor, other } = await pair();
      // A trigger keeps updated_at: the time before is the time of the row's last write.
      const updatedAtOf = async (id: string) => {
        const [row] = await world.db
          .select({ updatedAt: conversations.updatedAt })
          .from(conversations)
          .where(eq(conversations.id, id));
        return row!.updatedAt.getTime();
      };
      const before = await updatedAtOf(survivor.conversation.id);

      await merge(survivor.customerId, other.customerId);

      expect(await updatedAtOf(survivor.conversation.id)).toBeGreaterThan(before);
    });

    it('announces both customers, by id', async () => {
      const { survivor, other } = await pair();
      await merge(survivor.customerId, other.customerId);
      await vi.waitFor(() => {
        const named = received
          .filter((event) => event['type'] === 'customer.updated')
          .map((event) => event['customerId']);
        expect(named).toEqual(expect.arrayContaining([survivor.customerId, other.customerId]));
      });
    });

    it('takes the reader of the merged record to the record that stayed', async () => {
      const { survivor, other } = await pair();
      await merge(survivor.customerId, other.customerId);

      const response = await world.call('GET', `/customers/${other.customerId}`);

      expect(response.statusCode).toBe(200);
      expect(CustomerCardSchema.parse(response.json()).customer.id).toBe(survivor.customerId);
      const patched = await world.call('PATCH', `/customers/${other.customerId}`, {
        body: { tags: ['x'] },
      });
      expect(patched.statusCode).toBe(404);
    });
  });

  describe('what it refuses', () => {
    const refused = async (id: string, otherId: string, code: string, status = 409) => {
      const before = await state();
      const response = await merge(id, otherId);
      expect(response.statusCode).toBe(status);
      expect(world.codeOf(response)).toBe(code);
      expect(await state()).toEqual(before);
    };

    it('a customer merged with themselves', async () => {
      const { survivor } = await pair();
      await refused(survivor.customerId, survivor.customerId, CustomerMergeErrorCode.same, 400);
    });

    it('two customers of one channel', async () => {
      const first = await onWhatsapp(await world.deal('lead', ['new']));
      const second = await onWhatsapp(await world.deal('lead', ['new']));
      await refused(first.customerId, second.customerId, CustomerMergeErrorCode.channel);
    });

    it('a channel only the identities of the customer name', async () => {
      const whatsapp = await onWhatsapp(await bare());
      const [lonely] = await world.db.insert(customers).values({}).returning({ id: customers.id });
      await world.db.insert(customerIdentities).values({
        customerId: lonely!.id,
        channel: 'whatsapp',
        kind: 'lid',
        externalId: '123456',
      });
      await refused(whatsapp.customerId, lonely!.id, CustomerMergeErrorCode.channel);
    });

    it('an erased customer, on either side', async () => {
      const { survivor, other } = await pair();
      expect((await erase(other.customerId)).statusCode).toBe(200);
      await refused(survivor.customerId, other.customerId, CustomerMergeErrorCode.erased);
      await refused(other.customerId, survivor.customerId, CustomerMergeErrorCode.erased);
    });

    it('two different numbers', async () => {
      const { survivor, other } = await pair();
      await world.db
        .update(customers)
        .set({ phone: nextPhone() })
        .where(eq(customers.id, other.customerId));
      await refused(survivor.customerId, other.customerId, CustomerMergeErrorCode.phone);
    });

    it('more tags together than a customer can have, and counts each once', async () => {
      const { survivor, other } = await pair();
      const shared = Array.from({ length: CUSTOMER_TAGS_MAX }, (_, index) => `метка-${index}`);
      await tag(survivor.customerId, ...shared);
      await tag(other.customerId, ...shared, 'лишняя');
      await refused(survivor.customerId, other.customerId, CustomerMergeErrorCode.tags);

      await world.db.delete(customerTags).where(eq(customerTags.tag, 'лишняя'));
      expect((await merge(survivor.customerId, other.customerId)).statusCode).toBe(200);
      expect(await tagsOf(survivor.customerId)).toHaveLength(CUSTOMER_TAGS_MAX);
    });

    it('while a turn of the AI is under way on a conversation of the record that goes', async () => {
      const { survivor, other } = await pair();
      await world.db.insert(aiTurns).values({
        conversationId: other.conversation.id,
        leaseUntil: new Date(Date.now() + 60_000),
      });
      await refused(survivor.customerId, other.customerId, CustomerMergeErrorCode.busy);
    });

    it('not for a turn whose lease ran out', async () => {
      const { survivor, other } = await pair();
      await world.db.insert(aiTurns).values({
        conversationId: other.conversation.id,
        leaseUntil: HOUR_AGO,
      });
      expect((await merge(survivor.customerId, other.customerId)).statusCode).toBe(200);
    });
  });

  describe('two open deals', () => {
    const open = async (
      survivorStage: Parameters<DealWorld['deal']>[0],
      survivorLeads: Parameters<DealWorld['deal']>[1],
      otherStage: Parameters<DealWorld['deal']>[0],
      otherLeads: Parameters<DealWorld['deal']>[1],
      survivorValues: Parameters<DealWorld['deal']>[2] = {},
      otherValues: Parameters<DealWorld['deal']>[2] = {},
    ) => ({
      survivor: await onWhatsapp(await world.deal(survivorStage, survivorLeads, survivorValues)),
      other: await onInstagram(await world.deal(otherStage, otherLeads, otherValues)),
    });

    it('keeps the deal further along the stages, even the other customer’s', async () => {
      const { survivor, other } = await open('lead', ['new', 'in_progress'], 'booked', ['booked']);

      await merge(survivor.customerId, other.customerId);

      expect(await world.row(other.id)).toMatchObject({
        customerId: survivor.customerId,
        stage: 'booked',
        lostReason: null,
      });
      expect(await world.row(survivor.id)).toMatchObject({
        customerId: survivor.customerId,
        stage: 'lost',
        lostReason: 'merged',
        lostFromStage: 'lead',
      });
      expect((await world.row(survivor.id)).closedAt).not.toBeNull();
    });

    it('keeps the older one on the same stage', async () => {
      const older = new Date(HOUR_AGO.getTime() - 86_400_000);
      const { survivor, other } = await open('lead', [], 'lead', [], {}, { createdAt: older });

      await merge(survivor.customerId, other.customerId);

      expect((await world.row(other.id)).stage).toBe('lead');
      expect((await world.row(survivor.id)).stage).toBe('lost');
    });

    it('moves the leads of the deal that closes first, and cancels none', async () => {
      const { survivor, other } = await open('booked', ['booked'], 'lead', ['new', 'in_progress']);
      const statuses = await Promise.all(
        other.leadIds.map(async (id) => (await world.lead(id)).status),
      );

      await merge(survivor.customerId, other.customerId);

      expect((await world.row(other.id)).lostReason).toBe('merged');
      for (const [index, id] of other.leadIds.entries()) {
        expect(await world.lead(id)).toMatchObject({
          dealId: survivor.id,
          customerId: survivor.customerId,
          status: statuses[index],
        });
        expect(await world.leadEvents(id)).toEqual([]);
      }
    });

    it('writes the closing and the merge in the history, with the manager', async () => {
      const { survivor, other } = await open('booked', [], 'lead', []);

      await merge(survivor.customerId, other.customerId);

      expect(await world.events(other.id)).toEqual([
        expect.objectContaining({
          kind: 'lost',
          actor: 'manager',
          managerId: world.admin.manager.id,
          fromStage: 'lead',
          toStage: 'lost',
          comment: null,
        }),
      ]);
      expect(await world.events(survivor.id)).toEqual([
        expect.objectContaining({
          kind: 'comment',
          actor: 'manager',
          comment: 'Объединены две записи клиента',
        }),
      ]);
    });

    it('recalculates the main lead, the sum and the dates: a paid lead that came over is main', async () => {
      const { survivor, other } = await open('booked', ['booked'], 'lead', ['paid']);
      const paid = other.leadIds[0]!;
      const [offer] = await world.db
        .select({ checkIn: offers.checkIn, price: leads.priceAtRecheck, currency: leads.currency })
        .from(leads)
        .innerJoin(offers, eq(offers.id, leads.offerId))
        .where(eq(leads.id, paid));

      await merge(survivor.customerId, other.customerId);

      expect(await world.row(survivor.id)).toMatchObject({
        amount: offer!.price,
        currency: offer!.currency,
        tripFrom: offer!.checkIn,
      });
    });

    it('leaves a sum a manager wrote', async () => {
      const { survivor, other } = await open('booked', ['booked'], 'lead', ['paid'], {
        detailsByManager: true,
        amount: 5,
        currency: 'USD',
      });

      await merge(survivor.customerId, other.customerId);

      expect(await world.row(survivor.id)).toMatchObject({ amount: 5, currency: 'USD' });
    });

    it('takes the holder of the other customer and the term of payment of the deal that closes, when empty (task 10, item 9)', async () => {
      const { survivor, other } = await open(
        'booked',
        [],
        'booked',
        [],
        { createdAt: new Date(HOUR_AGO.getTime() - 86_400_000) },
        { assignedManagerId: world.manager.manager.id, paymentDueOn: '2026-12-01' },
      );

      await merge(survivor.customerId, other.customerId);

      expect(await world.row(survivor.id)).toMatchObject({ paymentDueOn: '2026-12-01' });
      expect(await world.holderOf(survivor.customerId)).toBe(world.manager.manager.id);
    });

    it('keeps the holder of the customer that stays (task 10, item 9)', async () => {
      const { survivor, other } = await open(
        'booked',
        [],
        'booked',
        [],
        { assignedManagerId: world.admin.manager.id },
        { assignedManagerId: world.manager.manager.id },
      );

      await merge(survivor.customerId, other.customerId);

      expect(await world.holderOf(survivor.customerId)).toBe(world.admin.manager.id);
    });

    it('leaves the deal for the job to read again', async () => {
      const { survivor, other } = await open('booked', [], 'lead', [], { syncedAt: HOUR_AGO });

      await merge(survivor.customerId, other.customerId);

      expect((await world.row(survivor.id)).syncedAt).toBeNull();
    });

    it('refuses to bring the closed deal back', async () => {
      const { survivor, other } = await open('booked', [], 'lead', []);
      await merge(survivor.customerId, other.customerId);

      const response = await world.call('POST', `/deals/${other.id}/reopen`, {
        body: { stage: 'lead' },
      });

      expect(response.statusCode).toBe(409);
      expect(world.codeOf(response)).toBe(DealErrorCode.merged);
    });
  });

  describe('all or nothing', () => {
    it('leaves no trace when a step in the middle fails', async () => {
      const survivor = await onWhatsapp(await world.deal('booked', ['booked']));
      const other = await onInstagram(await world.deal('lead', ['new']));
      await tag(other.customerId, 'метка');
      await note(other.customerId, 'Заметка');
      await world.pool.query(
        `CREATE FUNCTION merge_fails() RETURNS trigger LANGUAGE plpgsql AS
           $$ BEGIN RAISE EXCEPTION 'a failure in the middle'; END $$;
         CREATE TRIGGER merge_fails BEFORE DELETE ON customers
           FOR EACH ROW EXECUTE FUNCTION merge_fails();`,
      );
      try {
        const before = await state();
        const response = await merge(survivor.customerId, other.customerId);
        expect(response.statusCode).toBe(500);
        expect(await state()).toEqual(before);
      } finally {
        await world.pool.query(
          'DROP TRIGGER merge_fails ON customers; DROP FUNCTION merge_fails();',
        );
      }
    });
  });

  describe('a repeat', () => {
    it('changes nothing and says it was done', async () => {
      const { survivor, other } = await pair();
      await merge(survivor.customerId, other.customerId);
      const before = await state();

      const response = await merge(survivor.customerId, other.customerId);

      expect(response.statusCode).toBe(200);
      expect(answerOf(response)).toEqual({ customerId: survivor.customerId, alreadyMerged: true });
      expect(await state()).toEqual(before);
    });

    it('two at once make one merge', async () => {
      const { survivor, other } = await pair();

      const answers = await Promise.all([
        merge(survivor.customerId, other.customerId),
        merge(survivor.customerId, other.customerId),
      ]);

      expect(answers.map((answer) => answer.statusCode)).toEqual([200, 200]);
      expect(answers.map((answer) => answerOf(answer).alreadyMerged).sort()).toEqual([false, true]);
      expect(await world.db.select().from(customerMerges)).toHaveLength(1);
    });

    it('merges that cross, at once: one record each, no orphans, one open deal a customer', async () => {
      const withIdentities = async () => ({
        a: await onWhatsapp(await world.deal('lead', ['new'])),
        b: await onInstagram(await world.deal('booked', ['booked'])),
      });
      const without = async () => {
        const a = await world.deal('lead', ['new']);
        const b = await world.deal('booked', ['booked']);
        await world.db
          .update(conversations)
          .set({ channel: 'instagram' })
          .where(eq(conversations.id, b.conversation.id));
        return { a, b };
      };
      for (const make of [withIdentities, without]) {
        for (let round = 0; round < 4; round += 1) {
          await world.pool.query('TRUNCATE customers, customer_merges, file_removals CASCADE');
          const { a, b } = await make();
          const [c] = await world.db.insert(customers).values({}).returning({ id: customers.id });
          await note(c!.id, 'Заметка');
          const answers = await Promise.all(
            round % 2 === 0
              ? [merge(a.customerId, b.customerId), merge(b.customerId, c!.id)]
              : [merge(a.customerId, b.customerId), merge(b.customerId, a.customerId)],
          );
          const codes = answers.map((answer) => answer.statusCode);
          expect(codes.every((code) => code === 200 || code === 404)).toBe(true);
          expect(codes).toContain(200);
          const left = await world.db.select({ id: customers.id }).from(customers);
          const ids = new Set(left.map((row) => row.id));
          for (const table of [conversations, deals, leads, customerNotes, customerIdentities]) {
            const rows = await world.db.select({ customerId: table.customerId }).from(table);
            for (const row of rows) expect(ids.has(row.customerId)).toBe(true);
          }
          expect(await world.db.select().from(conversations)).toHaveLength(2);
          expect(await world.db.select().from(customerNotes)).toHaveLength(1);
          const open = await world.db
            .select({ customerId: deals.customerId })
            .from(deals)
            .where(isNull(deals.closedAt));
          expect(new Set(open.map((row) => row.customerId)).size).toBe(open.length);
        }
      }
    }, 60_000);

    it('follows the record through a later merge', async () => {
      const { survivor, other } = await pair();
      await merge(survivor.customerId, other.customerId);
      const [last] = await world.db.insert(customers).values({}).returning({ id: customers.id });
      await merge(last!.id, survivor.customerId);

      const response = await merge(survivor.customerId, other.customerId);

      expect(answerOf(response)).toEqual({ customerId: last!.id, alreadyMerged: true });
      const card = await world.call('GET', `/customers/${other.customerId}`);
      expect(CustomerCardSchema.parse(card.json()).customer.id).toBe(last!.id);
    });
  });

  describe('the order of the locks', () => {
    it('does not deadlock with a reply of the AI: its conversation locked, then the customer written', async () => {
      const { survivor, other } = await pair();
      await inOwnTransaction(async (turn) => {
        await turn.query('SELECT 1 FROM conversations WHERE id = $1 FOR UPDATE', [
          other.conversation.id,
        ]);
        const done = merge(survivor.customerId, other.customerId);
        await world.oneQueryWaits();
        await turn.query('UPDATE customers SET language = $1 WHERE id = $2', [
          'ru',
          other.customerId,
        ]);
        await turn.query('COMMIT');
        expect((await done).statusCode).toBe(200);
      });
      expect((await customerRow(survivor.customerId))?.language).toBe('ru');
    });

    it('does not deadlock with the job: its customer held, then a reference to the conversation', async () => {
      const { survivor, other } = await pair();
      await inOwnTransaction(async (job) => {
        await job.query('SELECT 1 FROM customers WHERE id = $1 FOR KEY SHARE', [other.customerId]);
        const done = merge(survivor.customerId, other.customerId);
        await world.oneQueryWaits();
        // What a change of the deal's conversation takes through its foreign key: must not wait.
        await job.query('SELECT 1 FROM conversations WHERE id = $1 FOR KEY SHARE', [
          other.conversation.id,
        ]);
        await job.query('COMMIT');
        expect((await done).statusCode).toBe(200);
      });
    });

    it('holds a message that arrives meanwhile: it lands in the same conversation, of the customer that stayed', async () => {
      // The customer that goes has the number: a message of WhatsApp the allow-list admits.
      const survivor = await onInstagram(await bare());
      const other = await onWhatsapp(await bare());
      await world.db
        .insert(settings)
        .values({ key: 'whatsapp.allowedNumbers', value: [other.externalId] })
        .onConflictDoUpdate({ target: settings.key, set: { value: [other.externalId] } });
      const store = world.app.get(ConversationsStore, { strict: false });
      const externalId = `merge-${randomUUID()}`;
      try {
        await inOwnTransaction(async (turn) => {
          await turn.query('SELECT 1 FROM conversations WHERE id = $1 FOR UPDATE', [
            other.conversation.id,
          ]);
          const done = merge(survivor.customerId, other.customerId);
          await world.oneQueryWaits();
          const stored = store.recordInbound({
            channel: 'whatsapp',
            identities: [{ kind: 'phone', externalId: other.externalId }],
            externalId,
            type: 'text',
            text: 'Привет',
            occurredAt: new Date(),
          });
          await queriesWait(2);
          await turn.query('COMMIT');
          expect((await done).statusCode).toBe(200);
          expect(await stored).toMatchObject({
            customerId: survivor.customerId,
            conversationId: other.conversation.id,
          });
        });
      } finally {
        await world.db.delete(settings).where(eq(settings.key, 'whatsapp.allowedNumbers'));
      }
      expect(await world.db.select({ id: customers.id }).from(customers)).toHaveLength(1);
    });

    it('with an erasure of the customer that goes: one after the other, and nothing is lost', async () => {
      for (let round = 0; round < 6; round += 1) {
        const { survivor, other } = await pair();
        const [merged, erased] = await Promise.all([
          merge(survivor.customerId, other.customerId),
          erase(other.customerId),
        ]);
        // Either the merge came first (the record is gone) or the erasure did (a refusal).
        expect([
          [200, 404],
          [409, 200],
        ]).toContainEqual([merged.statusCode, erased.statusCode]);
      }
    }, 30_000);

    it('with an erasure of the customer that stays: everything moved is erased', async () => {
      for (let round = 0; round < 6; round += 1) {
        const { survivor, other } = await pair();
        await note(other.customerId, 'Заметка');
        const [merged, erased] = await Promise.all([
          merge(survivor.customerId, other.customerId),
          erase(survivor.customerId),
        ]);
        expect(erased.statusCode).toBe(200);
        expect([200, 409]).toContain(merged.statusCode);
        if (merged.statusCode === 200) {
          expect(
            await world.db
              .select()
              .from(customerNotes)
              .where(eq(customerNotes.customerId, survivor.customerId)),
          ).toEqual([]);
          expect(
            await world.db
              .select()
              .from(customerIdentities)
              .where(eq(customerIdentities.customerId, survivor.customerId)),
          ).toEqual([]);
        }
      }
    }, 30_000);

    it('with an erasure of a customer without identities: the erasure first, then the merge', async () => {
      const survivor = await bare();
      const other = await bare();
      await world.db
        .update(conversations)
        .set({ channel: 'instagram' })
        .where(eq(conversations.id, other.conversation.id));
      await inOwnTransaction(async (erasure) => {
        // The order of the erasure: the record, the customer, then the conversations.
        await erasure.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
          `customer:${other.customerId}`,
        ]);
        await erasure.query('SELECT 1 FROM customers WHERE id = $1 FOR UPDATE', [other.customerId]);
        const done = merge(survivor.customerId, other.customerId);
        await world.oneQueryWaits();
        await erasure.query('SELECT 1 FROM conversations WHERE customer_id = $1 FOR UPDATE', [
          other.customerId,
        ]);
        await erasure.query('COMMIT');
        expect((await done).statusCode).toBe(200);
      });
    });

    it('a change of a deal that waited for the merge goes on, on the customer that stayed', async () => {
      const survivor = await onWhatsapp(await bare());
      const other = await onInstagram(await world.deal('lead'));
      await inOwnTransaction(async (mergeLike) => {
        await mergeLike.query('SELECT 1 FROM customers WHERE id = $1 FOR UPDATE', [
          other.customerId,
        ]);
        const change = world.call('PATCH', `/deals/${other.id}`, { body: { stage: 'booked' } });
        await world.oneQueryWaits();
        for (const statement of [
          'UPDATE conversations SET customer_id = $1 WHERE customer_id = $2',
          'UPDATE deals SET customer_id = $1 WHERE customer_id = $2',
        ]) {
          await mergeLike.query(statement, [survivor.customerId, other.customerId]);
        }
        await mergeLike.query('DELETE FROM customers WHERE id = $1', [other.customerId]);
        await mergeLike.query('COMMIT');
        expect((await change).statusCode).toBe(200);
      });
      expect(await world.row(other.id)).toMatchObject({
        customerId: survivor.customerId,
        stage: 'booked',
      });
    });

    it('a new deal that waited for the merge opens on the customer that stayed', async () => {
      const survivor = await onWhatsapp(await bare());
      const other = await onInstagram(await bare());
      await inOwnTransaction(async (mergeLike) => {
        await mergeLike.query('SELECT 1 FROM customers WHERE id = $1 FOR UPDATE', [
          other.customerId,
        ]);
        const opened = world.call('POST', '/deals', {
          body: { conversationId: other.conversation.id },
        });
        await world.oneQueryWaits();
        await mergeLike.query('UPDATE conversations SET customer_id = $1 WHERE customer_id = $2', [
          survivor.customerId,
          other.customerId,
        ]);
        await mergeLike.query('DELETE FROM customers WHERE id = $1', [other.customerId]);
        await mergeLike.query('COMMIT');
        expect((await opened).statusCode).toBe(201);
      });
      expect(await dealsOf(survivor.customerId)).toHaveLength(1);
    });

    it('naming a customer does not hold them while the conversations wait', async () => {
      const { other } = await pair();
      await inOwnTransaction(async (locked) => {
        await locked.query('SELECT 1 FROM conversations WHERE id = $1 FOR UPDATE', [
          other.conversation.id,
        ]);
        const named = world.call('PUT', `/customers/${other.customerId}/name`, {
          body: { name: 'Айгуль' },
        });
        await world.oneQueryWaits();
        expect((await customerRow(other.customerId))?.manualName).toBe('Айгуль');
        await locked.query('COMMIT');
        expect((await named).statusCode).toBe(200);
      });
    });
  });

  describe('after the merge, the work goes on', () => {
    it('a reply finds the identities of its conversation under the customer that stayed', async () => {
      const { survivor, other } = await pair();
      await merge(survivor.customerId, other.customerId);

      // What outgoing-messages.ts and message-sender.ts read under the lock of the conversation.
      const [conversation] = await world.db
        .select({ customerId: conversations.customerId, channel: conversations.channel })
        .from(conversations)
        .where(eq(conversations.id, other.conversation.id));
      const identities = await world.db
        .select()
        .from(customerIdentities)
        .where(eq(customerIdentities.customerId, conversation!.customerId));
      expect(
        identities
          .filter((row) => row.channel === conversation!.channel)
          .map((row) => row.externalId),
      ).toEqual([other.externalId]);
    });

    it('the job moves the deal to the conversation the customer wrote to last', async () => {
      const survivor = await onWhatsapp(await world.deal('new_contact'));
      const other = await onInstagram(await bare());
      await world.db
        .update(conversations)
        .set({ lastCustomerMessageAt: new Date() })
        .where(eq(conversations.id, other.conversation.id));

      await merge(survivor.customerId, other.customerId);
      const outcome = await sweep.run();

      expect(outcome.failed).toBe(0);
      expect((await world.row(survivor.id)).conversationId).toBe(other.conversation.id);
    });

    it('the job links a lead that had no deal to the deal that stayed', async () => {
      const survivor = await onWhatsapp(await world.deal('lead'));
      const other = await onInstagram(await world.deal('lead', ['new']));
      const leadId = other.leadIds[0]!;
      await world.db.update(leads).set({ dealId: null }).where(eq(leads.id, leadId));
      await world.db.delete(deals).where(eq(deals.id, other.id));

      await merge(survivor.customerId, other.customerId);
      await sweep.run();

      expect(await world.lead(leadId)).toMatchObject({
        dealId: survivor.id,
        customerId: survivor.customerId,
      });
    });

    it('the job runs clean after a merge', async () => {
      const { survivor, other } = await pair();
      await merge(survivor.customerId, other.customerId);
      expect((await sweep.run()).failed).toBe(0);
    });
  });

  describe('the preview', () => {
    const preview = async (id: string, otherId: string) => {
      const response = await asAdmin(`/customers/${id}/merge-preview?otherId=${otherId}`);
      expect(response.statusCode).toBe(200);
      return CustomerMergePreviewSchema.parse(response.json());
    };

    it('says what will move, which deal stays, and changes nothing', async () => {
      const survivor = await onWhatsapp(await world.deal('booked', ['booked']));
      const other = await onInstagram(await world.deal('lead', ['new', 'in_progress']));
      await note(other.customerId, 'Заметка');
      await tag(other.customerId, 'метка');
      await tag(survivor.customerId, 'метка', 'своя');
      const before = await state();

      const answer = await preview(survivor.customerId, other.customerId);

      expect(answer).toMatchObject({
        refusal: null,
        tagsAfter: 2,
        openDeals: {
          keptId: survivor.id,
          keptStage: 'booked',
          closedId: other.id,
          closedStage: 'lead',
        },
        survivor: { channels: ['whatsapp'], leads: 1, deals: 1 },
        other: { channels: ['instagram'], conversations: 1, leads: 2, deals: 1, notes: 1, tags: 1 },
      });
      expect(await state()).toEqual(before);
    });

    it('says why not', async () => {
      const first = await onWhatsapp(await bare());
      const second = await onWhatsapp(await bare());
      expect((await preview(first.customerId, second.customerId)).refusal).toBe('channel');
    });

    it('answers 404 for a customer not there', async () => {
      const { survivor } = await pair();
      const response = await asAdmin(
        `/customers/${survivor.customerId}/merge-preview?otherId=${SOME_ID}`,
      );
      expect(response.statusCode).toBe(404);
    });
  });

  describe('the search of the other customer', () => {
    const candidates = async (id: string, q: string) => {
      const response = await asAdmin(
        `/customers/${id}/merge-candidates?q=${encodeURIComponent(q)}`,
      );
      expect(response.statusCode).toBe(200);
      return CustomerMergeCandidatesSchema.parse(response.json()).items;
    };

    it('finds by a name and by a number, with the channels, never the customer itself', async () => {
      const { survivor, other } = await pair();
      await world.db
        .update(customers)
        .set({ name: 'Айгуль' })
        .where(inArray(customers.id, [survivor.customerId, other.customerId]));

      expect(await candidates(survivor.customerId, 'Айгу')).toEqual([
        expect.objectContaining({
          customer: expect.objectContaining({ id: other.customerId }) as unknown,
          channels: ['instagram'],
        }),
      ]);
      expect(await candidates(other.customerId, survivor.externalId.slice(-6))).toEqual([
        expect.objectContaining({
          customer: expect.objectContaining({ id: survivor.customerId }) as unknown,
        }),
      ]);
    });

    it('does not offer an erased customer', async () => {
      const { survivor, other } = await pair();
      await world.db
        .update(customers)
        .set({ name: 'Бермет' })
        .where(eq(customers.id, other.customerId));
      await erase(other.customerId);
      await world.db
        .update(customers)
        .set({ name: 'Бермет' })
        .where(eq(customers.id, other.customerId));

      expect(await candidates(survivor.customerId, 'Бермет')).toEqual([]);
    });

    it('takes %, _ and a backslash as themselves', async () => {
      const { survivor, other } = await pair();
      await world.db
        .update(customers)
        .set({ name: 'Иван' })
        .where(eq(customers.id, other.customerId));
      expect(await candidates(survivor.customerId, '%%')).toEqual([]);
    });

    it('refuses a search of one character', async () => {
      const { survivor } = await pair();
      const response = await asAdmin(`/customers/${survivor.customerId}/merge-candidates?q=я`);
      expect(response.statusCode).toBe(400);
    });
  });
});
