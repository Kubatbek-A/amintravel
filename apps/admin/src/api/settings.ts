import {
  type KgsRatesRefreshResponse,
  KgsRatesRefreshResponseSchema,
  type KgsRatesResponse,
  KgsRatesResponseSchema,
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

/** The block «Курс сома» (stage 10, part 59): the rates in force, where from and when. */
export function getKgsRates(signal?: AbortSignal): Promise<KgsRatesResponse> {
  return apiRequest('/kgs-rates', { schema: KgsRatesResponseSchema, signal });
}

/** «Обновить сейчас»: the rates of Kompas read at once. */
export function refreshKgsRates(): Promise<KgsRatesRefreshResponse> {
  return apiRequest('/kgs-rates/refresh', {
    method: 'POST',
    schema: KgsRatesRefreshResponseSchema,
  });
}
