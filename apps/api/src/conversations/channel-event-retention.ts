import { asc, inArray, lt } from 'drizzle-orm';
import type { Db } from '../db/client.js';
import { channelEvents } from '../db/schema.js';

/**
 * The events of the channels are kept this long (stage 3 plan, section 7): enough to look into an
 * event and to send a job of `dead-letter` back to work within a month; the messages themselves
 * stay in `messages`.
 */
export const CHANNEL_EVENT_RETENTION_DAYS = 30;

/**
 * How much one cleanup removes: CHANNEL_EVENT_RETENTION_BATCH rows per statement, at most
 * CHANNEL_EVENT_RETENTION_MAX_BATCHES statements per run (100 000 rows). The cleanup runs every 15
 * minutes; a test number brings a few hundred events a day, a working one a few thousand.
 */
export const CHANNEL_EVENT_RETENTION_BATCH = 5_000;
export const CHANNEL_EVENT_RETENTION_MAX_BATCHES = 20;

export interface ChannelEventRetentionLimits {
  batch: number;
  maxBatches: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Removes the events received more than CHANNEL_EVENT_RETENTION_DAYS ago, oldest first, in bounded
 * batches picked by `channel_events_received_at_idx`. Returns how many rows went.
 */
export async function removeOldChannelEvents(
  db: Db,
  now: Date,
  limits: ChannelEventRetentionLimits = {
    batch: CHANNEL_EVENT_RETENTION_BATCH,
    maxBatches: CHANNEL_EVENT_RETENTION_MAX_BATCHES,
  },
): Promise<number> {
  const before = new Date(now.getTime() - CHANNEL_EVENT_RETENTION_DAYS * DAY_MS);
  let removed = 0;
  for (let batch = 0; batch < limits.maxBatches; batch += 1) {
    const old = db
      .select({ id: channelEvents.id })
      .from(channelEvents)
      .where(lt(channelEvents.receivedAt, before))
      .orderBy(asc(channelEvents.receivedAt))
      .limit(limits.batch);
    // Counted from the command tag: RETURNING would ship every deleted id back just to count them.
    const result = await db.delete(channelEvents).where(inArray(channelEvents.id, old));
    const count = result.rowCount ?? 0;
    removed += count;
    if (count < limits.batch) break;
  }
  return removed;
}
