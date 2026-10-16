import type { SystemAlert } from '@amin/contracts';
import { Injectable } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import { withoutCustomerData } from '../conversations/data-error.js';
import type { Db } from '../db/client.js';
import { InjectDb } from '../db/database.module.js';
import { type SystemAlertKind, systemAlerts } from '../db/schema.js';
import { alertCode, type Finding } from './system-rules.js';

/** An open alert of the platform as the watch and the panel read it. */
export interface OpenSystemAlert {
  kind: SystemAlertKind;
  code: string | null;
  value: number | null;
  openedAt: Date;
  lastSeenAt: Date;
}

/** The number of a rule as the column takes it: a whole number of 32 bits. */
const valueOf = (value: number | null): number | null =>
  value === null ? null : Math.max(-2_147_483_648, Math.min(2_147_483_647, Math.round(value)));

/**
 * The alerts of the platform (`system_alerts`, stage 6, part 2): opened, seen again and closed by
 * `system.watch` (and `alert-probe`), read by the panel. One open alert of a kind: a second opening
 * finds it (the partial unique index, ON CONFLICT DO NOTHING). Codes are kept to the words of the
 * rules (alertCode). Errors of the database say nothing of the customers (withoutCustomerData).
 */
@Injectable()
export class SystemAlertsStore {
  constructor(@InjectDb() private readonly db: Db) {}

  /** The open alerts, the oldest first. */
  async openAlerts(): Promise<OpenSystemAlert[]> {
    return withoutCustomerData('read the open alerts', () =>
      this.db
        .select({
          kind: systemAlerts.kind,
          code: systemAlerts.code,
          value: systemAlerts.value,
          openedAt: systemAlerts.openedAt,
          lastSeenAt: systemAlerts.lastSeenAt,
        })
        .from(systemAlerts)
        .where(eq(systemAlerts.status, 'open'))
        .orderBy(asc(systemAlerts.openedAt), asc(systemAlerts.kind)),
    );
  }

  /** Opens an alert of `kind` at `now`; false when one is open already. */
  async open(kind: SystemAlertKind, finding: Finding, now: Date): Promise<boolean> {
    const rows = await withoutCustomerData('open an alert', () =>
      this.db
        .insert(systemAlerts)
        .values({
          kind,
          code: alertCode(finding.code),
          value: valueOf(finding.value),
          openedAt: now,
          lastSeenAt: now,
        })
        .onConflictDoNothing()
        .returning({ id: systemAlerts.id }),
    );
    return rows.length === 1;
  }

  /** The open alert of `kind` was found again at `now`: its code and number as found. */
  async seen(kind: SystemAlertKind, finding: Finding, now: Date): Promise<void> {
    await withoutCustomerData('see an alert again', () =>
      this.db
        .update(systemAlerts)
        .set({ code: alertCode(finding.code), value: valueOf(finding.value), lastSeenAt: now })
        .where(and(eq(systemAlerts.kind, kind), eq(systemAlerts.status, 'open'))),
    );
  }

  /** Closes the open alert of `kind` at `now`; false when none was open. */
  async resolve(kind: SystemAlertKind, now: Date): Promise<boolean> {
    const rows = await withoutCustomerData('close an alert', () =>
      this.db
        .update(systemAlerts)
        .set({ status: 'resolved', resolvedAt: now })
        .where(and(eq(systemAlerts.kind, kind), eq(systemAlerts.status, 'open')))
        .returning({ id: systemAlerts.id }),
    );
    return rows.length === 1;
  }

  /** The open alerts as the panel shows them (`GET /api/alerts`, administrators). */
  async list(): Promise<SystemAlert[]> {
    return (await this.openAlerts()).map((alert) => ({
      kind: alert.kind,
      code: alert.code,
      value: alert.value,
      since: alert.openedAt.toISOString(),
      lastSeen: alert.lastSeenAt.toISOString(),
    }));
  }
}
