import { Inject, Injectable, Optional } from '@nestjs/common';
import { and, asc, eq, gt, inArray, isNotNull, isNull, lt, lte, ne, or, sql } from 'drizzle-orm';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { channelAiOff } from '../conversations/channel-ai.js';
import { ContactPolicy } from '../conversations/contact-policy.js';
import { stopAiReplies } from '../conversations/conversation-modes.js';
import { describeError, withoutCustomerData } from '../conversations/data-error.js';
import { MESSAGE_ERROR_MAX_LENGTH } from '../conversations/message-changes.js';
import { type Db, type Tx, withTransaction } from '../db/client.js';
import { DATABASE_POOL, InjectDb } from '../db/database.module.js';
import {
  type AccountId,
  attachments,
  conversations,
  customerIdentities,
  messages,
} from '../db/schema.js';
import { QueueService } from '../queue/queue.module.js';
import { PGBOSS_SCHEMA } from '../queue/pgboss-sql.js';
import { MESSAGE_SEND_QUEUE, messageSendQueue } from '../queue/queues.js';
import { TerminalJobError } from '../queue/terminal-job-error.js';
import { SettingsService } from '../settings/settings.service.js';
import {
  CHANNEL_GATEWAYS,
  ChannelCallError,
  type ChannelGateway,
  ChannelSendError,
  type OutgoingMessage,
} from './channel-gateway.js';
import { type HoldReason, holdOf, restrictChannel } from './channel-watch.js';
import {
  listPartPace,
  type PacedMessage,
  paceLockName,
  paceOfChannel,
  paceWait,
  type SendPace,
  typingTime,
} from './send-pace.js';

/** What a job of a part of a list after its first carries on (stage 10, part 32b). */
const listPartOf = (listPart: boolean): { listPart?: true } => (listPart ? { listPart: true } : {});

/**
 * The longest the calls to the channel of one job take, together (a new id, typing, a send): within
 * the worker's 20 s to stop (stage 2, part 5). A slower call is tried again by the job's next
 * attempt.
 */
export const CHANNEL_CALL_TIMEOUT_MS = 10_000;

/**
 * How long one attempt holds the message while it sends it (`sending_until`): longer than the
 * attempt can take (CHANNEL_CALL_TIMEOUT_MS, then one write), as long as pg-boss lets a job run
 * before it retries it (`expireInSeconds` of message.send). No other attempt sends the message
 * before this time.
 */
export const SEND_LEASE_MS = 60_000;

/** A pause shorter than this is not worth a job of its own: the attempt goes on at once. */
const WAIT_TOLERANCE_MS = 1_000;

/** Meta's window after the customer's last message; a manager's text past it goes tagged. */
const CUSTOMER_WINDOW_MS = 24 * 60 * 60 * 1000;

/** Why a message whose attempt ended without a word is not sent again (stored, shown). */
/** A message of an image whose attachment has no address (stage 6, part 5c): nothing to send. */
export const NO_PHOTO_ADDRESS = 'the photo of the message has no address';
export const UNKNOWN_OUTCOME =
  'an attempt to send it ended without an answer; it is not sent again';

/** Why a message the channel's library failed to send (not a refusal it explains) is stored as failed. */
export const CHANNEL_NOT_TAKEN = 'the channel did not take the message';

/** Why a message to a contact taken off the allow-list is not sent (stored, shown). */
export const NOT_LISTED = 'the contact is not on the allow-list';
/**
 * How long a message waits out the channel's limit of messages, wait after wait (stage 9, part 3:
 * Instagram's code 4 was retried five times within minutes, and the list never went); after the
 * last the message fails.
 */
export const RATE_LIMIT_WAITS_MS = [30_000, 120_000, 600_000] as const;

/**
 * The pace message.send keeps: the settings of the «WhatsApp» group, read for each message
 * (paceOfSettings, stage 3 part 6), or a fixed one (the tests).
 */
export const PACE_OF_SENDING = Symbol('PACE_OF_SENDING');
export type PaceSource = SendPace | (() => Promise<SendPace>);

/**
 * How long a message waits for an earlier one of its conversation that is still to go: the
 * messages of a conversation go one by one, in the order they were written (a manager who sends two
 * replies in a row; part 5 «Переносы»: held messages given back at once). The first wait.
 */
export const ORDER_WAIT_MS = 2_000;
/** The longest wait between two looks for an earlier message that does not go. */
export const ORDER_WAIT_LONGEST_MS = 15_000;

/**
 * How long a message that waited `waitedMs` since it was written waits before it looks again for
 * an earlier one of its conversation: ORDER_WAIT_MS at first, then half as long as it has waited so
 * far, ORDER_WAIT_LONGEST_MS at most — behind an earlier message whose job was lost (it holds the
 * others back for ORDER_WINDOW_MS) a few looks a minute, not one every 2 s (part 6, m4).
 */
export function orderWait(waitedMs: number): number {
  return Math.min(ORDER_WAIT_LONGEST_MS, Math.max(ORDER_WAIT_MS, Math.floor(waitedMs / 2)));
}
/**
 * An earlier message still to go counts only this long after it was written: one that hangs longer
 * (its job lost) holds back nothing — the conversation is not stuck for ever behind it.
 */
const ORDER_WINDOW_MS = 2 * 60 * 60_000;
/**
 * A reply cancelled while the customer sees "typing…" (a manager took the conversation): its job
 * that comes at the end of the typing stops it, if it comes within this time.
 */
const ABANDON_WITHIN_MS = 60_000;
/** pg-boss's table of jobs (migration 0003); the schema name is a constant of ours, never input. */
const JOB_TABLE = sql.raw(`${PGBOSS_SCHEMA}.job`);

/** What the claim decided: type, send, wait, hold for the channel, or nothing (the reason is logged). */
type Claim =
  | { type: OutgoingMessage }
  | { send: OutgoingMessage; typeFirst: boolean }
  | {
      skip: 'not-queued' | 'cancelled' | 'ai-off' | 'refused' | 'missing' | 'unknown-outcome';
      /** The customer saw "typing…" for it: the channel stops showing it. */
      abandon?: boolean;
    }
  | { deferred: Date; limit?: 'contact_hour' }
  | { held: HoldReason };

/**
 * `message.send` (spec, section 8 «Общее» and «Порядок на каждый ответ»): sends one outgoing message
 * through its channel, once, as a person would — the chat read and "typing…" first, the reply after
 * a pause that grows with its length.
 *
 * 1. The channel's id of the message comes first and is stored before anything is sent
 *    (`external_id`): every attempt sends the same id, and the channel's echo of our own message
 *    finds it stored — a repeat, not a message a manager wrote from the phone.
 * 2. The claim, one short transaction: the conversation's row is locked first, then the message's
 *    — the order of ConversationModes and of a message from the phone. Only a message still
 *    `queued` goes on; an AI reply to a conversation a manager took is cancelled, and one of the
 *    AI switched off since it was queued is stopped (stage 10, part 85: stopAiReplies); a contact whose
 *    numbers are all off the allow-list (read as stored now) gets nothing (`failed`), and the
 *    channel gets only the listed numbers.
 * 3. Typing: the first claim waits for an earlier message of the conversation still to go (the
 *    order of writing; less often the longer it waits, orderWait), keeps the pace (SendPace, read
 *    from the settings: a later job if needed) —
 *    under a lock of the channel's pace, so two workers count each other's messages — marks the
 *    message typed until a moment (`typing_until`; it counts for the pace from now on) and puts the
 *    job of the send in the queue for that moment; then the channel shows "typing…". The worker
 *    never sleeps: a pause is the start time of a job. A reply cancelled meanwhile (a manager took
 *    the conversation) has its typing stopped by that job (ChannelGateway.abandon). An AI reply
 *    whose turn showed "typing…" (its job's `typingSince`, stage 4 part 4) types only what is left
 *    of the time, and nothing more when a second at most is left: it goes at once.
 * 4. The send: the claim takes a lease (`sending_until`) — no other attempt sends the message
 *    until it ends, so two attempts that overlap (a job retried while it still runs, a second
 *    worker) send it once — and puts a guard job in the queue for when it ends. Outside the
 *    transaction the message is read once more (a manager who took the conversation a moment ago
 *    cancelled it), then sent, then `sent`. An attempt that ended without a word (the worker
 *    killed, the database gone between the send and the record) leaves its lease behind: the next
 *    claim — the retry, or the guard — fails the message instead of sending it a second time.
 *
 * A message the channel cannot take now is held, not failed (stage 3, part 5; spec, section 11):
 * while its session does not work as the watchdog last saw it, or while WhatsApp restricts messages
 * to new contacts and this one goes to a new contact (also when a send runs into errors 463 and 475:
 * the restriction is recorded for the channel). A held message keeps its status `queued` and has no
 * job; the watchdog gives it back (ChannelWatch.releaseHeld) once the channel can take it.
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
    private readonly policy: ContactPolicy,
    private readonly queue: QueueService,
    @Inject(PACE_OF_SENDING) private readonly pace: PaceSource,
    @InjectPinoLogger(MessageSender.name) private readonly logger: PinoLogger,
    /**
     * `ai.enabled`, read as stored now by the claim of an AI reply (stage 10, part 85: the
     * emergency stop, as queueReply reads it). The application always has it; none (the tests of
     * stage 3 that build the sender by hand) — not read.
     */
    @Optional()
    @Inject(SettingsService)
    private readonly settings?: Pick<SettingsService, 'current'>,
  ) {
    this.#gateways = new Map(gateways.map((gateway) => [gateway.channel, gateway]));
  }

  /**
   * `lastAttempt`: no retry follows a failure of this one. `guard`: the job the end of a lease
   * left in the queue — it never sends, it only fails a message whose attempt ended without a word.
   * `typingSince`: an AI reply whose turn showed "typing…" since then (stage 4, part 4) — the first
   * claim types only what is left of the typing time. `listPart`: a part of a list after its first
   * (stage 10, part 32b) — the short pause of a list, no typing (listPartPace).
   */
  async send(
    messageId: string,
    lastAttempt: boolean,
    guard = false,
    typingSince?: Date,
    rateLimitWaits = 0,
    listPart = false,
  ): Promise<void> {
    const [message] = await this.db
      .select({
        channel: messages.channel,
        account: messages.account,
        status: messages.status,
        externalId: messages.externalId,
        typingUntil: messages.typingUntil,
      })
      .from(messages)
      .where(and(eq(messages.id, messageId), eq(messages.direction, 'out')));
    if (message === undefined) {
      this.logger.warn({ messageId }, 'message not sent: no such outgoing message');
      return;
    }
    const gateway = this.#gateways.get(message.channel);
    if (message.status !== 'queued') {
      // A reply cancelled while the customer saw "typing…": this job came at the end of the typing.
      if (!guard && gateway !== undefined && message.status === 'cancelled') {
        const typed = message.typingUntil;
        if (typed !== null && Date.now() - typed.getTime() < ABANDON_WITHIN_MS) {
          await this.#abandon(messageId, gateway);
        }
      }
      return;
    }
    if (guard) {
      await this.#checkLease(messageId);
      return;
    }
    if (gateway === undefined) {
      throw new TerminalJobError(new Error(`the channel ${message.channel} has no gateway`));
    }
    // Read before the claim, not inside its transaction: the settings come from the cache.
    const settled = typeof this.pace === 'function' ? await this.pace() : this.pace;
    // A part of a list after its first (stage 10, part 32b): the short pause, no typing.
    const pace = paceOfChannel(message.channel, listPart ? listPartPace(settled) : settled);
    const deadline = AbortSignal.timeout(CHANNEL_CALL_TIMEOUT_MS);
    if (message.externalId === null) {
      try {
        await this.#giveId(messageId, gateway, message.account, deadline);
      } catch (error) {
        if (lastAttempt) await this.#fail(messageId, 'the channel gave no id for the message');
        throw error;
      }
    }

    const claim = await withoutCustomerData('claim a message', () =>
      withTransaction(this.pool, (tx) => this.#claim(tx, messageId, pace, typingSince, listPart)),
    );
    if ('skip' in claim) {
      // An unknown outcome is a failure the manager must see: it is logged as `#fail` logs one.
      const log = claim.skip === 'unknown-outcome' ? 'warn' : 'info';
      this.logger[log]({ messageId, outcome: claim.skip }, 'message not sent');
      if (claim.abandon === true) await this.#abandon(messageId, gateway);
      return;
    }
    if ('deferred' in claim) {
      this.logger.info(
        {
          messageId,
          until: claim.deferred.toISOString(),
          ...(claim.limit === undefined ? {} : { limit: claim.limit }),
        },
        'message deferred',
      );
      return;
    }
    if ('held' in claim) {
      this.logger.info({ messageId, reason: claim.held }, 'message held');
      return;
    }
    if ('type' in claim) {
      await this.#prepare(gateway, claim.type, deadline);
      this.logger.info({ messageId }, 'message typing');
      return;
    }
    if (claim.typeFirst) await this.#prepare(gateway, claim.send, deadline);
    if (!(await this.#stillToSend(messageId))) {
      await this.#release(messageId);
      this.logger.info({ messageId, outcome: 'cancelled' }, 'message not sent');
      await this.#abandon(messageId, gateway);
      return;
    }
    try {
      await gateway.send(claim.send, deadline);
    } catch (error) {
      if (error instanceof ChannelSendError && error.restriction !== undefined) {
        // WhatsApp refused it for now, not for good: held until the restriction ends.
        // The restriction first: a watchdog run between the two never finds the message free to go.
        await restrictChannel(this.db, message.channel, error.restriction, message.account);
        await this.#hold(messageId);
        this.logger.warn({ messageId, reason: error.restriction }, 'message held');
        return;
      }
      if (
        error instanceof ChannelSendError &&
        error.rateLimited &&
        rateLimitWaits < RATE_LIMIT_WAITS_MS.length
      ) {
        // The channel's limit (stage 9, part 3): a job of its own once it may be over, no retry.
        const at = new Date(Date.now() + RATE_LIMIT_WAITS_MS[rateLimitWaits]!);
        await this.#release(messageId);
        await this.queue.enqueue(
          messageSendQueue,
          { messageId, rateLimitWaits: rateLimitWaits + 1, ...listPartOf(listPart) },
          { startAfter: at },
        );
        this.logger.warn(
          { messageId, waits: rateLimitWaits + 1, until: at.toISOString() },
          'message waits for the limit of the channel',
        );
        return;
      }
      if (error instanceof ChannelSendError && error.rateLimited) {
        await this.#fail(messageId, error.message);
        throw new TerminalJobError(error);
      }
      if (error instanceof ChannelSendError && error.outcomeUnknown) {
        // Sent or not, nobody knows: never sent a second time blindly (owner question 1).
        await this.#fail(messageId, UNKNOWN_OUTCOME);
        throw new TerminalJobError(error);
      }
      const lasting = error instanceof ChannelSendError && !error.retryable;
      if (lasting || lastAttempt) {
        await this.#fail(
          messageId,
          error instanceof ChannelSendError ? error.message : CHANNEL_NOT_TAKEN,
        );
      } else {
        // The channel did not take it: the next attempt may send it at once.
        await this.#release(messageId).catch(() => undefined);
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
        .set({ status: 'sent', error: null, sendingUntil: null })
        .where(and(eq(messages.id, messageId), inArray(messages.status, ['queued', 'cancelled']))),
    );
    this.logger.info({ messageId }, 'message sent');
  }

  /** Asks the channel for the message's id and stores it, unless another attempt stored one. */
  async #giveId(
    messageId: string,
    gateway: ChannelGateway,
    account: AccountId,
    signal: AbortSignal,
  ): Promise<void> {
    let externalId: string;
    try {
      // The session of the number the message goes from (stage 10, part 54).
      externalId = await gateway.newMessageId(signal, account);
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

  async #claim(
    tx: Tx,
    messageId: string,
    pace: SendPace,
    typingSince: Date | undefined,
    listPart: boolean,
  ): Promise<Claim> {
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
        account: conversations.account,
        lastCustomerMessageAt: conversations.lastCustomerMessageAt,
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
        typingUntil: messages.typingUntil,
        sendingUntil: messages.sendingUntil,
        createdAt: messages.createdAt,
        replyToId: messages.replyToId,
        handoffFinal: messages.handoffFinal,
        type: messages.type,
        partOf: messages.partOf,
      })
      .from(messages)
      .where(eq(messages.id, messageId))
      .for('update');
    if (conversation === undefined || message === undefined) return { skip: 'missing' };
    if (message.status !== 'queued' || message.externalId === null) return { skip: 'not-queued' };
    // The AI's last reply before a manager (stage 4, part 3) goes in `human`: it was queued with
    // the change of the mode. A manager's reply or «взять» cancelled it already if they came first.
    if (message.author === 'ai' && conversation.mode === 'human' && !message.handoffFinal) {
      await tx
        .update(messages)
        .set({ status: 'cancelled', sendingUntil: null, heldAt: null })
        .where(eq(messages.id, messageId));
      return {
        skip: 'cancelled',
        abandon:
          message.typingUntil !== null &&
          Date.now() - message.typingUntil.getTime() < ABANDON_WITHIN_MS,
      };
    }
    // The AI switched off after it queued the reply (stage 10, part 85): «AI отвечает клиентам»
    // (read as stored now — the emergency stop), «AI отвечает на этом номере», «AI отвечает в
    // Instagram». Its replies not sent yet do not go; its last reply before a manager does.
    if (message.author === 'ai' && !message.handoffFinal) {
      const stop =
        this.settings !== undefined && !(await this.settings.current('ai.enabled', tx))
          ? 'ai_disabled'
          : await channelAiOff(tx, owner.conversationId);
      if (stop !== null) {
        await stopAiReplies(tx, owner.conversationId, stop);
        return {
          skip: 'ai-off',
          abandon:
            message.typingUntil !== null &&
            Date.now() - message.typingUntil.getTime() < ABANDON_WITHIN_MS,
        };
      }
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
    // Through this transaction: not a second connection of the pool while this one is held.
    const numbers = await this.policy.listedNumbers(conversation.channel, identities, tx);
    if (numbers.length === 0) {
      await tx
        .update(messages)
        .set({
          status: 'failed',
          error: NOT_LISTED,
          sendingUntil: null,
        })
        .where(eq(messages.id, messageId));
      return { skip: 'refused' };
    }
    const now = new Date();
    if (message.sendingUntil === null) {
      // The channel cannot take it now: it waits, without a job, for the watchdog to give it back.
      const held = await holdOf(tx, conversation.channel, owner.conversationId, now);
      if (held !== null) {
        await tx
          .update(messages)
          .set({ heldAt: now, deferredUntil: null })
          .where(eq(messages.id, messageId));
        return { held };
      }
    }
    if (message.sendingUntil !== null) {
      if (message.sendingUntil.getTime() > now.getTime()) {
        // Another attempt is sending it: this one looks again once that one's lease is over.
        return this.#deferTo(
          tx,
          messageId,
          new Date(message.sendingUntil.getTime() + 1_000),
          listPart,
        );
      }
      // An attempt took the lease and never said how it ended: the channel may have the message.
      await tx
        .update(messages)
        .set({ status: 'failed', error: UNKNOWN_OUTCOME, sendingUntil: null })
        .where(eq(messages.id, messageId));
      return { skip: 'unknown-outcome' };
    }
    const replyTo = message.replyToId === null ? undefined : await quotedOf(tx, message.replyToId);
    const outgoing: OutgoingMessage = {
      messageId,
      // From the number of the conversation, never another (stage 10, part 54).
      account: conversation.account,
      externalId: message.externalId,
      numbers,
      text: message.text ?? '',
      ...(replyTo === undefined ? {} : { replyTo }),
      ...(message.author === 'manager' &&
      conversation.lastCustomerMessageAt !== null &&
      now.getTime() - conversation.lastCustomerMessageAt.getTime() > CUSTOMER_WINDOW_MS
        ? { humanAgent: true }
        : {}),
    };
    if (message.type === 'image' || message.type === 'document') {
      // A photo of a hotel (stage 6, part 5c), the photo of a poster or the PDF of a program of an
      // excursion tour (stage 10, part 99): the address of its attachment goes to the channel.
      const [file] = await tx
        .select({
          sourceUrl: attachments.sourceUrl,
          mimeType: attachments.mimeType,
          fileName: attachments.fileName,
        })
        .from(attachments)
        .where(and(eq(attachments.messageId, messageId), eq(attachments.status, 'linked')))
        .orderBy(asc(attachments.position))
        .limit(1);
      if (file?.sourceUrl === undefined || file.sourceUrl === null) {
        await tx
          .update(messages)
          .set({ status: 'failed', error: NO_PHOTO_ADDRESS, sendingUntil: null })
          .where(eq(messages.id, messageId));
        return { skip: 'refused' };
      }
      if (message.type === 'image') {
        outgoing.image = { url: file.sourceUrl, mimeType: file.mimeType ?? 'image/jpeg' };
      } else {
        outgoing.document = {
          url: file.sourceUrl,
          mimeType: file.mimeType ?? 'application/pdf',
          fileName: file.fileName ?? 'file.pdf',
        };
      }
    }
    let typeFirst = false;
    // Stage 10, part 36: a manager's message waits for no hourly limit; the AI's counts with the
    // reply it goes with.
    const paced: PacedMessage = {
      manager: message.author === 'manager',
      group: message.partOf ?? messageId,
    };
    if (message.typingUntil === null) {
      // The messages of a conversation go in the order they were written: an earlier one still to
      // go (not typed yet, not held for the channel) goes first — and one typed whose send did not
      // go through and waits for another attempt (no lease): the channel's limit waited out for up
      // to 10 minutes (stage 9, part 3), a retry. Otherwise the second part of a list, or the next
      // reply, would go before the first part. A typed one only while a job of message.send is to
      // send it (not its guard, which never sends): one whose job is gone (dead-lettered after its
      // retries, a channel without a gateway) never goes, and would hold the conversation's
      // replies back for ORDER_WINDOW_MS.
      const [earlier] = await tx
        .select({ id: messages.id })
        .from(messages)
        .where(
          and(
            eq(messages.conversationId, owner.conversationId),
            eq(messages.direction, 'out'),
            eq(messages.status, 'queued'),
            or(
              isNull(messages.typingUntil),
              and(
                lte(messages.typingUntil, now),
                isNull(messages.sendingUntil),
                sql`exists (select 1 from ${JOB_TABLE} j where j.name = ${MESSAGE_SEND_QUEUE}
                  and j.state in ('created', 'retry', 'active')
                  and j.data ->> 'messageId' = ${messages.id}::text
                  and (j.data ->> 'guard') is distinct from 'true')`,
              ),
            ),
            isNull(messages.heldAt),
            gt(messages.createdAt, new Date(now.getTime() - ORDER_WINDOW_MS)),
            sql`(${messages.createdAt}, ${messages.id}) < (SELECT m.created_at, m.id FROM messages m WHERE m.id = ${messageId}::uuid)`,
          ),
        )
        .limit(1);
      if (earlier !== undefined) {
        // It cannot go before the pace lets the conversation's next message go either: one look
        // then, not one every 2 s meanwhile (a reply over the hourly limit waits long).
        const paceAt = await paceWait(tx, owner.conversationId, pace, now, Math.random, paced);
        const wait = orderWait(now.getTime() - message.createdAt.getTime());
        const at = Math.max(now.getTime() + wait, paceAt?.at.getTime() ?? 0);
        // Behind a reply that waits for the contact's hour it waits for that hour too (the panel).
        const hourly = paceAt?.limit === 'contact_hour' && paceAt.at.getTime() >= at;
        return this.#deferTo(tx, messageId, new Date(at), listPart, hourly);
      }
      // One claim of the channel reads and takes the pace at a time, whichever worker runs it:
      // otherwise two would both find the minute free and go out together.
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtextextended(${paceLockName(conversation.channel, conversation.account)}, 0))`,
      );
      const pacedAt = new Date();
      const deferred = await paceWait(tx, owner.conversationId, pace, pacedAt, Math.random, paced);
      if (deferred !== null) {
        return this.#deferTo(
          tx,
          messageId,
          deferred.at,
          listPart,
          deferred.limit === 'contact_hour',
        );
      }
      // An AI reply: the customer saw "typing…" while its turn ran (stage 4, part 4) — only the rest.
      const typed = typingSince === undefined ? 0 : pacedAt.getTime() - typingSince.getTime();
      const typing = Math.max(0, typingTime(outgoing.text, pace) - Math.max(0, typed));
      const until = new Date(pacedAt.getTime() + typing);
      // From now on the message counts for the pace, at the time it will go; it waits no more.
      await tx
        .update(messages)
        .set({ typingUntil: until, occurredAt: until, deferredUntil: null })
        .where(eq(messages.id, messageId));
      if (typing > WAIT_TOLERANCE_MS) {
        await this.queue.enqueue(messageSendQueue, { messageId }, { tx, startAfter: until });
        return { type: outgoing };
      }
      // Typed for a moment more only when the turn did not show it.
      typeFirst = typing > 0 && typingSince === undefined;
    } else if (message.typingUntil.getTime() - now.getTime() > WAIT_TOLERANCE_MS) {
      // A job that came before the typing is over (a retry, the guard): it waits for its time.
      return this.#deferTo(tx, messageId, message.typingUntil, listPart);
    }
    const leaseEnd = new Date(now.getTime() + SEND_LEASE_MS);
    // The time of the message is when it goes out: the conversation shows it there, and the pace
    // counts it from then.
    await tx
      .update(messages)
      .set({ sendingUntil: leaseEnd, occurredAt: now, deferredUntil: null })
      .where(eq(messages.id, messageId));
    await tx
      .update(conversations)
      .set({ lastMessageAt: sql`greatest(${conversations.lastMessageAt}, ${now})` })
      .where(eq(conversations.id, owner.conversationId));
    // The guard: once the lease is over it finds the message `sent`, or tells an attempt that
    // ended without a word — also after the last attempt, when no retry would come.
    await this.queue.enqueue(
      messageSendQueue,
      { messageId, guard: true },
      { tx, startAfter: new Date(leaseEnd.getTime() + 5_000) },
    );
    return { send: outgoing, typeFirst };
  }

  /**
   * The message's job again at `at`; a part of a list stays one (stage 10, part 32b). `hourly` —
   * the limit of the contact's hour decides it (stage 10, part 36): the message keeps `at` as
   * `deferred_until` for the panel; any other wait clears it. Written only when it changes: each
   * write tells the open panels.
   */
  async #deferTo(
    tx: Tx,
    messageId: string,
    at: Date,
    listPart: boolean,
    hourly = false,
  ): Promise<Claim> {
    const until = hourly ? at : null;
    await tx
      .update(messages)
      .set({ deferredUntil: until })
      .where(
        and(
          eq(messages.id, messageId),
          until === null
            ? isNotNull(messages.deferredUntil)
            : or(isNull(messages.deferredUntil), ne(messages.deferredUntil, until)),
        ),
      );
    await this.queue.enqueue(
      messageSendQueue,
      { messageId, ...listPartOf(listPart) },
      { tx, startAfter: at },
    );
    return hourly ? { deferred: at, limit: 'contact_hour' } : { deferred: at };
  }

  /** "Typing…" for the customer: a failure is logged without its text, and sending goes on. */
  async #prepare(
    gateway: ChannelGateway,
    message: OutgoingMessage,
    signal: AbortSignal,
  ): Promise<void> {
    try {
      await gateway.prepare(message, signal);
    } catch (error) {
      this.logger.warn(
        { messageId: message.messageId, reason: describeError(error) },
        'message typing not shown',
      );
    }
  }

  /**
   * Whether the message is still to be sent right before it goes: a manager who took the
   * conversation after the claim cancelled it. Read without locks, a moment before the call.
   */
  async #stillToSend(messageId: string): Promise<boolean> {
    const [row] = await withoutCustomerData('read a message', () =>
      this.db.select({ status: messages.status }).from(messages).where(eq(messages.id, messageId)),
    );
    return row?.status === 'queued';
  }

  /**
   * The guard's whole work: a message still `queued` whose lease is over was taken by an attempt
   * that never said how it ended, so it is failed, not sent. A guard never sends — a guard job
   * that found a message the failed attempt gave back would otherwise send it with retries of its
   * own, each leaving a guard of its own.
   */
  async #checkLease(messageId: string): Promise<void> {
    const failed = await withoutCustomerData('check the lease of a message', () =>
      this.db
        .update(messages)
        .set({ status: 'failed', error: UNKNOWN_OUTCOME, sendingUntil: null })
        .where(
          and(
            eq(messages.id, messageId),
            eq(messages.status, 'queued'),
            lt(messages.sendingUntil, sql`now()`),
          ),
        )
        .returning({ id: messages.id }),
    );
    if (failed.length > 0) {
      this.logger.warn({ messageId, reason: UNKNOWN_OUTCOME }, 'message failed');
    }
  }

  /**
   * Stops the "typing…" the customer sees for a reply that will not go (stage 3, part 6): the
   * conversation was taken by a manager while it was typed. Only to the contact's listed numbers,
   * as stored now — none, nothing is called. A courtesy: a failure is logged, nothing more.
   */
  async #abandon(messageId: string, gateway: ChannelGateway): Promise<void> {
    if (gateway.abandon === undefined) return;
    try {
      const [owner] = await this.db
        .select({
          conversationId: conversations.id,
          customerId: conversations.customerId,
          channel: conversations.channel,
          account: conversations.account,
        })
        .from(messages)
        .innerJoin(conversations, eq(conversations.id, messages.conversationId))
        .where(eq(messages.id, messageId));
      if (owner === undefined) return;
      // Another reply of the conversation is typed or sent now: its "typing…" stays.
      const [busy] = await this.db
        .select({ id: messages.id })
        .from(messages)
        .where(
          and(
            eq(messages.conversationId, owner.conversationId),
            eq(messages.direction, 'out'),
            eq(messages.status, 'queued'),
            sql`${messages.typingUntil} is not null and ${messages.id} <> ${messageId}::uuid`,
          ),
        )
        .limit(1);
      if (busy !== undefined) return;
      const identities = await this.db
        .select({ kind: customerIdentities.kind, externalId: customerIdentities.externalId })
        .from(customerIdentities)
        .where(
          and(
            eq(customerIdentities.customerId, owner.customerId),
            eq(customerIdentities.channel, owner.channel),
          ),
        );
      const numbers = await this.policy.listedNumbers(owner.channel, identities);
      if (numbers.length === 0) return;
      await gateway.abandon(
        { messageId, numbers, account: owner.account },
        AbortSignal.timeout(CHANNEL_CALL_TIMEOUT_MS),
      );
      this.logger.info({ messageId }, 'message typing stopped');
    } catch (error) {
      this.logger.warn({ messageId, reason: describeError(error) }, 'message typing not stopped');
    }
  }

  /** Holds the message for the channel, giving its lease back: it was not taken. */
  async #hold(messageId: string): Promise<void> {
    await withoutCustomerData('hold a message', () =>
      this.db
        .update(messages)
        .set({ heldAt: sql`now()`, sendingUntil: null })
        .where(and(eq(messages.id, messageId), eq(messages.status, 'queued'))),
    );
  }

  /** Gives the lease back: the message was not handed to the channel. */
  async #release(messageId: string): Promise<void> {
    await withoutCustomerData('release a message', () =>
      this.db.update(messages).set({ sendingUntil: null }).where(eq(messages.id, messageId)),
    );
  }

  async #fail(messageId: string, reason: string): Promise<void> {
    await withoutCustomerData('record a failed message', () =>
      this.db
        .update(messages)
        .set({
          status: 'failed',
          error: reason.slice(0, MESSAGE_ERROR_MAX_LENGTH),
          sendingUntil: null,
        })
        .where(and(eq(messages.id, messageId), eq(messages.status, 'queued'))),
    );
    this.logger.warn({ messageId, reason }, 'message failed');
  }
}

/**
 * The message a reply quotes, as its channel names it: its id there and whether it is ours; none
 * when it has no id there (it never went out) or is no longer stored.
 */
async function quotedOf(
  tx: Tx,
  messageId: string,
): Promise<{ externalId: string; fromMe: boolean } | undefined> {
  const [row] = await tx
    .select({ externalId: messages.externalId, direction: messages.direction })
    .from(messages)
    .where(eq(messages.id, messageId));
  return row === undefined || row.externalId === null
    ? undefined
    : { externalId: row.externalId, fromMe: row.direction === 'out' };
}
