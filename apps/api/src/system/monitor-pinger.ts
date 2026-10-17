import { Inject, Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import type { Secret } from '../config/secret.js';
import { describeError } from '../conversations/data-error.js';
import { SYSTEM_WATCH_OPTIONS, type SystemWatchOptions } from './system-watch-options.js';

/** A ping waits this long at most: the job of the minute does not wait on the monitor. */
export const MONITOR_PING_TIMEOUT_MS = 10_000;
/** The longest body of a ping: kinds and codes, a line each. */
export const MONITOR_PING_BODY_MAX = 2_000;

/**
 * The checks of the external monitor (stage 6, part 2; `deploy/monitor-setup.sh` makes them):
 * the worker's heartbeat, the areas of its alerts, and the backups' (pinged by their scripts).
 */
export const MONITOR_SLUGS = [
  'amin-heartbeat',
  'amin-whatsapp',
  'amin-openai',
  'amin-suppliers',
  'amin-queue',
  'amin-disk',
  'amin-public',
  'amin-backup',
  'amin-backup-check',
] as const;
export type MonitorSlug = (typeof MONITOR_SLUGS)[number];

/**
 * The pings of the external monitor (Healthchecks.io; stage 6, part 2): a check well, or failing
 * (`/fail`) with what is open. Without a ping key nothing is ever sent. A ping that fails is one
 * line of the log — the check and the HTTP status, or the name of the error — never the address,
 * which holds the key.
 */
@Injectable()
export class MonitorPinger {
  readonly #key: Secret | undefined;
  readonly #base: string;

  constructor(
    @Inject(SYSTEM_WATCH_OPTIONS) options: Pick<SystemWatchOptions, 'pingKey' | 'pingBaseUrl'>,
    @InjectPinoLogger(MonitorPinger.name) private readonly logger: PinoLogger,
  ) {
    this.#key = options.pingKey;
    this.#base = options.pingBaseUrl.replace(/\/+$/, '');
  }

  /** Whether a key is set: without one, nothing is sent. */
  get enabled(): boolean {
    return this.#key !== undefined;
  }

  /** Pings `slug` well, or failing with `body`. True when the monitor took the ping. */
  async ping(slug: MonitorSlug, failing: boolean, body: string): Promise<boolean> {
    if (this.#key === undefined) return false;
    const url = `${this.#base}/${encodeURIComponent(this.#key.reveal())}/${slug}${failing ? '/fail' : ''}`;
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'text/plain; charset=utf-8' },
        body: body.slice(0, MONITOR_PING_BODY_MAX),
        redirect: 'error',
        signal: AbortSignal.timeout(MONITOR_PING_TIMEOUT_MS),
      });
      await response.body?.cancel();
      if (response.ok) return true;
      this.logger.warn({ slug, status: response.status }, 'monitor ping refused');
      return false;
    } catch (error) {
      this.logger.warn({ slug, reason: describeError(error) }, 'monitor ping failed');
      return false;
    }
  }
}
