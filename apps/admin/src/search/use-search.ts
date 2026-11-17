import type { OfferHotelLinks, OfferHotelResponse, SearchQueryInput } from '@amin/contracts';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getBudgetCurrencies,
  getOfferContents,
  getOfferDetails,
  getOfferHotel,
  getSearchOffers,
  getSearchOptions,
  recheckOffer,
  searchTours,
  setBookingLink,
} from '../api/search.js';

/** The server keeps the lists a minute; the panel does not ask again sooner. */
const OPTIONS_STALE_MS = 60_000;

/** The lists of the form for the city and the country chosen so far (null: not chosen). */
export function useSearchOptions(departure: string | null, country: string | null) {
  return useQuery({
    queryKey: ['search', 'options', departure, country],
    queryFn: ({ signal }) =>
      getSearchOptions(
        {
          ...(departure === null ? {} : { departure }),
          ...(departure === null || country === null ? {} : { country }),
        },
        signal,
      ),
    staleTime: OPTIONS_STALE_MS,
    // The lists of the previous choice stay on screen while the next ones load.
    placeholderData: keepPreviousData,
  });
}

/** A search. Its result is kept by the page; nothing is cached by the panel. */
export function useSearchTours() {
  return useMutation({ mutationFn: (query: SearchQueryInput) => searchTours(query) });
}

/** Page `page` of a search's offers; page 1 comes with the search, so it is never asked for. */
export function useSearchOffersPage(searchId: string, page: number) {
  return useQuery({
    queryKey: ['search', 'offers', searchId, page],
    queryFn: ({ signal }) => getSearchOffers(searchId, page, signal),
    enabled: page > 1,
    staleTime: Infinity,
    placeholderData: keepPreviousData,
  });
}

/** The recheck of one offer's price. */
export function useRecheckOffer() {
  return useMutation({ mutationFn: (offerId: string) => recheckOffer(offerId) });
}

/** The card of a tour, read when it is shown; an offer never changes, so it is not read again. */
export function useOfferDetails(offerId: string) {
  return useQuery({
    queryKey: ['search', 'offer', offerId],
    queryFn: ({ signal }) => getOfferDetails(offerId, signal),
    staleTime: Infinity,
  });
}

/**
 * The description of the hotel of an offer (stage 5, part 6), read when the card is shown: kept
 * for an hour within the page (the server keeps it a week); not asked again on a failure by itself.
 */
export function useOfferHotel(offerId: string) {
  return useQuery({
    queryKey: ['search', 'offer-hotel', offerId],
    queryFn: ({ signal }) => getOfferHotel(offerId, signal),
    staleTime: 60 * 60 * 1_000,
    retry: false,
  });
}

/**
 * What an offer is made of (stage 9, part 5), read when the card is shown: kept ten minutes within
 * the page, as the server keeps it; not asked again on a failure by itself.
 */
export function useOfferContents(offerId: string) {
  return useQuery({
    queryKey: ['search', 'offer-contents', offerId],
    queryFn: ({ signal }) => getOfferContents(offerId, signal),
    staleTime: 10 * 60 * 1_000,
    retry: false,
  });
}

/**
 * A manager's link of the hotel at Booking.com (stage 6, part 5c): the links in the description of
 * the hotel on screen change at once.
 */
export function useSetBookingLink(offerId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (url: string | null) => setBookingLink(offerId, { url }),
    onSuccess: (links: OfferHotelLinks) => {
      client.setQueryData<OfferHotelResponse>(['search', 'offer-hotel', offerId], (hotel) =>
        hotel === undefined ? hotel : { ...hotel, links },
      );
    },
  });
}

/**
 * The currencies the budget of the form applies in (stage 4, part 7): read with the form, again
 * after a minute at most — an administrator may set a rate meanwhile.
 */
export function useBudgetCurrencies() {
  return useQuery({
    queryKey: ['search', 'budget-currencies'],
    queryFn: ({ signal }) => getBudgetCurrencies(signal),
    staleTime: OPTIONS_STALE_MS,
    retry: false,
  });
}
