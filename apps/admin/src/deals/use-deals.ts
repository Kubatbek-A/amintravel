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
  listAssignees,
  listDealFilters,
  listDeals,
} from '../api/deals.js';
import { countParams, type DealsAddress, listParams } from './deal-address.js';
import { dealAssigneesKey, dealCountsKey, dealFiltersKey, dealListsKey } from './deals-keys.js';

/**
 * The list page by page. The filters and the order are in the key, so another order is another
 * list that starts without a cursor: a cursor of another order is refused (400). The old rows stay
 * on screen while a new list loads, so a press on the table is not lost with it; the page shows no
 * «Показать ещё» meanwhile (`isPlaceholderData`): that button would ask the old list's next page.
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
    placeholderData: keepPreviousData,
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

/** Who a deal can be given to: `[]` until known, and after a failure (the list still works). */
export function useAssignees() {
  return useQuery({
    queryKey: dealAssigneesKey(),
    queryFn: ({ signal }) => listAssignees(signal),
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
