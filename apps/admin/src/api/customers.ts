import {
  type CrmTagsResponse,
  CrmTagsResponseSchema,
  type CustomerCard,
  CustomerCardSchema,
  type CustomerUpdate,
  type DealNoteCreate,
  type DealNoteView,
  DealNoteViewSchema,
} from '@amin/contracts';
import { apiRequest } from './client.js';

const customerPath = (id: string) => `/customers/${encodeURIComponent(id)}`;

export function getCustomer(id: string, signal?: AbortSignal): Promise<CustomerCard> {
  return apiRequest(customerPath(id), { schema: CustomerCardSchema, signal });
}

/** Answers with the card as it is after the change. */
export function updateCustomer(id: string, change: CustomerUpdate): Promise<CustomerCard> {
  return apiRequest(customerPath(id), {
    method: 'PATCH',
    body: change,
    schema: CustomerCardSchema,
  });
}

export function addCustomerNote(id: string, body: DealNoteCreate): Promise<DealNoteView> {
  return apiRequest(`${customerPath(id)}/notes`, {
    method: 'POST',
    body,
    schema: DealNoteViewSchema,
  });
}

/** The tags to suggest for what is being typed. */
export function suggestTags(prefix: string, signal?: AbortSignal): Promise<CrmTagsResponse> {
  return apiRequest(`/crm/tags?prefix=${encodeURIComponent(prefix)}`, {
    schema: CrmTagsResponseSchema,
    signal,
  });
}
