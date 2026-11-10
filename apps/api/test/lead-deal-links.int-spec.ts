import { DealErrorCode, LeadDetailsSchema } from '@amin/contracts';
import { eq } from 'drizzle-orm';
import type { PinoLogger } from 'nestjs-pino';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { conversations, leads } from '../src/db/schema.js';
import { DealSweep } from '../src/deals/deal-sweep.service.js';
import { DealWorld, HOUR_AGO } from './support/deal-world.js';
import { settingsStub } from './support/worker-test-module.js';

/** The second table of 5.6: a lead changed in its own card, and the order of the locks. */
describe('a lead moves its deal', () => {
  let world: DealWorld;
  let sweep: DealSweep;

  beforeAll(async () => {
    world = await DealWorld.create(inject('adminUrl'));
    const logger = { warn: () => undefined, info: () => undefined } as unknown as PinoLogger;
    sweep = new DealSweep(world.db, world.pool, settingsStub({}), logger);
  }, 60_000);

  afterAll(async () => {
    await world.close();
  });

  const managerId = () => world.manager.manager.id;
  const patchLead = (id: string, body: object) => world.call('PATCH', `/leads/${id}`, { body });

  it('changes a lead with no deal as before', async () => {
    const deal = await world.deal('lead', ['new']);
    await world.db.update(leads).set({ dealId: null }).where(eq(leads.id, deal.leadIds[0]!));
    const response = await patchLead(deal.leadIds[0]!, { status: 'booked' });
    expect(response.statusCode).toBe(200);
    expect(LeadDetailsSchema.parse(response.json()).status).toBe('booked');
    expect((await world.row(deal.id)).stage).toBe('lead');
  });

  describe('a status set on the main lead', () => {
    it.each([
      ['booked', 'lead', 'booked'],
      ['booked', 'paid', 'booked'],
      ['paid', 'lead', 'paid'],
      ['paid', 'booked', 'paid'],
      ['paid', 'in_trip', 'in_trip'],
      ['in_progress', 'booked', 'lead'],
      ['new', 'paid', 'lead'],
      ['in_progress', 'lead', 'lead'],
      ['new', 'in_trip', 'in_trip'],
    ] as const)('%s on a deal at %s leaves it at %s', async (status, stage, expected) => {
      const leadStatus = status === 'booked' ? 'new' : status === 'paid' ? 'booked' : 'booked';
      const deal = await world.deal(stage, [leadStatus]);
      const response = await patchLead(deal.leadIds[0]!, { status });
      expect(response.statusCode).toBe(200);
      expect(await world.row(deal.id)).toMatchObject({ stage: expected });
    });

    it('moves the deal as a manager: the source, the clock, the holder, the history', async () => {
      const deal = await world.deal('lead', ['new']);
      await patchLead(deal.leadIds[0]!, { status: 'booked' });
      const row = await world.row(deal.id);
      expect(row).toMatchObject({
        stage: 'booked',
        stageSource: 'manager',
        assignedManagerId: managerId(),
      });
      expect(row.factsSince.getTime()).toBeGreaterThan(HOUR_AGO.getTime());
      expect(row.touchedAt.getTime()).toBeGreaterThan(HOUR_AGO.getTime());
      expect(await world.events(deal.id)).toMatchObject([
        {
          kind: 'stage',
          actor: 'manager',
          managerId: managerId(),
          fromStage: 'lead',
          toStage: 'booked',
          fact: 'lead_status',
        },
        { kind: 'assigned', actor: 'manager', managerId: managerId() },
      ]);
      expect(await world.leadEvents(deal.leadIds[0]!)).toMatchObject([
        { fromStatus: 'new', toStatus: 'booked', managerId: managerId() },
      ]);
    });

    it('leaves a closed deal alone', async () => {
      const deal = await world.deal('returned', ['paid']);
      await patchLead(deal.leadIds[0]!, { status: 'booked' });
      expect(await world.row(deal.id)).toMatchObject({ stage: 'returned', stageSource: 'auto' });
    });

    it('ignores a change without a new status', async () => {
      const deal = await world.deal('lead', ['new']);
      await patchLead(deal.leadIds[0]!, { note: 'Заметка' });
      expect(await world.row(deal.id)).toMatchObject({ stage: 'lead', stageSource: 'auto' });
      expect(await world.events(deal.id)).toEqual([]);
    });

    it('recounts the sum and the dates when the main lead changes', async () => {
      const deal = await world.deal('lead', ['new', 'in_progress'], {
        amount: 1_100,
        currency: 'USD',
      });
      await patchLead(deal.leadIds[0]!, { status: 'paid' });
      expect(await world.row(deal.id)).toMatchObject({
        stage: 'paid',
        amount: 1_000,
        tripFrom: '2026-11-03',
        tripTo: '2026-11-10',
      });
    });

    it('moves nothing for a lead that is not the main one', async () => {
      const deal = await world.deal('lead', ['new', 'new']);
      await patchLead(deal.leadIds[0]!, { status: 'booked' });
      expect((await world.row(deal.id)).stage).toBe('lead');
    });
  });

  describe('the main lead cancelled', () => {
    it('needs a reason when it was the last: 409, and changes nothing', async () => {
      const deal = await world.deal('lead', ['new']);
      const response = await patchLead(deal.leadIds[0]!, { status: 'cancelled' });
      expect(response.statusCode).toBe(409);
      expect(world.codeOf(response)).toBe(DealErrorCode.lostReasonRequired);
      expect((await world.lead(deal.leadIds[0]!)).status).toBe('new');
      expect((await world.row(deal.id)).stage).toBe('lead');
    });

    it('closes the deal with the reason and a comment', async () => {
      const deal = await world.deal(
        'lead',
        ['booked', 'cancelled'].reverse() as ['cancelled', 'booked'],
      );
      const response = await patchLead(deal.leadIds[1]!, {
        status: 'cancelled',
        lostReason: 'other',
        lostComment: 'Передумал',
      });
      expect(response.statusCode).toBe(200);
      expect(await world.row(deal.id)).toMatchObject({
        stage: 'lost',
        stageSource: 'manager',
        lostReason: 'other',
        lostComment: 'Передумал',
        lostFromStage: 'lead',
        assignedManagerId: managerId(),
      });
      expect(await world.events(deal.id)).toMatchObject([
        {
          kind: 'lost',
          actor: 'manager',
          fromStage: 'lead',
          toStage: 'lost',
          fact: 'lead_status',
          comment: 'Передумал',
        },
        { kind: 'assigned' },
      ]);
    });

    it('refuses `other` without a comment before anything: 400', async () => {
      const deal = await world.deal('lead', ['new']);
      const response = await patchLead(deal.leadIds[0]!, {
        status: 'cancelled',
        lostReason: 'other',
      });
      expect(response.statusCode).toBe(400);
      expect((await world.lead(deal.leadIds[0]!)).status).toBe('new');
    });

    it('has no confirmPaid: a field too many is 400', async () => {
      const deal = await world.deal('lead', ['paid']);
      expect(
        (await patchLead(deal.leadIds[0]!, { status: 'cancelled', confirmPaid: true })).statusCode,
      ).toBe(400);
    });

    it('keeps the deal when another lead is alive, no reason needed, and recounts', async () => {
      const deal = await world.deal('booked', ['in_progress', 'booked'], {
        amount: 1_100,
        currency: 'USD',
      });
      const response = await patchLead(deal.leadIds[1]!, { status: 'cancelled' });
      expect(response.statusCode).toBe(200);
      expect(await world.row(deal.id)).toMatchObject({
        stage: 'booked',
        amount: 1_000,
        stageSource: 'auto',
      });
      expect(await world.events(deal.id)).toEqual([]);
    });

    it('keeps the deal when another lead is paid: the paid one is main, the sum follows, the reason is not used', async () => {
      const deal = await world.deal('paid', ['paid', 'paid'], { amount: 1_100, currency: 'USD' });
      const response = await patchLead(deal.leadIds[1]!, {
        status: 'cancelled',
        lostReason: 'silent',
      });
      expect(response.statusCode).toBe(200);
      const row = await world.row(deal.id);
      expect(row).toMatchObject({ stage: 'paid', lostReason: null, closedAt: null, amount: 1_000 });
      const card = (await world.call('GET', `/deals/${deal.id}`)).json<{ mainLeadId: string }>();
      expect(card.mainLeadId).toBe(deal.leadIds[0]);
    });

    it('does nothing when a lead that is not the main one is cancelled', async () => {
      const deal = await world.deal('lead', ['new', 'new']);
      expect((await patchLead(deal.leadIds[0]!, { status: 'cancelled' })).statusCode).toBe(200);
      expect((await world.row(deal.id)).stage).toBe('lead');
    });

    it('takes no comment of an erased customer when the deal closes', async () => {
      const deal = await world.deal('lead', ['new']);
      await world.pool.query('UPDATE customers SET erased_at = now() WHERE id = $1', [
        deal.customerId,
      ]);
      const refused = await patchLead(deal.leadIds[0]!, {
        status: 'cancelled',
        lostReason: 'other',
        lostComment: 'Текст',
      });
      expect(refused.statusCode).toBe(409);
      expect(world.codeOf(refused)).toBe(DealErrorCode.customerErased);
      expect(
        (await patchLead(deal.leadIds[0]!, { status: 'cancelled', lostReason: 'silent' }))
          .statusCode,
      ).toBe(200);
      expect((await world.row(deal.id)).stage).toBe('lost');
    });
  });

  describe('the order of the locks', () => {
    it('makes a change of a lead wait for its deal without holding the lead', async () => {
      const deal = await world.deal('lead', ['new']);
      const holder = await world.pool.connect();
      try {
        await holder.query('BEGIN');
        await holder.query('SELECT 1 FROM deals WHERE id = $1 FOR UPDATE', [deal.id]);
        const change = patchLead(deal.leadIds[0]!, { status: 'booked' });
        await world.oneQueryWaits();
        // The request waits on the deal, so the lead is free: NOWAIT does not fail.
        await world.pool.query('SELECT 1 FROM leads WHERE id = $1 FOR UPDATE NOWAIT', [
          deal.leadIds[0],
        ]);
        await holder.query('COMMIT');
        expect((await change).statusCode).toBe(200);
      } finally {
        holder.release();
      }
      expect((await world.row(deal.id)).stage).toBe('booked');
    });

    it('makes a change of a deal wait for the deal, then take its leads', async () => {
      const deal = await world.deal('lead', ['new']);
      const holder = await world.pool.connect();
      try {
        await holder.query('BEGIN');
        await holder.query('SELECT 1 FROM deals WHERE id = $1 FOR UPDATE', [deal.id]);
        const change = world.call('PATCH', `/deals/${deal.id}`, { body: { stage: 'booked' } });
        await world.oneQueryWaits();
        await world.pool.query('SELECT 1 FROM leads WHERE id = $1 FOR UPDATE NOWAIT', [
          deal.leadIds[0],
        ]);
        await holder.query('COMMIT');
        expect((await change).statusCode).toBe(200);
      } finally {
        holder.release();
      }
      expect((await world.lead(deal.leadIds[0]!)).status).toBe('booked');
    });

    it('starts again with the deal when the job linked the lead meanwhile', async () => {
      const deal = await world.deal('lead', ['new']);
      const leadId = deal.leadIds[0]!;
      await world.db.update(leads).set({ dealId: null }).where(eq(leads.id, leadId));
      const job = await world.pool.connect();
      try {
        await job.query('BEGIN');
        await job.query('SELECT 1 FROM leads WHERE id = $1 FOR UPDATE', [leadId]);
        const change = patchLead(leadId, { status: 'booked' });
        await world.oneQueryWaits();
        await job.query('UPDATE leads SET deal_id = $1 WHERE id = $2', [deal.id, leadId]);
        await job.query('COMMIT');
        expect((await change).statusCode).toBe(200);
      } finally {
        job.release();
      }
      expect((await world.row(deal.id)).stage).toBe('booked');
      expect(await world.lead(leadId)).toMatchObject({ status: 'booked', dealId: deal.id });
    });

    it('does not deadlock with a reply of the AI: `POST /deals` under its conversation lock', async () => {
      const conversation = await world.fixtures.conversation({});
      const turn = await world.pool.connect();
      try {
        await turn.query('BEGIN');
        await turn.query('SELECT 1 FROM conversations WHERE id = $1 FOR UPDATE', [conversation.id]);
        const open = world.call('POST', '/deals', { body: { conversationId: conversation.id } });
        await world.oneQueryWaits();
        await turn.query('UPDATE customers SET language = $1 WHERE id = $2', [
          'ru',
          conversation.customerId,
        ]);
        await turn.query('COMMIT');
        expect((await open).statusCode).toBe(201);
      } finally {
        turn.release();
      }
    });

    it('does not deadlock: changes of a deal and of its leads at once, with the job', async () => {
      const deal = await world.deal('lead', ['new', 'in_progress']);
      const [older, newer] = deal.leadIds as [string, string];
      const stages = ['booked', 'paid', 'lead'] as const;
      const statuses = ['booked', 'paid', 'in_progress'] as const;
      const requests = [];
      for (let round = 0; round < 12; round += 1) {
        requests.push(
          world.call('PATCH', `/deals/${deal.id}`, { body: { stage: stages[round % 3] } }),
        );
        requests.push(patchLead(newer, { status: statuses[round % 3] }));
        requests.push(patchLead(older, { comment: `Запись ${round}` }));
      }
      const runs = [sweep.run(), sweep.run(), sweep.run()];

      const answers = await Promise.all(requests);
      const outcomes = await Promise.all(runs);

      expect(
        answers.filter((answer) => answer.statusCode !== 200).map((answer) => answer.statusCode),
      ).toEqual([]);
      expect(outcomes.map((outcome) => outcome.failed)).toEqual([0, 0, 0]);
      expect(await world.row(deal.id)).toMatchObject({ stageSource: 'manager' });
    }, 60_000);

    it('gives the holder back from the conversation: taking a deal off a manager who holds its conversation lasts until the next run', async () => {
      const deal = await world.deal('lead');
      await world.db
        .update(conversations)
        .set({ assignedManagerId: managerId() })
        .where(eq(conversations.id, deal.conversation.id));
      await world.call('PATCH', `/deals/${deal.id}`, { body: { assignedManagerId: managerId() } });
      await world.call('PATCH', `/deals/${deal.id}`, { body: { assignedManagerId: null } });
      expect(await world.row(deal.id)).toMatchObject({ assignedManagerId: null });
      await sweep.run();
      expect(await world.row(deal.id)).toMatchObject({ assignedManagerId: managerId() });
    });
  });
});
