import { asc, inArray, lt } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { offers, searches } from '../db/schema.js';

/** Searches and their offers are kept this long (stage 2 plan, section 3). */
export const SEARCH_RETENTION_DAYS = 30;

/**
 * How much one cleanup removes: SEARCH_RETENTION_BATCH searches with their offers per pair of
 * statements (a search has at most a few thousand offers, so a statement stays well within the
 * statement timeout), at most SEARCH_RETENTION_MAX_BATCHES pairs per run. The cleanup runs every
 * 15 minutes, so a backlog — the first run after a long stop — goes away over a few runs instead
 * of one long one.
 */
export const SEARCH_RETENTION_BATCH = 20;
export const SEARCH_RETENTION_MAX_BATCHES = 50;

export interface SearchRetentionLimits {
  batch: number;
  maxBatches: number;
}

export interface SearchRetentionResult {
  searches: number;
  offers: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Removes the searches older than SEARCH_RETENTION_DAYS with their offers, oldest first, in bounded
 * batches. The offers go first, by their search (the index `offers_search_id_rank_key`), then the
 * searches: a run cut short leaves no offer without its search.
 *
 * Stage 4 (leads): an offer a lead refers to must stay, and its search with it. Then the batch is
 * picked among the searches none of whose offers a lead refers to (`AND NOT EXISTS (SELECT 1 FROM
 * leads JOIN offers ON offers.id = leads.offer_id WHERE offers.search_id = searches.id)`), and the
 * foreign key `leads.offer_id` is `ON DELETE RESTRICT`, so a mistake here fails instead of removing
 * what a lead shows.
 */
export async function removeOldSearches(
  db: Db,
  now: Date,
  limits: SearchRetentionLimits = {
    batch: SEARCH_RETENTION_BATCH,
    maxBatches: SEARCH_RETENTION_MAX_BATCHES,
  },
): Promise<SearchRetentionResult> {
  const before = new Date(now.getTime() - SEARCH_RETENTION_DAYS * DAY_MS);
  const result: SearchRetentionResult = { searches: 0, offers: 0 };
  for (let batch = 0; batch < limits.maxBatches; batch += 1) {
    const old = await db
      .select({ id: searches.id })
      .from(searches)
      .where(lt(searches.createdAt, before))
      .orderBy(asc(searches.createdAt))
      .limit(limits.batch);
    if (old.length === 0) break;
    const ids = old.map((row) => row.id);
    // Counted from the command tags: RETURNING would ship every deleted id back just to count them.
    const removedOffers = await db.delete(offers).where(inArray(offers.searchId, ids));
    const removedSearches = await db.delete(searches).where(inArray(searches.id, ids));
    result.offers += removedOffers.rowCount ?? 0;
    result.searches += removedSearches.rowCount ?? 0;
    if (old.length < limits.batch) break;
  }
  return result;
}
