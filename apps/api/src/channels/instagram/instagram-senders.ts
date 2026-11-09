import { InstagramCallError, type InstagramClient } from './instagram-client.js';

/** How long a username found is trusted. */
export const SENDER_KNOWN_MS = 60 * 60 * 1000;
/** How long a sender without a username (or whose lookup failed) is not asked about again. */
export const SENDER_UNKNOWN_MS = 10 * 60 * 1000;
/** The most senders remembered; the oldest goes first. */
export const SENDERS_MAX = 1_000;
/** The longest a lookup is waited for: Meta waits for the webhook's answer meanwhile. */
export const SENDER_LOOKUP_TIMEOUT_MS = 3_000;

/** Where a failed lookup is told. PinoLogger fits it. */
export interface SendersLogger {
  warn(fields: Record<string, unknown>, message: string): void;
}

interface Known {
  username: string | undefined;
  until: number;
}

/**
 * Who wrote to the connected account, by the id Instagram gives them (IGSID): their username, for
 * the allow-list of the quick test (INSTAGRAM_ALLOWED_USERNAMES). The account is the owner's own
 * and delivers all his private chats; only a listed username may be kept, and the webhook gives
 * the IGSID alone — so the intake asks the Graph API once per sender (`GET /<IGSID>?fields=username`,
 * ≤ SENDER_LOOKUP_TIMEOUT_MS) and remembers the answer here, in memory: a username for an hour, none
 * — or a failure — for ten minutes, SENDERS_MAX senders at most.
 *
 * A failed lookup means "not listed": nothing of that sender is kept — unless everyone is answered
 * (INSTAGRAM_ALLOWED_USERNAMES=`*`), then the item is kept without a username. It is counted
 * (`failures`) and written as one line with the HTTP status and Meta's code — never the IGSID or a
 * name.
 */
export class InstagramSenders {
  readonly #known = new Map<string, Known>();
  readonly #asked = new Map<string, Promise<string | undefined>>();
  #failures = 0;

  constructor(
    private readonly client: Pick<InstagramClient, 'usernameOf'>,
    private readonly logger: SendersLogger,
    private readonly now: () => number = Date.now,
  ) {}

  /** Lookups that failed since the process started. */
  get failures(): number {
    return this.#failures;
  }

  /** The sender's username in lower case; undefined — none, or Meta did not say. */
  async usernameOf(igsid: string): Promise<string | undefined> {
    const known = this.#known.get(igsid);
    if (known !== undefined && known.until > this.now()) return known.username;
    const asked = this.#asked.get(igsid);
    if (asked !== undefined) return asked;
    const lookup = this.#lookup(igsid).finally(() => this.#asked.delete(igsid));
    this.#asked.set(igsid, lookup);
    return lookup;
  }

  async #lookup(igsid: string): Promise<string | undefined> {
    let username: string | undefined;
    try {
      username = await this.client.usernameOf(igsid, AbortSignal.timeout(SENDER_LOOKUP_TIMEOUT_MS));
    } catch (error) {
      this.#failures += 1;
      this.logger.warn(
        {
          status: error instanceof InstagramCallError ? error.status : undefined,
          code: error instanceof InstagramCallError ? error.metaCode : undefined,
          failures: this.#failures,
        },
        'instagram sender not resolved',
      );
      username = undefined;
    }
    this.#remember(igsid, {
      username,
      until: this.now() + (username === undefined ? SENDER_UNKNOWN_MS : SENDER_KNOWN_MS),
    });
    return username;
  }

  #remember(igsid: string, known: Known): void {
    this.#known.delete(igsid);
    this.#known.set(igsid, known);
    while (this.#known.size > SENDERS_MAX) {
      const oldest = this.#known.keys().next();
      if (oldest.done === true) break;
      this.#known.delete(oldest.value);
    }
  }
}
