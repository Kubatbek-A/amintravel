import {
  type DealAssigneesResponse,
  DealAssigneesResponseSchema,
  type DealCounts,
  DealCountsSchema,
  type DealFilterCreate,
  type DealFiltersResponse,
  DealFiltersResponseSchema,
  type DealFilterView,
  DealFilterViewSchema,
  type DealsResponse,
  DealsResponseSchema,
} from '@amin/contracts';
import { apiRequest } from './client.js';

const withQuery = (path: string, query: string) => (query === '' ? path : `${path}?${query}`);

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
