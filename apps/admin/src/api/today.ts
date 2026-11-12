import { type TodayResponse, TodayResponseSchema, type TodayScope } from '@amin/contracts';
import { apiRequest } from './client.js';

/** The queue «Сегодня» of the manager asking: its first `limit` cases, the counts of all. */
export function getToday(
  scope: TodayScope,
  limit: number,
  signal?: AbortSignal,
): Promise<TodayResponse> {
  return apiRequest(`/today?scope=${scope}&limit=${limit}`, {
    schema: TodayResponseSchema,
    signal,
  });
}
