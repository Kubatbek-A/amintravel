import * as z from 'zod';

/*
 * The alerts of the admin panel (spec, sections 8 and 11; stage 3, part 5): what the watchdog of a
 * channel found that the people answering customers must know — WhatsApp does not work, answer from
 * the phone; WhatsApp restricts the number. Every signed-in manager sees them; nothing of the
 * account or of a chat is in them.
 */

/**
 * - `waha_unavailable` — the WhatsApp gateway (WAHA) does not answer;
 * - `session_down` — the session stopped, failed or does not start: nothing comes in or goes out;
 * - `session_unpaired` — the session waits for a QR code: the number is not linked;
 * - `restricted` — WhatsApp restricts messages to new contacts (errors 463, 475): until `until`;
 * - `restarted` — the watchdog restarted the session lately, for `reason`;
 * - `watchdog_silent` — the watchdog itself has not looked for a while (the worker is down).
 */
export const ALERT_KINDS = [
  'waha_unavailable',
  'session_down',
  'session_unpaired',
  'restricted',
  'restarted',
  'watchdog_silent',
] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];

/** Why the watchdog restarted the session (`restarted`). */
export const ALERT_RESTART_REASONS = ['session', 'send_failures', 'silence'] as const;
export type AlertRestartReason = (typeof ALERT_RESTART_REASONS)[number];

/** One alert. Times are ISO 8601. */
export const AlertSchema = z.object({
  channel: z.literal('whatsapp'),
  kind: z.enum(ALERT_KINDS),
  /** Since when it holds; null when not known. */
  since: z.iso.datetime({ offset: true }).nullable(),
  /** `restricted`: when WhatsApp lifts it; null when it did not say, and for other kinds. */
  until: z.iso.datetime({ offset: true }).nullable(),
  /** `restarted`: why; null for other kinds. */
  reason: z.enum(ALERT_RESTART_REASONS).nullable(),
});
export type Alert = z.infer<typeof AlertSchema>;

/** `GET /api/alerts`: the alerts in force, and how many outgoing messages wait for the channel. */
export const AlertsResponseSchema = z.object({
  alerts: z.array(AlertSchema).max(20),
  heldMessages: z.int().min(0),
});
export type AlertsResponse = z.infer<typeof AlertsResponseSchema>;
