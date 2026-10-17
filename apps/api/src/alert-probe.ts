import type { PinoLogger } from 'nestjs-pino';
import { loadConfigOrExit } from './config/config.js';
import { createDb, createPool } from './db/client.js';
import { createStandaloneLogger } from './logging/logger.js';
import { runAlertProbe } from './system/alert-probe.js';
import { MonitorPinger } from './system/monitor-pinger.js';
import { SystemAlertsStore } from './system/system-alerts-store.js';
import { MONITOR_PING_BASE } from './system/system-watch-options.js';

// The check of the way of the alerts (stage 6, part 2), in the worker's container:
// `docker compose exec -T worker node dist/alert-probe.js`. Opens and closes the alert `probe` and
// pings the heartbeat of the external monitor failing, then well (when MONITOR_PING_KEY is set).
// Prints yes/no and the outcome of the pings only. Exit code 1: the alert did not close, or the
// monitor did not take a ping.
const config = loadConfigOrExit();
const logger = createStandaloneLogger(config, 'alert-probe');
// Its own small pool, like the migrator: the command runs outside the application.
const pool = createPool(config, 'amin-alert-probe', () => undefined);
const yes = (value: boolean) => (value ? 'yes' : 'no');
try {
  const outcome = await runAlertProbe(
    new SystemAlertsStore(createDb(pool)),
    new MonitorPinger(
      { pingKey: config.MONITOR_PING_KEY, pingBaseUrl: MONITOR_PING_BASE },
      logger as unknown as PinoLogger,
    ),
  );
  process.stdout.write(
    `probe opened: ${yes(outcome.opened)}\nprobe resolved: ${yes(outcome.resolved)}\nmonitor: ${outcome.pinged}\n`,
  );
  if (!outcome.resolved || outcome.pinged === 'failed') process.exitCode = 1;
} catch (error) {
  logger.error({ err: error }, 'the alert probe failed');
  process.exitCode = 1;
} finally {
  await pool.end();
}
