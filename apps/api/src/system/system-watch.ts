import { Injectable } from '@nestjs/common';
import { InjectPinoLogger, PinoLogger } from 'nestjs-pino';
import { MonitorPinger, type MonitorSlug } from './monitor-pinger.js';
import { SystemAlertsStore } from './system-alerts-store.js';
import { SystemReadings } from './system-readings.js';
import {
  AREA_OF,
  alertCode,
  evaluate,
  pingBody,
  Streaks,
  WATCHED_KINDS,
  WORKER_AREAS,
} from './system-rules.js';

/** An area of the monitor is pinged again this often while nothing changes in it. */
export const AREA_PING_EVERY_MS = 10 * 60_000;

/** What one run did: counts only (the output of the job). */
export interface WatchOutcome {
  /** Alerts open after the run. */
  open: number;
  opened: number;
  resolved: number;
  /** Kinds whose group could not be read (their alerts left as they were). */
  unread: number;
}

/**
 * `system.watch` (stage 6, part 2), once a minute: the open alerts, what the rules of the map of
 * stage 6 (section 3б) make of the readings, the hysteresis — an alert opens after two checks in a
 * row found it and closes after three clean ones (`public_down`: three and two) — then the pings of
 * the external monitor when its key is set: the heartbeat every run, each area of the worker when
 * it changed and every 10 minutes, failing while an alert of the area is open. The log names the
 * kind, the code and the number of an alert that opens, the kind of one that closes.
 */
@Injectable()
export class SystemWatch {
  readonly #streaks = new Streaks();
  readonly #pinged = new Map<MonitorSlug, { at: number; body: string; failing: boolean }>();

  constructor(
    private readonly store: SystemAlertsStore,
    private readonly readings: SystemReadings,
    private readonly pinger: MonitorPinger,
    @InjectPinoLogger(SystemWatch.name) private readonly logger: PinoLogger,
  ) {}

  async run(now = new Date()): Promise<WatchOutcome> {
    const open = new Set((await this.store.openAlerts()).map((alert) => alert.kind));
    const verdicts = evaluate(await this.readings.read(now), open, now);
    let opened = 0;
    let resolved = 0;
    for (const [kind, finding] of verdicts) {
      const step = this.#streaks.step(kind, finding !== null, open.has(kind));
      if (step === 'open' && finding !== null) {
        if (await this.store.open(kind, finding, now)) {
          opened += 1;
          this.logger.warn(
            { kind, code: alertCode(finding.code), value: finding.value },
            'system alert opened',
          );
        }
        open.add(kind);
      } else if (step === 'seen' && finding !== null) {
        await this.store.seen(kind, finding, now);
      } else if (step === 'resolve') {
        if (await this.store.resolve(kind, now)) {
          resolved += 1;
          this.logger.info({ kind }, 'system alert resolved');
        }
        open.delete(kind);
      }
    }
    await this.#ping(now);
    return {
      open: open.size,
      opened,
      resolved,
      unread: WATCHED_KINDS.filter((kind) => !verdicts.has(kind)).length,
    };
  }

  /** The heartbeat, and each area of the worker that changed or was not pinged for a while. */
  async #ping(now: Date): Promise<void> {
    if (!this.pinger.enabled) return;
    const alerts = await this.store.openAlerts();
    const pings: Promise<unknown>[] = [
      this.pinger.ping('amin-heartbeat', false, `open ${alerts.length}`),
    ];
    for (const slug of WORKER_AREAS) {
      const mine = alerts.filter((alert) => AREA_OF[alert.kind] === slug);
      const failing = mine.length > 0;
      const body = pingBody(mine);
      const last = this.#pinged.get(slug);
      if (
        last !== undefined &&
        last.failing === failing &&
        last.body === body &&
        now.getTime() - last.at < AREA_PING_EVERY_MS
      ) {
        continue;
      }
      pings.push(
        this.pinger.ping(slug, failing, body).then((taken) => {
          if (taken) this.#pinged.set(slug, { at: now.getTime(), body, failing });
        }),
      );
    }
    await Promise.all(pings);
  }
}
