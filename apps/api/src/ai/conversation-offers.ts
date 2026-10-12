import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, getTableColumns, inArray, max, sql } from 'drizzle-orm';
import type pg from 'pg';
import { type Db, withTransaction } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import { conversationOffers, offers, suppliers } from '../db/schema.js';
import type { StoredOffer } from '../search/search-store.js';

/** The short number of an offer as the model sees it: `T1`, `T2`, … */
export const offerLabel = (number: number): string => `T${number}`;

/** The number of a label the model wrote (`T3`, `t3`, ` T3 `); undefined for anything else. */
export function offerNumberOf(label: string): number | undefined {
  const match = /^\s*[Tt](\d{1,9})\s*$/.exec(label);
  if (!match) return undefined;
  const number = Number(match[1]);
  return number >= 1 ? number : undefined;
}

/** An offer a conversation was shown, under its number. */
export type ShownOffer = StoredOffer & { number: number };

/**
 * The short numbers of the offers the AI showed a conversation (`conversation_offers`): the model
 * names an offer by them, never by its id, and a number means an offer only in its own
 * conversation. Numbers are given in the order of the results, after the conversation's highest one
 * still kept, under a lock of the conversation; an offer shown again keeps its number. The rows go
 * with their offers (30 days): a conversation silent that long may get a number again, for a new
 * offer — the turn's message lists what every number of the conversation means now.
 */
@Injectable()
export class ConversationOffers {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
  ) {}

  /** The numbers of `offerIds` in the conversation, giving the next ones to those without one. */
  async number(conversationId: string, offerIds: readonly string[]): Promise<Map<string, number>> {
    if (offerIds.length === 0) return new Map();
    return withTransaction(this.pool, async (tx) => {
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtext('amin.conversation_offers'), hashtext(${conversationId}))`,
      );
      const known = await tx
        .select({ offerId: conversationOffers.offerId, number: conversationOffers.number })
        .from(conversationOffers)
        .where(
          and(
            eq(conversationOffers.conversationId, conversationId),
            inArray(conversationOffers.offerId, [...offerIds]),
          ),
        );
      const numbers = new Map(known.map((row) => [row.offerId, row.number]));
      const fresh = [...new Set(offerIds)].filter((id) => !numbers.has(id));
      if (fresh.length === 0) return numbers;
      const [last] = await tx
        .select({ number: max(conversationOffers.number) })
        .from(conversationOffers)
        .where(eq(conversationOffers.conversationId, conversationId));
      const from = (last?.number ?? 0) + 1;
      const added = await tx
        .insert(conversationOffers)
        .values(fresh.map((offerId, index) => ({ conversationId, offerId, number: from + index })))
        .returning({ offerId: conversationOffers.offerId, number: conversationOffers.number });
      for (const row of added) numbers.set(row.offerId, row.number);
      return numbers;
    });
  }

  /** The offer of the conversation under `label`; undefined for a label it was never shown. */
  async find(conversationId: string, label: string): Promise<ShownOffer | undefined> {
    const number = offerNumberOf(label);
    if (number === undefined) return undefined;
    const [row] = await this.#shown()
      .where(
        and(
          eq(conversationOffers.conversationId, conversationId),
          eq(conversationOffers.number, number),
        ),
      )
      .limit(1);
    return row;
  }

  /** The last `limit` offers shown to the conversation, by number. */
  async latest(conversationId: string, limit: number): Promise<ShownOffer[]> {
    const rows = await this.#shown()
      .where(eq(conversationOffers.conversationId, conversationId))
      .orderBy(desc(conversationOffers.number))
      .limit(limit);
    return rows.reverse();
  }

  /** The offers shown, with their numbers and their suppliers' codes: one query, by the indexes. */
  #shown() {
    return this.db
      .select({
        ...getTableColumns(offers),
        supplierCode: suppliers.code,
        number: conversationOffers.number,
      })
      .from(conversationOffers)
      .innerJoin(offers, eq(offers.id, conversationOffers.offerId))
      .innerJoin(suppliers, eq(suppliers.id, offers.supplierId))
      .$dynamic();
  }
}
