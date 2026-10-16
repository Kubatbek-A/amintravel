import type { AppConfig } from '../config/config.js';
import type { Secret } from '../config/secret.js';

/** The provider of SystemWatchOptions in the worker. */
export const SYSTEM_WATCH_OPTIONS = Symbol('SYSTEM_WATCH_OPTIONS');

/** Healthchecks.io's address of pings: `<base>/<ping key>/<slug>`, `/fail` for a failure. */
export const MONITOR_PING_BASE = 'https://hc-ping.com';

/** How the disk is read: node's `statfs`; a test gives its own. */
export type DiskStat = (path: string) => Promise<{ bavail: number; bsize: number; blocks: number }>;

/**
 * What `system.watch` watches here (stage 6, part 2), from the configuration of the worker; the
 * tests put their own addresses in.
 */
export interface SystemWatchOptions {
  /** WhatsApp is configured (WAHA_URL): its alerts are watched. */
  whatsapp: boolean;
  /** The `env_index` of each configured supplier: their catalogs are watched. */
  suppliers: readonly number[];
  /** The directory of the files (MEDIA_DIR): its disk is watched. */
  mediaDir: string | undefined;
  /** The status of the backups (BACKUP_STATUS_FILE). */
  backupStatusFile: string | undefined;
  /** The readiness of the panel from outside: `https://<DOMAIN>/api/health/ready`. */
  publicUrl: string | undefined;
  /** The ping key of the external monitor (MONITOR_PING_KEY); none — nothing is pinged. */
  pingKey: Secret | undefined;
  pingBaseUrl: string;
  /** How the disk is read; node's `statfs` when unset. */
  statfs?: DiskStat;
}

/** The options of the worker's configuration. `localhost` (the local stack) is not asked from outside. */
export function systemWatchOptions(config: AppConfig): SystemWatchOptions {
  const domain = config.DOMAIN;
  return {
    whatsapp: config.WAHA_URL !== undefined,
    suppliers: [...config.suppliers.keys()].sort((a, b) => a - b),
    mediaDir: config.MEDIA_DIR,
    backupStatusFile: config.BACKUP_STATUS_FILE,
    publicUrl:
      domain === undefined || domain === 'localhost'
        ? undefined
        : `https://${domain}/api/health/ready`,
    pingKey: config.MONITOR_PING_KEY,
    pingBaseUrl: MONITOR_PING_BASE,
  };
}
