import {
  type LeadHolderFilter,
  type LeadCreate,
  type LeadCreated,
  LeadCreatedSchema,
  type LeadDetails,
  LeadDetailsSchema,
  type LeadStatus,
  type LeadsResponse,
  LeadsResponseSchema,
  type LeadUpdate,
} from '@amin/contracts';
import { apiRequest } from './client.js';

/** A page of the queue, newest first, all or of one status; `before`: the previous `nextBefore`. */
export function listLeads(
  status: LeadStatus | undefined,
  before: string | undefined,
  signal?: AbortSignal,
  q?: string,
  holder?: LeadHolderFilter,
): Promise<LeadsResponse> {
  const params = new URLSearchParams();
  if (status !== undefined) params.set('status', status);
  if (holder !== undefined) params.set('holder', holder);
  if (before !== undefined) params.set('before', before);
  if (q !== undefined) params.set('q', q);
  const query = params.toString();
  return apiRequest(`/leads${query === '' ? '' : `?${query}`}`, {
    schema: LeadsResponseSchema,
    signal,
  });
}

export function getLead(id: string, signal?: AbortSignal): Promise<LeadDetails> {
  return apiRequest(`/leads/${encodeURIComponent(id)}`, { schema: LeadDetailsSchema, signal });
}

/** A manager's change; answers with the card as it is after it. */
export function updateLead(id: string, change: LeadUpdate): Promise<LeadDetails> {
  return apiRequest(`/leads/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: change,
    schema: LeadDetailsSchema,
  });
}

/** A lead by hand (stage 10, part 46), of a deal or of a customer. */
export function createLead(body: LeadCreate): Promise<LeadCreated> {
  return apiRequest('/leads', { method: 'POST', body, schema: LeadCreatedSchema });
}
