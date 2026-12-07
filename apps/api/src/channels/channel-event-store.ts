import type pg from 'pg';
import { withoutCustomerData } from '../conversations/data-error.js';
import { withTransaction } from '../db/client.js';
import { type AccountId, type Channel, channelEvents } from '../db/schema.js';
import type { QueueService } from '../queue/queue.module.js';
import { webhookProcessQueue } from '../queue/queues.js';

/** An event of a channel as it is kept: what WebhookReceiver writes for an admitted webhook. */
export interface ChannelEventToStore {
  channel: Channel;
  /** The channel's own id of the event: an event is kept once per channel and id. */
  sourceId: string;
  event: string;
  payload: Record<string, unknown>;
  /** The number whose session sent it (stage 10, part 54); none — the first. */
  account?: AccountId;
}

/**
 * Keeps one event of a channel with its `webhook.process` job, in one short transaction, once
 * whatever the channel repeats (the unique `(channel, account, source_id)` of `channel_events`). Our id of the
 * event when it was stored; undefined when it was kept before and nothing was written. Used by the
 * webhook (WebhookReceiver) and by the poll of Instagram (InstagramPoller): one way in for both.
 * Logs nothing; an error names nothing of the content (withoutCustomerData).
 */
export function storeChannelEvent(
  pool: pg.Pool,
  queue: QueueService,
  event: ChannelEventToStore,
): Promise<string | undefined> {
  return withoutCustomerData('store a channel event', () =>
    withTransaction(pool, async (tx) => {
      const [row] = await tx
        .insert(channelEvents)
        .values({
          channel: event.channel,
          account: event.account ?? 1,
          sourceId: event.sourceId,
          event: event.event,
          payload: event.payload,
        })
        .onConflictDoNothing({
          target: [channelEvents.channel, channelEvents.account, channelEvents.sourceId],
        })
        .returning({ id: channelEvents.id });
      if (row === undefined) return undefined;
      await queue.enqueue(webhookProcessQueue, { eventId: row.id }, { tx });
      return row.id;
    }),
  );
}
