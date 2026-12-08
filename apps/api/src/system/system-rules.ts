import { KGS_RATE_STALE_DAYS, SYSTEM_ALERT_CODE_PATTERN } from '@amin/contracts';
import { isRestricted } from '../channels/channel-watch.js';
import type { ChannelRestriction, ChannelSessionState, SystemAlertKind } from '../db/schema.js';
import type { BackupPart, BackupStatus } from './backup-status.js';
import type { MonitorSlug } from './monitor-pinger.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const GB = 1024 ** 3;

/** The session does not work this long before WhatsApp is down. */
export const WHATSAPP_DOWN_AFTER_MS = 5 * MINUTE;
/** The watchdog of the channel looks every minute: silent this long, it does not run. */
export const WATCHDOG_SILENT_AFTER_MS = 3 * MINUTE;
/** A refusal of OpenAI this recent opens its alert. */
export const OPENAI_REFUSAL_WINDOW_MS = 10 * MINUTE;
/** Failed passes of the AI's turns within their window (15 minutes) that open `ai_failing`. */
export const AI_FAILING_MIN = 3;
/** Passes in a row the model's limit stopped within the window that open `model_rate_limited`. */
export const MODEL_RATE_LIMITED_MIN = 3;
export const MODEL_RATE_LIMITED_WINDOW_MS = 10 * MINUTE;
/** Failed outgoing messages within the hour that open `delivery_failed`. */
export const DELIVERY_FAILED_MIN = 3;
/** No successful backup for this long: `backup_stale`. */
export const BACKUP_STALE_MS = 26 * HOUR;
/** No successful restore check for this long: `backup_check_stale`. */
export const BACKUP_CHECK_STALE_MS = 8 * 24 * HOUR;
/** The disk of the files: below either opens `disk_low`, above both closes it. */
export const DISK_LOW = { percent: 15, bytes: 5 * GB } as const;
export const DISK_CLEAR = { percent: 20, bytes: 6 * GB } as const;

/** What the watchdog of the channel last recorded (`channel_watch`), and whether a number was linked. */
export interface ChannelReading {
  session: ChannelSessionState;
  sessionSince: Date;
  checkedAt: Date;
  restriction: ChannelRestriction | null;
  restrictedUntil: Date | null;
  /**
   * A number was linked here: the moment of its connection is known (`whatsapp_session`), or
   * messages of WhatsApp are stored — the watchdog forgets the moment as soon as it is unlinked.
   */
  connected: boolean;
}

/** The calls of the model of the last day: the last refusals, the last success, the failed passes. */
export interface OpenAiReading {
  lastQuotaAt: Date | null;
  lastKeyAt: Date | null;
  lastOkAt: Date | null;
  /** Failed passes of the AI's turns within 15 minutes, other than these two refusals. */
  failedRuns: number;
  /**
   * Passes of the AI's turns the model's limit stopped (`model_rate_limited`) since the last pass
   * that went through, within the day (stage 9, part 3: 39 of them on 04.11 and no alert); and of
   * them, those within MODEL_RATE_LIMITED_WINDOW_MS.
   */
  rateLimited: number;
  rateLimitedRecent: number;
}

export interface BudgetReading {
  spentUsd: number;
  budgetUsd: number;
}

export interface SuppliersReading {
  /** `auth` errors within the hour, and the code of the supplier of the latest. */
  authErrors: number;
  authSupplier: string | null;
  /** Enabled, configured suppliers not synced for 48 hours, and the first of them by code. */
  staleCatalogs: number;
  staleSupplier: string | null;
}

/** A som rate the worker recorded (`kgs_rates`, stage 10, part 59). */
export interface KgsRateReading {
  fetchedAt: Date;
  /** The last value refused, the rate kept then, and when; null — none. */
  refused: { rate: number; kept: number; at: Date } | null;
}

export interface QueueReading {
  /** Jobs of the watched queues ready for more than 5 minutes, and the queue of the oldest. */
  stuckJobs: number;
  stuckQueue: string | null;
  /** Jobs that came to the dead-letter queue within the hour. */
  deadLetters: number;
  /** Outgoing messages `failed` within the hour. */
  failedDeliveries: number;
}

export interface DiskReading {
  freeBytes: number;
  totalBytes: number;
}

/** The status of the backups; `missing` — no file yet; `unreadable` — not of its form. */
export type BackupReading = BackupStatus | 'missing' | 'unreadable';

export interface PublicReading {
  ok: boolean;
  /** `http_<status>`, `timeout`, `tls` (handshake or certificate) or `no_answer` when not ok. */
  code: string | null;
}

/**
 * What one run of `system.watch` read. Each group: its reading; `null` — nothing to watch here
 * (WAHA, the files, the status of the backups or the domain not configured), its alerts are clean;
 * `undefined` — it could not be read this time, its alerts stay as they are.
 */
export interface Readings {
  channel?: ChannelReading | null;
  /**
   * The second number of WhatsApp, once added in «Каналы» (stage 10, part 54); absent — not added.
   * Its findings come with the code `n2:…`, when the first number has none of that kind.
   */
  secondChannel?: ChannelReading | null;
  openai?: OpenAiReading;
  budget?: BudgetReading;
  suppliers?: SuppliersReading;
  queue?: QueueReading;
  /** The som rates of Kompas; null — set by hand (`business.kgsRatesFromKompas` off). */
  kgsRates?: readonly KgsRateReading[] | null;
  lostMessages?: number | null;
  disk?: DiskReading | null;
  backup?: BackupReading | null;
  public?: PublicReading | null;
}

/** A problem a rule found: what exactly, and its number. */
export interface Finding {
  code: string | null;
  value: number | null;
}

/** Per kind: the problem found, or `null` — none. A kind left out was not read. */
export type Verdicts = Map<SystemAlertKind, Finding | null>;

/** The kinds `system.watch` reads, in the order of its rules: every one but `probe`. */
export const WATCHED_KINDS: readonly SystemAlertKind[] = [
  'whatsapp_down',
  'whatsapp_unpaired',
  'whatsapp_restricted',
  'openai_quota',
  'openai_key',
  'ai_failing',
  'model_rate_limited',
  'ai_budget',
  'supplier_auth',
  'catalog_stale',
  'kgs_rate',
  'queue_stuck',
  'dead_letter',
  'delivery_failed',
  'lost_messages',
  'disk_low',
  'backup_stale',
  'backup_check_stale',
  'public_down',
];

const DOWN: ReadonlySet<ChannelSessionState> = new Set([
  'unavailable',
  'STOPPED',
  'STARTING',
  'FAILED',
]);
const UNPAIRED: ReadonlySet<ChannelSessionState> = new Set([
  'none',
  'SCAN_QR_CODE',
  'PASSKEY_REQUIRED',
  'PASSKEY_CONFIRMATION_REQUIRED',
]);

/** A code kept to the words of the rules: lower case; anything else — `other`. */
export function alertCode(code: string | null): string | null {
  if (code === null) return null;
  const lower = code.toLowerCase();
  return SYSTEM_ALERT_CODE_PATTERN.test(lower) ? lower : 'other';
}

/** The findings of the three alerts of WhatsApp for the watch of one number. */
function channelFindings(
  channel: ChannelReading | null,
  now: Date,
): Map<'whatsapp_down' | 'whatsapp_unpaired' | 'whatsapp_restricted', Finding | null> {
  const findings = new Map<
    'whatsapp_down' | 'whatsapp_unpaired' | 'whatsapp_restricted',
    Finding | null
  >();
  const at = now.getTime();
  const minutes = (ms: number) => Math.floor(ms / MINUTE);
  const set = (
    kind: 'whatsapp_down' | 'whatsapp_unpaired' | 'whatsapp_restricted',
    finding: Finding | null,
  ) => findings.set(kind, finding);
  let down: Finding | null = null;
  if (channel !== null && at - channel.checkedAt.getTime() > WATCHDOG_SILENT_AFTER_MS) {
    down = { code: 'watchdog_silent', value: minutes(at - channel.checkedAt.getTime()) };
  } else if (
    channel !== null &&
    DOWN.has(channel.session) &&
    at - channel.sessionSince.getTime() >= WHATSAPP_DOWN_AFTER_MS
  ) {
    down = {
      code: channel.session.toLowerCase(),
      value: minutes(at - channel.sessionSince.getTime()),
    };
  }
  set('whatsapp_down', down);
  set(
    'whatsapp_unpaired',
    channel !== null && channel.connected && UNPAIRED.has(channel.session)
      ? { code: channel.session.toLowerCase(), value: null }
      : null,
  );
  set(
    'whatsapp_restricted',
    channel !== null && isRestricted(channel, now)
      ? {
          code: channel.restriction,
          value:
            channel.restrictedUntil === null
              ? null
              : Math.ceil((channel.restrictedUntil.getTime() - at) / MINUTE),
        }
      : null,
  );
  return findings;
}

/** What every rule of the map (section 3б) makes of the readings, at `now`. */
export function evaluate(
  readings: Readings,
  open: ReadonlySet<SystemAlertKind>,
  now: Date,
): Verdicts {
  const verdicts: Verdicts = new Map();
  const at = now.getTime();
  const set = (kind: SystemAlertKind, finding: Finding | null) => verdicts.set(kind, finding);

  if (readings.channel !== undefined) {
    const first = channelFindings(readings.channel, now);
    const second =
      readings.secondChannel === undefined
        ? undefined
        : channelFindings(readings.secondChannel, now);
    for (const [kind, finding] of first) {
      const other = second?.get(kind) ?? null;
      set(
        kind,
        finding ??
          (other === null ? null : { code: `n2:${other.code ?? kind}`, value: other.value }),
      );
    }
  }

  const openai = readings.openai;
  if (openai !== undefined) {
    // A refusal after the last success; new, or its alert already open (closed by a success).
    const refused = (refusedAt: Date | null, kind: SystemAlertKind) =>
      refusedAt !== null &&
      (openai.lastOkAt === null || openai.lastOkAt.getTime() < refusedAt.getTime()) &&
      (open.has(kind) || at - refusedAt.getTime() <= OPENAI_REFUSAL_WINDOW_MS);
    set(
      'openai_quota',
      refused(openai.lastQuotaAt, 'openai_quota') ? { code: 'quota_exceeded', value: null } : null,
    );
    set(
      'openai_key',
      refused(openai.lastKeyAt, 'openai_key') ? { code: 'unauthorized', value: null } : null,
    );
    const failing = open.has('ai_failing')
      ? openai.failedRuns > 0
      : openai.failedRuns >= AI_FAILING_MIN;
    set('ai_failing', failing ? { code: null, value: openai.failedRuns } : null);
    // Open while no pass went through since; one alert whatever the count (stage 9, part 3).
    const limited = open.has('model_rate_limited')
      ? openai.rateLimited > 0
      : openai.rateLimitedRecent >= MODEL_RATE_LIMITED_MIN;
    set('model_rate_limited', limited ? { code: null, value: openai.rateLimited } : null);
  }

  const budget = readings.budget;
  if (budget !== undefined) {
    set(
      'ai_budget',
      budget.spentUsd >= budget.budgetUsd
        ? { code: null, value: Math.round(budget.spentUsd * 100) }
        : null,
    );
  }

  const suppliers = readings.suppliers;
  if (suppliers !== undefined) {
    set(
      'supplier_auth',
      suppliers.authErrors > 0
        ? { code: suppliers.authSupplier, value: suppliers.authErrors }
        : null,
    );
    set(
      'catalog_stale',
      suppliers.staleCatalogs > 0
        ? { code: suppliers.staleSupplier, value: suppliers.staleCatalogs }
        : null,
    );
  }

  const kgsRates = readings.kgsRates;
  if (kgsRates !== undefined) set('kgs_rate', kgsRateFinding(kgsRates, now));

  const queue = readings.queue;
  if (queue !== undefined) {
    set(
      'queue_stuck',
      queue.stuckJobs > 0 ? { code: queue.stuckQueue, value: queue.stuckJobs } : null,
    );
    set('dead_letter', queue.deadLetters > 0 ? { code: null, value: queue.deadLetters } : null);
    const failed = open.has('delivery_failed')
      ? queue.failedDeliveries > 0
      : queue.failedDeliveries >= DELIVERY_FAILED_MIN;
    set('delivery_failed', failed ? { code: null, value: queue.failedDeliveries } : null);
  }

  const lost = readings.lostMessages;
  if (lost !== undefined) {
    set('lost_messages', lost !== null && lost > 0 ? { code: null, value: lost } : null);
  }

  const disk = readings.disk;
  if (disk !== undefined) {
    if (disk === null || disk.totalBytes <= 0) {
      set('disk_low', null);
    } else {
      const percent = Math.floor((disk.freeBytes * 100) / disk.totalBytes);
      const low = percent < DISK_LOW.percent || disk.freeBytes < DISK_LOW.bytes;
      const clear = percent > DISK_CLEAR.percent && disk.freeBytes > DISK_CLEAR.bytes;
      set(
        'disk_low',
        (open.has('disk_low') ? !clear : low) ? { code: null, value: percent } : null,
      );
    }
  }

  const backup = readings.backup;
  if (backup !== undefined) {
    const [made, checked] = backupFindings(backup, now);
    set('backup_stale', made);
    set('backup_check_stale', checked);
  }

  const reached = readings.public;
  if (reached !== undefined) {
    set('public_down', reached === null || reached.ok ? null : { code: reached.code, value: null });
  }
  return verdicts;
}

/**
 * The som rates of Kompas (stage 10, part 59): a value refused and no rate taken after it —
 * `refused`, the change in percent; else no rate for KGS_RATE_STALE_DAYS — `stale`, the days.
 */
export function kgsRateFinding(rates: readonly KgsRateReading[] | null, now: Date): Finding | null {
  if (rates === null || rates.length === 0) return null;
  for (const rate of rates) {
    const refused = rate.refused;
    if (refused !== null && refused.at.getTime() > rate.fetchedAt.getTime() && refused.kept > 0) {
      return {
        code: 'refused',
        value: Math.round((Math.abs(refused.rate - refused.kept) / refused.kept) * 100),
      };
    }
  }
  const oldest = Math.min(...rates.map((rate) => rate.fetchedAt.getTime()));
  const days = Math.floor((now.getTime() - oldest) / (24 * HOUR));
  return days >= KGS_RATE_STALE_DAYS ? { code: 'stale', value: days } : null;
}

/** The backup and the restore check: missing, off, failed or stale. */
function backupFindings(
  reading: BackupReading | null,
  now: Date,
): [Finding | null, Finding | null] {
  if (reading === null) return [null, null];
  if (reading === 'missing' || reading === 'unreadable') {
    return [{ code: reading, value: null }, null];
  }
  if (reading.backup === null) return [{ code: 'missing', value: null }, null];
  // Switched off by the owner: said, never silent; no restore check is waited for.
  if (reading.backup.outcome === 'off') return [{ code: 'off', value: null }, null];
  const check =
    reading.check === null
      ? { code: 'missing', value: null }
      : reading.check.outcome === 'off'
        ? null
        : partFinding(reading.check, BACKUP_CHECK_STALE_MS, now);
  return [partFinding(reading.backup, BACKUP_STALE_MS, now), check];
}

/** One kind of the backups: its failure, or no success for `staleMs`; the hours since the last. */
function partFinding(part: BackupPart, staleMs: number, now: Date): Finding | null {
  const lastOk = part.lastOkAt === null ? null : new Date(part.lastOkAt).getTime();
  const hours = lastOk === null ? null : Math.floor((now.getTime() - lastOk) / HOUR);
  if (part.outcome === 'failed') return { code: part.error ?? 'failed', value: hours };
  if (lastOk === null || now.getTime() - lastOk > staleMs) return { code: 'stale', value: hours };
  return null;
}

/** How many checks in a row open an alert, and how many clean ones close it. */
export interface Threshold {
  open: number;
  close: number;
}
const DEFAULT_THRESHOLD: Threshold = { open: 2, close: 3 };
/** The panel from outside: three misses to open (one may be a restart), two answers to close. */
export const THRESHOLDS: Partial<Record<SystemAlertKind, Threshold>> = {
  public_down: { open: 3, close: 2 },
};

/** What a check means for the alert of its kind. */
export type Step = 'open' | 'seen' | 'resolve' | 'none';

/**
 * The hysteresis of the alerts (stage 6, part 2): an alert opens after its rule found the problem
 * in so many checks in a row, and closes after so many clean ones in a row — no mail for one
 * failed request. Kept in the memory of the worker: a restart counts anew (an open alert stays
 * open in the table and closes after its clean checks).
 */
export class Streaks {
  readonly #found = new Map<SystemAlertKind, number>();
  readonly #clean = new Map<SystemAlertKind, number>();

  step(kind: SystemAlertKind, firing: boolean, isOpen: boolean): Step {
    const threshold = THRESHOLDS[kind] ?? DEFAULT_THRESHOLD;
    if (firing) {
      this.#clean.delete(kind);
      const found = (this.#found.get(kind) ?? 0) + 1;
      this.#found.set(kind, found);
      if (isOpen) return 'seen';
      return found >= threshold.open ? 'open' : 'none';
    }
    this.#found.delete(kind);
    if (!isOpen) {
      this.#clean.delete(kind);
      return 'none';
    }
    const clean = (this.#clean.get(kind) ?? 0) + 1;
    if (clean >= threshold.close) {
      this.#clean.delete(kind);
      return 'resolve';
    }
    this.#clean.set(kind, clean);
    return 'none';
  }
}

/** The check of the external monitor each kind belongs to. */
export const AREA_OF: Record<SystemAlertKind, MonitorSlug> = {
  whatsapp_down: 'amin-whatsapp',
  whatsapp_unpaired: 'amin-whatsapp',
  whatsapp_restricted: 'amin-whatsapp',
  openai_quota: 'amin-openai',
  openai_key: 'amin-openai',
  ai_budget: 'amin-openai',
  ai_failing: 'amin-openai',
  model_rate_limited: 'amin-openai',
  supplier_auth: 'amin-suppliers',
  catalog_stale: 'amin-suppliers',
  kgs_rate: 'amin-suppliers',
  queue_stuck: 'amin-queue',
  dead_letter: 'amin-queue',
  delivery_failed: 'amin-queue',
  lost_messages: 'amin-queue',
  disk_low: 'amin-disk',
  backup_stale: 'amin-backup',
  backup_check_stale: 'amin-backup-check',
  public_down: 'amin-public',
  probe: 'amin-heartbeat',
  // The alerts of the night of the photos of Booking.com (stage 10, part 70) stay in the panel: no
  // area of the worker is pinged failing for them (the heartbeat only counts the open alerts).
  booking_reading_off: 'amin-heartbeat',
  booking_browser_down: 'amin-heartbeat',
  hotel_photos_folder: 'amin-heartbeat',
};

/**
 * The areas the worker pings (failing while an alert of the area is open). The backups' are
 * pinged by their scripts alone (part 1): a ping of the worker "all well" every minute would undo
 * the `/fail` of a failed backup.
 */
export const WORKER_AREAS: readonly MonitorSlug[] = [
  'amin-whatsapp',
  'amin-openai',
  'amin-suppliers',
  'amin-queue',
  'amin-disk',
  'amin-public',
];

/** The body of a ping: a line per open alert — its kind and code — sorted; `ok` for none. */
export function pingBody(
  alerts: readonly { kind: SystemAlertKind; code: string | null }[],
): string {
  if (alerts.length === 0) return 'ok';
  return alerts
    .map((alert) => `${alert.kind} ${alertCode(alert.code) ?? '-'}`)
    .sort()
    .join('\n');
}
