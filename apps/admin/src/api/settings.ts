import {
  type SettingChangeResponse,
  SettingChangeResponseSchema,
  type SettingKey,
  type SettingListResponse,
  SettingListResponseSchema,
  type SettingsHistoryResponse,
  SettingsHistoryResponseSchema,
} from '@amin/contracts';
import { apiRequest } from './client.js';

export function listSettings(signal?: AbortSignal): Promise<SettingListResponse> {
  return apiRequest('/settings', { schema: SettingListResponseSchema, signal });
}

export function updateSetting(key: SettingKey, value: unknown): Promise<SettingChangeResponse> {
  return apiRequest(`/settings/${encodeURIComponent(key)}`, {
    method: 'PUT',
    body: { value },
    schema: SettingChangeResponseSchema,
  });
}

/** Removes the stored value: the default is in force again. */
export function resetSetting(key: SettingKey): Promise<SettingChangeResponse> {
  return apiRequest(`/settings/${encodeURIComponent(key)}`, {
    method: 'DELETE',
    schema: SettingChangeResponseSchema,
  });
}

/** A page of the history, newest first; `before`: the `nextBefore` of the previous page. */
export function listSettingsHistory(
  before: string | undefined,
  signal?: AbortSignal,
): Promise<SettingsHistoryResponse> {
  const query = before === undefined ? '' : `?before=${encodeURIComponent(before)}`;
  return apiRequest(`/settings/history${query}`, { schema: SettingsHistoryResponseSchema, signal });
}
