import { Injectable, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import { InjectPinoLogger } from 'nestjs-pino';
import type { Channel } from '../db/schema.js';
import type { DropReason } from './channel-intake.js';

/** How often the counts of dropped events are written: one line a minute at most. */
export const DROPPED_LOG_INTERVAL_MS = 60_000;

/** Where the counts go. PinoLogger fits it. */
export interface DroppedEventsLogger {
  info(fields: Record<string, unknown>, message: string): void;
}

/**
 * The events dropped where they came in (stage 3 plan, section 3: «Отброшенное событие»), counted
 * by channel, kind of event and reason, and written as one line a minute: `channel events
 * dropped` with the counts — never a number, a chat, an id or a text. Nothing else of a dropped
 * event is kept anywhere: not in the database, not in the queue, not in the log.
 */
@Injectable()
export class DroppedChannelEvents implements OnModuleInit, OnApplicationShutdown {
  readonly #counts = new Map<string, number>();
  #timer: NodeJS.Timeout | undefined;

  constructor(
    @InjectPinoLogger(DroppedChannelEvents.name) private readonly logger: DroppedEventsLogger,
  ) {}

  /** Counts one dropped event. `event` must be one of the channel's known kinds, or `other`. */
  count(channel: Channel, event: string, reason: DropReason): void {
    const key = `${channel} ${event} ${reason}`;
    this.#counts.set(key, (this.#counts.get(key) ?? 0) + 1);
  }

  /** Writes the counts since the last line and starts again; nothing when nothing was dropped. */
  flush(): void {
    if (this.#counts.size === 0) return;
    const dropped = Object.fromEntries([...this.#counts].sort(([a], [b]) => a.localeCompare(b)));
    const total = [...this.#counts.values()].reduce((sum, count) => sum + count, 0);
    this.#counts.clear();
    this.logger.info({ dropped, total }, 'channel events dropped');
  }

  onModuleInit(): void {
    this.#timer = setInterval(() => this.flush(), DROPPED_LOG_INTERVAL_MS);
    // The counts never keep the process alive; the shutdown writes the last ones.
    this.#timer.unref();
  }

  onApplicationShutdown(): void {
    clearInterval(this.#timer);
    this.flush();
  }
}
