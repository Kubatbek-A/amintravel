import { Injectable } from '@nestjs/common';
import * as z from 'zod';
import type { AppConfig } from '../../config/config.js';
import { InjectConfig } from '../../config/config.module.js';
import { SettingsService } from '../../settings/settings.service.js';
import type { ChannelIntake, DropReason, Reception, WebhookDelivery } from '../channel-intake.js';
import { chatOf } from './waha-ids.js';
import {
  hasValidWahaSignature,
  WAHA_HMAC_ALGORITHM_HEADER,
  WAHA_HMAC_HEADER,
} from './waha-signature.js';

/** The one WAHA session of the platform (stage 3 plan, section 3). */
export const WAHA_SESSION = 'default';

/**
 * The events the session subscribes to (stage 3 plan, section 3), the only names a count of
 * dropped events shows; any other comes as `other`.
 */
export const WAHA_EVENTS = [
  'message.any',
  'message.ack',
  'message.edited',
  'message.revoked',
  'message.reaction',
  'session.status',
] as const;

/**
 * The events that are kept for a listed chat. Reactions and the session's status come too, but
 * part 2 keeps neither: part 3 decides where a reaction goes, and the watchdog (part 5) reads the
 * session's status.
 */
const KEPT_EVENTS: readonly string[] = [
  'message.any',
  'message.ack',
  'message.edited',
  'message.revoked',
];

/**
 * The envelope of every WAHA event (docs/discovery/07-channels-refresh.md, section 3.4): only what
 * the intake reads; the rest is kept as it came.
 */
const EnvelopeSchema = z.looseObject({
  id: z.string().min(1).max(200),
  event: z.string().min(1).max(100),
  session: z.string().max(200),
  payload: z.record(z.string(), z.unknown()),
});

/** The side of a message that names its chat: the other party, whichever way it went. */
const MessageSidesSchema = z.looseObject({
  from: z.string().max(200),
  to: z.string().max(200),
  fromMe: z.boolean(),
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
 * A chat by LID is dropped for now: the LIDs of the listed numbers are resolved in part 3, and a
 * LID nobody resolved is never admitted (closed by default).
 */
@Injectable()
export class WahaIntake implements ChannelIntake {
  readonly channel = 'whatsapp' as const;

  constructor(
    @InjectConfig() private readonly config: AppConfig,
    private readonly settings: SettingsService,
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
    let parsed: unknown;
    try {
      parsed = JSON.parse(delivery.body.toString('utf8'));
    } catch {
      return dropped('other', 'malformed');
    }
    const envelope = EnvelopeSchema.safeParse(parsed);
    if (!envelope.success) return dropped('other', 'malformed');
    const { id, event, session, payload } = envelope.data;
    const label = (WAHA_EVENTS as readonly string[]).includes(event) ? event : 'other';
    if (session !== WAHA_SESSION) return dropped(label, 'other-session');
    if (!KEPT_EVENTS.includes(event)) return dropped(label, 'unused-event');

    // A deletion names the chat in the message that replaced the deleted one.
    const message = event === 'message.revoked' ? (payload['after'] ?? payload['before']) : payload;
    const sides = MessageSidesSchema.safeParse(message);
    if (!sides.success) return dropped(label, 'no-chat');
    const chat = chatOf(sides.data.fromMe ? sides.data.to : sides.data.from);
    switch (chat.kind) {
      case 'phone': {
        const allowed = await this.settings.get('whatsapp.allowedNumbers');
        if (!allowed.includes(chat.number)) return dropped(label, 'not-listed');
        break;
      }
      case 'lid':
        return dropped(label, 'unknown-lid');
      case 'unknown':
        return dropped(label, 'unknown-chat');
      default:
        return dropped(label, chat.kind);
    }
    const kept: Record<string, unknown> = { ...envelope.data };
    for (const field of NOT_KEPT) delete kept[field];
    return { outcome: 'admitted', sourceId: id, event, payload: kept };
  }
}

function dropped(event: string, reason: DropReason): Reception {
  return { outcome: 'dropped', event, reason };
}
