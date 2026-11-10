import type { DealFilterCreate } from '@amin/contracts';
import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  createDealFilter,
  dealCounts,
  deleteDealFilter,
  listDealFilters,
  listDeals,
} from '../api/deals.js';
import { countParams, type DealsAddress, listParams } from './deal-address.js';
import { dealCountsKey, dealFiltersKey, dealListsKey } from './deals-keys.js';

/**
 * The list page by page. The filters and the order are in the key, so another order is another
 * list that starts without a cursor: a cursor of another order is refused (400). No previous data
 * is kept while a new list loads, so «Показать ещё» cannot act on the pages of the old one.
 */
export function useDeals(address: DealsAddress) {
  const query = listParams(address).toString();
  return useInfiniteQuery({
    queryKey: [...dealListsKey(), query],
    queryFn: ({ pageParam, signal }) => {
      const params = new URLSearchParams(query);
      if (pageParam !== undefined) params.set('before', pageParam);
      return listDeals(params.toString(), signal);
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextBefore ?? undefined,
  });
}

/** The counters under the same filters; the old numbers stay on screen until the new ones come. */
export function useDealCounts(address: DealsAddress) {
  const query = countParams(address).toString();
  return useQuery({
    queryKey: [...dealCountsKey(), query],
    queryFn: ({ signal }) => dealCounts(query, signal),
    placeholderData: keepPreviousData,
  });
}

export function useDealFilters() {
  return useQuery({
    queryKey: dealFiltersKey(),
    queryFn: ({ signal }) => listDealFilters(signal),
  });
}

export function useSaveDealFilter() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: DealFilterCreate) => createDealFilter(body),
    onSuccess: () => client.invalidateQueries({ queryKey: dealFiltersKey() }),
  });
}

export function useDeleteDealFilter() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteDealFilter(id),
    onSettled: () => client.invalidateQueries({ queryKey: dealFiltersKey() }),
  });
}
