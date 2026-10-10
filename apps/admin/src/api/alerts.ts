import { type AlertsResponse, AlertsResponseSchema } from '@amin/contracts';
import { apiRequest } from './client.js';

export function getAlerts(signal?: AbortSignal): Promise<AlertsResponse> {
  return apiRequest('/alerts', { schema: AlertsResponseSchema, signal });
}
