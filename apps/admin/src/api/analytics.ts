import {
  type AnalyticsItemsQuery,
  type AnalyticsItemsResponse,
  AnalyticsItemsResponseSchema,
  type AnalyticsOverview,
  AnalyticsOverviewSchema,
  type AnalyticsRange,
} from '@amin/contracts';
import { apiRequest } from './client.js';

/** The numbers of a period against the period before (stage 10, part 105). */
export function getAnalytics(
  range: AnalyticsRange,
  signal?: AbortSignal,
): Promise<AnalyticsOverview> {
  const query = new URLSearchParams({
    from: range.from,
    to: range.to,
    compareFrom: range.compareFrom,
    compareTo: range.compareTo,
  });
  return apiRequest(`/analytics?${query.toString()}`, { schema: AnalyticsOverviewSchema, signal });
}

/** The customers behind a number of the period. */
export function getAnalyticsItems(
  query: AnalyticsItemsQuery,
  signal?: AbortSignal,
): Promise<AnalyticsItemsResponse> {
  const params = new URLSearchParams({ from: query.from, to: query.to, metric: query.metric });
  if (query.value !== undefined) params.set('value', query.value);
  return apiRequest(`/analytics/items?${params.toString()}`, {
    schema: AnalyticsItemsResponseSchema,
    signal,
  });
}
