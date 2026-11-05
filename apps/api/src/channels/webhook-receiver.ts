import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { withoutCustomerData } from '../conversations/data-error.js';
import { withTransaction } from '../db/client.js';
import { DATABASE_POOL } from '../db/database.module.js';
import { channelEvents } from '../db/schema.js';
import { QueueService } from '../queue/queue.module.js';
import { webhookProcessQueue } from '../queue/queues.js';
import type { ChannelIntake, WebhookDelivery, WebhookQuery } from './channel-intake.js';
import { DroppedChannelEvents } from './dropped-channel-events.js';

/** The intakes of the channels the web role takes webhooks for. */
export const CHANNEL_INTAKES = Symbol('CHANNEL_INTAKES');

/**
 * What became of a webhook: `stored` — kept with its job; `repeated` — kept before, nothing
 * written; `dropped` — counted only; `unauthorized` — a wrong or missing signature;
 * `unknown-channel` — no channel of that name.
 */
export type WebhookOutcome = 'stored' | 'repeated' | 'dropped' | 'unauthorized' | 'unknown-channel';

/**
 * Takes a channel's webhook (spec, section 8 «Общее»: the handler only stores the event and queues
 * its job, then answers at once). The channel's intake checks the signature and the allow-list
 * first; only an admitted event is written — the event and its `webhook.process` job in one short
 * transaction, once whatever the channel repeats. A dropped event costs no query: it is counted.
 * The log names our id of a stored event and its kind, never anything of its content.
 */
@Injectable()
export class WebhookReceiver {
  readonly #intakes: ReadonlyMap<string, ChannelIntake>;

  constructor(
    @Inject(CHANNEL_INTAKES) intakes: readonly ChannelIntake[],
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    private readonly queue: QueueService,
    private readonly dropped: DroppedChannelEvents,
    @InjectPinoLogger(WebhookReceiver.name) private readonly logger: PinoLogger,
  ) {
    this.#intakes = new Map(intakes.map((intake) => [intake.channel, intake]));
  }

  /**
   * The check of a channel's webhook address (Instagram): the text to answer with; `forbidden` — a
   * wrong word; `unknown-channel` — no channel of that name, or one without such a check. Nothing
   * of the query is logged: it holds the word.
   */
  handshake(
    channel: string,
    query: WebhookQuery,
  ): { challenge: string } | 'forbidden' | 'unknown-channel' {
    const intake = this.#intakes.get(channel);
    if (intake?.handshake === undefined) return 'unknown-channel';
    const challenge = intake.handshake(query);
    return challenge === null ? 'forbidden' : { challenge };
  }

  async receive(channel: string, delivery: WebhookDelivery): Promise<WebhookOutcome> {
    const intake = this.#intakes.get(channel);
    if (intake === undefined) return 'unknown-channel';
    const reception = await intake.receive(delivery);
    switch (reception.outcome) {
      case 'unauthorized':
        // Counted, so a wrong key shows; the request itself is not logged (isChannelWebhook).
        this.dropped.count(intake.channel, 'other', 'unauthorized');
        return 'unauthorized';
      case 'dropped':
        this.dropped.count(intake.channel, reception.event, reception.reason);
        return 'dropped';
      case 'admitted':
        break;
    }
    const eventId = await withoutCustomerData('store a channel event', () =>
      withTransaction(this.pool, async (tx) => {
        const [row] = await tx
          .insert(channelEvents)
          .values({
            channel: intake.channel,
            sourceId: reception.sourceId,
            event: reception.event,
            payload: reception.payload,
          })
          .onConflictDoNothing({ target: [channelEvents.channel, channelEvents.sourceId] })
          .returning({ id: channelEvents.id });
        if (row === undefined) return undefined;
        await this.queue.enqueue(webhookProcessQueue, { eventId: row.id }, { tx });
        return row.id;
      }),
    );
    if (eventId === undefined) {
      this.logger.debug(
        { channel: intake.channel, event: reception.event },
        'channel event repeated',
      );
      return 'repeated';
    }
    this.logger.info(
      { channel: intake.channel, eventId, event: reception.event },
      'channel event stored',
    );
    return 'stored';
  }
}
