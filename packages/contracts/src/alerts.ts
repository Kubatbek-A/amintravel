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
 * - `watchdog_silent` — the watchdog itself has not looked for a while (the worker is down);
 * - `instagram_unpaired` — Zernio is configured, no Instagram account is connected (stage 10,
 *   part 29);
 * - `instagram_reconnect` — Instagram's account must be connected again: the bot does not answer
 *   Instagram, its conversations wait for a manager.
 */
export const ALERT_KINDS = [
  'waha_unavailable',
  'session_down',
  'session_unpaired',
  'restricted',
  'restarted',
  'watchdog_silent',
  'instagram_unpaired',
  'instagram_reconnect',
] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];

/** Why the watchdog restarted the session (`restarted`). */
export const ALERT_RESTART_REASONS = ['session', 'send_failures', 'silence'] as const;
export type AlertRestartReason = (typeof ALERT_RESTART_REASONS)[number];

/** One alert. Times are ISO 8601. */
export const AlertSchema = z.object({
  channel: z.enum(['whatsapp', 'instagram']),
  kind: z.enum(ALERT_KINDS),
  /** Since when it holds; null when not known. */
  since: z.iso.datetime({ offset: true }).nullable(),
  /** `restricted`: when WhatsApp lifts it; null when it did not say, and for other kinds. */
  until: z.iso.datetime({ offset: true }).nullable(),
  /** `restarted`: why; null for other kinds. */
  reason: z.enum(ALERT_RESTART_REASONS).nullable(),
  /**
   * WhatsApp: the number of the agency it is about, with its name (stage 10, part 54: «WhatsApp
   * «Второй» не подключён»); absent for Instagram.
   */
  number: z.object({ id: z.int().min(1).max(2), name: z.string() }).optional(),
});
export type Alert = z.infer<typeof AlertSchema>;

/*
 * The alerts of the platform itself (stage 6, part 2): what the job `system.watch` of the worker
 * found, once a minute — WhatsApp, OpenAI, the suppliers, the queue, the disk, the backups, the
 * panel from outside. An administrator's only: the managers see the alerts of the channels above.
 * A kind, a code and a number — never a number of a customer, a name or a text.
 */

/**
 * - `whatsapp_down` — WAHA does not answer or the session does not work for 5 minutes, or the
 *   watchdog of the channel is silent;
 * - `whatsapp_unpaired` — the number was unlinked;
 * - `whatsapp_restricted` — WhatsApp restricts messages to new contacts;
 * - `openai_quota` — OpenAI refused for the money or the limit of the project;
 * - `openai_key` — OpenAI refused the key;
 * - `ai_budget` — the daily limit of the AI is spent;
 * - `ai_failing` — the passes of the AI's turns fail (3 within 15 minutes);
 * - `model_rate_limited` — the model's limit stopped 3 passes in a row within 10 minutes (stage 9,
 *   part 3), open until a pass succeeds;
 * - `supplier_auth` — a supplier refused our token or address (`auth`) within the hour;
 * - `catalog_stale` — a supplier's catalog was not synced for 48 hours;
 * - `kgs_rate` — the som rates of Kompas (stage 10, part 59): none for 2 days (`stale`, the days),
 *   or a value refused (`refused`, the change in percent);
 * - `queue_stuck` — a job of the messages, the AI or the files has waited for more than 5 minutes;
 * - `dead_letter` — jobs failed for good within the hour;
 * - `delivery_failed` — 3 outgoing messages failed within the hour;
 * - `lost_messages` — messages of the listed chats were lost within the day;
 * - `disk_low` — the disk of the files is almost full;
 * - `backup_stale` — no successful backup for 26 hours, or the last one failed, or none is made;
 * - `backup_check_stale` — no successful restore check for 8 days, or the last one failed;
 * - `public_down` — the panel does not answer from outside;
 * - `probe` — the check of the way to the external monitor (`alert-probe`): opened and closed at once;
 * - `booking_reading_off` — the night of the photos of Booking.com switched the reading off after
 *   three bad nights in a row (stage 10, part 70; the number: the nights); closed by the first night
 *   after an administrator switched it on again;
 * - `booking_browser_down` — the browser of the night did not answer two nights in a row (the
 *   number: the nights); closed by a night it answers;
 * - `hotel_photos_folder` — the folder of the photos of the hotels is filled to the share of
 *   `hotels.bookingPhotoAlertPercent` (`filling`) or to its limit (`full`: no new photo is kept); the
 *   number: the percent taken.
 */
export const SYSTEM_ALERT_KINDS = [
  'whatsapp_down',
  'whatsapp_unpaired',
  'whatsapp_restricted',
  'openai_quota',
  'openai_key',
  'ai_budget',
  'ai_failing',
  'model_rate_limited',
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
  'probe',
  'booking_reading_off',
  'booking_browser_down',
  'hotel_photos_folder',
] as const;
export type SystemAlertKind = (typeof SYSTEM_ALERT_KINDS)[number];

/** A code of an alert: a word of the rules (`quota_exceeded`, `ai.reply`, `http_503`). */
export const SYSTEM_ALERT_CODE_PATTERN = /^[a-z0-9_.:+-]{1,64}$/;

/** One open alert of the platform. Times are ISO 8601. */
export const SystemAlertSchema = z.object({
  kind: z.enum(SYSTEM_ALERT_KINDS),
  /** What exactly: the state of the session, the code of a failure, a queue; null — nothing more. */
  code: z.string().regex(SYSTEM_ALERT_CODE_PATTERN).nullable(),
  /** The number of the rule at the last check (jobs, failures, percent of the disk free). */
  value: z.int().nullable(),
  /** Since when it is open. */
  since: z.iso.datetime({ offset: true }),
  /** When `system.watch` found it last. */
  lastSeen: z.iso.datetime({ offset: true }),
});
export type SystemAlert = z.infer<typeof SystemAlertSchema>;

/**
 * `GET /api/alerts`: the alerts in force, and how many outgoing messages wait for the channel;
 * `system` — the open alerts of the platform, for an administrator only (a manager's answer has
 * no such field).
 */
export const AlertsResponseSchema = z.object({
  alerts: z.array(AlertSchema).max(20),
  heldMessages: z.int().min(0),
  system: z.array(SystemAlertSchema).max(SYSTEM_ALERT_KINDS.length).optional(),
});
export type AlertsResponse = z.infer<typeof AlertsResponseSchema>;
