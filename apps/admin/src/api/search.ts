import {
  type RecheckResponse,
  RecheckResponseSchema,
  type SearchOffersResponse,
  SearchOffersResponseSchema,
  type SearchOptionsQuery,
  type SearchOptionsResponse,
  SearchOptionsResponseSchema,
  type SearchQueryInput,
  type SearchResponse,
  SearchResponseSchema,
} from '@amin/contracts';
import { apiRequest } from './client.js';

/** The lists of the search form for the city and the country chosen so far. */
export function getSearchOptions(
  query: SearchOptionsQuery,
  signal?: AbortSignal,
): Promise<SearchOptionsResponse> {
  const params = new URLSearchParams();
  if (query.departure !== undefined) params.set('departure', query.departure);
  if (query.country !== undefined) params.set('country', query.country);
  const search = params.size === 0 ? '' : `?${params.toString()}`;
  return apiRequest(`/search/options${search}`, { schema: SearchOptionsResponseSchema, signal });
}

/** Searches: up to about 30 seconds, the suppliers are asked while the request waits. */
export function searchTours(body: SearchQueryInput): Promise<SearchResponse> {
  return apiRequest('/search', { method: 'POST', body, schema: SearchResponseSchema });
}

/** A further page of a search's offers. */
export function getSearchOffers(
  searchId: string,
  page: number,
  signal?: AbortSignal,
): Promise<SearchOffersResponse> {
  return apiRequest(`/searches/${encodeURIComponent(searchId)}/offers?page=${page}`, {
    schema: SearchOffersResponseSchema,
    signal,
  });
}

/** Asks the supplier for the offer's price again; nothing is stored. */
export function recheckOffer(offerId: string): Promise<RecheckResponse> {
  return apiRequest(`/offers/${encodeURIComponent(offerId)}/recheck`, {
    method: 'POST',
    schema: RecheckResponseSchema,
  });
}
