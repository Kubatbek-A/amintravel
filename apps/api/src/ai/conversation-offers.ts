import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, getTableColumns, inArray, isNotNull, max, sql } from 'drizzle-orm';
import type pg from 'pg';
import { type Db, withTransaction } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import { conversationOffers, messages, offers, searches, suppliers } from '../db/schema.js';
import type { StoredOffer } from '../search/search-store.js';

/**
 * The short number of an offer as the customer and the model see it (stage 6, part 5d): `№1`,
 * `№2`, … — its place in its list, from 1 in every list.
 */
export const offerLabel = (index: number): string => `№${index}`;

/**
 * What the model names an offer by: `index` — a place in a list (`№3`, `3`, `#3`), of the current
 * list unless the call names another; `number` — the number of the conversation as the labels of
 * stage 4 wrote it (`T3`, also with the Cyrillic Т): the history of a conversation older than this
 * part still says «T3», and the number underneath is the same one.
 */
export type OfferRef = { kind: 'index'; index: number } | { kind: 'number'; number: number };

/** The reference a label the model wrote means (`№3`, ` 3 `, `T3`, `т3`); undefined for anything else. */
export function offerRef(label: string): OfferRef | undefined {
  const legacy = /^\s*[TtТт](\d{1,9})\s*$/u.exec(label);
  if (legacy) {
    const number = Number(legacy[1]);
    return number >= 1 ? { kind: 'number', number } : undefined;
  }
  const place = /^\s*(?:№|#)?\s?(\d{1,9})\s*$/u.exec(label);
  if (!place) return undefined;
  const index = Number(place[1]);
  return index >= 1 ? { kind: 'index', index } : undefined;
}

/** What a row of `conversation_offers` brings to the placing: its number, its search, when shown. */
export interface Numbered {
  number: number;
  searchId: string;
  /** When the offer was shown last; none in the worlds of the tests (the numbers order the lists). */
  shownAt?: Date;
}

/** Where an offer stands among the lists a conversation was shown (placeOffers). */
export interface Placed {
  /** The list — one call of `search_tours`: 1 — the first shown to the conversation, 2 — the next, … */
  list: number;
  /** The place in the list, from 1: what the customer and the model name the offer by (`№3`). */
  index: number;
  /** The list shown last: a number without a list means an offer of it. */
  current: boolean;
}

/**
 * Places the offers a conversation was shown into their lists (stage 6, part 5d): a list is the
 * offers of one search — the numbers of one call of `search_tours` — in the order of their numbers;
 * the lists are counted from the first shown (by their lowest number); the current list is the one
 * shown last (`shownAt`; without it, or at a tie — the one of the highest number). The customer
 * sees «№1, №2, …» in every list, while the number of the conversation (`conversation_offers.number`,
 * unique) stays underneath: the code never confuses the №2 of one list with the №2 of another.
 */
export function placeOffers<T extends Numbered>(rows: readonly T[]): (T & Placed)[] {
  const lists: { rows: T[]; shownAt: number }[] = [];
  const bySearch = new Map<string, (typeof lists)[number]>();
  for (const row of [...rows].sort((a, b) => a.number - b.number)) {
    let list = bySearch.get(row.searchId);
    if (list === undefined) {
      list = { rows: [], shownAt: 0 };
      bySearch.set(row.searchId, list);
      lists.push(list);
    }
    list.rows.push(row);
    list.shownAt = Math.max(list.shownAt, row.shownAt?.getTime() ?? 0);
  }
  let current = lists.length - 1;
  for (let at = 0; at < lists.length; at += 1) {
    if (lists[at]!.shownAt > lists[current]!.shownAt) current = at;
  }
  return lists.flatMap((list, at) =>
    list.rows.map((row, index) => ({
      ...row,
      list: at + 1,
      index: index + 1,
      current: at === current,
    })),
  );
}

/**
 * The offer `label` means among `placed`: by its place in the current list — or in `list`, when
 * the model names one — or by its number of the conversation (`T3`); undefined when there is none.
 */
export function findPlaced<T extends { number: number } & Placed>(
  placed: readonly T[],
  label: string,
  list: number | null = null,
): T | undefined {
  const ref = offerRef(label);
  if (ref === undefined) return undefined;
  if (ref.kind === 'number') return placed.find((offer) => offer.number === ref.number);
  return placed.find(
    (offer) => offer.index === ref.index && (list === null ? offer.current : offer.list === list),
  );
}

/** The offers of the current list, by their places (stage 6, part 5g). */
export function currentPlaced<T extends Placed>(placed: readonly T[]): T[] {
  return placed.filter((offer) => offer.current);
}

/**
 * The offers of the turn's message, at most `limit`: the current list first (cut to `limit`), then
 * the earlier lists, the latest first, each whole while it fits — a list cut in the middle would
 * tell the model wrong numbers.
 */
export function latestPlaced<T extends Placed>(placed: readonly T[], limit: number): T[] {
  const lists = new Map<number, T[]>();
  for (const offer of placed) {
    const rows = lists.get(offer.list) ?? [];
    rows.push(offer);
    lists.set(offer.list, rows);
  }
  const order = [...lists.keys()].sort((a, b) => b - a);
  const current = placed.find((offer) => offer.current)?.list;
  if (current !== undefined) {
    order.splice(order.indexOf(current), 1);
    order.unshift(current);
  }
  const out: T[] = [];
  for (const list of order) {
    const rows = lists.get(list)!;
    if (out.length === 0) out.push(...rows.slice(0, limit));
    else if (out.length + rows.length <= limit) out.push(...rows);
    else break;
  }
  return out;
}

/** An offer a conversation was shown, under its number and its place in its list. */
export type ShownOffer = StoredOffer & {
  number: number;
  /** The country its search asked for: the stop of a direction reads it (part 5l). */
  searchCountry?: string | null;
} & Placed;

/**
 * The numbers of the offers the AI showed a conversation (`conversation_offers`): the model names an
 * offer by its place in a list (№3; the number of the conversation underneath is unique), never by
 * its id, and a number means an offer only in its own conversation. Numbers are given in the order
 * of the results, after the conversation's highest one still kept, under a lock of the
 * conversation; an offer shown again keeps its number and is marked shown now (its list becomes the
 * current one). The rows go with their offers (30 days): a conversation silent that long may get a
 * number again, for a new offer — the turn's message lists what every number means now.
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
      if (known.length > 0) {
        // Shown again: the list of these offers is the current one from now on.
        await tx
          .update(conversationOffers)
          .set({ shownAt: sql`now()` })
          .where(
            and(
              eq(conversationOffers.conversationId, conversationId),
              inArray(
                conversationOffers.offerId,
                known.map((row) => row.offerId),
              ),
            ),
          );
      }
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

  /**
   * The offer of the conversation under `label`: a place in the current list (`№3`), in `list`, or
   * a number of the conversation (`T3`); undefined for one it was never shown.
   */
  async find(
    conversationId: string,
    label: string,
    list: number | null = null,
  ): Promise<ShownOffer | undefined> {
    if (offerRef(label) === undefined) return undefined;
    return findPlaced(await this.all(conversationId), label, list);
  }

  /**
   * The current list of the conversation — the one shown last — by its places, №1 first (stage 6,
   * part 5g): the list a tool gives the model and the customer right after numbering its offers.
   */
  async current(conversationId: string): Promise<ShownOffer[]> {
    return currentPlaced(await this.all(conversationId));
  }

  /**
   * The parts of the list the conversation got last, in order (stage 10, part 40 — the task of
   * 30.11, point 3: a list numbered by a turn whose reply never went — the customer wrote meanwhile,
   * the turn started over — was taken for one the customer had seen): the messages of text of the
   * AI that went with a reply as its list (`part_of`, OutgoingMessages), neither failed nor cancelled, of the latest
   * reply that had them; null — none.
   */
  async sentList(conversationId: string): Promise<string[] | null> {
    const ofList = and(
      eq(messages.conversationId, conversationId),
      eq(messages.author, 'ai'),
      eq(messages.type, 'text'),
      isNotNull(messages.partOf),
      // Gone or going (stage 10, part 40): neither failed nor cancelled — a manager's reply, the channel down, `human`.
      inArray(messages.status, ['queued', 'sent', 'delivered', 'read']),
    );
    const [last] = await this.db
      .select({ partOf: messages.partOf })
      .from(messages)
      .where(ofList)
      .orderBy(desc(messages.occurredAt), desc(messages.id))
      .limit(1);
    if (last?.partOf == null) return null;
    const rows = await this.db
      .select({ text: messages.text })
      .from(messages)
      .where(and(ofList, eq(messages.partOf, last.partOf)))
      .orderBy(asc(messages.occurredAt), asc(messages.id));
    return rows.map((row) => row.text ?? '');
  }

  /** The offers of the turn's message: the current list first, then the earlier ones (latestPlaced). */
  async latest(conversationId: string, limit: number): Promise<ShownOffer[]> {
    return latestPlaced(await this.all(conversationId), limit);
  }

  /** Every offer the conversation was shown, placed in its lists: one query, by the index. */
  async all(conversationId: string): Promise<ShownOffer[]> {
    const rows = await this.db
      .select({
        ...getTableColumns(offers),
        supplierCode: suppliers.code,
        number: conversationOffers.number,
        shownAt: conversationOffers.shownAt,
        searchCountry: sql<string | null>`${searches.query}->>'country'`,
      })
      .from(conversationOffers)
      .innerJoin(offers, eq(offers.id, conversationOffers.offerId))
      .innerJoin(suppliers, eq(suppliers.id, offers.supplierId))
      .leftJoin(searches, eq(searches.id, offers.searchId))
      .where(eq(conversationOffers.conversationId, conversationId))
      .orderBy(asc(conversationOffers.number));
    return placeOffers(rows);
  }
}
