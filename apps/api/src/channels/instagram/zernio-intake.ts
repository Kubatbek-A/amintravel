import { createHmac, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import * as z from 'zod';
import { type AppConfig, type ZernioConfig, zernioConfigOf } from '../../config/config.js';
import { InjectConfig } from '../../config/config.module.js';
import { ContactPolicy, ruleAddresses } from '../../conversations/contact-policy.js';
import { SettingsService } from '../../settings/settings.service.js';
import type { ChannelIntake, DropReason, Reception, WebhookDelivery } from '../channel-intake.js';
import { STALE_EVENT_MS } from '../whatsapp/waha-intake.js';
import { InstagramAccountStore } from './instagram-account.js';
import { shapeOf } from './instagram-intake.js';
import type { SendersLogger } from './instagram-senders.js';

/** The header Zernio signs a webhook with: lower-case hex of HMAC-SHA256 of the body. */
export const ZERNIO_SIGNATURE_HEADER = 'x-zernio-signature';
/** A customer's message. */
export const ZERNIO_RECEIVED_EVENT = 'message.received';
/** A message that left the account: kept only when it did not go through the API. */
export const ZERNIO_SENT_EVENT = 'message.sent';
/** The account was connected (again), in Zernio's dashboard or from the panel (stage 10, part 29). */
export const ZERNIO_ACCOUNT_CONNECTED_EVENT = 'account.connected';
/** The account was disconnected, or its connection broke: it must be connected again. */
export const ZERNIO_ACCOUNT_DISCONNECTED_EVENT = 'account.disconnected';
/**
 * How the `instagram` identity of a contact is written under Zernio: the prefix and Zernio's id of
 * the conversation (see ZernioGateway for why).
 */
export const ZERNIO_ADDRESS_PREFIX = 'zernio:';

const SIGNATURE = /^[0-9a-f]{64}$/;

/** What every event of Zernio has; a test event has nothing more (`POST /v1/webhooks/test`). */
const EnvelopeSchema = z.looseObject({
  id: z.string().min(1).max(200),
  event: z.string().max(100),
  test: z.boolean().optional(),
});

/** What `account.connected` and `account.disconnected` are read for (`WebhookPayloadAccount*`). */
const AccountEventSchema = z.looseObject({
  timestamp: z.string().max(100).optional(),
  account: z.looseObject({
    accountId: z.string().min(1).max(100),
    platform: z.string().max(50).optional(),
  }),
});

const nameLike = z.string().max(200).nullable().optional();

/**
 * The fields of `message.received` and `message.sent` the intake reads, as the docs state them
 * (docs.zernio.com/webhooks/inbox). `text` and the people's fields are read tolerantly.
 */
const MessageEventSchema = z.looseObject({
  message: z.looseObject({
    conversationId: z.string().min(1).max(500),
    platform: z.string().max(50),
    platformMessageId: z.string().min(1).max(1_000),
    direction: z.string().max(20),
    text: z.string().max(20_000).nullable().optional(),
    sender: z.looseObject({ username: nameLike, name: nameLike }).optional(),
    sentAt: z.string().max(40),
    sentVia: z.string().max(40).nullable().optional(),
    /**
     * The files of the message (stage 9, part 3; docs.zernio.com/webhooks/inbox/message-received):
     * `type` image, video, file, sticker, audio, share or unsupported_type; `originalType` when it
     * differs (a story mention is a share); `url` — Instagram's CDN, no authentication, expiring.
     */
    attachments: z
      .array(
        z.looseObject({
          type: z.string().min(1).max(50),
          originalType: z.string().max(50).nullable().optional(),
          mimeType: z.string().max(100).nullable().optional(),
          url: z.string().max(4_000).nullable().optional(),
        }),
      )
      .max(20)
      .optional()
      .catch(undefined),
  }),
  conversation: z
    .looseObject({ participantUsername: nameLike, participantName: nameLike })
    .optional(),
  account: z.looseObject({ accountId: z.string().min(1).max(100) }),
  metadata: z.looseObject({ standby: z.boolean().optional() }).nullable().optional(),
});

/** What the intake keeps of an admitted event: only what the gateway reads. */
export interface ZernioStoredEvent {
  /** `zernio:<conversation id>`: the `instagram` identity of the contact. */
  address: string;
  platformMessageId: string;
  text: string;
  /** When the message was written, in milliseconds. */
  sentAt: number;
  /** Lower case; none when Zernio gives none (only under `*`). */
  username?: string;
  name?: string;
  /** The files of the message, as Zernio names them (stage 9, part 3); none — a text alone. */
  attachments?: ZernioStoredAttachment[];
}

/** A file of a message: its kind, its type of media when known, the address of Instagram's CDN. */
export interface ZernioStoredAttachment {
  type: string;
  mimeType?: string;
  url?: string;
}

/**
 * Instagram Direct's webhook as Zernio delivers it (docs.zernio.com/webhooks): the signature over
 * the bytes as they came, in constant time, and one message per event. Kept: `message.received` of
 * the connected account (the database's, InstagramAccountStore: stage 10, part 29; before,
 * ZERNIO_ACCOUNT_ID) on Instagram with a text, and `message.sent` with
 * `sentVia` null — a person typing in the Instagram app (ZernioGateway tells it from an echo of our
 * own send). Each only for a contact INSTAGRAM_ALLOWED_USERNAMES admits (ContactPolicy); a sender
 * outside it is only counted, never stored or logged. A message of files alone is kept with them
 * (stage 9, part 3). Everything else — a test event, another account or platform, a message with
 * neither a text nor a file, a standby message (another app owns the thread),
 * anything `sentVia` names — is dropped. `account.disconnected` of the connected account marks it
 * to be connected again, its `account.connected` lifts that (stage 10, part 29); neither is stored.
 *
 * No call outside the process: Zernio waits for the answer at most 5 seconds, and the event names
 * the sender's username itself. The id of the event is the id it is kept under: Zernio repeats it
 * on every retry, and a retry is stored once. Only what the gateway reads is kept (ZernioStoredEvent).
 *
 * The URL is Instagram's own (`/api/webhooks/instagram`), so Caddy needs no change; the `GET`
 * handshake is not used.
 */
@Injectable()
export class ZernioIntake implements ChannelIntake {
  readonly channel = 'instagram' as const;
  readonly #config: ZernioConfig | undefined;
  readonly #policy: ContactPolicy;
  readonly #logger: SendersLogger;
  readonly #accounts: Pick<
    InstagramAccountStore,
    'cachedAccountId' | 'current' | 'markNeedsReconnect' | 'markWorking'
  >;

  constructor(
    @InjectConfig() config: AppConfig,
    settings: SettingsService,
    @InjectPinoLogger(ZernioIntake.name) logger: SendersLogger,
    @Inject(InstagramAccountStore)
    accounts: Pick<
      InstagramAccountStore,
      'cachedAccountId' | 'current' | 'markNeedsReconnect' | 'markWorking'
    >,
  ) {
    this.#config = zernioConfigOf(config);
    this.#policy = new ContactPolicy(settings, config);
    this.#logger = logger;
    this.#accounts = accounts;
  }

  async receive(delivery: WebhookDelivery): Promise<Reception> {
    const config = this.#config;
    if (
      config === undefined ||
      !isSigned(delivery.body, delivery.header(ZERNIO_SIGNATURE_HEADER), config)
    ) {
      return { outcome: 'unauthorized' };
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(delivery.body.toString('utf8'));
    } catch {
      return dropped('other', 'malformed');
    }
    const envelope = EnvelopeSchema.safeParse(parsed);
    if (!envelope.success) return dropped('other', 'malformed');
    if (envelope.data.test === true) return dropped('other', 'unused-event');
    const event = envelope.data.event;
    if (event === ZERNIO_ACCOUNT_CONNECTED_EVENT || event === ZERNIO_ACCOUNT_DISCONNECTED_EVENT) {
      return this.#accountEvent(event, parsed);
    }
    if (event !== ZERNIO_RECEIVED_EVENT && event !== ZERNIO_SENT_EVENT) {
      return dropped('other', 'unused-event');
    }
    const read = MessageEventSchema.safeParse(parsed);
    if (!read.success) {
      // The names of the fields only — never a value: enough to see which form Zernio sent.
      this.#logger.warn(
        { shape: shapeOf(parsed) },
        'zernio event of a form the intake does not read',
      );
      return dropped(event, 'malformed');
    }
    const { message, conversation, account, metadata } = read.data;
    if (account.accountId !== (await this.#accounts.cachedAccountId())) {
      return dropped(event, 'other-session');
    }
    if (message.platform !== 'instagram') return dropped(event, 'unused-event');
    if (event === ZERNIO_RECEIVED_EVENT) {
      if (message.direction !== 'incoming') return dropped(event, 'echo');
      // Another app owns the conversation: Zernio's docs say a bot must skip these.
      if (metadata?.standby === true) return dropped(event, 'unused-event');
    } else {
      // A message the API, the dashboard or an automation sent: not a person on the phone.
      if (message.sentVia !== null && message.sentVia !== undefined) return dropped(event, 'echo');
    }
    // A message of files alone is kept too (stage 9, part 3: a voice message or a photo was
    // dropped, and the customer got no answer at all).
    const text = message.text?.trim() ?? '';
    const files: ZernioStoredAttachment[] = (message.attachments ?? []).map((file) => ({
      type: (file.originalType ?? file.type).toLowerCase(),
      ...(file.mimeType ? { mimeType: file.mimeType } : {}),
      ...(file.url ? { url: file.url } : {}),
    }));
    if (text === '' && files.length === 0) return dropped(event, 'unused-event');
    const sentAt = Date.parse(message.sentAt);
    if (Number.isNaN(sentAt)) return dropped(event, 'malformed');
    if (Date.now() - sentAt > STALE_EVENT_MS) return dropped(event, 'stale');

    // On `message.sent` the sender is the business: the other party is `conversation.participant*`.
    const username = normalUsername(
      event === ZERNIO_RECEIVED_EVENT
        ? (message.sender?.username ?? conversation?.participantUsername)
        : conversation?.participantUsername,
    );
    const name =
      (event === ZERNIO_RECEIVED_EVENT ? message.sender?.name : undefined) ??
      conversation?.participantName ??
      undefined;
    const address = `${ZERNIO_ADDRESS_PREFIX}${message.conversationId}`;
    const rule = await this.#policy.cachedRule('instagram');
    const admitted =
      ruleAddresses(rule, [
        { kind: 'instagram', externalId: address },
        ...(username === undefined
          ? []
          : [{ kind: 'instagram_username' as const, externalId: username }]),
      ]).length > 0;
    if (!admitted) return dropped(event, 'not-listed');

    const payload: ZernioStoredEvent = {
      address,
      platformMessageId: message.platformMessageId,
      text,
      sentAt,
      ...(username === undefined ? {} : { username }),
      ...(name === undefined || name === '' ? {} : { name }),
      ...(files.length === 0 ? {} : { attachments: files }),
    };
    return {
      outcome: 'admitted',
      sourceId: envelope.data.id,
      event,
      payload: { ...payload },
    };
  }

  /**
   * `account.disconnected` of the connected account (stage 10, part 29): it must be connected
   * again — the alerts show it, the AI does not answer Instagram meanwhile; its `account.connected`
   * (connected again, in Zernio's dashboard too) lifts that. Another account's changes nothing: an
   * account becomes the channel's only by «Подключить» in the panel. Nothing is stored as an event.
   */
  async #accountEvent(event: string, parsed: unknown): Promise<Reception> {
    const read = AccountEventSchema.safeParse(parsed);
    if (!read.success) return dropped(event, 'malformed');
    const { accountId, platform } = read.data.account;
    if (platform !== undefined && platform !== 'instagram') return dropped(event, 'unused-event');
    if (accountId !== (await this.#accounts.cachedAccountId())) {
      return dropped(event, 'other-session');
    }
    if (event === ZERNIO_ACCOUNT_DISCONNECTED_EVENT) {
      // A late repeat of an old disconnect, after the same account was connected again, must not
      // silence the bot: an event older than the connection is let go.
      const happenedAt = Date.parse(read.data.timestamp ?? '');
      const connectedAt = (await this.#accounts.current())?.connectedAt ?? null;
      if (!Number.isNaN(happenedAt) && connectedAt !== null && happenedAt < connectedAt.getTime()) {
        return dropped(event, 'unused-event');
      }
      await this.#accounts.markNeedsReconnect(accountId);
    } else {
      await this.#accounts.markWorking(accountId);
    }
    return dropped(event, 'unused-event');
  }
}

/** Whether the body is the one Zernio signed with the endpoint's secret: in constant time. */
function isSigned(body: Buffer, signature: string | undefined, config: ZernioConfig): boolean {
  const hex = signature?.trim();
  if (hex === undefined || !SIGNATURE.test(hex)) return false;
  const expected = createHmac('sha256', config.webhookSecret.reveal()).update(body).digest();
  return timingSafeEqual(expected, Buffer.from(hex, 'hex'));
}

/** A username as the allow-list writes it: lower case, without `@`; none when there is none. */
function normalUsername(value: string | null | undefined): string | undefined {
  const name = value?.trim().replace(/^@/, '').toLowerCase();
  return name === undefined || name === '' ? undefined : name;
}

function dropped(event: string, reason: DropReason): Reception {
  return { outcome: 'dropped', event, reason };
}
