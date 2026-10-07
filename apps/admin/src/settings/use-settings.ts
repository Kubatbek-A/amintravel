import type { SettingKey } from '@amin/contracts';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { listSettings, listSettingsHistory, resetSetting, updateSetting } from '../api/settings.js';

/** Cache key of the settings and, under it, of their history. */
export const SETTINGS_KEY = ['settings'] as const;
export const SETTINGS_HISTORY_KEY = ['settings', 'history'] as const;

export function useSettings() {
  return useQuery({
    queryKey: SETTINGS_KEY,
    queryFn: ({ signal }) => listSettings(signal),
    select: (response) => response.settings,
  });
}

/** The history page by page, newest first. */
export function useSettingsHistory() {
  return useInfiniteQuery({
    queryKey: SETTINGS_HISTORY_KEY,
    queryFn: ({ pageParam, signal }) => listSettingsHistory(pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextBefore ?? undefined,
  });
}

/**
 * A change refreshes the settings and their history (both under SETTINGS_KEY), in the background:
 * the server decides what is stored and records the change.
 */
function useRefresh() {
  const client = useQueryClient();
  return () => {
    void client.invalidateQueries({ queryKey: SETTINGS_KEY });
  };
}

export function useUpdateSetting() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ key, value }: { key: SettingKey; value: unknown }) => updateSetting(key, value),
    onSuccess: refresh,
  });
}

export function useResetSetting() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (key: SettingKey) => resetSetting(key),
    onSuccess: refresh,
  });
}
