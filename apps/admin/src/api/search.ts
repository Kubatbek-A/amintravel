import {
  type BookingLinkChange,
  type BudgetCurrenciesResponse,
  BudgetCurrenciesResponseSchema,
  type OfferClientTextResponse,
  OfferClientTextResponseSchema,
  type OfferContentsResponse,
  OfferContentsResponseSchema,
  type OfferHotelLinks,
  OfferHotelLinksSchema,
  type OfferDetails,
  OfferDetailsSchema,
  type OfferHotelResponse,
  OfferHotelResponseSchema,
  type PanelChargesResponse,
  PanelChargesResponseSchema,
  type PanelDepartureDatesQuery,
  type PanelDepartureDatesResponse,
  PanelDepartureDatesResponseSchema,
  type PanelDeparturePricesQuery,
  type PanelDeparturePricesResponse,
  PanelDeparturePricesResponseSchema,
  type PanelHotelListQuery,
  type PanelHotelListResponse,
  PanelHotelListResponseSchema,
  type PanelHotelOptionsResponse,
  PanelHotelOptionsResponseSchema,
  type RecheckResponse,
  RecheckResponseSchema,
  type SearchOptionsQuery,
  type SearchOptionsResponse,
  SearchOptionsResponseSchema,
  type SearchPanelRequestInput,
  type SearchPanelResponse,
  SearchPanelResponseSchema,
  type SearchProgressResponse,
  SearchProgressResponseSchema,
  type SearchResponse,
  SearchResponseSchema,
  type SearchRowsResponse,
  SearchRowsResponseSchema,
  type SupplierLinkResponse,
  SupplierLinkResponseSchema,
} from '@amin/contracts';
import type { OfferBase } from '../search/offer-source.js';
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

/**
 * Searches: up to about 30 seconds, the suppliers are asked while the request waits; with what the
 * page asks besides the request (stage 10, part 45).
 */
export function searchTours(body: SearchPanelRequestInput): Promise<SearchResponse> {
  return apiRequest('/search', { method: 'POST', body, schema: SearchResponseSchema });
}

/** Who has answered the search the page named `progressId` so far (stage 10, part 45). */
export function getSearchProgress(
  progressId: string,
  signal?: AbortSignal,
): Promise<SearchProgressResponse> {
  return apiRequest(`/search/progress/${encodeURIComponent(progressId)}`, {
    schema: SearchProgressResponseSchema,
    signal,
  });
}

/** Every offer of a search with its hotel, as the page shows them (stage 10, part 45). */
export function getSearchPanel(
  searchId: string,
  signal?: AbortSignal,
): Promise<SearchPanelResponse> {
  return apiRequest(`/searches/${encodeURIComponent(searchId)}/panel`, {
    schema: SearchPanelResponseSchema,
    signal,
  });
}

/**
 * What each supplier's answers to a search held (stage 10, part 83): the rows, those shown, those
 * dropped and why. The administrator's alone.
 */
export function getSearchRows(searchId: string, signal?: AbortSignal): Promise<SearchRowsResponse> {
  return apiRequest(`/searches/${encodeURIComponent(searchId)}/rows`, {
    schema: SearchRowsResponseSchema,
    signal,
  });
}

/** The required extras of offers of a search, asked of their suppliers (up to about 6 s). */
export function getPanelCharges(
  searchId: string,
  offerIds: readonly string[],
): Promise<PanelChargesResponse> {
  return apiRequest(`/searches/${encodeURIComponent(searchId)}/charges`, {
    method: 'POST',
    body: { offerIds },
    schema: PanelChargesResponseSchema,
  });
}

/** Every variant of one hotel of a search (a search of that hotel, up to about 30 s). */
export function searchHotelMore(
  searchId: string,
  hotelKey: string,
  ask: Pick<SearchPanelRequestInput, 'mealFrom' | 'suppliers'> & { fresh?: boolean },
): Promise<SearchPanelResponse> {
  return apiRequest(`/searches/${encodeURIComponent(searchId)}/hotel-more`, {
    method: 'POST',
    body: { hotelKey, ...ask },
    schema: SearchPanelResponseSchema,
  });
}

/** Every hotel of the direction for the list of the form (stage 10, part 50). */
export function getPanelHotelList(
  query: PanelHotelListQuery,
  signal?: AbortSignal,
): Promise<PanelHotelListResponse> {
  const params = new URLSearchParams({ departure: query.departure, country: query.country });
  for (const resort of query.resorts ?? []) params.append('resorts', resort);
  return apiRequest(`/search/hotel-list?${params.toString()}`, {
    schema: PanelHotelListResponseSchema,
    signal,
  });
}

/**
 * The days with departures of the city and the country for the calendar of the form (stage 10,
 * part 74), with the seats of each for the party (part 75): up to some 15 s the first time — the
 * suppliers are asked — then kept by the server.
 */
export function getDepartureDates(
  query: PanelDepartureDatesQuery,
  signal?: AbortSignal,
): Promise<PanelDepartureDatesResponse> {
  const params = new URLSearchParams({
    departure: query.departure,
    country: query.country,
    adults: String(query.adults),
    children: String(query.children),
  });
  return apiRequest(`/search/departure-dates?${params.toString()}`, {
    schema: PanelDepartureDatesResponseSchema,
    signal,
  });
}

/**
 * The cheapest tour of each day of a month for the conditions of the form (stage 10, part 77): the
 * ages as `5,12`, none — not sent.
 */
export function getDeparturePrices(
  query: PanelDeparturePricesQuery,
  signal?: AbortSignal,
): Promise<PanelDeparturePricesResponse> {
  const params = new URLSearchParams({
    departure: query.departure,
    country: query.country,
    month: query.month,
    adults: String(query.adults),
    ...(query.ages.length === 0 ? {} : { ages: query.ages.join(',') }),
    nightsFrom: String(query.nightsFrom),
    nightsTo: String(query.nightsTo),
  });
  return apiRequest(`/search/departure-prices?${params.toString()}`, {
    schema: PanelDeparturePricesResponseSchema,
    signal,
  });
}

/** The hotels of a country the form may name, by words of the name. */
export function getPanelHotelOptions(
  country: string,
  words: string,
  signal?: AbortSignal,
): Promise<PanelHotelOptionsResponse> {
  const params = new URLSearchParams({ country, q: words });
  return apiRequest(`/search/hotels?${params.toString()}`, {
    schema: PanelHotelOptionsResponseSchema,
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
  base: OfferBase = 'offers',
): Promise<OfferContentsResponse> {
  return apiRequest(`/${base}/${encodeURIComponent(offerId)}/contents`, {
    schema: OfferContentsResponseSchema,
    signal,
  });
}

/**
 * The description of the hotel of an offer (stage 5, part 6): may ask the supplier, up to about
 * 12 seconds.
 */
export function getOfferHotel(
  offerId: string,
  signal?: AbortSignal,
  base: OfferBase = 'offers',
): Promise<OfferHotelResponse> {
  return apiRequest(`/${base}/${encodeURIComponent(offerId)}/hotel`, {
    schema: OfferHotelResponseSchema,
    signal,
  });
}

/** A manager's link of the hotel at Booking.com, or none (stage 6, part 5c). */
export function setBookingLink(
  offerId: string,
  body: BookingLinkChange,
  base: OfferBase = 'offers',
): Promise<OfferHotelLinks> {
  return apiRequest(`/${base}/${encodeURIComponent(offerId)}/booking-link`, {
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
export function recheckOffer(
  offerId: string,
  base: OfferBase = 'offers',
): Promise<RecheckResponse> {
  return apiRequest(`/${base}/${encodeURIComponent(offerId)}/recheck`, {
    method: 'POST',
    schema: RecheckResponseSchema,
  });
}

/**
 * The text of variants for the customer (stage 10, part 58): the very list the bot sends of them,
 * made on the server; up to about 4 s while their flights and packages are read.
 */
export function getClientText(
  offerIds: readonly string[],
  base: OfferBase = 'offers',
  hotelsOnly = false,
): Promise<OfferClientTextResponse> {
  return apiRequest(`/${base}/client-text`, {
    method: 'POST',
    // A saved tour's text is asked by the ids of the saved tours (stage 10, part 63); the blocks
    // of the hotels alone — with `hotelsOnly` (stage 10, part 73).
    body: {
      ...(base === 'offers' ? { offerIds } : { ids: offerIds }),
      ...(hotelsOnly ? { hotelsOnly } : {}),
    },
    schema: OfferClientTextResponseSchema,
  });
}

/** The page of the supplier's own search with the variant filled in (stage 10, part 58). */
export function getSupplierLink(
  offerId: string,
  signal?: AbortSignal,
  base: OfferBase = 'offers',
): Promise<SupplierLinkResponse> {
  return apiRequest(`/${base}/${encodeURIComponent(offerId)}/supplier-link`, {
    schema: SupplierLinkResponseSchema,
    signal,
  });
}
