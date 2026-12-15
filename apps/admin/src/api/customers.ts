import {
  type CrmTagsResponse,
  CrmTagsResponseSchema,
  type CustomerCard,
  CustomerCardSchema,
  type CustomerCreateInput,
  type CustomerCreateResponse,
  CustomerCreateResponseSchema,
  type CustomersResponse,
  CustomersResponseSchema,
  type CustomerMergeCandidates,
  CustomerMergeCandidatesSchema,
  type CustomerMergePreview,
  CustomerMergePreviewSchema,
  type CustomerMergeRequest,
  type CustomerMergeResponse,
  CustomerMergeResponseSchema,
  type CustomerUpdateInput,
  type CustomerHolderChangeInput,
  type CustomerHolderResponse,
  CustomerHolderResponseSchema,
  type UnheldCustomersResponse,
  UnheldCustomersResponseSchema,
  type NoteUpdate,
  type DealNoteCreate,
  type DealNoteView,
  DealNoteViewSchema,
  type NotCustomerMarkInput,
} from '@amin/contracts';
import { apiRequest } from './client.js';

const customerPath = (id: string) => `/customers/${encodeURIComponent(id)}`;

/** The filters of the list of the «Клиенты» section as the address keeps them. */
export interface CustomerFilters {
  q?: string;
  source?: string;
  tag?: string;
  manager?: string;
  openDeal?: string;
  archived?: string;
}

/** A page of the list, the latest contact first; `before` — the cursor of the page before. */
export function listCustomers(
  filters: CustomerFilters,
  before: string | undefined,
  signal?: AbortSignal,
): Promise<CustomersResponse> {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (typeof value === 'string' && value !== '') query.set(key, value);
  }
  if (before !== undefined) query.set('before', before);
  const text = query.toString();
  return apiRequest(`/customers${text === '' ? '' : `?${text}`}`, {
    schema: CustomersResponseSchema,
    signal,
  });
}

/** A customer by hand: the new one, or the one who has this number or username already. */
export function createCustomer(body: CustomerCreateInput): Promise<CustomerCreateResponse> {
  return apiRequest('/customers', {
    method: 'POST',
    body,
    schema: CustomerCreateResponseSchema,
  });
}

export function getCustomer(id: string, signal?: AbortSignal): Promise<CustomerCard> {
  return apiRequest(customerPath(id), { schema: CustomerCardSchema, signal });
}

/** Answers with the card as it is after the change. */
export function updateCustomer(id: string, change: CustomerUpdateInput): Promise<CustomerCard> {
  return apiRequest(customerPath(id), {
    method: 'PATCH',
    body: change,
    schema: CustomerCardSchema,
  });
}

/** «Не клиент» (stage 10, part 106): answers with the card as it is after the mark. */
export function markNotCustomer(id: string, body: NotCustomerMarkInput): Promise<CustomerCard> {
  return apiRequest(`${customerPath(id)}/not-customer`, {
    method: 'PUT',
    body,
    schema: CustomerCardSchema,
  });
}

/** «Это клиент» (stage 10, part 106): the mark goes; answers with the card. */
export function unmarkNotCustomer(id: string): Promise<CustomerCard> {
  return apiRequest(`${customerPath(id)}/not-customer`, {
    method: 'DELETE',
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

/** A new text of a note; answers with the note. */
export function editNote(noteId: string, body: NoteUpdate): Promise<DealNoteView> {
  return apiRequest(`/notes/${encodeURIComponent(noteId)}`, {
    method: 'PATCH',
    body,
    schema: DealNoteViewSchema,
  });
}

/**
 * «Ответственный» of a customer (stage 10, part 57): the holder, from any section; «Взять себе» is
 * the manager themselves with the holder they saw (`expected`).
 */
export function changeCustomerHolder(
  id: string,
  body: CustomerHolderChangeInput,
): Promise<CustomerHolderResponse> {
  return apiRequest(`${customerPath(id)}/manager`, {
    method: 'PUT',
    body,
    schema: CustomerHolderResponseSchema,
  });
}

/** «Без ответственного» (stage 10, part 57): the customers nobody holds who wait for a manager. */
export function getUnheldCustomers(signal?: AbortSignal): Promise<UnheldCustomersResponse> {
  return apiRequest('/customers/unheld', { schema: UnheldCustomersResponseSchema, signal });
}
