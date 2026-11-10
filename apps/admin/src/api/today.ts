import { type TodayResponse, TodayResponseSchema, type TodayScope } from '@amin/contracts';
import { apiRequest } from './client.js';

/** The queue «Сегодня» of the manager asking. */
export function getToday(scope: TodayScope, signal?: AbortSignal): Promise<TodayResponse> {
  return apiRequest(`/today?scope=${scope}`, { schema: TodayResponseSchema, signal });
}
