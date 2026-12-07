import { randomUUID } from 'node:crypto';
import { DealCardSchema, DealErrorCode, DealNoteViewSchema } from '@amin/contracts';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { conversations, customerNotes, customers, deals, managers } from '../src/db/schema.js';
import { DealWorld, HOUR_AGO } from './support/deal-world.js';

const ID = '01923d4e-0000-7000-8000-000000000000';

/** The writing of a deal over HTTP (stage 8, part 4); what a lead does to it is in the next file. */
describe('the changes of a deal', () => {
  let world: DealWorld;

  beforeAll(async () => {
    world = await DealWorld.create(inject('adminUrl'));
  }, 60_000);

  afterAll(async () => {
    await world.close();
  });

  const managerId = () => world.manager.manager.id;
  const eraseCustomer = async (customerId: string) => {
    await world.db
      .update(customers)
      .set({ erasedAt: new Date() })
      .where(eq(customers.id, customerId));
  };

  it('needs a session on every route', async () => {
    for (const [method, url] of [
      ['POST', '/deals'],
      ['PATCH', `/deals/${ID}`],
      ['POST', `/deals/${ID}/lose`],
      ['POST', `/deals/${ID}/reopen`],
      ['POST', `/deals/${ID}/notes`],
      ['DELETE', `/notes/${ID}`],
    ] as const) {
      expect((await world.call(method, url, { as: null })).statusCode).toBe(401);
    }
  });

  it('serves both roles', async () => {
    const deal = await world.deal('lead');
    for (const as of [world.manager, world.admin]) {
      const response = await world.call('PATCH', `/deals/${deal.id}`, {
        as,
        body: { comment: 'Звонил' },
      });
      expect(response.statusCode).toBe(200);
      DealCardSchema.parse(response.json());
    }
  });

  it('refuses a malformed request with 400, and never fails on it', async () => {
    const deal = await world.deal('lead');
    expect(
      (await world.call('PATCH', '/deals/not-a-uuid', { body: { comment: 'x' } })).statusCode,
    ).toBe(400);
    for (const body of [
      {},
      { stage: 'lost' },
      { other: 1 },
      { tripFrom: '4708-01-01' },
      { paymentDueOn: '1999-12-31' },
      { amount: 1 },
      { destination: 'a\0' },
      { assignedManagerId: 'x' },
    ]) {
      expect((await world.call('PATCH', `/deals/${deal.id}`, { body })).statusCode).toBe(400);
    }
    expect((await world.call('POST', '/deals', { body: {} })).statusCode).toBe(400);
    expect(
      (await world.call('POST', `/deals/${deal.id}/lose`, { body: { reason: 'other' } }))
        .statusCode,
    ).toBe(400);
    expect(
      (await world.call('POST', `/deals/${deal.id}/lose`, { body: { reason: 'customer_erased' } }))
        .statusCode,
    ).toBe(400);
    expect(
      (await world.call('POST', `/deals/${deal.id}/reopen`, { body: { stage: 'returned' } }))
        .statusCode,
    ).toBe(400);
    expect((await world.call('POST', `/deals/${deal.id}/notes`, { body: {} })).statusCode).toBe(
      400,
    );
  });

  it('answers 404 for a deal that does not exist', async () => {
    const missing = randomUUID();
    for (const [method, url, body] of [
      ['PATCH', `/deals/${missing}`, { comment: 'x' }],
      ['POST', `/deals/${missing}/lose`, { reason: 'silent' }],
      ['POST', `/deals/${missing}/reopen`, { stage: 'lead' }],
      ['POST', `/deals/${missing}/notes`, { text: 'x' }],
    ] as const) {
      const response = await world.call(method, url, { body });
      expect(response.statusCode).toBe(404);
      expect(world.codeOf(response)).toBe(DealErrorCode.notFound);
    }
  });

  describe('a new deal by hand', () => {
    it('opens on the conversation, the manager its holder, and leaves the stage to the facts', async () => {
      const conversation = await world.fixtures.conversation({ phone: '996555000001' });
      const before = Date.now();

      const response = await world.call('POST', '/deals', {
        body: { conversationId: conversation.id },
      });

      expect(response.statusCode).toBe(201);
      const card = DealCardSchema.parse(response.json());
      expect(card).toMatchObject({
        conversationId: conversation.id,
        stage: 'new_contact',
        stageSource: 'auto',
        assignedManager: { id: managerId() },
        previousDealId: null,
      });
      const row = await world.row(card.id);
      expect(row.factsSince.getTime()).toBeGreaterThanOrEqual(before - 1_000);
      expect(await world.events(card.id)).toMatchObject([
        { kind: 'created', actor: 'manager', managerId: managerId(), toStage: 'new_contact' },
      ]);
    });

    it('refuses a second open deal of the customer: 409', async () => {
      const deal = await world.deal('lead');
      const response = await world.call('POST', '/deals', {
        body: { conversationId: deal.conversation.id },
      });
      expect(response.statusCode).toBe(409);
      expect(world.codeOf(response)).toBe(DealErrorCode.openExists);
    });

    it('opens one deal out of two requests at once', async () => {
      const conversation = await world.fixtures.conversation({});
      const answers = await Promise.all(
        [0, 1].map(() =>
          world.call('POST', '/deals', { body: { conversationId: conversation.id } }),
        ),
      );
      expect(answers.map((answer) => answer.statusCode).sort()).toEqual([201, 409]);
    });

    it('remembers the deal before it', async () => {
      const closed = await world.deal('lost');
      const response = await world.call('POST', '/deals', {
        body: { conversationId: closed.conversation.id },
      });
      expect(DealCardSchema.parse(response.json()).previousDealId).toBe(closed.id);
    });

    it('answers 404 for no conversation and 409 for an erased customer', async () => {
      const missing = await world.call('POST', '/deals', {
        body: { conversationId: randomUUID() },
      });
      expect(missing.statusCode).toBe(404);
      expect(world.codeOf(missing)).toBe(DealErrorCode.conversationNotFound);

      const conversation = await world.fixtures.conversation({});
      await eraseCustomer(conversation.customerId);
      const erased = await world.call('POST', '/deals', {
        body: { conversationId: conversation.id },
      });
      expect(erased.statusCode).toBe(409);
      expect(world.codeOf(erased)).toBe(DealErrorCode.customerErased);
    });

    it('names Instagram the source of a customer of Instagram, when none is set', async () => {
      const conversation = await world.fixtures.conversation({});
      await world.db
        .update(conversations)
        .set({ channel: 'instagram' })
        .where(eq(conversations.id, conversation.id));
      await world.call('POST', '/deals', { body: { conversationId: conversation.id } });
      const [customer] = await world.db
        .select()
        .from(customers)
        .where(eq(customers.id, conversation.customerId));
      expect(customer?.source).toBe('instagram');
    });
  });

  describe('a stage a manager sets', () => {
    it.each([
      ['lead', 'booked', 'in_progress'],
      ['lead', 'paid', 'in_progress'],
      ['lead', 'new', 'new'],
      ['lead', 'in_progress', 'in_progress'],
      ['booked', 'new', 'booked'],
      ['booked', 'paid', 'booked'],
      ['paid', 'booked', 'paid'],
      ['in_trip', 'new', 'paid'],
      ['returned', 'in_progress', 'paid'],
      ['new_contact', 'paid', 'paid'],
      ['discovery', 'booked', 'booked'],
      ['offers_shown', 'new', 'new'],
      ['tour_chosen', 'new', 'new'],
    ] as const)('%s over a lead %s leaves it %s', async (stage, status, expected) => {
      const deal = await world.deal(stage === 'lead' ? 'tour_chosen' : 'lead', [status]);
      const response = await world.call('PATCH', `/deals/${deal.id}`, { body: { stage } });
      expect(response.statusCode).toBe(200);
      expect((await world.lead(deal.leadIds[0]!)).status).toBe(expected);
      const history = await world.leadEvents(deal.leadIds[0]!);
      expect(history).toHaveLength(status === expected ? 0 : 1);
      if (status !== expected) {
        expect(history[0]).toMatchObject({
          fromStatus: status,
          toStatus: expected,
          managerId: managerId(),
        });
      }
    });

    it('takes the stage from the job, and gives the deal to the manager', async () => {
      const deal = await world.deal('lead');
      await world.call('PATCH', `/deals/${deal.id}`, {
        body: { stage: 'booked', comment: 'Бронь в кабинете' },
      });
      const row = await world.row(deal.id);
      expect(row).toMatchObject({
        stage: 'booked',
        stageSource: 'manager',
        assignedManagerId: managerId(),
      });
      expect(row.factsSince.getTime()).toBeGreaterThan(HOUR_AGO.getTime());
      expect(row.stageChangedAt.getTime()).toBeGreaterThan(HOUR_AGO.getTime());
      expect(row.touchedAt.getTime()).toBeGreaterThan(HOUR_AGO.getTime());
      expect(await world.events(deal.id)).toMatchObject([
        {
          kind: 'stage',
          actor: 'manager',
          managerId: managerId(),
          fromStage: 'lead',
          toStage: 'booked',
          comment: 'Бронь в кабинете',
        },
        { kind: 'assigned', actor: 'manager', managerId: managerId() },
      ]);
    });

    it('closes the deal on `returned`', async () => {
      const deal = await world.deal('in_trip');
      await world.call('PATCH', `/deals/${deal.id}`, { body: { stage: 'returned' } });
      const row = await world.row(deal.id);
      expect(row.stage).toBe('returned');
      expect(row.closedAt).not.toBeNull();
    });

    it('does nothing for the stage already there', async () => {
      const deal = await world.deal('lead');
      await world.call('PATCH', `/deals/${deal.id}`, { body: { stage: 'lead' } });
      expect(await world.row(deal.id)).toMatchObject({
        stageSource: 'auto',
        touchedAt: HOUR_AGO,
        assignedManagerId: null,
      });
      expect(await world.events(deal.id)).toEqual([]);
    });

    it('refuses to move a closed deal: 409', async () => {
      const deal = await world.deal('returned');
      const response = await world.call('PATCH', `/deals/${deal.id}`, { body: { stage: 'lead' } });
      expect(response.statusCode).toBe(409);
      expect(world.codeOf(response)).toBe(DealErrorCode.closed);
    });

    it('still lets a closed deal be corrected', async () => {
      const deal = await world.deal('returned');
      const response = await world.call('PATCH', `/deals/${deal.id}`, {
        body: { amount: 5_000, currency: 'USD' },
      });
      expect(response.statusCode).toBe(200);
      expect(await world.row(deal.id)).toMatchObject({
        amount: 5_000,
        currency: 'USD',
        detailsByManager: true,
      });
    });

    it('recounts the sum and the dates when the main lead changes', async () => {
      const deal = await world.deal('paid', ['paid', 'paid'], { amount: 1_100, currency: 'USD' });
      await world.call('PATCH', `/deals/${deal.id}`, { body: { stage: 'lead' } });
      expect(await world.lead(deal.leadIds[1]!)).toMatchObject({ status: 'in_progress' });
      expect(await world.row(deal.id)).toMatchObject({
        amount: 1_000,
        currency: 'USD',
        tripFrom: '2026-11-03',
        tripTo: '2026-11-10',
        detailsByManager: false,
      });
    });
  });

  describe('the fields of a deal', () => {
    it('writes the place, the dates and the sum, and takes them from the job', async () => {
      const deal = await world.deal('lead');
      await world.call('PATCH', `/deals/${deal.id}`, {
        body: {
          destination: 'Кемер',
          tripFrom: '2027-02-01',
          tripTo: '2027-02-08',
          amount: 2_500.5,
          currency: 'EUR',
        },
      });
      expect(await world.row(deal.id)).toMatchObject({
        destination: 'Кемер',
        tripFrom: '2027-02-01',
        tripTo: '2027-02-08',
        amount: 2_500.5,
        currency: 'EUR',
        detailsByManager: true,
      });
      expect(await world.events(deal.id)).toMatchObject([
        { kind: 'details', actor: 'manager', managerId: managerId() },
      ]);
    });

    it('writes when payment is due without taking the details from the job', async () => {
      const deal = await world.deal('booked');
      await world.call('PATCH', `/deals/${deal.id}`, { body: { paymentDueOn: '2027-01-15' } });
      expect(await world.row(deal.id)).toMatchObject({
        paymentDueOn: '2027-01-15',
        detailsByManager: false,
      });
      expect(await world.events(deal.id)).toMatchObject([{ kind: 'details' }]);
    });

    it('clears a field with null', async () => {
      const deal = await world.deal('lead', [], {
        destination: 'Кемер',
        amount: 10,
        currency: 'USD',
      });
      await world.call('PATCH', `/deals/${deal.id}`, {
        body: { destination: null, amount: null, currency: null },
      });
      expect(await world.row(deal.id)).toMatchObject({
        destination: null,
        amount: null,
        currency: null,
      });
    });

    it('checks the order of the dates against the one the deal has', async () => {
      const deal = await world.deal('lead', [], { tripFrom: '2027-03-10' });
      const response = await world.call('PATCH', `/deals/${deal.id}`, {
        body: { tripTo: '2027-03-01' },
      });
      expect(response.statusCode).toBe(400);
      expect(world.codeOf(response)).toBe(DealErrorCode.datesInverted);
    });

    it('changes nothing and writes no history when all is as given', async () => {
      const deal = await world.deal('lead', [], { destination: 'Кемер' });
      const response = await world.call('PATCH', `/deals/${deal.id}`, {
        body: { destination: 'Кемер' },
      });
      expect(response.statusCode).toBe(200);
      expect(await world.row(deal.id)).toMatchObject({
        detailsByManager: false,
        touchedAt: HOUR_AGO,
      });
      expect(await world.events(deal.id)).toEqual([]);
    });

    it('writes a comment alone in the history', async () => {
      const deal = await world.deal('lead');
      await world.call('PATCH', `/deals/${deal.id}`, { body: { comment: 'Перезвонить' } });
      expect(await world.events(deal.id)).toMatchObject([
        { kind: 'comment', comment: 'Перезвонить' },
      ]);
      expect((await world.row(deal.id)).touchedAt.getTime()).toBeGreaterThan(HOUR_AGO.getTime());
    });
  });

  describe('the holder of a deal', () => {
    it('gives the deal, and the main lead if nobody holds it', async () => {
      const deal = await world.deal('lead', ['new']);
      await world.call('PATCH', `/deals/${deal.id}`, {
        as: world.admin,
        body: { assignedManagerId: managerId() },
      });
      expect(await world.row(deal.id)).toMatchObject({ assignedManagerId: managerId() });
      expect(await world.lead(deal.leadIds[0]!)).toMatchObject({ assignedManagerId: managerId() });
      expect(await world.events(deal.id)).toMatchObject([
        { kind: 'assigned', actor: 'manager', managerId: managerId() },
      ]);
    });

    it('leaves a lead somebody holds', async () => {
      const deal = await world.deal('lead', ['new']);
      await world.db.update(deals).set({ assignedManagerId: null }).where(eq(deals.id, deal.id));
      await world.call('PATCH', `/deals/${deal.id}`, {
        body: { assignedManagerId: world.admin.manager.id },
      });
      const leadId = deal.leadIds[0]!;
      await world.call('PATCH', `/deals/${deal.id}`, {
        as: world.admin,
        body: { assignedManagerId: managerId() },
      });
      expect(await world.lead(leadId)).toMatchObject({ assignedManagerId: world.admin.manager.id });
    });

    it('takes the deal off a manager', async () => {
      const deal = await world.deal('lead', [], { assignedManagerId: managerId() });
      await world.call('PATCH', `/deals/${deal.id}`, { body: { assignedManagerId: null } });
      expect(await world.row(deal.id)).toMatchObject({ assignedManagerId: null });
      expect(await world.events(deal.id)).toMatchObject([
        { kind: 'assigned', actor: 'manager', managerId: null },
      ]);
    });

    it('does not take a holder given with the stage for another', async () => {
      const deal = await world.deal('lead', ['new']);
      await world.call('PATCH', `/deals/${deal.id}`, {
        body: { stage: 'booked', assignedManagerId: world.admin.manager.id },
      });
      expect(await world.row(deal.id)).toMatchObject({ assignedManagerId: world.admin.manager.id });
      expect(await world.lead(deal.leadIds[0]!)).toMatchObject({
        assignedManagerId: world.admin.manager.id,
      });
    });

    it('refuses a manager who does not exist or is not active: 400', async () => {
      const deal = await world.deal('lead');
      const unknown = await world.call('PATCH', `/deals/${deal.id}`, {
        body: { assignedManagerId: randomUUID() },
      });
      expect(unknown.statusCode).toBe(400);
      expect(world.codeOf(unknown)).toBe(DealErrorCode.managerUnknown);

      const [gone] = await world.db
        .insert(managers)
        .values({
          username: `gone-${randomUUID().slice(0, 13)}`,
          name: 'Ушёл',
          passwordHash: 'x',
          role: 'manager',
          active: false,
        })
        .returning({ id: managers.id });
      const inactive = await world.call('PATCH', `/deals/${deal.id}`, {
        body: { assignedManagerId: gone!.id },
      });
      expect(inactive.statusCode).toBe(400);
    });
  });

  describe('a deal lost', () => {
    it('closes with the reason, cancels the living leads, keeps the paid ones out of it', async () => {
      const deal = await world.deal('lead', ['paid', 'booked', 'in_progress', 'new', 'cancelled']);

      const response = await world.call('POST', `/deals/${deal.id}/lose`, {
        body: { reason: 'other', comment: 'Передумал', confirmPaid: true },
      });

      expect(response.statusCode).toBe(200);
      expect(DealCardSchema.parse(response.json())).toMatchObject({
        stage: 'lost',
        lostReason: 'other',
        lostComment: 'Передумал',
        lostFromStage: 'lead',
      });
      const statuses = await Promise.all(
        deal.leadIds.map(async (id) => (await world.lead(id)).status),
      );
      expect(statuses).toEqual(['paid', 'cancelled', 'cancelled', 'cancelled', 'cancelled']);
      const row = await world.row(deal.id);
      expect(row).toMatchObject({
        stage: 'lost',
        stageSource: 'manager',
        assignedManagerId: managerId(),
      });
      expect(row.closedAt).not.toBeNull();
      const events = await world.events(deal.id);
      expect(events).toMatchObject([
        {
          kind: 'lost',
          actor: 'manager',
          fromStage: 'lead',
          toStage: 'lost',
          comment: 'Передумал',
        },
        { kind: 'assigned' },
      ]);
      expect(await world.leadEvents(deal.leadIds[1]!)).toMatchObject([
        { fromStatus: 'booked', toStatus: 'cancelled', managerId: managerId() },
      ]);
    });

    it('needs confirmPaid when the deal has money on it', async () => {
      for (const [stage, statuses] of [
        ['lead', ['paid']],
        ['paid', []],
        ['in_trip', []],
      ] as const) {
        const deal = await world.deal(stage, statuses);
        const refused = await world.call('POST', `/deals/${deal.id}/lose`, {
          body: { reason: 'silent' },
        });
        expect(refused.statusCode).toBe(409);
        expect(world.codeOf(refused)).toBe(DealErrorCode.paidConfirmRequired);
        expect((await world.row(deal.id)).stage).toBe(stage);

        const confirmed = await world.call('POST', `/deals/${deal.id}/lose`, {
          body: { reason: 'silent', confirmPaid: true },
        });
        expect(confirmed.statusCode).toBe(200);
      }
    });

    it('needs no confirmation when no money is on the deal', async () => {
      const deal = await world.deal('booked', ['booked']);
      expect(
        (await world.call('POST', `/deals/${deal.id}/lose`, { body: { reason: 'expensive' } }))
          .statusCode,
      ).toBe(200);
      expect((await world.lead(deal.leadIds[0]!)).status).toBe('cancelled');
    });

    it('refuses a closed deal: 409', async () => {
      const deal = await world.deal('lost');
      const response = await world.call('POST', `/deals/${deal.id}/lose`, {
        body: { reason: 'silent' },
      });
      expect(response.statusCode).toBe(409);
      expect(world.codeOf(response)).toBe(DealErrorCode.closed);
    });
  });

  describe('a closed deal back in work', () => {
    it('returns at the stage given, clean of its loss', async () => {
      const deal = await world.deal('lost', [], { lostComment: 'Передумал' });
      const response = await world.call('POST', `/deals/${deal.id}/reopen`, {
        body: { stage: 'discovery' },
      });
      expect(response.statusCode).toBe(200);
      const row = await world.row(deal.id);
      expect(row).toMatchObject({
        stage: 'discovery',
        stageSource: 'manager',
        lostReason: null,
        lostComment: null,
        lostFromStage: null,
        closedAt: null,
        assignedManagerId: managerId(),
      });
      expect(row.factsSince.getTime()).toBeGreaterThan(HOUR_AGO.getTime());
      expect(await world.events(deal.id)).toMatchObject([
        { kind: 'reopened', actor: 'manager', fromStage: 'lost', toStage: 'discovery' },
        { kind: 'assigned' },
      ]);
    });

    it('keeps a paid lead paid, and raises no cancelled one', async () => {
      const deal = await world.deal('returned', ['cancelled', 'paid']);
      const answer = await world.call('POST', `/deals/${deal.id}/reopen`, {
        body: { stage: 'lead' },
      });
      expect(answer.statusCode).toBe(200);
      expect((await world.lead(deal.leadIds[1]!)).status).toBe('paid');
      expect((await world.lead(deal.leadIds[0]!)).status).toBe('cancelled');
    });

    it('moves a main lead that is not paid', async () => {
      const deal = await world.deal('returned', ['booked']);
      await world.call('POST', `/deals/${deal.id}/reopen`, { body: { stage: 'lead' } });
      expect((await world.lead(deal.leadIds[0]!)).status).toBe('in_progress');
    });

    it('says the sum of the main lead again even when that lead does not move', async () => {
      const deal = await world.deal('lost', ['paid'], { amount: 999, currency: 'USD' });
      const answer = await world.call('POST', `/deals/${deal.id}/reopen`, {
        body: { stage: 'paid' },
      });
      expect(answer.statusCode).toBe(200);
      expect((await world.row(deal.id)).amount).toBe(1_000);
    });

    it('answers 409, not 500, when another open deal appears during the reopening', async () => {
      const deal = await world.deal('lost');
      const rival = await world.pool.connect();
      try {
        await rival.query('BEGIN');
        await rival.query(
          `INSERT INTO deals (customer_id, conversation_id, stage, facts_since)
           VALUES ($1, $2, 'new_contact', $3)`,
          [deal.customerId, deal.conversation.id, HOUR_AGO],
        );
        const reopen = world.call('POST', `/deals/${deal.id}/reopen`, { body: { stage: 'lead' } });
        await world.oneQueryWaits();
        await rival.query('COMMIT');
        const answer = await reopen;
        expect(answer.statusCode).toBe(409);
        expect(world.codeOf(answer)).toBe(DealErrorCode.openExists);
      } finally {
        rival.release();
      }
    });

    it('refuses an open deal and a second open one of the customer: 409', async () => {
      const open = await world.deal('lead');
      const notClosed = await world.call('POST', `/deals/${open.id}/reopen`, {
        body: { stage: 'lead' },
      });
      expect(notClosed.statusCode).toBe(409);
      expect(world.codeOf(notClosed)).toBe(DealErrorCode.notClosed);

      const closed = await world.deal('lost');
      await world.db.insert(deals).values({
        customerId: closed.customerId,
        conversationId: closed.conversation.id,
        stage: 'new_contact',
        factsSince: HOUR_AGO,
      });
      const second = await world.call('POST', `/deals/${closed.id}/reopen`, {
        body: { stage: 'lead' },
      });
      expect(second.statusCode).toBe(409);
      expect(world.codeOf(second)).toBe(DealErrorCode.openExists);
    });

    it('refuses a deal of an erased customer: 409', async () => {
      const deal = await world.deal('lost');
      await eraseCustomer(deal.customerId);
      const response = await world.call('POST', `/deals/${deal.id}/reopen`, {
        body: { stage: 'lead' },
      });
      expect(response.statusCode).toBe(409);
      expect(world.codeOf(response)).toBe(DealErrorCode.customerErased);
    });
  });

  describe('an erased customer', () => {
    it('takes no comment on a change or a closing, and the rest still works', async () => {
      const deal = await world.deal('lead', ['new']);
      await eraseCustomer(deal.customerId);

      const comment = await world.call('PATCH', `/deals/${deal.id}`, {
        body: { comment: 'Текст' },
      });
      expect(comment.statusCode).toBe(409);
      expect(world.codeOf(comment)).toBe(DealErrorCode.customerErased);
      const lose = await world.call('POST', `/deals/${deal.id}/lose`, {
        body: { reason: 'other', comment: 'Текст' },
      });
      expect(lose.statusCode).toBe(409);
      expect(world.codeOf(lose)).toBe(DealErrorCode.customerErased);
      expect((await world.row(deal.id)).lostComment).toBeNull();

      expect(
        (await world.call('PATCH', `/deals/${deal.id}`, { body: { stage: 'booked' } })).statusCode,
      ).toBe(200);
      expect(
        (await world.call('POST', `/deals/${deal.id}/lose`, { body: { reason: 'silent' } }))
          .statusCode,
      ).toBe(200);
      expect((await world.row(deal.id)).stage).toBe('lost');
    });
  });

  describe('the notes', () => {
    it('writes a note on the customer, remembers the deal, moves the clock of the deal', async () => {
      const deal = await world.deal('lead');
      const response = await world.call('POST', `/deals/${deal.id}/notes`, {
        body: { text: ' Перезвонить завтра ' },
      });
      expect(response.statusCode).toBe(201);
      expect(DealNoteViewSchema.parse(response.json())).toMatchObject({
        dealId: deal.id,
        text: 'Перезвонить завтра',
        manager: { id: managerId() },
      });
      const [note] = await world.db
        .select()
        .from(customerNotes)
        .where(eq(customerNotes.dealId, deal.id));
      expect(note).toMatchObject({ customerId: deal.customerId, managerId: managerId() });
      expect((await world.row(deal.id)).touchedAt.getTime()).toBeGreaterThan(HOUR_AGO.getTime());
      const card = DealCardSchema.parse((await world.call('GET', `/deals/${deal.id}`)).json());
      expect(card.notes.map((row) => row.text)).toEqual(['Перезвонить завтра']);
    });

    it('takes a note on a closed deal', async () => {
      const deal = await world.deal('lost');
      expect(
        (await world.call('POST', `/deals/${deal.id}/notes`, { body: { text: 'После' } }))
          .statusCode,
      ).toBe(201);
    });

    it('refuses a note on an erased customer: 409', async () => {
      const deal = await world.deal('lead');
      await eraseCustomer(deal.customerId);
      const response = await world.call('POST', `/deals/${deal.id}/notes`, {
        body: { text: 'Текст' },
      });
      expect(response.statusCode).toBe(409);
      expect(world.codeOf(response)).toBe(DealErrorCode.customerErased);
    });

    it('waits for an erasure under way and writes nothing after it', async () => {
      const deal = await world.deal('lead');
      const erasure = await world.pool.connect();
      try {
        await erasure.query('BEGIN');
        await erasure.query('SELECT 1 FROM customers WHERE id = $1 FOR UPDATE', [deal.customerId]);
        const note = world.call('POST', `/deals/${deal.id}/notes`, { body: { text: 'Поздно' } });
        await world.oneQueryWaits();
        await erasure.query('UPDATE customers SET erased_at = now() WHERE id = $1', [
          deal.customerId,
        ]);
        await erasure.query('COMMIT');
        const answer = await note;
        expect(answer.statusCode).toBe(409);
        expect(world.codeOf(answer)).toBe(DealErrorCode.customerErased);
      } finally {
        erasure.release();
      }
      expect(
        await world.db
          .select()
          .from(customerNotes)
          .where(eq(customerNotes.customerId, deal.customerId)),
      ).toEqual([]);
    });

    it('lets its author or an administrator delete a note, and nobody else', async () => {
      const deal = await world.deal('lead');
      const author = await world.call('POST', `/deals/${deal.id}/notes`, { body: { text: 'Моя' } });
      const byAdmin = await world.call('POST', `/deals/${deal.id}/notes`, {
        as: world.admin,
        body: { text: 'Админ' },
      });
      const adminNote = DealNoteViewSchema.parse(byAdmin.json()).id;

      const refused = await world.call('DELETE', `/notes/${adminNote}`);
      expect(refused.statusCode).toBe(403);
      expect(world.codeOf(refused)).toBe(DealErrorCode.noteForbidden);

      expect(
        (await world.call('DELETE', `/notes/${DealNoteViewSchema.parse(author.json()).id}`))
          .statusCode,
      ).toBe(204);
      expect(
        (await world.call('DELETE', `/notes/${adminNote}`, { as: world.admin })).statusCode,
      ).toBe(204);

      const gone = await world.call('DELETE', `/notes/${adminNote}`, { as: world.admin });
      expect(gone.statusCode).toBe(404);
      expect(world.codeOf(gone)).toBe(DealErrorCode.noteNotFound);
      expect((await world.call('DELETE', '/notes/not-a-uuid')).statusCode).toBe(400);
    });

    it("lets an administrator delete another manager's note", async () => {
      const deal = await world.deal('lead');
      const note = DealNoteViewSchema.parse(
        (await world.call('POST', `/deals/${deal.id}/notes`, { body: { text: 'Чужая' } })).json(),
      );
      expect(
        (await world.call('DELETE', `/notes/${note.id}`, { as: world.admin })).statusCode,
      ).toBe(204);
    });
  });
});
