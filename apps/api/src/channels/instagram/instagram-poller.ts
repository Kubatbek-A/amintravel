import {
  type BeforeApplicationShutdown,
  Inject,
  Injectable,
  type OnApplicationBootstrap,
} from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type pg from 'pg';
import { type AppConfig, instagramConfigOf } from '../../config/config.js';
import { InjectConfig } from '../../config/config.module.js';
import { DATABASE_POOL } from '../../db/database.module.js';
import { QueueService } from '../../queue/queue.module.js';
import { storeChannelEvent } from '../channel-event-store.js';
import {
  InstagramCallError,
  type InstagramClient,
  type InstagramConversation,
} from './instagram-client.js';
import { INSTAGRAM_MESSAGES_EVENT, USERNAME_KEY } from './instagram-intake.js';
import { INSTAGRAM_CLIENT } from './instagram.providers.js';

/** How many conversations one round lists: the latest ones, the only ones that may have news. */
export const POLL_CONVERSATIONS = 25;
/** How many of the latest messages of a changed conversation one round reads. */
export const POLL_MESSAGES = 10;
/** How far back the first round of a process looks: a restart replays at most this. */
export const POLL_LOOKBACK_MS = 2 * 60_000;
/** The longest one round may take, all its calls together. */
export const POLL_ROUND_BUDGET_MS = 20_000;
/** After this many failed rounds in a row, one round per POLL_BACKOFF_MS until one succeeds. */
export const POLL_FAILURES_BEFORE_BACKOFF = 3;
export const POLL_BACKOFF_MS = 5 * 60_000;

/** Keeps a message's event; true when it was stored now, false when it was kept before. */
export type StoreInstagramEvent = (
  sourceId: string,
  payload: Record<string, unknown>,
) => Promise<boolean>;

/** What one round did: counts only. */
export interface PollRound {
  /** Kept conversations (listed usernames, or everyone's) whose messages were read. */
  read: number;
  stored: number;
  repeated: number;
}

export interface InstagramPollingOptions {
  /** INSTAGRAM_ACCOUNT_ID. */
  accountId: string;
  /** INSTAGRAM_ALLOWED_USERNAMES: lower case, without `@`; `all` — everyone (`*`). */
  allowedUsernames: 'all' | readonly string[];
  client: Pick<InstagramClient, 'conversations' | 'conversationMessages'>;
  store: StoreInstagramEvent;
  /** The clock: Date.now unless a test says otherwise. */
  now?: () => number;
}

/**
 * What one round of the poll takes from the Conversations API (the selection, without the timer):
 * of the latest POLL_CONVERSATIONS conversations of the account, those with a participant other
 * than the account whose username is listed; of each of them that changed since it was last read
 * (`updated_time`), the latest POLL_MESSAGES messages; of those, the ones newer than the
 * conversation's watermark, written by a listed participant — not by the account itself, so our
 * replies through the API and the owner's own replies from his phone are skipped — and with a text
 * (an attachment alone is skipped).
 *
 * With INSTAGRAM_ALLOWED_USERNAMES=`*` (`all`) every conversation of one person with the account is
 * kept, whatever the person's username or without one (then the event has no USERNAME_KEY and the
 * contact is known by its IGSID alone). A conversation with no other participant, or with more
 * than one (a group chat), is skipped: an answer goes to one person. This reads, stores and answers
 * every private chat of the account — meant for the agency's account, never a personal one. The
 * work of a round stays bounded: one page of POLL_CONVERSATIONS, and the messages of the changed
 * ones only.
 *
 * Each is stored as the event the webhook would have kept (InstagramIntake): the same envelope, the
 * item of `messaging` with the sender's username (USERNAME_KEY), the message's id as `mid` and as
 * the event's id — so a message the webhook kept too, or a round after a restart, is stored once.
 *
 * The list names people of every chat of the account, which is the owner's personal one: the ids
 * and usernames of the conversations that are not kept are neither stored nor logged, and are not
 * remembered between rounds either. The watermarks are in memory, per kept conversation: a new
 * process starts at its start less POLL_LOOKBACK_MS. A message's time has whole seconds, so a
 * message of the very second of the watermark is read again; its event is then already kept.
 */
export class InstagramPolling {
  readonly #accountId: string;
  /** The listed usernames; `all` — everyone. */
  readonly #allowed: 'all' | ReadonlySet<string>;
  readonly #client: InstagramPollingOptions['client'];
  readonly #store: StoreInstagramEvent;
  readonly #now: () => number;
  /** Before it, nothing is taken: the start of the process less POLL_LOOKBACK_MS. */
  readonly #floor: number;
  /** The `updated_time` of a kept conversation when its messages were last read through. */
  readonly #readUpTo = new Map<string, number>();
  /** The time of the latest message of a kept conversation already taken or passed over. */
  readonly #watermarks = new Map<string, number>();

  constructor(options: InstagramPollingOptions) {
    this.#accountId = options.accountId;
    this.#allowed =
      options.allowedUsernames === 'all'
        ? 'all'
        : new Set(options.allowedUsernames.map(normalUsername));
    this.#client = options.client;
    this.#store = options.store;
    this.#now = options.now ?? Date.now;
    this.#floor = this.#now() - POLL_LOOKBACK_MS;
  }

  /** One round: one call for the list, one per changed kept conversation. Throws on a failure. */
  async round(signal: AbortSignal): Promise<PollRound> {
    const result: PollRound = { read: 0, stored: 0, repeated: 0 };
    const conversations = await this.#client.conversations(POLL_CONVERSATIONS, signal);
    for (const conversation of conversations) {
      // The kept people of the conversation, by IGSID, with their usernames ('' — none known);
      // anyone else stays out of everything.
      const listed = this.#keptPeople(conversation.participants);
      if (listed.size === 0) continue;
      if (conversation.updatedTime <= (this.#readUpTo.get(conversation.id) ?? this.#floor)) {
        continue;
      }

      result.read += 1;
      const watermark = this.#watermarks.get(conversation.id) ?? this.#floor;
      const messages = await this.#client.conversationMessages(
        conversation.id,
        POLL_MESSAGES,
        signal,
      );
      // Oldest first, so a failure leaves the watermark at the last message stored.
      const fresh = messages
        .filter((message) => message.createdTime >= watermark)
        .sort((a, b) => a.createdTime - b.createdTime);
      for (const message of fresh) {
        // The account's own messages (our replies, the owner's from his phone) are not read.
        const username =
          message.from.id === this.#accountId ? undefined : listed.get(message.from.id);
        const text = message.text;
        if (username !== undefined && text !== undefined && text.trim() !== '') {
          const stored = await this.#store(
            message.id,
            this.#eventOf(message.from.id, username, {
              id: message.id,
              createdTime: message.createdTime,
              text,
            }),
          );
          if (stored) result.stored += 1;
          else result.repeated += 1;
        }
        this.#watermarks.set(
          conversation.id,
          Math.max(this.#watermarks.get(conversation.id) ?? watermark, message.createdTime),
        );
      }
      this.#readUpTo.set(conversation.id, conversation.updatedTime);
    }
    return result;
  }

  /**
   * The people of a conversation whose messages are taken, by IGSID, with their usernames ('' —
   * none known). A list: the participants other than the account whose username is listed. Everyone:
   * the one participant other than the account, whatever its username — none for a conversation
   * without another participant or a group chat (more than two participants).
   */
  #keptPeople(participants: InstagramConversation['participants']): Map<string, string> {
    const kept = new Map<string, string>();
    const others = participants.filter((person) => person.id !== this.#accountId);
    if (this.#allowed === 'all') {
      const [person] = others;
      if (others.length !== 1 || participants.length > 2 || person === undefined) return kept;
      kept.set(person.id, person.username === undefined ? '' : normalUsername(person.username));
      return kept;
    }
    for (const person of others) {
      if (person.username === undefined) continue;
      const username = normalUsername(person.username);
      if (this.#allowed.has(username)) kept.set(person.id, username);
    }
    return kept;
  }

  /** The event the webhook would have kept for this message (InstagramIntake, InstagramGateway). */
  #eventOf(
    senderId: string,
    username: string,
    message: { id: string; createdTime: number; text: string },
  ): Record<string, unknown> {
    return {
      object: 'instagram',
      entry: [
        {
          id: this.#accountId,
          time: this.#now(),
          messaging: [
            {
              sender: { id: senderId },
              recipient: { id: this.#accountId },
              timestamp: message.createdTime,
              message: { mid: message.id, text: message.text },
              ...(username === '' ? {} : { [USERNAME_KEY]: username }),
            },
          ],
        },
      ],
    };
  }
}

/** A username as the allow-list holds it: lower case, without `@`. */
function normalUsername(username: string): string {
  return username.trim().replace(/^@/, '').toLowerCase();
}

/**
 * The poll of Instagram's conversations in the worker (InstagramPolling every
 * INSTAGRAM_POLL_SECONDS): Meta delivers no `messages` webhook for real chats to an app with
 * Standard Access, so the worker asks for them (docs/discovery/10-instagram-unified-login.md,
 * «Опрос переписки вместо уведомлений»). It runs only while Instagram is connected, some usernames
 * are listed (or `*`, everyone: every private chat of the account is then read, stored and
 * answered — for the agency's account only) and the interval is not 0, and not in a release check
 * (the running release polls).
 *
 * A timer in the process, not a job of pg-boss: its schedules have whole minutes. The next round is
 * set when the last one ended, so two never overlap; a round is cut at POLL_ROUND_BUDGET_MS (each
 * call at INSTAGRAM_CALL_TIMEOUT_MS). A failure ends the round and is logged with Meta's numbers
 * only; after POLL_FAILURES_BEFORE_BACKOFF in a row the poll waits POLL_BACKOFF_MS between rounds
 * until one succeeds. The log names our ids of the stored events and counts — never an id of
 * Instagram, a username or a text.
 */
@Injectable()
export class InstagramPoller implements OnApplicationBootstrap, BeforeApplicationShutdown {
  readonly #polling: InstagramPolling | undefined;
  readonly #intervalMs: number;
  readonly #stop = new AbortController();
  #timer: NodeJS.Timeout | undefined;
  #running: Promise<void> | undefined;
  #failures = 0;

  constructor(
    @InjectConfig() private readonly config: AppConfig,
    @Inject(INSTAGRAM_CLIENT) client: InstagramClient | null,
    @Inject(DATABASE_POOL) pool: pg.Pool,
    queue: QueueService,
    @InjectPinoLogger(InstagramPoller.name) private readonly logger: PinoLogger,
  ) {
    const instagram = instagramConfigOf(config);
    this.#intervalMs = (instagram?.pollSeconds ?? 0) * 1000;
    this.#polling =
      instagram === undefined ||
      client === null ||
      (instagram.allowedUsernames !== 'all' && instagram.allowedUsernames.length === 0) ||
      this.#intervalMs === 0
        ? undefined
        : new InstagramPolling({
            accountId: instagram.accountId,
            allowedUsernames: instagram.allowedUsernames,
            client,
            store: async (sourceId, payload) => {
              const eventId = await storeChannelEvent(pool, queue, {
                channel: 'instagram',
                sourceId,
                event: INSTAGRAM_MESSAGES_EVENT,
                payload,
              });
              if (eventId === undefined) return false;
              this.logger.info(
                { channel: 'instagram', eventId, event: INSTAGRAM_MESSAGES_EVENT },
                'channel event stored',
              );
              return true;
            },
          });
  }

  onApplicationBootstrap(): void {
    if (this.#polling === undefined || this.config.AMIN_RELEASE_CHECK) return;
    this.logger.info({ intervalSeconds: this.#intervalMs / 1000 }, 'instagram poll started');
    this.#schedule(this.#intervalMs);
  }

  async beforeApplicationShutdown(): Promise<void> {
    clearTimeout(this.#timer);
    this.#timer = undefined;
    this.#stop.abort();
    await this.#running;
  }

  #schedule(delayMs: number): void {
    if (this.#stop.signal.aborted) return;
    this.#timer = setTimeout(() => {
      this.#running = this.#tick().finally(() => {
        this.#running = undefined;
      });
    }, delayMs);
    this.#timer.unref();
  }

  async #tick(): Promise<void> {
    const polling = this.#polling;
    if (polling === undefined) return;
    try {
      const round = await polling.round(
        AbortSignal.any([this.#stop.signal, AbortSignal.timeout(POLL_ROUND_BUDGET_MS)]),
      );
      if (this.#failures >= POLL_FAILURES_BEFORE_BACKOFF) {
        this.logger.info({ failures: this.#failures }, 'instagram poll works again');
      }
      this.#failures = 0;
      if (round.stored > 0) this.logger.info({ ...round }, 'instagram poll round');
    } catch (error) {
      if (!this.#stop.signal.aborted) this.#failed(error);
    } finally {
      this.#schedule(
        this.#failures >= POLL_FAILURES_BEFORE_BACKOFF ? POLL_BACKOFF_MS : this.#intervalMs,
      );
    }
  }

  /** Logs a failed round once, by Meta's numbers alone, and counts it. */
  #failed(error: unknown): void {
    this.#failures += 1;
    const backoff = this.#failures === POLL_FAILURES_BEFORE_BACKOFF;
    const fields =
      error instanceof InstagramCallError
        ? {
            status: error.status,
            code: error.metaCode,
            subcode: error.metaSubcode,
            failures: this.#failures,
            backoff,
            // The message names the operation and the numbers only (InstagramCallError).
            reason: error.message,
          }
        : { err: error, failures: this.#failures, backoff };
    if (error instanceof InstagramCallError && error.metaCode === 190) {
      this.logger.warn(
        fields,
        'instagram poll failed: the access token is not accepted (code 190), a new one must be generated',
      );
      return;
    }
    this.logger.warn(fields, 'instagram poll failed');
  }
}
