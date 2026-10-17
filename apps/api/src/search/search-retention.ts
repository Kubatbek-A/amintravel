import { and, asc, eq, inArray, lt, notExists } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { findPgError, PgErrorCode } from '../db/errors.js';
import { leads, offers, searches } from '../db/schema.js';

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
 * searches: a run cut short leaves no offer without its search. The numbers the AI gave the offers
 * (`conversation_offers`) go with them.
 *
 * An offer a lead refers to stays, and its search with it: the batch is picked among the searches
 * none of whose offers a lead refers to (the offers of a search by `offers_search_id_rank_key`,
 * their leads by `leads_offer_id_idx`). The foreign key `leads.offer_id` is `ON DELETE RESTRICT`,
 * so a mistake here fails instead of removing what a lead shows. A search kept for its lead is
 * passed over by every later run: there are few leads, and the batch reads past them by
 * `searches_created_at_idx`.
 *
 * A lead made on an offer of the batch between its pick and the removal of its offers (the AI
 * makes leads at any time) makes that removal fail with 23001, as one statement: nothing of the
 * batch went. The batch is picked again — the search of the lead is no longer among it — instead
 * of the whole cleanup failing (stage 4, part 1 carry; stage 6, part 3). Each pick counts against
 * the batches of the run, so a run stays bounded however often it happens.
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
    const ofLeads = db
      .select({ id: leads.id })
      .from(leads)
      .innerJoin(offers, eq(offers.id, leads.offerId))
      .where(eq(offers.searchId, searches.id));
    const old = await db
      .select({ id: searches.id })
      .from(searches)
      .where(and(lt(searches.createdAt, before), notExists(ofLeads)))
      .orderBy(asc(searches.createdAt))
      .limit(limits.batch);
    if (old.length === 0) break;
    const ids = old.map((row) => row.id);
    // Counted from the command tags: RETURNING would ship every deleted id back just to count them.
    const removedOffers = await db
      .delete(offers)
      .where(inArray(offers.searchId, ids))
      .then(
        (removed) => removed,
        (error: unknown) => {
          // A lead came meanwhile: nothing of the batch went; pick it again without its search.
          if (findPgError(error)?.code === PgErrorCode.restrictViolation) return undefined;
          throw error;
        },
      );
    if (removedOffers === undefined) continue;
    const removedSearches = await db.delete(searches).where(inArray(searches.id, ids));
    result.offers += removedOffers.rowCount ?? 0;
    result.searches += removedSearches.rowCount ?? 0;
    if (old.length < limits.batch) break;
  }
  return result;
}
