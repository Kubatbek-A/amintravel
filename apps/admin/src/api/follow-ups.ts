import {
  type CustomerFollowUps,
  CustomerFollowUpsSchema,
  type FollowUpBulkInput,
  type FollowUpBulkResponse,
  FollowUpBulkResponseSchema,
  type FollowUpCounts,
  FollowUpCountsSchema,
  type FollowUpCreateInput,
  type FollowUpDoneInput,
  type FollowUpRow,
  FollowUpRowSchema,
  type FollowUpScope,
  type FollowUpsResponse,
  FollowUpsResponseSchema,
  type FollowUpUpdateInput,
} from '@amin/contracts';
import { apiRequest } from './client.js';

/*
 * The calendar of the follow-ups (stage 10, part 107): the list, the count of the menu, the block of
 * the card, and what a manager does with them.
 */

const path = (id: string) => `/follow-ups/${encodeURIComponent(id)}`;

/** The calendar; `query` — the parameters of `GET /follow-ups` (calendar-page.tsx). */
export function listFollowUps(query: string, signal?: AbortSignal): Promise<FollowUpsResponse> {
  return apiRequest(`/follow-ups?${query}`, { schema: FollowUpsResponseSchema, signal });
}

export function followUpCounts(
  scope: FollowUpScope,
  signal?: AbortSignal,
): Promise<FollowUpCounts> {
  return apiRequest(`/follow-ups/counts?scope=${scope}`, { schema: FollowUpCountsSchema, signal });
}

export function customerFollowUps(
  customerId: string,
  signal?: AbortSignal,
): Promise<CustomerFollowUps> {
  return apiRequest(`/follow-ups/customers/${encodeURIComponent(customerId)}`, {
    schema: CustomerFollowUpsSchema,
    signal,
  });
}

export function createFollowUp(body: FollowUpCreateInput): Promise<FollowUpRow> {
  return apiRequest('/follow-ups', { method: 'POST', body, schema: FollowUpRowSchema });
}

export function updateFollowUp(id: string, body: FollowUpUpdateInput): Promise<FollowUpRow> {
  return apiRequest(path(id), { method: 'PATCH', body, schema: FollowUpRowSchema });
}

export function markFollowUpDone(id: string, body: FollowUpDoneInput): Promise<FollowUpRow> {
  return apiRequest(`${path(id)}/done`, { method: 'POST', body, schema: FollowUpRowSchema });
}

export function deleteFollowUp(id: string): Promise<void> {
  return apiRequest(path(id), { method: 'DELETE' });
}

export function bulkFollowUps(body: FollowUpBulkInput): Promise<FollowUpBulkResponse> {
  return apiRequest('/follow-ups/bulk', {
    method: 'POST',
    body,
    schema: FollowUpBulkResponseSchema,
  });
}
