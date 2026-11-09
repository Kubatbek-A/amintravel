import {
  CUSTOMER_SOURCES as API_CUSTOMER_SOURCES,
  DEAL_ALL_LOST_REASONS as API_DEAL_ALL_LOST_REASONS,
  DEAL_ALL_STAGES as API_DEAL_ALL_STAGES,
  DEAL_EVENT_ACTORS as API_DEAL_EVENT_ACTORS,
  DEAL_EVENT_FACTS as API_DEAL_EVENT_FACTS,
  DEAL_EVENT_KINDS as API_DEAL_EVENT_KINDS,
  DEAL_STAGE_SOURCES as API_DEAL_STAGE_SOURCES,
} from '@amin/contracts';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { runMigrations } from '../src/db/migrate.js';
import * as schema from '../src/db/schema.js';
import { createDatabase, dropDatabase } from './support/db-admin.js';
import { DealSeed } from './support/deal-seed.js';
import { reopenMigrationsFrom } from './support/migrations.js';

/** The constraint a statement broke; undefined when it went through. */
async function brokenConstraint(work: Promise<unknown>): Promise<string | undefined> {
  try {
    await work;
    return undefined;
  } catch (error) {
    if (error instanceof pg.DatabaseError) return error.constraint;
    throw error;
  }
}

/** What migration 0046 gives the CRM (stage 8, part 1), in a database of its own. */
describe('the tables of the CRM', () => {
  const created: string[] = [];
  let url: string;
  let client: pg.Client;
  let seed: DealSeed;

  beforeAll(async () => {
    const database = await createDatabase(inject('adminUrl'), 'amin_migrate');
    created.push(database.name);
    url = database.url;
    await runMigrations(url);
    client = new pg.Client({ connectionString: url });
    await client.connect();
    seed = new DealSeed(client);
  });

  afterAll(async () => {
    await client.end();
    await Promise.all(created.map((name) => dropDatabase(inject('adminUrl'), name)));
  });

  const owner = async () => {
    const customerId = await seed.customer();
    return { customerId, conversationId: await seed.conversation(customerId) };
  };

  const insertDeal = (
    who: { customerId: string; conversationId: string },
    values: Record<string, unknown> = {},
  ) => {
    const row: Record<string, unknown> = {
      customer_id: who.customerId,
      conversation_id: who.conversationId,
      stage: 'new_contact',
      facts_since: new Date(),
      ...values,
    };
    const columns = Object.keys(row);
    return client.query<{ id: string }>(
      `INSERT INTO deals (${columns.join(', ')})
       VALUES (${columns.map((_, index) => `$${index + 1}`).join(', ')}) RETURNING id`,
      Object.values(row),
    );
  };

  const LOST = {
    stage: 'lost',
    lost_reason: 'silent',
    lost_from_stage: 'lead',
    closed_at: new Date(),
  };

  it('keeps the same lists of values as the contracts', () => {
    expect([...schema.DEAL_ALL_STAGES]).toEqual([...API_DEAL_ALL_STAGES]);
    expect([...schema.DEAL_STAGE_SOURCES]).toEqual([...API_DEAL_STAGE_SOURCES]);
    expect([...schema.DEAL_ALL_LOST_REASONS]).toEqual([...API_DEAL_ALL_LOST_REASONS]);
    expect([...schema.DEAL_EVENT_KINDS]).toEqual([...API_DEAL_EVENT_KINDS]);
    expect([...schema.DEAL_EVENT_ACTORS]).toEqual([...API_DEAL_EVENT_ACTORS]);
    expect([...schema.DEAL_EVENT_FACTS]).toEqual([...API_DEAL_EVENT_FACTS]);
    expect([...schema.CUSTOMER_SOURCES]).toEqual([...API_CUSTOMER_SOURCES]);
  });

  it.each([
    ['deals_stage_check', { stage: 'nowhere' }],
    ['deals_stage_source_check', { stage_source: 'robot' }],
    ['deals_destination_check', { destination: '' }],
    ['deals_destination_check', { destination: 'х'.repeat(101) }],
    ['deals_amount_check', { amount: 100 }],
    ['deals_amount_check', { currency: 'USD' }],
    ['deals_amount_check', { amount: -1, currency: 'USD' }],
    ['deals_lost_check', { stage: 'lost', lost_from_stage: 'lead', closed_at: new Date() }],
    ['deals_lost_check', { stage: 'lost', lost_reason: 'silent', closed_at: new Date() }],
    ['deals_lost_check', { lost_reason: 'silent' }],
    ['deals_lost_check', { lost_comment: 'почему' }],
    ['deals_lost_reason_check', { ...LOST, lost_reason: 'bored' }],
    ['deals_lost_from_stage_check', { ...LOST, lost_from_stage: 'lost' }],
    ['deals_lost_comment_check', { ...LOST, lost_comment: '' }],
    ['deals_closed_check', { stage: 'returned' }],
    ['deals_closed_check', { closed_at: new Date() }],
  ])('refuses by %s: %j', async (constraint, values) => {
    expect(await brokenConstraint(insertDeal(await owner(), values))).toBe(constraint);
  });

  it('takes a lost deal, a returned one and one with its details', async () => {
    expect(await brokenConstraint(insertDeal(await owner(), LOST))).toBeUndefined();
    expect(
      await brokenConstraint(
        insertDeal(await owner(), { stage: 'returned', closed_at: new Date() }),
      ),
    ).toBeUndefined();
    expect(
      await brokenConstraint(
        insertDeal(await owner(), {
          destination: 'Кемер',
          amount: 1200.5,
          currency: 'USD',
          trip_from: '2030-06-01',
          trip_to: '2030-06-08',
        }),
      ),
    ).toBeUndefined();
  });

  it('holds one open deal per customer, closed ones aside', async () => {
    const who = await owner();
    await insertDeal(who, LOST);
    await insertDeal(who, { stage: 'returned', closed_at: new Date() });
    await insertDeal(who);

    expect(await brokenConstraint(insertDeal(who, { stage: 'lead' }))).toBe(
      'deals_open_customer_key',
    );
  });

  it('keeps a deal with its customer, conversation and leads; a manager goes from it', async () => {
    const who = await owner();
    const manager = await seed.manager();
    const lead = await seed.lead(who.customerId, who.conversationId);
    const deal = (await insertDeal(who, { assigned_manager_id: manager })).rows[0]!.id;
    await client.query('UPDATE leads SET deal_id = $1 WHERE id = $2', [deal, lead]);
    await client.query(
      "INSERT INTO deal_events (deal_id, kind, actor) VALUES ($1, 'created', 'auto')",
      [deal],
    );

    expect(await brokenConstraint(client.query('DELETE FROM deals WHERE id = $1', [deal]))).toBe(
      'leads_deal_id_deals_id_fk',
    );
    expect(
      await brokenConstraint(client.query('DELETE FROM customers WHERE id = $1', [who.customerId])),
    ).toMatch(/_customer_id_customers_id_fk$/);

    await client.query('DELETE FROM managers WHERE id = $1', [manager]);
    const kept = await client.query<{ assigned_manager_id: string | null }>(
      'SELECT assigned_manager_id FROM deals WHERE id = $1',
      [deal],
    );
    expect(kept.rows).toEqual([{ assigned_manager_id: null }]);

    await client.query('UPDATE leads SET deal_id = NULL WHERE id = $1', [lead]);
    await client.query('DELETE FROM deals WHERE id = $1', [deal]);
    const events = await client.query('SELECT 1 FROM deal_events WHERE deal_id = $1', [deal]);
    expect(events.rows).toEqual([]);
  });

  it('checks the history, the notes, the tags, the filters and the source', async () => {
    const who = await owner();
    const deal = (await insertDeal(who)).rows[0]!.id;
    const event = (values: { kind?: string; actor?: string; fact?: string; comment?: string }) =>
      client.query(
        'INSERT INTO deal_events (deal_id, kind, actor, fact, comment) VALUES ($1, $2, $3, $4, $5)',
        [
          deal,
          values.kind ?? 'stage',
          values.actor ?? 'auto',
          values.fact ?? null,
          values.comment ?? null,
        ],
      );
    expect(await brokenConstraint(event({ kind: 'moved' }))).toBe('deal_events_kind_check');
    expect(await brokenConstraint(event({ actor: 'ai' }))).toBe('deal_events_actor_check');
    expect(await brokenConstraint(event({ fact: 'text' }))).toBe('deal_events_fact_check');
    expect(await brokenConstraint(event({ comment: '' }))).toBe('deal_events_comment_check');

    expect(
      await brokenConstraint(
        client.query("INSERT INTO customer_notes (customer_id, text) VALUES ($1, '')", [
          who.customerId,
        ]),
      ),
    ).toBe('customer_notes_text_check');

    const tag = (value: string) =>
      client.query('INSERT INTO customer_tags (customer_id, tag) VALUES ($1, $2)', [
        who.customerId,
        value,
      ]);
    expect(await brokenConstraint(tag('VIP'))).toBe('customer_tags_tag_check');
    expect(await brokenConstraint(tag('х'.repeat(41)))).toBe('customer_tags_tag_check');
    expect(await brokenConstraint(tag('vip'))).toBeUndefined();
    expect(await brokenConstraint(tag('vip'))).toBe('customer_tags_pkey');

    const manager = await seed.manager();
    const filter = (name: string) =>
      client.query(
        "INSERT INTO saved_deal_filters (manager_id, name, filter) VALUES ($1, $2, '{}')",
        [manager, name],
      );
    expect(await brokenConstraint(filter(''))).toBe('saved_deal_filters_name_check');
    expect(await brokenConstraint(filter('Мои'))).toBeUndefined();
    expect(await brokenConstraint(filter('Мои'))).toBe('saved_deal_filters_manager_id_name_key');

    const source = (column: string, value: string) =>
      client.query(`UPDATE customers SET ${column} = $1 WHERE id = $2`, [value, who.customerId]);
    expect(await brokenConstraint(source('source', 'tv'))).toBe('customers_source_check');
    expect(await brokenConstraint(source('source_note', ''))).toBe('customers_source_note_check');
  });

  it('indexes the open deals, the closed ones and the leads apart', async () => {
    const { rows } = await client.query<{ indexname: string; indexdef: string }>(
      `SELECT indexname, indexdef FROM pg_indexes
        WHERE indexname = ANY($1) ORDER BY indexname`,
      [
        [
          'conversations_waiting_idx',
          'deals_closed_idx',
          'deals_open_customer_key',
          'deals_payment_due_idx',
          'leads_deal_id_idx',
          'leads_unlinked_idx',
        ],
      ],
    );
    const definition = (name: string) => rows.find((row) => row.indexname === name)!.indexdef;

    expect(rows).toHaveLength(6);
    expect(definition('deals_open_customer_key')).toContain('UNIQUE');
    expect(definition('deals_open_customer_key')).toContain('returned');
    expect(definition('deals_closed_idx')).toContain('(closed_at, id)');
    expect(definition('deals_payment_due_idx')).toContain("stage = 'booked'");
    expect(definition('leads_deal_id_idx')).toContain('deal_id IS NOT NULL');
    expect(definition('leads_unlinked_idx')).toContain('deal_id IS NULL');
    expect(definition('conversations_waiting_idx')).toContain(
      'last_message_at = last_customer_message_at',
    );
  });

  it('runs 0046 again over itself, keeping the rows', async () => {
    const who = await owner();
    const deal = (await insertDeal(who)).rows[0]!.id;

    const reopened = await reopenMigrationsFrom(client, '0046_crm_deals');
    expect(reopened).toBeGreaterThanOrEqual(1);
    expect(await runMigrations(url)).toEqual({ applied: reopened });

    const kept = await client.query('SELECT 1 FROM deals WHERE id = $1', [deal]);
    expect(kept.rows).toHaveLength(1);
    expect(await brokenConstraint(insertDeal(who))).toBe('deals_open_customer_key');
  });
});
