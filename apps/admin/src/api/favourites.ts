import {
  type FavouriteSearchChange,
  type FavouriteSearchCreateInput,
  type FavouriteSearchesResponse,
  FavouriteSearchesResponseSchema,
  type FavouriteSearchView,
  FavouriteSearchViewSchema,
  type FavouritesRemoved,
  FavouritesRemovedSchema,
  type FavouriteTourChange,
  type FavouriteTourContext,
  type FavouriteToursResponse,
  FavouriteToursResponseSchema,
  type FavouriteTourView,
  FavouriteTourViewSchema,
} from '@amin/contracts';
import { apiRequest } from './client.js';

/*
 * «Избранное» (stage 10, part 63): the manager's own saved tours and searches. The window of a saved
 * tour asks the rest (`/favourites/tours/:id/hotel`, `…/contents`, `…/recheck`, `…/supplier-link`,
 * `…/client-text`) by the functions of the search with the base `favourites/tours` (api/search.ts).
 */

const ofCustomer = (customerId: string | undefined) =>
  customerId === undefined ? '' : `?customerId=${encodeURIComponent(customerId)}`;

export function getFavouriteTours(
  customerId?: string,
  signal?: AbortSignal,
): Promise<FavouriteToursResponse> {
  return apiRequest(`/favourites/tours${ofCustomer(customerId)}`, {
    schema: FavouriteToursResponseSchema,
    signal,
  });
}

export function getFavouriteTour(id: string, signal?: AbortSignal): Promise<FavouriteTourView> {
  return apiRequest(`/favourites/tours/${encodeURIComponent(id)}`, {
    schema: FavouriteTourViewSchema,
    signal,
  });
}

export function saveFavouriteTour(body: {
  offerId: string;
  customerId?: string | null;
  context?: FavouriteTourContext;
}): Promise<FavouriteTourView> {
  return apiRequest('/favourites/tours', {
    method: 'POST',
    body,
    schema: FavouriteTourViewSchema,
  });
}

export function changeFavouriteTour(
  id: string,
  body: FavouriteTourChange,
): Promise<FavouriteTourView> {
  return apiRequest(`/favourites/tours/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body,
    schema: FavouriteTourViewSchema,
  });
}

export function removeFavouriteTour(id: string): Promise<void> {
  return apiRequest(`/favourites/tours/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function removePassedTours(): Promise<FavouritesRemoved> {
  return apiRequest('/favourites/tours/passed', {
    method: 'DELETE',
    schema: FavouritesRemovedSchema,
  });
}

export function getFavouriteSearches(
  customerId?: string,
  signal?: AbortSignal,
): Promise<FavouriteSearchesResponse> {
  return apiRequest(`/favourites/searches${ofCustomer(customerId)}`, {
    schema: FavouriteSearchesResponseSchema,
    signal,
  });
}

export function getFavouriteSearch(id: string, signal?: AbortSignal): Promise<FavouriteSearchView> {
  return apiRequest(`/favourites/searches/${encodeURIComponent(id)}`, {
    schema: FavouriteSearchViewSchema,
    signal,
  });
}

export function saveFavouriteSearch(
  body: FavouriteSearchCreateInput,
): Promise<FavouriteSearchView> {
  return apiRequest('/favourites/searches', {
    method: 'POST',
    body,
    schema: FavouriteSearchViewSchema,
  });
}

export function changeFavouriteSearch(
  id: string,
  body: FavouriteSearchChange,
): Promise<FavouriteSearchView> {
  return apiRequest(`/favourites/searches/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body,
    schema: FavouriteSearchViewSchema,
  });
}

export function removeFavouriteSearch(id: string): Promise<void> {
  return apiRequest(`/favourites/searches/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function removePassedSearches(): Promise<FavouritesRemoved> {
  return apiRequest('/favourites/searches/passed', {
    method: 'DELETE',
    schema: FavouritesRemovedSchema,
  });
}
