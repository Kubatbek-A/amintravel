import {
  type CrmTagsResponse,
  CrmTagsResponseSchema,
  type CustomerCard,
  CustomerCardSchema,
  type CustomerMergeCandidates,
  CustomerMergeCandidatesSchema,
  type CustomerMergePreview,
  CustomerMergePreviewSchema,
  type CustomerMergeRequest,
  type CustomerMergeResponse,
  CustomerMergeResponseSchema,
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

/** Who the other customer of a merge can be. */
export function getMergeCandidates(
  id: string,
  q: string,
  signal?: AbortSignal,
): Promise<CustomerMergeCandidates> {
  return apiRequest(`${customerPath(id)}/merge-candidates?q=${encodeURIComponent(q)}`, {
    schema: CustomerMergeCandidatesSchema,
    signal,
  });
}

/** What a merge with this customer would do now. */
export function getMergePreview(
  id: string,
  otherId: string,
  signal?: AbortSignal,
): Promise<CustomerMergePreview> {
  return apiRequest(`${customerPath(id)}/merge-preview?otherId=${encodeURIComponent(otherId)}`, {
    schema: CustomerMergePreviewSchema,
    signal,
  });
}

/** `id` stays, `otherId` goes. It cannot be undone. */
export function mergeCustomer(
  id: string,
  body: CustomerMergeRequest,
): Promise<CustomerMergeResponse> {
  return apiRequest(`${customerPath(id)}/merge`, {
    method: 'POST',
    body,
    schema: CustomerMergeResponseSchema,
  });
}

/** The tags to suggest for what is being typed. */
export function suggestTags(prefix: string, signal?: AbortSignal): Promise<CrmTagsResponse> {
  return apiRequest(`/crm/tags?prefix=${encodeURIComponent(prefix)}`, {
    schema: CrmTagsResponseSchema,
    signal,
  });
}
