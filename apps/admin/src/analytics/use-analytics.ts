import type { AnalyticsItemsQuery, AnalyticsRange } from '@amin/contracts';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { getAnalytics, getAnalyticsItems } from '../api/analytics.js';

/** The numbers of a period; nothing asked while `range` is null (chosen dates not ready). */
export function useAnalytics(range: AnalyticsRange | null) {
  return useQuery({
    queryKey: ['analytics', range],
    queryFn: ({ signal }) => getAnalytics(range!, signal),
    enabled: range !== null,
    // The numbers of a period are heavy to count: coming back to the tab (the default refetch on
    // focus) asks again only when they are older than five minutes.
    staleTime: 5 * 60_000,
    // The page keeps the numbers of the period before while the next ones come.
    placeholderData: keepPreviousData,
  });
}

/** The customers behind a number; nothing asked while no number is open. */
export function useAnalyticsItems(query: AnalyticsItemsQuery | null) {
  return useQuery({
    queryKey: ['analytics', 'items', query],
    queryFn: ({ signal }) => getAnalyticsItems(query!, signal),
    enabled: query !== null,
  });
}
