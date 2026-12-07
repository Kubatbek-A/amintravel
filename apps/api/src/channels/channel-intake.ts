import type { AccountId, Channel } from '../db/schema.js';

/** A webhook as it came: the bytes of its body, before any parsing, and its headers. */
export interface WebhookDelivery {
  body: Buffer;
  /** A header by its lower-case name; the first value when it came more than once. */
  header(name: string): string | undefined;
}

/**
 * Why an event was dropped where it came in. Only a count of each is kept (DroppedChannelEvents):
 * never the number, the chat, the ids or the text of the event.
 */
export const DROP_REASONS = [
  /** Signed, but not an event we can read. */
  'malformed',
  /** Of a session of the gateway that is not ours. */
  'other-session',
  /** A kind of event the pipeline does not use (yet). */
  'unused-event',
  /** A message event that names no chat. */
  'no-chat',
  /** A person's chat whose number is not on the allow-list. */
  'not-listed',
  /** A person's chat by a LID that is not one of a listed number. */
  'unknown-lid',
  /** A person's chat whose number is an exception of «Отвечать всем» (stage 6, part 5). */
  'excluded',
  'group',
  'status',
  'newsletter',
  'broadcast',
  /** A chat id of a form we do not know. */
  'unknown-chat',
  /** The chat with the connected account itself (`me`): never a customer, whatever the list says. */
  'own-chat',
  /** Signed, but older than a week: a delivery played back, not one WAHA is making. */
  'stale',
  /** A wrong or missing signature (or no key): counted by the receiver; nothing else is kept. */
  'unauthorized',
  /** Instagram: the account's own message as the channel repeats it (an echo), not a customer's. */
  'echo',
] as const;
export type DropReason = (typeof DROP_REASONS)[number];

/** What became of a delivered webhook. */
export type Reception =
  /** The signature is missing or wrong (or no key is configured): answered 401, nothing kept. */
  | { outcome: 'unauthorized' }
  /**
   * Signed, but nothing of it may be kept: answered 200 (the gateway would repeat it otherwise)
   * and only counted. `event` is one of the channel's known kinds of event, or `other`.
   */
  | { outcome: 'dropped'; event: string; reason: DropReason }
  /** A chat on the allow-list: stored with its job (`webhook.process`). */
  | {
      outcome: 'admitted';
      /** The channel's id of the event: a repeated delivery is stored once. */
      sourceId: string;
      event: string;
      /** What is stored of the event: as it came, less what we must not keep. */
      payload: Record<string, unknown>;
      /** The number whose session sent it (WhatsApp, stage 10, part 54); none — the first. */
      account?: AccountId;
    };

/**
 * Where a channel's webhook comes in (spec, section 8: «приём входящего»; the web role). It checks
 * the signature over the bytes as they came, reads the envelope and decides whether the chat may be
 * kept at all — before anything is written, and without a call outside the process: the rule of
 * the contacts (ContactPolicy.cachedRule) comes from the settings' cache. The rest of the channel
 * (what an event means, sending, files) is its ChannelGateway, in the worker.
 */
export interface ChannelIntake {
  readonly channel: Channel;
  receive(delivery: WebhookDelivery): Promise<Reception>;
  /**
   * The check of the webhook's address, for a channel that makes one (Instagram: `GET` with
   * `hub.mode`, `hub.verify_token`, `hub.challenge`): the text to answer with, or null — refused.
   * A channel without it has no such check (its `GET` answers 404).
   */
  handshake?(query: WebhookQuery): string | null;
}

/** The query of a webhook's `GET`: a parameter by its name, the first value when it came twice. */
export type WebhookQuery = (name: string) => string | undefined;
