import type {
  FavouriteSearchChange,
  FavouriteSearchCreateInput,
  FavouriteTourChange,
  FavouriteTourContext,
} from '@amin/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  changeFavouriteSearch,
  changeFavouriteTour,
  getFavouriteSearch,
  getFavouriteSearches,
  getFavouriteTour,
  getFavouriteTours,
  removeFavouriteSearch,
  removeFavouriteTour,
  removePassedSearches,
  removePassedTours,
  saveFavouriteSearch,
  saveFavouriteTour,
} from '../api/favourites.js';
import { recheckOffer } from '../api/search.js';

/** Everything of «Избранное» in the cache: changed — read again. */
const ALL = ['favourites'] as const;

/** The manager's saved tours (of one customer when named): the heart of a variant reads them too. */
export function useFavouriteTours(customerId?: string) {
  return useQuery({
    queryKey: [...ALL, 'tours', customerId ?? null],
    queryFn: ({ signal }) => getFavouriteTours(customerId, signal),
    staleTime: 60_000,
  });
}

export function useFavouriteTour(id: string | undefined) {
  return useQuery({
    queryKey: [...ALL, 'tour', id],
    queryFn: ({ signal }) => getFavouriteTour(id!, signal),
    enabled: id !== undefined,
  });
}

export function useFavouriteSearches(customerId?: string) {
  return useQuery({
    queryKey: [...ALL, 'searches', customerId ?? null],
    queryFn: ({ signal }) => getFavouriteSearches(customerId, signal),
    staleTime: 60_000,
  });
}

/** A saved search, read once to fill the form (`/search?saved=<id>`). */
export function useFavouriteSearch(id: string | null) {
  return useQuery({
    queryKey: [...ALL, 'search', id],
    queryFn: ({ signal }) => getFavouriteSearch(id!, signal),
    enabled: id !== null,
    staleTime: Infinity,
    retry: false,
  });
}

/** A change of the favourites: every list of them is read again after it. */
function useFavouriteMutation<TInput, TResult>(run: (input: TInput) => Promise<TResult>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSettled: () => client.invalidateQueries({ queryKey: ALL }),
  });
}

export function useSaveTour() {
  return useFavouriteMutation(
    (input: { offerId: string; customerId?: string | null; context?: FavouriteTourContext }) =>
      saveFavouriteTour(input),
  );
}

export function useChangeTour() {
  return useFavouriteMutation((input: { id: string; change: FavouriteTourChange }) =>
    changeFavouriteTour(input.id, input.change),
  );
}

export function useRemoveTour() {
  return useFavouriteMutation((id: string) => removeFavouriteTour(id));
}

export function useRemovePassedTours() {
  return useFavouriteMutation(() => removePassedTours());
}

export function useSaveSearch() {
  return useFavouriteMutation((body: FavouriteSearchCreateInput) => saveFavouriteSearch(body));
}

export function useChangeSearch() {
  return useFavouriteMutation((input: { id: string; change: FavouriteSearchChange }) =>
    changeFavouriteSearch(input.id, input.change),
  );
}

export function useRemoveSearch() {
  return useFavouriteMutation((id: string) => removeFavouriteSearch(id));
}

export function useRemovePassedSearches() {
  return useFavouriteMutation(() => removePassedSearches());
}

/** «Проверить цену» of a card of the list: the saved tour asked of its supplier again. */
export function useRecheckFavourite() {
  return useMutation({ mutationFn: (id: string) => recheckOffer(id, 'favourites/tours') });
}
