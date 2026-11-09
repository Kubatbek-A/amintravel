import { createHash } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import * as z from 'zod';
import { type AppConfig, type InstagramConfig, instagramConfigOf } from '../../config/config.js';
import { InjectConfig } from '../../config/config.module.js';
import { ContactPolicy, ruleAddresses } from '../../conversations/contact-policy.js';
import { SettingsService } from '../../settings/settings.service.js';
import type {
  ChannelIntake,
  DropReason,
  Reception,
  WebhookDelivery,
  WebhookQuery,
} from '../channel-intake.js';
import { STALE_EVENT_MS } from '../whatsapp/waha-intake.js';
import type { InstagramClient } from './instagram-client.js';
import { INSTAGRAM_CLIENT } from './instagram.providers.js';
import { InstagramSenders, type SendersLogger } from './instagram-senders.js';
import {
  hasValidInstagramSignature,
  INSTAGRAM_SIGNATURE_HEADER,
  sameWord,
} from './instagram-signature.js';

/** The only kind of event the quick test keeps: a person's text. */
export const INSTAGRAM_MESSAGES_EVENT = 'messages';
/** Where the intake adds the sender's username to a kept item (ours, never Meta's). */
export const USERNAME_KEY = 'aminUsername';
/** A challenge of Meta's check is a number; anything else of this form is answered too. */
const CHALLENGE = /^[A-Za-z0-9_-]{1,200}$/;

/** Markers of the items of `changes` that are not read. */
const MALFORMED = Symbol('malformed');
const UNUSED = Symbol('unused');

/**
 * A moment as Meta writes it: milliseconds as a number in the events; the dashboard's test event
 * writes seconds, as a string. Read as milliseconds either way.
 */
const TimestampSchema = z
  .union([
    z.number(),
    z
      .string()
      .regex(/^\d{1,16}$/)
      .transform(Number),
  ])
  .pipe(z.number().nonnegative())
  .transform((value) => (value < 1e12 ? value * 1000 : value));

/** The envelope of every webhook of Instagram: only what the intake reads. */
const EnvelopeSchema = z.looseObject({
  object: z.string().max(100),
  entry: z
    .array(
      z.looseObject({
        id: z.string().max(100).optional(),
        time: TimestampSchema.optional(),
        messaging: z.array(z.unknown()).max(1_000).optional(),
        changes: z.array(z.unknown()).max(1_000).optional(),
      }),
    )
    .max(1_000),
});

/** The same item in the form of `changes` (not confirmed for Unified Login): `value` is it. */
const ChangeSchema = z.looseObject({ field: z.string().max(100), value: z.unknown() });

/** One item of `messaging`: who, to whom, when, and the message. */
const ItemSchema = z.looseObject({
  sender: z.looseObject({ id: z.string().min(1).max(100) }),
  recipient: z.looseObject({ id: z.string().min(1).max(100) }),
  timestamp: TimestampSchema,
  message: z
    .looseObject({
      mid: z.string().min(1).max(1_000).optional(),
      text: z.string().max(20_000).optional(),
      is_echo: z.boolean().optional(),
      is_deleted: z.boolean().optional(),
    })
    .optional(),
});
type Item = z.infer<typeof ItemSchema>;

/** An item that may be kept, if its sender is listed (or everyone is). */
interface Candidate {
  entryId: string;
  entryTime: number | undefined;
  item: Item & { message: { mid: string } };
}

/**
 * Instagram Direct's webhook as Meta delivers it (stage 7, the quick test;
 * docs/discovery/10-instagram-unified-login.md, sections 0, 4 and 5): the signature over the body
 * as it came (`X-Hub-Signature-256`, the app's secret), the envelope, and every item of it. One
 * delivery may carry many items; an item is kept only when it is a person's text to the connected
 * account — `entry.id` and `recipient.id` the account (INSTAGRAM_ACCOUNT_ID), not an echo of the
 * account's own message, with a `mid` and a text (no attachment alone, no deletion, reaction or
 * receipt) — and its sender is one of the usernames of INSTAGRAM_ALLOWED_USERNAMES (ContactPolicy,
 * the rule `usernames`), or anyone with INSTAGRAM_ALLOWED_USERNAMES=`*` (the rule `everyone`: every
 * private chat of the account is kept — the agency's account only). The items under
 * `entry[].changes[]` with `field: messages` are read as those of `messaging[]`: the form Meta uses
 * for Unified Login is not confirmed.
 *
 * The webhook names the sender by IGSID alone, so the username is asked of the Graph API
 * (InstagramSenders: cached, ≤ 3 s, a failure is "not listed"). This is the one exception to "no
 * call outside the process" of ChannelIntake, and a deliberate one: the account is the owner's
 * personal one and delivers all his private chats, and only listed usernames may be kept — nothing
 * of any other sender is stored or logged, only counted.
 *
 * With `*` the username is still asked, to name the contact, but a failed lookup or none keeps the
 * item all the same, without USERNAME_KEY.
 *
 * The kept items are stored as one event (`messages`), each with the sender's username added
 * (USERNAME_KEY) when it is known; its id is the item's `mid`, or a hash of the `mid`s of several,
 * so Meta's retries (36 hours) are stored once. A delivery older than STALE_EVENT_MS is dropped.
 */
@Injectable()
export class InstagramIntake implements ChannelIntake {
  readonly channel = 'instagram' as const;
  readonly #config: InstagramConfig | undefined;
  readonly #policy: ContactPolicy;
  readonly #senders: InstagramSenders | undefined;
  readonly #logger: SendersLogger;

  constructor(
    @InjectConfig() config: AppConfig,
    settings: SettingsService,
    @Inject(INSTAGRAM_CLIENT) client: Pick<InstagramClient, 'usernameOf'> | null,
    @InjectPinoLogger(InstagramIntake.name) logger: SendersLogger,
  ) {
    this.#config = instagramConfigOf(config);
    this.#policy = new ContactPolicy(settings, config);
    this.#logger = logger;
    this.#senders = client === null ? undefined : new InstagramSenders(client, logger);
  }

  /** Meta's check of the address: the challenge, when the word is ours. */
  handshake(query: WebhookQuery): string | null {
    if (this.#config === undefined) return null;
    const challenge = query('hub.challenge');
    const token = query('hub.verify_token');
    if (query('hub.mode') !== 'subscribe' || token === undefined || challenge === undefined) {
      return null;
    }
    if (!sameWord(token, this.#config.verifyToken)) return null;
    return CHALLENGE.test(challenge) ? challenge : null;
  }

  async receive(delivery: WebhookDelivery): Promise<Reception> {
    const config = this.#config;
    if (
      config === undefined ||
      !hasValidInstagramSignature(
        delivery.body,
        delivery.header(INSTAGRAM_SIGNATURE_HEADER),
        config.appSecret,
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
    if (envelope.data.object !== 'instagram') return dropped('other', 'unused-event');

    const candidates: Candidate[] = [];
    let firstReason: DropReason | undefined;
    const drop = (reason: DropReason) => {
      firstReason ??= reason;
    };
    for (const entry of envelope.data.entry) {
      const items = [
        ...(entry.messaging ?? []),
        ...(entry.changes ?? []).flatMap((change) => {
          const read = ChangeSchema.safeParse(change);
          if (!read.success) return [MALFORMED];
          return read.data.field === INSTAGRAM_MESSAGES_EVENT ? [read.data.value] : [UNUSED];
        }),
      ];
      for (const raw of items) {
        const reason = this.#reasonOf(entry.id, raw, config.accountId);
        if (typeof reason === 'string') drop(reason);
        else
          candidates.push({
            entryId: entry.id ?? config.accountId,
            entryTime: entry.time,
            item: reason,
          });
      }
    }

    const rule = await this.#policy.cachedRule('instagram');
    const kept: (Candidate & { username: string | undefined })[] = [];
    for (const candidate of candidates) {
      const username = await this.#senders?.usernameOf(candidate.item.sender.id);
      const listed =
        ruleAddresses(rule, [
          { kind: 'instagram', externalId: candidate.item.sender.id },
          ...(username === undefined
            ? []
            : [{ kind: 'instagram_username' as const, externalId: username }]),
        ]).length > 0;
      if (listed) kept.push({ ...candidate, username });
      else drop('not-listed');
    }
    if (kept.length === 0) {
      return dropped(INSTAGRAM_MESSAGES_EVENT, firstReason ?? 'unused-event');
    }

    const entries = new Map<string, { id: string; time?: number; messaging: unknown[] }>();
    for (const { entryId, entryTime, item, username } of kept) {
      const entry = entries.get(entryId) ?? {
        id: entryId,
        ...(entryTime === undefined ? {} : { time: entryTime }),
        messaging: [],
      };
      entry.messaging.push({
        ...item,
        ...(username === undefined ? {} : { [USERNAME_KEY]: username }),
      });
      entries.set(entryId, entry);
    }
    const mids = [...new Set(kept.map(({ item }) => item.message.mid))];
    return {
      outcome: 'admitted',
      sourceId:
        mids.length === 1
          ? mids[0]!
          : createHash('sha256').update(mids.sort().join('\n')).digest('hex'),
      event: INSTAGRAM_MESSAGES_EVENT,
      payload: { object: 'instagram', entry: [...entries.values()] },
    };
  }

  /** Why an item is not kept, or the item: a person's text to the account. */
  #reasonOf(
    entryId: string | undefined,
    raw: unknown,
    accountId: string,
  ): DropReason | Candidate['item'] {
    if (raw === MALFORMED) return 'malformed';
    if (raw === UNUSED) return 'unused-event';
    const read = ItemSchema.safeParse(raw);
    if (!read.success) {
      // The names of the fields only — never a value: enough to see which form Meta sent.
      this.#logger.warn(
        { shape: shapeOf(raw) },
        'instagram item of a form the intake does not read',
      );
      return 'malformed';
    }
    const item = read.data;
    if (item.message?.is_echo === true || item.sender.id === accountId) return 'echo';
    if ((entryId !== undefined && entryId !== accountId) || item.recipient.id !== accountId) {
      return 'other-session';
    }
    const message = item.message;
    if (
      message === undefined ||
      message.mid === undefined ||
      message.is_deleted === true ||
      message.text === undefined ||
      message.text.trim() === ''
    ) {
      // While the webhook is being set up: which kind of event Meta sent — names of fields only.
      this.#logger.warn({ shape: shapeOf(raw) }, 'instagram item without a text');
      return 'unused-event';
    }
    if (Date.now() - item.timestamp > STALE_EVENT_MS) return 'stale';
    return { ...item, message: { ...message, mid: message.mid } };
  }
}

function dropped(event: string, reason: DropReason): Reception {
  return { outcome: 'dropped', event, reason };
}

/** The names of the fields of a value, two levels deep, with the type of each leaf — no values. */
export function shapeOf(value: unknown, depth = 0): unknown {
  if (Array.isArray(value)) return value.slice(0, 3).map((item) => shapeOf(item, depth + 1));
  if (value === null || typeof value !== 'object') return typeof value;
  if (depth >= 3) return 'object';
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .slice(0, 30)
      .map(([key, item]) => [key, shapeOf(item, depth + 1)]),
  );
}
