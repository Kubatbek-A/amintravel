import type { SearchQueryInput } from '@amin/contracts';
import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { getSearchOffers, getSearchOptions, recheckOffer, searchTours } from '../api/search.js';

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
