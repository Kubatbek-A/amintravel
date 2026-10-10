import type { Alert, AlertsResponse } from '@amin/contracts';
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, isNotNull, sql } from 'drizzle-orm';
import { withoutCustomerData } from '../conversations/data-error.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { type ChannelWatchRow, channelWatch, messages } from '../db/schema.js';
import { isRestricted } from './channel-watch.js';
import type { WahaClient } from './whatsapp/waha-client.js';
import { WAHA_CLIENT } from './whatsapp/waha.providers.js';

/** The watchdog runs every minute: one that has not looked for this long is not running. */
export const WATCHDOG_SILENT_AFTER_MS = 3 * 60_000;
/** A restart is shown this long after it was made. */
export const RESTART_SHOWN_MS = 15 * 60_000;
/** A session starting for longer than this is shown as down. */
export const STARTING_SHOWN_AFTER_MS = 3 * 60_000;

const iso = (date: Date | null) => date?.toISOString() ?? null;

/**
 * The alerts of the admin panel (spec, sections 8 and 11), read from what the watchdog recorded
 * (`channel_watch`) — no call to WAHA, nothing of the account or of a chat. None while WAHA is not
 * configured, or before the watchdog first looked.
 */
@Injectable()
export class ChannelAlerts {
  constructor(
    @InjectDb() private readonly db: Db,
    @Inject(WAHA_CLIENT) private readonly client: WahaClient | null,
  ) {}

  async list(now = new Date()): Promise<AlertsResponse> {
    if (this.client === null) return { alerts: [], heldMessages: 0 };
    const [row] = await withoutCustomerData('read the watch of a channel', () =>
      this.db.select().from(channelWatch).where(eq(channelWatch.channel, 'whatsapp')),
    );
    const [held] = await withoutCustomerData('count the held messages', () =>
      this.db
        .select({ count: sql<number>`count(*)::int` })
        .from(messages)
        .where(
          and(
            isNotNull(messages.heldAt),
            eq(messages.channel, 'whatsapp'),
            eq(messages.status, 'queued'),
          ),
        ),
    );
    return {
      alerts: row === undefined ? [] : alertsOf(row, now),
      heldMessages: held?.count ?? 0,
    };
  }
}

/** What the watchdog's record means for the people answering customers. */
function alertsOf(row: ChannelWatchRow, now: Date): Alert[] {
  const alerts: Alert[] = [];
  const alert = (
    kind: Alert['kind'],
    since: Date | null,
    extra: Partial<Pick<Alert, 'until' | 'reason'>> = {},
  ) =>
    alerts.push({
      channel: 'whatsapp',
      kind,
      since: iso(since),
      until: null,
      reason: null,
      ...extra,
    });
  if (now.getTime() - row.checkedAt.getTime() > WATCHDOG_SILENT_AFTER_MS) {
    alert('watchdog_silent', row.checkedAt);
  }
  switch (row.session) {
    case 'unavailable':
      alert('waha_unavailable', row.sessionSince);
      break;
    case 'none':
    case 'SCAN_QR_CODE':
    case 'PASSKEY_REQUIRED':
    case 'PASSKEY_CONFIRMATION_REQUIRED':
      alert('session_unpaired', row.sessionSince);
      break;
    case 'STOPPED':
    case 'FAILED':
      alert('session_down', row.sessionSince);
      break;
    case 'STARTING':
      if (now.getTime() - row.sessionSince.getTime() > STARTING_SHOWN_AFTER_MS) {
        alert('session_down', row.sessionSince);
      }
      break;
    default:
      break;
  }
  if (isRestricted(row, now)) {
    alert('restricted', null, { until: iso(row.restrictedUntil) });
  }
  if (
    row.restartedAt !== null &&
    row.restartReason !== null &&
    now.getTime() - row.restartedAt.getTime() <= RESTART_SHOWN_MS
  ) {
    alert('restarted', row.restartedAt, { reason: row.restartReason });
  }
  return alerts;
}
