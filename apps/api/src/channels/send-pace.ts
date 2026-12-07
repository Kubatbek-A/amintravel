import { and, desc, eq, gt, inArray, isNotNull, max, ne, or, sql } from 'drizzle-orm';
import type { Db, Tx } from '../db/client.js';
import { type AccountId, type Channel, messages } from '../db/schema.js';
import type { SettingsService } from '../settings/settings.service.js';

/**
 * How fast the number sends (spec, section 8; stage 3 plan, section 7 «Темп»): all outgoing
 * messages of the number in a minute, the AI's replies to one contact in an hour, and the pause
 * between two messages of one conversation with a random part. A message over a limit is not
 * dropped: its job starts again when the limit allows (`startAfter`), the worker never sleeps.
 */
export interface SendPace {
  perMinute: number;
  /**
   * The AI's replies to one contact in an hour (stage 10, part 36): a reply with the parts of its
   * list and its photos is one; a manager's messages do not count, nor wait for it.
   */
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
 * (stage 3, part 6) are these; paceOfSettings reads them. 60 replies an hour (stage 10, part 36:
 * 30 were spent in 25 minutes of a live dialogue, the owner's choice of the task of 26.11).
 */
export const SEND_PACE: SendPace = {
  perMinute: 6,
  perContactHour: 60,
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
export function paceLockName(channel: Channel, account: AccountId = 1): string {
  // Each number of WhatsApp has its own pace (stage 10, part 54); the first keeps its old name.
  return account === 1 ? `amin:send-pace:${channel}` : `amin:send-pace:${channel}:${account}`;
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
const GONE_OUT = and(
  eq(messages.direction, 'out'),
  or(
    inArray(messages.status, [...TAKEN]),
    and(eq(messages.status, 'queued'), isNotNull(messages.typingUntil)),
  ),
);
const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DEFER_TOLERANCE_MS = 1_000;

/** The limit that holds a message back (stage 10, part 36): the panel names the contact's hour. */
export type PaceLimit = 'minute' | 'contact_hour' | 'pause';

/** When a message may go, and which limit says so. */
export interface PaceWait {
  at: Date;
  limit: PaceLimit;
}

/**
 * The message whose time is asked (stage 10, part 36). `manager` — a manager's message: the limit
 * of a contact in an hour does not hold it back. `group` — the AI's reply it goes with
 * (`part_of`), or its own id: once a message of the group has gone out within the hour, the rest
 * of it waits for no hourly limit — a list never stops half sent.
 */
export interface PacedMessage {
  manager: boolean;
  group: string;
}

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
  message?: PacedMessage,
): Promise<Date | null> {
  return (await paceWait(executor, conversationId, pace, now, random, message))?.at ?? null;
}

/**
 * nextSendAt with the limit that decides it (stage 10, part 36): message.send writes the wait for
 * the contact's hour for the panel. The hour counts the AI's messages to the conversation by
 * groups (contactHourAt); `message` — the one asked about: a manager's skips the hour, one of a
 * group gone out already too. Of equal moments the limit named first wins: the minute, the hour,
 * the pause.
 */
export async function paceWait(
  executor: Db | Tx,
  conversationId: string,
  pace: SendPace,
  now: Date,
  random: () => number = Math.random,
  message?: PacedMessage,
): Promise<PaceWait | null> {
  const allowed: { at: number; limit: PaceLimit }[] = [];
  const [minute] = await executor
    .select({ at: messages.occurredAt })
    .from(messages)
    .where(
      and(
        GONE_OUT,
        gt(messages.occurredAt, new Date(now.getTime() - MINUTE_MS)),
        // The minute of the number the conversation writes from (stage 10, part 54).
        sql`${messages.account} = (select c.account from conversations c where c.id = ${conversationId}::uuid)`,
      ),
    )
    .orderBy(desc(messages.occurredAt))
    .offset(pace.perMinute - 1)
    .limit(1);
  if (minute !== undefined) allowed.push({ at: minute.at.getTime() + MINUTE_MS, limit: 'minute' });
  if (message?.manager !== true) {
    const hour = await contactHourAt(
      executor,
      conversationId,
      pace.perContactHour,
      new Date(now.getTime() - HOUR_MS),
      message?.group,
    );
    if (hour !== undefined) allowed.push({ at: hour.getTime() + HOUR_MS, limit: 'contact_hour' });
  }
  const [latest] = await executor
    .select({ at: max(messages.occurredAt) })
    .from(messages)
    .where(and(GONE_OUT, eq(messages.conversationId, conversationId)));
  if (latest?.at != null) {
    allowed.push({
      at: latest.at.getTime() + pace.gapMs + Math.floor(random() * pace.gapJitterMs),
      limit: 'pause',
    });
  }
  let first: { at: number; limit: PaceLimit } = { at: now.getTime(), limit: 'pause' };
  for (const one of allowed) if (one.at > first.at) first = one;
  // A job that waited for its time finds the random part of the pause drawn again: a second or
  // less of it is not worth another wait (and another `message deferred` line).
  return first.at - now.getTime() > DEFER_TOLERANCE_MS
    ? { at: new Date(first.at), limit: first.limit }
    : null;
}

/**
 * The time after which the contact's hour has room for one more (less an hour), or undefined
 * while it has room (stage 10, part 36): of the AI's messages gone out to the conversation since
 * `from` — not a manager's — the groups (a reply with the parts of its list and its photos, by
 * `part_of`), each at its latest message; the `limit`-th latest of them. Undefined as well when a
 * message of `group` has gone out since `from`: the rest of that reply follows it.
 */
async function contactHourAt(
  executor: Db | Tx,
  conversationId: string,
  limit: number,
  from: Date,
  group: string | undefined,
): Promise<Date | undefined> {
  const groupOf = sql`coalesce(${messages.partOf}, ${messages.id})`;
  const within = and(
    GONE_OUT,
    eq(messages.conversationId, conversationId),
    gt(messages.occurredAt, from),
    ne(messages.author, 'manager'),
  );
  if (group !== undefined) {
    const [own] = await executor
      .select({ id: messages.id })
      .from(messages)
      .where(and(within, sql`${groupOf} = ${group}::uuid`))
      .limit(1);
    if (own !== undefined) return undefined;
  }
  const at = max(messages.occurredAt);
  const [row] = await executor
    .select({ at })
    .from(messages)
    .where(within)
    .groupBy(groupOf)
    .orderBy(desc(at))
    .offset(limit - 1)
    .limit(1);
  return row?.at ?? undefined;
}
