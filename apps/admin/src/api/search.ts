import {
  type BookingLinkChange,
  type BudgetCurrenciesResponse,
  BudgetCurrenciesResponseSchema,
  type OfferContentsResponse,
  OfferContentsResponseSchema,
  type OfferHotelLinks,
  OfferHotelLinksSchema,
  type OfferDetails,
  OfferDetailsSchema,
  type OfferHotelResponse,
  OfferHotelResponseSchema,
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

/** The card of a tour: everything stored of the offer (stage 4, part 7). */
export function getOfferDetails(offerId: string, signal?: AbortSignal): Promise<OfferDetails> {
  return apiRequest(`/offers/${encodeURIComponent(offerId)}`, {
    schema: OfferDetailsSchema,
    signal,
  });
}

/**
 * What an offer is made of (stage 9, part 5): the package, the flights and the paid extras, asked
 * of the supplier, up to about 12 seconds.
 */
export function getOfferContents(
  offerId: string,
  signal?: AbortSignal,
): Promise<OfferContentsResponse> {
  return apiRequest(`/offers/${encodeURIComponent(offerId)}/contents`, {
    schema: OfferContentsResponseSchema,
    signal,
  });
}

/**
 * The description of the hotel of an offer (stage 5, part 6): may ask the supplier, up to about
 * 12 seconds.
 */
export function getOfferHotel(offerId: string, signal?: AbortSignal): Promise<OfferHotelResponse> {
  return apiRequest(`/offers/${encodeURIComponent(offerId)}/hotel`, {
    schema: OfferHotelResponseSchema,
    signal,
  });
}

/** A manager's link of the hotel at Booking.com, or none (stage 6, part 5c). */
export function setBookingLink(offerId: string, body: BookingLinkChange): Promise<OfferHotelLinks> {
  return apiRequest(`/offers/${encodeURIComponent(offerId)}/booking-link`, {
    method: 'PUT',
    body,
    schema: OfferHotelLinksSchema,
  });
}

/** The currencies a budget is applied in now: som, the dollar and those with a som rate. */
export function getBudgetCurrencies(signal?: AbortSignal): Promise<BudgetCurrenciesResponse> {
  return apiRequest('/search/budget-currencies', {
    schema: BudgetCurrenciesResponseSchema,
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
