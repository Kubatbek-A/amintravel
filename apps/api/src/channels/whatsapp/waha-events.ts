import { Injectable, Optional } from '@nestjs/common';
import * as z from 'zod';
import type { ContactIdentity } from '../../conversations/contact-policy.js';
import type { InboundAttachment } from '../../conversations/conversations-store.js';
import type { DeliveryStatus, MessageRef } from '../../conversations/message-changes.js';
import { type AccountId, FIRST_ACCOUNT, type MessageType } from '../../db/schema.js';
import {
  ChannelEventShapeError,
  type ChannelUpdate,
  type StoredChannelEvent,
} from '../channel-gateway.js';
import { WAHA_SESSION_STATUSES } from './waha-client.js';
import { canonicalMessageId, chatIdOf, chatOf, type MessageSides } from './waha-ids.js';
import { WhatsAppContacts } from './whatsapp-contacts.js';
import { WhatsAppNewContacts } from './whatsapp-new-contacts.js';

/*
 * The events of WAHA as the OpenAPI of 2026.9.2 documents them (`WAHAWebhookMessageAny`,
 * `…MessageAck`, `…MessageEdited`, `…MessageRevoked`, `…MessageReaction`, `…SessionStatus`): only
 * the documented fields that are read here, with limits; the rest of an event — `_data` of the
 * engine above all, which "may be changed anytime" — is never read, but for one sign: the head of
 * an album has no documented one, so its kind is read from `_data` by a narrow schema that never
 * refuses an event (isAlbumHead, stage 4 part 7). A field of another type is a form this gateway
 * does not read (ChannelEventShapeError: «Ошибки», by our id of the event).
 *
 * GOWS differs from the OpenAPI in one documented field (seen on the live number, 2026-10-11):
 * `to` is null either way, so the chat of our own message is only in its id (chatIdOf). A side
 * that is an empty string is read as none, as the webhook reads it (stage 3, part 7).
 */

/** What a message WhatsApp did not deliver (ack −1) stores; no restart mends it. */
export const NOT_DELIVERED = 'WhatsApp did not deliver the message';

/** A side of a message: a chat id, or empty where the engine leaves it so (`""`, null, none). */
const ChatIdSchema = z.string().max(200);
const MessageIdSchema = z.string().min(1).max(300);
/** Seconds since 1970, as WAHA dates a message. */
const SecondsSchema = z.number().nonnegative().max(1e11);
/** `ack` of a message and of a receipt: −1 ERROR, 0 PENDING, 1 SERVER, 2 DEVICE, 3 READ, 4 PLAYED. */
const AckValueSchema = z.number().int().min(-1).max(4);

const MediaSchema = z
  .looseObject({
    mimetype: z.string().max(200).nullish(),
    filename: z.string().max(500).nullish(),
  })
  .nullish();

/**
 * `WAMessage`. `body` is the text or the caption; empty for a file without one. The reconcile reads
 * the messages WAHA lists with it too (part 5).
 */
export const WahaMessageSchema = z.looseObject({
  id: MessageIdSchema,
  timestamp: SecondsSchema,
  from: ChatIdSchema.nullish(),
  to: ChatIdSchema.nullish(),
  fromMe: z.boolean(),
  body: z.string().max(65_536).nullish(),
  hasMedia: z.boolean(),
  media: MediaSchema,
  /** The message it quotes: read by replyToOf, never a reason to refuse the message. */
  replyTo: z.unknown().optional(),
  /**
   * How far WhatsApp had brought the message when WAHA gave it: read by receiptOf, never a reason
   * to refuse the message.
   */
  ack: z.unknown().optional(),
  /** The engine's own message: only its kind is read (isAlbumHead), never a reason to refuse. */
  _data: z.unknown().optional(),
});
const MessageSchema = WahaMessageSchema;
export type WahaMessage = z.infer<typeof WahaMessageSchema>;

/** `WAMessageAckBody`. */
const AckSchema = z.looseObject({
  id: MessageIdSchema,
  from: ChatIdSchema.nullish(),
  to: ChatIdSchema.nullish(),
  fromMe: z.boolean(),
  ack: AckValueSchema,
});

/** `WAMessageEditedBody`: the message with its new text, and the id of the one it replaces. */
const EditedSchema = MessageSchema.extend({ editedMessageId: MessageIdSchema });

/** `WAMessageRevokedBody`: the id of the deleted message, and the message that replaced it. */
const RevokedSchema = z.looseObject({
  revokedMessageId: MessageIdSchema.nullish(),
  after: MessageSchema.partial().nullish(),
  before: MessageSchema.partial().nullish(),
});

/** `WAMessageReaction`: an emoji, or an empty string for a reaction taken back. */
const ReactionSchema = z.looseObject({
  id: MessageIdSchema,
  timestamp: SecondsSchema,
  from: ChatIdSchema.nullish(),
  to: ChatIdSchema.nullish(),
  fromMe: z.boolean(),
  reaction: z.looseObject({ text: z.string().max(100), messageId: MessageIdSchema }),
});

/** `WASessionStatusBody`. */
const SessionStatusSchema = z.looseObject({ status: z.enum(WAHA_SESSION_STATUSES) });

/** The envelope as it was stored (without `me` and `environment`): the time is in milliseconds. */
const EnvelopeSchema = z.looseObject({
  timestamp: z.number().nonnegative(),
  payload: z.record(z.string(), z.unknown()),
});

/**
 * The message a message quotes, as WAHA gives it (`replyTo` of `WAMessage`, `ReplyToMessage`: the
 * id of the quoted message, with its sender and text, which are not read).
 */
const ReplyToSchema = z.looseObject({ id: MessageIdSchema });

/**
 * The canonical id of the message a message quotes; none for no quote, or one of a form not read —
 * a quote is only a link, it never makes the message a form the gateway refuses.
 */
function replyToOf(message: WahaMessage): string | undefined {
  const parsed = ReplyToSchema.safeParse(message.replyTo);
  return parsed.success ? canonicalMessageId(parsed.data.id) : undefined;
}

/** The text of a message, or the caption of its file; null for none. */
function textOf(message: WahaMessage): string | null {
  return message.body === undefined || message.body === null || message.body === ''
    ? null
    : message.body;
}

/**
 * What GOWS says of the kind of a message in `_data` (seen on the live number, 2026-10-14): the
 * head of an album has `Info.MediaType` `collection` and `Message.albumMessage` (how many photos
 * and videos follow); nothing else of `_data` is read.
 */
const GowsKindSchema = z.looseObject({
  Info: z.looseObject({ MediaType: z.string().max(60).nullish() }).nullish(),
  Message: z.looseObject({ albumMessage: z.unknown().optional() }).nullish(),
});

/**
 * Whether the message is the head of an album — several photos or videos sent at once: no text and
 * no file of its own, only the announcement of those that follow as messages of their own. It is
 * never stored (stage 4, part 7: it was an empty message before the photos, counted unread and
 * answered by the AI). A `_data` of another form is not the head of an album.
 */
export function isAlbumHead(message: WahaMessage): boolean {
  if (message.hasMedia || textOf(message) !== null) return false;
  const kind = GowsKindSchema.safeParse(message._data);
  if (!kind.success) return false;
  const album = kind.data.Message?.albumMessage;
  return kind.data.Info?.MediaType === 'collection' || (album !== undefined && album !== null);
}

/**
 * What a message is: by the MIME type of its file; without a file — a text, or, with no text
 * either, `other`: a location, a contact, a poll, an event, or a form not known yet (stage 4, part
 * 7: these were stored as empty texts). The «Диалоги» section says so; the AI reads `[вложение]`.
 */
function typeOf(message: WahaMessage): MessageType {
  if (!message.hasMedia) return textOf(message) === null ? 'other' : 'text';
  const mimeType = message.media?.mimetype ?? '';
  if (mimeType.startsWith('image/')) return 'image';
  if (mimeType.startsWith('audio/')) return 'audio';
  if (mimeType.startsWith('video/')) return 'video';
  return mimeType === '' ? 'other' : 'document';
}

const STATUS_OF_ACK: Record<number, DeliveryStatus | undefined> = {
  [-1]: 'failed',
  0: undefined,
  1: 'sent',
  2: 'delivered',
  3: 'read',
  4: 'read',
};

/**
 * How far WhatsApp had brought our own message when WAHA gave it (`ack`): `delivered` or `read`;
 * none for less, or for an `ack` of another form. A message from the phone stored after its receipt
 * (the reconcile, «Обновить»: the receipt was applied to nothing) starts with it.
 */
function receiptOf(message: WahaMessage): 'delivered' | 'read' | undefined {
  const ack = AckValueSchema.safeParse(message.ack);
  if (!ack.success) return undefined;
  const status = STATUS_OF_ACK[ack.data];
  return status === 'delivered' || status === 'read' ? status : undefined;
}

/**
 * The time of an event WhatsApp dates in `seconds`: that second, with the milliseconds of `ms` (the
 * envelope's time) when `ms` falls in it — two reactions of one second keep their order.
 */
function withinSecond(seconds: number, ms: number): Date {
  const start = seconds * 1000;
  return new Date(ms >= start && ms < start + 1000 ? ms : start);
}

/**
 * A message came before the moment the platform was connected is known. A plain error, so the
 * pipeline wraps it (ChannelCallError) and `webhook.process` retries it: history is never added,
 * so the message waits for the moment instead of being stored as a new one.
 */
export class WhatsAppNotConnectedYetError extends Error {
  override readonly name = 'WhatsAppNotConnectedYetError';

  constructor() {
    super('the moment the account was connected is not known yet');
  }
}

/** The number of the agency the event came to (stage 10, part 54): the first when it names none. */
function accountOf(event: StoredChannelEvent): AccountId {
  return event.account ?? FIRST_ACCOUNT;
}

/**
 * How long after it was written a message may reach the webhook and still be live (stage 5, part
 * 6c). WhatsApp brings a live message within seconds; the history it brings to a new link is hours
 * or days old. Ten minutes leave room for a session that was down a while.
 */
export const LIVE_MESSAGE_LAG_MS = 10 * 60_000;

/**
 * Whether a message written at `occurredAt` is history the account had before the number was linked
 * at `connectedAt` (spec, section 8: never added). WAHA dates a message in whole seconds: they are
 * compared in seconds, so a message of the very second of the link is no history. Nor is a message
 * that reached the webhook (`receivedAt`) before the link, within LIVE_MESSAGE_LAG_MS of being
 * written: a live message of the earlier link that the queue read only after the number was linked
 * again (2026-10-15: written at 19:35:13, stored a second later, read at 19:45:48 — after the link
 * of 19:40:31 — and lost). The moment of the link may be recorded minutes late (whatsapp.contacts,
 * when the queue is behind): history brought meanwhile came long after it was written, and stays
 * history.
 */
export function isHistory(occurredAt: Date, connectedAt: Date, receivedAt: Date): boolean {
  if (Math.floor(occurredAt.getTime() / 1000) >= Math.floor(connectedAt.getTime() / 1000)) {
    return false;
  }
  const live =
    receivedAt.getTime() < connectedAt.getTime() &&
    receivedAt.getTime() - occurredAt.getTime() <= LIVE_MESSAGE_LAG_MS;
  return !live;
}

/**
 * The customer behind a chat: its identities (the number first, then the LID), whether it is known
 * to be preexisting, and — while «Отвечать всем» is on — whether none of its identities is a
 * customer's yet (a new contact: WAHA is asked whether it is preexisting).
 */
interface Customer {
  identities: ContactIdentity[];
  preexisting: boolean;
  isNew?: boolean;
}

/**
 * What a stored WAHA event means for the conversations (the `interpret` of WhatsApp's gateway).
 * The chat is the other party: `from`, or `to` for our own message — or, where GOWS leaves `to`
 * empty, the chat its id names (chatIdOf); an event that names no chat is a form this gateway does
 * not read. `from` of our own message is not read: GOWS gives the chat itself there (the live
 * number, 2026-10-12), so it tells nothing of the account's chat with itself — the webhook drops
 * that chat by `me` (`own-chat`), the only place that knows the account. A chat by number is that
 * number; a chat by LID is the listed number the LID was resolved for (`whatsapp_contacts`) — or
 * nothing, for a LID nobody resolved (the webhook drops those; a list changed in between ends
 * here). Both ids go to the customer, the number first. While «Отвечать всем» is on (stage 6, part
 * 5; WhatsAppNewContacts) any person's chat is a customer's but an exception's — every event of an
 * exception is `dropped` as `excluded`, and its stored event goes (ChannelEventProcessor); a LID no
 * row names is asked of WAHA for a message (≤ 3 s), and a new contact's first message, once it is
 * no history, makes WAHA say whether it is preexisting (≤ 3 s; no answer — preexisting).
 *
 * - `message.any`: a message of the customer, or ours (`fromMe`) — from the phone, or the echo of
 *   one the platform sent, which the conversations layer finds stored. A message older than the
 *   connection of the number is never added (spec, section 8: history is not imported), unless it
 *   came while an earlier link of the number worked (isHistory). A message not added is `dropped`,
 *   with why.
 *   The head of an album is no message (isAlbumHead); a message without text or file is `other`;
 *   one from the phone starts with the status its `ack` gives (receiptOf).
 * - `message.ack`: the status of our own message (the customer's receipts of theirs are not kept).
 * - `message.edited`, `message.revoked`: the change of the message they name.
 * - `message.reaction`: the customer's; ours from the phone is not kept. WhatsApp dates it in
 *   seconds; the milliseconds of the envelope within that second order two of one second.
 * - `session.status`: WORKING is `connected`; SCAN_QR_CODE — the number was unlinked — `unpaired`;
 *   the other statuses are the watchdog's (part 5).
 */
@Injectable()
export class WahaEventReader {
  constructor(
    private readonly contacts: WhatsAppContacts,
    /** «Отвечать всем»; none — the allow-list only (the tests of stages 3–5). */
    @Optional() private readonly answering?: WhatsAppNewContacts,
  ) {}

  async read(event: StoredChannelEvent): Promise<ChannelUpdate[]> {
    const envelope = this.#parse(event, EnvelopeSchema, event.payload);
    const payload = envelope.payload;
    switch (event.event) {
      case 'message.any':
        return this.#message(event, this.#parse(event, MessageSchema, payload));
      case 'message.ack': {
        const ack = this.#parse(event, AckSchema, payload);
        const status = STATUS_OF_ACK[ack.ack];
        if (!ack.fromMe || status === undefined) return [];
        const known = await this.#customerOf(event, ack);
        if (known === undefined) return [];
        if (known === 'excluded') return [{ kind: 'dropped', reason: 'excluded' }];
        return [
          {
            kind: 'status',
            ref: this.#ref(event, ack.id),
            status,
            ...(status === 'failed' ? { error: NOT_DELIVERED } : {}),
          },
        ];
      }
      case 'message.edited': {
        const edited = this.#parse(event, EditedSchema, payload);
        const known = await this.#customerOf(event, edited);
        if (known === undefined) return [];
        if (known === 'excluded') return [{ kind: 'dropped', reason: 'excluded' }];
        return [
          {
            kind: 'edit',
            ref: this.#ref(event, edited.editedMessageId),
            text: edited.body ?? '',
            editedAt: new Date(edited.timestamp * 1000),
          },
        ];
      }
      case 'message.revoked': {
        const revoked = this.#parse(event, RevokedSchema, payload);
        const message = revoked.after ?? revoked.before;
        const id = revoked.revokedMessageId ?? revoked.before?.id;
        if (message === undefined || message === null || id === undefined) {
          throw new ChannelEventShapeError(event.id);
        }
        const sides = { ...message, fromMe: message.fromMe ?? false };
        const known = await this.#customerOf(event, sides);
        if (known === undefined) return [];
        if (known === 'excluded') return [{ kind: 'dropped', reason: 'excluded' }];
        const at = revoked.after?.timestamp;
        return [
          {
            kind: 'revoke',
            ref: this.#ref(event, id),
            revokedAt: new Date(at === undefined ? envelope.timestamp : at * 1000),
          },
        ];
      }
      case 'message.reaction': {
        const reaction = this.#parse(event, ReactionSchema, payload);
        if (reaction.fromMe) return [];
        const known = await this.#customerOf(event, reaction);
        if (known === undefined) return [];
        if (known === 'excluded') return [{ kind: 'dropped', reason: 'excluded' }];
        return [
          {
            kind: 'reaction',
            ref: this.#ref(event, reaction.reaction.messageId),
            emoji: reaction.reaction.text === '' ? null : reaction.reaction.text,
            reactedAt: withinSecond(reaction.timestamp, envelope.timestamp),
          },
        ];
      }
      case 'session.status': {
        const { status } = this.#parse(event, SessionStatusSchema, payload);
        const at = new Date(envelope.timestamp);
        if (status === 'WORKING') return [{ kind: 'connected', at }];
        if (status === 'SCAN_QR_CODE') return [{ kind: 'unpaired', at }];
        return [];
      }
      default:
        throw new ChannelEventShapeError(event.id);
    }
  }

  async #message(event: StoredChannelEvent, message: WahaMessage): Promise<ChannelUpdate[]> {
    const customer = await this.#customerOf(event, message, true);
    if (customer === undefined) return [{ kind: 'dropped', reason: 'unknown-chat' }];
    if (customer === 'excluded') return [{ kind: 'dropped', reason: 'excluded' }];
    // The form of the id is checked first: a message WhatsApp could not have sent is refused at
    // once, whether or not the moment of the connection is known yet.
    const { externalId } = this.#ref(event, message.id);
    // The head of an album announces the photos that follow as messages of their own: nothing to
    // store, nothing unread, no turn of the AI.
    if (isAlbumHead(message)) return [];
    const occurredAt = new Date(message.timestamp * 1000);
    const account = accountOf(event);
    const connectedAt = await this.contacts.connectedAt(account);
    // History the account had before the platform was connected is never added (spec, 8). Until
    // the moment is known, nothing is added either: the job is retried (the session's WORKING, or
    // whatsapp.contacts, records the moment within minutes).
    if (connectedAt === undefined) throw new WhatsAppNotConnectedYetError();
    if (isHistory(occurredAt, connectedAt, event.receivedAt ?? new Date())) {
      return [{ kind: 'dropped', reason: 'before-connection' }];
    }
    // «Отвечать всем»: the customer's first message of a new contact — did the account talk to it
    // before it was connected? Asked once, now, before its conversation is made.
    const preexisting =
      customer.preexisting ||
      (customer.isNew === true &&
        !message.fromMe &&
        this.answering !== undefined &&
        (await this.answering.preexisting(account, customer.identities, connectedAt, event.id)));
    const attachments: InboundAttachment[] = message.hasMedia
      ? [
          {
            ...(message.media?.mimetype ? { mimeType: message.media.mimetype } : {}),
            ...(message.media?.filename ? { fileName: message.media.filename } : {}),
          },
        ]
      : [];
    const replyTo = replyToOf(message);
    const common = {
      channel: 'whatsapp' as const,
      // The conversation is the number's the customer wrote to (stage 10, part 54).
      account,
      identities: customer.identities,
      externalId,
      type: typeOf(message),
      text: textOf(message),
      occurredAt,
      attachments,
      ...(replyTo === undefined ? {} : { replyTo }),
    };
    if (message.fromMe) {
      const status = receiptOf(message);
      return [
        { kind: 'from-phone', message: { ...common, ...(status === undefined ? {} : { status }) } },
      ];
    }
    return [
      {
        kind: 'inbound',
        message: { ...common, ...(preexisting ? { preexisting: true } : {}) },
      },
    ];
  }

  /**
   * The customer behind the chat of a message. By the allow-list: the listed customer, or undefined
   * for any chat that is not one. While «Отвечать всем» is on: any person (WhatsAppNewContacts) —
   * `excluded` for an exception; `resolve` — a LID no row names is asked of WAHA (a message).
   */
  async #customerOf(
    event: StoredChannelEvent,
    sides: MessageSides,
    resolve = false,
  ): Promise<Customer | 'excluded' | undefined> {
    const chat = chatOf(this.#chatOf(event, sides));
    const account = accountOf(event);
    if (this.answering !== undefined && (chat.kind === 'phone' || chat.kind === 'lid')) {
      const rule = await this.answering.rule();
      if (rule.kind === 'all') {
        const contact = await this.answering.contactOf(account, chat, rule.excluded, resolve);
        if (contact === 'excluded') return 'excluded';
        // A new contact whose LID WAHA did not resolve may be an exception's: a manager's.
        return {
          identities: contact.identities,
          preexisting: contact.unresolved === true && !contact.known,
          isNew: !contact.known,
        };
      }
    }
    let number: string | undefined;
    if (chat.kind === 'phone') number = chat.number;
    else if (chat.kind === 'lid') number = await this.contacts.numberOfLid(chat.lid, account);
    if (number === undefined) return undefined;
    const known = await this.contacts.contactOf(number, account);
    const lid = chat.kind === 'lid' ? chat.lid : known?.lid;
    return {
      identities: [
        { kind: 'phone', externalId: number },
        ...(lid === undefined ? [] : [{ kind: 'lid' as const, externalId: lid }]),
      ],
      preexisting: known?.preexisting ?? false,
    };
  }

  /** The chat of a message (chatIdOf); an event that names none is not one this gateway reads. */
  #chatOf(event: StoredChannelEvent, sides: MessageSides): string {
    const chat = chatIdOf(sides);
    if (chat === undefined) throw new ChannelEventShapeError(event.id);
    return chat;
  }

  #ref(event: StoredChannelEvent, id: string): MessageRef {
    const externalId = canonicalMessageId(id);
    if (externalId === undefined) throw new ChannelEventShapeError(event.id);
    return { channel: 'whatsapp', account: accountOf(event), externalId };
  }

  #parse<T>(event: StoredChannelEvent, schema: z.ZodType<T>, value: unknown): T {
    const parsed = schema.safeParse(value);
    if (!parsed.success) throw new ChannelEventShapeError(event.id);
    return parsed.data;
  }
}
