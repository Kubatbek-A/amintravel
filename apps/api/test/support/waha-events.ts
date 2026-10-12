import { randomBytes } from 'node:crypto';

/*
 * WAHA's webhook events as its OpenAPI 2026.9.2 documents them (`WAHAWebhookMessageAny`,
 * `…MessageAck`, `…MessageEdited`, `…MessageRevoked`, `…MessageReaction`, `…SessionStatus`, with
 * `WAMessage`, `WAMessageAckBody`, `WAMessageEditedBody`, `WAMessageRevokedBody`,
 * `WAMessageReaction`, `WASessionStatusBody`), engine GOWS. Every required field of the schema is
 * there, with values of its documented form; `_data` stands for the engine's raw message, which
 * the platform never reads. No number of a real person: the tests pass their own.
 *
 * Part 4 compares these with the events of the live number and records the differences.
 */

/** The owner's own account: the `me` of every event (never stored). */
export const ME = { id: '996700000000@c.us', lid: '100000000000001@lid', pushName: 'Владелец' };

/** WhatsApp's id of a message: 20 to 32 hex digits, upper case (`3EB0…`). */
export const messageIdOf = () => `3EB0${randomBytes(8).toString('hex').toUpperCase()}`;
/** WAHA's id of an event: `evt_` and a lower-case ULID. */
export const eventIdOf = () => `evt_01${randomBytes(12).toString('hex').slice(0, 24)}`;

/** The envelope of every event, with the time of the event in milliseconds. */
export function envelope(event: string, payload: Record<string, unknown>, at = Date.now()) {
  return {
    id: eventIdOf(),
    timestamp: at,
    session: 'default',
    metadata: {},
    engine: 'GOWS',
    event,
    payload,
    me: ME,
    environment: {
      version: '2026.9.2',
      engine: 'GOWS',
      tier: 'CORE',
      browser: null,
      platform: 'linux/x64',
      worker: { id: null },
    },
  };
}

export interface MessageOptions {
  /** The other party's chat id: `996…@c.us`, `…@lid`, `…@g.us`, `status@broadcast`, … */
  chat: string;
  fromMe?: boolean;
  /** `app` — the phone, `api` — the platform (only with `fromMe`). */
  source?: 'app' | 'api';
  id?: string;
  body?: string;
  /** Seconds. */
  timestamp?: number;
  media?: { mimetype: string; filename?: string | null };
}

/**
 * `WAMessage`: a message either way. `from` is the chat either way, as GOWS gives it (the live
 * number, 2026-10-12: our own message from the phone is `from` the customer's chat, not the
 * account); `to` holds the owner's chat for a customer's message.
 */
export function wamessage(options: MessageOptions) {
  const fromMe = options.fromMe ?? false;
  const id = options.id ?? messageIdOf();
  return {
    id: `${fromMe}_${options.chat}_${id}`,
    timestamp: options.timestamp ?? Math.floor(Date.now() / 1000),
    from: options.chat,
    fromMe,
    source: fromMe ? (options.source ?? 'app') : 'app',
    to: fromMe ? options.chat : ME.id,
    participant: null,
    body: options.body ?? '',
    hasMedia: options.media !== undefined,
    // Automatic downloads are off: the file is described, its address is empty.
    media:
      options.media === undefined
        ? null
        : { url: null, mimetype: options.media.mimetype, filename: options.media.filename ?? null },
    mediaUrl: null,
    ack: fromMe ? 1 : 2,
    ackName: fromMe ? 'SERVER' : 'DEVICE',
    replyTo: null,
    _data: { Info: { Chat: options.chat, PushName: 'Клиент' } },
  };
}

export const messageAny = (options: MessageOptions, at?: number) =>
  envelope('message.any', wamessage(options), at);

/** `WAMessageAckBody` of a message: our own, unless `fromMe` says otherwise. */
export function messageAck(chat: string, id: string, ack: -1 | 0 | 1 | 2 | 3 | 4, fromMe = true) {
  const names = { [-1]: 'ERROR', 0: 'PENDING', 1: 'SERVER', 2: 'DEVICE', 3: 'READ', 4: 'PLAYED' };
  return envelope('message.ack', {
    id: `${fromMe}_${chat}_${id}`,
    from: chat,
    to: fromMe ? chat : ME.id,
    participant: null,
    fromMe,
    ack,
    ackName: names[ack],
    _data: {},
  });
}

/** `WAMessageEditedBody`: the new version, and the id of the message it replaces. */
export function messageEdited(options: MessageOptions & { editedId: string }) {
  const fromMe = options.fromMe ?? false;
  return envelope('message.edited', {
    ...wamessage(options),
    editedMessageId: `${fromMe}_${options.chat}_${options.editedId}`,
  });
}

/** `WAMessageRevokedBody`: the deleted message's id, and the message that replaced it. */
export function messageRevoked(options: MessageOptions & { revokedId: string }) {
  return envelope('message.revoked', {
    revokedMessageId: options.revokedId,
    after: wamessage({ ...options, body: '' }),
    before: null,
    _data: {},
  });
}

/** `WAMessageReaction`: an emoji, or `''` for a reaction taken back. */
export function messageReaction(options: MessageOptions & { emoji: string; reactedTo: string }) {
  const message = wamessage(options);
  return envelope('message.reaction', {
    id: message.id,
    timestamp: message.timestamp,
    from: message.from,
    fromMe: message.fromMe,
    source: message.source,
    to: message.to,
    participant: null,
    reaction: { text: options.emoji, messageId: options.reactedTo },
  });
}

/** `WASessionStatusBody`. */
export function sessionStatus(status: string, at?: number) {
  return envelope(
    'session.status',
    { name: 'default', status, statuses: [{ status, timestamp: at ?? Date.now() }] },
    at,
  );
}
