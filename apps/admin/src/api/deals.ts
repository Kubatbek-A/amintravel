import {
  type DealCreate,
  type DealAssigneesResponse,
  DealAssigneesResponseSchema,
  type DealCard,
  DealCardSchema,
  type DealCounts,
  DealCountsSchema,
  type DealFilterCreate,
  type DealFiltersResponse,
  DealFiltersResponseSchema,
  type DealFilterView,
  DealFilterViewSchema,
  type DealLose,
  type DealNoteCreate,
  type DealNoteView,
  DealNoteViewSchema,
  type DealReopen,
  type DealsResponse,
  DealsResponseSchema,
  type DealUpdate,
} from '@amin/contracts';
import { apiRequest } from './client.js';

const withQuery = (path: string, query: string) => (query === '' ? path : `${path}?${query}`);
const dealPath = (id: string) => `/deals/${encodeURIComponent(id)}`;

/** A page of the list; `query` comes from `listParams` with the cursor of the page, if any. */
export function listDeals(query: string, signal?: AbortSignal): Promise<DealsResponse> {
  return apiRequest(withQuery('/deals', query), { schema: DealsResponseSchema, signal });
}

/** The counters of the stages; `query` comes from `countParams`. */
export function dealCounts(query: string, signal?: AbortSignal): Promise<DealCounts> {
  return apiRequest(withQuery('/deals/counts', query), { schema: DealCountsSchema, signal });
}

/** Who a deal can be given to: the active accounts, id and name. */
export function listAssignees(signal?: AbortSignal): Promise<DealAssigneesResponse> {
  return apiRequest('/deals/assignees', { schema: DealAssigneesResponseSchema, signal });
}

export function getDeal(id: string, signal?: AbortSignal): Promise<DealCard> {
  return apiRequest(dealPath(id), { schema: DealCardSchema, signal });
}

/** Each change answers with the card as it is after it. */
export function updateDeal(id: string, change: DealUpdate): Promise<DealCard> {
  return apiRequest(dealPath(id), { method: 'PATCH', body: change, schema: DealCardSchema });
}

export function loseDeal(id: string, body: DealLose): Promise<DealCard> {
  return apiRequest(`${dealPath(id)}/lose`, { method: 'POST', body, schema: DealCardSchema });
}

export function reopenDeal(id: string, body: DealReopen): Promise<DealCard> {
  return apiRequest(`${dealPath(id)}/reopen`, { method: 'POST', body, schema: DealCardSchema });
}

export function addDealNote(id: string, body: DealNoteCreate): Promise<DealNoteView> {
  return apiRequest(`${dealPath(id)}/notes`, {
    method: 'POST',
    body,
    schema: DealNoteViewSchema,
  });
}

export function deleteDealNote(id: string): Promise<undefined> {
  return apiRequest(`/notes/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

/** The manager's own saved filters. */
export function listDealFilters(signal?: AbortSignal): Promise<DealFiltersResponse> {
  return apiRequest('/deal-filters', { schema: DealFiltersResponseSchema, signal });
}

export function createDealFilter(body: DealFilterCreate): Promise<DealFilterView> {
  return apiRequest('/deal-filters', {
    method: 'POST',
    body,
    schema: DealFilterViewSchema,
  });
}

export function deleteDealFilter(id: string): Promise<undefined> {
  return apiRequest(`/deal-filters/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

/** A deal by hand (stage 10, part 46): for a customer, or on a conversation. Answers with its card. */
export function createDeal(body: DealCreate): Promise<DealCard> {
  return apiRequest('/deals', { method: 'POST', body, schema: DealCardSchema });
}
