import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { ContactAllowList } from '../conversations/contact-allow-list.js';
import { withoutCustomerData } from '../conversations/data-error.js';
import { MESSAGE_ERROR_MAX_LENGTH } from '../conversations/message-changes.js';
import { type Db, type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import { conversations, customerIdentities, messages } from '../db/schema.js';
import { QueueService } from '../queue/queue.module.js';
import { messageSendQueue } from '../queue/queues.js';
import { TerminalJobError } from '../queue/terminal-job-error.js';
import {
  CHANNEL_GATEWAYS,
  ChannelCallError,
  type ChannelGateway,
  ChannelSendError,
  type OutgoingMessage,
} from './channel-gateway.js';
import { nextSendAt, type SendPace } from './send-pace.js';

/**
 * The longest the calls to the channel of one job take, together (a new id, a send): within the
 * worker's 20 s to stop (stage 2, part 5). A slower call is tried again by the job's next attempt.
 */
export const CHANNEL_CALL_TIMEOUT_MS = 10_000;

/** The pace message.send keeps (SEND_PACE; settings of the «WhatsApp» group in part 6). */
export const PACE_OF_SENDING = Symbol('PACE_OF_SENDING');

/** What the claim decided: send this, or nothing (the reason is logged). */
type Claim =
  | { send: OutgoingMessage }
  | { skip: 'not-queued' | 'cancelled' | 'refused' | 'missing' }
  | { deferred: Date };

/**
 * `message.send` (spec, section 8 «Общее»): sends one outgoing message through its channel, once.
 *
 * 1. The channel's id of the message comes first and is stored before anything is sent
 *    (`external_id`): every attempt sends the same id, and the channel's echo of our own message
 *    finds it stored — a repeat, not a message a manager wrote from the phone, which would hand
 *    the conversation to the manager and cancel the AI's replies.
 * 2. The claim, one short transaction: the conversation's row is locked first, then the message's
 *    — the order of ConversationModes and of a message from the phone, so the two never wait for
 *    each other. Only a message still `queued` goes on; an AI reply to a conversation a manager
 *    took is cancelled; a contact no longer on the allow-list gets nothing (`failed`). A message
 *    over the pace (SendPace) waits: a new job of it starts when the pace allows, in the same
 *    transaction, and this one ends — the worker never sleeps.
 * 3. The send, outside any transaction, then `sent`: the channel has it, also when a manager
 *    cancelled it in the meantime.
 *
 * A failure the channel calls lasting fails the message and goes to «Ошибки» at once; any other is
 * retried, and the last attempt fails the message (spec: up to five retries). The reason stored
 * and shown is the channel's sentence, never the customer's number or the text.
 */
@Injectable()
export class MessageSender {
  readonly #gateways: ReadonlyMap<string, ChannelGateway>;

  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(DATABASE_POOL) private readonly pool: pg.Pool,
    @Inject(CHANNEL_GATEWAYS) gateways: readonly ChannelGateway[],
    private readonly allowList: ContactAllowList,
    private readonly queue: QueueService,
    @Inject(PACE_OF_SENDING) private readonly pace: SendPace,
    @InjectPinoLogger(MessageSender.name) private readonly logger: PinoLogger,
  ) {
    this.#gateways = new Map(gateways.map((gateway) => [gateway.channel, gateway]));
  }

  /** `lastAttempt`: no retry follows a failure of this one. */
  async send(messageId: string, lastAttempt: boolean): Promise<void> {
    const [message] = await this.db
      .select({
        channel: messages.channel,
        status: messages.status,
        externalId: messages.externalId,
      })
      .from(messages)
      .where(and(eq(messages.id, messageId), eq(messages.direction, 'out')));
    if (message === undefined) {
      this.logger.warn({ messageId }, 'message not sent: no such outgoing message');
      return;
    }
    if (message.status !== 'queued') return;
    const gateway = this.#gateways.get(message.channel);
    if (gateway === undefined) {
      throw new TerminalJobError(new Error(`the channel ${message.channel} has no gateway`));
    }
    const deadline = AbortSignal.timeout(CHANNEL_CALL_TIMEOUT_MS);
    if (message.externalId === null) {
      try {
        await this.#giveId(messageId, gateway, deadline);
      } catch (error) {
        if (lastAttempt) await this.#fail(messageId, 'the channel gave no id for the message');
        throw error;
      }
    }

    const claim = await withoutCustomerData('claim a message', () =>
      withTransaction(this.pool, (tx) => this.#claim(tx, messageId)),
    );
    if ('skip' in claim) {
      this.logger.info({ messageId, outcome: claim.skip }, 'message not sent');
      return;
    }
    if ('deferred' in claim) {
      this.logger.info({ messageId, until: claim.deferred.toISOString() }, 'message deferred');
      return;
    }
    try {
      await gateway.send(claim.send, deadline);
    } catch (error) {
      const lasting = error instanceof ChannelSendError && !error.retryable;
      if (lasting || lastAttempt) {
        await this.#fail(
          messageId,
          error instanceof ChannelSendError
            ? error.message
            : 'the channel did not take the message',
        );
      }
      if (lasting) throw new TerminalJobError(error);
      // The error of the channel's library may repeat the chat or the text it was given.
      throw error instanceof ChannelSendError
        ? error
        : new ChannelCallError('send the message', error);
    }
    await withoutCustomerData('record a sent message', () =>
      this.db
        .update(messages)
        .set({ status: 'sent', error: null })
        .where(and(eq(messages.id, messageId), inArray(messages.status, ['queued', 'cancelled']))),
    );
    this.logger.info({ messageId }, 'message sent');
  }

  /** Asks the channel for the message's id and stores it, unless another attempt stored one. */
  async #giveId(messageId: string, gateway: ChannelGateway, signal: AbortSignal): Promise<void> {
    let externalId: string;
    try {
      externalId = await gateway.newMessageId(signal);
    } catch (error) {
      // The error of the channel's library may repeat what it was asked about.
      throw new ChannelCallError('get an id for the message', error);
    }
    await withoutCustomerData('store the id of a message', () =>
      this.db
        .update(messages)
        .set({ externalId })
        .where(and(eq(messages.id, messageId), isNull(messages.externalId))),
    );
  }

  async #claim(tx: Tx, messageId: string): Promise<Claim> {
    const [owner] = await tx
      .select({ conversationId: messages.conversationId })
      .from(messages)
      .where(eq(messages.id, messageId));
    if (owner === undefined) return { skip: 'missing' };
    // The conversation first, then the message: the order of every other writer of both.
    const [conversation] = await tx
      .select({
        mode: conversations.mode,
        customerId: conversations.customerId,
        channel: conversations.channel,
      })
      .from(conversations)
      .where(eq(conversations.id, owner.conversationId))
      .for('update');
    const [message] = await tx
      .select({
        status: messages.status,
        author: messages.author,
        externalId: messages.externalId,
        text: messages.text,
      })
      .from(messages)
      .where(eq(messages.id, messageId))
      .for('update');
    if (conversation === undefined || message === undefined) return { skip: 'missing' };
    if (message.status !== 'queued' || message.externalId === null) return { skip: 'not-queued' };
    if (message.author === 'ai' && conversation.mode === 'human') {
      await tx.update(messages).set({ status: 'cancelled' }).where(eq(messages.id, messageId));
      return { skip: 'cancelled' };
    }
    const identities = await tx
      .select({ kind: customerIdentities.kind, externalId: customerIdentities.externalId })
      .from(customerIdentities)
      .where(
        and(
          eq(customerIdentities.customerId, conversation.customerId),
          eq(customerIdentities.channel, conversation.channel),
        ),
      );
    if (!(await this.allowList.admits(conversation.channel, identities))) {
      await tx
        .update(messages)
        .set({ status: 'failed', error: 'the contact is not on the allow-list' })
        .where(eq(messages.id, messageId));
      return { skip: 'refused' };
    }
    const now = new Date();
    const deferred = await nextSendAt(tx, owner.conversationId, this.pace, now);
    if (deferred !== null) {
      await this.queue.enqueue(messageSendQueue, { messageId }, { tx, startAfter: deferred });
      return { deferred };
    }
    // The time of the message is when it goes out: the conversation shows it there, and the pace
    // counts it from then.
    await tx.update(messages).set({ occurredAt: now }).where(eq(messages.id, messageId));
    await tx
      .update(conversations)
      .set({ lastMessageAt: sql`greatest(${conversations.lastMessageAt}, ${now})` })
      .where(eq(conversations.id, owner.conversationId));
    return {
      send: {
        messageId,
        externalId: message.externalId,
        identities,
        text: message.text ?? '',
      },
    };
  }

  async #fail(messageId: string, reason: string): Promise<void> {
    await withoutCustomerData('record a failed message', () =>
      this.db
        .update(messages)
        .set({ status: 'failed', error: reason.slice(0, MESSAGE_ERROR_MAX_LENGTH) })
        .where(and(eq(messages.id, messageId), eq(messages.status, 'queued'))),
    );
    this.logger.warn({ messageId, reason }, 'message failed');
  }
}
