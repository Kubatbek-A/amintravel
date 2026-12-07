import { randomUUID } from 'node:crypto';
import type pg from 'pg';

const QUERY = { departure: 'Бишкек', country: 'Турция' };

/**
 * Rows of the tables as they stood before migration 0046, by plain SQL: a test of the transfer
 * writes them into a database that does not have the new columns yet.
 */
export class DealSeed {
  #supplierId: string | undefined;
  #searchId: string | undefined;
  #rank = 0;

  constructor(private readonly client: pg.Client) {}

  async customer(values: { erasedAt?: Date } = {}): Promise<string> {
    const { rows } = await this.client.query<{ id: string }>(
      'INSERT INTO customers (erased_at) VALUES ($1) RETURNING id',
      [values.erasedAt ?? null],
    );
    return rows[0]!.id;
  }

  async manager(): Promise<string> {
    // A database migrated before 0113 (stage 10, part 56) has an email and no username.
    const named = await this.client.query(
      "SELECT 1 FROM information_schema.columns WHERE table_name = 'managers' AND column_name = 'username'",
    );
    const { rows } = await this.client.query<{ id: string }>(
      `INSERT INTO managers (${named.rowCount === 0 ? 'email' : 'username'}, name, password_hash, role)
       VALUES ($1, 'Менеджер', 'x', 'manager') RETURNING id`,
      [
        named.rowCount === 0
          ? `seed-${randomUUID()}@example.test`
          : `seed-${randomUUID().slice(0, 13)}`,
      ],
    );
    return rows[0]!.id;
  }

  async conversation(
    customerId: string,
    values: {
      channel?: 'whatsapp' | 'instagram';
      preexisting?: boolean;
      createdAt?: Date;
      lastCustomerMessageAt?: Date | null;
      assignedManagerId?: string;
    } = {},
  ): Promise<string> {
    const { rows } = await this.client.query<{ id: string }>(
      `INSERT INTO conversations
         (customer_id, channel, mode, preexisting, created_at, last_customer_message_at,
          last_message_at, assigned_manager_id)
       VALUES ($1, $2, 'ai', $3, $4, $5, $5, $6) RETURNING id`,
      [
        customerId,
        values.channel ?? 'whatsapp',
        values.preexisting ?? false,
        values.createdAt ?? new Date('2026-01-01T00:00:00Z'),
        values.lastCustomerMessageAt ?? null,
        values.assignedManagerId ?? null,
      ],
    );
    return rows[0]!.id;
  }

  /** An offer of a search of this seed. */
  async offer(
    values: { checkIn?: string; nights?: number; resortName?: string } = {},
  ): Promise<string> {
    if (this.#supplierId === undefined) {
      const supplier = await this.client.query<{ id: string }>(
        "SELECT id FROM suppliers WHERE code = 'kompas'",
      );
      this.#supplierId = supplier.rows[0]!.id;
      const search = await this.client.query<{ id: string }>(
        `INSERT INTO searches (query, query_hash, partial, result_count, supplier_results, duration_ms)
         VALUES ($1, $2, false, 1, '[]', 10) RETURNING id`,
        [JSON.stringify(QUERY), `seed-${randomUUID()}`],
      );
      this.#searchId = search.rows[0]!.id;
    }
    const { rows } = await this.client.query<{ id: string }>(
      `INSERT INTO offers
         (search_id, rank, supplier_id, external_offer_id, request, hotel_external_id, hotel_name,
          resort_external_id, resort_name, room, meal, check_in, nights, adults, price, currency,
          hotel_availability, flight_there, flight_back, raw)
       VALUES ($1, $2, $3, '0x1', '{}', '1', 'Hotel', '2', $4, 'STD', 'AI', $5, $6, 2, 1000, 'USD',
               'yes', 'yes', 'yes', '{}')
       RETURNING id`,
      [
        this.#searchId,
        (this.#rank += 1),
        this.#supplierId,
        values.resortName ?? 'Кемер',
        values.checkIn ?? '2030-06-01',
        values.nights ?? 7,
      ],
    );
    return rows[0]!.id;
  }

  async lead(
    customerId: string,
    conversationId: string,
    values: {
      status?: 'new' | 'in_progress' | 'booked' | 'paid' | 'cancelled';
      createdAt?: Date;
      offerId?: string;
      checkIn?: string;
      nights?: number;
      resortName?: string;
      priceAtSearch?: number;
      priceAtRecheck?: number | null;
      assignedManagerId?: string;
    } = {},
  ): Promise<string> {
    const offerId =
      values.offerId ??
      (await this.offer({
        checkIn: values.checkIn,
        nights: values.nights,
        resortName: values.resortName,
      }));
    const recheck = values.priceAtRecheck === undefined ? 1_000 : values.priceAtRecheck;
    const at = values.createdAt ?? new Date('2026-02-01T00:00:00Z');
    const { rows } = await this.client.query<{ id: string }>(
      `INSERT INTO leads
         (conversation_id, customer_id, offer_id, source, status, price_at_search, price_at_recheck,
          recheck_status, currency, customer_name, assigned_manager_id, created_at, updated_at)
       VALUES ($1, $2, $3, 'ai', $4, $5, $6, $7, 'USD', 'Айгуль', $8, $9, $9) RETURNING id`,
      [
        conversationId,
        customerId,
        offerId,
        values.status ?? 'new',
        values.priceAtSearch ?? 900,
        recheck,
        recheck === null ? 'unavailable' : 'same',
        values.assignedManagerId ?? null,
        at,
      ],
    );
    return rows[0]!.id;
  }

  async leadEvent(leadId: string, from: string | null, to: string, at: Date): Promise<void> {
    await this.client.query(
      'INSERT INTO lead_events (lead_id, from_status, to_status, created_at) VALUES ($1, $2, $3, $4)',
      [leadId, from, to, at],
    );
  }
}
