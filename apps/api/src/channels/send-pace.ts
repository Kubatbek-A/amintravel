import { and, desc, eq, gt, inArray, isNotNull, max, or } from 'drizzle-orm';
import type { Db, Tx } from '../db/client.js';
import { type Channel, messages } from '../db/schema.js';
import type { SettingsService } from '../settings/settings.service.js';

/**
 * How fast the number sends (spec, section 8; stage 3 plan, section 7 «Темп»): all outgoing
 * messages of the number in a minute, those to one contact in an hour, and the pause between two
 * messages of one conversation with a random part. A message over a limit is not dropped: its job
 * starts again when the limit allows (`startAfter`), the worker never sleeps.
 */
export interface SendPace {
  perMinute: number;
  perContactHour: number;
  /** The shortest pause between two outgoing messages of one conversation. */
  gapMs: number;
  /** Up to this much is added to the pause at random. */
  gapJitterMs: number;
  /**
   * How long the customer sees "typing…" before a reply (spec, section 8: a minimum that grows with
   * the length of the reply, with a random part). None: the reply goes at once, without typing.
   */
  typing?: TypingPace;
}

/** The time of typing: `minMs` plus `perCharMs` for each character, at most `maxMs`, plus jitter. */
export interface TypingPace {
  minMs: number;
  perCharMs: number;
  maxMs: number;
  jitterMs: number;
}

/**
 * The starting values, cautious (spec, question 7: WAHA advises 30–60 s between the first and the
 * second message and no more than 4 an hour to a contact who answered, too few for a dialog; the
 * values are tried on the test number). The defaults of the settings of the «WhatsApp» group
 * (stage 3, part 6) are these; paceOfSettings reads them.
 */
export const SEND_PACE: SendPace = {
  perMinute: 6,
  perContactHour: 20,
  gapMs: 5_000,
  gapJitterMs: 5_000,
  // 2 s for a word, 8 s for a paragraph or more, and up to 1.5 s more at random.
  typing: { minMs: 2_000, perCharMs: 40, maxMs: 8_000, jitterMs: 1_500 },
};

/** What lengthens typing for each character of a reply, and its random part: code, not settings. */
const TYPING_PER_CHAR_MS = 40;
const TYPING_JITTER_MS = 1_500;

/**
 * The pace as the settings of the «WhatsApp» group give it, read for each message from the
 * settings' cache (stage 3, part 6; «Переносы из части 3»): a change applies within a minute. The
 * longest typing 0 — replies go at once, without "typing…"; a longest typing shorter than the
 * shortest is read as the shortest.
 */
export function paceOfSettings(settings: Pick<SettingsService, 'get'>): () => Promise<SendPace> {
  return async () => {
    const [perMinute, perContactHour, pause, pauseJitter, typingMin, typingMax] = await Promise.all(
      [
        settings.get('whatsapp.sendsPerMinute'),
        settings.get('whatsapp.sendsPerContactHour'),
        settings.get('whatsapp.pauseSeconds'),
        settings.get('whatsapp.pauseJitterSeconds'),
        settings.get('whatsapp.typingMinSeconds'),
        settings.get('whatsapp.typingMaxSeconds'),
      ],
    );
    return {
      perMinute,
      perContactHour,
      gapMs: pause * 1_000,
      gapJitterMs: pauseJitter * 1_000,
      typing:
        typingMax === 0
          ? undefined
          : {
              minMs: typingMin * 1_000,
              perCharMs: TYPING_PER_CHAR_MS,
              maxMs: Math.max(typingMin, typingMax) * 1_000,
              jitterMs: TYPING_JITTER_MS,
            },
    };
  };
}

/** The shortest pause between two messages of a conversation of Instagram (stage 9, part 3). */
export const INSTAGRAM_MIN_GAP_MS = 2_000;

/**
 * The pause before a part of a list after its first (stage 10, part 32b: the dialogue of 25.11 —
 * each part waited the pause of a message and typed itself whole, 13-24 s, the list took a minute).
 */
export const LIST_PART_GAP_MS = 1_500;

/**
 * The pace of a part of a list after its first (stage 10, part 32b): the limits of the number and
 * of the contact as they are, the pause LIST_PART_GAP_MS without a random part, no typing — the
 * customer saw the list come. Instagram's two seconds stay (paceOfChannel).
 */
export function listPartPace(pace: SendPace): SendPace {
  return {
    perMinute: pace.perMinute,
    perContactHour: pace.perContactHour,
    gapMs: LIST_PART_GAP_MS,
    gapJitterMs: 0,
  };
}

/**
 * The pace of a channel (stage 9, part 3): Instagram keeps INSTAGRAM_MIN_GAP_MS between two
 * messages of a conversation whatever the settings say — the parts of a list went back to back and
 * ran into its limit (code 4).
 */
export function paceOfChannel(channel: Channel, pace: SendPace): SendPace {
  return channel === 'instagram' && pace.gapMs < INSTAGRAM_MIN_GAP_MS
    ? { ...pace, gapMs: INSTAGRAM_MIN_GAP_MS }
    : pace;
}

/**
 * The name of the advisory lock under which a claim of message.send reads and takes the pace of
 * the channel's number (one per channel): the pace holds with any number of workers.
 */
export function paceLockName(channel: Channel): string {
  return `amin:send-pace:${channel}`;
}

/** How long typing shows before a reply of this text (0 without typing). */
export function typingTime(
  text: string,
  pace: SendPace,
  random: () => number = Math.random,
): number {
  if (pace.typing === undefined) return 0;
  const { minMs, perCharMs, maxMs, jitterMs } = pace.typing;
  return Math.min(maxMs, minMs + perCharMs * text.length) + Math.floor(random() * jitterMs);
}

/**
 * What counts as gone out: an outgoing message the channel took, whatever came of it after — and
 * one that is being typed (`queued` with `typing_until`), at the time it will go. Otherwise two
 * replies typed at once would both pass the pace and go out together.
 */
const TAKEN = ['sent', 'delivered', 'read'] as const;
const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DEFER_TOLERANCE_MS = 1_000;

/**
 * When the next message of the conversation may go out, at `now` or later: the latest of the
 * moments each limit allows; null when it may go now. The time of a message that went out is
 * `occurred_at` (message.send sets it when typing begins — to when it will go — and again when it
 * sends). Reads by the indexes of migration 0014 and
 * by `messages (conversation_id, occurred_at, id)`.
 */
export async function nextSendAt(
  executor: Db | Tx,
  conversationId: string,
  pace: SendPace,
  now: Date,
  random: () => number = Math.random,
): Promise<Date | null> {
  const goneOut = and(
    eq(messages.direction, 'out'),
    or(
      inArray(messages.status, [...TAKEN]),
      and(eq(messages.status, 'queued'), isNotNull(messages.typingUntil)),
    ),
  );
  /** The time of the `limit`-th latest message gone out since `from`, or undefined. */
  const nthLatest = async (limit: number, from: Date, conversation?: string) => {
    const [row] = await executor
      .select({ at: messages.occurredAt })
      .from(messages)
      .where(
        and(
          goneOut,
          gt(messages.occurredAt, from),
          conversation === undefined ? undefined : eq(messages.conversationId, conversation),
        ),
      )
      .orderBy(desc(messages.occurredAt))
      .offset(limit - 1)
      .limit(1);
    return row?.at;
  };
  const allowed: number[] = [];
  const minute = await nthLatest(pace.perMinute, new Date(now.getTime() - MINUTE_MS));
  if (minute !== undefined) allowed.push(minute.getTime() + MINUTE_MS);
  const hour = await nthLatest(
    pace.perContactHour,
    new Date(now.getTime() - HOUR_MS),
    conversationId,
  );
  if (hour !== undefined) allowed.push(hour.getTime() + HOUR_MS);
  const [latest] = await executor
    .select({ at: max(messages.occurredAt) })
    .from(messages)
    .where(and(goneOut, eq(messages.conversationId, conversationId)));
  if (latest?.at != null) {
    allowed.push(latest.at.getTime() + pace.gapMs + Math.floor(random() * pace.gapJitterMs));
  }
  const at = Math.max(...allowed, now.getTime());
  // A job that waited for its time finds the random part of the pause drawn again: a second or
  // less of it is not worth another wait (and another `message deferred` line).
  return at - now.getTime() > DEFER_TOLERANCE_MS ? new Date(at) : null;
}
