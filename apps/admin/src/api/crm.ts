import {
  type CrmCounts,
  CrmCountsSchema,
  type CrmRowsResponse,
  CrmRowsResponseSchema,
} from '@amin/contracts';
import { apiRequest } from './client.js';

const withQuery = (path: string, query: string) => (query === '' ? path : `${path}?${query}`);

/** A page of the CRM list (stage 10, part 62); `query` comes from `rowsParams` with its cursor. */
export function listCrmRows(query: string, signal?: AbortSignal): Promise<CrmRowsResponse> {
  return apiRequest(withQuery('/crm/rows', query), { schema: CrmRowsResponseSchema, signal });
}

/** The counts of every tab and of the stages of one; `query` comes from `countsParams`. */
export function crmCounts(query: string, signal?: AbortSignal): Promise<CrmCounts> {
  return apiRequest(withQuery('/crm/counts', query), { schema: CrmCountsSchema, signal });
}
