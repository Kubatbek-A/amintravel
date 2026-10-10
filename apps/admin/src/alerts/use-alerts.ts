import { useQuery } from '@tanstack/react-query';
import { getAlerts } from '../api/alerts.js';

export const ALERTS_KEY = ['alerts'] as const;
/** The watchdog looks once a minute: the panel asks as often. */
export const ALERTS_POLL_MS = 60_000;

/**
 * The alerts of the channels, asked for again every minute while a page is open. `enabled`: only
 * for a manager who may use the panel (not one who must change the password first).
 */
export function useAlerts(enabled: boolean) {
  return useQuery({
    queryKey: ALERTS_KEY,
    queryFn: ({ signal }) => getAlerts(signal),
    enabled,
    refetchInterval: ALERTS_POLL_MS,
  });
}
