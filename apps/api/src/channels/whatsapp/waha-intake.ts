import { Inject, Injectable, Optional } from '@nestjs/common';
import * as z from 'zod';
import type { AppConfig } from '../../config/config.js';
import { InjectConfig } from '../../config/config.module.js';
import { SettingsService } from '../../settings/settings.service.js';
import type { ChannelIntake, DropReason, Reception, WebhookDelivery } from '../channel-intake.js';
import { EventShapes, NOT_JSON } from './event-shapes.js';
import { LidDirectory } from './lid-directory.js';
import { WAHA_EVENTS, WAHA_SESSION } from './waha-names.js';
import { chatIdOf, chatOf, isOwnChat } from './waha-ids.js';
import {
  hasValidWahaSignature,
  WAHA_HMAC_ALGORITHM_HEADER,
  WAHA_HMAC_HEADER,
} from './waha-signature.js';

// Defined apart, so the modules the intake depends on can use them without an import cycle.
export { WAHA_EVENTS, WAHA_SESSION };

/** The events of a listed chat that are kept: messages, receipts, edits, deletions, reactions. */
const CHAT_EVENTS: readonly string[] = [
  'message.any',
  'message.ack',
  'message.edited',
  'message.revoked',
  'message.reaction',
];

/**
 * A signed delivery older than this is dropped as `stale`: a delivery recorded and played back
 * later would otherwise be stored again once the cleanup (30 days) removed its row. WAHA retries a
 * delivery for seconds, not days.
 */
export const STALE_EVENT_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * The envelope of every WAHA event (docs/discovery/07-channels-refresh.md, section 3.4): only what
 * the intake reads; the rest is kept as it came.
 */
const EnvelopeSchema = z.looseObject({
  id: z.string().min(1).max(200),
  /** When the event was created, in milliseconds (the OpenAPI makes it required). */
  timestamp: z.number().nonnegative(),
  event: z.string().min(1).max(100),
  session: z.string().max(200),
  payload: z.record(z.string(), z.unknown()),
});

/**
 * What names the chat of a message: its sides and its id. GOWS leaves `to` null either way (seen
 * on the live number, 2026-10-11): the chat of our own message is then only in its id (chatIdOf).
 */
const MessageSidesSchema = z.looseObject({
  id: z.string().max(300).nullish(),
  from: z.string().max(200).nullish(),
  to: z.string().max(200).nullish(),
  fromMe: z.boolean(),
});

/** The connected account as the envelope names it (`me`): its number and, in GOWS, its LID. */
const OwnAccountSchema = z.looseObject({
  id: z.string().max(200).nullish(),
  lid: z.string().max(200).nullish(),
});

/**
 * Fields of the envelope that are never stored: `me` is the connected account — the owner's own
 * number — and `environment` describes the gateway.
 */
const NOT_KEPT = ['me', 'environment'];

/**
 * The WhatsApp webhook as WAHA delivers it: the signature over the body as it came, the envelope,
 * and the chat — which must be a person whose number is on the allow-list (`whatsapp.allowedNumbers`)
 * for anything of the event to be kept. Everything else — the owner's other chats, groups,
 * statuses, channels, broadcast lists, and their receipts, edits, deletions and reactions — is
 * dropped here and only counted (stage 3, the owner's decision 3). The session's own configuration
 * filters statuses, groups, channels and broadcasts too (part 3); this check does not rely on it.
 *
 * The chat is the other party: `from` of the customer's message, `to` of ours — or, where the
 * engine leaves `to` empty (GOWS), the chat the message's id names (chatIdOf). The chat with the
 * account itself (`me` of the envelope: its number or its LID) is never a customer's, whatever the
 * list says (`own-chat`).
 *
 * A chat by LID is admitted when it is the LID WAHA gave for a listed number (LidDirectory: the
 * worker resolves them, `whatsapp.contacts`) and that number is still on the list; a LID nobody
 * resolved is never admitted (closed by default). The session's status has no chat: it is kept
 * for the worker (the moment of connection, the LIDs to resolve). A delivery older than
 * STALE_EVENT_MS is dropped.
 *
 * While the owner switched it on, the shape of every signed delivery — never its content — is kept
 * for the check on the live number (EventShapes, stage 3 part 4); off, nothing of it is kept.
 */
@Injectable()
export class WahaIntake implements ChannelIntake {
  readonly channel = 'whatsapp' as const;

  constructor(
    @InjectConfig() private readonly config: AppConfig,
    private readonly settings: SettingsService,
    private readonly lids: LidDirectory,
    @Optional() @Inject(EventShapes) private readonly shapes?: EventShapes,
  ) {}

  async receive(delivery: WebhookDelivery): Promise<Reception> {
    const key = this.config.WAHA_WEBHOOK_HMAC_KEY;
    if (
      key === undefined ||
      !hasValidWahaSignature(
        delivery.body,
        delivery.header(WAHA_HMAC_HEADER),
        delivery.header(WAHA_HMAC_ALGORITHM_HEADER),
        key,
      )
    ) {
      return { outcome: 'unauthorized' };
    }
    let parsed: unknown = NOT_JSON;
    try {
      parsed = JSON.parse(delivery.body.toString('utf8'));
    } catch {
      // Not JSON: dropped as malformed below.
    }
    const reception =
      parsed === NOT_JSON ? dropped('other', 'malformed') : await this.#read(parsed);
    // While the owner switched the capture on: the shape of the delivery, never its content.
    if (reception.outcome !== 'unauthorized') this.shapes?.record(parsed, reception);
    return reception;
  }

  /** What becomes of a signed delivery: read from its envelope and the chat it names. */
  async #read(parsed: unknown): Promise<Reception> {
    const envelope = EnvelopeSchema.safeParse(parsed);
    if (!envelope.success) return dropped('other', 'malformed');
    const { id, timestamp, event, session, payload } = envelope.data;
    const label = (WAHA_EVENTS as readonly string[]).includes(event) ? event : 'other';
    if (session !== WAHA_SESSION) return dropped(label, 'other-session');
    if (Date.now() - timestamp > STALE_EVENT_MS) return dropped(label, 'stale');
    if (event === 'session.status') return admitted(envelope.data);
    if (!CHAT_EVENTS.includes(event)) return dropped(label, 'unused-event');

    // A deletion names the chat in the message that replaced the deleted one.
    const message = event === 'message.revoked' ? (payload['after'] ?? payload['before']) : payload;
    const sides = MessageSidesSchema.safeParse(message);
    const chatId = sides.success ? chatIdOf(sides.data) : undefined;
    if (chatId === undefined) return dropped(label, 'no-chat');
    const chat = chatOf(chatId);
    const me = OwnAccountSchema.safeParse(envelope.data['me']);
    if (isOwnChat(chat, me.success ? me.data : undefined)) return dropped(label, 'own-chat');
    let number: string;
    switch (chat.kind) {
      case 'phone':
        number = chat.number;
        break;
      case 'lid': {
        const resolved = await this.lids.numberOf(chat.lid);
        if (resolved === undefined) return dropped(label, 'unknown-lid');
        number = resolved;
        break;
      }
      case 'unknown':
        return dropped(label, 'unknown-chat');
      default:
        return dropped(label, chat.kind);
    }
    const allowed = await this.settings.get('whatsapp.allowedNumbers');
    if (!allowed.includes(number)) return dropped(label, 'not-listed');
    return admitted({ ...envelope.data, id, event });
  }
}

/** The event as it is kept: as it came, without the fields that are never stored. */
function admitted(envelope: Record<string, unknown> & { id: string; event: string }): Reception {
  const kept: Record<string, unknown> = { ...envelope };
  for (const field of NOT_KEPT) delete kept[field];
  return { outcome: 'admitted', sourceId: envelope.id, event: envelope.event, payload: kept };
}

function dropped(event: string, reason: DropReason): Reception {
  return { outcome: 'dropped', event, reason };
}
