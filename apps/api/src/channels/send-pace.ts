import { and, desc, eq, gt, inArray, isNotNull, max, or } from 'drizzle-orm';
import type { Db, Tx } from '../db/client.js';
import { messages } from '../db/schema.js';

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
 * values are tried on the test number and become settings of the «WhatsApp» group in part 6).
 */
export const SEND_PACE: SendPace = {
  perMinute: 6,
  perContactHour: 20,
  gapMs: 5_000,
  gapJitterMs: 5_000,
  // 2 s for a word, 8 s for a paragraph or more, and up to 1.5 s more at random.
  typing: { minMs: 2_000, perCharMs: 40, maxMs: 8_000, jitterMs: 1_500 },
};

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
