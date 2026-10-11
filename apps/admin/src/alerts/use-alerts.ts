import { useQuery } from '@tanstack/react-query';
import { getAlerts } from '../api/alerts.js';

export const ALERTS_KEY = ['alerts'] as const;
/**
 * The live updates tell every change of what the alerts show (`channel.status`, stage 3 part 6);
 * the panel still asks now and then for what only time changes — the watchdog that went silent.
 */
export const ALERTS_POLL_MS = 5 * 60_000;

/**
 * The alerts of the channels: read again when the live updates say they changed, and every five
 * minutes while a page is open. `enabled`: only for a manager who may use the panel (not one who
 * must change the password first).
 */
export function useAlerts(enabled: boolean) {
  return useQuery({
    queryKey: ALERTS_KEY,
    queryFn: ({ signal }) => getAlerts(signal),
    enabled,
    refetchInterval: ALERTS_POLL_MS,
  });
}
