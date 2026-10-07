import * as z from 'zod';
import { SETTING_GROUPS, SettingInputSchema } from './settings.js';

/** A setting as the «Настройки» section shows it. */
export const SettingViewSchema = z.object({
  /** A key of SETTINGS. */
  key: z.string(),
  group: z.enum(SETTING_GROUPS),
  /** The value in force: the stored one, or the default. */
  value: z.unknown(),
  default: z.unknown(),
  /** An administrator's value is stored and in force. */
  overridden: z.boolean(),
  /**
   * A value is stored but no longer passes the setting's schema (the code changed under it): the
   * default is in force until an administrator stores another value or resets the setting.
   */
  storedValueIgnored: z.boolean(),
  /** What the input of the setting needs: its kind and range. */
  input: SettingInputSchema,
  /** When the stored value was stored (ISO 8601 with time zone); null when none is stored. */
  updatedAt: z.iso.datetime({ offset: true }).nullable(),
  /** Who stored it; null when none is stored, or it was stored outside the admin panel. */
  updatedBy: z.string().nullable(),
});
export type SettingView = z.infer<typeof SettingViewSchema>;

/** Response of `GET /api/settings`: every setting, in the order of SETTINGS. */
export const SettingListResponseSchema = z.object({
  settings: z.array(SettingViewSchema),
});
export type SettingListResponse = z.infer<typeof SettingListResponseSchema>;

/**
 * Body of `PUT /api/settings/:key`: the new value, which must pass the schema of the setting (the
 * API checks it against SETTINGS; here it is any JSON value).
 */
export const UpdateSettingRequestSchema = z.object({ value: z.unknown() });
export type UpdateSettingRequest = z.infer<typeof UpdateSettingRequestSchema>;

/**
 * Response of `PUT /api/settings/:key` and `DELETE /api/settings/:key` (back to the default): the
 * setting as it is now, and whether anything changed (false: the value in force was already this
 * one, and nothing was written or recorded).
 */
export const SettingChangeResponseSchema = z.object({
  setting: SettingViewSchema,
  changed: z.boolean(),
});
export type SettingChangeResponse = z.infer<typeof SettingChangeResponseSchema>;

/** Changes in a page of the history, unless the request asks for another number. */
export const SETTINGS_HISTORY_PAGE_SIZE = 50;
export const SETTINGS_HISTORY_MAX_PAGE_SIZE = 200;

/** Query of `GET /api/settings/history`: `before` — the `nextBefore` of the previous page. */
export const SettingsHistoryQuerySchema = z.object({
  before: z.uuid().optional(),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(SETTINGS_HISTORY_MAX_PAGE_SIZE)
    .default(SETTINGS_HISTORY_PAGE_SIZE),
});
export type SettingsHistoryQuery = z.infer<typeof SettingsHistoryQuerySchema>;

/** One change of a setting. */
export const SettingsHistoryEntrySchema = z.object({
  id: z.uuid(),
  /** The key as it was stored; it may be one the code no longer has. */
  key: z.string(),
  /** The stored value before; null: none was stored, the default was in force. */
  oldValue: z.unknown(),
  /** The stored value after; null: it was removed, the default is in force. */
  newValue: z.unknown(),
  /** Who made the change; null when it was not made in the admin panel. */
  managerName: z.string().nullable(),
  /** ISO 8601 with time zone. */
  createdAt: z.iso.datetime({ offset: true }),
});
export type SettingsHistoryEntry = z.infer<typeof SettingsHistoryEntrySchema>;

/** Response of `GET /api/settings/history`: newest first. */
export const SettingsHistoryResponseSchema = z.object({
  entries: z.array(SettingsHistoryEntrySchema),
  /** Pass as `before` for the next, older page; null when there is none. */
  nextBefore: z.uuid().nullable(),
});
export type SettingsHistoryResponse = z.infer<typeof SettingsHistoryResponseSchema>;

/** `code` values of ApiError the «Настройки» routes answer with. The admin panel translates by code. */
export const SettingsErrorCode = {
  /** 404: no setting with this key (an old key, or a typo). */
  notFound: 'SETTING_NOT_FOUND',
} as const;
