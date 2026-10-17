import { setTimeout as sleep } from 'node:timers/promises';
import type { MonitorPinger } from './monitor-pinger.js';
import type { SystemAlertsStore } from './system-alerts-store.js';

/** Between the opening and the closing: the monitor tells the owner of both. */
export const PROBE_PAUSE_MS = 5_000;

/** What the probe did: the alert opened (false — one was left open), closed, and the pings. */
export interface ProbeOutcome {
  opened: boolean;
  resolved: boolean;
  pinged: 'yes' | 'no_key' | 'failed';
}

/**
 * The check of the way of the alerts (stage 6, part 2; `node dist/alert-probe.js` after a
 * deploy): opens the alert `probe` — the panels of the administrators show it — and pings the
 * heartbeat of the external monitor failing (`probe`), then closes it and pings the heartbeat
 * well. The owner gets "down" and "up" by mail or Telegram; nothing is broken meanwhile.
 */
export async function runAlertProbe(
  store: SystemAlertsStore,
  pinger: MonitorPinger,
  pauseMs = PROBE_PAUSE_MS,
): Promise<ProbeOutcome> {
  const opened = await store.open('probe', { code: 'probe', value: null }, new Date());
  let pinged: ProbeOutcome['pinged'] = pinger.enabled ? 'yes' : 'no_key';
  if (pinger.enabled && !(await pinger.ping('amin-heartbeat', true, 'probe'))) pinged = 'failed';
  await sleep(pauseMs);
  const resolved = await store.resolve('probe', new Date());
  if (pinger.enabled && !(await pinger.ping('amin-heartbeat', false, 'probe over'))) {
    pinged = 'failed';
  }
  return { opened, resolved, pinged };
}
