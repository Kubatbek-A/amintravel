import { Inject, Injectable } from '@nestjs/common';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { ConversationsStore } from '../conversations/conversations-store.js';
import { MessageChanges } from '../conversations/message-changes.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { type AccountId, attachments, type Channel, channelEvents } from '../db/schema.js';
import { QueueService } from '../queue/queue.module.js';
import { mediaFetchQueue } from '../queue/queues.js';
import { TerminalJobError } from '../queue/terminal-job-error.js';
import { SettingsService } from '../settings/settings.service.js';
import {
  CHANNEL_GATEWAYS,
  ChannelCallError,
  ChannelEventShapeError,
  type ChannelGateway,
  type ChannelUpdate,
} from './channel-gateway.js';
import { isLateMessage } from './late-message.js';

/**
 * How long a change of a message that is not stored yet (an edit, a deletion, a receipt or a
 * reaction that overtook its message: a passing failure holds `message.any` back for 5–40 s) is
 * retried: its event is younger than this. Older, or on the last attempt, it changes nothing.
 */
export const MISSING_RETRY_WINDOW_MS = 2 * 60_000;

/**
 * A change of a message that is not stored yet, while its event is young: the job is retried (stage
 * 3, part 2 «Переносы»). Names our id of the event only.
 */
export class ChannelEventNotReadyError extends Error {
  override readonly name = 'ChannelEventNotReadyError';

  constructor(eventId: string) {
    super(`the message the channel event ${eventId} changes is not stored yet`);
  }
}

/** The changes of a stored message that find none while it is still on its way. */
const CHANGES: readonly ChannelUpdate['kind'][] = ['edit', 'revoke', 'status', 'reaction'];

/**
 * `webhook.process` (spec, section 10): reads one stored channel event into the conversations.
 * The channel's gateway says what the event means; the conversations layer writes it — once, for
 * a contact the allow-list has (its own check, the second line after the intake's). A message with
 * files gets a `media.fetch` job per file. The event is marked processed at the end; until then a
 * retry applies it again, which changes nothing that was applied (every write is idempotent).
 *
 * A change of a message that is not stored (an edit or a receipt that overtook its message, or of
 * a message never admitted) is retried while the event is young (MISSING_RETRY_WINDOW_MS), but not
 * on the last attempt: then it changes nothing and the outcome is logged. A message of the customer
 * older than `whatsapp.maxReplyAgeMinutes` when it is stored is `late`: the AI does not answer it
 * (ConversationsStore marks the conversation for a manager). An event of a form the gateway does
 * not read goes to «Ошибки» at once, named by our id. The log names our id of the event, the kind
 * of update and its outcome — nothing of the content. A message the gateway does not add
 * (`dropped`) is such a line too, with why (stage 5, part 6c: a message lost after the number was
 * linked again had been dropped without a word).
 *
 * `replay` reads an event that was processed already once more, the same way (stage 3, part 4c:
 * «Обновить» of the «Диалоги» section) — for an event whose message is not stored (a fault of the
 * code then, a LID not known yet). Every write is idempotent, so a message stored meanwhile is not
 * stored twice.
 */
@Injectable()
export class ChannelEventProcessor {
  readonly #gateways: ReadonlyMap<string, ChannelGateway>;

  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(CHANNEL_GATEWAYS) gateways: readonly ChannelGateway[],
    private readonly store: ConversationsStore,
    private readonly changes: MessageChanges,
    private readonly queue: QueueService,
    private readonly settings: SettingsService,
    @InjectPinoLogger(ChannelEventProcessor.name) private readonly logger: PinoLogger,
  ) {
    this.#gateways = new Map(gateways.map((gateway) => [gateway.channel, gateway]));
  }

  /** `lastAttempt`: no retry follows, so a change of a message not stored is given up. */
  async process(eventId: string, lastAttempt = false): Promise<void> {
    await this.#process(eventId, lastAttempt, false);
  }

  /**
   * Reads the event again, processed or not, as its last attempt (nothing is retried). True when a
   * message of it was stored now — not when it was stored before, or the event brings none.
   */
  async replay(eventId: string): Promise<boolean> {
    return (await this.#process(eventId, true, true)).includes('created');
  }

  /** What the event's updates came to; `again`: an event processed before is read once more. */
  async #process(eventId: string, lastAttempt: boolean, again: boolean): Promise<string[]> {
    const [event] = await this.db
      .select({
        id: channelEvents.id,
        channel: channelEvents.channel,
        account: channelEvents.account,
        event: channelEvents.event,
        payload: channelEvents.payload,
        receivedAt: channelEvents.receivedAt,
        processedAt: channelEvents.processedAt,
      })
      .from(channelEvents)
      .where(eq(channelEvents.id, eventId));
    if (event === undefined) {
      // Removed by the cleanup (30 days) while its job waited: nothing left to read.
      this.logger.warn({ eventId }, 'channel event skipped: not stored');
      return [];
    }
    if (event.processedAt !== null && !again) return [];
    const gateway = this.#gateways.get(event.channel);
    if (gateway === undefined) {
      throw new TerminalJobError(new Error(`the channel ${event.channel} has no gateway`));
    }
    let updates: readonly ChannelUpdate[];
    try {
      updates = await gateway.interpret({
        id: event.id,
        event: event.event,
        payload: event.payload,
        receivedAt: event.receivedAt,
        account: event.account,
      });
    } catch (error) {
      if (error instanceof ChannelEventShapeError) throw new TerminalJobError(error);
      // A failure of the database is retried; its text may repeat what was asked about.
      throw new ChannelCallError('read the event', error);
    }
    let notYet = false;
    const outcomes: string[] = [];
    for (const update of updates) {
      const outcome = await this.#apply(event.id, update, gateway, event.account);
      outcomes.push(outcome);
      this.logger.info(
        { eventId, update: update.kind, outcome, ...(again ? { again } : {}) },
        'channel event applied',
      );
      if (outcome === 'missing' && CHANGES.includes(update.kind)) notYet = true;
    }
    if (
      notYet &&
      !lastAttempt &&
      Date.now() - event.receivedAt.getTime() < MISSING_RETRY_WINDOW_MS
    ) {
      // Whatever was applied stays: a retry applies it again and changes nothing.
      throw new ChannelEventNotReadyError(eventId);
    }
    await this.db
      .update(channelEvents)
      .set({ processedAt: sql`now()` })
      .where(and(eq(channelEvents.id, eventId), isNull(channelEvents.processedAt)));
    return outcomes;
  }

  async #apply(
    eventId: string,
    update: ChannelUpdate,
    gateway: ChannelGateway,
    account: AccountId,
  ): Promise<string> {
    switch (update.kind) {
      case 'inbound':
      case 'from-phone': {
        const result =
          update.kind === 'inbound'
            ? await this.store.recordInbound({
                ...update.message,
                ...((await this.#late(update.message.channel, update.message.occurredAt))
                  ? { late: true }
                  : {}),
              })
            : await this.store.recordFromPhone(update.message);
        if (result.outcome === 'refused') return result.outcome;
        if (result.otherCustomers !== undefined) {
          // The number is one customer's, the LID another's: a manager merges them (spec, 4).
          this.logger.warn(
            { eventId, customerId: result.customerId, otherCustomers: result.otherCustomers },
            'customer identities name other customers',
          );
        }
        await this.#fetchFiles(result.messageId, eventId);
        return result.outcome;
      }
      case 'edit':
        return this.changes.recordEdit(update.ref, update.text, update.editedAt);
      case 'revoke':
        return this.changes.recordRevoke(update.ref, update.revokedAt);
      case 'status':
        return this.changes.recordStatus(update.ref, update.status, update.error);
      case 'reaction':
        return this.changes.recordReaction(update.ref, update.emoji, update.reactedAt);
      case 'connected':
        await gateway.connected?.(update.at, account);
        return 'noted';
      case 'unpaired':
        await gateway.unpaired?.(update.at, account);
        return 'noted';
      case 'dropped':
        // Nothing is written: the line of the log says why. The chat of an exception of «Отвечать
        // всем» is kept nowhere (stage 6, part 5): its event goes too.
        if (update.reason === 'excluded') {
          await this.db.delete(channelEvents).where(eq(channelEvents.id, eventId));
        }
        return update.reason;
    }
  }

  /** Whether a message of the customer written at `occurredAt` is too old for the AI to answer. */
  async #late(channel: Channel, occurredAt: Date): Promise<boolean> {
    const [whatsapp, instagram] = await Promise.all([
      this.settings.get('whatsapp.maxReplyAgeMinutes'),
      this.settings.get('instagram.maxReplyAgeMinutes'),
    ]);
    return isLateMessage(channel, occurredAt, { whatsapp, instagram });
  }

  /**
   * A `media.fetch` job for every file of the message not stored yet — also for a repeated
   * message, whose first event's jobs may have failed. One job per file at a time (the queue's
   * `exclusive` policy by the file's id).
   */
  async #fetchFiles(messageId: string, eventId: string): Promise<void> {
    const pending = await this.db
      .select({ id: attachments.id })
      .from(attachments)
      .where(and(eq(attachments.messageId, messageId), eq(attachments.status, 'pending')));
    for (const file of pending) {
      await this.queue.enqueue(
        mediaFetchQueue,
        { attachmentId: file.id, eventId },
        { singletonKey: file.id },
      );
    }
  }
}
