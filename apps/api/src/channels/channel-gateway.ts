import type { Readable } from 'node:stream';
import type { InboundMessage, PhoneMessage } from '../conversations/conversations-store.js';
import { describeError } from '../conversations/data-error.js';
import type { DeliveryStatus, MessageRef } from '../conversations/message-changes.js';
import type { AccountId, Channel, ChannelRestriction } from '../db/schema.js';

/** A stored channel event (`channel_events`), as its gateway reads it. */
export interface StoredChannelEvent {
  /** Our id of the event: the only one an error may name. */
  id: string;
  /** The channel's kind of event (WAHA: `message.any`, …). */
  event: string;
  /** The event as it was stored. */
  payload: Record<string, unknown>;
  /**
   * When the webhook stored it (`channel_events.received_at`); unset — now. A message written before
   * the number was linked again is still the customer's when it came while the earlier link worked
   * (WahaEventReader, stage 5, part 6c).
   */
  receivedAt?: Date;
  /** The number of the channel it came to (WhatsApp, stage 10, part 54); unset — the first. */
  account?: AccountId;
}

/**
 * Why a message of the channel is not added (stage 5, part 6c: each is a line of the log, with our
 * id of the event and nothing of the message): `before-connection` — history the account had before
 * the number was linked (spec, section 8); `unknown-chat` — a chat that is no listed customer's;
 * `excluded` — the chat of an exception of «Отвечать всем» (stage 6, part 5): its event is deleted.
 */
export type DropReason = 'before-connection' | 'unknown-chat' | 'excluded';

/**
 * What an event means for the conversations, in the words of the conversations layer: a message
 * of the customer, a message a manager wrote from the phone, an edit, a deletion, a status of an
 * outgoing message, the customer's reaction to a message (an emoji; null — taken back). Every id of
 * a message is in its canonical form (`messages.external_id`). `connected`: the channel's session
 * works (again) — the gateway's own business (ChannelGateway.connected); `unpaired`: the session
 * waits to be paired again — the number was unlinked, from the phone too (ChannelGateway.unpaired);
 * `dropped`: a message that is not added, and why.
 */
export type ChannelUpdate =
  | { kind: 'inbound'; message: InboundMessage }
  | { kind: 'from-phone'; message: PhoneMessage }
  | { kind: 'edit'; ref: MessageRef; text: string; editedAt: Date }
  | { kind: 'revoke'; ref: MessageRef; revokedAt: Date }
  | { kind: 'status'; ref: MessageRef; status: DeliveryStatus; error?: string }
  | { kind: 'reaction'; ref: MessageRef; emoji: string | null; reactedAt: Date }
  | { kind: 'connected'; at: Date }
  | { kind: 'unpaired'; at: Date }
  | { kind: 'dropped'; reason: DropReason };

/** An outgoing message as its gateway sends it. */
export interface OutgoingMessage {
  /** Our id of the message: the only one an error may name. */
  messageId: string;
  /**
   * The number of the agency it goes from: its conversation's (WhatsApp, stage 10, part 54);
   * unset — the first. A reply never goes from another number.
   */
  account?: AccountId;
  /**
   * The channel's id of the message, given before the first attempt (`newMessageId`) and stored
   * then: every attempt sends the same one, and the channel's echo of it is a repeat, not a new
   * message from the phone.
   */
  externalId: string;
  /**
   * Where the message may go, by the contact's rule (ContactPolicy.listedNumbers), at least one:
   * the customer's numbers the rule admits — never another of the customer's ids (stage 3, part 3)
   * — or, for a customer known by its LID alone while «Отвечать всем» is on, the chat of that LID
   * (`<lid>@lid`, stage 6, part 5). The gateway sends to the first.
   */
  numbers: readonly string[];
  text: string;
  /**
   * The message of the chat it answers, quoted (stage 3, live fixes): the channel's id of it, and
   * whether it is ours (`fromMe`) or the customer's.
   */
  replyTo?: { externalId: string; fromMe: boolean };
  /**
   * A photo (stage 6, part 5c): the message is an image at a public address the channel fetches
   * itself (a photo of a hotel at kompastour.com); `text` is its caption, maybe empty.
   */
  image?: { url: string; mimeType: string };
  /**
   * A file (stage 10, part 99: the PDF of the program of an excursion tour): at a public address the
   * channel fetches itself, `fileName` — the name the customer sees; `text` is its caption.
   */
  document?: { url: string; mimeType: string; fileName: string };
  /**
   * A manager wrote this message by hand and the customer's last message is more than 24 hours old
   * (MessageSender): Instagram through Zernio sends it with Meta's `HUMAN_AGENT` tag. Never set for
   * what the AI wrote.
   */
  humanAgent?: boolean;
}

/**
 * Whom a presence of the chat is shown to (stage 4, part 4): the conversation — the only name an
 * error or a log line may give — and where a reply may go (OutgoingMessage.numbers), at least
 * one: the gateway shows it to the first, as a reply goes.
 */
export interface PresenceTarget {
  conversationId: string;
  numbers: readonly string[];
  /** The number of the conversation (stage 10, part 54); unset — the first. */
  account?: AccountId;
}

/**
 * What the customer sees of the AI's turn before its reply (spec, section 8 «Порядок на каждый
 * ответ»): `read` — the chat read; `typing` — "typing…"; `paused` — "typing…" stops (the turn ends
 * without a reply) and the account is offline again.
 */
export type PresenceState = 'read' | 'typing' | 'paused';

/** The file of an attachment, as the channel gives it. */
export interface MediaDownload {
  /** The bytes as they come; the caller reads them once. */
  stream: Readable;
  mimeType?: string;
  /** Bytes, when the channel says. */
  size?: number;
}

/**
 * The event does not have a form the gateway knows (a field changed, a kind of message it does not
 * read). Nothing of it is applied; the job goes to «Ошибки» at once, named by our id of the event.
 */
export class ChannelEventShapeError extends Error {
  override readonly name = 'ChannelEventShapeError';

  constructor(eventId: string) {
    super(`the channel event ${eventId} has a form its gateway does not read`);
  }
}

/**
 * The channel did not take an outgoing message. `retryable`: another attempt may succeed (the
 * gateway is down, it said "too many"); otherwise the channel refused it for good. The reason is a
 * sentence about the channel — never the customer's number or the text: it is stored with the
 * message and shown in «Ошибки». `restriction`: WhatsApp restricts the number's messages to new
 * contacts (errors 463, 475) — the message is not failed but held until the restriction ends
 * (message.send, part 5).
 */
export class ChannelSendError extends Error {
  override readonly name = 'ChannelSendError';

  constructor(
    reason: string,
    readonly retryable: boolean,
    /** The channel may have taken the message (no answer, a timeout, a 5xx): it is not sent again. */
    readonly outcomeUnknown = false,
    readonly restriction?: ChannelRestriction,
    /**
     * The channel's limit of messages (Instagram's code 4 or 613, HTTP 429; stage 9, part 3): the
     * sender waits it out 30 s, 2 min and 10 min (RATE_LIMIT_WAITS_MS), not five quick retries.
     */
    readonly rateLimited = false,
  ) {
    super(reason);
  }
}

/**
 * A call to a channel failed in a way its gateway did not describe (a socket error, a timeout, a
 * library's error). Its message is the operation and the error's name and Node code only: a
 * library's text may repeat the address or the body of the call, which name the chat. The
 * pipeline wraps every such error at the gateway's boundary, so no adapter has to remember to.
 */
export class ChannelCallError extends Error {
  override readonly name = 'ChannelCallError';
  /**
   * The HTTP status the channel answered with, when it did (WahaCallError): for the log of a step
   * that failed (stage 5, part 6c); never in the message.
   */
  readonly status: number | undefined;

  constructor(operation: string, error: unknown) {
    super(`could not ${operation}: ${describeError(error)}`);
    const status = (error as { status?: unknown } | null | undefined)?.status;
    this.status = typeof status === 'number' ? status : undefined;
  }
}

/**
 * The channel no longer has the file of an attachment, or never fetched it: no retry brings it
 * back. The reason, as for ChannelSendError, says nothing of the customer.
 */
export class MediaUnavailableError extends Error {
  override readonly name = 'MediaUnavailableError';
}

/**
 * A channel as the worker uses it (spec, section 8: «приём входящего, отправка, статусы, медиа»):
 * what its stored events mean, sending, the files of messages. The webhook itself is its
 * ChannelIntake, in the web role. WhatsApp's gateway is WAHA's (part 3); tests use a channel of
 * their own (test/support/test-channel.ts).
 *
 * An error of `interpret`, `newMessageId`, `prepare`, `presence`, `send` or `fetchMedia` holds no
 * number, chat, text or address of the channel: the pipeline passes on only ChannelEventShapeError,
 * ChannelSendError and MediaUnavailableError as they are (their texts are the gateway's own sentences) and wraps any
 * other in ChannelCallError.
 */
export interface ChannelGateway {
  readonly channel: Channel;
  /**
   * What the event means; none for an event that changes nothing. Reads the payload and what the
   * platform knows of the channel's contacts (WhatsApp: the LIDs of the listed numbers) — no call
   * outside the process and the database, but WhatsApp's about the first message of a new contact
   * while «Отвечать всем» is on (stage 6, part 5: its number, whether it is preexisting; ≤ 3 s
   * each, a failure is an answer, never an error). Throws ChannelEventShapeError for a form it does
   * not read.
   */
  interpret(event: StoredChannelEvent): Promise<readonly ChannelUpdate[]>;
  /** The session works (an update `connected`): what the gateway does then, if anything. */
  connected?(at: Date, account?: AccountId): Promise<void>;
  /** The session waits to be paired again (an update `unpaired`): what the gateway does then. */
  unpaired?(at: Date, account?: AccountId): Promise<void>;
  /**
   * A new id for an outgoing message, in the canonical form `messages.external_id` stores, from the
   * session of the number it goes from (stage 10, part 54).
   */
  newMessageId(signal: AbortSignal, account?: AccountId): Promise<string>;
  /**
   * Shows the customer that a reply is coming (WhatsApp: the chat read, then "typing…"), before the
   * pause of typing; `send` ends it. Only a courtesy: message.send logs a failure and goes on.
   */
  prepare(message: OutgoingMessage, signal: AbortSignal): Promise<void>;
  /**
   * Stops showing the customer that a reply is coming: the reply `prepare` began will not go (a
   * manager took the conversation; stage 3, part 6). Only a courtesy, as `prepare`; a channel
   * without "typing…" has none.
   */
  abandon?(
    message: Pick<OutgoingMessage, 'messageId' | 'numbers' | 'account'>,
    signal: AbortSignal,
  ): Promise<void>;
  /**
   * Shows the customer what the AI's turn does while it has no reply yet (stage 4, part 4): the chat
   * read and "typing…" when the turn starts, "typing…" again while it runs (the channel's indicator
   * fades by itself), and `paused` when it ends without a reply. Only a courtesy, as `prepare`: the
   * turn logs a failure and goes on. A channel without "typing…" has none.
   */
  presence?(target: PresenceTarget, state: PresenceState, signal: AbortSignal): Promise<void>;
  /** Sends the message once; throws ChannelSendError when the channel did not take it. */
  send(message: OutgoingMessage, signal: AbortSignal): Promise<void>;
  /**
   * The channel cannot answer now for a reason only an administrator fixes (stage 10, part 29:
   * Instagram's account is not connected, or must be connected again): the AI's turn does not
   * start and the conversation waits for a manager (`channel_down`). Absent — never.
   */
  unavailable?(): Promise<boolean>;
  /**
   * The file of the attachment at `position` of the message the event brought. Throws
   * MediaUnavailableError when the channel does not have it.
   */
  fetchMedia(
    event: StoredChannelEvent,
    position: number,
    signal: AbortSignal,
  ): Promise<MediaDownload>;
}

/** The gateways of the channels the worker runs. */
export const CHANNEL_GATEWAYS = Symbol('CHANNEL_GATEWAYS');
