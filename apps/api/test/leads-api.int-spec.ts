import { randomBytes, randomUUID } from 'node:crypto';
import {
  ApiErrorSchema,
  LEADS_PAGE_SIZE,
  LeadDetailsSchema,
  LeadsResponseSchema,
} from '@amin/contracts';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '../src/db/client.js';
import { DATABASE } from '../src/db/database.module.js';
import { leadEvents, leads, suppliers } from '../src/db/schema.js';
import { signIn, type SignedInManager } from './support/auth.js';
import { createTestApp } from './support/create-test-app.js';
import { LeadFixtures } from './support/lead-fixtures.js';

const runId = randomBytes(3).toString('hex');
/** Later than anything other files store: this file's leads head the queue. */
const FUTURE = Date.parse('2099-01-01T00:00:00Z');
const MINUTE = 60_000;

/** `GET /api/leads`, `GET /api/leads/:id`, `PATCH /api/leads/:id` (stage 4, part 3). */
describe('the leads of the admin panel', () => {
  let app: NestFastifyApplication;
  let db: Db;
  let fixtures: LeadFixtures;
  let kompasId: string;
  let manager: SignedInManager;

  const call = (
    method: 'GET' | 'PATCH',
    url: string,
    options: { as?: SignedInManager | null; body?: unknown } = {},
  ) =>
    app.inject({
      method,
      url: `/api${url}`,
      headers: options.as === null ? {} : { cookie: (options.as ?? manager).cookie },
      ...(options.body === undefined ? {} : { payload: options.body as object }),
    });
  /** `count` leads of one conversation, the newest first in the queue, from `at` back. */
  const newLeads = async (count: number, at = FUTURE) => {
    const conversation = await fixtures.conversation({ phone: '996555123456' });
    const offerIds = await fixtures.offers(kompasId, count);
    const ids: string[] = [];
    for (const [index, offerId] of offerIds.entries()) {
      ids.push(
        await fixtures.lead(conversation, offerId, {
          createdAt: new Date(at - index * MINUTE),
          customerName: `Клиент ${index + 1}`,
        }),
      );
    }
    return { conversation, ids };
  };

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get<Db>(DATABASE);
    fixtures = new LeadFixtures(db, `test-leads-api-${runId}-`);
    const [kompas] = await db.select().from(suppliers).where(eq(suppliers.code, 'kompas'));
    kompasId = kompas!.id;
    manager = await signIn(app, { role: 'manager' });
  });

  afterEach(async () => {
    await fixtures.clear();
  });

  afterAll(async () => {
    await app.close();
  });

  it('needs a session', async () => {
    expect((await call('GET', '/leads', { as: null })).statusCode).toBe(401);
    expect((await call('GET', `/leads/${randomUUID()}`, { as: null })).statusCode).toBe(401);
  });

  it('gives every manager the queue, newest first, page by page, all or of one status', async () => {
    const { ids } = await newLeads(LEADS_PAGE_SIZE + 2);
    await db.update(leads).set({ status: 'booked' }).where(eq(leads.id, ids[1]!));

    const first = LeadsResponseSchema.parse((await call('GET', '/leads')).json());
    const second = LeadsResponseSchema.parse(
      (await call('GET', `/leads?before=${first.nextBefore}`)).json(),
    );
    const booked = LeadsResponseSchema.parse((await call('GET', '/leads?status=booked')).json());

    expect(first.leads.map((lead) => lead.id)).toEqual(ids.slice(0, LEADS_PAGE_SIZE));
    expect(second.leads.map((lead) => lead.id).slice(0, 2)).toEqual(ids.slice(LEADS_PAGE_SIZE));
    expect(booked.leads[0]).toMatchObject({ id: ids[1], status: 'booked' });
    expect(booked.leads.every((lead) => lead.status === 'booked')).toBe(true);
    expect(first.leads[0]).toMatchObject({
      source: 'ai',
      status: 'new',
      customerName: 'Клиент 1',
      phone: '996555123456',
      hotel: 'Hotel 1',
      resort: 'Кемер',
      checkIn: '2026-11-03',
      nights: 7,
      priceAtSearch: 1_000,
      priceAtRecheck: 1_000,
      recheckStatus: 'same',
      currency: 'USD',
      assignedManager: null,
    });
    expect((await call('GET', '/leads?status=lost')).statusCode).toBe(400);
  });

  it("finds the leads by a part of the customer's name or of the hotel", async () => {
    const { ids } = await newLeads(3);
    await db
      .update(leads)
      .set({ customerName: `Айгуль ${runId}` })
      .where(eq(leads.id, ids[1]!));
    const found = async (q: string) =>
      LeadsResponseSchema.parse(
        (await call('GET', `/leads?q=${encodeURIComponent(q)}`)).json(),
      ).leads.map((lead) => lead.id);

    expect(await found(`айгуль ${runId}`)).toEqual([ids[1]]);
    // The hotels of this file's offers are «Hotel 1», «Hotel 2», …: a part of one is found.
    expect(await found('Hotel')).toEqual(expect.arrayContaining(ids));
    expect(await found(`%${runId}`)).toEqual([]);
  });

  it('shows the card of a lead with its offer and its history', async () => {
    const { conversation, ids } = await newLeads(1);
    await db.insert(leadEvents).values({ leadId: ids[0]!, toStatus: 'new' });

    const res = await call('GET', `/leads/${ids[0]!.toUpperCase()}`);

    expect(res.statusCode).toBe(200);
    const card = LeadDetailsSchema.parse(res.json());
    expect(card).toMatchObject({
      id: ids[0],
      conversationId: conversation.id,
      offer: { hotel: 'Hotel 1', supplier: 'kompas', price: 1_000, currency: 'USD' },
      supplierBookingRef: null,
      commissionAmount: null,
      note: null,
      events: [{ manager: null, fromStatus: null, toStatus: 'new', comment: null }],
    });
    expect(JSON.stringify(card)).not.toMatch(/"(raw|request|externalOfferId)"/);
    expect((await call('GET', `/leads/${randomUUID()}`)).statusCode).toBe(404);
    expect((await call('GET', '/leads/not-a-lead')).statusCode).toBe(400);
  });

  it("changes a lead, writes the status and the comment in its history, and makes it the manager's", async () => {
    const { ids } = await newLeads(1);
    const id = ids[0]!;
    const other = await signIn(app, { role: 'admin' });

    const booked = await call('PATCH', `/leads/${id}`, {
      body: { status: 'booked', comment: ' Забронировал у Kompas ', supplierBookingRef: 'K-123' },
    });
    const commented = await call('PATCH', `/leads/${id}`, {
      as: other,
      body: { comment: 'Клиент оплатит завтра', commissionAmount: 120.5 },
    });
    const same = await call('PATCH', `/leads/${id}`, { body: { status: 'booked' } });

    expect(booked.statusCode).toBe(200);
    expect(LeadDetailsSchema.parse(booked.json())).toMatchObject({
      status: 'booked',
      supplierBookingRef: 'K-123',
      assignedManager: { id: manager.manager.id },
    });
    const card = LeadDetailsSchema.parse(same.json());
    expect(card).toMatchObject({
      status: 'booked',
      commissionAmount: 120.5,
      assignedManager: { id: manager.manager.id },
    });
    expect(commented.statusCode).toBe(200);
    expect(
      card.events.map((event) => [
        event.manager?.id,
        event.fromStatus,
        event.toStatus,
        event.comment,
      ]),
    ).toEqual([
      [manager.manager.id, 'new', 'booked', 'Забронировал у Kompas'],
      // The booking number and the commission leave their trace too (stage 4, part 5).
      [manager.manager.id, 'booked', 'booked', 'Номер у поставщика: не задан → K-123'],
      [other.manager.id, 'booked', 'booked', 'Клиент оплатит завтра'],
      [other.manager.id, 'booked', 'booked', 'Комиссия: не задана → 120,5'],
    ]);
  });

  it('writes a comment alone in the history of a lead somebody holds', async () => {
    const { ids } = await newLeads(1);
    const id = ids[0]!;
    await call('PATCH', `/leads/${id}`, { body: { status: 'in_progress' } });

    const commented = await call('PATCH', `/leads/${id}`, {
      body: { comment: 'Позвонил клиенту' },
    });

    expect(commented.statusCode).toBe(200);
    expect(
      LeadDetailsSchema.parse(commented.json()).events.map((event) => [
        event.fromStatus,
        event.toStatus,
        event.comment,
      ]),
    ).toEqual([
      ['new', 'in_progress', null],
      ['in_progress', 'in_progress', 'Позвонил клиенту'],
    ]);
  });

  it('writes every change of the commission, the booking number and the note in the history, and nothing for the same values', async () => {
    const { ids } = await newLeads(1);
    const id = ids[0]!;

    await call('PATCH', `/leads/${id}`, { body: { commissionAmount: 100, note: 'Перезвонить' } });
    await call('PATCH', `/leads/${id}`, {
      body: { commissionAmount: 99.99, supplierBookingRef: 'K-1', note: 'Перезвонить вечером' },
    });
    await call('PATCH', `/leads/${id}`, {
      body: { commissionAmount: 99.99, supplierBookingRef: 'K-1' },
    });
    const last = await call('PATCH', `/leads/${id}`, {
      body: { commissionAmount: null, supplierBookingRef: null, note: null },
    });

    expect(last.statusCode).toBe(200);
    expect(
      LeadDetailsSchema.parse(last.json()).events.map((event) => [
        event.manager?.id,
        event.fromStatus,
        event.toStatus,
        event.comment,
      ]),
    ).toEqual([
      [manager.manager.id, 'new', 'new', 'Комиссия: не задана → 100\nЗаметка добавлена'],
      [
        manager.manager.id,
        'new',
        'new',
        'Комиссия: 100 → 99,99\nНомер у поставщика: не задан → K-1\nЗаметка изменена',
      ],
      [
        manager.manager.id,
        'new',
        'new',
        'Комиссия: 99,99 → не задана\nНомер у поставщика: K-1 → не задан\nЗаметка удалена',
      ],
    ]);
  });

  it('refuses an empty or unknown change, and a lead that is not there', async () => {
    const { ids } = await newLeads(1);

    const empty = await call('PATCH', `/leads/${ids[0]}`, { body: {} });
    const unknown = await call('PATCH', `/leads/${ids[0]}`, { body: { phone: '996700000000' } });
    const missing = await call('PATCH', `/leads/${randomUUID()}`, { body: { status: 'paid' } });

    expect(empty.statusCode).toBe(400);
    expect(ApiErrorSchema.parse(empty.json()).code).toBe('VALIDATION_FAILED');
    expect(unknown.statusCode).toBe(400);
    expect(missing.statusCode).toBe(404);
    expect((await db.select().from(leads).where(eq(leads.id, ids[0]!)))[0]!.phone).toBe(
      '996555123456',
    );
  });
});
