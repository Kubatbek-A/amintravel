import { eq, sql } from 'drizzle-orm';
import type pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { loadConfig } from '../src/config/config.js';
import { createDb, createPool, type Db, withTransaction } from '../src/db/client.js';
import { findPgError, isUniqueViolation, PgErrorCode } from '../src/db/errors.js';
import { managers, managerSessions } from '../src/db/schema.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Rejections are the subject here: returns what an insert or update threw. */
async function rejection(work: Promise<unknown>): Promise<unknown> {
  try {
    await work;
  } catch (error) {
    return error;
  }
  throw new Error('the database accepted the statement');
}

describe('schema constraints', () => {
  let pool: pg.Pool;
  let db: Db;

  beforeAll(() => {
    const config = loadConfig({ DATABASE_URL: inject('databaseUrl') });
    pool = createPool(config, 'amin-test', () => undefined);
    db = createDb(pool);
  });

  beforeEach(async () => {
    // TRUNCATE refuses to leave a reference dangling, so every table that refers to the truncated
    // ones goes too: the conversations go with their messages, attachments, the AI's turns and
    // runs, the offers they were shown and the leads. Customers stay, unreferenced. The managers
    // are deleted, not truncated: the prompts refer to them (`set null`), and their first versions
    // (migration 0023) are shared by every file of the run.
    await pool.query(
      'TRUNCATE TABLE manager_sessions, settings, settings_history, follow_up_events, follow_ups, customer_notes, deal_events, lead_events, leads, deals, conversation_offers, ai_test_turns, tool_calls, ai_tool_traces, ai_runs, ai_turns, favourite_tours, offers, searches, media_runs, attachments, messages, conversation_child_beds, conversations',
    );
    await pool.query('DELETE FROM managers');
  });

  afterAll(async () => {
    await pool.end();
  });

  const newManager = (username: string) => ({
    username,
    name: 'Aiperi',
    passwordHash: 'scrypt$placeholder',
    role: 'manager' as const,
  });

  it('fills in the id (time-ordered uuid v7), the flags and the timestamps', async () => {
    const [row] = await db.insert(managers).values(newManager('a-manager')).returning();

    expect(row?.id).toMatch(UUID);
    expect(row).toMatchObject({ active: true, mustChangePassword: true });
    expect(row?.createdAt).toBeInstanceOf(Date);
    expect(row?.updatedAt).toEqual(row?.createdAt);
  });

  it('rejects a second manager with the same username', async () => {
    await db.insert(managers).values(newManager('aiperi'));

    const error = await rejection(db.insert(managers).values(newManager('aiperi')));

    expect(isUniqueViolation(error, 'managers_username_key')).toBe(true);
  });

  it.each([['Aiperi'], ['ai'], ['.aiperi'], ['aiperi@example.test'], ['a'.repeat(31)]])(
    'rejects the username %s against the rule',
    async (username) => {
      const error = await rejection(db.insert(managers).values(newManager(username)));

      expect(findPgError(error)).toMatchObject({
        code: PgErrorCode.checkViolation,
        constraint: 'managers_username_check',
      });
    },
  );

  it('rejects a role outside the allowed list', async () => {
    const error = await rejection(
      db.insert(managers).values({ ...newManager('b-manager'), role: 'owner' as 'admin' }),
    );

    expect(findPgError(error)).toMatchObject({
      code: PgErrorCode.checkViolation,
      constraint: 'managers_role_check',
    });
  });

  it('deletes the sessions of a manager together with the manager', async () => {
    const [manager] = await db.insert(managers).values(newManager('c-manager')).returning();
    await db.insert(managerSessions).values({
      managerId: manager!.id,
      tokenHash: 'hash-1',
      expiresAt: new Date(Date.now() + 60_000),
    });

    await db.delete(managers).where(eq(managers.id, manager!.id));

    expect(await db.select().from(managerSessions)).toEqual([]);
  });

  it('rejects two sessions with the same token hash', async () => {
    const [manager] = await db.insert(managers).values(newManager('d-manager')).returning();
    const session = {
      managerId: manager!.id,
      tokenHash: 'hash-2',
      expiresAt: new Date(Date.now() + 60_000),
    };
    await db.insert(managerSessions).values(session);

    const error = await rejection(db.insert(managerSessions).values(session));

    expect(isUniqueViolation(error, 'manager_sessions_token_hash_key')).toBe(true);
  });

  it('moves updated_at on a change and leaves it alone on a no-op update', async () => {
    // A minute in the past, so the comparison does not depend on the clock resolution.
    const earlier = new Date(Date.now() - 60_000);
    const [created] = await db
      .insert(managers)
      .values({ ...newManager('e-manager'), createdAt: earlier, updatedAt: earlier })
      .returning();

    const [unchanged] = await db
      .update(managers)
      .set({ name: 'Aiperi' })
      .where(eq(managers.id, created!.id))
      .returning();
    const [changed] = await db
      .update(managers)
      .set({ name: 'Aiperi A.' })
      .where(eq(managers.id, created!.id))
      .returning();

    expect(unchanged?.updatedAt).toEqual(earlier);
    expect(changed!.updatedAt.getTime()).toBeGreaterThan(earlier.getTime() + 30_000);
  });

  it('has the indexes the lookups of later parts rely on', async () => {
    const indexes = await db.execute<{ indexname: string }>(
      sql`SELECT indexname FROM pg_indexes WHERE schemaname = 'public' ORDER BY indexname`,
    );

    expect(indexes.rows.map((row) => row.indexname)).toEqual([
      'ai_eval_runs_created_at_idx',
      'ai_eval_runs_pkey',
      'ai_runs_conversation_id_created_at_idx',
      'ai_runs_created_at_idx',
      'ai_runs_failed_created_at_idx',
      'ai_runs_pkey',
      'ai_runs_reply_message_id_key',
      'ai_runs_trigger_message_id_idx',
      'ai_runs_turn_id_idx',
      'ai_test_turns_created_at_idx',
      'ai_test_turns_pending_idx',
      'ai_test_turns_pkey',
      'ai_tool_traces_ai_run_id_idx',
      'ai_tool_traces_created_at_idx',
      'ai_tool_traces_pkey',
      'ai_turns_conversation_id_idx',
      'ai_turns_created_at_idx',
      'ai_turns_pkey',
      'ai_turns_running_key',
      'attachments_message_id_position_key',
      'attachments_pkey',
      'attachments_stored_created_at_idx',
      // Stage 10, part 70.
      'booking_photo_nights_pkey',
      'booking_photo_nights_started_at_idx',
      'channel_events_channel_account_source_id_key',
      'channel_events_message_chat_idx',
      'channel_events_pkey',
      'channel_events_received_at_idx',
      'channel_watch_pkey',
      'conversation_child_beds_pkey',
      'conversation_offers_conversation_id_number_key',
      'conversation_offers_conversation_id_offer_id_key',
      'conversation_offers_offer_id_idx',
      'conversation_offers_pkey',
      'conversations_assigned_manager_id_idx',
      'conversations_attention_idx',
      'conversations_customer_id_channel_account_key',
      'conversations_last_message_at_idx',
      'conversations_pkey',
      'conversations_status_last_message_at_idx',
      'conversations_unread_idx',
      'conversations_waiting_idx',
      'customer_changes_customer_id_idx',
      'customer_changes_pkey',
      'customer_identities_channel_kind_external_id_key',
      'customer_identities_customer_id_idx',
      'customer_identities_pkey',
      'customer_merges_pkey',
      'customer_notes_customer_id_idx',
      'customer_notes_deal_id_idx',
      'customer_notes_pkey',
      'customer_tags_pkey',
      'customer_tags_tag_idx',
      'customers_manager_id_idx',
      'customers_phone_idx',
      'customers_pkey',
      'deal_events_deal_id_idx',
      'deal_events_pkey',
      'deals_closed_idx',
      'deals_conversation_id_idx',
      'deals_customer_id_idx',
      'deals_open_assigned_idx',
      'deals_open_customer_key',
      'deals_open_stage_idx',
      'deals_payment_due_idx',
      'deals_pkey',
      'deals_reminder_idx',
      'destination_calendar_direction_key',
      'destination_calendar_pkey',
      // Stage 10, part 99 (migration 0129): the posters and the files of the excursion tours.
      'excursion_files_pkey',
      'excursion_files_poster_id_idx',
      'excursion_files_program_key',
      'excursion_files_storage_key_key',
      'excursion_files_tour_id_idx',
      'excursion_posters_pkey',
      'excursion_posters_tour_id_idx',
      // Migration 0127 (stage 10, part 97): the excursion tours.
      'excursion_tour_dates_departs_on_idx',
      'excursion_tour_dates_tour_id_departs_on_pk',
      'excursion_tours_country_name_key',
      'excursion_tours_pkey',
      // Stage 10, part 63: «Избранное».
      'favourite_searches_customer_id_idx',
      'favourite_searches_manager_id_idx',
      'favourite_searches_pkey',
      'favourite_tours_customer_id_idx',
      'favourite_tours_manager_id_idx',
      'favourite_tours_manager_id_offer_id_key',
      'favourite_tours_offer_id_idx',
      'favourite_tours_pkey',
      'file_removals_pkey',
      // Stage 10, part 107 (migration 0133): the follow-ups of the calendar.
      'follow_up_events_customer_id_idx',
      'follow_up_events_follow_up_id_idx',
      'follow_up_events_pkey',
      'follow_ups_customer_id_idx',
      'follow_ups_deal_id_idx',
      'follow_ups_done_idx',
      'follow_ups_open_customer_idx',
      'follow_ups_open_due_idx',
      'follow_ups_pkey',
      // Stage 10, part 52: the facts of the hotels at Booking.com.
      'hotel_facts_hotel_link_id_source_key',
      'hotel_facts_pkey',
      'hotel_links_pkey',
      'hotel_links_supplier_id_external_id_key',
      'hotel_matches_pkey',
      'hotel_matches_supplier_id_external_id_key',
      'hotel_matches_twin_idx',
      'instagram_account_pkey',
      'instagram_connect_marks_expires_at_idx',
      'instagram_connect_marks_pkey',
      // Stage 10, part 59.
      'kgs_rates_pkey',
      'knowledge_article_versions_article_id_version_key',
      'knowledge_article_versions_pkey',
      'knowledge_articles_keywords_idx',
      'knowledge_articles_pkey',
      'knowledge_articles_search_idx',
      'lead_events_lead_id_idx',
      'lead_events_pkey',
      'leads_conversation_id_offer_id_key',
      'leads_created_at_idx',
      'leads_customer_id_idx',
      'leads_deal_id_idx',
      // Migration 0127 (stage 10, part 97): one lead of a conversation, a tour and a date.
      'leads_excursion_key',
      'leads_offer_id_idx',
      'leads_pkey',
      'leads_status_created_at_idx',
      'leads_unlinked_idx',
      'login_attempts_email_created_at_idx',
      'login_attempts_ip_created_at_idx',
      'login_attempts_pkey',
      'login_attempts_username_created_at_idx',
      'manager_sessions_expires_at_idx',
      'manager_sessions_manager_id_idx',
      'manager_sessions_pkey',
      'manager_sessions_token_hash_key',
      'managers_email_lower_key',
      'managers_pkey',
      'managers_username_key',
      'media_runs_attachment_id_idx',
      'media_runs_conversation_id_idx',
      'media_runs_created_at_idx',
      'media_runs_pkey',
      'messages_channel_account_external_id_key',
      'messages_conversation_id_occurred_at_idx',
      'messages_held_at_idx',
      'messages_out_status_occurred_at_idx',
      'messages_pkey',
      'messages_queued_conversation_id_idx',
      'messages_reply_to_id_idx',
      'offers_pkey',
      'offers_search_id_rank_key',
      // Stage 10, part 61.
      'priority_hotel_photos_hotel_idx',
      'priority_hotel_photos_pkey',
      'priority_hotel_photos_room_idx',
      'priority_hotel_photos_storage_key_key',
      'priority_hotel_reads_next_at_idx',
      'priority_hotel_reads_pkey',
      'priority_hotel_rooms_hotel_id_booking_id_key',
      'priority_hotel_rooms_pkey',
      'priority_hotels_country_name_key',
      'priority_hotels_pkey',
      'prompts_key_active_key',
      'prompts_key_version_key',
      'prompts_pkey',
      'saved_deal_filters_manager_id_name_key',
      'saved_deal_filters_pkey',
      'searches_conversation_id_idx',
      'searches_created_at_idx',
      'searches_pkey',
      'searches_query_hash_created_at_idx',
      'settings_history_pkey',
      'settings_pkey',
      'supplier_countries_pkey',
      'supplier_countries_supplier_id_external_id_key',
      'supplier_departures_pkey',
      'supplier_departures_supplier_id_external_id_key',
      'supplier_errors_code_occurred_at_idx',
      'supplier_errors_occurred_at_idx',
      'supplier_errors_pkey',
      'supplier_errors_supplier_id_occurred_at_idx',
      'supplier_hotel_details_pkey',
      'supplier_hotel_details_supplier_id_external_id_key',
      'supplier_hotels_pkey',
      'supplier_hotels_supplier_id_country_idx',
      'supplier_hotels_supplier_id_external_id_key',
      'supplier_hotels_supplier_id_resort_idx',
      'supplier_meals_pkey',
      'supplier_meals_supplier_id_external_id_key',
      'supplier_resorts_pkey',
      'supplier_resorts_supplier_id_country_idx',
      'supplier_resorts_supplier_id_external_id_key',
      'supplier_routes_pkey',
      'supplier_routes_supplier_id_country_idx',
      'supplier_routes_supplier_id_departure_country_key',
      'suppliers_code_key',
      'suppliers_env_index_key',
      'suppliers_pkey',
      'system_alerts_kind_open_key',
      'system_alerts_opened_at_idx',
      'system_alerts_pkey',
      'tool_calls_ai_run_id_idx',
      'tool_calls_created_at_idx',
      'tool_calls_error_created_at_idx',
      'tool_calls_pkey',
      'whatsapp_accounts_pkey',
      'whatsapp_accounts_session_key',
      'whatsapp_contacts_account_lid_key',
      'whatsapp_contacts_pkey',
      'whatsapp_session_pkey',
    ]);
  });

  it('has the region of a town of the catalog, empty until a sync gives it (stage 10, part 3)', async () => {
    const columns = await db.execute<{
      column_name: string;
      data_type: string;
      is_nullable: string;
    }>(
      sql`SELECT column_name, data_type, is_nullable FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'supplier_resorts'
            AND column_name LIKE 'region%'
          ORDER BY column_name`,
    );

    expect(columns.rows).toEqual([
      { column_name: 'region_external_id', data_type: 'text', is_nullable: 'YES' },
      { column_name: 'region_latin_name', data_type: 'text', is_nullable: 'YES' },
      { column_name: 'region_name', data_type: 'text', is_nullable: 'YES' },
    ]);
  });

  it('keeps the indexes of sending to the rows they serve: outgoing, and still queued', async () => {
    const indexes = await db.execute<{ indexname: string; indexdef: string }>(
      sql`SELECT indexname, indexdef FROM pg_indexes
        WHERE schemaname = 'public'
          AND indexname IN ('messages_out_status_occurred_at_idx', 'messages_queued_conversation_id_idx')
        ORDER BY indexname`,
    );

    expect(indexes.rows).toEqual([
      {
        indexname: 'messages_out_status_occurred_at_idx',
        indexdef:
          "CREATE INDEX messages_out_status_occurred_at_idx ON public.messages USING btree (status, occurred_at) WHERE (direction = 'out'::text)",
      },
      {
        indexname: 'messages_queued_conversation_id_idx',
        indexdef:
          "CREATE INDEX messages_queued_conversation_id_idx ON public.messages USING btree (conversation_id) WHERE (status = 'queued'::text)",
      },
    ]);
  });

  it('survives a connection lost in the middle of a transaction', async () => {
    const failed = await rejection(
      withTransaction(pool, async (tx) => {
        await tx.insert(managers).values(newManager('f-manager'));
        // The server closes this very connection; the transaction cannot complete.
        await tx.execute(sql`SELECT pg_terminate_backend(pg_backend_pid())`);
      }),
    );

    // Drizzle reports the rollback it could not send; the driver's message is underneath.
    expect(failed).toBeInstanceOf(Error);
    expect((failed as Error).cause).toMatchObject({
      message: 'Connection terminated unexpectedly',
    });
    // The process is still here, the pool hands out a working connection, nothing was committed.
    expect(await db.select().from(managers)).toEqual([]);
  });

  it('keeps the connection after an error thrown by the work itself', async () => {
    const removed: unknown[] = [];
    pool.on('remove', (client) => removed.push(client));

    await rejection(
      withTransaction(pool, async (tx) => {
        await tx.insert(managers).values(newManager('g-manager'));
        throw new Error('business rule failed');
      }),
    );

    expect(await db.select().from(managers)).toEqual([]); // rolled back
    expect(removed).toEqual([]); // the connection went back to the pool as usable
  });

  it('returns the connection to the pool even when the transaction cannot begin', async () => {
    // A pool of one: a leaked connection would make every later query wait forever.
    const config = loadConfig({ DATABASE_URL: inject('databaseUrl'), DATABASE_POOL_MAX: '1' });
    const single = createPool(config, 'amin-test-single', () => undefined);
    try {
      for (let round = 0; round < 3; round += 1) {
        // Open the pool's one connection, then have the server close it while it sits idle;
        // the very next transaction is handed that dead connection and fails at BEGIN.
        await single.query('SELECT 1');
        await pool.query(
          "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name = 'amin-test-single' AND datname = current_database()",
        );
        await withTransaction(single, async (tx) => {
          await tx.execute(sql`SELECT 1`);
        }).catch(() => undefined);
      }

      expect((await single.query<{ one: number }>('SELECT 1 AS one')).rows).toEqual([{ one: 1 }]);
    } finally {
      await single.end();
    }
  });
});
