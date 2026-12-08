import { describe, expect, it } from 'vitest';
import { AlertsResponseSchema, SYSTEM_ALERT_KINDS, SystemAlertSchema } from './alerts.js';
import { RealtimeEventSchema } from './realtime.js';

const OPENED = '2026-10-17T08:00:00.000Z';
const SEEN = '2026-10-17T08:05:00.000Z';

/** The alerts of the platform (stage 6, part 2): a kind, a code, a number and times. */
describe('the alerts of the platform', () => {
  it('knows the eighteen rules of system.watch, the probe of the monitor and the alerts of the photos of Booking.com', () => {
    // Stage 9, part 3: the limit of the model.
    expect(SYSTEM_ALERT_KINDS).toHaveLength(23);
    expect(SYSTEM_ALERT_KINDS).toContain('booking_reading_off');
    expect(SYSTEM_ALERT_KINDS).toContain('model_rate_limited');
    expect(SYSTEM_ALERT_KINDS).toContain('openai_quota');
    expect(SYSTEM_ALERT_KINDS).toContain('backup_check_stale');
    expect(SYSTEM_ALERT_KINDS).toContain('probe');
  });

  it('takes a kind, a code and a number, and nothing of a customer', () => {
    expect(
      SystemAlertSchema.parse({
        kind: 'queue_stuck',
        code: 'ai.reply',
        value: 3,
        since: OPENED,
        lastSeen: SEEN,
        phone: '996700000000',
      }),
    ).toEqual({ kind: 'queue_stuck', code: 'ai.reply', value: 3, since: OPENED, lastSeen: SEEN });
  });

  it('refuses a kind nobody knows, and a code that is not a word of the rules', () => {
    const alert = { code: null, value: null, since: OPENED, lastSeen: SEEN };
    expect(SystemAlertSchema.safeParse({ ...alert, kind: 'banned' }).success).toBe(false);
    for (const code of ['Quota', 'two words', 'а', '']) {
      expect(SystemAlertSchema.safeParse({ ...alert, kind: 'disk_low', code }).success).toBe(false);
    }
  });

  it('gives the alerts of the platform to an administrator, and leaves them out for a manager', () => {
    const channels = { alerts: [], heldMessages: 0 };
    expect(AlertsResponseSchema.parse(channels)).toEqual(channels);
    const system = [{ kind: 'disk_low', code: null, value: 12, since: OPENED, lastSeen: SEEN }];
    expect(AlertsResponseSchema.parse({ ...channels, system })).toEqual({ ...channels, system });
  });

  it('tells the panels that the alerts of the platform changed, by the kind of the event alone', () => {
    expect(RealtimeEventSchema.parse({ type: 'system.alerts', kind: 'disk_low' })).toEqual({
      type: 'system.alerts',
    });
  });
});
